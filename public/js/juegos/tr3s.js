// Pantallas de TR3S. El servidor manda; aqui solo se pinta y se avisa de las
// pulsaciones. La comprobacion de letras que se ve mientras escribes es una
// copia local para dar feedback al instante: la que cuenta es la del servidor.

const MARCA_ENYE = '\u0001';

function normalizar(texto) {
  return String(texto ?? '')
    .toLowerCase()
    .replace(/ñ/g, MARCA_ENYE)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(new RegExp(MARCA_ENYE, 'g'), 'ñ')
    .replace(/[^a-zñ]/g, '');
}

function contieneLetras(palabra, letras) {
  const faltan = new Map();
  for (const l of letras) faltan.set(l, (faltan.get(l) ?? 0) + 1);
  for (const ch of palabra) {
    const n = faltan.get(ch);
    if (n) { if (n === 1) faltan.delete(ch); else faltan.set(ch, n - 1); }
  }
  return faltan.size === 0;
}

function letrasEnOrden(palabra, letras) {
  let i = 0;
  for (const ch of palabra) {
    if (ch === letras[i]) i += 1;
    if (i === letras.length) return true;
  }
  return false;
}

function nodo(etiqueta, clase, texto) {
  const el = document.createElement(etiqueta);
  if (clase) el.className = clase;
  if (texto != null) el.textContent = texto;
  return el;
}

function tarjeta(...hijos) {
  const el = nodo('div', 'tarjeta');
  el.append(...hijos.filter(Boolean));
  return el;
}

function reloj(segundos) {
  const s = Math.max(0, Math.ceil(segundos));
  return `${String(Math.floor(s / 60)).padStart(1, '0')}:${String(s % 60).padStart(2, '0')}`;
}

// --------------------------------------------------------------- estado local

let montaje = null;     // { clave, refs }
let votosLocales = {};  // votos marcados antes de enviarlos

function reiniciar() {
  montaje = null;
  votosLocales = {};
}

// ------------------------------------------------------------------- comunes

function barraSuperior(juego, extra) {
  const barra = nodo('div', 'barra-juego');
  const izq = nodo('div');
  izq.append(nodo('p', 'ronda', `Ronda ${juego.ronda} de ${juego.rondas}`));
  if (extra) izq.append(nodo('p', 'pista', extra));
  barra.append(izq);
  const r = nodo('div', 'reloj', '');
  barra.append(r);
  return { barra, reloj: r };
}

// Cuadricula con los numeros de linea alrededor, como en el juego de mesa:
// 1-2-3 a la izquierda de cada fila y 4-5-6 encima de cada columna.
function cuadriculaDe(juego) {
  const grid = nodo('div', 'cuadricula');
  const celdas = [];
  const marcas = [];

  const marca = (lineaId, numero, flecha, clase) => {
    const caja = nodo('div', 'rotulo ' + clase);
    caja.append(nodo('span', 'num-grande', String(numero)));
    caja.append(nodo('span', 'flecha', flecha));
    marcas[lineaId] = caja;
    return caja;
  };

  grid.append(nodo('div', 'esquina'));
  for (let c = 0; c < 3; c++) grid.append(marca(3 + c, 4 + c, '▾', 'rotulo-col'));

  for (let f = 0; f < 3; f++) {
    grid.append(marca(f, 1 + f, '▸', 'rotulo-fila'));
    for (let c = 0; c < 3; c++) {
      const i = f * 3 + c;
      celdas[i] = nodo('div', 'celda', juego.cuadricula[i]);
      grid.append(celdas[i]);
    }
  }

  return { grid, celdas, marcas };
}

// Botonera que solo ve el anfitrion: parar el reloj o cortar la partida.
function controlesAnfitrion(estado, acciones) {
  if (!estado.soyAnfitrion) return { caja: null, pausa: null };

  const caja = nodo('div', 'controles-anfitrion');

  const pausa = nodo('button', 'boton pequeno', estado.juego.pausado ? 'Reanudar' : 'Pausa');
  pausa.type = 'button';
  pausa.addEventListener('click', () => {
    const enPausa = montaje?.ultimoJuego?.pausado;
    acciones.enviar({ tipo: enPausa ? 'reanudar' : 'pausa' });
  });

  const fin = nodo('button', 'boton pequeno peligro', 'Terminar partida');
  fin.type = 'button';
  let armado = false;
  let aviso = null;
  fin.addEventListener('click', () => {
    if (!armado) {
      armado = true;
      fin.textContent = 'Pulsa otra vez';
      aviso = setTimeout(() => { armado = false; fin.textContent = 'Terminar partida'; }, 4000);
      return;
    }
    clearTimeout(aviso);
    acciones.enviar({ tipo: 'terminarPartida' });
  });

  caja.append(pausa, fin);
  return { caja, pausa };
}

