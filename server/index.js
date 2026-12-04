// Servidor de la plataforma: sirve la web y lleva las salas por websocket.

import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server } from 'socket.io';

import { Salas } from './salas.js';
import { catalogo, obtenerJuego } from './games/registro.js';
import { cargarDiccionario, hayDiccionario } from './lib/diccionario.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(AQUI, '..');
const PUBLICO = path.join(RAIZ, 'public');
const PUERTO = Number(process.env.PORT) || 3000;

cargarDiccionario();

const app = express();
app.use(express.static(PUBLICO, { extensions: ['html'] }));
app.get('/api/juegos', (_req, res) => res.json({ juegos: catalogo(), diccionario: hayDiccionario() }));
// Las reglas de cada juego, en markdown, para poder leerlas desde la propia web.
// El nombre del fichero sale del modulo del juego, nunca de la peticion.
app.get('/api/reglas/:id', (req, res) => {
  const juego = obtenerJuego(req.params.id);
  if (!juego?.reglas) return res.status(404).type('text/plain').send('Ese juego no tiene reglas escritas');
  fs.readFile(path.join(RAIZ, juego.reglas), 'utf8', (err, texto) => {
    if (err) return res.status(500).type('text/plain').send('No se han podido leer las reglas');
    res.type('text/markdown; charset=utf-8').send(texto);
  });
});
app.get('/api/salud', (_req, res) => res.json({ ok: true, salas: salas.salas.size }));

const servidor = http.createServer(app);
const io = new Server(servidor, { cors: { origin: '*' } });

const salas = new Salas((sala) => difundir(sala));

function difundir(sala) {
  if (!sala) return;
  for (const jugador of sala.listaJugadores()) {
    if (!jugador.socketId) continue;
    io.to(jugador.socketId).emit('estado', sala.estadoPara(jugador.id));
  }
}

function limpiarNombre(nombre) {
  const limpio = String(nombre ?? '').replace(/\s+/g, ' ').trim().slice(0, 16);
  return limpio || 'Jugador';
}

function responder(cb, datos) {
  if (typeof cb === 'function') cb(datos);
}

