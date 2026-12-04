// Fake Artist NY - adaptacion de A Fake Artist Goes to New York (Oink Games).
//
// Todos menos uno saben que hay que dibujar. El que no lo sabe, el farsante,
// solo conoce la categoria y tiene que disimular: dibujar algo que cuele sin
// saber de que va. Cada uno hace UN trazo por turno, se dan dos vueltas a la
// mesa y despues se vota a quien parece el farsante.
//
// Decisiones propias (ver REGLAS-FARSANTE.md): aqui no hay director de juego,
// la palabra la saca el propio juego de una lista, asi que no se queda nadie
// fuera mirando.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { clave } from '../../lib/texto.js';
import { limpiarUnTrazo } from '../../lib/trazos.js';
import { alAzar, unaRaya, unaTonteria } from '../../lib/bots.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const SEGUNDOS = [20, 30, 45, 60];
const METAS = [3, 5, 7];

// La meta se puede fijar a mano, pero por defecto la pone el propio juego:
// con mucha gente cada ronda da 2 puntos como mucho a una persona, asi que
// 5 puntos se quedan cortos y la partida se hace de risa.
const META_AUTO = 'auto';
const JUGADORES_MUCHOS = 8;
const META_MUCHOS = 7;
const META_POCOS = 5;

function metaPara(config, cuantos) {
  if (config.meta !== META_AUTO) return config.meta;
  return cuantos >= JUGADORES_MUCHOS ? META_MUCHOS : META_POCOS;
}

// Dos vueltas a la mesa, como en el juego de mesa.
const VUELTAS = 2;
const SEGUNDOS_ADIVINAR = 60;

// Un color por jugador y un grosor para todos: asi se sabe de quien es cada
// raya y nadie puede esconderse pintando como otro.
const COLORES_JUGADOR = [0, 3, 8, 6, 4, 9, 7, 10, 11, 5];
const GROSOR = 1;

const { temas: TEMAS } = JSON.parse(
  fs.readFileSync(path.join(AQUI, 'temas.json'), 'utf8'),
);

const PARES = TEMAS.flatMap((t) => t.palabras.map((palabra) => ({ categoria: t.categoria, palabra })));

function barajar(array) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}

function siguienteTema(estado) {
  if (!estado.mazo?.length) estado.mazo = barajar(PARES.map((_, i) => i));
  return PARES[estado.mazo.pop()];
}

const totalTurnos = (estado) => estado.orden.length * VUELTAS;
const quienDibuja = (estado) => estado.orden[estado.turno % estado.orden.length] ?? null;

function nuevaRonda(estado, jugadores) {
  const ids = jugadores.map((j) => j.id);

  // El farsante no repite dos rondas seguidas mientras haya a quien elegir.
  const posibles = ids.length > 1 ? ids.filter((id) => id !== estado.falso) : ids;
  estado.falso = posibles[Math.floor(Math.random() * posibles.length)];

  estado.orden = barajar([...ids]);
  estado.colores = Object.fromEntries(estado.orden
    .map((id, i) => [id, COLORES_JUGADOR[i % COLORES_JUGADOR.length]]));

  const tema = siguienteTema(estado);
  estado.categoria = tema.categoria;
  estado.palabra = tema.palabra;

  estado.fase = 'dibujando';
  estado.turno = 0;
  estado.trazos = [];
  estado.votos = {};
  estado.cuenta = null;
  estado.intento = '';
  estado.resultados = null;
  estado.finTurno = Date.now() + estado.config.segundos * 1000;
  estado.finAdivinar = null;
  estado.pausado = false;
  estado.pausadoDesde = null;
}

function avanzarTurno(estado) {
  estado.turno += 1;
  if (estado.turno >= totalTurnos(estado)) {
    estado.fase = 'votando';
    estado.finTurno = null;
  } else {
    estado.finTurno = Date.now() + estado.config.segundos * 1000;
  }
}

// ---------------------------------------------------------------- votacion

