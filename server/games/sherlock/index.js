// Sherlock 13 - juego de deduccion de Hope S. Hwang (Letheia / Asmodee).
//
// De las 13 cartas de personaje se aparta una sin mirarla: ese es el criminal.
// El resto se reparten entre los jugadores. En tu turno haces una sola cosa:
// preguntar quien tiene un simbolo, preguntar a alguien cuantos tiene de uno,
// o acusar. Quien acusa bien gana; quien acusa mal se queda fuera, aunque sus
// cartas siguen respondiendo.
//
// Decisiones propias (ver REGLAS-SHERLOCK.md): aqui no hay biombo ni lapiz,
// asi que la hoja de indicios la lleva el movil y apunta sola lo que se ha
// dicho en voz alta. Deducir sigue siendo cosa tuya.

import { alAzar, aVeces } from '../../lib/bots.js';

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));

const { simbolos: SIMBOLOS, personajes: PERSONAJES } = JSON.parse(
  fs.readFileSync(path.join(AQUI, 'personajes.json'), 'utf8'),
);

const PORSIMBOLO = new Map(SIMBOLOS.map((s) => [s.id, s]));
const PORPERSONAJE = new Map(PERSONAJES.map((p) => [p.id, p]));

// 12 cartas entre 3 o 4 jugadores: a 4 o a 3. El juego no da para mas.
const MIN = 3;
const MAX = 4;

const MODOS = ['normal', 'expertos'];

function barajar(array) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}

const cartasDe = (estado, jugadorId) => estado.manos[jugadorId] ?? [];

// En el modo de expertos la ultima carta de la mano no cuenta al responder, y
// como la mano rota en cada turno, la carta muda va cambiando.
function cartasQueResponden(estado, jugadorId) {
  const mano = cartasDe(estado, jugadorId);
  if (estado.config.modo !== 'expertos' || mano.length < 2) return mano;
  return mano.slice(0, -1);
}

// Al empezar tu turno, tu primera carta se va al final. Tambien si te lo
// saltas por haber acusado mal.
function rotarMano(estado, jugadorId) {
  if (estado.config.modo !== 'expertos') return;
  const mano = estado.manos[jugadorId];
  if (mano?.length > 1) mano.push(mano.shift());
}

// Cuantos simbolos de un tipo hay en la mano de alguien, contando los de cada
// carta: un personaje puede llevar el mismo simbolo una vez como mucho, pero
// varias cartas pueden llevarlo.
function cuantosTiene(estado, jugadorId, simbolo) {
  return cartasQueResponden(estado, jugadorId)
    .filter((id) => PORPERSONAJE.get(id)?.simbolos.includes(simbolo)).length;
}

const enJuego = (estado) => estado.orden.filter((id) => !estado.fuera.includes(id));

function nuevaMano(estado, jugadores) {
  const ids = jugadores.map((j) => j.id);
  estado.orden = barajar([...ids]);

  const mazo = barajar(PERSONAJES.map((p) => p.id));
  estado.criminal = mazo.pop();

  const porCabeza = Math.floor(mazo.length / estado.orden.length);
  estado.manos = {};
  for (const id of estado.orden) estado.manos[id] = mazo.splice(0, porCabeza);
  // Con 3 o 4 jugadores no sobra ninguna; se guardan por si acaso.
  estado.sobras = mazo;

  estado.turno = 0;
  rotarMano(estado, estado.orden[0]); // el primero tambien empieza su turno
  estado.fuera = [];
  estado.registro = [];
  estado.fase = 'jugando';
  estado.ganador = null;
  estado.motivo = null;
  estado.anulada = false;
}

function avanzarTurno(estado) {
  const vivos = enJuego(estado);
  if (vivos.length === 0) return;
  for (let i = 1; i <= estado.orden.length; i++) {
    const siguiente = (estado.turno + i) % estado.orden.length;
    const id = estado.orden[siguiente];
    // Rota aunque se salte el turno: es lo que dice la variante.
    rotarMano(estado, id);
    if (!estado.fuera.includes(id)) {
      estado.turno = siguiente;
      return;
    }
  }
}

