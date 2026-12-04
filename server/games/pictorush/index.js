// Picto Rush - adaptacion del juego de Goliath (2020).
//
// Salen veinte palabras seguidas, una detras de otra, y hay que garabatear
// las veinte a toda prisa. Luego el lector va preguntando "¿que es el numero
// siete?" y cada uno tiene que acordarse de lo que quiso dibujar. Si no se
// acuerda, los demas pueden tocar la campana y robarle el punto.
//
// Decisiones propias (ver REGLAS-PICTORUSH.md): las palabras las canta el
// movil y no el lector, porque asi nadie se pierde; y el numero por el que se
// pregunta lo elige el movil al azar.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));

const { palabras: PALABRAS } = JSON.parse(
  fs.readFileSync(path.join(AQUI, 'palabras.json'), 'utf8'),
);

const CUANTAS = 20;
const SEGUNDOS = [1, 2, 3];
// Un respiro antes de que empiece a cantar palabras.
const CUENTA_ATRAS = 3000;

const ACIERTO = 2;
const CAMPANA = 1;
const PENALIZACION = -1;

function barajar(array) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}

function veintePalabras(estado) {
  if ((estado.mazo?.length ?? 0) < CUANTAS) estado.mazo = barajar(PALABRAS.map((_, i) => i));
  return estado.mazo.splice(0, CUANTAS).map((i) => PALABRAS[i]);
}

const hojaVacia = () => Array.from({ length: CUANTAS }, () => []);

// Los que dibujan y luego contestan: todos menos el lector.
const banco = (estado) => estado.orden.filter((id) => id !== estado.lector);

// Con ocho en la mesa se pregunta dos veces a cada uno, como en la caja.
const vueltasDe = (cuantos) => (cuantos >= 8 ? 2 : 3);

// La cola de preguntas: una vuelta a la mesa, y otra, y otra. A cada uno se
// le pregunta por casillas distintas.
function montarPreguntas(estado) {
  const gente = banco(estado);
  const vueltas = vueltasDe(estado.orden.length);
  const sobran = Object.fromEntries(gente.map((id) => [id, barajar([...Array(CUANTAS).keys()])]));

  const cola = [];
  for (let v = 0; v < vueltas; v += 1) {
    for (const id of gente) cola.push({ jugador: id, indice: sobran[id].pop() ?? 0 });
  }
  estado.vueltas = vueltas;
  estado.cola = cola;
  estado.turno = -1;
}

function nuevaRonda(estado, jugadores) {
  estado.orden = jugadores.map((j) => j.id);
  estado.lector = estado.orden[(estado.ronda - 1) % estado.orden.length];
  estado.palabras = veintePalabras(estado);
  estado.hojas = Object.fromEntries(banco(estado).map((id) => [id, hojaVacia()]));
  estado.puntosRonda = Object.fromEntries(estado.orden.map((id) => [id, 0]));

  estado.fase = 'dibujando';
  estado.inicio = Date.now() + CUENTA_ATRAS;
  estado.fin = estado.inicio + CUANTAS * estado.config.segundos * 1000;
  estado.cola = [];
  estado.turno = 0;
  estado.pulsador = null;
  estado.yaProbaron = [];
  estado.anulada = false;
}

function sumar(estado, jugadorId, cuanto) {
  estado.puntosRonda[jugadorId] = (estado.puntosRonda[jugadorId] ?? 0) + cuanto;
  estado.puntos[jugadorId] = (estado.puntos[jugadorId] ?? 0) + cuanto;
}

function terminarRonda(estado, api) {
  if (estado.ronda >= estado.rondas) {
    const jugadores = api.jugadores();
    const mejor = Math.max(0, ...jugadores.map((j) => estado.puntos[j.id] ?? 0));
    estado.ganadores = jugadores
      .filter((j) => (estado.puntos[j.id] ?? 0) === mejor)
      .map((j) => j.id);
    estado.fase = 'final';
  } else {
    estado.fase = 'resultados';
  }
}

function siguientePregunta(estado, api) {
  estado.pulsador = null;
  estado.yaProbaron = [];
  estado.turno += 1;

  // Nos saltamos las preguntas de quien ya no esta.
  while (estado.turno < estado.cola.length
    && !estado.orden.includes(estado.cola[estado.turno].jugador)) {
    estado.turno += 1;
  }

  if (estado.turno >= estado.cola.length) terminarRonda(estado, api);
  else estado.fase = 'preguntando';
}

const preguntaAhora = (estado) => estado.cola[estado.turno] ?? null;

