// Interferencias - el telefono escacharrado con dibujos, al estilo de
// Gartic Phone o Drawphone.
//
// Cada jugador empieza una cadena escribiendo una frase. En el paso siguiente
// otro jugador dibuja esa frase sin verla escrita; en el siguiente, un tercero
// escribe lo que cree que es el dibujo, y asi hasta que la cadena da la vuelta.
// Al final se van enseñando las cadenas enteras para ver el destrozo.
//
// Todos juegan a la vez, cada uno en una cadena distinta: en el paso k, el
// jugador que ocupa la posicion i se encarga de la cadena (i - k). Asi nadie
// espera a nadie y nadie repite cadena.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { limpiarTrazos } from '../../lib/trazos.js';
import { garabato, unaTonteria } from '../../lib/bots.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const DURACIONES = [60, 90, 120, 180];
const INICIOS = ['palabra', 'frase', 'propia'];

// Dos maneras de arrancar una cadena, para no quedarse en blanco y para que
// empiece con algo que de juego:
//
//   palabras - una cosa de una pieza, facil de dibujar pero con algo que
//              contar (nada de casa, arbol o pelota). Es lo normal.
//   frases   - escenas al estilo de Gartic Phone: una accion rara, un objeto
//              fuera de sitio. Se dibujan mucho peor, asi que van aparte como
//              modo avanzado.
const { palabras: PALABRAS } = JSON.parse(
  fs.readFileSync(path.join(AQUI, 'palabras.json'), 'utf8'),
);
const { frases: FRASES } = JSON.parse(
  fs.readFileSync(path.join(AQUI, 'frases.json'), 'utf8'),
);

const MAZOS = { palabra: PALABRAS, frase: FRASES };

function barajar(array) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}

// Reparte un arranque distinto a cada cadena y deja el primer eslabon hecho.
function repartirInicio(estado) {
  const mazo = barajar([...(MAZOS[estado.config.inicio] ?? PALABRAS)]);
  estado.cadenas.forEach((cadena, i) => {
    cadena.origen = null; // la frase no es de nadie, la pone el juego
    cadena.pasos[0] = { tipo: 'texto', autor: null, texto: mazo[i % mazo.length], repartida: true };
  });
  estado.paso = 1;
}

function tipoDePaso(paso) {
  return paso % 2 === 0 ? 'texto' : 'dibujo';
}

function segundosDe(estado, paso) {
  return tipoDePaso(paso) === 'dibujo'
    ? estado.config.duracion
    : Math.max(30, Math.round(estado.config.duracion / 2));
}

// Que cadena le toca a cada jugador en el paso actual.
function cadenaDe(estado, jugadorId) {
  const i = estado.orden.indexOf(jugadorId);
  if (i < 0) return -1;
  const n = estado.orden.length;
  return ((i - estado.paso) % n + n) % n;
}

function abrirPaso(estado) {
  estado.fase = 'turno';
  estado.entregas = {};
  estado.finPaso = Date.now() + segundosDe(estado, estado.paso) * 1000;
}

// Guarda lo que haya hecho cada uno y pasa al siguiente eslabon.
function cerrarPaso(estado, api) {
  const tipo = tipoDePaso(estado.paso);

  for (const jugadorId of estado.orden) {
    const cadena = cadenaDe(estado, jugadorId);
    if (cadena < 0) continue;
    const entrega = estado.entregas[jugadorId] ?? {};
    estado.cadenas[cadena].pasos[estado.paso] = tipo === 'texto'
      ? { tipo, autor: jugadorId, texto: String(entrega.texto ?? '').trim().slice(0, 120) }
      : { tipo, autor: jugadorId, trazos: limpiarTrazos(entrega.trazos) };
  }

  estado.paso += 1;
  if (estado.paso >= estado.orden.length) {
    estado.fase = 'presentacion';
    estado.presentacion = { cadena: 0, hasta: 1 };
    estado.finPaso = null;
  } else {
    abrirPaso(estado);
  }
}

// -------------------------------------------------------------------- modulo

