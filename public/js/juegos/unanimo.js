// Pantallas de Unánimo. Se escribe en una lista de huecos numerados, el
// anfitrión repasa las palabras juntando las que son la misma cosa, y después
// se ve lo que ha puntuado cada una.

import {
  nodo, tarjeta, boton, cabeceraTiempo, panelJugadores,
  bannerPausa, controlesAnfitrion, pintarReloj, enumerar,
} from '../ui.js';

let montaje = null;
let uniendo = null; // id del grupo que el anfitrión está moviendo

function reiniciar() {
  montaje = null;
  uniendo = null;
}

const juegoAhora = () => montaje?.ultimoJuego;

function tarjetaTema(juego, ronda, tema) {
  const caja = nodo('div', 'tarjeta pregunta');
  caja.append(nodo('p', 'etiqueta', `Tema ${ronda ?? juego.ronda} de ${juego.rondas}`));
  caja.append(nodo('h1', null, tema ?? juego.tema));
  return caja;
}

function leyendaPuntos(juego) {
  const caja = nodo('div', 'leyenda');
  const fila = (etiqueta, texto, clase) => {
    const f = nodo('div', 'leyenda-fila');
    f.append(nodo('span', `bola ${clase}`, etiqueta));
    f.append(nodo('span', null, texto));
    caja.append(f);
  };
  fila('0', 'Palabra que no ha escrito nadie más: 0 puntos', 'bola-0');
  fila('2', 'La que coincide con otro jugador: 2 puntos', 'bola-2');
  fila('4', 'Cuanta más gente la escriba, más vale: 1 punto por jugador', 'bola-3');
  fila(`+${juego.bonus}`, `Y si sumas ${juego.umbral} o más en la ronda, bono de ${juego.bonus}`, 'bola-bono');
  return caja;
}

// Marcador con los puntos de la partida y lo sumado en la última ronda.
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

    // Lo de la ronda y el bono se ensenan aparte, para que se vea de donde
    // sale cada cosa: +15 por coincidir y +5 de bono hacen los 20.
    const conBono = juego.resultados?.bonusPara?.includes(j.id);
    const ronda = (juego.resultados?.puntosRonda?.[j.id] ?? 0) - (conBono ? juego.resultados.bonus : 0);
    if (ronda) li.append(nodo('span', 'suma', `+${ronda}`));
    if (conBono) li.append(nodo('span', 'bola bola-bono', `+${juego.resultados.bonus}`));
    li.append(nodo('span', 'total', String(j.puntos)));
    lista.append(li);
  });

  const cabecera = nodo('div', 'cabecera-marcador');
  cabecera.append(nodo('h2', 'titulo-seccion', titulo));
  cabecera.append(nodo('span', 'rol', `${juego.rondas} ronda${juego.rondas > 1 ? 's' : ''}`));
  return tarjeta(cabecera, lista);
}

// ------------------------------------------------------------- escribiendo

function montarEscribiendo(contenedor, estado, acciones) {
  const juego = estado.juego;
  const tiempo = cabeceraTiempo(`Ronda ${juego.ronda} de ${juego.rondas}`);
  const banner = bannerPausa();

  const lista = nodo('div', 'lista-palabras');
  const campos = [];
  const pendientes = new Map();

  const mandar = (i, inmediato) => {
    clearTimeout(pendientes.get(i));
    const envio = () => {
      pendientes.delete(i);
      acciones.enviar({ tipo: 'palabra', indice: i, texto: campos[i].value });
    };
    if (inmediato) envio();
    else pendientes.set(i, setTimeout(envio, 400));
  };

  const mandarTodo = () => {
    for (let i = 0; i < campos.length; i++) mandar(i, true);
  };

  for (let i = 0; i < juego.palabras; i++) {
    const fila = nodo('label', 'fila-palabra');
    fila.append(nodo('span', 'num-palabra', String(i + 1)));

    const campo = document.createElement('input');
    campo.type = 'text';
    campo.value = juego.misPalabras?.[i] ?? '';
    campo.maxLength = 30;
    campo.autocomplete = 'off';
    campo.autocapitalize = 'none';
    campo.spellcheck = false;
    campo.placeholder = i === 0 ? 'Lo primero que se te ocurra' : '';
    campo.enterKeyHint = i === juego.palabras - 1 ? 'done' : 'next';

    campo.addEventListener('input', () => { refs.aviso.hidden = true; mandar(i, false); contar(); });
    campo.addEventListener('blur', () => mandar(i, true));
    campo.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      mandar(i, true);
      if (campos[i + 1]) campos[i + 1].focus();
      else campo.blur();
    });

    fila.append(campo);
    campos.push(campo);
    lista.append(fila);
  }

  const cuenta = nodo('p', 'pista');
  const contar = () => {
    const escritas = campos.filter((c) => c.value.trim()).length;
    cuenta.textContent = `${escritas} de ${juego.palabras} escritas`;
  };

  const aviso = nodo('p', 'aviso');
  aviso.hidden = true;

  const terminar = boton('boton principal grande', 'He terminado', () => {
    mandarTodo();
    if (!campos.some((c) => c.value.trim())) {
      aviso.textContent = 'Escribe al menos una palabra antes de terminar.';
      aviso.hidden = false;
      campos[0].focus();
      return;
    }
    aviso.hidden = true;
    acciones.enviar({ tipo: 'listo' });
  });

  const seguir = boton('boton fantasma', 'Seguir escribiendo', () => {
    acciones.enviar({ tipo: 'seguir' });
  });

  const panel = nodo('div');
  const controles = controlesAnfitrion(estado, acciones, juegoAhora);
  const refs = {
    ...tiempo, campos, aviso, cuenta, terminar, seguir, banner, panel,
    pausa: controles.pausa, mandarTodo,
  };

  contenedor.replaceChildren(
    ...[
      tiempo.caja, banner, tarjetaTema(juego),
      tarjeta(lista, cuenta), terminar, aviso, seguir,
      tarjeta(nodo('h2', 'titulo-seccion', 'Cómo se puntúa'), leyendaPuntos(juego)),
      panel, controles.caja,
    ].filter(Boolean),
  );

  contar();
  return refs;
}

