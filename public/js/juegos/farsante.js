// Pantallas de El Farsante. Todos pintan sobre el mismo lienzo, un trazo por
// turno y cada uno con su color, así que al final se sabe quién hizo qué.

import {
  nodo, tarjeta, boton, cabeceraTiempo, panelJugadores,
  bannerPausa, controlesAnfitrion, pintarReloj, enumerar,
} from '../ui.js';
import { COLORES, crearLienzo, vistaDibujo } from '../lienzo.js';

let montaje = null;

function reiniciar() {
  montaje = null;
}

const juegoAhora = () => montaje?.ultimoJuego;
const colorDe = (juego, id) => COLORES[juego.colores?.[id] ?? 0] ?? COLORES[0];

function puntoColor(juego, id) {
  const punto = nodo('span', 'punto-color');
  punto.style.background = colorDe(juego, id);
  return punto;
}

// Lo que sabe cada uno: la categoría la ven todos, la palabra todos menos el
// farsante.
function tarjetaTema(juego) {
  const caja = nodo('div', 'tarjeta tema-secreto');
  caja.append(nodo('p', 'etiqueta', 'Categoría'));
  caja.append(nodo('h1', null, juego.categoria ?? ''));

  if (!juego.enLaRonda) {
    caja.append(nodo('p', 'pista', 'Esta ronda la ves desde fuera: entras en la siguiente.'));
    return caja;
  }

  if (juego.soyElFalso) {
    const aviso = nodo('div', 'soy-farsante');
    aviso.append(nodo('strong', null, 'Eres el farsante'));
    aviso.append(nodo('span', null, 'No sabes qué hay que dibujar. Mira lo que pintan los demás y disimula.'));
    caja.append(aviso);
  } else {
    const palabra = nodo('div', 'palabra-secreta');
    palabra.append(nodo('span', 'etiqueta', 'Hay que dibujar'));
    palabra.append(nodo('strong', null, juego.palabra ?? ''));
    caja.append(palabra);
  }
  return caja;
}

// La fila de jugadores en orden de turno, con su color.
function tiraDeTurnos(juego, acciones, estado) {
  const caja = nodo('div', 'tarjeta');
  caja.append(nodo('h2', 'titulo-seccion', 'Orden'));

  const tira = nodo('div', 'tira-turnos');
  juego.orden.forEach((id, i) => {
    const toca = juego.fase === 'dibujando' && juego.turnoDe === id;
    const chip = nodo('div', 'turno-chip' + (toca ? ' toca' : ''));
    chip.append(puntoColor(juego, id));
    chip.append(nodo('span', null, acciones.nombreDe(id) + (id === estado.yo ? ' (tú)' : '')));
    tira.append(chip);
    if (i < juego.orden.length - 1) tira.append(nodo('span', 'flecha', '›'));
  });

  caja.append(tira);
  return caja;
}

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

    const suma = juego.resultados?.puntosRonda?.[j.id];
    if (suma) li.append(nodo('span', 'suma', `+${suma}`));
    li.append(nodo('span', 'total', String(j.puntos)));
    lista.append(li);
  });

  const cabecera = nodo('div', 'cabecera-marcador');
  cabecera.append(nodo('h2', 'titulo-seccion', titulo));
  cabecera.append(nodo('span', 'rol', `meta: ${juego.meta}`));
  return tarjeta(cabecera, lista);
}

// -------------------------------------------------------------- dibujando

