// Pantallas de Just One. Todos escriben una pista de una palabra para el que
// adivina, el que reparte las pistas tacha las que no valen y el que adivina
// solo ve las que han quedado en pie.

import {
  nodo, tarjeta, boton, cabeceraTiempo, panelJugadoresCompacto,
  bannerPausa, controlesAnfitrion, pintarReloj, enumerar,
} from '../ui.js';

let montaje = null;

function reiniciar() {
  montaje = null;
}

const juegoAhora = () => montaje?.ultimoJuego;

const MOTIVOS = {
  repetida: 'repetida',
  palabra: 'es la palabra',
  mano: 'no vale',
};

// Cómo va el equipo: esto no es cada uno a lo suyo, el tanteo es de todos.
// En dos columnas, que son cuatro numeros y no hace falta una lista entera.
function marcadorEquipo(juego, titulo) {
  const cabecera = nodo('div', 'cabecera-marcador');
  cabecera.append(nodo('h2', 'titulo-seccion', titulo ?? 'Cómo vamos'));
  cabecera.append(nodo('span', 'rol', `${juego.cartas} cartas`));

  const rejilla = nodo('div', 'cuentas');
  const cuenta = (valor, texto, clase) => {
    const fila = nodo('div', 'cuenta-fila');
    fila.append(nodo('span', `bola ${clase}`, String(valor)));
    fila.append(nodo('span', null, texto));
    rejilla.append(fila);
  };
  cuenta(juego.aciertos, 'acertadas', 'bola-3');
  cuenta(juego.fallos, 'falladas', 'bola-mal');
  cuenta(juego.pasadas + juego.mudas, 'pasadas', 'bola-0');
  cuenta(juego.cartasRestantes, 'por jugar', 'bola-vacia');

  return tarjeta(cabecera, rejilla);
}

// La palabra: la ve todo el mundo menos el que tiene que acertarla.
function tarjetaPalabra(juego, acciones, palabra) {
  const caja = nodo('div', 'tarjeta tema-secreto');

  if (juego.soyQuien) {
    caja.append(nodo('p', 'etiqueta', 'Te toca adivinar'));
    caja.append(nodo('h1', null, '?'));
    caja.append(nodo('p', 'pista',
      'No mires los móviles de los demás. Te van a pasar las pistas que queden en pie.'));
    return caja;
  }

  // Quien adivina va en la cabecera, no aquí: aquí lo que importa es la
  // palabra.
  caja.append(nodo('p', 'etiqueta', 'Palabra a adivinar'));
  caja.append(nodo('h1', null, palabra ?? juego.palabra ?? ''));
  return caja;
}

function listaDePistas(pistas, acciones, { estado, alAnular } = {}) {
  const lista = nodo('div', 'grupos');

  for (const pista of pistas) {
    const fila = nodo('div', 'grupo-fila');
    const caja = nodo('div', 'grupo' + (pista.anulada ? ' anulado' : ''));

    const cabecera = nodo('div', 'grupo-cabecera');
    cabecera.append(nodo('strong', null, pista.texto));
    if (pista.anulada) cabecera.append(nodo('span', 'marca-nula', MOTIVOS[pista.motivo] ?? 'no vale'));
    caja.append(cabecera);

    const quienes = nodo('div', 'grupo-miembros');
    quienes.append(nodo('span', 'quien-chip', acciones.nombreDe(pista.jugadorId)
      + (estado && pista.jugadorId === estado.yo ? ' (tú)' : '')));
    caja.append(quienes);

    fila.append(caja);

    // Las repetidas no se pueden devolver al juego: son las dos o ninguna.
    if (alAnular && (!pista.anulada || pista.motivo === 'mano')) {
      const anular = boton('boton-anular' + (pista.anulada ? ' activo' : ''),
        pista.anulada ? '↺' : '✕', () => alAnular(pista));
      anular.title = pista.anulada ? 'Devolverla al juego' : 'Esta pista no vale';
      fila.append(anular);
    }

    lista.append(fila);
  }

  return lista;
}

// --------------------------------------------------------------- las pistas

