// Salas: quien esta dentro, quien manda y que partida hay en curso.
// Todo vive en memoria: si se reinicia el servidor se pierden las salas, que
// para partidas de 15 minutos entre amigos es mas que suficiente.

import { codigoSala, idAleatorio } from './lib/ids.js';
import { obtenerJuego } from './games/registro.js';

const GRACIA_DESCONEXION_MS = 2 * 60 * 1000; // margen para recargar la pagina
const CADUCIDAD_SALA_MS = 30 * 60 * 1000;    // sala vacia que se borra sola
const MAX_JUGADORES = 12;

// "Ana", "Ana y Bea", "Ana, Bea y Caro".
function enumerar(cosas) {
  const lista = [...cosas];
  if (lista.length <= 1) return lista.join('');
  return `${lista.slice(0, -1).join(', ')} y ${lista[lista.length - 1]}`;
}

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
    // Ultimo recado para la sala ("tal se ha ido"). Va con la foto del estado
    // para que llegue a todos aunque uno este recargando la pagina.
    this.aviso = null;
    this.avisos = 0;
  }

  anotar(texto) {
    this.avisos += 1;
    this.aviso = { id: this.avisos, texto, cuando: Date.now() };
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

  // Alguien se va de la sala por su propio pie. Los demas siguen jugando si
  // quedan bastantes; si no, la partida se corta y se vuelve al lobby.
  sacarJugador(jugadorId) {
    const jugador = this.jugadores.get(jugadorId);
    if (!jugador) return null;

    this.quitarJugador(jugadorId);
    const cortada = this.cortarSiFaltaGente();
    if (!cortada) this.avisarAlJuego(jugadorId);

    this.anotar(cortada
      ? `${jugador.nombre} ha abandonado la sala. Os quedáis ${this.jugadores.size} y `
        + `${this.juego?.nombre ?? 'el juego'} necesita ${this.juego?.minJugadores}, `
        + 'así que la partida se ha quedado a medias.'
      : `${jugador.nombre} ha abandonado la sala.`);

    return { nombre: jugador.nombre, cortada };
  }

  // Al juego le puede hacer falta saberlo: si estaba esperando a quien se ha
  // ido, tiene que seguir sin el en vez de quedarse parado.
  avisarAlJuego(jugadorId) {
    if (this.fase !== 'jugando' || !this.estadoJuego) return;
    this.juego?.alSalirJugador?.(this.estadoJuego, jugadorId, this.api());
    this.replanificar();
  }

  // Una partida empezada que se queda sin gente no se puede seguir jugando.
  // Lo de la fase 'final' es para no borrarle a los demas el marcador de una
  // partida que ya ha terminado.
  cortarSiFaltaGente() {
    if (this.fase !== 'jugando') return false;
    const juego = this.juego;
    if (!juego || this.jugadores.size >= juego.minJugadores) return false;
    if (this.estadoJuego?.fase === 'final') return false;
    this.volverAlLobby();
    return true;
  }

  reasignarAnfitrion() {
    if (this.anfitrionId && this.jugadores.get(this.anfitrionId)?.conectado) return;
    const relevo = this.listaConectados()[0] ?? this.listaJugadores()[0] ?? null;
    this.anfitrionId = relevo?.id ?? null;
  }

  // Limpia a los que llevan desconectados mas del margen de gracia.
  purgarAusentes() {
    const ahora = Date.now();
    const idos = [];
    const idosIds = [];
    for (const jugador of this.listaJugadores()) {
      if (jugador.conectado) continue;
      if (ahora - (jugador.desdeDesconexion ?? ahora) > GRACIA_DESCONEXION_MS) {
        this.jugadores.delete(jugador.id);
        idos.push(jugador.nombre);
        idosIds.push(jugador.id);
      }
    }
    if (idos.length === 0) return false;

    this.reasignarAnfitrion();
    const cortada = this.cortarSiFaltaGente();
    if (!cortada) for (const id of idosIds) this.avisarAlJuego(id);
    const varios = idos.length > 1;
    this.anotar(`${enumerar(idos)} ${varios ? 'llevan' : 'lleva'} un buen rato sin conexión, `
      + `así que ${varios ? 'salen' : 'sale'} de la sala.`
      + (cortada ? ' La partida se ha quedado a medias.' : ''));
    return true;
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
      aviso: this.aviso,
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
