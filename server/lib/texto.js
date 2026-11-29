// Normalizacion de texto compartida por el servidor y los juegos.
// Pasa a minusculas, quita tildes y dieresis, conserva la enye y
// descarta cualquier caracter que no sea una letra del alfabeto espanol.

const MARCA_ENYE = '\u0001';

export function normalizar(texto) {
  return String(texto ?? '')
    .toLowerCase()
    .replace(/ñ/g, MARCA_ENYE)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(new RegExp(MARCA_ENYE, 'g'), 'ñ')
    .replace(/[^a-zñ]/g, '');
}

const ALFABETO = 'abcdefghijklmnopqrstuvwxyzñ';

export function indiceLetra(letra) {
  return ALFABETO.indexOf(letra);
}

// Mascara de bits con las letras presentes en una palabra (27 letras).
export function mascaraDe(palabra) {
  let m = 0;
  for (const ch of palabra) {
    const i = ALFABETO.indexOf(ch);
    if (i >= 0) m |= 1 << i;
  }
  return m;
}

// true si la palabra contiene todas las letras pedidas, contando repeticiones.
export function contieneLetras(palabra, letras) {
  const faltan = new Map();
  for (const l of letras) faltan.set(l, (faltan.get(l) ?? 0) + 1);
  for (const ch of palabra) {
    const n = faltan.get(ch);
    if (n) {
      if (n === 1) faltan.delete(ch);
      else faltan.set(ch, n - 1);
    }
  }
  return faltan.size === 0;
}

// true si las letras aparecen en la palabra en ese mismo orden (como subsecuencia).
export function letrasEnOrden(palabra, letras) {
  let i = 0;
  for (const ch of palabra) {
    if (ch === letras[i]) i += 1;
    if (i === letras.length) return true;
  }
  return false;
}

// Clave para agrupar respuestas escritas a mano: sin mayusculas, sin tildes,
// sin signos y sin el articulo de delante, que "el Madrid" y "Madrid" son lo
// mismo. A diferencia de normalizar(), aqui se conservan los espacios y los
// numeros, porque las respuestas pueden ser de varias palabras.
export function clave(texto) {
  return String(texto ?? '')
    .toLowerCase()
    .replace(/ñ/g, MARCA_ENYE)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(new RegExp(MARCA_ENYE, 'g'), 'ñ')
    .replace(/[^a-z0-9ñ ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(el|la|los|las|un|una|unos|unas) /, '');
}