function montarPistas(contenedor, estado, acciones) {
  const juego = estado.juego;
  const tiempo = cabeceraTiempo(`Carta ${juego.carta}/${juego.cartas} · `
    + (juego.soyQuien ? "adivinas tú" : `adivina ${acciones.nombreDe(juego.quien)}`));
  const banner = bannerPausa();
  const partes = [tiempo.caja, banner, tarjetaPalabra(juego, acciones)];

  let campo = null;
  let listo = null;
  let seguir = null;

  if (!juego.soyQuien) {
    const titulo = nodo('div', 'titulo-pantalla');
    titulo.append(nodo('h1', null, 'Una pista, una palabra'));
    titulo.append(nodo('p', 'pista', 'Si otro escribe la misma, se tachan las dos.'));
    partes.push(titulo);

    campo = document.createElement('input');
    campo.type = 'text';
    campo.value = juego.miPista ?? '';
    campo.maxLength = 24;
    campo.placeholder = 'Tu pista';
    campo.autocomplete = 'off';
    campo.autocapitalize = 'none';
    campo.spellcheck = false;
    campo.enterKeyHint = 'done';

    let pendiente = null;
    const mandar = (inmediato) => {
      clearTimeout(pendiente);
      const envio = () => {
        pendiente = null;
        acciones.enviar({ tipo: 'pista', texto: campo.value });
      };
      if (inmediato) envio();
      else pendiente = setTimeout(envio, 400);
    };

    const ponerTexto = () => {
      listo.textContent = campo.value.trim() ? 'Listo' : 'No se me ocurre nada';
    };

    // Una palabra es una palabra: aquí no se escriben espacios.
    campo.addEventListener('input', () => {
      const limpio = campo.value.replace(/\s+/g, '');
      if (limpio !== campo.value) campo.value = limpio;
      ponerTexto();
      mandar(false);
    });
    campo.addEventListener('blur', () => mandar(true));
    campo.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      mandar(true);
      campo.blur();
    });

    listo = boton('boton principal grande', 'Listo', () => {
      mandar(true);
      acciones.enviar({ tipo: 'listo' });
    });
    seguir = boton('boton fantasma', 'Cambiar la pista', () => {
      acciones.enviar({ tipo: 'seguir' });
    });

    partes.push(tarjeta(campo), listo, seguir);
    ponerTexto();
  } else {
    partes.push(tarjeta(nodo('p', 'pista',
      'Los demás están escribiendo su pista. Cuando terminen, el que reparte quitará las que se repitan.')));
  }

  const panel = nodo('div');
  const controles = controlesAnfitrion(estado, acciones, juegoAhora);
  partes.push(marcadorEquipo(juego), panel, controles.caja);

  contenedor.replaceChildren(...partes.filter(Boolean));
  return { ...tiempo, campo, listo, seguir, banner, panel, pausa: controles.pausa };
}

function refrescarPistas(refs, estado) {
  const juego = estado.juego;
  const bloqueado = juego.heTerminado || juego.pausado;

  if (refs.campo) refs.campo.disabled = bloqueado;
  if (refs.listo) {
    refs.listo.hidden = juego.heTerminado;
    refs.listo.disabled = juego.pausado;
  }
  if (refs.seguir) refs.seguir.hidden = !juego.heTerminado || juego.pausado;
  refs.banner.hidden = !juego.pausado;
  if (refs.pausa) refs.pausa.textContent = juego.pausado ? 'Reanudar' : 'Pausa';

  const listos = new Set(juego.listos ?? []);
  refs.panel.replaceChildren(panelJugadoresCompacto(estado, (j) => {
    if (j.id === juego.quien) return { clase: 'turno', nota: 'adivina' };
    return listos.has(j.id) ? { clase: 'listo', nota: '✓' } : {};
  }));
}

// ------------------------------------------------------------------ repaso

