// Chao Pescao - adaptacion de Sounds Fishy (Big Potato Games), en castellano
// publicado por Mercurio.
//
// Uno hace de pescador y lee una pregunta rara sin ver la respuesta. Los demas
// si la ven, pero solo uno tiene el pez azul y debe decir la verdad: el resto
// lleva pez rojo y tiene que inventarse algo que cuele. Luego el pescador va
// diciendo "¡chao pescao!" a quien crea que miente.
//
// Decisiones propias (ver REGLAS-PESCAO.md): las respuestas se dicen en voz
// alta, como en la mesa; el movil reparte los peces, guarda la pregunta y
// lleva los puntos.

import { alAzar, aVeces } from '../../lib/bots.js';

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));

const { preguntas: PREGUNTAS } = JSON.parse(
  fs.readFileSync(path.join(AQUI, 'preguntas.json'), 'utf8'),
);

const VUELTAS = [1, 2];

function barajar(array) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}

function siguientePregunta(estado) {
  if (!estado.mazo?.length) estado.mazo = barajar(PREGUNTAS.map((_, i) => i));
  return PREGUNTAS[estado.mazo.pop()];
}

// Los que contestan: todos menos el pescador.
const banco = (estado) => estado.orden.filter((id) => id !== estado.pescador);
const rojos = (estado) => banco(estado).filter((id) => id !== estado.azul);

function nuevaRonda(estado, jugadores) {
  estado.orden = jugadores.map((j) => j.id);
  estado.pescador = estado.orden[(estado.ronda - 1) % estado.orden.length];

  const contestan = banco(estado);
  estado.azul = contestan[Math.floor(Math.random() * contestan.length)] ?? null;
  estado.pregunta = siguientePregunta(estado);

  estado.fase = 'leyendo';
  estado.pillados = [];
  estado.fallo = null;
  estado.puntosRonda = Object.fromEntries(estado.orden.map((id) => [id, 0]));
}

function terminarRonda(estado, api) {
  // El pescador se lleva un punto por cada mentiroso pillado, pero si pica
  // con el del pez azul se queda sin nada.
  estado.puntosRonda[estado.pescador] = estado.fallo ? 0 : estado.pillados.length;

  // Los mentirosos que han colado la mentira puntuan, y el azul puntua si ha
  // conseguido que le señalen a el.
  for (const id of rojos(estado)) {
    if (!estado.pillados.includes(id)) estado.puntosRonda[id] = 1;
  }
  if (estado.fallo && estado.azul) estado.puntosRonda[estado.azul] = 1;

  for (const j of api.jugadores()) {
    estado.puntos[j.id] = (estado.puntos[j.id] ?? 0) + (estado.puntosRonda[j.id] ?? 0);
  }

  if (estado.ronda >= estado.rondas) {
    const mejor = Math.max(0, ...api.jugadores().map((j) => estado.puntos[j.id] ?? 0));
    estado.ganadores = api.jugadores()
      .filter((j) => (estado.puntos[j.id] ?? 0) === mejor)
      .map((j) => j.id);
    estado.fase = 'final';
  } else {
    estado.fase = 'resultados';
  }
}

// -------------------------------------------------------------------- modulo

