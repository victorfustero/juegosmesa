// Unanimo - adaptacion del juego de Ora y Theo Coster (Cocktail Games, en
// castellano BrainPicnic).
//
// Sale un tema y todos escriben a la vez las palabras que les vienen a la
// cabeza. No se trata de ser original: se trata de coincidir. Cada palabra
// vale tantos puntos como jugadores la hayan escrito, y la que no comparte
// nadie no vale nada. Quien coincide mucho en una misma ronda se lleva un
// bono de 5 puntos.
//
// Decisiones propias (ver REGLAS-UNANIMO.md): el servidor agrupa las palabras
// iguales y el anfitrion une a mano las que sean la misma cosa escrita de otra
// forma ("playa" y "playas") y anula las que no valgan.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { clave } from '../../lib/texto.js';
import { tonterias } from '../../lib/bots.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const DURACIONES = [60, 90, 120, 180];
const PALABRAS = [5, 6, 8, 10];

// Bono por coincidir mucho en una ronda, como en el juego original: cuantos
// mas jugadores hay, mas puntos hacen falta para llevarselo.
const BONUS = 5;
const UMBRALES = { 3: 12, 4: 15, 5: 18, 6: 20, 7: 22, 8: 24 };

const { temas: TEMAS } = JSON.parse(
  fs.readFileSync(path.join(AQUI, 'temas.json'), 'utf8'),
);

function umbralDe(cuantos) {
  return UMBRALES[Math.max(3, Math.min(8, cuantos))];
}

function barajar(array) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}

function siguienteTema(estado) {
  if (estado.mazo.length === 0) estado.mazo = barajar(TEMAS.map((_, i) => i));
  return TEMAS[estado.mazo.pop()];
}

function nuevaRonda(estado) {
  estado.fase = 'escribiendo';
  estado.tema = siguienteTema(estado);
  estado.finRonda = Date.now() + estado.config.duracion * 1000;
  estado.respuestas = {};
  estado.grupos = null;
  estado.resultados = null;
  estado.pausado = false;
  estado.pausadoDesde = null;
}

function misPalabras(estado, jugadorId) {
  const guardadas = estado.respuestas[jugadorId]?.palabras;
  const lista = Array.isArray(guardadas) ? guardadas : [];
  return Array.from({ length: estado.config.palabras }, (_, i) => String(lista[i] ?? ''));
}

// ------------------------------------------------------------- agrupaciones

// Junta las palabras que coinciden letra por letra (sin tildes ni mayusculas).
// Si alguien repite la misma palabra en dos huecos, cuenta una sola vez.
function agrupar(estado, jugadores) {
  const porClave = new Map();
  let n = 0;

  for (const jugador of jugadores) {
    const vistas = new Set();
    for (const palabra of misPalabras(estado, jugador.id)) {
      const texto = palabra.trim();
      const k = clave(texto);
      if (!k || vistas.has(k)) continue;
      vistas.add(k);
      if (!porClave.has(k)) porClave.set(k, { id: `g${n++}`, etiqueta: texto, miembros: [], anulado: false });
      porClave.get(k).miembros.push({ jugadorId: jugador.id, texto });
    }
  }

  estado.grupos = ordenar(Array.from(porClave.values()));
  estado.sinEscribir = jugadores
    .filter((j) => misPalabras(estado, j.id).every((p) => !clave(p)))
    .map((j) => j.id);
}

function ordenar(grupos) {
  return [...grupos].sort((a, b) => b.miembros.length - a.miembros.length
    || a.etiqueta.localeCompare(b.etiqueta, 'es'));
}

function cerrarEscritura(estado, api) {
  agrupar(estado, api.jugadores());
  estado.fase = 'revision';
  estado.finRonda = null;
}

// ---------------------------------------------------------------- puntuacion