io.on('connection', (socket) => {
  // Lo que sabe el socket: en que sala esta y con que identidad.
  socket.data.codigo = null;
  socket.data.jugadorId = null;

  const salaActual = () => (socket.data.codigo ? salas.obtener(socket.data.codigo) : null);

  function entrar(sala, jugador) {
    socket.data.codigo = sala.codigo;
    socket.data.jugadorId = jugador.id;
    jugador.socketId = socket.id;
    socket.join(sala.codigo);
    difundir(sala);
  }

  socket.on('sala:crear', ({ nombre, jugadorId } = {}, cb) => {
    try {
      const sala = salas.crear();
      const jugador = sala.anadirJugador({ id: jugadorId, nombre: limpiarNombre(nombre) });
      entrar(sala, jugador);
      responder(cb, { ok: true, codigo: sala.codigo, jugadorId: jugador.id });
    } catch (err) {
      responder(cb, { ok: false, error: err.message });
    }
  });

  socket.on('sala:unirse', ({ codigo, nombre, jugadorId } = {}, cb) => {
    const sala = salas.obtener(codigo);
    if (!sala) return responder(cb, { ok: false, error: 'No existe ninguna sala con ese código' });
    try {
      const jugador = sala.anadirJugador({ id: jugadorId, nombre: limpiarNombre(nombre) });
      entrar(sala, jugador);
      responder(cb, { ok: true, codigo: sala.codigo, jugadorId: jugador.id });
    } catch (err) {
      responder(cb, { ok: false, error: err.message });
    }
  });

  // Irse de la sala por su propio pie. Los demas se quedan jugando si quedan
  // bastantes, y en cualquier caso se les avisa de quien se ha ido.
  socket.on('sala:salir', (_datos, cb) => {
    const sala = salaActual();
    let salida = null;
    if (sala && socket.data.jugadorId) {
      salida = sala.sacarJugador(socket.data.jugadorId);
      socket.leave(sala.codigo);
      difundir(sala);
    }
    socket.data.codigo = null;
    socket.data.jugadorId = null;
    responder(cb, { ok: true, cortada: Boolean(salida?.cortada) });
  });

  socket.on('sala:configurar', ({ juegoId, config } = {}, cb) => {
    const sala = salaActual();
    if (!sala) return responder(cb, { ok: false, error: 'No estás en ninguna sala' });
    if (sala.anfitrionId !== socket.data.jugadorId) {
      return responder(cb, { ok: false, error: 'Solo el anfitrión puede cambiar la configuración' });
    }
    if (sala.fase !== 'lobby') return responder(cb, { ok: false, error: 'La partida ya ha empezado' });
    try {
      sala.elegirJuego(juegoId ?? sala.juegoId, config);
      difundir(sala);
      responder(cb, { ok: true });
    } catch (err) {
      responder(cb, { ok: false, error: err.message });
    }
  });

  // Bots: jugadores de mentira para completar la mesa. Solo el anfitrion.
  socket.on('sala:bot', ({ accion, jugadorId } = {}, cb) => {
    const sala = salaActual();
    if (!sala) return responder(cb, { ok: false, error: 'No estás en ninguna sala' });
    if (sala.anfitrionId !== socket.data.jugadorId) {
      return responder(cb, { ok: false, error: 'Solo el anfitrión puede sentar bots' });
    }
    try {
      if (accion === 'quitar') {
        const fuera = sala.quitarBot(jugadorId);
        if (!fuera) return responder(cb, { ok: false, error: 'Ese bot no está en la sala' });
        sala.anotar(`${fuera.nombre} se levanta de la mesa.`);
      } else {
        const bot = sala.anadirBot();
        sala.anotar(`${bot.nombre} se sienta a jugar. Es un bot: juega legal, pero no piensa.`);
      }
      difundir(sala);
      responder(cb, { ok: true });
    } catch (err) {
      responder(cb, { ok: false, error: err.message });
    }
  });

  socket.on('partida:empezar', ({ config } = {}, cb) => {
    const sala = salaActual();
    if (!sala) return responder(cb, { ok: false, error: 'No estás en ninguna sala' });
    if (sala.anfitrionId !== socket.data.jugadorId) {
      return responder(cb, { ok: false, error: 'Solo el anfitrión puede empezar' });
    }
    try {
      sala.empezar(config);
      difundir(sala);
      responder(cb, { ok: true });
    } catch (err) {
      responder(cb, { ok: false, error: err.message });
    }
  });

  socket.on('partida:lobby', (_datos, cb) => {
    const sala = salaActual();
    if (!sala) return responder(cb, { ok: false, error: 'No estás en ninguna sala' });
    if (sala.anfitrionId !== socket.data.jugadorId) {
      return responder(cb, { ok: false, error: 'Solo el anfitrión puede volver al lobby' });
    }
    sala.volverAlLobby();
    difundir(sala);
    responder(cb, { ok: true });
  });

  socket.on('juego:accion', (accion, cb) => {
    const sala = salaActual();
    if (!sala || !socket.data.jugadorId) return responder(cb, { ok: false });
    try {
      // Hay acciones que solo cambian lo que ve quien las hace, como ir
      // guardando un dibujo a medias. Esas no se reenvian a toda la sala.
      const callada = sala.juego?.accionesCalladas?.includes(accion?.tipo);
      sala.accionDeJuego(socket.data.jugadorId, accion);
      if (!callada) difundir(sala);
      responder(cb, { ok: true });
    } catch (err) {
      console.error('[juego:accion]', err);
      responder(cb, { ok: false, error: 'Algo ha fallado al procesar la jugada' });
    }
  });

  socket.on('disconnect', () => {
    const sala = salaActual();
    if (!sala || !socket.data.jugadorId) return;
    const jugador = sala.jugadores.get(socket.data.jugadorId);
    if (jugador?.socketId && jugador.socketId !== socket.id) return; // ya reconecto en otro socket
    sala.marcarDesconectado(socket.data.jugadorId);
    difundir(sala);
  });
});

servidor.listen(PUERTO, () => {
  console.log(`\n  Juegos de mesa en marcha: http://localhost:${PUERTO}\n`);
});
