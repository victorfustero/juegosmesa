// Numerama - adaptacion de Streams, de Yoshihisa Itsubaki (Moonster Games),
// publicado en castellano por Mercurio.
//
// Salen veinte fichas de una bolsa, una a una. Cada vez que sale un numero,
// todos lo escriben en una casilla libre de su hoja de veinte y ya no lo
// pueden mover. Al final se cuentan las suites: tiradas seguidas de numeros
// que no bajan. Cuanto mas larga, muchos mas puntos.
//
// Decisiones propias (ver REGLAS-NUMERAMA.md): la hoja va en dos filas de
// diez por el movil, aunque la casilla 10 y la 11 siguen siendo vecinas; el
// movil separa las suites solo y las separa de la mejor forma posible.

import { dado } from '../../lib/bots.js';

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));

const CASILLAS = 20;
const RONDAS = 20;
const COMODIN = 0;

// La tabla de la hoja original: lo que vale una suite segun su longitud.
const PUNTOS = [0, 0, 1, 3, 5, 7, 9, 11, 15, 20, 25, 30, 35, 40, 50, 60, 70, 85, 100, 150, 300];

// En modo expertos, las suites de 6, 12 y 17 valen bastante menos: hay que
// esquivar esas longitudes.
const PUNTOS_EXPERTOS = { 6: 3, 12: 20, 17: 50 };

const MODOS = ['normal', 'expertos'];

// La bolsa: del 1 al 30, con el 11 al 19 repetidos, mas un comodin. 40 fichas.
function bolsaCompleta() {
  const fichas = [COMODIN];
  for (let n = 1; n <= 30; n += 1) {
    fichas.push(n);
    if (n >= 11 && n <= 19) fichas.push(n);
  }
  return fichas;
}

function barajar(array) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}

const hojaVacia = () => Array.from({ length: CASILLAS }, () => null);

function puntosDe(largo, modo) {
  if (largo < 2) return 0;
  if (modo === 'expertos' && PUNTOS_EXPERTOS[largo] !== undefined) return PUNTOS_EXPERTOS[largo];
  return PUNTOS[largo] ?? 0;
}

// Un tramo vale como suite si no tiene huecos y los numeros que no son
// comodin no bajan en ningun momento. El comodin se amolda a lo que haga
// falta, pero solo cuenta en una suite: como las suites no se solapan, ya se
// cumple solo.
function esSuite(hoja, desde, hasta) {
  let ultimo = null;
  for (let i = desde; i < hasta; i += 1) {
    const valor = hoja[i];
    if (valor === null) return false;
    if (valor === COMODIN) continue;
    if (ultimo !== null && valor < ultimo) return false;
    ultimo = valor;
  }
  return true;
}

// Las rayas las pone quien quiere puntuar mas, asi que buscamos el mejor
// reparto posible de la hoja en suites.
function mejorReparto(hoja, modo) {
  const n = hoja.length;
  const mejor = Array(n + 1).fill(-1);
  const corte = Array(n + 1).fill(0);
  mejor[0] = 0;

  for (let i = 1; i <= n; i += 1) {
    for (let j = 0; j < i; j += 1) {
      if (mejor[j] < 0) continue;
      if (!esSuite(hoja, j, i)) continue;
      const suma = mejor[j] + puntosDe(i - j, modo);
      if (suma > mejor[i]) {
        mejor[i] = suma;
        corte[i] = j;
      }
    }
    // Una casilla vacia es un tramo suelto que no vale nada.
    if (mejor[i] < 0 && hoja[i - 1] === null && mejor[i - 1] >= 0) {
      mejor[i] = mejor[i - 1];
      corte[i] = i - 1;
    }
  }

  const suites = [];
  let i = n;
  while (i > 0) {
    const j = corte[i];
    const largo = i - j;
    suites.unshift({
      desde: j,
      hasta: i,
      largo,
      puntos: hoja[j] === null ? 0 : puntosDe(largo, modo),
    });
    i = j;
  }
  return { puntos: Math.max(0, mejor[n]), suites };
}

function contarTodo(estado, jugadores) {
  estado.resultados = {};
  for (const jugador of jugadores) {
    const hoja = estado.hojas[jugador.id] ?? hojaVacia();
    const cuenta = mejorReparto(hoja, estado.config.modo);
    estado.resultados[jugador.id] = { hoja, ...cuenta };
    estado.puntos[jugador.id] = cuenta.puntos;
  }
  const mejor = Math.max(0, ...jugadores.map((j) => estado.puntos[j.id] ?? 0));
  estado.ganadores = jugadores
    .filter((j) => (estado.puntos[j.id] ?? 0) === mejor)
    .map((j) => j.id);
  estado.fase = 'final';
}

function sacarFicha(estado) {
  estado.ficha = estado.bolsa.pop() ?? null;
  estado.salidas.push(estado.ficha);
  estado.colocadas = {};
}

// Pasa de ronda cuando han colocado todos los que estan conectados.
function tocaSeguir(estado, api) {
  const presentes = api.jugadoresConectados();
  if (!presentes.length) return false;
  return presentes.every((j) => estado.colocadas[j.id] !== undefined);
}

function avanzar(estado, api) {
  if (estado.ronda >= RONDAS) {
    contarTodo(estado, api.jugadores());
    return;
  }
  estado.ronda += 1;
  sacarFicha(estado);
}

// -------------------------------------------------------------------- modulo

