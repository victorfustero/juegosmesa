// Mente Vacuna - adaptacion de Herd Mentality.
//
// Cada ronda sale una pregunta y todos responden a la vez. Gana 1 punto quien
// coincide con la mayoria. Si no hay mayoria clara, nadie puntua. Al unico que
// responde distinto a todos los demas le cae la vaca rosa, y con ella encima no
// se puede ganar la partida. El primero en llegar a la meta sin vaca, gana.
//
// Decisiones propias (ver REGLAS-MENTEVACUNA.md): el servidor agrupa las respuestas
// identicas y el anfitrion une a mano las que signifiquen lo mismo, porque
// "Real Madrid" y "el Madrid" no se parecen para una maquina.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { clave } from '../../lib/texto.js';
import { unaTonteria } from '../../lib/bots.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const DURACIONES = [20, 30, 45, 60, 90];
const METAS = [5, 8, 10, 15];

const { preguntas: PREGUNTAS } = JSON.parse(
  fs.readFileSync(path.join(AQUI, 'preguntas.json'), 'utf8'),
);

function barajar(array) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}

function siguientePregunta(estado) {
  if (estado.mazo.length === 0) estado.mazo = barajar(PREGUNTAS.map((_, i) => i));
  return estado.mazo.pop();
}

function nuevaRonda(estado) {
  estado.fase = 'respondiendo';
  estado.pregunta = PREGUNTAS[siguientePregunta(estado)];
  estado.finRonda = Date.now() + estado.config.duracion * 1000;
  estado.respuestas = {};
  estado.grupos = null;
  estado.resultados = null;
  estado.pausado = false;
  estado.pausadoDesde = null;
}

// ------------------------------------------------------------- agrupaciones

// Monta los grupos juntando las respuestas que coinciden literalmente.
function agrupar(estado, jugadores) {
  const porClave = new Map();
  let n = 0;

  for (const jugador of jugadores) {
    const texto = String(estado.respuestas[jugador.id]?.texto ?? '').trim();
    if (!texto) continue;
    const k = clave(texto);
    if (!k) continue;
    if (!porClave.has(k)) porClave.set(k, { id: `g${n++}`, etiqueta: texto, miembros: [] });
    porClave.get(k).miembros.push({ jugadorId: jugador.id, texto });
  }

  estado.grupos = Array.from(porClave.values())
    .sort((a, b) => b.miembros.length - a.miembros.length);
  estado.sinResponder = jugadores
    .filter((j) => !String(estado.respuestas[j.id]?.texto ?? '').trim())
    .map((j) => j.id);
}

function cerrarRespuestas(estado, api) {
  agrupar(estado, api.jugadores());
  estado.fase = 'revision';
  estado.finRonda = null;
}

function puntuar(estado, api) {
  const jugadores = api.jugadores();
  const grupos = [...estado.grupos].sort((a, b) => b.miembros.length - a.miembros.length);
  const puntosRonda = Object.fromEntries(jugadores.map((j) => [j.id, 0]));

  // Mayoria: el grupo mas grande, y solo si no hay otro igual de grande.
  const mayor = grupos[0]?.miembros.length ?? 0;
  const mayores = grupos.filter((g) => g.miembros.length === mayor);
  const hayMayoria = mayor > 0 && mayores.length === 1;

  if (hayMayoria) {
    for (const m of mayores[0].miembros) puntosRonda[m.jugadorId] = 1;
  }

  // Vaca rosa: cuando uno solo se sale del rebaño, es decir, cuando todos los
  // demas han dicho lo mismo y el no.
  let vacaPara = null;
  const solitarios = grupos.filter((g) => g.miembros.length === 1);
  if (grupos.length === 2 && solitarios.length === 1 && mayor >= 2) {
    vacaPara = solitarios[0].miembros[0].jugadorId;
  }

  for (const j of jugadores) estado.puntos[j.id] = (estado.puntos[j.id] ?? 0) + puntosRonda[j.id];
  if (vacaPara) estado.vaca = vacaPara;

  estado.resultados = {
    ronda: estado.ronda,
    pregunta: estado.pregunta,
    grupos: grupos.map((g) => ({
      etiqueta: g.etiqueta,
      miembros: g.miembros,
      mayoria: hayMayoria && g === mayores[0],
    })),
    sinResponder: estado.sinResponder ?? [],
    hayMayoria,
    puntosRonda,
    vacaPara,
  };

  // Gana quien llega a la meta sin la vaca encima. Si empatan varios, sigue
  // la partida hasta que uno se despegue.
  const candidatos = jugadores
    .filter((j) => (estado.puntos[j.id] ?? 0) >= estado.config.meta && j.id !== estado.vaca)
    .sort((a, b) => estado.puntos[b.id] - estado.puntos[a.id]);

  const hayGanador = candidatos.length === 1
    || (candidatos.length > 1 && estado.puntos[candidatos[0].id] > estado.puntos[candidatos[1].id]);

  if (hayGanador) {
    estado.ganador = candidatos[0].id;
    estado.fase = 'final';
  } else {
    // Hay quien ha llegado a la meta pero empatado con otro: se sigue
    // jugando hasta que alguien se despegue.
    estado.resultados.empateEnMeta = candidatos.length > 1;
    estado.fase = 'resultados';
  }
}

// -------------------------------------------------------------------- modulo

