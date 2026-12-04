// Twins - juego de Stephen Glenn, ilustrado por Matt Roussel
// (Le Scorpion Masqué).
//
// Salen once imagenes y todos, a la vez y en secreto, hacen cinco parejas
// asociandolas como quieran: por tema, por color, por forma o por lo que se
// les ocurra. La que sobra es la manzana podrida. Luego se van anunciando las
// parejas: cuanta mas gente haya hecho la misma, mas vale.
//
// Decisiones propias (ver REGLAS-TWINS.md): las 150 cartas de fotos de la caja
// no las tenemos, asi que las imagenes son dibujos (emoji) de una lista
// propia. El recuento de quien ha hecho que pareja lo lleva el servidor, que
// es justo la parte pesada de la hoja de puntuacion.

import { alAzar } from '../../lib/bots.js';

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));

const { imagenes: IMAGENES } = JSON.parse(
  fs.readFileSync(path.join(AQUI, 'imagenes.json'), 'utf8'),
);
const PORIMAGEN = new Map(IMAGENES.map((i) => [i.id, i]));

const RONDAS = [2, 3, 4];
const SEGUNDOS = [60, 90, 120];
const CUANTAS = 11;   // imagenes por ronda
const PAREJAS = 5;    // parejas que hace cada uno

function barajar(array) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}

const clave = (pareja) => [...pareja].sort().join('|');
const mias = (estado, jugadorId) => estado.elecciones[jugadorId] ?? [];
const usadas = (estado, jugadorId) => new Set(mias(estado, jugadorId).flat());

// La imagen que te has dejado sin emparejar, si solo te sobra una.
function manzanaDe(estado, jugadorId) {
  const puestas = usadas(estado, jugadorId);
  const sueltas = estado.imagenes.filter((id) => !puestas.has(id));
  return sueltas.length === 1 ? sueltas[0] : null;
}

function nuevaRonda(estado, jugadores) {
  const ids = jugadores.map((j) => j.id);
  if (estado.mazo.length < CUANTAS) estado.mazo = barajar(IMAGENES.map((i) => i.id));

  estado.imagenes = estado.mazo.splice(0, CUANTAS);
  estado.orden = ids;
  estado.elecciones = {};
  estado.listos = [];
  estado.pendientes = {};
  estado.anunciadas = [];
  estado.manzanas = {};
  estado.puntosRonda = Object.fromEntries(ids.map((id) => [id, 0]));
  // Cada ronda empieza anunciando otro, que es mano ventajosa.
  estado.anunciante = (estado.ronda - 1) % Math.max(1, ids.length);
  estado.fase = 'emparejando';
  estado.finRonda = Date.now() + estado.config.segundos * 1000;
  estado.pausado = false;
  estado.pausadoDesde = null;
}

// ------------------------------------------------------------- el recuento

function quedanParejas(estado) {
  return Object.values(estado.pendientes).some((lista) => lista.length > 0);
}

function pasarAnunciante(estado) {
  const n = estado.orden.length;
  for (let i = 1; i <= n; i++) {
    const siguiente = (estado.anunciante + i) % n;
    if ((estado.pendientes[estado.orden[siguiente]] ?? []).length) {
      estado.anunciante = siguiente;
      return;
    }
  }
}

function cerrarEmparejado(estado, api) {
  const jugadores = api.jugadores().map((j) => j.id);
  estado.pendientes = {};
  estado.manzanas = {};
  for (const id of jugadores) {
    estado.pendientes[id] = mias(estado, id).map((p) => [...p]);
    estado.manzanas[id] = manzanaDe(estado, id);
  }
  estado.fase = 'anunciando';
  estado.finRonda = null;
  if (!quedanParejas(estado)) {
    puntuarManzanas(estado, api);
    return;
  }
  // Si a quien le tocaba empezar no le queda nada, pasa al siguiente.
  if (!(estado.pendientes[estado.orden[estado.anunciante]] ?? []).length) {
    pasarAnunciante(estado);
  }
}

