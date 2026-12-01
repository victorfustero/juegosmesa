// Pantallas de Interferencias: escribir, dibujar y ver el destrozo final.

import {
  nodo, tarjeta, boton, cabeceraTiempo, panelJugadores,
  bannerPausa, controlesAnfitrion, pintarReloj,
} from '../ui.js';
import { crearLienzo, vistaDibujo } from '../lienzo.js';

let montaje = null;

function reiniciar() {
  montaje = null;
}

const juegoAhora = () => montaje?.ultimoJuego;

function tituloPaso(juego) {
  if (juego.paso === 0) return 'Escribe una frase';
  return juego.tipo === 'dibujo' ? 'Dibuja esto' : '¿Qué han dibujado?';
}

function burbujaTexto(texto, autor) {
  const caja = nodo('div', 'burbuja');
  caja.append(nodo('p', 'burbuja-texto', texto || '(no escribió nada)'));
  if (autor) caja.append(nodo('span', 'burbuja-autor', autor));
  return caja;
}

function burbujaDibujo(trazos, autor) {
  const caja = nodo('div', 'burbuja burbuja-dibujo');
  caja.append(trazos?.length ? vistaDibujo(trazos) : nodo('p', 'burbuja-texto', '(no dibujó nada)'));
  if (autor) caja.append(nodo('span', 'burbuja-autor', autor));
  return caja;
}

// ----------------------------------------------------------------- el turno

function montarTurno(contenedor, estado, acciones) {
  const juego = estado.juego;
  const tiempo = cabeceraTiempo(`Paso ${juego.paso + 1} de ${juego.pasos}`);
  const banner = bannerPausa();
  const partes = [tiempo.caja, banner];

  partes.push(nodo('div', 'titulo-pantalla', null));
  partes[partes.length - 1].append(nodo('h1', null, tituloPaso(juego)));

  // Lo que dejó el jugador anterior en esta cadena.
  if (juego.anterior) {
    partes.push(juego.anterior.tipo === 'texto'
      ? burbujaTexto(juego.anterior.texto, juego.anterior.autor)
      : burbujaDibujo(juego.anterior.trazos, juego.anterior.autor));
  }

  let lienzo = null;
  let campo = null;
  let pendiente = null;

  const guardar = (inmediato) => {
    clearTimeout(pendiente);
    const envio = () => acciones.enviar(juego.tipo === 'texto'
      ? { tipo: 'guardar', texto: campo.value }
      : { tipo: 'guardar', trazos: lienzo.obtenerTrazos() });
    if (inmediato) envio();
    else pendiente = setTimeout(envio, juego.tipo === 'texto' ? 400 : 1500);
  };

  const aviso = nodo('p', 'aviso');
  aviso.hidden = true;

  if (juego.tipo === 'texto') {
    campo = document.createElement('input');
    campo.type = 'text';
    campo.value = juego.miTexto ?? '';
    campo.maxLength = 120;
    campo.placeholder = juego.paso === 0 ? 'Lo que se te ocurra' : 'Lo que crees que es';
    campo.autocomplete = 'off';
    campo.enterKeyHint = 'done';
    campo.addEventListener('input', () => { aviso.hidden = true; guardar(false); });
    campo.addEventListener('blur', () => guardar(true));
    campo.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); campo.blur(); } });
    partes.push(tarjeta(campo));
  } else {
    lienzo = crearLienzo({
      trazosIniciales: juego.misTrazos,
      alCambiar: () => { aviso.hidden = true; guardar(false); },
    });
    partes.push(tarjeta(lienzo.caja));
  }

  // Pegado abajo: dibujando no se puede arrastrar la pagina para bajar, que
  // el lienzo se queda el dedo.
  const listo = boton('boton principal grande boton-pegado', 'Listo', () => {
    if (juego.tipo === 'texto' && !campo.value.trim()) {
      aviso.textContent = 'Escribe algo antes de pasarlo.';
      aviso.hidden = false;
      campo.focus();
      return;
    }
    if (juego.tipo === 'dibujo' && !lienzo.hayAlgo()) {
      aviso.textContent = 'Dibuja algo, aunque sea un garabato.';
      aviso.hidden = false;
      return;
    }
    aviso.hidden = true;
    acciones.enviar(juego.tipo === 'texto'
      ? { tipo: 'listo', texto: campo.value }
      : { tipo: 'listo', trazos: lienzo.obtenerTrazos() });
  });

  const seguir = boton('boton fantasma', 'Quiero cambiarlo', () => acciones.enviar({ tipo: 'seguir' }));
  seguir.hidden = true;

  const panel = nodo('div');
  const controles = controlesAnfitrion(estado, acciones, juegoAhora);

  partes.push(listo, aviso, seguir, panel);
  if (controles.caja) partes.push(controles.caja);

  contenedor.replaceChildren(...partes.filter(Boolean));
  return { ...tiempo, campo, lienzo, listo, seguir, aviso, banner, panel, pausa: controles.pausa };
}

