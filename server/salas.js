// Salas: quien esta dentro, quien manda y que partida hay en curso.
// Todo vive en memoria: si se reinicia el servidor se pierden las salas, que
// para partidas de 15 minutos entre amigos es mas que suficiente.

import { codigoSala, idAleatorio } from './lib/ids.js';
import { obtenerJuego } from './games/registro.js';

const GRACIA_DESCONEXION_MS = 2 * 60 * 1000; // margen para recargar la pagina
const CADUCIDAD_SALA_MS = 30 * 60 * 1000;    // sala vacia que se borra sola
const MAX_JUGADORES = 12;

export class Sala {
  constructor(codigo, alCambiar) {
    this.codigo = codigo;
    this.jugadores = new Map(); // id -> { id, nombre, conectado, socketId, desdeDesconexion }
    this.anfitrionId = null;
    this.juegoId = 'tr3s';
    this.config = {};
    this.fase = 'lobby'; // 'lobby' | 'jugando'
    this.estadoJuego = null;
    this.creada = Date.now();
    this.ultimaActividad = Date.now();
    this.temporizador = null;
    this.alCambiar = alCambiar;
  }

  get juego() {
    return obtenerJuego(this.juegoId);
  }

  listaJugadores() {
    return Array.from(this.jugadores.values());
  }

  listaConectados() {
    return this.listaJugadores().filter((j) => j.conectado);
  }

  api() {
    return {
      jugadores: () => this.listaJugadores(),
      jugadoresConectados: () => {
        const conectados = this.listaConectados();
        return conectados.length > 0 ? conectados : this.listaJugadores();
      },
      esAnfitrion: (id) => id === this.anfitrionId,
    };
  }

  // --------------------------------------------------------------- jugadores

  anadirJugador({ id, nombre }) {
    this.ultimaActividad = Date.now();
    const existente = id ? this.jugadores.get(id) : null;

    if (existente) {
      existente.conectado = true;
      existente.desdeDesconexion = null;
      if (nombre) existente.nombre = nombre;
      if (this.anfitrionId == null) this.anfitrionId = existente.id;
      return existente;
    }

    if (this.jugadores.size >= MAX_JUGADORES) {
      throw new Error('La sala está llena');
    }

    const jugador = {
      id: id || idAleatorio(),
      nombre: nombre || 'Jugador',
      conectado: true,
      socketId: null,
      desdeDesconexion: null,
    };
    this.jugadores.set(jugador.id, jugador);
    this.anfitrionId ??= jugador.id;

    if (this.fase === 'jugando' && this.estadoJuego) {
      this.juego?.alEntrarJugador?.(this.estadoJuego, jugador.id);
    }
    return jugador;
  }

  marcarDesconectado(jugadorId) {
    const jugador = this.jugadores.get(jugadorId);
    if (!jugador) return;
    jugador.conectado = false;
    jugador.socketId = null;
    jugador.desdeDesconexion = Date.now();
    this.ultimaActividad = Date.now();
    // El anfitrion no cambia por una desconexion corta: recargar la pagina o
    // perder cobertura un momento no deberia costarte el mando de la sala.
    // El relevo llega cuando se le purga por ausencia o si se va a proposito.
  }

  quitarJugador(jugadorId) {
    this.jugadores.delete(jugadorId);
    this.ultimaActividad = Date.now();
    this.reasignarAnfitrion();
  }

  reasignarAnfitrion() {
    if (this.anfitrionId && this.jugadores.get(this.anfitrionId)?.conectado) return;
    const relevo = this.listaConectados()[0] ?? this.listaJugadores()[0] ?? null;
    this.anfitrionId = relevo?.id ?? null;
  }

  // Limpia a los que llevan desconectados mas del margen de gracia.
  purgarAusentes() {
    const ahora = Date.now();
    let cambios = false;
    for (const jugador of this.listaJugadores()) {
      if (jugador.conectado) continue;
      if (ahora - (jugador.desdeDesconexion ?? ahora) > GRACIA_DESCONEXION_MS) {
        this.jugadores.delete(jugador.id);
        cambios = true;
      }
    }
    if (cambios) this.reasignarAnfitrion();
    return cambios;
  }

  caducada() {
    if (this.jugadores.size === 0) return Date.now() - this.ultimaActividad > 60 * 1000;
    if (this.listaConectados().length > 0) return false;
    return Date.now() - this.ultimaActividad > CADUCIDAD_SALA_MS;
  }

  // ----------------------------------------------------------------- partida