function bannerPausa() {
  return nodo('div', 'banner-pausa', 'Partida en pausa');
}

function marcador(estado, titulo = 'Marcador') {
  const lista = nodo('ul', 'jugadores podio');
  const orden = [...estado.jugadores].sort((a, b) => b.puntos - a.puntos);
  const medallas = ['\u{1F947}', '\u{1F948}', '\u{1F949}'];
  orden.forEach((j, i) => {
    const li = nodo('li', i === 0 && j.puntos > 0 ? 'primero' : '');
    li.append(nodo('span', 'avatar', (j.nombre ?? '?').charAt(0)));
    li.append(nodo('span', 'nombre-jugador', j.nombre + (j.id === estado.yo ? ' (tu)' : '')));
    if (medallas[i] && j.puntos > 0) li.append(nodo('span', 'medalla', medallas[i]));
    li.append(nodo('span', 'puntos-jugador', String(j.puntos)));
    lista.append(li);
  });
  const bloque = tarjeta(nodo('h2', 'titulo-seccion', titulo), lista);
  return bloque;
}

// --------------------------------------------------------------- escribiendo

function montarEscribiendo(contenedor, estado, acciones) {
  const juego = estado.juego;
  const { barra, reloj: relojEl } = barraSuperior(juego);
  const progreso = nodo('div', 'progreso');
  const relleno = nodo('div');
  progreso.append(relleno);

  const { grid, celdas, marcas } = cuadriculaDe(juego);
  const apagarResaltado = () => {
    for (const c of celdas) c.classList.remove('marcada');
    for (const m of marcas) m.classList.remove('marcada');
  };

  const entradas = [];
  const grupos = [
    { titulo: 'Filas', ids: [0, 1, 2] },
    { titulo: 'Columnas', ids: [3, 4, 5] },
  ].map((grupo) => {
    const bloque = nodo('div', 'grupo-lineas');
    bloque.append(nodo('p', null, grupo.titulo));
    const lista = nodo('div', 'lineas');

    for (const id of grupo.ids) {
      const linea = juego.lineas[id];
      const fila = nodo('div', 'linea');
      fila.append(nodo('span', 'num', String(linea.numero ?? id + 1)));

      const chips = nodo('div', 'chips');
      for (const l of linea.letras) chips.append(nodo('span', 'chip', l));
      fila.append(chips);

      const input = document.createElement('input');
      input.type = 'text';
      input.value = juego.misPalabras[id] ?? '';
      input.placeholder = 'tu palabra';
      input.autocomplete = 'off';
      input.autocapitalize = 'none';
      input.spellcheck = false;
      input.enterKeyHint = id === 5 ? 'done' : 'next';
      input.dataset.linea = String(id);
      fila.append(input);

      const marca = nodo('span', 'estado-linea', '');
      fila.append(marca);

      input.addEventListener('focus', () => {
        fila.classList.add('enfocada');
        apagarResaltado();
        for (const i of linea.celdas) celdas[i].classList.add('marcada');
        marcas[id]?.classList.add('marcada');
      });
      input.addEventListener('blur', () => {
        fila.classList.remove('enfocada');
        apagarResaltado();
        enviarPalabra(id, input.value, acciones, true);
      });
      input.addEventListener('input', () => {
        pintarMarca(marca, input.value, linea.letras);
        actualizarBotonFin();
        enviarPalabra(id, input.value, acciones, false);
      });
      input.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        const siguiente = entradas[id + 1];
        if (siguiente) siguiente.input.focus();
        else input.blur();
      });

      pintarMarca(marca, input.value, linea.letras);
      entradas[id] = { input, marca, letras: linea.letras };
      lista.append(fila);
    }
    bloque.append(lista);
    return bloque;
  });

  const botonFin = nodo('button', 'boton principal grande', 'Ya he terminado');
  botonFin.type = 'button';
  botonFin.addEventListener('click', () => {
    for (const e of entradas) enviarPalabra(Number(e.input.dataset.linea), e.input.value, acciones, true);
    acciones.enviar({ tipo: 'terminado' });
  });

  const botonSeguir = nodo('button', 'boton fantasma', 'Seguir escribiendo');
  botonSeguir.type = 'button';
  botonSeguir.hidden = true;
  botonSeguir.addEventListener('click', () => acciones.enviar({ tipo: 'seguirEscribiendo' }));

  const terminados = nodo('div', 'terminados');

  const pista = nodo('p', 'pista',
    'Cada palabra debe llevar las 3 letras de su linea. 2 puntos si van en ese orden, '
    + '1 si van desordenadas y 3 si van en orden y alguien mas escribe la misma palabra.');

  function actualizarBotonFin() {
    const completas = entradas.every((e) => normalizar(e.input.value).length >= 3);
    const juegoAhora = montaje?.ultimoJuego;
    botonFin.disabled = !completas || Boolean(juegoAhora?.heTerminado) || Boolean(juegoAhora?.pausado);
  }

  const banner = bannerPausa();
  const controles = controlesAnfitrion(estado, acciones);

  contenedor.replaceChildren(
    ...[
      barra,
      progreso,
      banner,
      tarjeta(grid),
      tarjeta(...grupos, pista),
      botonFin,
      botonSeguir,
      terminados,
      controles.caja,
    ].filter(Boolean),
  );

  return {
    relojEl, relleno, entradas, botonFin, botonSeguir, terminados,
    actualizarBotonFin, banner, pausa: controles.pausa,
  };
}

