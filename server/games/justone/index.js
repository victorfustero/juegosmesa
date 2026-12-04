// Just One - adaptacion del juego de Ludovic Roudy y Bruno Sautter
// (Repos Production).
//
// Juego cooperativo. A uno le toca adivinar una palabra que no ve y los demas
// le escriben UNA pista de una sola palabra. La gracia es que las pistas
// repetidas se tachan: hay que pensar lo que van a escribir los demas para no
// coincidir con ellos y dejar al que adivina sin nada.
//
// Decisiones propias (ver REGLAS-JUSTONE.md): la palabra la reparte el juego,
// las pistas escritas igual las tacha el servidor solo, y de lo que hay que
// juzgar a ojo (familias de palabras, traducciones, trampas) se encarga una
// persona: el anfitrion, o otro si justo le toca adivinar a el.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { clave } from '../../lib/texto.js';
import { unaTonteria } from '../../lib/bots.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));

const CARTAS = [7, 13, 20];
const SEGUNDOS = [45, 60, 90];

// Para adivinar no hay reloj en el juego de mesa, pero por el movil hace falta
// alguno: 90 segundos son de sobra para pensarlo y evitan que la partida se
// quede colgada esperando a alguien.
const SEGUNDOS_ADIVINAR = 90;

const MAX_PISTA = 24;
const MAX_INTENTO = 40;

const { palabras: PALABRAS } = JSON.parse(
  fs.readFileSync(path.join(AQUI, 'palabras.json'), 'utf8'),
);

function barajar(array) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}

function siguientePalabra(estado) {
  if (!estado.mazo?.length) estado.mazo = barajar(PALABRAS.map((_, i) => i));
  return PALABRAS[estado.mazo.pop()];
}

// Una pista es una palabra y nada mas: lo que venga detras de un espacio se
// queda fuera.
function unaPalabra(texto) {
  return String(texto ?? '').trim().split(/\s+/)[0].slice(0, MAX_PISTA);
}

// Quien reparte las pistas no puede ser el que adivina, que las tiene que ver
// por primera vez cuando se las pasan.
function elegirRevisor(estado, api) {
  const anfitrion = api.jugadores().find((j) => api.esAnfitrion(j.id));
  if (anfitrion && anfitrion.id !== estado.quien) return anfitrion.id;
  const otros = api.jugadoresConectados().filter((j) => j.id !== estado.quien);
  return otros[0]?.id ?? null;
}

// Para que un bot no regale puntos: solo da por buena la respuesta que se
// parece de verdad a la palabra de la carta.
function seParecen(intento, palabra) {
  const a = clave(intento ?? '');
  const b = clave(palabra ?? '');
  if (!a || !b) return false;
  if (a === b || a.includes(b) || b.includes(a)) return true;
  return a.length >= 4 && b.length >= 4 && a.slice(0, 4) === b.slice(0, 4);
}

function quienRevisa(estado, api) {
  const conectados = new Set(api.jugadoresConectados().map((j) => j.id));
  const vale = estado.revisor && estado.revisor !== estado.quien && conectados.has(estado.revisor);
  if (!vale) estado.revisor = elegirRevisor(estado, api);
  return estado.revisor;
}

function nuevaCarta(estado) {
  estado.carta += 1;
  estado.cartasRestantes -= 1;
  estado.palabra = siguientePalabra(estado);
  estado.quien = estado.orden[estado.turno % estado.orden.length] ?? null;
  estado.fase = 'pistas';
  estado.pistas = {};
  estado.revisadas = null;
  estado.revisor = null;
  estado.sinPista = [];
  estado.intento = '';
  estado.resultados = null;
  estado.finPistas = Date.now() + estado.config.segundos * 1000;
  estado.finAdivinar = null;
  estado.pausado = false;
  estado.pausadoDesde = null;
}

// --------------------------------------------------------------- las pistas

function cerrarPistas(estado, api) {
  const jugadores = api.jugadores();
  const kPalabra = clave(estado.palabra);
  const lista = [];
  let n = 0;

  for (const jugador of jugadores) {
    if (jugador.id === estado.quien) continue;
    const texto = unaPalabra(estado.pistas[jugador.id]?.texto);
    if (!clave(texto)) continue;
    lista.push({ id: `p${n++}`, jugadorId: jugador.id, texto, anulada: false, motivo: null });
  }

  // Cuentan como iguales las que se escriben igual sin tildes ni mayusculas,
  // asi que "Melón" y "melon" se tachan las dos.
  const cuantas = new Map();
  for (const p of lista) cuantas.set(clave(p.texto), (cuantas.get(clave(p.texto)) ?? 0) + 1);

  for (const p of lista) {
    if (clave(p.texto) === kPalabra) {
      p.anulada = true;
      p.motivo = 'palabra';
    } else if (cuantas.get(clave(p.texto)) > 1) {
      p.anulada = true;
      p.motivo = 'repetida';
    }
  }

  estado.revisadas = lista;
  estado.sinPista = jugadores
    .filter((j) => j.id !== estado.quien && !lista.some((p) => p.jugadorId === j.id))
    .map((j) => j.id);
  estado.revisor = elegirRevisor(estado, api);
  estado.fase = 'repaso';
  estado.finPistas = null;
}

