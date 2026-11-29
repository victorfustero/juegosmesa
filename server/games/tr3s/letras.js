// Bolsa de 58 fichas de letra (como la caja fisica de TR3S) y reparto de la
// cuadricula 3x3. La distribucion exacta de la caja no es publica, asi que se
// usa una adaptada al castellano, proporcional al Scrabble espanol.

import { hayPalabraCon } from '../../lib/diccionario.js';

const BOLSA_BASE = {
  a: 6, b: 1, c: 3, d: 3, e: 6, f: 1, g: 1, h: 1, i: 4, j: 1,
  l: 3, m: 2, n: 3, ñ: 1, o: 4, p: 2, r: 3, s: 4, t: 3, u: 3,
  v: 1, y: 1, z: 1,
};

export const VOCALES = new Set(['a', 'e', 'i', 'o', 'u']);
const RARAS = new Set(['f', 'g', 'h', 'j', 'ñ', 'v', 'y', 'z']);

// Los 3 niveles de dificultad de la caja no estan descritos en la web oficial.
// Aqui se interpretan como cuanta vocal y cuanta letra rara cae en la cuadricula.
export const DIFICULTADES = {
  facil:   { etiqueta: 'Facil',   vocalesMin: 4, vocalesMax: 5, rarasMax: 0 },
  normal:  { etiqueta: 'Normal',  vocalesMin: 3, vocalesMax: 4, rarasMax: 1 },
  dificil: { etiqueta: 'Dificil', vocalesMin: 2, vocalesMax: 3, rarasMax: 3 },
};

function bolsaCompleta() {
  const fichas = [];
  for (const [letra, cantidad] of Object.entries(BOLSA_BASE)) {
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

function cumpleDificultad(cuadricula, dificultad) {
  const reglas = DIFICULTADES[dificultad] ?? DIFICULTADES.normal;
  const vocales = cuadricula.filter((l) => VOCALES.has(l)).length;
  const raras = cuadricula.filter((l) => RARAS.has(l)).length;
  if (vocales < reglas.vocalesMin || vocales > reglas.vocalesMax) return false;
  if (raras > reglas.rarasMax) return false;
  return true;
}

function todasLasLineasTienenSolucion(cuadricula) {
  return LINEAS.every((linea) => hayPalabraCon(linea.celdas.map((c) => cuadricula[c])));
}

// Reparte 9 letras cumpliendo la dificultad y, si hay diccionario cargado,
// comprobando que las 6 lineas tengan al menos una palabra posible.
export function repartirCuadricula(dificultad = 'normal') {
  let mejorIntento = null;

  for (let intento = 0; intento < 300; intento++) {
    const cuadricula = barajar(bolsaCompleta()).slice(0, 9);
    if (!cumpleDificultad(cuadricula, dificultad)) continue;
    mejorIntento ??= cuadricula;
    if (todasLasLineasTienenSolucion(cuadricula)) return cuadricula;
  }

  // Si no se encontro una perfecta, vale la primera que cumplia la dificultad.
  return mejorIntento ?? barajar(bolsaCompleta()).slice(0, 9);
}
