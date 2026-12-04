// TR3S - juego de Eloi Pujadas (Brain Picnic).
// 9 letras en cuadricula 3x3. Cada jugador escribe 6 palabras: una por cada
// fila y una por cada columna, y cada palabra debe contener las 3 letras de su
// linea. 1 punto si las lleva desordenadas, 2 si respetan el orden y 3 si
// respetan el orden y ademas otro jugador ha escrito esa misma palabra.
//
// Lo que la web oficial no concreta y aqui se ha decidido (ver REGLAS-TR3S.md):
// las 3 letras cuentan como subsecuencia (pueden ir separadas), el bono por
// terminar antes es 3/2/1 para los tres primeros y solo si sus 6 palabras son
// validas, y la coincidencia se compara linea a linea.

import { tonterias } from '../../lib/bots.js';
import { repartirCuadricula, letrasDeLinea, LINEAS, MODOS } from './letras.js';
import { hayDiccionario, existePalabra } from '../../lib/diccionario.js';
import { normalizar, contieneLetras, letrasEnOrden } from '../../lib/texto.js';

const SEGUNDOS_VOTACION = 120;
const DURACIONES = [60, 90, 120, 180, 240];

function respuestaVacia() {
  return { palabras: ['', '', '', '', '', ''], terminado: false, ordenFin: null };
}

function nuevaRonda(estado) {
  estado.fase = 'escribiendo';
  estado.pausado = false;
  estado.pausadoDesde = null;
  estado.cortada = false;
  estado.cuadricula = repartirCuadricula(estado.config.modo);
  estado.inicioRonda = Date.now();
  estado.finRonda = estado.inicioRonda + estado.config.duracion * 1000;
  estado.siguienteOrdenFin = 1;
  estado.respuestas = {};
  estado.analisis = {};
  estado.dudosas = [];
  estado.votos = {};
  estado.resultados = null;
  estado.finVotacion = null;
}

function aseguraRespuesta(estado, jugadorId) {
  estado.respuestas[jugadorId] ??= respuestaVacia();
  return estado.respuestas[jugadorId];
}

// ---------------------------------------------------------------- puntuacion

function analizarPalabra(cuadricula, lineaId, texto) {
  const palabra = normalizar(texto);
  const letras = letrasDeLinea(cuadricula, lineaId);
  const base = { lineaId, palabra, letras };

  if (!palabra) return { ...base, contiene: false, enOrden: false, motivo: 'Sin palabra' };
  if (palabra.length < 3) return { ...base, contiene: false, enOrden: false, motivo: 'Demasiado corta' };
  if (!contieneLetras(palabra, letras)) {
    return { ...base, contiene: false, enOrden: false, motivo: 'No lleva ' + letras.join('-').toUpperCase() };
  }
  return { ...base, contiene: true, enOrden: letrasEnOrden(palabra, letras), motivo: null };
}

// Cierra la fase de escritura: analiza todas las palabras y decide si hace
// falta votacion o se puede puntuar directamente.
function cerrarEscritura(estado, api) {
  const jugadores = api.jugadores();
  estado.analisis = {};
  const dudosasPorClave = new Map();

  for (const jugador of jugadores) {
    const respuesta = aseguraRespuesta(estado, jugador.id);
    estado.analisis[jugador.id] = LINEAS.map((linea) => {
      const info = analizarPalabra(estado.cuadricula, linea.id, respuesta.palabras[linea.id]);
      if (!info.contiene) return { ...info, valida: false, dudosa: false };

      if (hayDiccionario() && existePalabra(info.palabra)) {
        return { ...info, valida: true, dudosa: false };
      }

      const clave = linea.id + ':' + info.palabra;
      const entrada = dudosasPorClave.get(clave) ?? {
        clave,
        lineaId: linea.id,
        palabra: info.palabra,
        letras: letrasDeLinea(estado.cuadricula, linea.id),
        autores: [],
      };
      if (!entrada.autores.includes(jugador.id)) entrada.autores.push(jugador.id);
      dudosasPorClave.set(clave, entrada);
      return { ...info, valida: null, dudosa: true, clave };
    });
  }

  // Una palabra que han escrito todos no la puede votar nadie: se da por buena
  // y no se lleva a votacion, para no dejar la ronda esperando a nadie.
  const presentes = api.jugadoresConectados().map((j) => j.id);
  estado.dudosas = Array.from(dudosasPorClave.values())
    .filter((d) => presentes.some((id) => !d.autores.includes(id)))
    .sort((a, b) => a.lineaId - b.lineaId || a.palabra.localeCompare(b.palabra, 'es'));

  if (estado.dudosas.length === 0) {
    puntuarRonda(estado, api, {});
    return;
  }

  estado.fase = 'votacion';
  estado.votos = {};
  estado.finVotacion = Date.now() + SEGUNDOS_VOTACION * 1000;
}