// Quien puede tocar la campana: ni el lector, ni el que estaba contestando,
// ni quien ya lo ha intentado y ha fallado.
function puedeTocar(estado, jugadorId) {
  const pregunta = preguntaAhora(estado);
  if (!pregunta) return false;
  return jugadorId !== estado.lector
    && jugadorId !== pregunta.jugador
    && estado.orden.includes(jugadorId)
    && !estado.yaProbaron.includes(jugadorId);
}

const quedaAlguien = (estado) => estado.orden.some((id) => puedeTocar(estado, id));

// -------------------------------------------------------------------- modulo

const pictorush = {
  id: 'pictorush',
  nombre: 'Picto Rush',
  descripcion: 'Veinte palabras en cuarenta segundos y a garabatear. Luego toca acordarse de qué querías dibujar, y si no te acuerdas te roban el punto.',
  minJugadores: 3,
  maxJugadores: 8,
  disponible: true,
  reglas: 'REGLAS-PICTORUSH.md',

  configPorDefecto: { segundos: 2 },

  opcionesConfig: [
    {
      clave: 'segundos',
      etiqueta: 'Segundos por palabra',
      tipo: 'opciones',
      valores: SEGUNDOS,
      ayudas: {
        1: 'Como en la caja: imposible y muy gracioso',
        2: 'Lo normal en un móvil',
        3: 'Casi se puede dibujar algo',
      },
    },
  ],

  normalizarConfig(config = {}) {
    const segundos = SEGUNDOS.includes(Number(config.segundos)) ? Number(config.segundos) : 2;
    return { segundos };
  },

  // Los dibujos se guardan solos mientras corre el reloj: no hace falta
  // avisar a toda la sala cada vez que alguien levanta el dedo.
  accionesCalladas: ['dibujo'],

  crear(jugadores, config) {
    const estado = {
      config: pictorush.normalizarConfig(config),
      ronda: 1,
      rondas: jugadores.length,
      cuantas: CUANTAS,
      mazo: barajar(PALABRAS.map((_, i) => i)),
      puntos: Object.fromEntries(jugadores.map((j) => [j.id, 0])),
      ganadores: null,
      cortada: false,
    };
    nuevaRonda(estado, jugadores);
    return estado;
  },

  vencimiento(estado) {
    return estado.fase === 'dibujando' ? estado.fin : null;
  },

  tick(estado, api) {
    if (estado.fase === 'dibujando' && Date.now() >= estado.fin) {
      montarPreguntas(estado);
      siguientePregunta(estado, api);
    }
  },

  accion(estado, jugadorId, accion, api) {
    const esAnfitrion = api.esAnfitrion(jugadorId);
    const esLector = jugadorId === estado.lector;
    const pregunta = preguntaAhora(estado);

    switch (accion?.tipo) {
      // Se guarda cada garabato en cuanto se pasa a la palabra siguiente.
      case 'dibujo': {
        if (estado.fase !== 'dibujando') return;
        const hoja = estado.hojas[jugadorId];
        if (!hoja) return;
        const indice = Number(accion.indice);
        if (!Number.isInteger(indice) || indice < 0 || indice >= CUANTAS) return;
        hoja[indice] = Array.isArray(accion.trazos) ? accion.trazos.slice(0, 40) : [];
        return;
      }

      // "No me acuerdo": pasa directo a la campana.
      case 'paso': {
        if (estado.fase !== 'preguntando' || !pregunta) return;
        if (jugadorId !== pregunta.jugador) return;
        if (quedaAlguien(estado)) estado.fase = 'campana';
        else siguientePregunta(estado, api);
        return;
      }

      // El lector solo dice si vale o no vale. Las respuestas van en voz alta.
      case 'juzgar': {
        if (!esLector || !pregunta) return;
        const acierto = Boolean(accion.acierto);

        if (estado.fase === 'preguntando') {
          if (acierto) {
            sumar(estado, pregunta.jugador, ACIERTO);
            siguientePregunta(estado, api);
            return;
          }
          if (quedaAlguien(estado)) estado.fase = 'campana';
          else siguientePregunta(estado, api);
          return;
        }

        if (estado.fase === 'campana' && estado.pulsador) {
          const quien = estado.pulsador;
          if (acierto) {
            sumar(estado, quien, CAMPANA);
            siguientePregunta(estado, api);
            return;
          }
          sumar(estado, quien, PENALIZACION);
          estado.yaProbaron.push(quien);
          estado.pulsador = null;
          if (!quedaAlguien(estado)) siguientePregunta(estado, api);
        }
        return;
      }

      case 'campana': {
        if (estado.fase !== 'campana' || estado.pulsador) return;
        if (!puedeTocar(estado, jugadorId)) return;
        estado.pulsador = jugadorId;
        return;
      }

      // Nadie lo sabe: a la siguiente.
      case 'nadie': {
        if (!esLector || estado.fase !== 'campana') return;
        siguientePregunta(estado, api);
        return;
      }

      case 'siguienteRonda': {
        if (estado.fase !== 'resultados' || !esAnfitrion) return;
        estado.ronda += 1;
        nuevaRonda(estado, api.jugadores());
        return;
      }

      case 'revancha': {
        if (estado.fase !== 'final' || !esAnfitrion) return;
        const jugadores = api.jugadores();
        estado.ronda = 1;
        estado.rondas = jugadores.length;
        estado.puntos = Object.fromEntries(jugadores.map((j) => [j.id, 0]));
        estado.ganadores = null;
        estado.cortada = false;
        nuevaRonda(estado, jugadores);
        return;
      }

      case 'terminarPartida': {
        if (!esAnfitrion || estado.fase === 'final') return;
        estado.cortada = estado.fase !== 'resultados';
        const jugadores = api.jugadores();
        const mejor = Math.max(0, ...jugadores.map((j) => estado.puntos[j.id] ?? 0));
        estado.ganadores = mejor > 0
          ? jugadores.filter((j) => (estado.puntos[j.id] ?? 0) === mejor).map((j) => j.id)
          : null;
        estado.fase = 'final';
        return;
      }

      default:
    }
  },

  alEntrarJugador(estado, jugadorId) {
    estado.puntos[jugadorId] ??= 0;
  },

  // Si se va el lector no hay quien lleve las respuestas: la ronda se anula.
  alSalirJugador(estado, jugadorId, api) {
    if (estado.fase === 'resultados' || estado.fase === 'final') return;

    if (jugadorId === estado.lector) {
      estado.anulada = true;
      for (const id of estado.orden) {
        estado.puntos[id] = (estado.puntos[id] ?? 0) - (estado.puntosRonda[id] ?? 0);
      }
      estado.puntosRonda = Object.fromEntries(estado.orden.map((id) => [id, 0]));
      terminarRonda(estado, api);
      return;
    }

    estado.orden = estado.orden.filter((id) => id !== jugadorId);
    estado.yaProbaron = estado.yaProbaron.filter((id) => id !== jugadorId);
    if (estado.pulsador === jugadorId) estado.pulsador = null;

    if (estado.fase === 'campana' && !estado.pulsador && !quedaAlguien(estado)) {
      siguientePregunta(estado, api);
      return;
    }
    const pregunta = preguntaAhora(estado);
    if (estado.fase === 'preguntando' && pregunta?.jugador === jugadorId) {
      siguientePregunta(estado, api);
    }
  },

  estadoPublico(estado, jugadorId) {
    const soyLector = jugadorId === estado.lector;
    const pregunta = preguntaAhora(estado);
    const destapado = estado.fase === 'resultados' || estado.fase === 'final';

    const base = {
      fase: estado.fase,
      ronda: estado.ronda,
      rondas: estado.rondas,
      cuantas: CUANTAS,
      segundos: estado.config.segundos,
      lector: estado.lector,
      soyLector,
      banco: banco(estado),
      inicio: estado.inicio,
      fin: estado.fin,
      miHoja: estado.hojas[jugadorId] ?? null,
      puntos: estado.puntos,
      puntosRonda: estado.puntosRonda,
      ganadores: estado.ganadores,
      anulada: Boolean(estado.anulada),
      cortada: Boolean(estado.cortada),
      vueltas: estado.vueltas ?? vueltasDe(estado.orden.length),
      acierto: ACIERTO,
      premioCampana: CAMPANA,
      castigoCampana: PENALIZACION,
    };

    // Mientras se dibuja las ve todo el mundo, que para eso hay que
    // dibujarlas. En cuanto empiezan las preguntas se las queda el lector,
    // que es quien dice si una respuesta vale.
    if (soyLector || destapado || estado.fase === 'dibujando') base.palabras = estado.palabras;

    if (estado.fase === 'preguntando' || estado.fase === 'campana') {
      base.pregunta = pregunta ? { ...pregunta } : null;
      base.vaPor = estado.turno + 1;
      base.cuantasPreguntas = estado.cola.length;
      base.pulsador = estado.pulsador;
      base.yaProbaron = estado.yaProbaron;
      base.puedoTocar = puedeTocar(estado, jugadorId);
      // La palabra de la pregunta es el secreto de la ronda: solo el lector.
      if (soyLector && pregunta) base.palabra = estado.palabras[pregunta.indice];
    }

    return base;
  },

  puntuaciones(estado) {
    return estado.puntos;
  },
};

export default pictorush;