// Las manzanas podridas: puntuas el doble de la gente que tenga la tuya.
function puntuarManzanas(estado, api) {
  const grupos = new Map();
  for (const [id, manzana] of Object.entries(estado.manzanas)) {
    if (!manzana) continue;
    if (!grupos.has(manzana)) grupos.set(manzana, []);
    grupos.get(manzana).push(id);
  }

  estado.manzanasPuntuadas = [];
  for (const [manzana, quienes] of grupos) {
    const puntos = 2 * quienes.length;
    for (const id of quienes) estado.puntosRonda[id] = (estado.puntosRonda[id] ?? 0) + puntos;
    estado.manzanasPuntuadas.push({ manzana, quienes, puntos });
  }

  for (const j of api.jugadores()) {
    estado.puntos[j.id] = (estado.puntos[j.id] ?? 0) + (estado.puntosRonda[j.id] ?? 0);
  }

  if (estado.ronda >= estado.config.rondas) {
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

const twins = {
  id: 'twins',
  nombre: 'Twins',
  descripcion: 'Once imágenes y cinco parejas, hechas a la vez y en secreto. No se trata de ser ocurrente: una pareja vale tantos puntos como gente la haya hecho.',
  coleccion: 'cartas',
  minJugadores: 3,
  maxJugadores: 8,
  disponible: true,
  reglas: 'REGLAS-TWINS.md',

  configPorDefecto: { rondas: 4, segundos: 90 },

  opcionesConfig: [
    { clave: 'rondas', etiqueta: 'Rondas', tipo: 'opciones', valores: RONDAS },
    { clave: 'segundos', etiqueta: 'Segundos por ronda', tipo: 'opciones', valores: SEGUNDOS },
  ],

  normalizarConfig(config = {}) {
    const base = { ...twins.configPorDefecto, ...config };
    base.rondas = RONDAS.includes(Number(base.rondas)) ? Number(base.rondas) : 4;
    base.segundos = SEGUNDOS.includes(Number(base.segundos)) ? Number(base.segundos) : 90;
    return base;
  },

  crear(jugadores, config) {
    const estado = {
      config: twins.normalizarConfig(config),
      ronda: 1,
      mazo: barajar(IMAGENES.map((i) => i.id)),
      puntos: Object.fromEntries(jugadores.map((j) => [j.id, 0])),
      ganadores: null,
    };
    nuevaRonda(estado, jugadores);
    return estado;
  },

  vencimiento(estado) {
    if (estado.pausado) return null;
    return estado.fase === 'emparejando' ? estado.finRonda : null;
  },

  tick(estado, api) {
    if (estado.fase === 'emparejando' && Date.now() >= estado.finRonda) {
      cerrarEmparejado(estado, api);
    }
  },

  accion(estado, jugadorId, accion, api) {
    const esAnfitrion = api.esAnfitrion(jugadorId);
    const deAnfitrion = ['pausa', 'reanudar', 'terminarPartida'];
    if (estado.pausado && !deAnfitrion.includes(accion?.tipo)) return;

    switch (accion?.tipo) {
      case 'pareja': {
        if (estado.fase !== 'emparejando') return;
        if (estado.listos.includes(jugadorId)) return;
        const a = String(accion.a ?? '');
        const b = String(accion.b ?? '');
        if (a === b || !estado.imagenes.includes(a) || !estado.imagenes.includes(b)) return;
        const puestas = usadas(estado, jugadorId);
        if (puestas.has(a) || puestas.has(b)) return;
        const lista = estado.elecciones[jugadorId] ??= [];
        if (lista.length >= PAREJAS) return;
        lista.push([a, b]);
        return;
      }

      case 'deshacer': {
        if (estado.fase !== 'emparejando') return;
        if (estado.listos.includes(jugadorId)) return;
        const i = Number(accion.indice);
        const lista = estado.elecciones[jugadorId] ?? [];
        if (!Number.isInteger(i) || i < 0 || i >= lista.length) return;
        lista.splice(i, 1);
        return;
      }

      case 'listo': {
        if (estado.fase !== 'emparejando') return;
        if (estado.listos.includes(jugadorId)) return;
        estado.listos.push(jugadorId);
        const faltan = api.jugadoresConectados().filter((j) => !estado.listos.includes(j.id));
        if (faltan.length === 0) cerrarEmparejado(estado, api);
        return;
      }

      case 'seguir': {
        if (estado.fase !== 'emparejando') return;
        estado.listos = estado.listos.filter((id) => id !== jugadorId);
        return;
      }

      // Anuncias una de tus parejas y se ve quien mas la ha hecho.
      case 'anunciar': {
        if (estado.fase !== 'anunciando') return;
        if (estado.orden[estado.anunciante] !== jugadorId) return;
        const i = Number(accion.indice);
        const lista = estado.pendientes[jugadorId] ?? [];
        if (!Number.isInteger(i) || i < 0 || i >= lista.length) return;

        const pareja = lista[i];
        const k = clave(pareja);
        const quienes = estado.orden.filter((id) => (estado.pendientes[id] ?? [])
          .some((p) => clave(p) === k));
        // Una pareja vale tantos puntos como gente la haya hecho; si la has
        // hecho tu solo, no vale nada.
        const puntos = quienes.length > 1 ? quienes.length : 0;
        for (const id of quienes) {
          estado.pendientes[id] = estado.pendientes[id].filter((p) => clave(p) !== k);
          estado.puntosRonda[id] = (estado.puntosRonda[id] ?? 0) + puntos;
        }
        estado.anunciadas.push({ pareja, quien: jugadorId, quienes, puntos });

        if (!quedanParejas(estado)) puntuarManzanas(estado, api);
        else pasarAnunciante(estado);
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
        nuevaRonda(estado, api.jugadores());
        return;
      }

      case 'pausa': {
        if (!esAnfitrion || estado.pausado || estado.fase !== 'emparejando') return;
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
        const jugadores = api.jugadores();
        const mejor = Math.max(0, ...jugadores.map((j) => estado.puntos[j.id] ?? 0));
        estado.ganadores = mejor > 0
          ? jugadores.filter((j) => (estado.puntos[j.id] ?? 0) === mejor).map((j) => j.id)
          : null;
        estado.fase = 'final';
        estado.finRonda = null;
        return;
      }

      default:
    }
  },

  alEntrarJugador(estado, jugadorId) {
    estado.puntos[jugadorId] ??= 0;
  },

  // Si se va alguien mientras se emparejaba y ya estaban listos los demas, se
  // pasa al recuento en vez de esperarle.
  alSalirJugador(estado, jugadorId, api) {
    if (estado.fase === 'emparejando') {
      const faltan = api.jugadoresConectados().filter((j) => !estado.listos.includes(j.id));
      if (faltan.length === 0) cerrarEmparejado(estado, api);
      return;
    }
    if (estado.fase === 'anunciando') {
      delete estado.pendientes[jugadorId];
      if (!quedanParejas(estado)) puntuarManzanas(estado, api);
      else if (estado.orden[estado.anunciante] === jugadorId) pasarAnunciante(estado);
    }
  },

  estadoPublico(estado, jugadorId, jugadores) {
    const base = {
      fase: estado.fase,
      ronda: estado.ronda,
      rondas: estado.config.rondas,
      segundos: estado.config.segundos,
      imagenes: estado.imagenes.map((id) => PORIMAGEN.get(id)),
      puntos: estado.puntos,
      puntosRonda: estado.puntosRonda,
      ganadores: estado.ganadores,
      pausado: Boolean(estado.pausado),
      pausadoDesde: estado.pausadoDesde ?? null,
      cortada: Boolean(estado.cortada),
    };

    if (estado.fase === 'emparejando') {
      return {
        ...base,
        finRonda: estado.finRonda,
        misParejas: mias(estado, jugadorId),
        miManzana: manzanaDe(estado, jugadorId),
        heTerminado: estado.listos.includes(jugadorId),
        listos: estado.listos,
        cuantasParejas: Object.fromEntries(jugadores.map((j) => [j.id, mias(estado, j.id).length])),
      };
    }

    const comun = {
      ...base,
      anunciadas: estado.anunciadas,
      misParejas: mias(estado, jugadorId),
      miManzana: estado.manzanas[jugadorId] ?? null,
    };

    if (estado.fase === 'anunciando') {
      return {
        ...comun,
        anunciante: estado.orden[estado.anunciante] ?? null,
        meTocaAnunciar: estado.orden[estado.anunciante] === jugadorId,
        misPendientes: estado.pendientes[jugadorId] ?? [],
        cuantasPendientes: Object.fromEntries(
          estado.orden.map((id) => [id, (estado.pendientes[id] ?? []).length]),
        ),
      };
    }

    return {
      ...comun,
      resultados: {
        ronda: estado.ronda,
        anunciadas: estado.anunciadas,
        manzanas: estado.manzanasPuntuadas ?? [],
        sinManzana: Object.entries(estado.manzanas)
          .filter(([, m]) => !m)
          .map(([id]) => id),
        puntosRonda: estado.puntosRonda,
      },
    };
  },

  // Empareja a lo loco y anuncia la primera pareja que le quede.
  bot(estado, jugadorId) {
    if (estado.pausado) return null;

    if (estado.fase === 'emparejando') {
      if (estado.listos.includes(jugadorId)) return null;
      const puestas = usadas(estado, jugadorId);
      const sueltas = estado.imagenes.filter((id) => !puestas.has(id));
      const hechas = (estado.elecciones[jugadorId] ?? []).length;
      const jugadas = [];
      for (let i = hechas; i < PAREJAS && sueltas.length >= 2; i += 1) {
        const a = sueltas.splice(Math.floor(Math.random() * sueltas.length), 1)[0];
        const b = sueltas.splice(Math.floor(Math.random() * sueltas.length), 1)[0];
        jugadas.push({ tipo: 'pareja', a, b });
      }
      jugadas.push({ tipo: 'listo' });
      return jugadas;
    }

    if (estado.fase === 'anunciando') {
      if (estado.orden[estado.anunciante] !== jugadorId) return null;
      const mias = estado.pendientes[jugadorId] ?? [];
      if (!mias.length) return null;
      return { tipo: 'anunciar', indice: Math.floor(Math.random() * mias.length) };
    }

    return null;
  },

  puntuaciones(estado) {
    return estado.puntos;
  },
};

export default twins;
