// Pantallas de Twins. Once imágenes, cinco parejas hechas a la vez y en
// secreto, y luego el recuento: cuanta más gente haya hecho tu pareja, más
// vale. La que te sobra es la manzana podrida.

import {
  nodo, tarjeta, boton, cabeceraTiempo, panelJugadoresCompacto,
  bannerPausa, controlesAnfitrion, pintarReloj, enumerar,
} from '../ui.js';

let montaje = null;
let elegida = null;   // primera imagen tocada, esperando pareja

function reiniciar() {
  montaje = null;
  elegida = null;
}

const juegoAhora = () => montaje?.ultimoJuego;
const imagenDe = (juego, id) => juego.imagenes.find((i) => i.id === id);
const numeroDe = (juego, id) => juego.imagenes.findIndex((i) => i.id === id) + 1;

// Una imagen de la mesa: el dibujo grande, su número y su nombre.
function ficha(juego, imagen, { clase, alTocar, marca } = {}) {
  const caja = nodo(alTocar ? 'button' : 'div', `ficha${clase ? ` ${clase}` : ''}`);
  if (alTocar) {
    caja.type = 'button';
    caja.addEventListener('click', alTocar);
  }
  caja.append(nodo('span', 'ficha-num', String(numeroDe(juego, imagen.id))));
  caja.append(nodo('span', 'ficha-dibujo', imagen.dibujo));
  caja.append(nodo('span', 'ficha-nombre', imagen.nombre));
  if (marca) caja.append(nodo('span', 'ficha-marca', marca));
  return caja;
}

// Una pareja ya hecha, en pequeño.
function pareja(juego, par, { alQuitar, titulo } = {}) {
  const caja = nodo('div', 'pareja');
  if (titulo) caja.append(nodo('span', 'pareja-titulo', titulo));
  const dibujos = nodo('span', 'pareja-dibujos');
  for (const id of par) dibujos.append(nodo('span', 'pareja-dibujo', imagenDe(juego, id)?.dibujo ?? '?'));
  caja.append(dibujos);
  if (alQuitar) {
    const b = boton('boton-anular', '✕', alQuitar);
    b.title = 'Deshacer esta pareja';
    caja.append(b);
  }
  return caja;
}

// ------------------------------------------------------------- emparejando

function montarEmparejando(contenedor, estado, acciones) {
  const juego = estado.juego;
  const tiempo = cabeceraTiempo(`Ronda ${juego.ronda} de ${juego.rondas}`);
  const banner = bannerPausa();
  banner.hidden = !juego.pausado;
  const partes = [tiempo.caja, banner];

  const hechas = new Map();
  juego.misParejas.forEach((par, i) => {
    for (const id of par) hechas.set(id, i + 1);
  });
  const completo = juego.misParejas.length >= 5;

  const titulo = nodo('div', 'titulo-pantalla');
  titulo.append(nodo('h1', null, juego.heTerminado ? 'Parejas enviadas' : 'Haz cinco parejas'));
  if (!juego.heTerminado) {
    titulo.append(nodo('p', 'pista', completo
      ? 'La que sobra es tu manzana podrida: también puntúa.'
      : 'Empareja como quieras: por tema, por color, por forma o por lo que se te ocurra.'));
  }
  partes.push(titulo);

  const mesa = nodo('div', 'mesa-fichas');
  for (const imagen of juego.imagenes) {
    const enPareja = hechas.get(imagen.id);
    const esManzana = completo && juego.miManzana === imagen.id;
    const clases = [
      enPareja ? 'emparejada' : '',
      elegida === imagen.id ? 'elegida' : '',
      esManzana ? 'manzana' : '',
    ].filter(Boolean).join(' ');

    const bloqueada = juego.heTerminado || juego.pausado || Boolean(enPareja);
    mesa.append(ficha(juego, imagen, {
      clase: clases,
      marca: enPareja ? `pareja ${enPareja}` : (esManzana ? 'manzana podrida' : ''),
      alTocar: bloqueada ? null : () => {
        if (elegida === imagen.id) { elegida = null; acciones.repintar(); return; }
        if (!elegida) { elegida = imagen.id; acciones.repintar(); return; }
        const a = elegida;
        elegida = null;
        acciones.enviar({ tipo: 'pareja', a, b: imagen.id });
      },
    }));
  }
  partes.push(tarjeta(mesa));

  if (juego.misParejas.length) {
    const lista = nodo('div', 'parejas');
    juego.misParejas.forEach((par, i) => {
      lista.append(pareja(juego, par, {
        titulo: `${i + 1}`,
        alQuitar: juego.heTerminado ? null : () => acciones.enviar({ tipo: 'deshacer', indice: i }),
      }));
    });
    partes.push(tarjeta(
      nodo('h2', 'titulo-seccion', `Tus parejas · ${juego.misParejas.length} de 5`),
      lista,
    ));
  }

  if (!juego.heTerminado) {
    partes.push(boton('boton principal grande', completo ? 'Listo' : 'Listo, lo dejo así', () => {
      elegida = null;
      acciones.enviar({ tipo: 'listo' });
    }));
  } else {
    partes.push(boton('boton fantasma', 'Seguir emparejando', () => acciones.enviar({ tipo: 'seguir' })));
  }

  const listos = new Set(juego.listos);
  partes.push(panelJugadoresCompacto(estado, (j) => (listos.has(j.id)
    ? { clase: 'listo', nota: '✓' }
    : { nota: `${juego.cuantasParejas?.[j.id] ?? 0}/5` })));

  const controles = controlesAnfitrion(estado, acciones, juegoAhora);
  if (controles.caja) partes.push(controles.caja);

  contenedor.replaceChildren(...partes.filter(Boolean));
  return { ...tiempo, banner, pausa: controles.pausa };
}