function montarDibujando(contenedor, estado, acciones) {
  const juego = estado.juego;
  const vuelta = Math.floor(juego.turno / juego.orden.length) + 1;
  const tiempo = cabeceraTiempo(`Vuelta ${vuelta} de ${juego.vueltas}`);
  const banner = bannerPausa();
  const meToca = juego.turnoDe === estado.yo;

  const partes = [tiempo.caja, banner, tarjetaTema(juego)];

  let lienzo = null;
  let listo = null;
  const aviso = nodo('p', 'aviso');
  aviso.hidden = true;

  if (meToca) {
    const titulo = nodo('div', 'titulo-pantalla');
    titulo.append(nodo('h1', null, 'Te toca: una raya y ya'));
    titulo.append(nodo('p', 'pista', 'Un solo trazo. En cuanto levantes el dedo, se acabó tu turno.'));
    partes.push(titulo);

    lienzo = crearLienzo({
      trazosFondo: juego.trazos,
      soloUno: true,
      colorFijo: juego.miColor ?? 0,
      grosorFijo: 1,
      alCambiar: () => { if (listo) listo.disabled = !lienzo.hayAlgo(); },
    });
    partes.push(lienzo.caja);

    listo = boton('boton principal grande', 'Listo', () => {
      const trazos = lienzo.obtenerTrazos();
      if (!trazos.length) {
        aviso.textContent = 'Pinta algo antes de pasar el turno.';
        aviso.hidden = false;
        return;
      }
      listo.disabled = true;
      lienzo.bloquear(true);
      acciones.enviar({ tipo: 'trazo', trazos });
    });
    listo.disabled = true;
    partes.push(listo, aviso);
  } else {
    const titulo = nodo('div', 'titulo-pantalla');
    titulo.append(nodo('h1', null, `Le toca a ${acciones.nombreDe(juego.turnoDe)}`));
    partes.push(titulo);
    partes.push(vistaDibujo(juego.trazos));
  }

  partes.push(tiraDeTurnos(juego, acciones, estado));

  const controles = controlesAnfitrion(estado, acciones, juegoAhora);
  if (controles.caja) partes.push(controles.caja);

  contenedor.replaceChildren(...partes.filter(Boolean));
  return { ...tiempo, banner, listo, lienzo, pausa: controles.pausa };
}

function refrescarDibujando(refs, estado) {
  const juego = estado.juego;
  refs.banner.hidden = !juego.pausado;
  if (refs.pausa) refs.pausa.textContent = juego.pausado ? 'Reanudar' : 'Pausa';
  refs.lienzo?.bloquear(Boolean(juego.pausado));
  if (refs.listo) refs.listo.disabled = juego.pausado || !refs.lienzo?.hayAlgo();
}

// ---------------------------------------------------------------- votando

function montarVotando(contenedor, estado, acciones) {
  const juego = estado.juego;
  const partes = [];

  const titulo = nodo('div', 'titulo-pantalla');
  titulo.append(nodo('h1', null, '¿Quién es el farsante?'));
  titulo.append(nodo('p', 'pista', 'Mirad el cuadro: hay una raya que no pinta nada.'));
  partes.push(titulo);

  partes.push(vistaDibujo(juego.trazos));
  partes.push(tarjetaTema(juego));

  if (juego.enLaRonda) {
    const lista = nodo('div', 'votos');
    for (const id of juego.orden) {
      if (id === estado.yo) continue;
      const b = nodo('button', 'voto' + (juego.miVoto === id ? ' elegido' : ''));
      b.type = 'button';
      b.append(puntoColor(juego, id));
      b.append(nodo('strong', null, acciones.nombreDe(id)));
      b.addEventListener('click', () => acciones.enviar({ tipo: 'voto', jugador: id }));
      lista.append(b);
    }
    partes.push(tarjeta(nodo('h2', 'titulo-seccion', 'Tu voto'), lista));

    if (juego.miVoto) {
      partes.push(boton('boton fantasma', 'Cambiar mi voto',
        () => acciones.enviar({ tipo: 'cambiarVoto' })));
    }
  }

  const votantes = new Set(juego.votantes);
  partes.push(panelJugadores(estado, 'Han votado', (j) => (votantes.has(j.id)
    ? nodo('span', 'insignia verde', 'ha votado')
    : nodo('span', 'insignia gris', 'pensando'))));

  if (estado.soyAnfitrion && juego.votantes.length > 0) {
    partes.push(boton('boton fantasma', 'Cerrar la votación ya',
      () => acciones.enviar({ tipo: 'cerrarVotacion' })));
  }

  const controles = controlesAnfitrion(estado, acciones, juegoAhora);
  if (controles.caja) partes.push(controles.caja);

  contenedor.replaceChildren(...partes.filter(Boolean));
  return { relojEl: null, relleno: null };
}