function montarRepaso(contenedor, estado, acciones) {
  const juego = estado.juego;
  const partes = [];

  // El que adivina no ve nada de esto: se enterará al acabar la carta.
  if (juego.soyQuien) {
    const titulo = nodo('div', 'titulo-pantalla');
    titulo.append(nodo('h1', null, 'Están repasando las pistas'));
    titulo.append(nodo('p', 'pista',
      `${acciones.nombreDe(juego.revisor)} está quitando las que se repiten. En cuanto acabe te paso las que queden.`));
    partes.push(titulo, marcadorEquipo(juego), panelJugadoresCompacto(estado));
    const controles = controlesAnfitrion(estado, acciones, juegoAhora);
    if (controles.caja) partes.push(controles.caja);
    contenedor.replaceChildren(...partes.filter(Boolean));
    return { relojEl: null, relleno: null };
  }

  partes.push(tarjetaPalabra(juego, acciones));

  const vivas = juego.pistas.filter((p) => !p.anulada);

  const comoVa = () => {
    if (!juego.pistas.length) return 'Nadie ha escrito ninguna pista, así que esta carta se pierde.';
    if (!vivas.length) return 'Se tachan todas entre ellas: no le llega ninguna pista y la carta se pierde.';
    if (!juego.soyRevisor) return `${acciones.nombreDe(juego.revisor)} está repasando las pistas.`;
    return 'Las repetidas ya están tachadas. Quita con la ✕ las que sean de la misma familia que la palabra, '
      + 'las traducciones y las que no sean una palabra. Luego pásaselas.';
  };

  const banner = nodo('div', 'banner banner-votacion');
  banner.append(nodo('strong', null, 'Repaso de pistas'));
  banner.append(nodo('span', null, comoVa()));
  partes.push(banner);
  partes.push(tarjeta(listaDePistas(juego.pistas, acciones, {
    estado,
    alAnular: juego.soyRevisor ? (pista) => acciones.enviar({ tipo: 'anular', pista: pista.id }) : null,
  })));

  if (juego.sinPista?.length) {
    partes.push(nodo('p', 'pista',
      'Sin pista: ' + enumerar(juego.sinPista.map((id) => acciones.nombreDe(id)))));
  }

  if (juego.soyRevisor) {
    partes.push(vivas.length
      ? boton('boton principal grande',
        `Pasarle ${vivas.length === 1 ? 'la pista' : `las ${vivas.length} pistas`} a ${acciones.nombreDe(juego.quien)}`,
        () => acciones.enviar({ tipo: 'mostrar' }))
      : boton('boton grande peligro', 'No queda ninguna pista: carta perdida',
        () => acciones.enviar({ tipo: 'mostrar' })));
  } else {
    partes.push(nodo('p', 'pista', `Esperando a ${acciones.nombreDe(juego.revisor)}...`));
  }

  const controles = controlesAnfitrion(estado, acciones, juegoAhora);
  partes.push(marcadorEquipo(juego), controles.caja);

  contenedor.replaceChildren(...partes.filter(Boolean));
  return { relojEl: null, relleno: null };
}

// --------------------------------------------------------------- adivinando

function montarAdivinando(contenedor, estado, acciones) {
  const juego = estado.juego;
  const tiempo = cabeceraTiempo(`Carta ${juego.carta}/${juego.cartas} · `
    + (juego.soyQuien ? "adivinas tú" : `adivina ${acciones.nombreDe(juego.quien)}`));
  const banner = bannerPausa();
  const partes = [tiempo.caja, banner];

  const titulo = nodo('div', 'titulo-pantalla');
  titulo.append(nodo('h1', null, juego.soyQuien
    ? 'Las pistas que han quedado'
    : `${acciones.nombreDe(juego.quien)} está pensando`));
  if (juego.soyQuien) {
    titulo.append(nodo('p', 'pista', 'Un solo intento. Si no lo ves, mejor pasar: fallar cuesta otra carta.'));
  } else {
    titulo.append(nodo('p', 'pista', `La palabra es «${juego.palabra}». Ahora no se puede decir nada.`));
  }
  partes.push(titulo);

  partes.push(tarjeta(listaDePistas(juego.pistas, acciones, { estado })));

  let campo = null;
  if (juego.soyQuien) {
    campo = document.createElement('input');
    campo.type = 'text';
    campo.maxLength = 40;
    campo.placeholder = 'Creo que es...';
    campo.autocomplete = 'off';
    campo.enterKeyHint = 'send';

    const aviso = nodo('p', 'aviso');
    aviso.hidden = true;

    const decir = boton('boton principal grande', 'Es esto', () => {
      if (!campo.value.trim()) {
        aviso.textContent = 'Escribe la palabra que crees que es.';
        aviso.hidden = false;
        return;
      }
      decir.disabled = true;
      acciones.enviar({ tipo: 'adivinar', texto: campo.value });
    });
    campo.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); decir.click(); }
    });

    let armado = false;
    const pasar = boton('boton fantasma', 'Paso de esta carta', () => {
      if (!armado) {
        armado = true;
        pasar.textContent = 'Pulsa otra vez para pasar';
        setTimeout(() => { armado = false; pasar.textContent = 'Paso de esta carta'; }, 4000);
        return;
      }
      acciones.enviar({ tipo: 'pasar' });
    });

    partes.push(tarjeta(campo), decir, aviso, pasar);
  }

  const controles = controlesAnfitrion(estado, acciones, juegoAhora);
  partes.push(marcadorEquipo(juego), controles.caja);

  contenedor.replaceChildren(...partes.filter(Boolean));
  return { ...tiempo, campo, banner, pausa: controles.pausa };
}

// ------------------------------------------------------------------ juicio