const pistasVivas = (estado) => (estado.revisadas ?? []).filter((p) => !p.anulada);

// ----------------------------------------------------------------- la carta

function terminarCarta(estado, api, resultado) {
  if (resultado === 'acierto') estado.aciertos += 1;
  // Irse de la sala deja la carta como si se hubiera pasado: se pierde, pero
  // no se lleva otra por delante.
  if (resultado === 'pasa' || resultado === 'ido') estado.pasadas += 1;
  if (resultado === 'mudas') estado.mudas += 1;
  if (resultado === 'fallo') {
    estado.fallos += 1;
    // Fallar cuesta dos cartas: la de la ronda y la siguiente del mazo.
    if (estado.cartasRestantes > 0) {
      estado.cartasRestantes -= 1;
      estado.perdidas += 1;
    }
  }

  estado.resultados = {
    carta: estado.carta,
    palabra: estado.palabra,
    quien: estado.quien,
    intento: estado.intento,
    resultado,
    pistas: (estado.revisadas ?? []).map((p) => ({ ...p })),
    sinPista: estado.sinPista ?? [],
  };

  estado.historial.push({ carta: estado.carta, palabra: estado.palabra, resultado });
  for (const j of api.jugadores()) estado.puntos[j.id] = estado.aciertos;

  estado.fase = estado.cartasRestantes > 0 ? 'resultados' : 'final';
  estado.finPistas = null;
  estado.finAdivinar = null;
}

// -------------------------------------------------------------------- modulo

