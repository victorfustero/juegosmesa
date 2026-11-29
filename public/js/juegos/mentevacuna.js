// Pantallas de Mente Vacuna. El servidor agrupa las respuestas iguales; el
// anfitrión une a mano las que significan lo mismo antes de puntuar.

import {
  nodo, tarjeta, boton, cabeceraTiempo, panelJugadores,
  bannerPausa, controlesAnfitrion, pintarReloj,
} from '../ui.js';

let montaje = null;
let uniendo = null; // id del grupo que el anfitrión está moviendo

function reiniciar() {
  montaje = null;
  uniendo = null;
}

const juegoAhora = () => montaje?.ultimoJuego;

function tarjetaPregunta(juego) {
  const caja = nodo('div', 'tarjeta pregunta');
  caja.append(nodo('p', 'etiqueta', `Pregunta ${juego.ronda}`));
  caja.append(nodo('h1', null, juego.pregunta));
  return caja;
}

// Marcador con los puntos, lo que falta para la meta y quién lleva la vaca.
function marcador(estado, titulo) {
  const juego = estado.juego;
  const orden = [...estado.jugadores].sort((a, b) => b.puntos - a.puntos);
  const lista = nodo('ul', 'jugadores marcador');

  orden.forEach((j, i) => {
    const li = nodo('li', j.id === juego.ganador ? 'primero' : '');
    li.append(nodo('span', 'medalla', j.id === juego.vaca ? '\u{1F42E}' : `${i + 1}.º`));

    const bloque = nodo('div', 'quien-bloque');
    bloque.append(nodo('span', 'nombre-jugador', j.nombre + (j.id === estado.yo ? ' (tú)' : '')));
    bloque.append(nodo('span', 'rol', j.id === juego.vaca
      ? 'Con la vaca rosa: no puede ganar'
      : (j.esAnfitrion ? 'Anfitrión' : 'Invitado')));
    li.append(bloque);

    const ronda = juego.resultados?.puntosRonda?.[j.id];
    if (ronda) li.append(nodo('span', 'suma', `+${ronda}`));
    li.append(nodo('span', 'total', String(j.puntos)));
    lista.append(li);
  });

  const cabecera = nodo('div', 'cabecera-marcador');
  cabecera.append(nodo('h2', 'titulo-seccion', titulo));
  cabecera.append(nodo('span', 'rol', `meta: ${juego.meta}`));
  return tarjeta(cabecera, lista);
}

// ------------------------------------------------------------- respondiendo

function montarRespondiendo(contenedor, estado, acciones) {
  const juego = estado.juego;
  const tiempo = cabeceraTiempo(`Ronda ${juego.ronda}`);
  const banner = bannerPausa();

  const campo = document.createElement('input');
  campo.type = 'text';
  campo.value = juego.miRespuesta ?? '';
  campo.placeholder = 'Tu respuesta';
  campo.maxLength = 60;
  campo.autocomplete = 'off';
  campo.enterKeyHint = 'send';

  const aviso = nodo('p', 'aviso');
  aviso.hidden = true;

  let pendiente = null;
  const mandarTexto = (inmediato) => {
    clearTimeout(pendiente);
    const envio = () => acciones.enviar({ tipo: 'respuesta', texto: campo.value });
    if (inmediato) envio();
    else pendiente = setTimeout(envio, 300);
  };

  const enviar = boton('boton principal grande', 'Enviar respuesta', () => {
    if (!campo.value.trim()) {
      aviso.textContent = 'Escribe algo antes de enviar.';
      aviso.hidden = false;
      campo.focus();
      return;
    }
    aviso.hidden = true;
    mandarTexto(true);
    acciones.enviar({ tipo: 'enviar' });
  });

  const cambiar = boton('boton fantasma', 'Cambiar mi respuesta', () => {
    acciones.enviar({ tipo: 'editar' });
  });

  campo.addEventListener('input', () => { aviso.hidden = true; mandarTexto(false); });
  campo.addEventListener('blur', () => mandarTexto(true));
  campo.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); enviar.click(); } });

  const pista = nodo('p', 'pista',
    'Gana 1 punto quien coincida con la mayoría. Si no hay mayoría clara, no puntúa nadie. '
    + 'Al único que responda distinto a todos le cae la vaca rosa.');

  const panel = nodo('div');
  const controles = controlesAnfitrion(estado, acciones, juegoAhora);

  contenedor.replaceChildren(
    ...[
      tiempo.caja, banner, tarjetaPregunta(juego),
      tarjeta(campo, pista), enviar, aviso, cambiar, panel, controles.caja,
    ].filter(Boolean),
  );

  return { ...tiempo, campo, enviar, cambiar, aviso, banner, panel, pausa: controles.pausa };
}

function refrescarRespondiendo(refs, estado) {
  const juego = estado.juego;

  if (document.activeElement !== refs.campo && refs.campo.value !== (juego.miRespuesta ?? '')) {
    refs.campo.value = juego.miRespuesta ?? '';
  }
  refs.campo.disabled = juego.heEnviado || juego.pausado;
  refs.enviar.hidden = juego.heEnviado;
  refs.enviar.disabled = juego.pausado;
  refs.cambiar.hidden = !juego.heEnviado || juego.pausado;
  refs.banner.hidden = !juego.pausado;
  if (refs.pausa) refs.pausa.textContent = juego.pausado ? 'Reanudar' : 'Pausa';
  if (juego.heEnviado) refs.aviso.hidden = true;

  const enviados = new Set(juego.enviados);
  refs.panel.replaceChildren(panelJugadores(estado, 'Jugadores', (j) => (enviados.has(j.id)
    ? nodo('span', 'insignia verde', 'ha respondido')
    : nodo('span', 'insignia gris', 'pensando'))));
}

