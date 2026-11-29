// Descarga una lista de palabras en castellano y la deja en
// server/data/palabras.txt, que es donde la busca el servidor.
//
//   npm run diccionario
//
// Sin este fichero el juego funciona igual, pero todas las palabras pasan a
// votacion del grupo en vez de validarse solas.
//
// Con --opcional, si no se puede descargar nada avisa pero termina bien. Es
// lo que usa el despliegue en Render: que falle la descarga no debe tumbar
// una version que por lo demas funciona.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const DESTINO = path.join(AQUI, '..', 'server', 'data', 'palabras.txt');

const FUENTES = [
  {
    nombre: 'an-array-of-spanish-words',
    url: 'https://raw.githubusercontent.com/words/an-array-of-spanish-words/master/index.json',
    tipo: 'json',
  },
  {
    nombre: 'diccionario-espanol-txt (todas)',
    url: 'https://raw.githubusercontent.com/JorgeDuenasLerin/diccionario-espanol-txt/master/0_palabras_todas.txt',
    tipo: 'texto',
  },
  {
    nombre: 'diccionario-espanol-txt (sin conjugaciones)',
    url: 'https://raw.githubusercontent.com/JorgeDuenasLerin/diccionario-espanol-txt/master/0_palabras_todas_no_conjugaciones.txt',
    tipo: 'texto',
  },
];

function limpiar(palabras) {
  const vistas = new Set();
  for (const bruta of palabras) {
    const p = String(bruta).trim().toLowerCase();
    // Fuera siglas, nombres con mayuscula inicial, locuciones y guiones.
    if (!p || p.length < 2 || p.length > 24) continue;
    if (!/^[a-záéíóúüñ]+$/.test(p)) continue;
    vistas.add(p);
  }
  return Array.from(vistas).sort((a, b) => a.localeCompare(b, 'es'));
}

async function intentar(fuente) {
  process.stdout.write(`Probando ${fuente.nombre}... `);
  const respuesta = await fetch(fuente.url, { redirect: 'follow' });
  if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
  const bruto = await respuesta.text();
  const crudas = fuente.tipo === 'json' ? JSON.parse(bruto) : bruto.split(/\r?\n/);
  const palabras = limpiar(crudas);
  if (palabras.length < 10000) throw new Error(`solo ${palabras.length} palabras, parece incompleto`);
  return palabras;
}

const main = async () => {
  for (const fuente of FUENTES) {
    try {
      const palabras = await intentar(fuente);
      fs.mkdirSync(path.dirname(DESTINO), { recursive: true });
      fs.writeFileSync(DESTINO, palabras.join('\n') + '\n', 'utf8');
      const mb = (fs.statSync(DESTINO).size / 1024 / 1024).toFixed(1);
      console.log('ok');
      console.log(`\n${palabras.length.toLocaleString('es-ES')} palabras guardadas en ${DESTINO} (${mb} MB)`);
      console.log('Reinicia el servidor para que las cargue.\n');
      return;
    } catch (err) {
      console.log(`falla (${err.message})`);
    }
  }

  const opcional = process.argv.includes('--opcional');
  console.error('\nNo se ha podido descargar ninguna lista.');
  console.error(`Puedes dejar tu propio fichero, una palabra por linea, en:\n  ${DESTINO}\n`);
  if (opcional) {
    console.error('AVISO - el juego arrancara votando todas las palabras.\n');
    return;
  }
  process.exitCode = 1;
};

main();