const mentevacuna = {
  id: 'mentevacuna',
  nombre: 'Mente Vacuna',
  descripcion: 'Responde lo mismo que la mayoría. Al único que piense distinto le cae la vaca rosa, y con ella no se puede ganar.',
  minJugadores: 3,
  maxJugadores: 12,
  disponible: true,
  reglas: 'REGLAS-MENTEVACUNA.md',
  accionesCalladas: ['respuesta'],

  configPorDefecto: { meta: 8, duracion: 45 },

  opcionesConfig: [
    { clave: 'meta', etiqueta: 'Puntos para ganar', tipo: 'opciones', valores: METAS },
    { clave: 'duracion', etiqueta: 'Segundos por pregunta', tipo: 'opciones', valores: DURACIONES },
  ],

  normalizarConfig(config = {}) {
    const base = { ...mentevacuna.configPorDefecto, ...config };
    base.meta = METAS.includes(Number(base.meta)) ? Number(base.meta) : 8;
    base.duracion = DURACIONES.includes(Number(base.duracion)) ? Number(base.duracion) : 45;
    return base;
  },

  crear(jugadores, config) {
    const estado = {
      config: mentevacuna.normalizarConfig(config),
      ronda: 1,
      mazo: barajar(PREGUNTAS.map((_, i) => i)),
      puntos: Object.fromEntries(jugadores.map((j) => [j.id, 0])),
      vaca: null,
      ganador: null,
    };
    nuevaRonda(estado);
    return estado;
  },

  vencimiento(estado) {
    if (estado.pausado) return null;
    return estado.fase === 'respondiendo' ? estado.finRonda : null;
  },

  tick(estado, api) {
    if (estado.fase === 'respondiendo' && Date.now() >= estado.finRonda) {
      cerrarRespuestas(estado, api);
    }
  },

  accion(estado, jugadorId, accion, api) {
    const esAnfitrion = api.esAnfitrion(jugadorId);
    const deAnfitrion = ['pausa', 'reanudar', 'terminarPartida'];
    if (estado.pausado && !deAnfitrion.includes(accion?.tipo)) return;

    switch (accion?.tipo) {
      case 'respuesta': {
        if (estado.fase !== 'respondiendo') return;
        estado.respuestas[jugadorId] ??= { texto: '', enviada: false };
        if (estado.respuestas[jugadorId].enviada) return;
        estado.respuestas[jugadorId].texto = String(accion.texto ?? '').slice(0, 60);
        return;
      }

      case 'enviar': {
        if (estado.fase !== 'respondiendo') return;
        const r = estado.respuestas[jugadorId];
        if (!r || !r.texto.trim() || r.enviada) return;
        r.enviada = true;
        if (api.jugadoresConectados().every((j) => estado.respuestas[j.id]?.enviada)) {
          cerrarRespuestas(estado, api);
        }
        return;
      }

      case 'editar': {
        if (estado.fase !== 'respondiendo') return;
        const r = estado.respuestas[jugadorId];
        if (r) r.enviada = false;
        return;
      }

      // El anfitrion junta dos respuestas que significan lo mismo.
      case 'unir': {
        if (estado.fase !== 'revision' || !esAnfitrion) return;
        const origen = estado.grupos.find((g) => g.id === accion.origen);
        const destino = estado.grupos.find((g) => g.id === accion.destino);
        if (!origen || !destino || origen === destino) return;
        destino.miembros.push(...origen.miembros);
        estado.grupos = estado.grupos
          .filter((g) => g !== origen)
          .sort((a, b) => b.miembros.length - a.miembros.length);
        return;
      }

      case 'deshacerUniones': {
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
        estado.vaca = null;
        estado.ganador = null;
        nuevaRonda(estado);
        return;
      }

      case 'pausa': {
        if (!esAnfitrion || estado.pausado || estado.fase !== 'respondiendo') return;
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
        estado.fase = 'final';
        return;
      }

      default:
    }
  },

  // Lo mismo: el que se va deja de contar para cerrar la ronda.
  alSalirJugador(estado, jugadorId, api) {
    if (estado.fase !== 'respondiendo') return;
    const quedan = api.jugadoresConectados();
    if (quedan.length && quedan.every((j) => estado.respuestas[j.id]?.enviada)) {
      cerrarRespuestas(estado, api);
    }
  },

  alEntrarJugador(estado, jugadorId) {
    estado.puntos[jugadorId] ??= 0;
  },

  estadoPublico(estado, jugadorId, jugadores) {
    const base = {
      fase: estado.fase,
      ronda: estado.ronda,
      pregunta: estado.pregunta,
      meta: estado.config.meta,
      duracion: estado.config.duracion,
      puntos: estado.puntos,
      vaca: estado.vaca,
      ganador: estado.ganador,
      pausado: Boolean(estado.pausado),
      pausadoDesde: estado.pausadoDesde ?? null,
      cortada: Boolean(estado.cortada),
    };

    if (estado.fase === 'respondiendo') {
      const mia = estado.respuestas[jugadorId] ?? { texto: '', enviada: false };
      return {
        ...base,
        finRonda: estado.finRonda,
        miRespuesta: mia.texto,
        heEnviado: mia.enviada,
        enviados: jugadores.filter((j) => estado.respuestas[j.id]?.enviada).map((j) => j.id),
      };
    }

    if (estado.fase === 'revision') {
      return {
        ...base,
        grupos: estado.grupos.map((g) => ({ id: g.id, etiqueta: g.etiqueta, miembros: g.miembros })),
        sinResponder: estado.sinResponder ?? [],
      };
    }

    return { ...base, resultados: estado.resultados };
  },

  // Contesta lo primero que se le ocurre, que no es mucho. Como la gracia
  // del juego es coincidir con la mayoria, el bot suele llevarse la vaca.
  bot(estado, jugadorId) {
    if (estado.pausado || estado.fase !== 'respondiendo') return null;
    if (estado.respuestas?.[jugadorId]?.enviada) return null;
    return [{ tipo: 'respuesta', texto: unaTonteria() }, { tipo: 'enviar' }];
  },

  puntuaciones(estado) {
    return estado.puntos;
  },
};

export default mentevacuna;