function resolverVotos(estado, api) {
  const activos = api.jugadores().map((j) => j.id);
  const veredictos = {};

  for (const dudosa of estado.dudosas) {
    const votantes = activos.filter((id) => !dudosa.autores.includes(id));
    if (votantes.length === 0) {
      veredictos[dudosa.clave] = true; // nadie imparcial puede juzgarla: se da por buena
      continue;
    }
    let si = 0;
    let no = 0;
    for (const id of votantes) {
      const voto = estado.votos[id]?.[dudosa.clave];
      if (voto === true) si += 1;
      else if (voto === false) no += 1;
    }
    veredictos[dudosa.clave] = si + no === 0 ? true : si >= no;
  }
  return veredictos;
}

function puntuarRonda(estado, api, veredictos) {
  const jugadores = api.jugadores();

  for (const jugador of jugadores) {
    for (const entrada of estado.analisis[jugador.id] ?? []) {
      if (!entrada.dudosa) continue;
      entrada.valida = veredictos[entrada.clave] ?? true;
      if (!entrada.valida) entrada.motivo = 'Rechazada por el grupo';
    }
  }

  // Coincidencias: misma palabra valida, en la misma linea, de otro jugador.
  const recuento = new Map();
  for (const linea of LINEAS) {
    for (const jugador of jugadores) {
      const entrada = estado.analisis[jugador.id]?.[linea.id];
      if (!entrada?.valida) continue;
      const clave = linea.id + ':' + entrada.palabra;
      recuento.set(clave, (recuento.get(clave) ?? 0) + 1);
    }
  }

  const totalesRonda = {};
  for (const jugador of jugadores) totalesRonda[jugador.id] = 0;

  for (const linea of LINEAS) {
    for (const jugador of jugadores) {
      const entrada = estado.analisis[jugador.id]?.[linea.id];
      if (!entrada) continue;
      entrada.coincide = false;
      entrada.puntos = 0;
      if (!entrada.valida) continue;

      entrada.coincide = (recuento.get(linea.id + ':' + entrada.palabra) ?? 0) > 1;
      entrada.puntos = entrada.enOrden ? (entrada.coincide ? 3 : 2) : 1;
      totalesRonda[jugador.id] += entrada.puntos;
    }
  }

  // Bono por terminar antes que el resto, solo con las 6 palabras validas.
  const bonos = [];
  const candidatos = jugadores
    .filter((j) => {
      const respuesta = estado.respuestas[j.id];
      if (!respuesta?.terminado || respuesta.ordenFin == null) return false;
      const analisis = estado.analisis[j.id] ?? [];
      return analisis.length === 6 && analisis.every((e) => e.valida && e.puntos > 0);
    })
    .sort((a, b) => estado.respuestas[a.id].ordenFin - estado.respuestas[b.id].ordenFin);

  candidatos.forEach((jugador, i) => {
    const puntos = estado.config.bonus[i];
    if (!puntos) return;
    bonos.push({ jugadorId: jugador.id, puesto: i + 1, puntos });
    totalesRonda[jugador.id] += puntos;
  });

  for (const jugador of jugadores) {
    estado.puntos[jugador.id] = (estado.puntos[jugador.id] ?? 0) + (totalesRonda[jugador.id] ?? 0);
  }

  estado.resultados = {
    ronda: estado.ronda,
    lineas: LINEAS.map((linea) => ({
      lineaId: linea.id,
      etiqueta: linea.etiqueta,
      letras: letrasDeLinea(estado.cuadricula, linea.id),
      entradas: jugadores.map((j) => ({
        jugadorId: j.id,
        ...(estado.analisis[j.id]?.[linea.id] ?? { palabra: '', puntos: 0, motivo: 'Sin palabra' }),
      })),
    })),
    bonos,
    totalesRonda,
  };

  estado.fase = estado.ronda >= estado.config.rondas ? 'final' : 'resultados';
  estado.finVotacion = null;
}