const pescao = {
  id: 'pescao',
  nombre: 'Chao Pescao',
  descripcion: 'Uno lee una pregunta rara sin ver la respuesta. Los demás sí la ven, pero solo uno tiene que decir la verdad: el resto se la inventa.',
  minJugadores: 4,
  maxJugadores: 10,
  disponible: true,
  reglas: 'REGLAS-PESCAO.md',

  configPorDefecto: { vueltas: 1 },

  opcionesConfig: [
    {
      clave: 'vueltas',
      etiqueta: 'Veces que pesca cada uno',
      tipo: 'opciones',
      valores: VUELTAS,
      ayudas: {
        1: 'Una ronda por cabeza',
        2: 'Dos rondas por cabeza, partida larga',
      },
    },
  ],

  normalizarConfig(config = {}) {
    const vueltas = VUELTAS.includes(Number(config.vueltas)) ? Number(config.vueltas) : 1;
    return { vueltas };
  },

  crear(jugadores, config) {
    const estado = {
      config: pescao.normalizarConfig(config),
      ronda: 1,
      rondas: jugadores.length * pescao.normalizarConfig(config).vueltas,
      mazo: barajar(PREGUNTAS.map((_, i) => i)),
      puntos: Object.fromEntries(jugadores.map((j) => [j.id, 0])),
      ganadores: null,
    };
    nuevaRonda(estado, jugadores);
    return estado;
  },

  // Aqui no corre el reloj: se habla.
  vencimiento() { return null; },
  tick() {},

  accion(estado, jugadorId, accion, api) {
    const esAnfitrion = api.esAnfitrion(jugadorId);
    const esPescador = jugadorId === estado.pescador;

    switch (accion?.tipo) {
      // Ya han contestado todos: empieza la pesca.
      case 'empezarPesca': {
        if (estado.fase !== 'leyendo' || !esPescador) return;
        estado.fase = 'pescando';
        return;
      }

      case 'pescar': {
        if (estado.fase !== 'pescando' || !esPescador) return;
        const aQuien = String(accion.jugador ?? '');
        if (!banco(estado).includes(aQuien) || estado.pillados.includes(aQuien)) return;

        if (aQuien === estado.azul) {
          estado.fallo = aQuien;
          terminarRonda(estado, api);
          return;
        }
        estado.pillados.push(aQuien);
        // Si los pilla a todos, se acabo: solo queda el que dice la verdad.
        if (estado.pillados.length >= rojos(estado).length) terminarRonda(estado, api);
        return;
      }

      // Por si el pescador se rinde y prefiere no arriesgar mas.
      case 'plantarse': {
        if (estado.fase !== 'pescando' || !esPescador) return;
        terminarRonda(estado, api);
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
        estado.rondas = jugadores.length * estado.config.vueltas;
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

  // Si se va el pescador a mitad de ronda no hay quien siga: se corta la
  // ronda y el anfitrion reparte otra.
  alSalirJugador(estado, jugadorId, api) {
    if (estado.fase !== 'leyendo' && estado.fase !== 'pescando') return;
    if (jugadorId === estado.pescador || jugadorId === estado.azul) {
      estado.anulada = true;
      estado.fallo = null;
      estado.pillados = [];
      estado.puntosRonda = Object.fromEntries(estado.orden.map((id) => [id, 0]));
      estado.fase = estado.ronda >= estado.rondas ? 'final' : 'resultados';
      return;
    }
    estado.orden = estado.orden.filter((id) => id !== jugadorId);
    estado.pillados = estado.pillados.filter((id) => id !== jugadorId);
    if (estado.fase === 'pescando' && estado.pillados.length >= rojos(estado).length) {
      terminarRonda(estado, api);
    }
  },

  estadoPublico(estado, jugadorId) {
    const soyPescador = jugadorId === estado.pescador;
    const enLaRonda = estado.orden.includes(jugadorId);
    const destapado = estado.fase === 'resultados' || estado.fase === 'final';

    const base = {
      fase: estado.fase,
      ronda: estado.ronda,
      rondas: estado.rondas,
      pescador: estado.pescador,
      soyPescador,
      enLaRonda,
      banco: banco(estado),
      pregunta: estado.pregunta?.pregunta ?? '',
      // La respuesta la ve todo el mundo menos el pescador, que es de lo que
      // va el juego.
      respuesta: soyPescador && !destapado ? null : (estado.pregunta?.respuesta ?? ''),
      miPez: soyPescador || !enLaRonda ? null : (jugadorId === estado.azul ? 'azul' : 'rojo'),
      pillados: estado.pillados,
      puntos: estado.puntos,
      puntosRonda: estado.puntosRonda,
      ganadores: estado.ganadores,
      anulada: Boolean(estado.anulada),
      cortada: Boolean(estado.cortada),
    };

    if (!destapado) return base;

    return {
      ...base,
      resultados: {
        ronda: estado.ronda,
        pregunta: estado.pregunta?.pregunta ?? '',
        respuesta: estado.pregunta?.respuesta ?? '',
        pescador: estado.pescador,
        azul: estado.azul,
        pillados: estado.pillados,
        fallo: estado.fallo,
        rojos: rojos(estado),
        puntosRonda: estado.puntosRonda,
      },
    };
  },

  // El bot solo sabe hacer de pescador, y pesca a bulto. Lo de inventarse la
  // respuesta lo hace de viva voz quien juegue con el.
  bot(estado, jugadorId) {
    if (jugadorId !== estado.pescador) return null;

    if (estado.fase === 'leyendo') return { tipo: 'empezarPesca' };

    if (estado.fase === 'pescando') {
      const sueltos = banco(estado).filter((id) => !estado.pillados.includes(id));
      if (!sueltos.length) return { tipo: 'plantarse' };
      // A veces se planta con lo que lleva, como haria cualquiera.
      if (estado.pillados.length && aVeces(0.35)) return { tipo: 'plantarse' };
      return { tipo: 'pescar', jugador: alAzar(sueltos) };
    }

    return null;
  },

  puntuaciones(estado) {
    return estado.puntos;
  },
};

export default pescao;