// ------------------------------------------------------------- adivinando

function montarAdivinando(contenedor, estado, acciones) {
  const juego = estado.juego;
  const tiempo = cabeceraTiempo('Última oportunidad');
  const soyYo = juego.acusado === estado.yo;
  const partes = [tiempo.caja];

  const titulo = nodo('div', 'titulo-pantalla');
  titulo.append(nodo('h1', null, soyYo
    ? 'Te han pillado'
    : `${acciones.nombreDe(juego.acusado)} era el farsante`));
  titulo.append(nodo('p', 'pista', soyYo
    ? 'Si dices lo que había que dibujar, ganas igual la ronda.'
    : 'Si acierta lo que estabais dibujando, se lleva la ronda de todos modos.'));
  partes.push(titulo);

  partes.push(vistaDibujo(juego.trazos));

  let campo = null;
  if (soyYo) {
    campo = document.createElement('input');
    campo.type = 'text';
    campo.maxLength = 40;
    campo.placeholder = 'Era un...';
    campo.autocomplete = 'off';
    campo.enterKeyHint = 'send';

    const aviso = nodo('p', 'aviso');
    aviso.hidden = true;

    const decir = boton('boton principal grande', 'Es mi respuesta', () => {
      if (!campo.value.trim()) {
        aviso.textContent = 'Escribe lo que crees que era.';
        aviso.hidden = false;
        return;
      }
      decir.disabled = true;
      acciones.enviar({ tipo: 'adivinar', texto: campo.value });
    });
    campo.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); decir.click(); } });

    partes.push(tarjeta(nodo('p', 'etiqueta', `Categoría: ${juego.categoria}`), campo));
    partes.push(decir, aviso);
  } else {
    partes.push(tarjeta(nodo('p', 'pista',
      `${acciones.nombreDe(juego.acusado)} está diciendo qué cree que era. Solo tiene una oportunidad.`)));
  }

  const controles = controlesAnfitrion(estado, acciones, juegoAhora);
  if (controles.caja) partes.push(controles.caja);

  contenedor.replaceChildren(...partes.filter(Boolean));
  return { ...tiempo, campo };
}

// ------------------------------------------------------------------ juicio

function montarJuicio(contenedor, estado, acciones) {
  const juego = estado.juego;
  const partes = [];

  const titulo = nodo('div', 'titulo-pantalla');
  titulo.append(nodo('h1', null, '¿Lo damos por bueno?'));
  partes.push(titulo);

  const caja = nodo('div', 'tarjeta careo');
  const suyo = nodo('div', 'careo-lado');
  suyo.append(nodo('span', 'etiqueta', 'Ha dicho'));
  suyo.append(nodo('strong', null, juego.intento || '(nada)'));
  const real = nodo('div', 'careo-lado');
  real.append(nodo('span', 'etiqueta', 'Era'));
  real.append(nodo('strong', null, juego.palabra ?? ''));
  caja.append(suyo, real);
  partes.push(caja);

  if (estado.soyAnfitrion) {
    partes.push(nodo('p', 'pista',
      'No está escrito igual, así que lo decide la mesa: ¿se refería a lo mismo?'));
    partes.push(boton('boton principal grande', 'Vale, ha acertado',
      () => acciones.enviar({ tipo: 'juzgar', vale: true })));
    partes.push(boton('boton grande peligro', 'No vale',
      () => acciones.enviar({ tipo: 'juzgar', vale: false })));
  } else {
    partes.push(nodo('p', 'pista', 'Decidid entre todos; el anfitrión aprieta el botón.'));
  }

  contenedor.replaceChildren(...partes.filter(Boolean));
  return { relojEl: null, relleno: null };
}

// -------------------------------------------------------------- resultados

