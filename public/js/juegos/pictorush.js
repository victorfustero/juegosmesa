// Pantallas de Picto Rush. La parte de dibujar va sola con el reloj: el
// movil va cantando las palabras y el lienzo se vacia cada vez, que es lo
// que hace la gracia. Las respuestas se dicen en voz alta y el lector solo
// dice si valen.

import {
  nodo, tarjeta, boton, plegable, panelJugadoresCompacto, controlesAnfitrion,
  cabeceraTiempo, pintarReloj, enumerar,
  rolDe,
} from '../ui.js';
import { crearLienzo, vistaDibujo } from '../lienzo.js';

let montaje = null;

function reiniciar() {
  montaje?.parar?.();
  montaje = null;
}

const juegoAhora = () => montaje?.ultimoJuego;

function cabecera(juego) {
  const caja = nodo('div', 'tarjeta cabecera-turno');
  caja.append(nodo('p', 'ronda', `Ronda ${juego.ronda} de ${juego.rondas}`));
  caja.append(nodo('p', 'rol', 'Picto Rush'));
  return caja;
}

// ---------------------------------------------------------------- dibujando

function montarDibujando(contenedor, estado, acciones) {
  const juego = estado.juego;
  const partes = [];
  const soyLector = juego.soyLector;

  const reloj = cabeceraTiempo(soyLector ? 'Están dibujando' : 'Dibuja, dibuja');
  partes.push(reloj.caja);

  const cartel = nodo('div', 'tarjeta palabra-rush');
  const numerito = nodo('span', 'palabra-numero', '');
  const texto = nodo('strong', 'palabra-texto', '');
  cartel.append(numerito, texto);
  partes.push(cartel);

  // Guardamos cada garabato antes de pasar a la palabra siguiente.
  const hoja = Array.from({ length: juego.cuantas }, () => []);
  let indice = -1;
  let lienzo = null;

  if (!soyLector) {
    lienzo = crearLienzo({ colorFijo: 0, grosorFijo: 1, sinHerramientas: true });
    partes.push(tarjeta(lienzo.caja));
    partes.push(nodo('p', 'pista', 'Un garabato por palabra. Lo que sea, pero que luego lo reconozcas.'));
  } else {
    const lista = nodo('ol', 'lista-palabras');
    for (const palabra of juego.palabras ?? []) lista.append(nodo('li', null, palabra));
    partes.push(tarjeta(nodo('h2', 'titulo-seccion', 'Las veinte palabras'), lista));
    partes.push(nodo('p', 'pista', 'Tú no dibujas: luego preguntas y dices si valen las respuestas.'));
  }

  const controles = controlesAnfitrion(estado, acciones, juegoAhora, { sinPausa: true });
  if (controles.caja) partes.push(controles.caja);

  contenedor.replaceChildren(...partes.filter(Boolean));

  const total = juego.cuantas * juego.segundos;

  const guardar = () => {
    if (!lienzo || indice < 0 || indice >= juego.cuantas) return;
    hoja[indice] = lienzo.obtenerTrazos().map((t) => ({ ...t, p: [...t.p] }));
    acciones.enviar({ tipo: 'dibujo', indice, trazos: hoja[indice] });
  };

  const latido = () => {
    const ahora = acciones.ahoraServidor();
    if (ahora < juego.inicio) {
      const faltan = Math.ceil((juego.inicio - ahora) / 1000);
      numerito.textContent = 'Preparados';
      texto.textContent = String(faltan);
      cartel.classList.add('esperando');
      pintarReloj(reloj, juego, ahora, juego.inicio, Math.ceil(CUENTA_ATRAS / 1000));
      return;
    }
    cartel.classList.remove('esperando');
    pintarReloj(reloj, juego, ahora, juego.fin, total);

    const toca = Math.min(juego.cuantas - 1,
      Math.floor((ahora - juego.inicio) / (juego.segundos * 1000)));
    if (toca === indice) return;

    guardar();
    indice = toca;
    lienzo?.vaciar();
    numerito.textContent = `${indice + 1} de ${juego.cuantas}`;
    texto.textContent = juego.palabras?.[indice] ?? '';
  };

  return { latido, guardar };
}

// --------------------------------------------------------- preguntas