// ----------------------------------------------------------------- revisión

function montarRevision(contenedor, estado, acciones) {
  const juego = estado.juego;
  const partes = [cabeceraTiempo(`Ronda ${juego.ronda}`).caja, tarjetaPregunta(juego)];

  const banner = nodo('div', 'banner banner-votacion');
  banner.append(nodo('strong', null, 'Repaso de respuestas'));
  banner.append(nodo('span', null, estado.soyAnfitrion
    ? 'Junta las respuestas que signifiquen lo mismo: toca una y luego la otra. Cuando estén bien, puntúa.'
    : 'El anfitrión está juntando las respuestas que significan lo mismo.'));
  partes.push(banner);

  const lista = nodo('div', 'grupos');
  for (const grupo of juego.grupos) {
    const caja = nodo('button', 'grupo' + (uniendo === grupo.id ? ' uniendo' : ''));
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

    lista.append(caja);
  }
  partes.push(tarjeta(lista));

  if (juego.sinResponder.length) {
    partes.push(nodo('p', 'pista',
      'Sin responder: ' + juego.sinResponder.map((id) => acciones.nombreDe(id)).join(', ')));
  }

  if (estado.soyAnfitrion) {
    partes.push(boton('boton principal grande', 'Puntuar la ronda', () => {
      uniendo = null;
      acciones.enviar({ tipo: 'puntuar' });
    }));
    partes.push(boton('boton fantasma', 'Deshacer las uniones', () => {
      uniendo = null;
      acciones.enviar({ tipo: 'deshacerUniones' });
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

function montarResultados(contenedor, estado, acciones) {
  const juego = estado.juego;
  const resultados = juego.resultados;
  const final = juego.fase === 'final';
  const partes = [];

  const titulo = nodo('div', 'titulo-pantalla');
  titulo.append(nodo('h1', null, final ? 'Partida terminada' : `Ronda ${juego.ronda}`));
  partes.push(titulo);

  if (juego.cortada) {
    partes.push(nodo('p', 'aviso', 'El anfitrión ha terminado la partida antes de tiempo.'));
  }

  if (final && juego.ganador) {
    const gana = nodo('div', 'banner banner-ganador');
    gana.append(nodo('strong', null, '\u{1F3C6} Gana la partida'));
    gana.append(nodo('span', null, acciones.nombreDe(juego.ganador)));
    partes.push(gana);
  }

  partes.push(marcador(estado, final ? 'Clasificación final' : 'Marcador'));

  if (resultados) {
    partes.push(tarjetaPregunta({ ...juego, pregunta: resultados.pregunta, ronda: resultados.ronda }));

    const lista = nodo('div', 'grupos');
    for (const grupo of resultados.grupos) {
      const caja = nodo('div', 'grupo' + (grupo.mayoria ? ' mayoria' : ''));
      const cabecera = nodo('div', 'grupo-cabecera');
      cabecera.append(nodo('strong', null, grupo.etiqueta));
      if (grupo.mayoria) cabecera.append(nodo('span', 'marca-coincide', 'mayoría +1'));
      cabecera.append(nodo('span', 'cuenta', String(grupo.miembros.length)));
      caja.append(cabecera);

      const quienes = nodo('div', 'grupo-miembros');
      for (const m of grupo.miembros) quienes.append(nodo('span', 'quien-chip', acciones.nombreDe(m.jugadorId)));
      caja.append(quienes);
      lista.append(caja);
    }
    partes.push(tarjeta(lista));

    if (!resultados.hayMayoria) {
      partes.push(nodo('p', 'pista', 'No ha habido mayoría clara, así que esta ronda no puntúa nadie.'));
    }
    if (resultados.empateEnMeta) {
      partes.push(nodo('p', 'aviso',
        `Hay empate en la meta de ${juego.meta} puntos: se sigue jugando hasta que alguien se despegue.`));
    }
    if (resultados.vacaPara) {
      const vaca = nodo('div', 'banner banner-vaca');
      vaca.append(nodo('strong', null, '\u{1F42E} Vaca rosa'));
      vaca.append(nodo('span', null,
        `${acciones.nombreDe(resultados.vacaPara)} ha sido el único que ha pensado distinto. `
        + 'Mientras la tenga no puede ganar la partida.'));
      partes.push(vaca);
    }
    if (resultados.sinResponder.length) {
      partes.push(nodo('p', 'pista',
        'Sin responder: ' + resultados.sinResponder.map((id) => acciones.nombreDe(id)).join(', ')));
    }
  }

  if (estado.soyAnfitrion) {
    partes.push(final
      ? boton('boton principal grande', 'Revancha', () => acciones.enviar({ tipo: 'revancha' }))
      : boton('boton principal grande', 'Siguiente pregunta', () => acciones.enviar({ tipo: 'siguienteRonda' })));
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
  const vigente = montaje?.clave === clave && montaje.refs.campo?.isConnected;

  if (juego.fase === 'respondiendo') {
    if (!vigente) {
      montaje = { clave, refs: montarRespondiendo(contenedor, estado, acciones) };
      uniendo = null;
    }
    montaje.ultimoJuego = juego;
    refrescarRespondiendo(montaje.refs, estado);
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
  if (!juego || juego.fase !== 'respondiendo') return;
  pintarReloj(montaje.refs, juego, ahora, juego.finRonda, juego.duracion);
}

export default { pintar, tic, reiniciar };