function montarResultados(contenedor, estado, acciones) {
  const juego = estado.juego;
  const r = juego.resultados;
  const final = juego.fase === 'final';
  const partes = [];

  const titulo = nodo('div', 'titulo-pantalla');
  titulo.append(nodo('h1', null, final ? 'Partida terminada' : `Ronda ${juego.ronda}`));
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

  if (r) {
    const desenlace = nodo('div', `banner ${r.ganaElFarsante ? 'banner-farsante' : 'banner-artistas'}`);
    desenlace.append(nodo('strong', null, r.ganaElFarsante ? '\u{1F3AD} Gana el farsante' : '\u{1F3A8} Ganan los artistas'));
    desenlace.append(nodo('span', null, `${acciones.nombreDe(r.falso)} era el farsante.`
      + (r.pillado
        ? (r.acertada
          ? ` Le pillasteis, pero dijo «${r.intento}» y era eso.`
          : ` Le pillasteis y dijo «${r.intento || 'nada'}».`)
        : ' No le pillasteis.')));
    partes.push(desenlace);

    const tema = nodo('div', 'tarjeta tema-secreto');
    tema.append(nodo('p', 'etiqueta', r.categoria));
    tema.append(nodo('h1', null, r.palabra));
    partes.push(tema);

    partes.push(vistaDibujo(juego.trazos));

    // Quién votó a quién, que es la mitad de la gracia.
    const lista = nodo('ul', 'jugadores');
    for (const id of juego.orden) {
      const li = nodo('li');
      li.append(puntoColor(juego, id));
      const bloque = nodo('div', 'quien-bloque');
      bloque.append(nodo('span', 'nombre-jugador',
        acciones.nombreDe(id) + (id === r.falso ? ' \u{1F3AD}' : '')));
      bloque.append(nodo('span', 'rol', r.votos[id]
        ? `votó a ${acciones.nombreDe(r.votos[id])}`
        : 'no votó'));
      li.append(bloque);
      const votos = r.cuenta[id] ?? 0;
      if (votos) li.append(nodo('span', 'insignia gris', `${votos} voto${votos > 1 ? 's' : ''}`));
      lista.append(li);
    }
    partes.push(tarjeta(nodo('h2', 'titulo-seccion', 'La votación'), lista));
  }

  partes.push(marcador(estado, final ? 'Clasificación final' : 'Marcador'));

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

  if (juego.fase === 'dibujando') {
    const clave = `dib:${juego.ronda}:${juego.turno}`;
    if (montaje?.clave !== clave || !montaje.refs.caja?.isConnected) {
      montaje = { clave, refs: montarDibujando(contenedor, estado, acciones) };
    }
    montaje.ultimoJuego = juego;
    refrescarDibujando(montaje.refs, estado);
  } else if (juego.fase === 'adivinando') {
    // Pantalla con campo de texto: se monta una vez y no se toca.
    const clave = `adi:${juego.ronda}`;
    if (montaje?.clave !== clave) {
      montaje = { clave, refs: montarAdivinando(contenedor, estado, acciones) };
    }
    montaje.ultimoJuego = juego;
  } else if (juego.fase === 'votando') {
    montaje = { clave: 'vot', refs: montarVotando(contenedor, estado, acciones), ultimoJuego: juego };
  } else if (juego.fase === 'juicio') {
    montaje = { clave: 'jui', refs: montarJuicio(contenedor, estado, acciones), ultimoJuego: juego };
  } else {
    montaje = { clave: 'res', refs: montarResultados(contenedor, estado, acciones), ultimoJuego: juego };
  }

  tic(acciones.ahoraServidor());
}

function tic(ahora) {
  const juego = montaje?.ultimoJuego;
  if (!juego) return;
  if (juego.fase === 'dibujando') pintarReloj(montaje.refs, juego, ahora, juego.finTurno, juego.segundos);
  else if (juego.fase === 'adivinando') pintarReloj(montaje.refs, juego, ahora, juego.finAdivinar, 60);
}

export default { pintar, tic, reiniciar };
