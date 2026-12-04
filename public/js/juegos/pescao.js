// Pantallas de Chao Pescao. El pescador lee la pregunta sin ver la respuesta;
// los demás la ven, pero solo el del pez azul tiene que decir la verdad. Las
// respuestas se dicen en voz alta: el móvil solo reparte los peces y lleva la
// cuenta.

import {
  nodo, tarjeta, boton, panelJugadoresCompacto, controlesAnfitrion, enumerar,
} from '../ui.js';

let montaje = null;

function reiniciar() {
  montaje = null;
}

const juegoAhora = () => montaje?.ultimoJuego;

function cabecera(juego) {
  const caja = nodo('div', 'tarjeta cabecera-turno');
  caja.append(nodo('p', 'ronda', `Ronda ${juego.ronda} de ${juego.rondas}`));
  caja.append(nodo('p', 'rol', 'Chao Pescao'));
  return caja;
}

function tarjetaPregunta(juego, texto, respuesta) {
  const caja = nodo('div', 'tarjeta pregunta');
  caja.append(nodo('p', 'etiqueta', 'La pregunta'));
  caja.append(nodo('h1', null, texto ?? juego.pregunta));
  if (respuesta) {
    const bloque = nodo('div', 'respuesta-verdadera');
    bloque.append(nodo('span', 'etiqueta', 'La respuesta de verdad'));
    bloque.append(nodo('strong', null, respuesta));
    caja.append(bloque);
  }
  return caja;
}

function tarjetaPez(juego) {
  const azul = juego.miPez === 'azul';
  const caja = nodo('div', `tarjeta pez ${azul ? 'pez-azul' : 'pez-rojo'}`);
  caja.append(nodo('span', 'pez-dibujo', azul ? '🐟' : '🐠'));
  caja.append(nodo('strong', null, azul ? 'Te ha tocado decir la verdad' : 'Te toca mentir'));
  caja.append(nodo('span', 'pez-pista', azul
    ? 'Di la respuesta buena como si te la acabaras de inventar.'
    : 'Invéntate una respuesta que cuele. Vale parecerse a la de verdad.'));
  return caja;
}

// ------------------------------------------------------------------ leyendo

function montarLeyendo(contenedor, estado, acciones) {
  const juego = estado.juego;
  const partes = [cabecera(juego)];

  const turno = nodo('div', `banner ${juego.soyPescador ? 'banner-turno' : 'banner-espera'}`);
  if (juego.soyPescador) {
    turno.append(nodo('strong', null, '🎣 Eres el pescador'));
    turno.append(nodo('span', null, 'Lee la pregunta en voz alta y escucha. Uno dice la verdad.'));
  } else {
    turno.append(nodo('strong', null, `Pesca ${acciones.nombreDe(juego.pescador)}`));
  }
  partes.push(turno);

  if (!juego.soyPescador && juego.miPez) partes.push(tarjetaPez(juego));
  partes.push(tarjetaPregunta(juego, juego.pregunta, juego.respuesta));

  if (juego.soyPescador) {
    partes.push(boton('boton principal grande', 'Ya han contestado todos',
      () => acciones.enviar({ tipo: 'empezarPesca' })));
  } else if (juego.enLaRonda) {
    partes.push(nodo('p', 'pista', 'Contesta en voz alta cuando te toque. Cuando hayáis hablado todos, el pescador empieza a pescar.'));
  } else {
    partes.push(nodo('p', 'pista', 'Esta ronda la ves desde fuera: entras en la siguiente.'));
  }

  partes.push(panelJugadoresCompacto(estado, (j) => (j.id === juego.pescador
    ? { clase: 'turno', nota: 'pescador' }
    : {})));

  const controles = controlesAnfitrion(estado, acciones, juegoAhora, { sinPausa: true });
  if (controles.caja) partes.push(controles.caja);

  contenedor.replaceChildren(...partes.filter(Boolean));
}

// ----------------------------------------------------------------- pescando