const interferencias = {
  id: 'interferencias',
  nombre: 'Interferencias',
  descripcion: 'El teléfono escacharrado con dibujos: dibujas lo que te toca, otro adivina qué es, otro lo vuelve a dibujar y así hasta que no queda nada en pie.',
  minJugadores: 3,
  maxJugadores: 10,
  disponible: true,
  reglas: 'REGLAS-INTERFERENCIAS.md',
  accionesCalladas: ['guardar'],

  configPorDefecto: { duracion: 90, inicio: 'palabra' },

  opcionesConfig: [
    {
      clave: 'inicio',
      etiqueta: 'Cómo empieza cada cadena',
      tipo: 'opciones',
      valores: INICIOS,
      etiquetas: { palabra: 'Palabra', frase: 'Frase', propia: 'La pone cada uno' },
      ayudas: {
        palabra: 'El juego reparte una cosa concreta y fácil de dibujar',
        frase: 'Avanzado: escenas raras del tipo «un pingüino atracando un banco», que cuesta lo suyo dibujar',
        propia: 'Cada uno abre su cadena con lo que se le ocurra',
      },
    },
    { clave: 'duracion', etiqueta: 'Segundos para dibujar', tipo: 'opciones', valores: DURACIONES },
  ],

  normalizarConfig(config = {}) {
    const base = { ...interferencias.configPorDefecto, ...config };
    base.duracion = DURACIONES.includes(Number(base.duracion)) ? Number(base.duracion) : 90;
    base.inicio = INICIOS.includes(base.inicio) ? base.inicio : 'palabra';
    return base;
  },

  crear(jugadores, config) {
    const orden = jugadores.map((j) => j.id);
    const estado = {
      config: interferencias.normalizarConfig(config),
      orden,
      paso: 0,
      cadenas: orden.map((id) => ({ origen: id, pasos: [] })),
      entregas: {},
      presentacion: null,
    };
    if (estado.config.inicio !== 'propia') repartirInicio(estado);
    abrirPaso(estado);
    return estado;
  },

  vencimiento(estado) {
    if (estado.pausado) return null;
    return estado.fase === 'turno' ? estado.finPaso : null;
  },

  tick(estado, api) {
    if (estado.fase === 'turno' && Date.now() >= estado.finPaso) cerrarPaso(estado, api);
  },

  accion(estado, jugadorId, accion, api) {
    const esAnfitrion = api.esAnfitrion(jugadorId);
    const deAnfitrion = ['pausa', 'reanudar', 'terminarPartida'];
    if (estado.pausado && !deAnfitrion.includes(accion?.tipo)) return;

    switch (accion?.tipo) {
      // Se guarda sobre la marcha, para no perder el trabajo si se corta.
      case 'guardar': {
        if (estado.fase !== 'turno' || cadenaDe(estado, jugadorId) < 0) return;
        const entrega = estado.entregas[jugadorId] ?? {};
        if (entrega.listo) return;
        if (tipoDePaso(estado.paso) === 'texto') entrega.texto = String(accion.texto ?? '').slice(0, 120);
        else entrega.trazos = limpiarTrazos(accion.trazos);
        estado.entregas[jugadorId] = entrega;
        return;
      }

      case 'listo': {
        if (estado.fase !== 'turno' || cadenaDe(estado, jugadorId) < 0) return;
        const entrega = estado.entregas[jugadorId] ?? {};
        if (tipoDePaso(estado.paso) === 'texto') {
          entrega.texto = String(accion.texto ?? entrega.texto ?? '').slice(0, 120);
          if (!entrega.texto.trim()) return;
        } else {
          if (accion.trazos) entrega.trazos = limpiarTrazos(accion.trazos);
          if (!entrega.trazos?.length) return;
        }
        entrega.listo = true;
        estado.entregas[jugadorId] = entrega;

        const faltan = api.jugadoresConectados()
          .filter((j) => cadenaDe(estado, j.id) >= 0 && !estado.entregas[j.id]?.listo);
        if (faltan.length === 0) cerrarPaso(estado, api);
        return;
      }

      case 'seguir': {
        if (estado.fase !== 'turno') return;
        const entrega = estado.entregas[jugadorId];
        if (entrega) entrega.listo = false;
        return;
      }

      case 'avanzar': {
        if (estado.fase !== 'presentacion' || !esAnfitrion) return;
        const p = estado.presentacion;
        const largo = estado.cadenas[p.cadena].pasos.length;
        if (p.hasta < largo) { p.hasta += 1; return; }
        if (p.cadena < estado.cadenas.length - 1) {
          p.cadena += 1;
          p.hasta = 1;
          return;
        }
        estado.fase = 'final';
        return;
      }

      case 'retroceder': {
        if (estado.fase !== 'presentacion' || !esAnfitrion) return;
        const p = estado.presentacion;
        if (p.hasta > 1) { p.hasta -= 1; return; }
        if (p.cadena > 0) {
          p.cadena -= 1;
          p.hasta = estado.cadenas[p.cadena].pasos.length;
        }
        return;
      }

      case 'verCadena': {
        if (estado.fase !== 'final') return;
        const i = Number(accion.cadena);
        if (!Number.isInteger(i) || i < 0 || i >= estado.cadenas.length) return;
        estado.fase = 'presentacion';
        estado.presentacion = { cadena: i, hasta: estado.cadenas[i].pasos.length };
        return;
      }

      case 'revancha': {
        if (estado.fase !== 'final' || !esAnfitrion) return;
        const orden = api.jugadores().map((j) => j.id);
        estado.orden = orden;
        estado.cadenas = orden.map((id) => ({ origen: id, pasos: [] }));
        estado.paso = 0;
        estado.presentacion = null;
        if (estado.config.inicio !== 'propia') repartirInicio(estado);
        abrirPaso(estado);
        return;
      }

      case 'pausa': {
        if (!esAnfitrion || estado.pausado || estado.fase !== 'turno') return;
        estado.pausado = true;
        estado.pausadoDesde = Date.now();
        return;
      }

      case 'reanudar': {
        if (!esAnfitrion || !estado.pausado) return;
        if (estado.finPaso) estado.finPaso += Date.now() - estado.pausadoDesde;
        estado.pausado = false;
        estado.pausadoDesde = null;
        return;
      }

      case 'terminarPartida': {
        if (!esAnfitrion || estado.fase === 'final') return;
        estado.pausado = false;
        estado.pausadoDesde = null;
        // Si se corta a medias se enseña lo que haya salido hasta ahora.
        estado.cortada = estado.fase === 'turno';
        estado.fase = 'final';
        return;
      }

      default:
    }
  },

  // Si el que se va era el que faltaba por entregar, se cierra el paso con lo
  // que hay en vez de dejar a la sala esperando a que venza el reloj.
  alSalirJugador(estado, jugadorId, api) {
    if (estado.fase !== 'turno') return;
    const faltan = api.jugadoresConectados()
      .filter((j) => cadenaDe(estado, j.id) >= 0 && !estado.entregas[j.id]?.listo);
    if (faltan.length === 0) cerrarPaso(estado, api);
  },

  estadoPublico(estado, jugadorId, jugadores) {
    const nombres = Object.fromEntries(jugadores.map((j) => [j.id, j.nombre]));
    const base = {
      fase: estado.fase,
      paso: estado.paso,
      pasos: estado.orden.length,
      pausado: Boolean(estado.pausado),
      pausadoDesde: estado.pausadoDesde ?? null,
      cortada: Boolean(estado.cortada),
      enLaPartida: estado.orden.includes(jugadorId),
    };

    if (estado.fase === 'turno') {
      const cadena = cadenaDe(estado, jugadorId);
      const anterior = cadena >= 0 && estado.paso > 0
        ? estado.cadenas[cadena].pasos[estado.paso - 1]
        : null;
      const mia = estado.entregas[jugadorId] ?? {};

      return {
        ...base,
        tipo: tipoDePaso(estado.paso),
        segundos: segundosDe(estado, estado.paso),
        finPaso: estado.finPaso,
        anterior: anterior
          ? { tipo: anterior.tipo, texto: anterior.texto, trazos: anterior.trazos, autor: nombres[anterior.autor] }
          : null,
        miTexto: mia.texto ?? '',
        misTrazos: mia.trazos ?? null,
        heTerminado: Boolean(mia.listo),
        listos: jugadores.filter((j) => estado.entregas[j.id]?.listo).map((j) => j.id),
        esperando: estado.orden.filter((id) => !estado.entregas[id]?.listo),
      };
    }

    if (estado.fase === 'presentacion') {
      const { cadena, hasta } = estado.presentacion;
      return {
        ...base,
        presentacion: {
          cadena,
          total: estado.cadenas.length,
          hasta,
          largo: estado.cadenas[cadena].pasos.length,
          origen: nombres[estado.cadenas[cadena].origen] ?? null,
          pasos: estado.cadenas[cadena].pasos.slice(0, hasta).map((p) => ({
            ...p, autor: nombres[p.autor] ?? 'Alguien',
          })),
        },
      };
    }

    return {
      ...base,
      resumen: estado.cadenas.map((c, i) => ({
        indice: i,
        origen: nombres[c.origen] ?? null,
        frase: c.pasos[0]?.texto ?? '',
        final: c.pasos[c.pasos.length - 1]?.texto ?? null,
        largo: c.pasos.length,
      })),
    };
  },

  // Este juego no lleva marcador: no se gana, se sobrevive.
  // Cuando le toca escribir, escribe una palabra suelta; cuando le toca
  // dibujar, hace cuatro rayas. En este juego eso casi ni se nota.
  bot(estado, jugadorId) {
    if (estado.pausado || estado.fase !== 'turno') return null;
    if (cadenaDe(estado, jugadorId) < 0) return null;
    if (estado.entregas?.[jugadorId]?.listo) return null;

    return tipoDePaso(estado.paso) === 'texto'
      ? { tipo: 'listo', texto: unaTonteria() }
      : { tipo: 'listo', trazos: garabato() };
  },

  puntuaciones() {
    return {};
  },
};

export default interferencias;