function anotar(estado, entrada) {
  estado.registro.push({ n: estado.registro.length + 1, ...entrada });
}

function terminarMano(estado, api, ganador, motivo) {
  estado.fase = 'final';
  estado.ganador = ganador;
  estado.motivo = motivo;
  if (ganador) estado.puntos[ganador] = (estado.puntos[ganador] ?? 0) + 1;
  for (const j of api.jugadores()) estado.puntos[j.id] ??= 0;
}

// -------------------------------------------------------------------- modulo

const sherlock = {
  id: 'sherlock',
  nombre: 'Sherlock 13',
  descripcion: 'Uno de los trece sospechosos es el culpable y nadie lo tiene en la mano. Pregunta por los símbolos, tacha personajes y acusa antes que nadie.',
  coleccion: 'cartas',
  minJugadores: MIN,
  maxJugadores: MAX,
  disponible: true,
  reglas: 'REGLAS-SHERLOCK.md',

  configPorDefecto: { modo: 'normal' },

  opcionesConfig: [
    {
      clave: 'modo',
      etiqueta: 'Dificultad',
      tipo: 'opciones',
      valores: MODOS,
      etiquetas: { normal: 'Normal', expertos: 'Expertos' },
      ayudas: {
        normal: 'Contestas con toda tu mano',
        expertos: 'Tu última carta no cuenta al responder, y la mano rota en cada turno tuyo',
      },
    },
  ],

  normalizarConfig(config = {}) {
    const modo = MODOS.includes(config.modo) ? config.modo : 'normal';
    return { modo };
  },

  crear(jugadores, config) {
    const estado = {
      config: sherlock.normalizarConfig(config),
      mano: 1,
      puntos: Object.fromEntries(jugadores.map((j) => [j.id, 0])),
      notas: {},
    };
    nuevaMano(estado, jugadores);
    return estado;
  },

  // Aqui no hay reloj: se juega por turnos y cada uno se toma lo que necesita.
  vencimiento() { return null; },
  tick() {},

  accion(estado, jugadorId, accion, api) {
    const esAnfitrion = api.esAnfitrion(jugadorId);
    const leToca = estado.fase === 'jugando'
      && estado.orden[estado.turno] === jugadorId
      && !estado.fuera.includes(jugadorId);

    switch (accion?.tipo) {
      // Indagacion 1: quien de los demas tiene este simbolo (sin decir cuantos).
      case 'quienTiene': {
        if (!leToca) return;
        const simbolo = String(accion.simbolo ?? '');
        if (!PORSIMBOLO.has(simbolo)) return;
        const conEse = estado.orden
          .filter((id) => id !== jugadorId && cuantosTiene(estado, id, simbolo) > 0);
        anotar(estado, { tipo: 'quien', quien: jugadorId, simbolo, respuesta: conEse });
        avanzarTurno(estado);
        return;
      }

      // Indagacion 2: cuantos de este simbolo tiene uno en concreto.
      case 'cuantosTiene': {
        if (!leToca) return;
        const simbolo = String(accion.simbolo ?? '');
        const aQuien = String(accion.jugador ?? '');
        if (!PORSIMBOLO.has(simbolo)) return;
        if (aQuien === jugadorId || !estado.orden.includes(aQuien)) return;
        anotar(estado, {
          tipo: 'cuantos',
          quien: jugadorId,
          aQuien,
          simbolo,
          respuesta: cuantosTiene(estado, aQuien, simbolo),
        });
        avanzarTurno(estado);
        return;
      }

      case 'acusar': {
        if (!leToca) return;
        const personaje = String(accion.personaje ?? '');
        if (!PORPERSONAJE.has(personaje)) return;
        const acierta = personaje === estado.criminal;
        anotar(estado, { tipo: 'acusa', quien: jugadorId, personaje, acierta });

        if (acierta) {
          terminarMano(estado, api, jugadorId, 'acierto');
          return;
        }
        // Falla: se queda fuera, pero sus cartas siguen contestando.
        estado.fuera.push(jugadorId);
        const vivos = enJuego(estado);
        if (vivos.length === 1) {
          terminarMano(estado, api, vivos[0], 'ultimo');
          return;
        }
        if (vivos.length === 0) {
          terminarMano(estado, api, null, 'nadie');
          return;
        }
        avanzarTurno(estado);
        return;
      }

      // Por si alguien se queda mirando el movil sin jugar.
      case 'pasarTurno': {
        if (estado.fase !== 'jugando' || !esAnfitrion) return;
        anotar(estado, { tipo: 'pasa', quien: estado.orden[estado.turno] });
        avanzarTurno(estado);
        return;
      }

      case 'siguienteMano': {
        if (estado.fase !== 'final' || !esAnfitrion) return;
        estado.mano += 1;
        nuevaMano(estado, api.jugadores());
        return;
      }

      case 'terminarPartida': {
        if (!esAnfitrion || estado.fase === 'final') return;
        estado.fase = 'final';
        estado.anulada = true;
        estado.ganador = null;
        estado.motivo = 'cortada';
        return;
      }

      default:
    }
  },

  alEntrarJugador(estado, jugadorId) {
    estado.puntos[jugadorId] ??= 0;
  },

  // Si se va alguien a mitad de mano, sus cartas desaparecen de la mesa y la
  // deduccion se queda coja: la mano se anula y el anfitrion reparte otra.
  alSalirJugador(estado, jugadorId) {
    if (estado.fase !== 'jugando') return;
    if (!estado.orden.includes(jugadorId)) return;
    estado.fase = 'final';
    estado.anulada = true;
    estado.ganador = null;
    estado.motivo = 'sevaalguien';
  },

  estadoPublico(estado, jugadorId) {
    const enLaMano = estado.orden.includes(jugadorId);
    const estoyFuera = estado.fuera.includes(jugadorId);
    const final = estado.fase === 'final';

    return {
      fase: estado.fase,
      mano: estado.mano,
      modo: estado.config.modo,
      catalogo: { simbolos: SIMBOLOS, personajes: PERSONAJES },
      orden: estado.orden,
      turno: estado.turno,
      turnoDe: final ? null : estado.orden[estado.turno] ?? null,
      meToca: !final && !estoyFuera && estado.orden[estado.turno] === jugadorId,
      enLaMano,
      estoyFuera,
      fuera: estado.fuera,
      cartas: estado.manos[jugadorId] ?? [],
      cuantasCartas: Object.fromEntries(estado.orden.map((id) => [id, cartasDe(estado, id).length])),
      registro: estado.registro,
      puntos: estado.puntos,
      // El que acusa mal mira la carta del criminal, como en la mesa. Y al
      // final la ve todo el mundo.
      criminal: final || estoyFuera ? estado.criminal : null,
      anulada: Boolean(estado.anulada),
      resultados: final
        ? {
          ganador: estado.ganador,
          motivo: estado.motivo,
          criminal: estado.criminal,
          manos: estado.manos,
        }
        : null,
    };
  },

  // Pregunta por un simbolo al azar y, de vez en cuando, acusa a un
  // personaje que no haya salido. Deducir, lo que se dice deducir, nada.
  bot(estado, jugadorId) {
    if (estado.fase !== 'jugando') return null;
    if (estado.orden[estado.turno] !== jugadorId) return null;
    if (estado.fuera.includes(jugadorId)) return null;

    const mios = new Set(cartasDe(estado, jugadorId));
    const sospechosos = PERSONAJES.map((p) => p.id).filter((id) => !mios.has(id));

    // Cuantas mas preguntas lleva la mano, mas se anima a acusar.
    const acusa = sospechosos.length && aVeces(0.08 + (estado.registro?.length ?? 0) * 0.02);
    if (acusa) return { tipo: 'acusar', personaje: alAzar(sospechosos) };

    const simbolo = alAzar(SIMBOLOS.map((s) => s.id));
    if (aVeces(0.5)) {
      const otros = estado.orden.filter((id) => id !== jugadorId);
      return { tipo: 'cuantosTiene', simbolo, jugador: alAzar(otros) };
    }
    return { tipo: 'quienTiene', simbolo };
  },

  puntuaciones(estado) {
    return estado.puntos;
  },
};

export default sherlock;