function montarJuicio(contenedor, estado, acciones) {
  const juego = estado.juego;
  const partes = [];

  const titulo = nodo('div', 'titulo-pantalla');
  titulo.append(nodo('h1', null, '¿Lo damos por bueno?'));
  partes.push(titulo);

  const careo = nodo('div', 'tarjeta careo');
  const suyo = nodo('div', 'careo-lado');
  suyo.append(nodo('span', 'etiqueta', 'Ha dicho'));
  suyo.append(nodo('strong', null, juego.intento || '(nada)'));
  const real = nodo('div', 'careo-lado');
  real.append(nodo('span', 'etiqueta', 'Era'));
  real.append(nodo('strong', null, juego.palabra ?? ''));
  careo.append(suyo, real);
  partes.push(careo);

  if (juego.soyRevisor) {
    partes.push(nodo('p', 'pista',
      'No está escrito igual que en la carta, así que lo decide la mesa: ¿se refería a lo mismo?'));
    partes.push(boton('boton principal grande', 'Vale, es eso',
      () => acciones.enviar({ tipo: 'juzgar', vale: true })));
    partes.push(boton('boton grande peligro', 'No vale (se pierde otra carta)',
      () => acciones.enviar({ tipo: 'juzgar', vale: false })));
  } else {
    partes.push(nodo('p', 'pista',
      `Decidid entre todos; ${acciones.nombreDe(juego.revisor)} aprieta el botón.`));
  }

  partes.push(marcadorEquipo(juego));
  contenedor.replaceChildren(...partes.filter(Boolean));
  return { relojEl: null, relleno: null };
}

// --------------------------------------------------------------- resultados

const DESENLACES = {
  acierto: { clase: 'banner-acierto', titulo: '✅ Carta acertada' },
  fallo: { clase: 'banner-fallo', titulo: '❌ Carta fallada' },
  pasa: { clase: 'banner-neutro', titulo: '➡️ Carta pasada' },
  mudas: { clase: 'banner-neutro', titulo: '\u{1F910} Sin ninguna pista' },
  ido: { clase: 'banner-neutro', titulo: '\u{1F6AA} Se ha ido quien adivinaba' },
};

function queSeHaHecho(r, acciones) {
  const quien = acciones.nombreDe(r.quien);
  if (r.resultado === 'acierto') return `${quien} dijo «${r.intento}» y era eso.`;
  if (r.resultado === 'fallo') return `${quien} dijo «${r.intento || 'nada'}» y no valía, así que se va otra carta del mazo.`;
  if (r.resultado === 'pasa') return `${quien} no lo ha visto y ha pasado. Al menos no cuesta otra carta.`;
  if (r.resultado === 'ido') return 'Quien tenía que adivinar ha abandonado la sala, así que esta carta se queda sin resolver.';
  if (!r.pistas.length) return `Nadie ha escrito ninguna pista, así que ${quien} se queda sin nada.`;
  return `Las pistas se tachaban todas entre ellas, así que a ${quien} no le ha llegado ninguna.`;
}

// Esto es nuestro, no viene en la caja: una frase para el tanteo final.
function veredicto(aciertos, cartas) {
  const parte = cartas ? aciertos / cartas : 0;
  if (parte === 1) return 'Pleno. Esto no se puede hacer mejor.';
  if (parte >= 0.85) return 'Casi perfecto. Os entendéis con la mirada.';
  if (parte >= 0.7) return 'Muy buena partida.';
  if (parte >= 0.5) return 'Bien, pero se puede afinar más.';
  if (parte >= 0.3) return 'Habéis coincidido demasiado entre vosotros.';
  return 'Otra vez será. Pensad más en lo que van a poner los demás.';
}