function refrescarEscribiendo(refs, estado) {
  const juego = estado.juego;
  const bloqueado = juego.heTerminado || juego.pausado;

  for (const campo of refs.campos) campo.disabled = bloqueado;
  refs.terminar.hidden = juego.heTerminado;
  refs.terminar.disabled = juego.pausado;
  refs.seguir.hidden = !juego.heTerminado || juego.pausado;
  refs.banner.hidden = !juego.pausado;
  if (refs.pausa) refs.pausa.textContent = juego.pausado ? 'Reanudar' : 'Pausa';
  if (juego.heTerminado) refs.aviso.hidden = true;

  const listos = new Set(juego.listos);
  refs.panel.replaceChildren(panelJugadores(estado, 'Jugadores', (j) => (listos.has(j.id)
    ? nodo('span', 'insignia verde', 'ha terminado')
    : nodo('span', 'insignia gris', 'escribiendo'))));
}

// ----------------------------------------------------------------- revisión

function montarRevision(contenedor, estado, acciones) {
  const juego = estado.juego;
  const partes = [cabeceraTiempo(`Ronda ${juego.ronda} de ${juego.rondas}`).caja, tarjetaTema(juego)];

  const banner = nodo('div', 'banner banner-votacion');
  banner.append(nodo('strong', null, 'Repaso de palabras'));
  banner.append(nodo('span', null, estado.soyAnfitrion
    ? 'Junta las que sean la misma cosa escrita de otra forma: toca una y luego la otra. '
      + 'Con la ✕ tachas la que no valga. Cuando esté bien, puntúa.'
    : 'El anfitrión está repasando las palabras antes de puntuar.'));
  partes.push(banner);

  const lista = nodo('div', 'grupos');
  for (const grupo of juego.grupos) {
    const fila = nodo('div', 'grupo-fila');

    const caja = nodo('button', 'grupo'
      + (uniendo === grupo.id ? ' uniendo' : '')
      + (grupo.anulado ? ' anulado' : ''));
    caja.type = 'button';
    caja.disabled = !estado.soyAnfitrion;

    const cabecera = nodo('div', 'grupo-cabecera');
    cabecera.append(nodo('strong', null, grupo.etiqueta));
    cabecera.append(nodo('span', 'cuenta', String(grupo.miembros.length)));
    caja.append(cabecera);

    const quienes = nodo('div', 'grupo-miembros');
    for (const m of grupo.miembros) {
      const texto = m.texto.trim().toLowerCase() === grupo.etiqueta.trim().toLowerCase()
        ? acciones.nombreDe(m.jugadorId)
        : `${acciones.nombreDe(m.jugadorId)} («${m.texto}»)`;
      quienes.append(nodo('span', 'quien-chip', texto));
    }
    caja.append(quienes);

    caja.addEventListener('click', () => {
      if (!uniendo) { uniendo = grupo.id; acciones.repintar(); return; }
      if (uniendo === grupo.id) { uniendo = null; acciones.repintar(); return; }
      acciones.enviar({ tipo: 'unir', origen: uniendo, destino: grupo.id });
      uniendo = null;
    });

    fila.append(caja);

    if (estado.soyAnfitrion) {
      const anular = boton('boton-anular' + (grupo.anulado ? ' activo' : ''),
        grupo.anulado ? '↺' : '✕', () => {
          uniendo = null;
          acciones.enviar({ tipo: 'anular', grupo: grupo.id });
        });
      anular.title = grupo.anulado ? 'Devolverla al juego' : 'Esta palabra no vale';
      fila.append(anular);
    }

    lista.append(fila);
  }
  partes.push(tarjeta(lista));

  if (juego.sinEscribir.length) {
    partes.push(nodo('p', 'pista',
      'Sin escribir nada: ' + enumerar(juego.sinEscribir.map((id) => acciones.nombreDe(id)))));
  }

  if (estado.soyAnfitrion) {
    partes.push(boton('boton principal grande', 'Puntuar la ronda', () => {
      uniendo = null;
      acciones.enviar({ tipo: 'puntuar' });
    }));
    partes.push(boton('boton fantasma', 'Empezar el repaso de cero', () => {
      uniendo = null;
      acciones.enviar({ tipo: 'deshacerRepaso' });
    }));
  } else {
    partes.push(nodo('p', 'pista', 'Esperando al anfitrión...'));
  }

  const controles = controlesAnfitrion(estado, acciones, juegoAhora);
  if (controles.caja) partes.push(controles.caja);

  contenedor.replaceChildren(...partes.filter(Boolean));
  return { relojEl: null, relleno: null };
}