const justone = {
  id: 'justone',
  nombre: 'Just One',
  descripcion: 'Todos contra las cartas: a uno le toca adivinar una palabra y los demás le escriben una sola pista. Las pistas repetidas se tachan, así que lo difícil es no coincidir.',
  minJugadores: 3,
  maxJugadores: 8,
  disponible: true,
  reglas: 'REGLAS-JUSTONE.md',
  accionesCalladas: ['pista'],

  configPorDefecto: { cartas: 13, segundos: 60 },

  opcionesConfig: [
    { clave: 'cartas', etiqueta: 'Cartas por partida', tipo: 'opciones', valores: CARTAS },
    { clave: 'segundos', etiqueta: 'Segundos para la pista', tipo: 'opciones', valores: SEGUNDOS },
  ],

  normalizarConfig(config = {}) {
    const base = { ...justone.configPorDefecto, ...config };
    base.cartas = CARTAS.includes(Number(base.cartas)) ? Number(base.cartas) : 13;
    base.segundos = SEGUNDOS.includes(Number(base.segundos)) ? Number(base.segundos) : 60;
    return base;
  },

  crear(jugadores, config) {
    const estado = {
      config: justone.normalizarConfig(config),
      mazo: barajar(PALABRAS.map((_, i) => i)),
      orden: barajar(jugadores.map((j) => j.id)),
      turno: 0,
      carta: 0,
      aciertos: 0,
      fallos: 0,
      pasadas: 0,
      mudas: 0,
      perdidas: 0,
      historial: [],
      puntos: Object.fromEntries(jugadores.map((j) => [j.id, 0])),
      ganadores: null,
    };
    estado.cartasRestantes = estado.config.cartas;
    nuevaCarta(estado);
    return estado;
  },

  vencimiento(estado) {
    if (estado.pausado) return null;
    if (estado.fase === 'pistas') return estado.finPistas;
    if (estado.fase === 'adivinando') return estado.finAdivinar;
    return null;
  },

  tick(estado, api) {
    if (estado.fase === 'pistas' && Date.now() >= estado.finPistas) {
      cerrarPistas(estado, api);
      return;
    }
    // Si se acaba el tiempo sin decir nada, la carta se deja pasar: se pierde
    // la carta, pero no se penaliza con otra.
    if (estado.fase === 'adivinando' && Date.now() >= estado.finAdivinar) {
      terminarCarta(estado, api, 'pasa');
    }
  },

  accion(estado, jugadorId, accion, api) {
    const esAnfitrion = api.esAnfitrion(jugadorId);
    const deAnfitrion = ['pausa', 'reanudar', 'terminarPartida'];
    if (estado.pausado && !deAnfitrion.includes(accion?.tipo)) return;

    switch (accion?.tipo) {
      // Se guarda sola mientras se escribe, por si se corta la conexion.
      case 'pista': {
        if (estado.fase !== 'pistas' || jugadorId === estado.quien) return;
        const mia = estado.pistas[jugadorId] ??= { texto: '', listo: false };
        if (mia.listo) return;
        mia.texto = unaPalabra(accion.texto);
        return;
      }

      case 'listo': {
        if (estado.fase !== 'pistas' || jugadorId === estado.quien) return;
        const mia = estado.pistas[jugadorId] ??= { texto: '', listo: false };
        if (mia.listo) return;
        // Se vale decir que no se te ocurre nada: si no, uno solo tendria a
        // los demas esperando a que se acabe el reloj.
        mia.listo = true;
        const faltan = api.jugadoresConectados()
          .filter((j) => j.id !== estado.quien && !estado.pistas[j.id]?.listo);
        if (faltan.length === 0) cerrarPistas(estado, api);
        return;
      }

      case 'seguir': {
        if (estado.fase !== 'pistas' || jugadorId === estado.quien) return;
        const mia = estado.pistas[jugadorId];
        if (mia) mia.listo = false;
        return;
      }

      // Tachar a mano lo que el servidor no puede saber: la pista de la misma
      // familia que la palabra, la traduccion, la que no es una palabra.
      case 'anular': {
        if (estado.fase !== 'repaso' || quienRevisa(estado, api) !== jugadorId) return;
        const pista = estado.revisadas.find((p) => p.id === accion.pista);
        if (!pista) return;
        // Las repetidas no se devuelven al juego: son las dos o ninguna.
        if (pista.anulada && pista.motivo !== 'mano') return;
        pista.anulada = !pista.anulada;
        pista.motivo = pista.anulada ? 'mano' : null;
        return;
      }

      case 'mostrar': {
        if (estado.fase !== 'repaso' || quienRevisa(estado, api) !== jugadorId) return;
        // Si se han tachado todas, la carta se va sin que nadie adivine nada.
        if (pistasVivas(estado).length === 0) {
          terminarCarta(estado, api, 'mudas');
          return;
        }
        estado.fase = 'adivinando';
        estado.finAdivinar = Date.now() + SEGUNDOS_ADIVINAR * 1000;
        return;
      }

      case 'adivinar': {
        if (estado.fase !== 'adivinando' || jugadorId !== estado.quien) return;
        const texto = String(accion.texto ?? '').slice(0, MAX_INTENTO);
        if (!clave(texto)) return;
        estado.intento = texto;
        if (clave(texto) === clave(estado.palabra)) {
          terminarCarta(estado, api, 'acierto');
        } else {
          // Casi nunca se escribe igual que en la carta, asi que lo decide la
          // mesa en vez de darlo por fallado.
          estado.fase = 'juicio';
          estado.finAdivinar = null;
        }
        return;
      }

      // Pasar no penaliza: se pierde la carta y se sigue.
      case 'pasar': {
        if (estado.fase !== 'adivinando' || jugadorId !== estado.quien) return;
        terminarCarta(estado, api, 'pasa');
        return;
      }

      case 'juzgar': {
        if (estado.fase !== 'juicio' || quienRevisa(estado, api) !== jugadorId) return;
        terminarCarta(estado, api, accion.vale ? 'acierto' : 'fallo');
        return;
      }

      case 'siguienteCarta': {
        if (estado.fase !== 'resultados' || !esAnfitrion) return;
        estado.turno += 1;
        nuevaCarta(estado);
        return;
      }

      case 'revancha': {
        if (estado.fase !== 'final' || !esAnfitrion) return;
        estado.turno += 1; // sigue la rueda, no empieza otra vez por el mismo
        estado.carta = 0;
        estado.cartasRestantes = estado.config.cartas;
        estado.aciertos = 0;
        estado.fallos = 0;
        estado.pasadas = 0;
        estado.mudas = 0;
        estado.perdidas = 0;
        estado.historial = [];
        estado.cortada = false;
        estado.orden = barajar(api.jugadores().map((j) => j.id));
        estado.puntos = Object.fromEntries(api.jugadores().map((j) => [j.id, 0]));
        nuevaCarta(estado);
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
        if (estado.finPistas) estado.finPistas += parado;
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
        estado.fase = 'final';
        estado.finPistas = null;
        estado.finAdivinar = null;
        return;
      }

      default:
    }
  },

  alEntrarJugador(estado, jugadorId) {
    estado.puntos[jugadorId] = estado.aciertos;
    if (!estado.orden.includes(jugadorId)) estado.orden.push(jugadorId);
  },

  // Si se va el que tenia que adivinar, la carta se queda sin resolver; si se
  // va el que repartia las pistas, coge el relevo otro; y si era el ultimo que
  // faltaba por escribir, se pasa al repaso.
  alSalirJugador(estado, jugadorId, api) {
    const leTocaba = jugadorId === estado.quien;
    estado.orden = estado.orden.filter((id) => id !== jugadorId);
    if (estado.fase === 'resultados' || estado.fase === 'final') return;

    if (leTocaba) {
      terminarCarta(estado, api, 'ido');
      return;
    }

    if (estado.fase === 'pistas') {
      const faltan = api.jugadoresConectados()
        .filter((j) => j.id !== estado.quien && !estado.pistas[j.id]?.listo);
      if (faltan.length === 0) cerrarPistas(estado, api);
      return;
    }

    quienRevisa(estado, api);
  },

  estadoPublico(estado, jugadorId, jugadores) {
    const soyQuien = jugadorId === estado.quien;
    const destapado = estado.fase === 'juicio' || estado.fase === 'resultados' || estado.fase === 'final';

    const base = {
      fase: estado.fase,
      carta: estado.carta,
      cartas: estado.config.cartas,
      cartasRestantes: estado.cartasRestantes,
      segundos: estado.config.segundos,
      segundosAdivinar: SEGUNDOS_ADIVINAR,
      quien: estado.quien,
      soyQuien,
      revisor: estado.revisor ?? null,
      soyRevisor: Boolean(estado.revisor) && estado.revisor === jugadorId,
      aciertos: estado.aciertos,
      fallos: estado.fallos,
      pasadas: estado.pasadas,
      mudas: estado.mudas,
      perdidas: estado.perdidas,
      // La palabra la ve todo el mundo menos el que tiene que adivinarla.
      palabra: destapado || !soyQuien ? estado.palabra : null,
      puntos: estado.puntos,
      historial: estado.historial,
      pausado: Boolean(estado.pausado),
      pausadoDesde: estado.pausadoDesde ?? null,
      cortada: Boolean(estado.cortada),
    };

    if (estado.fase === 'pistas') {
      return {
        ...base,
        finPistas: estado.finPistas,
        miPista: estado.pistas[jugadorId]?.texto ?? '',
        heTerminado: Boolean(estado.pistas[jugadorId]?.listo),
        listos: jugadores.filter((j) => estado.pistas[j.id]?.listo).map((j) => j.id),
      };
    }

    if (estado.fase === 'repaso') {
      return {
        ...base,
        // El que adivina no ve el repaso: se enterara de lo que han tachado
        // cuando acabe la carta.
        pistas: soyQuien ? null : estado.revisadas.map((p) => ({ ...p })),
        sinPista: estado.sinPista ?? [],
      };
    }

    if (estado.fase === 'adivinando' || estado.fase === 'juicio') {
      return {
        ...base,
        finAdivinar: estado.finAdivinar,
        intento: estado.intento,
        // Solo las que han quedado en pie: las tachadas no las ve nadie hasta
        // que se acaba la carta.
        pistas: pistasVivas(estado).map((p) => ({ id: p.id, jugadorId: p.jugadorId, texto: p.texto })),
      };
    }

    return { ...base, resultados: estado.resultados };
  },

  // Da una pista cualquiera, y cuando le toca adivinar dice lo primero. Al
  // juzgar solo da por buena la respuesta que se parece de verdad a la
  // palabra, que si no seria regalar puntos.
  bot(estado, jugadorId, api) {
    if (estado.pausado) return null;

    if (estado.fase === 'pistas' && jugadorId !== estado.quien) {
      if (estado.pistas?.[jugadorId]?.listo) return null;
      return [{ tipo: 'pista', texto: unaTonteria() }, { tipo: 'listo' }];
    }

    if (estado.fase === 'repaso' && quienRevisa(estado, api) === jugadorId) {
      return { tipo: 'mostrar' };
    }

    if (estado.fase === 'adivinando' && jugadorId === estado.quien) {
      return { tipo: 'adivinar', texto: unaTonteria() };
    }

    if (estado.fase === 'juicio' && quienRevisa(estado, api) === jugadorId) {
      return { tipo: 'juzgar', vale: seParecen(estado.intento, estado.palabra) };
    }

    return null;
  },

  puntuaciones(estado) {
    return estado.puntos;
  },
};

export default justone;
