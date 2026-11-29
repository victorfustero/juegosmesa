// Bolsa de letras y reparto de la cuadricula 3x3.
//
// En la cuadricula solo salen consonantes: las vocales las pone cada jugador
// al formar su palabra. Hay dos modos que elige el anfitrion:
//   facil  - solo las consonantes mas corrientes del castellano
//   normal - todas las consonantes
//
// Las cantidades siguen de cerca la frecuencia de cada consonante en
// castellano, para que no salgan cuadriculas raras.

import { hayPalabraCon } from '../../lib/diccionario.js';

const BOLSA_FACIL = {
  s: 8, r: 8, n: 8, d: 6, l: 6, t: 6, c: 5, m: 4, p: 4, b: 3,
};

const BOLSA_NORMAL = {
  s: 7, r: 7, n: 7, d: 5, l: 5, t: 5, c: 4, m: 3, p: 3, b: 2,
  g: 1, v: 1, y: 1, q: 1, h: 1, f: 1, z: 1, j: 1, 'ñ': 1, x: 1,
};

export const MODOS = {
  facil: {
    etiqueta: 'Fácil',
    descripcion: 'Solo las consonantes más corrientes',
    bolsa: BOLSA_FACIL,
  },
  normal: {
    etiqueta: 'Normal',
    descripcion: 'Todas las consonantes, incluidas las raras',
    bolsa: BOLSA_NORMAL,
  },
};

export const LINEAS = [
  { id: 0, tipo: 'fila',    indice: 0, celdas: [0, 1, 2], etiqueta: 'Fila 1' },
  { id: 1, tipo: 'fila',    indice: 1, celdas: [3, 4, 5], etiqueta: 'Fila 2' },
  { id: 2, tipo: 'fila',    indice: 2, celdas: [6, 7, 8], etiqueta: 'Fila 3' },
  { id: 3, tipo: 'columna', indice: 0, celdas: [0, 3, 6], etiqueta: 'Columna 1' },
  { id: 4, tipo: 'columna', indice: 1, celdas: [1, 4, 7], etiqueta: 'Columna 2' },
  { id: 5, tipo: 'columna', indice: 2, celdas: [2, 5, 8], etiqueta: 'Columna 3' },
];

export function letrasDeLinea(cuadricula, lineaId) {
  return LINEAS[lineaId].celdas.map((c) => cuadricula[c]);
}

function fichasDe(bolsa) {
  const fichas = [];
  for (const [letra, cantidad] of Object.entries(bolsa)) {
    for (let i = 0; i < cantidad; i++) fichas.push(letra);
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

function lineasConSolucion(cuadricula) {
  return LINEAS.filter((linea) => hayPalabraCon(linea.celdas.map((c) => cuadricula[c]))).length;
}

// Reparte 9 consonantes buscando que las 6 lineas tengan al menos una palabra
// posible en el diccionario. Si no encuentra una cuadricula perfecta, se queda
// con la que mas lineas resolvia.
export function repartirCuadricula(modo = 'normal') {
  const bolsa = (MODOS[modo] ?? MODOS.normal).bolsa;
  let mejor = null;
  let mejorResueltas = -1;

  for (let intento = 0; intento < 80; intento++) {
    const cuadricula = barajar(fichasDe(bolsa)).slice(0, 9);
    const resueltas = lineasConSolucion(cuadricula);
    if (resueltas === 6) return cuadricula;
    if (resueltas > mejorResueltas) {
      mejor = cuadricula;
      mejorResueltas = resueltas;
    }
  }

  return mejor;
}