// --------------------------------------------------------------- resultados

function claseDePuntos(puntos) {
  if (!puntos) return 'bola-0';
  if (puntos === 2) return 'bola-2';
  return 'bola-3';
}

function montarResultados(contenedor, estado, acciones) {
  const juego = estado.juego;
  const resultados = juego.resultados;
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

  if (resultados) {
    partes.push(tarjetaTema(juego, resultados.ronda, resultados.tema));

    const lista = nodo('div', 'grupos');
    for (const grupo of resultados.grupos) {
      const caja = nodo('div', 'grupo'
        + (grupo.puntos >= 2 ? ' coincide' : '')
        + (grupo.anulado ? ' anulado' : ''));

      const cabecera = nodo('div', 'grupo-cabecera');
      cabecera.append(nodo('strong', null, grupo.etiqueta));
      if (grupo.anulado) cabecera.append(nodo('span', 'marca-nula', 'no vale'));
      // Aqui no se pone cuanta gente la ha escrito: es justo lo que valen los
      // puntos, y los nombres van debajo.
      cabecera.append(nodo('span', `bola ${claseDePuntos(grupo.puntos)}`, String(grupo.puntos)));
      caja.append(cabecera);

      const quienes = nodo('div', 'grupo-miembros');
      for (const m of grupo.miembros) {
        const texto = m.texto.trim().toLowerCase() === grupo.etiqueta.trim().toLowerCase()
          ? acciones.nombreDe(m.jugadorId)
          : `${acciones.nombreDe(m.jugadorId)} («${m.texto}»)`;
        quienes.append(nodo('span', 'quien-chip', texto));
      }
      caja.append(quienes);
      lista.append(caja);
    }
    partes.push(tarjeta(nodo('h2', 'titulo-seccion', 'Lo que ha escrito cada uno'), lista));

    if (resultados.bonusPara.length) {
      const bono = nodo('div', 'banner banner-bono');
      bono.append(nodo('strong', null, `\u{1F31F} Bono de +${resultados.bonus}`));
      bono.append(nodo('span', null,
        `${enumerar(resultados.bonusPara.map((id) => acciones.nombreDe(id)))} `
        + `${resultados.bonusPara.length > 1 ? 'han llegado' : 'ha llegado'} a los ${resultados.umbral} `
        + 'puntos que hacían falta en la ronda.'));
      partes.push(bono);
    } else {
      partes.push(nodo('p', 'pista',
        `Nadie ha llegado a ${resultados.umbral} puntos en la ronda, así que esta vez no hay bono.`));
    }

    if (resultados.sinEscribir.length) {
      partes.push(nodo('p', 'pista',
        'Sin escribir nada: ' + enumerar(resultados.sinEscribir.map((id) => acciones.nombreDe(id)))));
    }
  }

  if (estado.soyAnfitrion) {
    partes.push(final
      ? boton('boton principal grande', 'Revancha', () => acciones.enviar({ tipo: 'revancha' }))
      : boton('boton principal grande', 'Siguiente tema', () => acciones.enviar({ tipo: 'siguienteRonda' })));
    partes.push(boton('boton fantasma', 'Volver al lobby', () => acciones.volverAlLobby()));
  } else {
    partes.push(nodo('p', 'pista', 'Esperando a que el anfitrión continúe...'));
  }

  contenedor.replaceChildren(...partes);
  return { relojEl: null, relleno: null };
}

// ------------------------------------------------------------------- público

function pintar(contenedor, estado, acciones) {
  const juego = estado.juego;
  if (!juego) return;

  const clave = `${juego.fase}:${juego.ronda}`;
  const vigente = montaje?.clave === clave && montaje.refs.campos?.[0]?.isConnected;

  if (juego.fase === 'escribiendo') {
    if (!vigente) {
      montaje = { clave, refs: montarEscribiendo(contenedor, estado, acciones) };
      uniendo = null;
    }
    montaje.ultimoJuego = juego;
    refrescarEscribiendo(montaje.refs, estado);
  } else if (juego.fase === 'revision') {
    montaje = { clave, refs: montarRevision(contenedor, estado, acciones), ultimoJuego: juego };
  } else {
    uniendo = null;
    montaje = { clave, refs: montarResultados(contenedor, estado, acciones), ultimoJuego: juego };
  }

  tic(acciones.ahoraServidor());
}

function tic(ahora) {
  const juego = montaje?.ultimoJuego;
  if (!juego || juego.fase !== 'escribiendo') return;
  pintarReloj(montaje.refs, juego, ahora, juego.finRonda, juego.duracion);
}

export default { pintar, tic, reiniciar };
