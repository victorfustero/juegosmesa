// Diccionario espanol opcional.
// Si existe server/data/palabras.txt (una palabra por linea) se carga en memoria
// y se usa para validar automaticamente. Si no existe, el juego sigue funcionando:
// todas las palabras pasan a votacion del grupo.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizar, mascaraDe, contieneLetras } from './texto.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
export const RUTA_PALABRAS = path.join(AQUI, '..', 'data', 'palabras.txt');

let conjunto = new Set();
let lista = [];
let mascaras = new Int32Array(0);
let cargado = false;
// Las combinaciones de 3 letras se repiten mucho al repartir cuadriculas y
// descartar una imposible cuesta un recorrido entero: se guardan resueltas.
let combinaciones = new Map();

export function cargarDiccionario() {
  cargado = false;
  conjunto = new Set();
  lista = [];
  mascaras = new Int32Array(0);
  combinaciones = new Map();

  if (!fs.existsSync(RUTA_PALABRAS)) {
    console.log('[diccionario] no encontrado en', RUTA_PALABRAS);
    console.log('[diccionario] las palabras se validaran por votacion del grupo');
    console.log('[diccionario] para activarlo: npm run diccionario');
    return false;
  }

  const bruto = fs.readFileSync(RUTA_PALABRAS, 'utf8');
  for (const linea of bruto.split(/\r?\n/)) {
    const p = normalizar(linea);
    if (p.length >= 2) conjunto.add(p);
  }

  lista = Array.from(conjunto);
  mascaras = new Int32Array(lista.length);
  for (let i = 0; i < lista.length; i++) mascaras[i] = mascaraDe(lista[i]);

  cargado = conjunto.size > 0;
  console.log(`[diccionario] ${conjunto.size.toLocaleString('es-ES')} palabras cargadas`);
  return cargado;
}

export function hayDiccionario() {
  return cargado;
}

export function existePalabra(palabra) {
  if (!cargado) return false;
  return conjunto.has(normalizar(palabra));
}

// Existe en el diccionario alguna palabra que contenga estas 3 letras?
// Se usa para no repartir cuadriculas imposibles.
export function hayPalabraCon(letras) {
  if (!cargado) return true;

  const clave = [...letras].sort().join('');
  const guardada = combinaciones.get(clave);
  if (guardada !== undefined) return guardada;

  const necesaria = mascaraDe(letras.join(''));
  let encontrada = false;
  for (let i = 0; i < lista.length; i++) {
    if ((mascaras[i] & necesaria) === necesaria && contieneLetras(lista[i], letras)) {
      encontrada = true;
      break;
    }
  }
  combinaciones.set(clave, encontrada);
  return encontrada;
}