function cerrarVotacion(estado, api) {
  puntuarRonda(estado, api, resolverVotos(estado, api));
}

// ------------------------------------------------------------------- modulo

const tr3s = {
  id: 'tr3s',
  nombre: 'TR3S',
  descripcion: 'Nueve consonantes en una cuadrícula. Escribe 6 palabras, una por cada fila y cada columna, antes de que se acabe el tiempo.',
  minJugadores: 1,
  maxJugadores: 8,
  disponible: true,
  reglas: 'REGLAS-TR3S.md',
  accionesCalladas: ['palabra'],

  // bonus: puntos extra por terminar, por orden de llegada. Solo el primero.
  configPorDefecto: { rondas: 3, duracion: 120, modo: 'facil', bonus: [2] },

  opcionesConfig: [
    { clave: 'rondas', etiqueta: 'Rondas', tipo: 'numero', min: 1, max: 10 },
    { clave: 'duracion', etiqueta: 'Segundos por ronda', tipo: 'opciones', valores: DURACIONES },
    {
      clave: 'modo',
      etiqueta: 'Consonantes',
      tipo: 'opciones',
      valores: Object.keys(MODOS),
      etiquetas: Object.fromEntries(Object.entries(MODOS).map(([k, v]) => [k, v.etiqueta])),
      ayudas: Object.fromEntries(Object.entries(MODOS).map(([k, v]) => [k, v.descripcion])),
    },
  ],

  normalizarConfig(config = {}) {
    const base = { ...tr3s.configPorDefecto, ...config };
    base.rondas = Math.min(10, Math.max(1, Math.round(Number(base.rondas) || 3)));
    base.duracion = DURACIONES.includes(Number(base.duracion)) ? Number(base.duracion) : 120;
    base.modo = MODOS[base.modo] ? base.modo : 'facil';
    base.bonus = [2];
    delete base.dificultad; // nombre viejo, antes de que la cuadricula fuese solo consonantes
    return base;
  },

  crear(jugadores, config) {
    const estado = {
      config: tr3s.normalizarConfig(config),
      ronda: 1,
      puntos: Object.fromEntries(jugadores.map((j) => [j.id, 0])),
    };
    nuevaRonda(estado);
    return estado;
  },

  // Momento en el que el servidor debe llamar a tick(), o null si no hay reloj.
  vencimiento(estado) {
    if (estado.pausado) return null;
    if (estado.fase === 'escribiendo') return estado.finRonda;
    if (estado.fase === 'votacion') return estado.finVotacion;
    return null;
  },

  tick(estado, api) {
    const ahora = Date.now();
    if (estado.fase === 'escribiendo' && ahora >= estado.finRonda) cerrarEscritura(estado, api);
    else if (estado.fase === 'votacion' && ahora >= estado.finVotacion) cerrarVotacion(estado, api);
  },

  accion(estado, jugadorId, accion, api) {
    const esAnfitrion = api.esAnfitrion(jugadorId);

    // En pausa solo el anfitrion puede reanudar o cortar la partida.
    const deAnfitrion = ['pausa', 'reanudar', 'terminarPartida'];
    if (estado.pausado && !deAnfitrion.includes(accion?.tipo)) return;

    switch (accion?.tipo) {
      case 'pausa': {
        if (!esAnfitrion || estado.pausado) return;
        if (estado.fase !== 'escribiendo' && estado.fase !== 'votacion') return;
        estado.pausado = true;
        estado.pausadoDesde = Date.now();
        return;
      }

      case 'reanudar': {
        if (!esAnfitrion || !estado.pausado) return;
        const parado = Date.now() - estado.pausadoDesde;
        if (estado.finRonda) estado.finRonda += parado;
        if (estado.finVotacion) estado.finVotacion += parado;
        estado.pausado = false;
        estado.pausadoDesde = null;
        return;
      }

      // Cortar aqui: se guarda lo puntuado hasta ahora y se va a la
      // clasificacion. La ronda a medias no cuenta.
      case 'terminarPartida': {
        if (!esAnfitrion || estado.fase === 'final') return;
        estado.pausado = false;
        estado.pausadoDesde = null;
        estado.cortada = estado.fase !== 'resultados';
        // Si se corta a media ronda, el detalle de la ronda anterior ya no
        // viene a cuento: se ensena solo la clasificacion.
        if (estado.cortada) estado.resultados = null;
        estado.fase = 'final';
        return;
      }

      case 'palabra': {
        if (estado.fase !== 'escribiendo') return;
        const lineaId = Number(accion.lineaId);
        if (!Number.isInteger(lineaId) || lineaId < 0 || lineaId > 5) return;
        const respuesta = aseguraRespuesta(estado, jugadorId);
        if (respuesta.terminado) return;
        respuesta.palabras[lineaId] = String(accion.texto ?? '').slice(0, 30);
        return;
      }

      case 'terminado': {
        if (estado.fase !== 'escribiendo') return;
        const respuesta = aseguraRespuesta(estado, jugadorId);
        if (respuesta.terminado) return;
        // Se puede cerrar con menos de 6 palabras, pero no con la pizarra en
        // blanco. El bono por terminar antes si exige las 6 validas.
        if (!respuesta.palabras.some((p) => normalizar(p).length >= 3)) return;
        respuesta.terminado = true;
        respuesta.ordenFin = estado.siguienteOrdenFin++;

        if (api.jugadoresConectados().every((j) => estado.respuestas[j.id]?.terminado)) {
          cerrarEscritura(estado, api);
        }
        return;
      }

      case 'seguirEscribiendo': {
        if (estado.fase !== 'escribiendo') return;
        const respuesta = aseguraRespuesta(estado, jugadorId);
        if (!respuesta.terminado) return;
        respuesta.terminado = false;
        respuesta.ordenFin = null;
        return;
      }

      case 'votos': {
        if (estado.fase !== 'votacion') return;
        const votos = {};
        for (const dudosa of estado.dudosas) {
          if (dudosa.autores.includes(jugadorId)) continue;
          const v = accion.votos?.[dudosa.clave];
          if (typeof v === 'boolean') votos[dudosa.clave] = v;
        }
        estado.votos[jugadorId] = votos;

        const pendientes = api.jugadoresConectados().filter((j) => {
          if (estado.votos[j.id]) return false;
          return estado.dudosas.some((d) => !d.autores.includes(j.id));
        });
        if (pendientes.length === 0) cerrarVotacion(estado, api);
        return;
      }

      case 'cerrarVotacion': {
        if (estado.fase !== 'votacion' || !esAnfitrion) return;
        cerrarVotacion(estado, api);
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
        nuevaRonda(estado);
        return;
      }

      default:
    }
  },

  // Si se va alguien a quien estabamos esperando, se cierra la fase con los
  // que quedan en vez de quedarse la sala mirando el reloj.
  alSalirJugador(estado, jugadorId, api) {
    if (estado.fase === 'escribiendo') {
      const quedan = api.jugadoresConectados();
      if (quedan.length && quedan.every((j) => estado.respuestas[j.id]?.terminado)) {
        cerrarEscritura(estado, api);
      }
      return;
    }
    if (estado.fase === 'votacion') {
      delete estado.votos[jugadorId];
      const pendientes = api.jugadoresConectados().filter((j) => {
        if (estado.votos[j.id]) return false;
        return estado.dudosas.some((d) => !d.autores.includes(j.id));
      });
      if (pendientes.length === 0) cerrarVotacion(estado, api);
    }
  },

  alEntrarJugador(estado, jugadorId) {
    estado.puntos[jugadorId] ??= 0;
    if (estado.fase === 'escribiendo') aseguraRespuesta(estado, jugadorId);
  },

  estadoPublico(estado, jugadorId, jugadores) {
    const base = {
      fase: estado.fase,
      ronda: estado.ronda,
      rondas: estado.config.rondas,
      modo: estado.config.modo,
      cuadricula: estado.cuadricula,
      lineas: LINEAS.map((l) => ({
        id: l.id,
        numero: l.id + 1,
        etiqueta: l.etiqueta,
        celdas: l.celdas,
        letras: letrasDeLinea(estado.cuadricula, l.id),
      })),
      puntos: estado.puntos,
      bonus: estado.config.bonus,
      pausado: Boolean(estado.pausado),
      pausadoDesde: estado.pausadoDesde ?? null,
      cortada: Boolean(estado.cortada),
      hayDiccionario: hayDiccionario(),
    };

    if (estado.fase === 'escribiendo') {
      const mia = estado.respuestas[jugadorId] ?? respuestaVacia();
      return {
        ...base,
        finRonda: estado.finRonda,
        duracion: estado.config.duracion,
        misPalabras: mia.palabras,
        heTerminado: mia.terminado,
        terminados: jugadores
          .filter((j) => estado.respuestas[j.id]?.terminado)
          .sort((a, b) => estado.respuestas[a.id].ordenFin - estado.respuestas[b.id].ordenFin)
          .map((j) => j.id),
      };
    }

    if (estado.fase === 'votacion') {
      return {
        ...base,
        finVotacion: estado.finVotacion,
        dudosas: estado.dudosas.map((d) => ({
          clave: d.clave,
          palabra: d.palabra,
          letras: d.letras,
          numero: d.lineaId + 1,
          etiqueta: LINEAS[d.lineaId].etiqueta,
          soyAutor: d.autores.includes(jugadorId),
          autores: d.autores,
        })),
        misVotos: estado.votos[jugadorId] ?? null,
        heVotado: Boolean(estado.votos[jugadorId]),
        hanVotado: jugadores.filter((j) => estado.votos[j.id]).map((j) => j.id),
      };
    }

    return { ...base, resultados: estado.resultados };
  },

  // Escribe seis palabras cualesquiera. Casi ninguna encajara con las letras
  // de la cuadricula, asi que caeran solas sin llegar a votacion. Y cuando
  // vota, da por buena cualquier palabra: no esta para discutir.
  bot(estado, jugadorId) {
    if (estado.pausado) return null;

    if (estado.fase === 'escribiendo') {
      if (estado.respuestas?.[jugadorId]?.terminado) return null;
      return [
        ...tonterias(6).map((texto, lineaId) => ({ tipo: 'palabra', lineaId, texto })),
        { tipo: 'terminado' },
      ];
    }

    if (estado.fase === 'votacion') {
      if (estado.votos?.[jugadorId]) return null;
      const votos = {};
      for (const dudosa of estado.dudosas ?? []) {
        if (!dudosa.autores.includes(jugadorId)) votos[dudosa.clave] = true;
      }
      if (!Object.keys(votos).length) return null;
      return { tipo: 'votos', votos };
    }

    return null;
  },

  puntuaciones(estado) {
    return estado.puntos;
  },
};

export default tr3s;
