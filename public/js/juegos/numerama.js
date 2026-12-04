// Pantallas de Numerama. La hoja son veinte casillas en dos filas de diez,
// que para el movil es lo unico que cabe: la casilla 10 y la 11 siguen siendo
// vecinas aunque esten en filas distintas.

import {
  nodo, tarjeta, boton, plegable, panelJugadoresCompacto, controlesAnfitrion,
  enumerar,
} from '../ui.js';

let montaje = null;

function reiniciar() {
  montaje = null;
}

const juegoAhora = () => montaje?.ultimoJuego;

const comodin = (valor) => valor === 0;
const comoSeVe = (valor) => (valor === null ? '' : (comodin(valor) ? '★' : String(valor)));

// Las rayas que separan las suites, para que se vea donde acaba cada una.
function finesDeSuite(cuenta) {
  const fines = new Set();
  for (const suite of cuenta?.suites ?? []) fines.add(suite.hasta - 1);
  return fines;
}

// ------------------------------------------------------------------- la hoja

function pintarHoja(hoja, cuenta, opciones = {}) {
  const fines = finesDeSuite(cuenta);
  const caja = nodo('div', 'hoja-numeros');

  hoja.forEach((valor, i) => {
    const clases = ['casilla-numero'];
    if (valor === null) clases.push('vacia');
    if (comodin(valor)) clases.push('comodin');
    if (i === opciones.recien) clases.push('recien');
    if (fines.has(i) && i !== hoja.length - 1) clases.push('fin-suite');

    // Se puede tocar una casilla libre, y tambien la que acabas de usar por
    // si te has equivocado al poner la ficha de esta ronda.
    const sePuede = Boolean(opciones.alTocar) && (valor === null || i === opciones.recien);
    const celda = opciones.alTocar
      ? boton(clases.join(' '), '', () => opciones.alTocar(i))
      : nodo('div', clases.join(' '));
    if (opciones.alTocar) celda.disabled = !sePuede;

    celda.append(nodo('span', 'casilla-valor', comoSeVe(valor)));
    celda.append(nodo('span', 'casilla-numerito', String(i + 1)));
    caja.append(celda);
  });

  return caja;
}

// El desglose de las suites, para que se entienda de donde sale el total.
function desglose(cuenta) {
  const lista = nodo('div', 'suites');
  for (const suite of cuenta.suites) {
    if (suite.largo < 2 && !suite.puntos) continue;
    const fila = nodo('div', 'suite');
    fila.append(nodo('span', 'suite-largo', `${suite.largo} seguidos`));
    fila.append(nodo('span', 'suite-puntos', suite.puntos ? `+${suite.puntos}` : '0'));
    lista.append(fila);
  }
  if (!lista.childElementCount) lista.append(nodo('p', 'pista', 'Todavía no hay ninguna suite.'));
  return lista;
}

function tablaDePuntos(juego) {
  const tabla = nodo('div', 'tabla-puntos');
  for (let largo = 2; largo <= 20; largo += 1) {
    const raro = juego.modo === 'expertos' && juego.tablaExpertos[largo] !== undefined;
    const fila = nodo('div', `fila-puntos${raro ? ' castigada' : ''}`);
    fila.append(nodo('span', null, String(largo)));
    fila.append(nodo('strong', null, `+${raro ? juego.tablaExpertos[largo] : juego.tabla[largo]}`));
    tabla.append(fila);
  }
  return tabla;
}

function yaSalieron(juego) {
  const tira = nodo('div', 'salidas');
  juego.salidas.forEach((valor, i) => {
    const bola = nodo('span', `salida${i === juego.salidas.length - 1 ? ' ultima' : ''}`,
      comoSeVe(valor));
    tira.append(bola);
  });
  return tira;
}

// --------------------------------------------------------------- colocando