function pintarMarca(marca, texto, letras) {
  const palabra = normalizar(texto);
  if (!palabra) { marca.textContent = ''; marca.className = 'estado-linea'; return; }
  if (palabra.length < 3 || !contieneLetras(palabra, letras)) {
    marca.textContent = 'x';
    marca.className = 'estado-linea mal';
    marca.title = 'Le faltan letras de la linea';
    return;
  }
  const orden = letrasEnOrden(palabra, letras);
  marca.textContent = orden ? '2' : '1';
  marca.className = 'estado-linea ' + (orden ? 'ok' : 'medio');
  marca.title = orden ? 'Las 3 letras van en orden: 2 puntos' : 'Lleva las 3 letras, desordenadas: 1 punto';
}

const pendientes = new Map();
function enviarPalabra(lineaId, texto, acciones, inmediato) {
  clearTimeout(pendientes.get(lineaId));
  const mandar = () => {
    pendientes.delete(lineaId);
    acciones.enviar({ tipo: 'palabra', lineaId, texto });
  };
  if (inmediato) { pendientes.delete(lineaId); mandar(); }
  else pendientes.set(lineaId, setTimeout(mandar, 350));
}

function refrescarEscribiendo(refs, estado) {
  const juego = estado.juego;

  refs.entradas.forEach((entrada, id) => {
    const delServidor = juego.misPalabras[id] ?? '';
    // Solo se pisa el campo si no lo estas usando (por ejemplo al reconectar).
    if (document.activeElement !== entrada.input && !pendientes.has(id) && entrada.input.value !== delServidor) {
      entrada.input.value = delServidor;
      pintarMarca(entrada.marca, delServidor, entrada.letras);
    }
    entrada.input.disabled = juego.heTerminado || juego.pausado;
  });

  refs.banner.hidden = !juego.pausado;
  if (refs.pausa) refs.pausa.textContent = juego.pausado ? 'Reanudar' : 'Pausa';

  refs.botonFin.hidden = juego.heTerminado;
  refs.botonSeguir.hidden = !juego.heTerminado || juego.pausado;
  refs.actualizarBotonFin();

  refs.terminados.replaceChildren(...juego.terminados.map((id, i) =>
    nodo('span', null, `${i + 1}º ${estado.jugadores.find((j) => j.id === id)?.nombre ?? ''}`)));
}

// ------------------------------------------------------------------ votacion

