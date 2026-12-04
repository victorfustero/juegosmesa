// Salas: quien esta dentro, quien manda y que partida hay en curso.
// Todo vive en memoria: si se reinicia el servidor se pierden las salas, que
// para partidas de 15 minutos entre amigos es mas que suficiente.

import { codigoSala, idAleatorio } from './lib/ids.js';
import { nombreLibre } from './lib/bots.js';
import { obtenerJuego } from './games/registro.js';

const GRACIA_DESCONEXION_MS = 2 * 60 * 1000; // margen para recargar la pagina
const CADUCIDAD_SALA_MS = 30 * 60 * 1000;    // sala vacia que se borra sola
const MAX_JUGADORES = 12;
// Lo que tarda un bot en "pensar" la jugada, para que no vaya todo de golpe.
const PAUSA_BOT_MS = [500, 1500];
// Tope de jugadas seguidas de bots sin que intervenga nadie, por si un juego
// se queda dando vueltas.
const TOPE_BOTS = 2000;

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
    this.temporizadorBots = null;
    this.pasosBots = 0;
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

  listaBots() {
    return this.listaJugadores().filter((j) => j.bot);
  }

  // La gente de verdad: la sala es suya, y es la que decide si sigue viva.
  listaHumanos() {
    return this.listaJugadores().filter((j) => !j.bot);
  }

  listaHumanosConectados() {
    return this.listaHumanos().filter((j) => j.conectado);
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
    this.moverBots();

    if (this.fase === 'jugando' && this.estadoJuego) {
      this.juego?.alEntrarJugador?.(this.estadoJuego, jugador.id);
    }
    return jugador;
  }

  // ------------------------------------------------------------------ bots

  anadirBot() {
    if (this.jugadores.size >= MAX_JUGADORES) throw new Error('La sala está llena');
    const juego = this.juego;
    if (juego && this.jugadores.size >= juego.maxJugadores) {
      throw new Error(`${juego.nombre} admite como mucho ${juego.maxJugadores} jugadores`);
    }
    if (this.fase !== 'lobby') throw new Error('Los bots se sientan antes de empezar');

    const bot = {
      id: `bot-${idAleatorio()}`,
      nombre: nombreLibre(this.listaJugadores().map((j) => j.nombre)),
      conectado: true,
      socketId: null,
      desdeDesconexion: null,
      bot: true,
    };
    this.jugadores.set(bot.id, bot);
    this.ultimaActividad = Date.now();
    return bot;
  }

  quitarBot(jugadorId) {
    const bot = this.jugadores.get(jugadorId);
    if (!bot?.bot) return null;
    this.jugadores.delete(bot.id);
    this.ultimaActividad = Date.now();
    if (this.fase === 'jugando') {
      const cortada = this.cortarSiFaltaGente();
      if (!cortada) this.avisarAlJuego(bot.id);
    }
    return bot;
  }

  // Un bot mueve cada vez, con su pausa, para que se vea lo que pasa. Si no
  // hay nada que hacer se para y ya volvera cuando cambie algo.
  moverBots() {
    this.pararBots();
    if (this.fase !== 'jugando' || !this.estadoJuego) return;
    const juego = this.juego;
    if (typeof juego?.bot !== 'function') return;
    const bots = this.listaBots();
    if (!bots.length) return;
    if (this.pasosBots > TOPE_BOTS) return;

    const [min, max] = PAUSA_BOT_MS;
    this.temporizadorBots = setTimeout(() => {
      this.temporizadorBots = null;
      if (this.fase !== 'jugando' || !this.estadoJuego) return;

      let movio = false;
      for (const bot of this.listaBots()) {
        let accion = null;
        try {
          accion = juego.bot(this.estadoJuego, bot.id, this.api());
        } catch (err) {
          console.error('[bot]', juego.id, err);
        }
        if (!accion) continue;
        // Un bot puede soltar varias jugadas de una (las seis palabras de TR3S,
        // por ejemplo): se cuentan como un solo movimiento.
        this.pasosBots += 1;
        for (const una of Array.isArray(accion) ? accion : [accion]) {
          this.juego?.accion(this.estadoJuego, bot.id, una, this.api());
        }
        movio = true;
        break;
      }

      if (!movio) return;
      this.ultimaActividad = Date.now();
      this.replanificar();
      this.alCambiar?.(this);
      this.moverBots();
    }, min + Math.random() * (max - min));
    this.temporizadorBots.unref?.();
  }

  pararBots() {
    if (this.temporizadorBots) clearTimeout(this.temporizadorBots);
    this.temporizadorBots = null;
  }

  // --------------------------------------------------------------- jugadores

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
    this.moverBots();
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

  // El mando de la sala nunca es de un bot.
  reasignarAnfitrion() {
    if (this.anfitrionId && this.jugadores.get(this.anfitrionId)?.conectado) return;
    const relevo = this.listaHumanosConectados()[0] ?? this.listaHumanos()[0] ?? null;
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

  // Una sala en la que solo quedan bots esta vacia: nadie los esta mirando.
  caducada() {
    if (this.listaHumanos().length === 0) return Date.now() - this.ultimaActividad > 60 * 1000;
    if (this.listaHumanosConectados().length > 0) return false;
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
    this.pasosBots = 0;
    this.replanificar();
    this.moverBots();
  }

  volverAlLobby() {
    this.fase = 'lobby';
    this.estadoJuego = null;
    this.pararTemporizador();
    this.pararBots();
    this.ultimaActividad = Date.now();
  }

  accionDeJuego(jugadorId, accion) {
    if (this.fase !== 'jugando' || !this.estadoJuego) return;
    this.juego?.accion(this.estadoJuego, jugadorId, accion, this.api());
    this.ultimaActividad = Date.now();
    this.pasosBots = 0;
    this.replanificar();
    this.moverBots();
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
      this.pasosBots = 0;
      this.replanificar();
      this.moverBots();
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
        bot: Boolean(j.bot),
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
    sala?.pararBots();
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
        sala.moverBots();
        this.alCambiar?.(sala);
      }
    }
  }
}