// --------------------------------------------------------------- anunciando

function listaAnunciadas(juego, acciones, cuantas) {
  const lista = nodo('div', 'anunciadas');
  const trozo = cuantas ? juego.anunciadas.slice(-cuantas) : juego.anunciadas;
  for (const a of [...trozo].reverse()) {
    const fila = nodo('div', `anunciada${a.puntos ? ' puntua' : ''}`);
    const dibujos = nodo('span', 'pareja-dibujos');
    for (const id of a.pareja) dibujos.append(nodo('span', 'pareja-dibujo', imagenDe(juego, id)?.dibujo ?? '?'));
    fila.append(dibujos);
    const quien = nodo('span', 'anunciada-quien');
    quien.append(nodo('span', null, a.quienes.length > 1
      ? enumerar(a.quienes.map((id) => acciones.nombreDe(id)))
      : `${acciones.nombreDe(a.quien)}, solo`));
    fila.append(quien);
    fila.append(nodo('span', `bola ${a.puntos ? 'bola-3' : 'bola-0'}`, `+${a.puntos}`));
    lista.append(fila);
  }
  return lista;
}

function montarAnunciando(contenedor, estado, acciones) {
  const juego = estado.juego;
  const partes = [];

  const cabecera = nodo('div', 'tarjeta cabecera-turno');
  cabecera.append(nodo('p', 'ronda', `Ronda ${juego.ronda} de ${juego.rondas}`));
  cabecera.append(nodo('p', 'rol', 'Recuento'));
  partes.push(cabecera);

  const turno = nodo('div', `banner ${juego.meTocaAnunciar ? 'banner-turno' : 'banner-espera'}`);
  if (juego.meTocaAnunciar) {
    turno.append(nodo('strong', null, '📣 Te toca anunciar'));
    turno.append(nodo('span', null, 'Di en voz alta por qué las juntaste: esa es la gracia.'));
  } else {
    turno.append(nodo('strong', null, `Anuncia ${acciones.nombreDe(juego.anunciante)}`));
  }
  partes.push(turno);

  if (juego.misPendientes.length) {
    const lista = nodo('div', 'parejas');
    juego.misPendientes.forEach((par, i) => {
      const fila = pareja(juego, par);
      if (juego.meTocaAnunciar) {
        fila.append(boton('boton pequeno', 'Anunciar', () => acciones.enviar({ tipo: 'anunciar', indice: i })));
      }
      lista.append(fila);
    });
    partes.push(tarjeta(
      nodo('h2', 'titulo-seccion', juego.meTocaAnunciar ? 'Elige una pareja' : 'Te quedan por anunciar'),
      lista,
    ));
  } else {
    partes.push(tarjeta(nodo('p', 'pista', 'Ya no te queda ninguna pareja por anunciar.')));
  }

  if (juego.anunciadas.length) {
    partes.push(tarjeta(nodo('h2', 'titulo-seccion', 'Lo que va saliendo'), listaAnunciadas(juego, acciones)));
  }

  partes.push(panelJugadoresCompacto(estado, (j) => {
    if (j.id === juego.anunciante) return { clase: 'turno', nota: 'anuncia' };
    const quedan = juego.cuantasPendientes?.[j.id] ?? 0;
    return quedan ? { nota: String(quedan) } : { clase: 'listo', nota: '✓' };
  }));

  const controles = controlesAnfitrion(estado, acciones, juegoAhora);
  if (controles.caja) partes.push(controles.caja);

  contenedor.replaceChildren(...partes.filter(Boolean));
  return { relojEl: null, relleno: null };
}

// --------------------------------------------------------------- resultados