function montarResultados(contenedor, estado, acciones) {
  const juego = estado.juego;
  const r = juego.resultados;
  const final = juego.fase === 'final';
  const partes = [];

  const titulo = nodo('div', 'titulo-pantalla');
  titulo.append(nodo('h1', null, final ? 'Partida terminada' : `Carta ${r?.carta ?? juego.carta} de ${juego.cartas}`));
  partes.push(titulo);

  if (juego.cortada) {
    partes.push(nodo('p', 'aviso', 'El anfitrión ha terminado la partida antes de tiempo.'));
  }

  if (final) {
    // Si se corta la partida, el tanteo es sobre las cartas que se han
    // jugado: poner 1 de 13 cuando solo se han visto tres es mentir.
    const jugadas = juego.cortada ? (juego.historial?.length ?? 0) : juego.cartas;
    const tanteo = nodo('div', 'banner banner-ganador');
    tanteo.append(nodo('strong', null, `${juego.aciertos} de ${jugadas}`));
    tanteo.append(nodo('span', null, juego.cortada
      ? `Partida cortada antes de acabar las ${juego.cartas} cartas.`
      : veredicto(juego.aciertos, juego.cartas)));
    partes.push(tanteo);
  }

  if (r) {
    const desenlace = DESENLACES[r.resultado] ?? DESENLACES.pasa;
    const banner = nodo('div', `banner ${desenlace.clase}`);
    banner.append(nodo('strong', null, desenlace.titulo));
    banner.append(nodo('span', null, queSeHaHecho(r, acciones)));
    partes.push(banner);

    const palabra = nodo('div', 'tarjeta tema-secreto');
    palabra.append(nodo('p', 'etiqueta', 'La palabra era'));
    palabra.append(nodo('h1', null, r.palabra));
    partes.push(palabra);

    if (r.pistas.length) {
      partes.push(tarjeta(
        nodo('h2', 'titulo-seccion', 'Las pistas'),
        listaDePistas(r.pistas, acciones, { estado }),
      ));
    }

    if (r.sinPista?.length) {
      partes.push(nodo('p', 'pista',
        'Sin pista: ' + enumerar(r.sinPista.map((id) => acciones.nombreDe(id)))));
    }
  }

  partes.push(marcadorEquipo(juego, final ? 'Lo que habéis hecho' : 'Cómo vamos'));

  if (final && juego.historial?.length) {
    const lista = nodo('div', 'grupos');
    for (const h of juego.historial) {
      const caja = nodo('div', 'grupo' + (h.resultado === 'acierto' ? ' coincide' : ''));
      const cabecera = nodo('div', 'grupo-cabecera');
      cabecera.append(nodo('strong', null, h.palabra));
      cabecera.append(nodo('span', `bola ${h.resultado === 'acierto' ? 'bola-3' : 'bola-mal'}`,
        h.resultado === 'acierto' ? '✓' : '✕'));
      caja.append(cabecera);
      lista.append(caja);
    }
    partes.push(tarjeta(nodo('h2', 'titulo-seccion', 'Las cartas de la partida'), lista));
  }

  if (estado.soyAnfitrion) {
    partes.push(final
      ? boton('boton principal grande', 'Otra partida', () => acciones.enviar({ tipo: 'revancha' }))
      : boton('boton principal grande', 'Siguiente carta', () => acciones.enviar({ tipo: 'siguienteCarta' })));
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

  if (juego.fase === 'pistas') {
    // Pantalla con campo de texto: se monta una vez por carta para no borrar
    // lo que se está escribiendo.
    const clave = `pis:${juego.carta}`;
    if (montaje?.clave !== clave || !montaje.refs.caja?.isConnected) {
      montaje = { clave, refs: montarPistas(contenedor, estado, acciones) };
    }
    montaje.ultimoJuego = juego;
    refrescarPistas(montaje.refs, estado);
  } else if (juego.fase === 'adivinando') {
    const clave = `adi:${juego.carta}`;
    if (montaje?.clave !== clave || !montaje.refs.caja?.isConnected) {
      montaje = { clave, refs: montarAdivinando(contenedor, estado, acciones) };
    }
    montaje.ultimoJuego = juego;
    montaje.refs.banner.hidden = !juego.pausado;
    if (montaje.refs.pausa) montaje.refs.pausa.textContent = juego.pausado ? 'Reanudar' : 'Pausa';
  } else if (juego.fase === 'repaso') {
    montaje = { clave: `rep:${juego.carta}`, refs: montarRepaso(contenedor, estado, acciones), ultimoJuego: juego };
  } else if (juego.fase === 'juicio') {
    montaje = { clave: `jui:${juego.carta}`, refs: montarJuicio(contenedor, estado, acciones), ultimoJuego: juego };
  } else {
    montaje = { clave: `res:${juego.carta}:${juego.fase}`, refs: montarResultados(contenedor, estado, acciones), ultimoJuego: juego };
  }

  tic(acciones.ahoraServidor());
}

function tic(ahora) {
  const juego = montaje?.ultimoJuego;
  if (!juego) return;
  if (juego.fase === 'pistas') pintarReloj(montaje.refs, juego, ahora, juego.finPistas, juego.segundos);
  else if (juego.fase === 'adivinando') {
    pintarReloj(montaje.refs, juego, ahora, juego.finAdivinar, juego.segundosAdivinar);
  }
}

export default { pintar, tic, reiniciar };