function montarPescando(contenedor, estado, acciones) {
  const juego = estado.juego;
  const partes = [cabecera(juego)];

  const turno = nodo('div', `banner ${juego.soyPescador ? 'banner-turno' : 'banner-espera'}`);
  if (juego.soyPescador) {
    turno.append(nodo('strong', null, '¿Quién miente?'));
    turno.append(nodo('span', null, 'Cada acierto suma un punto. Si señalas al que dice la verdad, pierdes todo lo de la ronda.'));
  } else {
    turno.append(nodo('strong', null, `${acciones.nombreDe(juego.pescador)} está pescando`));
  }
  partes.push(turno);

  if (!juego.soyPescador && juego.miPez) partes.push(tarjetaPez(juego));
  partes.push(tarjetaPregunta(juego, juego.pregunta, juego.respuesta));

  const lista = nodo('div', 'personajes');
  for (const id of juego.banco) {
    const pillado = juego.pillados.includes(id);
    const fila = nodo('div', `personaje${pillado ? ' tachado' : ''}`);
    const cara = nodo('div', 'personaje-cara');
    cara.append(nodo('span', 'pareja-dibujo', pillado ? '🐠' : '🎣'));
    cara.append(nodo('span', 'personaje-nombre',
      acciones.nombreDe(id) + (id === estado.yo ? ' (tú)' : '')));
    if (pillado) cara.append(nodo('span', 'personaje-marca', 'mentía'));
    fila.append(cara);

    if (juego.soyPescador && !pillado) {
      fila.append(boton('boton pequeno peligro', '¡Chao pescao!',
        () => acciones.enviar({ tipo: 'pescar', jugador: id })));
    }
    lista.append(fila);
  }
  partes.push(tarjeta(lista));

  if (juego.soyPescador) {
    partes.push(boton('boton fantasma', 'Me planto y me quedo lo pescado',
      () => acciones.enviar({ tipo: 'plantarse' })));
  }

  const controles = controlesAnfitrion(estado, acciones, juegoAhora, { sinPausa: true });
  if (controles.caja) partes.push(controles.caja);

  contenedor.replaceChildren(...partes.filter(Boolean));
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

  const cab = nodo('div', 'cabecera-marcador');
  cab.append(nodo('h2', 'titulo-seccion', titulo));
  cab.append(nodo('span', 'rol', `${juego.rondas} rondas`));
  return tarjeta(cab, lista);
}

function montarResultados(contenedor, estado, acciones) {
  const juego = estado.juego;
  const r = juego.resultados;
  const final = juego.fase === 'final';
  const partes = [];

  const titulo = nodo('div', 'titulo-pantalla');
  titulo.append(nodo('h1', null, final ? 'Partida terminada' : `Ronda ${juego.ronda} de ${juego.rondas}`));
  partes.push(titulo);

  if (juego.anulada) {
    partes.push(nodo('p', 'aviso', 'Se ha ido alguien que hacía falta en la ronda, así que esta no cuenta.'));
  } else if (juego.cortada) {
    partes.push(nodo('p', 'aviso', 'El anfitrión ha terminado la partida antes de tiempo.'));
  }

  if (final && juego.ganadores?.length) {
    const gana = nodo('div', 'banner banner-ganador');
    gana.append(nodo('strong', null, juego.ganadores.length > 1 ? '\u{1F3C6} Empate' : '\u{1F3C6} Gana la partida'));
    gana.append(nodo('span', null, enumerar(juego.ganadores.map((id) => acciones.nombreDe(id)))));
    partes.push(gana);
  }

  if (r && !juego.anulada) {
    const cuantos = r.pillados.length;
    const quien = acciones.nombreDe(r.pescador);
    const desenlace = nodo('div', `banner ${r.fallo ? 'banner-fallo' : 'banner-acierto'}`);
    desenlace.append(nodo('strong', null, r.fallo
      ? '🐟 Picó con el pez azul'
      : (cuantos
        ? `🎣 ${quien} pescó ${cuantos === 1 ? 'a uno' : `a ${cuantos}`}`
        : `🎣 ${quien} se fue de vacío`)));
    desenlace.append(nodo('span', null, r.fallo
      ? `${acciones.nombreDe(r.azul)} decía la verdad, así que ${quien} se queda sin nada.`
      : (cuantos
        ? `${cuantos === 1 ? 'Cayó' : 'Cayeron'} ${enumerar(r.pillados.map((id) => acciones.nombreDe(id)))}.`
        : 'No pilló a nadie.')));
    partes.push(desenlace);

    partes.push(tarjetaPregunta(juego, r.pregunta, r.respuesta));

    const lista = nodo('div', 'personajes');
    const fila = (id, dibujo, papel, clase) => {
      const f = nodo('div', `personaje${clase ? ` ${clase}` : ''}`);
      const cara = nodo('div', 'personaje-cara');
      cara.append(nodo('span', 'pareja-dibujo', dibujo));
      cara.append(nodo('span', 'personaje-nombre',
        acciones.nombreDe(id) + (id === estado.yo ? ' (tú)' : '')));
      cara.append(nodo('span', 'personaje-marca', papel));
      f.append(cara);
      lista.append(f);
    };
    fila(r.azul, '🐟', 'decía la verdad', 'destapado');
    for (const id of r.rojos) {
      fila(id, '🐠', r.pillados.includes(id) ? 'pillado' : 'coló la mentira',
        r.pillados.includes(id) ? 'tachado' : '');
    }
    partes.push(tarjeta(nodo('h2', 'titulo-seccion', 'Quién era quién'), lista));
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
}

// ------------------------------------------------------------------ público

function pintar(contenedor, estado, acciones) {
  const juego = estado.juego;
  if (!juego) return;

  if (juego.fase === 'leyendo') montarLeyendo(contenedor, estado, acciones);
  else if (juego.fase === 'pescando') montarPescando(contenedor, estado, acciones);
  else montarResultados(contenedor, estado, acciones);

  montaje = { ultimoJuego: juego };
}

export default { pintar, reiniciar };
