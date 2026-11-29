// Pintor de markdown mínimo, el justo para las reglas de los juegos:
// títulos, párrafos, listas, tablas, bloques de código, negrita, cursiva,
// código suelto y enlaces.
//
// Construye nodos del DOM en vez de meter HTML en la página, así que un
// fichero de reglas nunca puede inyectar nada raro.

import { nodo } from './ui.js';

// --------------------------------------------------------------- en la línea

const PATRON = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;

function trozos(texto, destino) {
  for (const parte of String(texto).split(PATRON)) {
    if (!parte) continue;

    if (parte.startsWith('**') && parte.endsWith('**') && parte.length > 4) {
      destino.append(nodo('strong', null, parte.slice(2, -2)));
    } else if (parte.startsWith('`') && parte.endsWith('`') && parte.length > 2) {
      destino.append(nodo('code', null, parte.slice(1, -1)));
    } else if (parte.startsWith('*') && parte.endsWith('*') && parte.length > 2) {
      destino.append(nodo('em', null, parte.slice(1, -1)));
    } else if (parte.startsWith('[')) {
      const corte = parte.indexOf('](');
      const enlace = nodo('a', null, parte.slice(1, corte));
      enlace.href = parte.slice(corte + 2, -1);
      enlace.target = '_blank';
      enlace.rel = 'noopener noreferrer';
      destino.append(enlace);
    } else {
      destino.append(document.createTextNode(parte));
    }
  }
  return destino;
}

export function linea(etiqueta, clase, texto) {
  return trozos(texto, nodo(etiqueta, clase));
}

// ------------------------------------------------------------------ bloques

const celdas = (fila) => fila.replace(/^\s*\|/, '').replace(/\|\s*$/, '').split('|').map((c) => c.trim());
const esSeparador = (fila) => /^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(fila) && fila.includes('-');
const esTabla = (fila) => fila.trim().startsWith('|');
const esVineta = (fila) => /^\s*[-*]\s+/.test(fila);
const esNumerada = (fila) => /^\s*\d+[.)]\s+/.test(fila);
// Una linea sangrada continua el punto anterior de la lista, salvo que sea
// una tabla: esa se saca fuera y se pinta como tabla de verdad.
const sangrada = (fila) => /^\s{2,}\S/.test(fila)
  && !esVineta(fila) && !esNumerada(fila) && !esTabla(fila);

function tabla(lineas, i) {
  const cabecera = celdas(lineas[i]);
  const tbl = nodo('table');
  const thead = nodo('thead');
  const filaCab = nodo('tr');
  for (const c of cabecera) filaCab.append(linea('th', null, c));
  thead.append(filaCab);
  tbl.append(thead);

  const tbody = nodo('tbody');
  let j = i + 2;
  for (; j < lineas.length && esTabla(lineas[j]); j++) {
    const tr = nodo('tr');
    for (const c of celdas(lineas[j])) tr.append(linea('td', null, c));
    tbody.append(tr);
  }
  tbl.append(tbody);

  const envoltorio = nodo('div', 'tabla-envoltorio');
  envoltorio.append(tbl);
  return [envoltorio, j];
}

function lista(lineas, i, numerada) {
  const ul = nodo(numerada ? 'ol' : 'ul');
  const puntos = [];
  let j = i;

  // Primero se juntan las lineas de cada punto y luego se pintan, porque una
  // negrita o una cursiva pueden empezar en una linea y acabar en la siguiente.
  for (; j < lineas.length; j++) {
    const fila = lineas[j];
    const marca = numerada ? esNumerada(fila) : esVineta(fila);

    if (marca) {
      puntos.push([fila.replace(/^\s*(?:[-*]|\d+[.)])\s+/, '')]);
    } else if (puntos.length && sangrada(fila)) {
      puntos[puntos.length - 1].push(fila.trim());
    } else if (fila.trim() === '' && puntos.length && sangrada(lineas[j + 1] ?? '')) {
      continue; // el punto sigue en el siguiente parrafo sangrado
    } else {
      break;
    }
  }

  for (const trozosDelPunto of puntos) ul.append(linea('li', null, trozosDelPunto.join(' ')));
  return [ul, j];
}

function bloqueCodigo(lineas, i) {
  let j = i + 1;
  const dentro = [];
  for (; j < lineas.length && !lineas[j].trim().startsWith('```'); j++) dentro.push(lineas[j]);
  const pre = nodo('pre');
  pre.append(nodo('code', null, dentro.join('\n')));
  return [pre, j + 1];
}

// Pinta un texto en markdown dentro de `destino`. Con `saltarTitulo` se deja
// fuera el titulo de arriba del todo, porque la pantalla ya lo lleva puesto.
export function pintarMarkdown(destino, texto, { saltarTitulo = false } = {}) {
  const lineas = String(texto ?? '').replace(/\r\n?/g, '\n').split('\n');
  const partes = [];
  let i = 0;

  while (i < lineas.length) {
    const fila = lineas[i];

    if (fila.trim() === '') { i++; continue; }

    if (fila.trim().startsWith('```')) {
      const [bloque, siguiente] = bloqueCodigo(lineas, i);
      partes.push(bloque);
      i = siguiente;
      continue;
    }

    const titulo = /^(#{1,6})\s+(.*)$/.exec(fila);
    if (titulo) {
      partes.push(linea(`h${Math.min(6, titulo[1].length)}`, null, titulo[2]));
      i++;
      continue;
    }

    if (esTabla(fila) && esSeparador(lineas[i + 1] ?? '')) {
      const [bloque, siguiente] = tabla(lineas, i);
      partes.push(bloque);
      i = siguiente;
      continue;
    }

    if (esVineta(fila) || esNumerada(fila)) {
      const [bloque, siguiente] = lista(lineas, i, esNumerada(fila));
      partes.push(bloque);
      i = siguiente;
      continue;
    }

    // Párrafo: todo lo seguido hasta una línea en blanco o otro bloque.
    const juntas = [];
    for (; i < lineas.length; i++) {
      const f = lineas[i];
      if (f.trim() === '' || esVineta(f) || esNumerada(f) || esTabla(f)
        || f.trim().startsWith('#') || f.trim().startsWith('```')) break;
      juntas.push(f.trim());
    }
    partes.push(linea('p', null, juntas.join(' ')));
  }

  if (saltarTitulo && partes[0]?.tagName === 'H1') partes.shift();
  destino.replaceChildren(...partes);
  return destino;
}

export default pintarMarkdown;