function puntuar(estado, api) {
  const jugadores = api.jugadores();
  const umbral = umbralDe(jugadores.length);
  const puntosRonda = Object.fromEntries(jugadores.map((j) => [j.id, 0]));
  const grupos = ordenar(estado.grupos);

  for (const grupo of grupos) {
    // Una palabra vale tantos puntos como jugadores la hayan escrito. La que
    // no comparte nadie no vale nada.
    const vale = !grupo.anulado && grupo.miembros.length >= 2 ? grupo.miembros.length : 0;
    grupo.puntos = vale;
    for (const m of grupo.miembros) puntosRonda[m.jugadorId] += vale;
  }

  const bonusPara = jugadores.filter((j) => puntosRonda[j.id] >= umbral).map((j) => j.id);
  for (const id of bonusPara) puntosRonda[id] += BONUS;
  for (const j of jugadores) estado.puntos[j.id] = (estado.puntos[j.id] ?? 0) + puntosRonda[j.id];

  estado.resultados = {
    ronda: estado.ronda,
    tema: estado.tema,
    umbral,
    bonus: BONUS,
    bonusPara,
    puntosRonda,
    sinEscribir: estado.sinEscribir ?? [],
    grupos: grupos.map((g) => ({
      etiqueta: g.etiqueta,
      miembros: g.miembros,
      puntos: g.puntos,
      anulado: Boolean(g.anulado),
    })),
  };

  if (estado.ronda >= estado.config.rondas) {
    const mejor = Math.max(...jugadores.map((j) => estado.puntos[j.id] ?? 0));
    estado.ganadores = jugadores.filter((j) => (estado.puntos[j.id] ?? 0) === mejor).map((j) => j.id);
    estado.fase = 'final';
  } else {
    estado.fase = 'resultados';
  }
}

// -------------------------------------------------------------------- modulo