function montarVotacion(contenedor, estado, acciones) {
  const juego = estado.juego;
  const { barra, reloj: relojEl } = barraSuperior(juego);

  const cabecera = nodo('h2', 'titulo-seccion', 'Palabras a votar');
  const explicacion = nodo('p', 'pista', juego.hayDiccionario
    ? 'Estas palabras no estan en el diccionario. Decidid entre todos si valen. No puedes votar las tuyas.'
    : 'No hay diccionario cargado, asi que se votan todas las palabras. No puedes votar las tuyas.');

  const porVotar = juego.dudosas.filter((d) => !d.soyAutor);
  const enviar = nodo('button', 'boton principal grande', 'Enviar mis votos');
  enviar.type = 'button';
  enviar.addEventListener('click', () => acciones.enviar({ tipo: 'votos', votos: votosLocales }));

  function actualizarEnviar() {
    if (porVotar.length === 0) {
      enviar.disabled = true;
      enviar.textContent = 'Todas son tuyas: espera al resto';
      return;
    }
    const faltan = porVotar.filter((d) => typeof votosLocales[d.clave] !== 'boolean').length;
    enviar.disabled = faltan > 0 || juego.heVotado;
    enviar.textContent = juego.heVotado
      ? 'Votos enviados'
      : faltan > 0 ? `Faltan ${faltan} por votar` : 'Enviar mis votos';
  }

  const lista = nodo('div', 'lineas');
  for (const dudosa of juego.dudosas) {
    const fila = nodo('div', 'dudosa' + (dudosa.soyAutor ? ' mia' : ''));
    fila.append(nodo('span', 'num', String(dudosa.numero)));
    const texto = nodo('div', 'palabra');
    texto.append(nodo('strong', null, dudosa.palabra));
    texto.append(nodo('small', null,
      `${dudosa.etiqueta} (${dudosa.letras.join('-').toUpperCase()})`
      + (dudosa.soyAutor ? ' - es tuya' : '')));
    fila.append(texto);

    if (!dudosa.soyAutor) {
      const voto = nodo('div', 'voto');
      const si = nodo('button', 'si', 'si');
      const no = nodo('button', 'no', 'no');
      si.type = 'button';
      no.type = 'button';
      const refrescar = () => {
        si.classList.toggle('elegido', votosLocales[dudosa.clave] === true);
        no.classList.toggle('elegido', votosLocales[dudosa.clave] === false);
        actualizarEnviar();
      };
      si.addEventListener('click', () => { votosLocales[dudosa.clave] = true; refrescar(); });
      no.addEventListener('click', () => { votosLocales[dudosa.clave] = false; refrescar(); });
      voto.append(si, no);
      fila.append(voto);
      refrescar();
    } else {
      fila.append(nodo('span', 'insignia gris', 'tuya'));
    }
    lista.append(fila);
  }

  actualizarEnviar();

  const esperando = nodo('p', 'pista',
    `Han votado ${juego.hanVotado.length} de ${estado.jugadores.length}.`);

  if (juego.pausado) enviar.disabled = true;

  const banner = bannerPausa();
  banner.hidden = !juego.pausado;
  const controles = controlesAnfitrion(estado, acciones);

  const hijos = [barra, banner, tarjeta(cabecera, explicacion, lista), enviar, esperando];

  if (estado.soyAnfitrion) {
    const cerrar = nodo('button', 'boton fantasma', 'Cerrar votacion y puntuar');
    cerrar.type = 'button';
    cerrar.disabled = juego.pausado;
    cerrar.addEventListener('click', () => acciones.enviar({ tipo: 'cerrarVotacion' }));
    hijos.push(cerrar);
  }
  if (controles.caja) hijos.push(controles.caja);

  contenedor.replaceChildren(...hijos.filter(Boolean));
  return { relojEl, relleno: null };
}

// ---------------------------------------------------------------- resultados