function recuento(estado, api) {
  const cuenta = {};
  for (const votado of Object.values(estado.votos)) cuenta[votado] = (cuenta[votado] ?? 0) + 1;
  const mayor = Math.max(0, ...Object.values(cuenta));
  const masVotados = Object.keys(cuenta).filter((id) => cuenta[id] === mayor);
  estado.cuenta = cuenta;

  // Solo le pillan si es el mas votado el solo: si empata con otro, se libra.
  const pillado = mayor > 0 && masVotados.length === 1 && masVotados[0] === estado.falso;

  if (!pillado) {
    terminarRonda(estado, api, { pillado: false, acertada: null });
    return;
  }
  estado.fase = 'adivinando';
  estado.finAdivinar = Date.now() + SEGUNDOS_ADIVINAR * 1000;
}

function terminarRonda(estado, api, { pillado, acertada }) {
  const jugadores = api.jugadores();
  const puntosRonda = Object.fromEntries(jugadores.map((j) => [j.id, 0]));

  // Gana el farsante si no le pillan, y tambien si le pillan pero dice lo que
  // era. Si le pillan y falla, puntuan los demas.
  const ganaElFarsante = !pillado || Boolean(acertada);
  if (ganaElFarsante) {
    if (estado.falso in puntosRonda) puntosRonda[estado.falso] = 2;
  } else {
    for (const id of estado.orden) if (id !== estado.falso && id in puntosRonda) puntosRonda[id] = 1;
  }

  for (const j of jugadores) estado.puntos[j.id] = (estado.puntos[j.id] ?? 0) + puntosRonda[j.id];

  estado.resultados = {
    ronda: estado.ronda,
    categoria: estado.categoria,
    palabra: estado.palabra,
    falso: estado.falso,
    votos: { ...estado.votos },
    cuenta: estado.cuenta ?? {},
    pillado,
    acertada,
    intento: estado.intento,
    ganaElFarsante,
    puntosRonda,
  };

  estado.fase = 'resultados';
  estado.finTurno = null;
  estado.finAdivinar = null;

  const mejor = Math.max(0, ...jugadores.map((j) => estado.puntos[j.id] ?? 0));
  if (mejor >= estado.meta) {
    estado.ganadores = jugadores.filter((j) => (estado.puntos[j.id] ?? 0) === mejor).map((j) => j.id);
    estado.fase = 'final';
  }
}

// -------------------------------------------------------------------- modulo