const numerama = {
  id: 'numerama',
  nombre: 'Numerama',
  descripcion: 'Salen veinte números de una bolsa y cada uno los va escribiendo en su hoja. Gana quien consiga las tiradas más largas de números que no bajan.',
  minJugadores: 1,
  maxJugadores: 12,
  disponible: true,
  reglas: 'REGLAS-NUMERAMA.md',

  configPorDefecto: { modo: 'normal' },

  opcionesConfig: [
    {
      clave: 'modo',
      etiqueta: 'Modo',
      tipo: 'opciones',
      valores: MODOS,
      etiquetas: { normal: 'Normal', expertos: 'Expertos' },
      ayudas: {
        normal: 'La tabla de siempre',
        expertos: 'Las suites de 6, 12 y 17 valen mucho menos',
      },
    },
  ],

  normalizarConfig(config = {}) {
    const modo = MODOS.includes(config.modo) ? config.modo : 'normal';
    return { modo };
  },

  crear(jugadores, config) {
    const estado = {
      config: numerama.normalizarConfig(config),
      fase: 'colocando',
      ronda: 1,
      rondas: RONDAS,
      bolsa: barajar(bolsaCompleta()),
      salidas: [],
      ficha: null,
      colocadas: {},
      hojas: Object.fromEntries(jugadores.map((j) => [j.id, hojaVacia()])),
      puntos: Object.fromEntries(jugadores.map((j) => [j.id, 0])),
      resultados: null,
      ganadores: null,
      cortada: false,
    };
    sacarFicha(estado);
    return estado;
  },

  // Aqui no corre el reloj: se espera a que coloquen todos.
  vencimiento() { return null; },
  tick() {},

  accion(estado, jugadorId, accion, api) {
    const esAnfitrion = api.esAnfitrion(jugadorId);

    switch (accion?.tipo) {
      // Se puede cambiar de casilla mientras no hayan colocado todos.
      case 'colocar': {
        if (estado.fase !== 'colocando') return;
        const hoja = estado.hojas[jugadorId];
        if (!hoja) return;
        const casilla = Number(accion.casilla);
        if (!Number.isInteger(casilla) || casilla < 0 || casilla >= CASILLAS) return;

        const anterior = estado.colocadas[jugadorId];
        if (hoja[casilla] !== null && casilla !== anterior) return;

        if (anterior !== undefined) hoja[anterior] = null;
        hoja[casilla] = estado.ficha;
        estado.colocadas[jugadorId] = casilla;

        if (tocaSeguir(estado, api)) avanzar(estado, api);
        return;
      }

      case 'revancha': {
        if (estado.fase !== 'final' || !esAnfitrion) return;
        const jugadores = api.jugadores();
        estado.fase = 'colocando';
        estado.ronda = 1;
        estado.bolsa = barajar(bolsaCompleta());
        estado.salidas = [];
        estado.hojas = Object.fromEntries(jugadores.map((j) => [j.id, hojaVacia()]));
        estado.puntos = Object.fromEntries(jugadores.map((j) => [j.id, 0]));
        estado.resultados = null;
        estado.ganadores = null;
        estado.cortada = false;
        sacarFicha(estado);
        return;
      }

      case 'terminarPartida': {
        if (!esAnfitrion || estado.fase === 'final') return;
        estado.cortada = true;
        contarTodo(estado, api.jugadores());
        return;
      }

      default:
    }
  },

  alEntrarJugador(estado, jugadorId) {
    // Quien llega a mitad se queda mirando: su hoja empieza vacia y ya no le
    // da tiempo, pero al menos ve salir los numeros.
    estado.hojas[jugadorId] ??= hojaVacia();
    estado.puntos[jugadorId] ??= 0;
  },

  alSalirJugador(estado, jugadorId, api) {
    delete estado.colocadas[jugadorId];
    if (estado.fase === 'colocando' && tocaSeguir(estado, api)) avanzar(estado, api);
  },

  estadoPublico(estado, jugadorId) {
    const base = {
      fase: estado.fase,
      modo: estado.config.modo,
      ronda: estado.ronda,
      rondas: estado.rondas,
      ficha: estado.ficha,
      salidas: estado.salidas,
      miHoja: estado.hojas[jugadorId] ?? hojaVacia(),
      miCasilla: estado.colocadas[jugadorId] ?? null,
      colocadas: Object.keys(estado.colocadas),
      puntos: estado.puntos,
      ganadores: estado.ganadores,
      cortada: Boolean(estado.cortada),
      tabla: PUNTOS,
      tablaExpertos: PUNTOS_EXPERTOS,
    };

    if (estado.fase !== 'final') {
      // Mientras se juega, la hoja de cada uno es suya.
      return { ...base, miCuenta: mejorReparto(base.miHoja, estado.config.modo) };
    }

    return { ...base, resultados: estado.resultados };
  },

  // El bot pone la ficha mas o menos donde le tocaria por su valor, y si esa
  // esta ocupada, en la libre mas cercana. No mira nada mas.
  bot(estado, jugadorId) {
    if (estado.fase !== 'colocando') return null;
    if (estado.colocadas[jugadorId] !== undefined) return null;
    const hoja = estado.hojas[jugadorId];
    if (!hoja) return null;

    const libres = hoja.map((v, i) => (v === null ? i : -1)).filter((i) => i >= 0);
    if (!libres.length) return null;

    const valor = estado.ficha === COMODIN ? 15 : estado.ficha;
    const sitio = Math.round((valor / 30) * (CASILLAS - 1)) + dado(3) - 1;
    libres.sort((a, b) => Math.abs(a - sitio) - Math.abs(b - sitio));
    return { tipo: 'colocar', casilla: libres[0] };
  },

  puntuaciones(estado) {
    return estado.puntos;
  },
};

export default numerama;