function refrescarTurno(refs, estado, acciones) {
  const juego = estado.juego;

  refs.banner.hidden = !juego.pausado;
  if (refs.pausa) refs.pausa.textContent = juego.pausado ? 'Reanudar' : 'Pausa';

  const bloqueado = juego.heTerminado || juego.pausado;
  if (refs.campo) refs.campo.disabled = bloqueado;
  if (refs.lienzo) refs.lienzo.bloquear(bloqueado);
  refs.listo.hidden = juego.heTerminado;
  refs.listo.disabled = juego.pausado;
  refs.seguir.hidden = !juego.heTerminado || juego.pausado;
  if (juego.heTerminado) refs.aviso.hidden = true;

  const listos = new Set(juego.listos);
  refs.panel.replaceChildren(panelJugadores(estado, 'Jugadores', (j) => {
    if (!juego.enLaPartida && j.id === estado.yo) return nodo('span', 'insignia gris', 'mirando');
    return listos.has(j.id)
      ? nodo('span', 'insignia verde', 'listo')
      : nodo('span', 'insignia gris', juego.tipo === 'dibujo' ? 'dibujando' : 'escribiendo');
  }));
}

// ------------------------------------------------------------- presentación

function montarPresentacion(contenedor, estado, acciones) {
  const juego = estado.juego;
  const p = juego.presentacion;
  const partes = [];

  const titulo = nodo('div', 'titulo-pantalla');
  titulo.append(nodo('h1', null, p.origen ? `Cadena de ${p.origen}` : `Cadena ${p.cadena + 1}`));
  titulo.append(nodo('p', 'pista', `Cadena ${p.cadena + 1} de ${p.total}`));
  partes.push(titulo);

  const hilo = nodo('div', 'hilo');
  p.pasos.forEach((paso, i) => {
    const bloque = nodo('div', 'hilo-paso' + (i === p.pasos.length - 1 ? ' nuevo' : ''));
    bloque.append(paso.tipo === 'texto'
      ? burbujaTexto(paso.texto, paso.autor)
      : burbujaDibujo(paso.trazos, paso.autor));
    hilo.append(bloque);
  });
  partes.push(hilo);

  if (estado.soyAnfitrion) {
    const ultima = p.cadena === p.total - 1 && p.hasta >= p.largo;
    partes.push(boton('boton principal grande',
      p.hasta < p.largo ? 'Siguiente' : (ultima ? 'Terminar' : 'Siguiente cadena'),
      () => acciones.enviar({ tipo: 'avanzar' })));
    if (p.hasta > 1 || p.cadena > 0) {
      partes.push(boton('boton fantasma', 'Atrás', () => acciones.enviar({ tipo: 'retroceder' })));
    }
  } else {
    partes.push(nodo('p', 'pista', 'Lo va pasando el anfitrión.'));
  }

  contenedor.replaceChildren(...partes);
  return { relojEl: null };
}

// -------------------------------------------------------------------- final

function montarFinal(contenedor, estado, acciones) {
  const juego = estado.juego;
  const partes = [];

  const titulo = nodo('div', 'titulo-pantalla');
  titulo.append(nodo('h1', null, 'Se acabó'));
  partes.push(titulo);

  if (juego.cortada) {
    partes.push(nodo('p', 'aviso', 'El anfitrión ha cortado la partida: las cadenas están a medias.'));
  }

  const lista = nodo('div', 'grupos');
  for (const c of juego.resumen) {
    const caja = nodo('button', 'grupo');
    caja.type = 'button';
    const cab = nodo('div', 'grupo-cabecera');
    cab.append(nodo('strong', null, c.frase || '(sin frase)'));
    caja.append(cab);
    const pie = nodo('div', 'grupo-miembros');
    pie.append(nodo('span', 'quien-chip', c.origen ? `empezó ${c.origen}` : 'lo puso el juego'));
    if (c.final && c.final !== c.frase) pie.append(nodo('span', 'quien-chip', `acabó en «${c.final}»`));
    caja.append(pie);
    caja.addEventListener('click', () => acciones.enviar({ tipo: 'verCadena', cadena: c.indice }));
    lista.append(caja);
  }
  partes.push(tarjeta(nodo('h2', 'titulo-seccion', 'Toca una cadena para volver a verla'), lista));

  if (estado.soyAnfitrion) {
    partes.push(boton('boton principal grande', 'Otra partida', () => acciones.enviar({ tipo: 'revancha' })));
    partes.push(boton('boton fantasma', 'Volver al lobby', () => acciones.volverAlLobby()));
  }

  contenedor.replaceChildren(...partes);
  return { relojEl: null };
}

// ------------------------------------------------------------------- público

function pintar(contenedor, estado, acciones) {
  const juego = estado.juego;
  if (!juego) return;

  const clave = `${juego.fase}:${juego.paso}`;
  const vigente = montaje?.clave === clave
    && (montaje.refs.campo?.isConnected || montaje.refs.lienzo?.caja?.isConnected);

  if (juego.fase === 'turno') {
    if (!vigente) montaje = { clave, refs: montarTurno(contenedor, estado, acciones) };
    montaje.ultimoJuego = juego;
    refrescarTurno(montaje.refs, estado, acciones);
  } else if (juego.fase === 'presentacion') {
    const clavePres = `pres:${juego.presentacion.cadena}:${juego.presentacion.hasta}`;
    montaje = { clave: clavePres, refs: montarPresentacion(contenedor, estado, acciones), ultimoJuego: juego };
  } else {
    montaje = { clave, refs: montarFinal(contenedor, estado, acciones), ultimoJuego: juego };
  }

  tic(acciones.ahoraServidor());
}

function tic(ahora) {
  const juego = montaje?.ultimoJuego;
  if (!juego || juego.fase !== 'turno') return;
  pintarReloj(montaje.refs, juego, ahora, juego.finPaso, juego.segundos);
}

export default { pintar, tic, reiniciar };