function montarResultados(contenedor, estado, acciones) {
  const juego = estado.juego;
  // Si el anfitrion corta la partida a media ronda no hay resultados que
  // ensenar: solo la clasificacion con lo acumulado hasta ese momento.
  const resultados = juego.resultados ?? { ronda: juego.ronda, lineas: [], bonos: [] };
  const hayDetalle = Boolean(juego.resultados);
  const final = juego.fase === 'final';

  const cabecera = nodo('div', 'barra-juego');
  cabecera.append(nodo('p', 'ronda', final ? 'Partida terminada' : `Resultado de la ronda ${resultados.ronda}`));
  const partes = [cabecera];

  if (juego.cortada) {
    partes.push(nodo('p', 'pista', 'El anfitrion ha terminado la partida antes de tiempo. La ronda a medias no cuenta.'));
  }

  if (final) {
    partes.push(marcador(estado, 'Clasificacion final'));
  }

  if (hayDetalle) partes.push(tarjeta(cuadriculaDe(juego).grid));

  const detalle = nodo('div');
  for (const linea of resultados.lineas) {
    const bloque = nodo('div', 'linea-resultado');
    const cab = nodo('div', 'cabecera-linea');
    cab.append(nodo('span', 'num', String(linea.lineaId + 1)));
    cab.append(nodo('span', 'etiqueta-linea', linea.etiqueta));
    const chips = nodo('div', 'chips');
    for (const l of linea.letras) chips.append(nodo('span', 'chip', l));
    cab.append(chips);
    bloque.append(cab);

    const ordenadas = [...linea.entradas].sort((a, b) => (b.puntos ?? 0) - (a.puntos ?? 0));
    for (const entrada of ordenadas) {
      const fila = nodo('div', 'fila-palabra');
      fila.append(nodo('span', 'quien', acciones.nombreDe(entrada.jugadorId)));

      const cual = nodo('span', 'cual' + (entrada.puntos > 0 ? '' : ' invalida'),
        entrada.palabra || '—');
      if (entrada.motivo) cual.append(nodo('small', 'motivo', entrada.motivo));
      fila.append(cual);

      if (entrada.coincide) fila.append(nodo('span', 'marca', 'coincide'));
      fila.append(nodo('span', 'pts' + (entrada.puntos > 0 ? '' : ' cero'), `${entrada.puntos ?? 0}`));
      bloque.append(fila);
    }
    detalle.append(bloque);
  }
  if (hayDetalle) partes.push(tarjeta(nodo('h2', 'titulo-seccion', 'Palabra a palabra'), detalle));

  if (!hayDetalle) {
    // nada que detallar
  } else if (resultados.bonos.length) {
    const lista = nodo('div');
    for (const bono of resultados.bonos) {
      const fila = nodo('div', 'fila-palabra');
      fila.append(nodo('span', 'quien', acciones.nombreDe(bono.jugadorId)));
      fila.append(nodo('span', 'cual', `${bono.puesto}º en terminar`));
      fila.append(nodo('span', 'pts', `+${bono.puntos}`));
      lista.append(fila);
    }
    partes.push(tarjeta(nodo('h2', 'titulo-seccion', 'Bono por terminar antes'), lista));
  } else {
    partes.push(nodo('p', 'pista',
      'Nadie se ha llevado el bono: hay que pulsar "Ya he terminado" con las 6 palabras validas.'));
  }

  if (!final) partes.push(marcador(estado));

  if (estado.soyAnfitrion) {
    if (final) {
      const revancha = nodo('button', 'boton principal grande', 'Revancha');
      revancha.type = 'button';
      revancha.addEventListener('click', () => acciones.enviar({ tipo: 'revancha' }));
      partes.push(revancha);
    } else {
      const siguiente = nodo('button', 'boton principal grande', 'Siguiente ronda');
      siguiente.type = 'button';
      siguiente.addEventListener('click', () => acciones.enviar({ tipo: 'siguienteRonda' }));
      partes.push(siguiente);
    }
    const lobby = nodo('button', 'boton fantasma', 'Volver al lobby');
    lobby.type = 'button';
    lobby.addEventListener('click', () => acciones.volverAlLobby());
    partes.push(lobby);
  } else {
    partes.push(nodo('p', 'pista', 'Esperando a que el anfitrion continue...'));
  }

  contenedor.replaceChildren(...partes);
  return { relojEl: null, relleno: null };
}

// ------------------------------------------------------------------- publico

function pintar(contenedor, estado, acciones) {
  const juego = estado.juego;
  if (!juego) return;

  const clave = `${juego.fase}:${juego.ronda}`;
  const mismaPantalla = montaje?.clave === clave;

  if (juego.fase === 'escribiendo') {
    if (!mismaPantalla) {
      montaje = { clave, refs: montarEscribiendo(contenedor, estado, acciones) };
      votosLocales = {};
    }
    montaje.ultimoJuego = juego;
    refrescarEscribiendo(montaje.refs, estado);
  } else if (juego.fase === 'votacion') {
    montaje = { clave, refs: montarVotacion(contenedor, estado, acciones), ultimoJuego: juego };
  } else {
    montaje = { clave, refs: montarResultados(contenedor, estado, acciones), ultimoJuego: juego };
  }

  montaje.estado = estado;
  tic(acciones.ahoraServidor());
}

function tic(ahora) {
  const refs = montaje?.refs;
  const juego = montaje?.ultimoJuego;
  if (!refs?.relojEl || !juego) return;

  const fin = juego.fase === 'escribiendo' ? juego.finRonda : juego.finVotacion;
  if (!fin) { refs.relojEl.textContent = ''; return; }

  // En pausa el reloj se congela en el instante en que se paro.
  const momento = juego.pausado && juego.pausadoDesde ? juego.pausadoDesde : ahora;
  const restante = (fin - momento) / 1000;
  refs.relojEl.textContent = reloj(restante);
  refs.relojEl.classList.toggle('apremio', restante <= 15 && !juego.pausado);
  refs.relojEl.classList.toggle('parado', Boolean(juego.pausado));

  if (refs.relleno) {
    const total = juego.fase === 'escribiendo' ? juego.duracion : 120;
    refs.relleno.style.width = `${Math.max(0, Math.min(100, (restante / total) * 100))}%`;
  }
}

export default { pintar, tic, reiniciar };