const farsante = {
  id: 'farsante',
  nombre: 'Fake Artist NY',
  descripcion: 'Todos dibujan lo mismo menos uno, que no sabe lo que es y tiene que disimular. Un trazo por turno, dos vueltas, y a ver quién canta.',
  minJugadores: 4,
  maxJugadores: 10,
  disponible: true,
  reglas: 'REGLAS-FARSANTE.md',

  configPorDefecto: { meta: META_AUTO, segundos: 30 },

  opcionesConfig: [
    {
      clave: 'meta',
      etiqueta: 'Puntos para ganar',
      tipo: 'opciones',
      valores: [META_AUTO, ...METAS],
      etiquetas: { [META_AUTO]: 'Automático' },
      ayudas: {
        [META_AUTO]: `Con ${JUGADORES_MUCHOS} jugadores o más hacen falta ${META_MUCHOS} puntos; con menos, ${META_POCOS}.`,
      },
    },
    { clave: 'segundos', etiqueta: 'Segundos por trazo', tipo: 'opciones', valores: SEGUNDOS },
  ],

  normalizarConfig(config = {}) {
    const base = { ...farsante.configPorDefecto, ...config };
    base.meta = METAS.includes(Number(base.meta)) ? Number(base.meta) : META_AUTO;
    base.segundos = SEGUNDOS.includes(Number(base.segundos)) ? Number(base.segundos) : 30;
    return base;
  },

  crear(jugadores, config) {
    const estado = {
      config: farsante.normalizarConfig(config),
      ronda: 1,
      meta: 0,
      mazo: barajar(PARES.map((_, i) => i)),
      puntos: Object.fromEntries(jugadores.map((j) => [j.id, 0])),
      falso: null,
      ganadores: null,
    };
    estado.meta = metaPara(estado.config, jugadores.length);
    nuevaRonda(estado, jugadores);
    return estado;
  },

  vencimiento(estado) {
    if (estado.pausado) return null;
    if (estado.fase === 'dibujando') return estado.finTurno;
    if (estado.fase === 'adivinando') return estado.finAdivinar;
    return null;
  },

  tick(estado, api) {
    if (estado.fase === 'dibujando' && Date.now() >= estado.finTurno) {
      avanzarTurno(estado); // se le pasó el turno sin pintar
      return;
    }
    if (estado.fase === 'adivinando' && Date.now() >= estado.finAdivinar) {
      terminarRonda(estado, api, { pillado: true, acertada: false });
    }
  },

  accion(estado, jugadorId, accion, api) {
    const esAnfitrion = api.esAnfitrion(jugadorId);
    const deAnfitrion = ['pausa', 'reanudar', 'terminarPartida'];
    if (estado.pausado && !deAnfitrion.includes(accion?.tipo)) return;

    switch (accion?.tipo) {
      // Un trazo y se acabó el turno: es la gracia del juego.
      case 'trazo': {
        if (estado.fase !== 'dibujando' || quienDibuja(estado) !== jugadorId) return;
        const trazo = limpiarUnTrazo(accion.trazos);
        if (!trazo) return;
        trazo.c = estado.colores[jugadorId] ?? 0;
        trazo.w = GROSOR;
        trazo.autor = jugadorId;
        estado.trazos.push(trazo);
        avanzarTurno(estado);
        return;
      }

      case 'voto': {
        if (estado.fase !== 'votando') return;
        if (!estado.orden.includes(jugadorId)) return;
        const votado = String(accion.jugador ?? '');
        if (votado === jugadorId || !estado.orden.includes(votado)) return;
        estado.votos[jugadorId] = votado;

        const faltan = api.jugadoresConectados()
          .filter((j) => estado.orden.includes(j.id) && !estado.votos[j.id]);
        if (faltan.length === 0) recuento(estado, api);
        return;
      }

      case 'cambiarVoto': {
        if (estado.fase !== 'votando') return;
        delete estado.votos[jugadorId];
        return;
      }

      // Por si alguien se ha ido o se ha quedado dormido.
      case 'cerrarVotacion': {
        if (estado.fase !== 'votando' || !esAnfitrion) return;
        if (Object.keys(estado.votos).length === 0) return;
        recuento(estado, api);
        return;
      }

      case 'adivinar': {
        if (estado.fase !== 'adivinando' || jugadorId !== estado.falso) return;
        const texto = String(accion.texto ?? '').slice(0, 40);
        if (!texto.trim()) return;
        estado.intento = texto;
        if (clave(texto) === clave(estado.palabra)) {
          terminarRonda(estado, api, { pillado: true, acertada: true });
        } else {
          // Casi nunca se escribe igual que en la carta: lo decide la mesa.
          estado.fase = 'juicio';
          estado.finAdivinar = null;
        }
        return;
      }

      case 'juzgar': {
        if (estado.fase !== 'juicio' || !esAnfitrion) return;
        terminarRonda(estado, api, { pillado: true, acertada: Boolean(accion.vale) });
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
        estado.ronda = 1;
        estado.puntos = Object.fromEntries(api.jugadores().map((j) => [j.id, 0]));
        estado.ganadores = null;
        estado.cortada = false;
        // Puede haber entrado o salido gente: la meta automatica se recalcula.
        estado.meta = metaPara(estado.config, api.jugadores().length);
        nuevaRonda(estado, api.jugadores());
        return;
      }

      case 'pausa': {
        if (!esAnfitrion || estado.pausado || estado.fase === 'final') return;
        estado.pausado = true;
        estado.pausadoDesde = Date.now();
        return;
      }

      case 'reanudar': {
        if (!esAnfitrion || !estado.pausado) return;
        const parado = Date.now() - estado.pausadoDesde;
        if (estado.finTurno) estado.finTurno += parado;
        if (estado.finAdivinar) estado.finAdivinar += parado;
        estado.pausado = false;
        estado.pausadoDesde = null;
        return;
      }

      case 'terminarPartida': {
        if (!esAnfitrion || estado.fase === 'final') return;
        estado.pausado = false;
        estado.pausadoDesde = null;
        estado.cortada = estado.fase !== 'resultados';
        if (estado.cortada) estado.resultados = null;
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

  // El voto del que se va no cuenta, y si era el ultimo que faltaba por
  // votar, se hace el recuento con lo que hay.
  alSalirJugador(estado, jugadorId, api) {
    if (estado.fase !== 'votando') return;
    delete estado.votos[jugadorId];
    if (Object.keys(estado.votos).length === 0) return;
    const faltan = api.jugadoresConectados()
      .filter((j) => estado.orden.includes(j.id) && !estado.votos[j.id]);
    if (faltan.length === 0) recuento(estado, api);
  },

  alEntrarJugador(estado, jugadorId) {
    estado.puntos[jugadorId] ??= 0;
  },

  estadoPublico(estado, jugadorId, jugadores) {
    const enLaRonda = estado.orden.includes(jugadorId);
    const soyElFalso = enLaRonda && jugadorId === estado.falso;
    const destapado = estado.fase === 'juicio' || estado.fase === 'resultados' || estado.fase === 'final';

    const base = {
      fase: estado.fase,
      ronda: estado.ronda,
      meta: estado.meta,
      segundos: estado.config.segundos,
      categoria: estado.categoria,
      orden: estado.orden,
      colores: estado.colores,
      trazos: estado.trazos,
      turno: estado.turno,
      turnos: totalTurnos(estado),
      vueltas: VUELTAS,
      miColor: estado.colores[jugadorId] ?? null,
      enLaRonda,
      soyElFalso,
      // La palabra la ve todo el que juega menos el farsante, y al destaparse
      // la ve todo el mundo.
      palabra: destapado ? estado.palabra : (enLaRonda && !soyElFalso ? estado.palabra : null),
      puntos: estado.puntos,
      ganadores: estado.ganadores,
      pausado: Boolean(estado.pausado),
      pausadoDesde: estado.pausadoDesde ?? null,
      cortada: Boolean(estado.cortada),
    };

    if (estado.fase === 'dibujando') {
      return { ...base, turnoDe: quienDibuja(estado), finTurno: estado.finTurno };
    }

    if (estado.fase === 'votando') {
      return {
        ...base,
        miVoto: estado.votos[jugadorId] ?? null,
        votantes: jugadores.filter((j) => estado.votos[j.id]).map((j) => j.id),
        faltanPorVotar: estado.orden.filter((id) => !estado.votos[id]).length,
      };
    }

    if (estado.fase === 'adivinando') {
      return { ...base, finAdivinar: estado.finAdivinar, acusado: estado.falso };
    }

    if (estado.fase === 'juicio') {
      return { ...base, intento: estado.intento, acusado: estado.falso };
    }

    return { ...base, resultados: estado.resultados };
  },

  // Pinta una raya donde sea y vota a cualquiera. Si le toca ser el falso,
  // se inventa la palabra, que total.
  bot(estado, jugadorId) {
    if (estado.pausado) return null;

    if (estado.fase === 'dibujando' && quienDibuja(estado) === jugadorId) {
      return { tipo: 'trazo', trazos: unaRaya() };
    }

    if (estado.fase === 'votando') {
      if (!estado.orden.includes(jugadorId) || estado.votos[jugadorId]) return null;
      const otros = estado.orden.filter((id) => id !== jugadorId);
      return { tipo: 'voto', jugador: alAzar(otros) };
    }

    if (estado.fase === 'adivinando' && jugadorId === estado.falso) {
      return { tipo: 'adivinar', texto: unaTonteria() };
    }

    return null;
  },

  puntuaciones(estado) {
    return estado.puntos;
  },
};

export default farsante;