function miDibujoDe(juego, indice) {
  const trazos = juego.miHoja?.[indice];
  if (!trazos) return null;
  const caja = vistaDibujo(trazos);
  return trazos.length ? caja : nodo('div', 'lienzo-vista vacio');
}

function montarPregunta(contenedor, estado, acciones) {
  const juego = estado.juego;
  const pregunta = juego.pregunta;
  if (!pregunta) return;

  const partes = [cabecera(juego)];
  const numero = pregunta.indice + 1;
  const aQuien = acciones.nombreDe(pregunta.jugador);
  const meToca = pregunta.jugador === estado.yo;
  const enCampana = juego.fase === 'campana';

  const cab = nodo('div', 'tarjeta pregunta-rush');
  cab.append(nodo('span', 'etiqueta', `Pregunta ${juego.vaPor} de ${juego.cuantasPreguntas}`));
  cab.append(nodo('h1', null, `¿Qué es el número ${numero}?`));
  if (juego.soyLector) {
    const soplo = nodo('div', 'respuesta-verdadera');
    soplo.append(nodo('span', 'etiqueta', 'Era'));
    soplo.append(nodo('strong', null, juego.palabra ?? ''));
    cab.append(soplo);
  }
  partes.push(cab);

  // Un bot no habla: escribe lo que dice y el lector lo juzga igual.
  const quienHabla = enCampana ? juego.pulsador : pregunta.jugador;
  const hablaUnBot = Boolean(estado.jugadores.find((j) => j.id === quienHabla)?.bot);
  const esperandoAlBot = hablaUnBot && !juego.dicho;

  const banner = nodo('div', `banner ${meToca && !enCampana ? 'banner-turno' : 'banner-espera'}`);
  if (enCampana) {
    banner.append(nodo('strong', null, juego.pulsador
      ? `🔔 ${acciones.nombreDe(juego.pulsador)}`
      : '🔔 ¡Campana!'));
    banner.append(nodo('span', null, juego.pulsador
      ? (hablaUnBot ? 'A ver qué contesta.' : 'Que lo diga en voz alta.')
      : `${aQuien} no se acuerda. El primero que toque se lo lleva.`));
  } else if (meToca) {
    banner.append(nodo('strong', null, 'Te toca a ti'));
    banner.append(nodo('span', null, 'Mira tu dibujo y dilo en voz alta.'));
  } else {
    banner.append(nodo('strong', null, `Le toca a ${aQuien}`));
    if (hablaUnBot) banner.append(nodo('span', null, 'A ver qué contesta.'));
  }
  partes.push(banner);

  if (juego.dicho) {
    const dice = nodo('div', 'tarjeta dice-bot');
    dice.append(nodo('span', 'etiqueta', `${acciones.nombreDe(quienHabla)} dice`));
    dice.append(nodo('strong', null, juego.dicho));
    partes.push(dice);
  }

  // Todos miran su propio dibujo: es la misma palabra para todos.
  if (!juego.soyLector) {
    const dibujo = miDibujoDe(juego, pregunta.indice);
    if (dibujo) partes.push(tarjeta(dibujo));
  }

  if (juego.soyLector) {
    const botones = nodo('div', 'controles-anfitrion');
    if (enCampana && !juego.pulsador) {
      botones.append(boton('boton pequeno', 'Nadie lo sabe',
        () => acciones.enviar({ tipo: 'nadie' })));
    } else if (esperandoAlBot) {
      // Al bot hay que dejarle escribir lo suyo antes de decirle que no vale.
      botones.append(nodo('p', 'pista', `${acciones.nombreDe(quienHabla)} lo está pensando...`));
    } else {
      botones.append(boton('boton principal', 'Vale',
        () => acciones.enviar({ tipo: 'juzgar', acierto: true })));
      botones.append(boton('boton pequeno peligro', 'No vale',
        () => acciones.enviar({ tipo: 'juzgar', acierto: false })));
    }
    partes.push(botones);
    partes.push(nodo('p', 'pista', enCampana
      ? `Si acierta se lleva ${juego.premioCampana}; si falla, ${juego.castigoCampana}.`
      : `Si acierta se lleva ${juego.acierto} puntos. Tú no cantes la palabra.`));
  } else if (enCampana && juego.puedoTocar && !juego.pulsador) {
    partes.push(boton('boton principal grande campana', '🔔 ¡Yo lo sé!',
      () => acciones.enviar({ tipo: 'campana' })));
  } else if (meToca && !enCampana) {
    partes.push(boton('boton fantasma', 'No me acuerdo',
      () => acciones.enviar({ tipo: 'paso' })));
  }

  partes.push(panelJugadoresCompacto(estado, (j) => {
    if (j.id === juego.lector) return { clase: 'turno', nota: 'lector' };
    if (j.id === juego.pulsador) return { clase: 'listo', nota: 'campana' };
    if (j.id === pregunta.jugador) return { clase: 'turno', nota: 'contesta' };
    if (juego.yaProbaron?.includes(j.id)) return { nota: 'falló' };
    return {};
  }));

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
    bloque.append(nodo('span', 'rol', rolDe(j)));
    li.append(bloque);
    const suma = juego.puntosRonda?.[j.id];
    if (suma) li.append(nodo('span', 'suma', suma > 0 ? `+${suma}` : String(suma)));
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
  const final = juego.fase === 'final';
  const partes = [];

  const titulo = nodo('div', 'titulo-pantalla');
  titulo.append(nodo('h1', null, final ? 'Partida terminada' : `Ronda ${juego.ronda} de ${juego.rondas}`));
  partes.push(titulo);

  if (juego.anulada) {
    partes.push(nodo('p', 'aviso', 'Se ha ido el lector, que era quien tenía las palabras, así que esta ronda no cuenta.'));
  } else if (juego.cortada) {
    partes.push(nodo('p', 'aviso', 'El anfitrión ha terminado la partida antes de tiempo.'));
  }

  if (final && juego.ganadores?.length) {
    const gana = nodo('div', 'banner banner-ganador');
    gana.append(nodo('strong', null, juego.ganadores.length > 1 ? '\u{1F3C6} Empate' : '\u{1F3C6} Gana la partida'));
    gana.append(nodo('span', null, enumerar(juego.ganadores.map((id) => acciones.nombreDe(id)))));
    partes.push(gana);
  }

  partes.push(marcador(estado, final ? 'Clasificación final' : 'Marcador'));

  // Lo mejor de la ronda: ver lo que te salio con un segundo por palabra.
  if (juego.palabras?.length) {
    const tira = nodo('div', 'tira-dibujos');
    juego.palabras.forEach((palabra, i) => {
      const celda = nodo('div', 'dibujo-palabra');
      const trazos = juego.miHoja?.[i];
      celda.append(trazos?.length ? vistaDibujo(trazos) : nodo('div', 'lienzo-vista vacio'));
      celda.append(nodo('span', 'dibujo-pie', `${i + 1}. ${palabra}`));
      tira.append(celda);
    });
    partes.push(plegable(juego.soyLector ? 'Las palabras de la ronda' : 'Tus veinte garabatos', tira));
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
}

// ------------------------------------------------------------------ público

const CUENTA_ATRAS = 3000;

function pintar(contenedor, estado, acciones) {
  const juego = estado.juego;
  if (!juego) return;

  if (juego.fase === 'dibujando') {
    // La pantalla de dibujar se monta una sola vez y va sola con el reloj.
    if (montaje?.fase !== 'dibujando' || montaje.ronda !== juego.ronda) {
      montaje?.parar?.();
      const pintura = montarDibujando(contenedor, estado, acciones);
      const timer = setInterval(pintura.latido, 100);
      montaje = {
        fase: 'dibujando',
        ronda: juego.ronda,
        ultimoJuego: juego,
        parar: () => { clearInterval(timer); pintura.guardar(); },
      };
      pintura.latido();
    }
    montaje.ultimoJuego = juego;
    return;
  }

  montaje?.parar?.();
  if (juego.fase === 'preguntando' || juego.fase === 'campana') {
    montarPregunta(contenedor, estado, acciones);
  } else {
    montarResultados(contenedor, estado, acciones);
  }
  montaje = { fase: juego.fase, ronda: juego.ronda, ultimoJuego: juego };
}

export default { pintar, reiniciar };