function montarColocando(contenedor, estado, acciones) {
  const juego = estado.juego;
  const partes = [];

  const cab = nodo('div', 'tarjeta cabecera-turno');
  cab.append(nodo('p', 'ronda', `Ficha ${juego.ronda} de ${juego.rondas}`));
  cab.append(nodo('p', 'rol', juego.modo === 'expertos' ? 'Modo expertos' : 'Numerama'));
  partes.push(cab);

  const ficha = nodo('div', `tarjeta ficha-sale${comodin(juego.ficha) ? ' es-comodin' : ''}`);
  ficha.append(nodo('span', 'etiqueta', 'Ha salido'));
  ficha.append(nodo('strong', 'ficha-valor', comoSeVe(juego.ficha)));
  if (comodin(juego.ficha)) ficha.append(nodo('span', 'pista', 'El comodín vale el número que te convenga, pero solo cuenta en una suite.'));
  partes.push(ficha);

  const yaEsta = juego.miCasilla !== null;
  const aviso = nodo('div', `banner ${yaEsta ? 'banner-espera' : 'banner-turno'}`);
  aviso.append(nodo('strong', null, yaEsta ? 'Colocada' : 'Ponla donde quieras'));
  aviso.append(nodo('span', null, yaEsta
    ? 'Puedes cambiarla de sitio hasta que coloquen todos.'
    : 'Toca una casilla libre. Luego ya no se mueve.'));
  partes.push(aviso);

  partes.push(tarjeta(pintarHoja(juego.miHoja, juego.miCuenta, {
    recien: juego.miCasilla,
    alTocar: (i) => acciones.enviar({ tipo: 'colocar', casilla: i }),
  }), nodo('p', 'pista pista-hoja', `Vas por ${juego.miCuenta.puntos} puntos`)));

  partes.push(panelJugadoresCompacto(estado, (j) => (juego.colocadas.includes(j.id)
    ? { clase: 'listo', nota: 'ya' }
    : {})));

  partes.push(plegable('Números que han salido', yaSalieron(juego)));
  partes.push(plegable('Lo que valen las suites', tablaDePuntos(juego)));

  const controles = controlesAnfitrion(estado, acciones, juegoAhora, { sinPausa: true });
  if (controles.caja) partes.push(controles.caja);

  contenedor.replaceChildren(...partes.filter(Boolean));
}

// ------------------------------------------------------------------- final

function montarFinal(contenedor, estado, acciones) {
  const juego = estado.juego;
  const ganadores = new Set(juego.ganadores ?? []);
  const partes = [];

  const titulo = nodo('div', 'titulo-pantalla');
  titulo.append(nodo('h1', null, 'Partida terminada'));
  partes.push(titulo);

  if (juego.cortada) {
    partes.push(nodo('p', 'aviso', 'El anfitrión ha terminado la partida antes de tiempo.'));
  }

  if (juego.ganadores?.length) {
    const gana = nodo('div', 'banner banner-ganador');
    gana.append(nodo('strong', null, juego.ganadores.length > 1 ? '\u{1F3C6} Empate' : '\u{1F3C6} Gana la partida'));
    gana.append(nodo('span', null, enumerar(juego.ganadores.map((id) => acciones.nombreDe(id)))));
    partes.push(gana);
  }

  const orden = [...estado.jugadores].sort((a, b) => b.puntos - a.puntos);
  for (const j of orden) {
    const cuenta = juego.resultados?.[j.id];
    if (!cuenta) continue;
    const cab = nodo('div', 'cabecera-marcador');
    cab.append(nodo('h2', 'titulo-seccion',
      j.nombre + (j.id === estado.yo ? ' (tú)' : '') + (ganadores.has(j.id) ? ' \u{1F3C6}' : '')));
    cab.append(nodo('span', 'total', String(cuenta.puntos)));
    partes.push(tarjeta(cab, pintarHoja(cuenta.hoja, cuenta), desglose(cuenta)));
  }

  if (estado.soyAnfitrion) {
    partes.push(boton('boton principal grande', 'Revancha', () => acciones.enviar({ tipo: 'revancha' })));
    partes.push(boton('boton fantasma', 'Volver al lobby', () => acciones.volverAlLobby()));
  } else {
    partes.push(nodo('p', 'pista', 'Esperando a que el anfitrión continúe...'));
  }

  contenedor.replaceChildren(...partes.filter(Boolean));
}

// ------------------------------------------------------------------ público

function pintar(contenedor, estado, acciones) {
  const juego = estado.juego;
  if (!juego) return;

  if (juego.fase === 'final') montarFinal(contenedor, estado, acciones);
  else montarColocando(contenedor, estado, acciones);

  montaje = { ultimoJuego: juego };
}

export default { pintar, reiniciar };