function marcador(estado, titulo) {
  const juego = estado.juego;
  const ganadores = new Set(juego.ganadores ?? []);
  const orden = [...estado.jugadores].sort((a, b) => b.puntos - a.puntos);
  const lista = nodo('ul', 'jugadores marcador');

  orden.forEach((j, i) => {
    const li = nodo('li', ganadores.has(j.id) ? 'primero' : '');
    li.append(nodo('span', 'medalla', ganadores.has(j.id) ? '\u{1F3C6}' : `${i + 1}.º`));
    const bloque = nodo('div', 'quien-bloque');
    bloque.append(nodo('span', 'nombre-jugador', j.nombre + (j.id === estado.yo ? ' (tú)' : '')));
    bloque.append(nodo('span', 'rol', j.esAnfitrion ? 'Anfitrión' : 'Invitado'));
    li.append(bloque);
    const suma = juego.puntosRonda?.[j.id];
    if (suma) li.append(nodo('span', 'suma', `+${suma}`));
    li.append(nodo('span', 'total', String(j.puntos)));
    lista.append(li);
  });

  const cabecera = nodo('div', 'cabecera-marcador');
  cabecera.append(nodo('h2', 'titulo-seccion', titulo));
  cabecera.append(nodo('span', 'rol', `${juego.rondas} rondas`));
  return tarjeta(cabecera, lista);
}

function montarResultados(contenedor, estado, acciones) {
  const juego = estado.juego;
  const r = juego.resultados;
  const final = juego.fase === 'final';
  const partes = [];

  const titulo = nodo('div', 'titulo-pantalla');
  titulo.append(nodo('h1', null, final ? 'Partida terminada' : `Ronda ${juego.ronda} de ${juego.rondas}`));
  partes.push(titulo);

  if (juego.cortada) {
    partes.push(nodo('p', 'aviso', 'El anfitrión ha terminado la partida antes de tiempo.'));
  }

  if (final && juego.ganadores?.length) {
    const gana = nodo('div', 'banner banner-ganador');
    gana.append(nodo('strong', null, juego.ganadores.length > 1 ? '\u{1F3C6} Empate' : '\u{1F3C6} Gana la partida'));
    gana.append(nodo('span', null, enumerar(juego.ganadores.map((id) => acciones.nombreDe(id)))));
    partes.push(gana);
  }

  partes.push(marcador(estado, final ? 'Clasificación final' : 'Marcador'));

  if (r?.manzanas?.length) {
    const lista = nodo('div', 'anunciadas');
    for (const m of r.manzanas) {
      const fila = nodo('div', `anunciada${m.puntos ? ' puntua' : ''}`);
      fila.append(nodo('span', 'pareja-dibujo', imagenDe(juego, m.manzana)?.dibujo ?? '?'));
      fila.append(nodo('span', 'anunciada-quien', enumerar(m.quienes.map((id) => acciones.nombreDe(id)))));
      fila.append(nodo('span', 'bola bola-bono', `+${m.puntos}`));
      lista.append(fila);
    }
    const piezas = [nodo('h2', 'titulo-seccion', 'Manzanas podridas'), lista];
    if (r.sinManzana?.length) {
      piezas.push(nodo('p', 'pista',
        `Sin manzana por no acabar las parejas: ${enumerar(r.sinManzana.map((id) => acciones.nombreDe(id)))}`));
    }
    partes.push(tarjeta(...piezas));
  }

  if (r?.anunciadas?.length) {
    partes.push(tarjeta(
      nodo('h2', 'titulo-seccion', 'Las parejas de la ronda'),
      listaAnunciadas(juego, acciones),
    ));
  }

  if (estado.soyAnfitrion) {
    partes.push(final
      ? boton('boton principal grande', 'Revancha', () => acciones.enviar({ tipo: 'revancha' }))
      : boton('boton principal grande', 'Siguiente ronda', () => acciones.enviar({ tipo: 'siguienteRonda' })));
    partes.push(boton('boton fantasma', 'Volver al lobby', () => acciones.volverAlLobby()));
  } else {
    partes.push(nodo('p', 'pista', 'Esperando a que el anfitrión continúe...'));
  }

  contenedor.replaceChildren(...partes.filter(Boolean));
  return { relojEl: null, relleno: null };
}

// ------------------------------------------------------------------ público

function pintar(contenedor, estado, acciones) {
  const juego = estado.juego;
  if (!juego) return;

  if (juego.fase === 'emparejando') {
    montaje = { refs: montarEmparejando(contenedor, estado, acciones), ultimoJuego: juego };
  } else if (juego.fase === 'anunciando') {
    elegida = null;
    montaje = { refs: montarAnunciando(contenedor, estado, acciones), ultimoJuego: juego };
  } else {
    elegida = null;
    montaje = { refs: montarResultados(contenedor, estado, acciones), ultimoJuego: juego };
  }

  tic(acciones.ahoraServidor());
}

function tic(ahora) {
  const juego = montaje?.ultimoJuego;
  if (!juego || juego.fase !== 'emparejando') return;
  pintarReloj(montaje.refs, juego, ahora, juego.finRonda, juego.segundos);
}

export default { pintar, tic, reiniciar };