const unanimo = {
  id: 'unanimo',
  nombre: 'Unánimo',
  descripcion: 'Sale un tema y escribes las palabras que se te ocurren. No se trata de ser original, sino de coincidir: cada palabra vale tantos puntos como gente la haya escrito.',
  minJugadores: 3,
  maxJugadores: 8,
  disponible: true,
  reglas: 'REGLAS-UNANIMO.md',
  accionesCalladas: ['palabra'],

  configPorDefecto: { rondas: 3, duracion: 90, palabras: 8 },

  opcionesConfig: [
    { clave: 'rondas', etiqueta: 'Rondas', tipo: 'numero', min: 1, max: 6 },
    { clave: 'duracion', etiqueta: 'Segundos por tema', tipo: 'opciones', valores: DURACIONES },
    { clave: 'palabras', etiqueta: 'Palabras por ronda', tipo: 'opciones', valores: PALABRAS },
  ],

  normalizarConfig(config = {}) {
    const base = { ...unanimo.configPorDefecto, ...config };
    base.rondas = Math.max(1, Math.min(6, Math.round(Number(base.rondas) || 3)));
    base.duracion = DURACIONES.includes(Number(base.duracion)) ? Number(base.duracion) : 90;
    base.palabras = PALABRAS.includes(Number(base.palabras)) ? Number(base.palabras) : 8;
    return base;
  },

  crear(jugadores, config) {
    const estado = {
      config: unanimo.normalizarConfig(config),
      ronda: 1,
      mazo: barajar(TEMAS.map((_, i) => i)),
      puntos: Object.fromEntries(jugadores.map((j) => [j.id, 0])),
      ganadores: null,
    };
    nuevaRonda(estado);
    return estado;
  },

  vencimiento(estado) {
    if (estado.pausado) return null;
    return estado.fase === 'escribiendo' ? estado.finRonda : null;
  },

  tick(estado, api) {
    if (estado.fase === 'escribiendo' && Date.now() >= estado.finRonda) {
      cerrarEscritura(estado, api);
    }
  },

  accion(estado, jugadorId, accion, api) {
    const esAnfitrion = api.esAnfitrion(jugadorId);
    const deAnfitrion = ['pausa', 'reanudar', 'terminarPartida'];
    if (estado.pausado && !deAnfitrion.includes(accion?.tipo)) return;

    switch (accion?.tipo) {
      // Se va guardando palabra a palabra, para no perder nada si se corta.
      case 'palabra': {
        if (estado.fase !== 'escribiendo') return;
        const i = Number(accion.indice);
        if (!Number.isInteger(i) || i < 0 || i >= estado.config.palabras) return;
        const mia = estado.respuestas[jugadorId] ??= { palabras: [], listo: false };
        if (mia.listo) return;
        mia.palabras[i] = String(accion.texto ?? '').slice(0, 30);
        return;
      }

      case 'listo': {
        if (estado.fase !== 'escribiendo') return;
        const mia = estado.respuestas[jugadorId] ??= { palabras: [], listo: false };
        if (mia.listo) return;
        // Se puede terminar sin rellenar todas, pero no con la hoja en blanco.
        if (misPalabras(estado, jugadorId).every((p) => !clave(p))) return;
        mia.listo = true;
        if (api.jugadoresConectados().every((j) => estado.respuestas[j.id]?.listo)) {
          cerrarEscritura(estado, api);
        }
        return;
      }

      case 'seguir': {
        if (estado.fase !== 'escribiendo') return;
        const mia = estado.respuestas[jugadorId];
        if (mia) mia.listo = false;
        return;
      }

      // El anfitrion junta dos palabras que son la misma cosa.
      case 'unir': {
        if (estado.fase !== 'revision' || !esAnfitrion) return;
        const origen = estado.grupos.find((g) => g.id === accion.origen);
        const destino = estado.grupos.find((g) => g.id === accion.destino);
        if (!origen || !destino || origen === destino) return;
        destino.miembros.push(...origen.miembros);
        destino.anulado = destino.anulado && origen.anulado;
        estado.grupos = ordenar(estado.grupos.filter((g) => g !== origen));
        return;
      }

      // ...y tacha la que no vale: la del propio tema, un numero, una trampa.
      case 'anular': {
        if (estado.fase !== 'revision' || !esAnfitrion) return;
        const grupo = estado.grupos.find((g) => g.id === accion.grupo);
        if (grupo) grupo.anulado = !grupo.anulado;
        return;
      }

      case 'deshacerRepaso': {
        if (estado.fase !== 'revision' || !esAnfitrion) return;
        agrupar(estado, api.jugadores());
        return;
      }

      case 'puntuar': {
        if (estado.fase !== 'revision' || !esAnfitrion) return;
        puntuar(estado, api);
        return;
      }

      case 'siguienteRonda': {
        if (estado.fase !== 'resultados' || !esAnfitrion) return;
        estado.ronda += 1;
        nuevaRonda(estado);
        return;
      }

      case 'revancha': {
        if (estado.fase !== 'final' || !esAnfitrion) return;
        estado.ronda = 1;
        estado.puntos = Object.fromEntries(api.jugadores().map((j) => [j.id, 0]));
        estado.ganadores = null;
        estado.cortada = false;
        nuevaRonda(estado);
        return;
      }

      case 'pausa': {
        if (!esAnfitrion || estado.pausado || estado.fase !== 'escribiendo') return;
        estado.pausado = true;
        estado.pausadoDesde = Date.now();
        return;
      }

      case 'reanudar': {
        if (!esAnfitrion || !estado.pausado) return;
        if (estado.finRonda) estado.finRonda += Date.now() - estado.pausadoDesde;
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

  // El que se va deja de contar para cerrar la escritura.
  alSalirJugador(estado, jugadorId, api) {
    if (estado.fase !== 'escribiendo') return;
    const quedan = api.jugadoresConectados();
    if (quedan.length && quedan.every((j) => estado.respuestas[j.id]?.listo)) {
      cerrarEscritura(estado, api);
    }
  },

  alEntrarJugador(estado, jugadorId) {
    estado.puntos[jugadorId] ??= 0;
  },

  estadoPublico(estado, jugadorId, jugadores) {
    const base = {
      fase: estado.fase,
      ronda: estado.ronda,
      rondas: estado.config.rondas,
      tema: estado.tema,
      palabras: estado.config.palabras,
      duracion: estado.config.duracion,
      umbral: umbralDe(jugadores.length),
      bonus: BONUS,
      puntos: estado.puntos,
      ganadores: estado.ganadores,
      pausado: Boolean(estado.pausado),
      pausadoDesde: estado.pausadoDesde ?? null,
      cortada: Boolean(estado.cortada),
    };

    if (estado.fase === 'escribiendo') {
      return {
        ...base,
        finRonda: estado.finRonda,
        misPalabras: misPalabras(estado, jugadorId),
        heTerminado: Boolean(estado.respuestas[jugadorId]?.listo),
        listos: jugadores.filter((j) => estado.respuestas[j.id]?.listo).map((j) => j.id),
      };
    }

    if (estado.fase === 'revision') {
      return {
        ...base,
        grupos: estado.grupos.map((g) => ({
          id: g.id,
          etiqueta: g.etiqueta,
          miembros: g.miembros,
          anulado: Boolean(g.anulado),
        })),
        sinEscribir: estado.sinEscribir ?? [],
      };
    }

    return { ...base, resultados: estado.resultados };
  },

  // Rellena los huecos con palabras sueltas que no tienen nada que ver con
  // el tema. Coincidir, coincide poco.
  bot(estado, jugadorId) {
    if (estado.pausado || estado.fase !== 'escribiendo') return null;
    if (estado.respuestas?.[jugadorId]?.listo) return null;
    return [
      ...tonterias(estado.config.palabras).map((texto, indice) => ({ tipo: 'palabra', indice, texto })),
      { tipo: 'listo' },
    ];
  },

  puntuaciones(estado) {
    return estado.puntos;
  },
};

export default unanimo;