  elegirJuego(juegoId, config) {
    const juego = obtenerJuego(juegoId);
    if (!juego) throw new Error('Ese juego no existe todavía');
    // Al cambiar de juego se empieza con los ajustes de fabrica del nuevo: los
    // del anterior no tienen por que significar lo mismo aqui.
    const base = config ?? (juegoId === this.juegoId ? this.config : undefined);
    this.juegoId = juegoId;
    this.config = juego.normalizarConfig(base);
    this.ultimaActividad = Date.now();
  }

  empezar(config) {
    const juego = this.juego;
    if (!juego) throw new Error('Ese juego no existe todavía');
    const jugadores = this.listaJugadores();
    if (jugadores.length < juego.minJugadores) {
      throw new Error(`Hacen falta al menos ${juego.minJugadores} jugadores`);
    }
    if (jugadores.length > juego.maxJugadores) {
      throw new Error(`Este juego admite como mucho ${juego.maxJugadores} jugadores`);
    }
    this.config = juego.normalizarConfig(config ?? this.config);
    this.estadoJuego = juego.crear(jugadores, this.config);
    this.fase = 'jugando';
    this.ultimaActividad = Date.now();
    this.replanificar();
  }

  volverAlLobby() {
    this.fase = 'lobby';
    this.estadoJuego = null;
    this.pararTemporizador();
    this.ultimaActividad = Date.now();
  }

  accionDeJuego(jugadorId, accion) {
    if (this.fase !== 'jugando' || !this.estadoJuego) return;
    this.juego?.accion(this.estadoJuego, jugadorId, accion, this.api());
    this.ultimaActividad = Date.now();
    this.replanificar();
  }

  // ------------------------------------------------------------ temporizador

  pararTemporizador() {
    if (this.temporizador) clearTimeout(this.temporizador);
    this.temporizador = null;
  }

  replanificar() {
    this.pararTemporizador();
    if (this.fase !== 'jugando' || !this.estadoJuego) return;
    const vence = this.juego?.vencimiento?.(this.estadoJuego);
    if (!vence) return;

    const espera = Math.max(50, vence - Date.now());
    this.temporizador = setTimeout(() => {
      this.temporizador = null;
      if (!this.estadoJuego) return;
      this.juego?.tick(this.estadoJuego, this.api());
      this.replanificar();
      this.alCambiar?.(this);
    }, espera);
  }

  // -------------------------------------------------------------- snapshot

  estadoPara(jugadorId) {
    const juego = this.juego;
    return {
      ahora: Date.now(),
      codigo: this.codigo,
      fase: this.fase,
      juegoId: this.juegoId,
      juegoNombre: juego?.nombre ?? this.juegoId,
      config: this.config,
      yo: jugadorId,
      soyAnfitrion: jugadorId === this.anfitrionId,
      anfitrionId: this.anfitrionId,
      jugadores: this.listaJugadores().map((j) => ({
        id: j.id,
        nombre: j.nombre,
        conectado: j.conectado,
        esAnfitrion: j.id === this.anfitrionId,
        puntos: this.estadoJuego ? (juego?.puntuaciones(this.estadoJuego)?.[j.id] ?? 0) : 0,
      })),
      juego:
        this.fase === 'jugando' && this.estadoJuego
          ? juego?.estadoPublico(this.estadoJuego, jugadorId, this.listaJugadores())
          : null,
    };
  }
}

export class Salas {
  constructor(alCambiar) {
    this.salas = new Map();
    this.alCambiar = alCambiar;
    this.limpieza = setInterval(() => this.limpiar(), 30 * 1000);
    this.limpieza.unref?.();
  }

  crear() {
    let codigo;
    do {
      codigo = codigoSala(4);
    } while (this.salas.has(codigo));

    const sala = new Sala(codigo, this.alCambiar);
    sala.elegirJuego('tr3s');
    this.salas.set(codigo, sala);
    return sala;
  }

  obtener(codigo) {
    return this.salas.get(String(codigo ?? '').toUpperCase().trim()) ?? null;
  }

  borrar(codigo) {
    const sala = this.salas.get(codigo);
    sala?.pararTemporizador();
    this.salas.delete(codigo);
  }

  limpiar() {
    for (const sala of Array.from(this.salas.values())) {
      const cambios = sala.purgarAusentes();
      if (sala.caducada()) {
        this.borrar(sala.codigo);
        continue;
      }
      if (cambios) {
        sala.replanificar();
        this.alCambiar?.(sala);
      }
    }
  }
}
