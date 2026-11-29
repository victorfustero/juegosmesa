// Pantallas de TR3S. El servidor manda; aquí solo se pinta y se avisa de las
// pulsaciones. La comprobación de letras que se ve mientras escribes es una
// copia local para dar respuesta al instante: la que cuenta es la del servidor.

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

function boton(clase, texto, alPulsar) {
  const b = nodo('button', clase, texto);
  b.type = 'button';
  if (alPulsar) b.addEventListener('click', alPulsar);
  return b;
}

function reloj(segundos) {
  const s = Math.max(0, Math.ceil(segundos));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// --------------------------------------------------------------- estado local

let montaje = null;     // { clave, refs, ultimoJuego }
let votosLocales = {};  // votos marcados antes de enviarlos

function reiniciar() {
  montaje = null;
  votosLocales = {};
}

// ------------------------------------------------------------------- comunes

// Cabecera con la ronda y el cronómetro grande.
function cabeceraTiempo(juego) {
  const caja = nodo('div', 'tarjeta cabecera-tiempo');

  const fila = nodo('div', 'fila-tiempo');
  fila.append(nodo('p', 'ronda', `Ronda ${juego.ronda} de ${juego.rondas}`));
  const relojEl = nodo('p', 'reloj', '');
  fila.append(relojEl);
  caja.append(fila);

  const progreso = nodo('div', 'progreso');
  const relleno = nodo('div');
  progreso.append(relleno);
  caja.append(progreso);

  return { caja, relojEl, relleno };
}

// Lista de jugadores con su nombre y si es anfitrión o invitado.
// `insignia` devuelve el nodo de estado que va a la derecha de cada uno.
function panelJugadores(estado, titulo, insignia) {
  const lista = nodo('ul', 'jugadores');
  for (const j of estado.jugadores) {
    const li = nodo('li', j.conectado ? '' : 'ausente');
    li.append(nodo('span', 'avatar', (j.nombre ?? '?').charAt(0)));

    const bloque = nodo('div', 'quien-bloque');
    bloque.append(nodo('span', 'nombre-jugador', j.nombre + (j.id === estado.yo ? ' (tú)' : '')));
    bloque.append(nodo('span', 'rol', j.esAnfitrion ? 'Anfitrión' : 'Invitado'));
    li.append(bloque);

    if (!j.conectado) li.append(nodo('span', 'insignia gris', 'sin conexión'));
    const extra = insignia?.(j);
    if (extra) li.append(extra);

    lista.append(li);
  }
  return tarjeta(nodo('h2', 'titulo-seccion', titulo), lista);
}

// Cuadrícula con los números de línea alrededor, como en el juego de mesa:
// 1-2-3 a la izquierda de cada fila y 4-5-6 encima de cada columna.
function cuadriculaDe(juego) {
  const grid = nodo('div', 'cuadricula');
  const celdas = [];
  const marcas = [];

  const rotulo = (lineaId, numero, flecha, clase) => {
    const caja = nodo('div', 'rotulo ' + clase);
    caja.append(nodo('span', 'num-grande', String(numero)));
    caja.append(nodo('span', 'flecha', flecha));
    marcas[lineaId] = caja;
    return caja;
  };

  grid.append(nodo('div', 'esquina'));
  for (let c = 0; c < 3; c++) grid.append(rotulo(3 + c, 4 + c, '▾', 'rotulo-col'));

  for (let f = 0; f < 3; f++) {
    grid.append(rotulo(f, 1 + f, '▸', 'rotulo-fila'));
    for (let c = 0; c < 3; c++) {
      const i = f * 3 + c;
      celdas[i] = nodo('div', 'celda', juego.cuadricula[i]);
      grid.append(celdas[i]);
    }
  }

  return { grid, celdas, marcas };
}

function bolaPuntos(puntos) {
  const valor = Number(puntos) || 0;
  return nodo('span', `bola bola-${valor}`, String(valor));
}

function leyenda(filas) {
  const caja = nodo('div', 'leyenda');
  for (const [etiqueta, texto, clase] of filas) {
    const fila = nodo('div', 'leyenda-fila');
    fila.append(nodo('span', `bola ${clase}`, String(etiqueta)));
    fila.append(nodo('span', null, texto));
    caja.append(fila);
  }
  return caja;
}

// La puntuación, a la vista mientras se escribe.
function leyendaPartida(bonus) {
  return leyenda([
    [1, 'si la palabra lleva las 3 consonantes', 'bola-1'],
    [2, 'si además van en ese orden', 'bola-2'],
    [3, 'si van en orden y alguien más escribe la misma', 'bola-3'],
    [`+${bonus}`, 'si acabas el primero con las 6', 'bola-bono'],
  ]);
}

function leyendaResultados() {
  return leyenda([
    [3, 'en orden y alguien más la ha escrito', 'bola-3'],
    [2, 'las 3 consonantes en orden', 'bola-2'],
    [1, 'las 3 consonantes, desordenadas', 'bola-1'],
    [0, 'le faltan letras o el grupo la ha rechazado', 'bola-0'],
  ]);
}

// Botonera que solo ve el anfitrión: parar el reloj o cortar la partida.
function controlesAnfitrion(estado, acciones) {
  if (!estado.soyAnfitrion) return { caja: null, pausa: null };

  const caja = nodo('div', 'controles-anfitrion');

  const pausa = boton('boton pequeno', estado.juego.pausado ? 'Reanudar' : 'Pausa', () => {
    acciones.enviar({ tipo: montaje?.ultimoJuego?.pausado ? 'reanudar' : 'pausa' });
  });

  let armado = false;
  let aviso = null;
  const fin = boton('boton pequeno peligro', 'Terminar partida', () => {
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
  return nodo('div', 'banner banner-pausa', 'Partida en pausa');
}

// --------------------------------------------------------------- escribiendo

function montarEscribiendo(contenedor, estado, acciones) {
  const juego = estado.juego;
  const tiempo = cabeceraTiempo(juego);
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

      const marca = nodo('span', 'bola bola-vacia', '');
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
        pintarMarca(fila, marca, input.value, linea.letras);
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

      pintarMarca(fila, marca, input.value, linea.letras);
      entradas[id] = { input, marca, fila, letras: linea.letras };
      lista.append(fila);
    }
    bloque.append(lista);
    return bloque;
  });

  const avisoFin = nodo('p', 'aviso');
  avisoFin.hidden = true;

  const botonFin = boton('boton principal grande', 'Ya he terminado', () => {
    const escritas = entradas.filter((e) => normalizar(e.input.value).length >= 3);
    if (escritas.length === 0) {
      avisoFin.textContent = 'Te falta alguna palabra: escribe al menos una antes de cerrar.';
      avisoFin.hidden = false;
      entradas[0].input.focus();
      return;
    }
    avisoFin.hidden = true;
    for (const e of entradas) enviarPalabra(Number(e.input.dataset.linea), e.input.value, acciones, true);
    acciones.enviar({ tipo: 'terminado' });
  });

  const botonSeguir = boton('boton fantasma', 'Seguir escribiendo', () => {
    acciones.enviar({ tipo: 'seguirEscribiendo' });
  });
  botonSeguir.hidden = true;

  function actualizarBotonFin() {
    const juegoAhora = montaje?.ultimoJuego;
    const escritas = entradas.filter((e) => normalizar(e.input.value).length >= 3).length;
    botonFin.disabled = Boolean(juegoAhora?.heTerminado) || Boolean(juegoAhora?.pausado);
    botonFin.textContent = escritas === 6
      ? 'Ya he terminado'
      : `Ya he terminado (${escritas} de 6)`;
    if (escritas > 0) avisoFin.hidden = true;
  }

  const puntuacion = leyendaPartida(juego.bonus?.[0] ?? 2);

  const banner = bannerPausa();
  const controles = controlesAnfitrion(estado, acciones);
  const panel = nodo('div');

  contenedor.replaceChildren(
    ...[
      tiempo.caja,
      banner,
      tarjeta(grid),
      tarjeta(...grupos, puntuacion),
      botonFin,
      avisoFin,
      botonSeguir,
      panel,
      controles.caja,
    ].filter(Boolean),
  );

  return {
    relojEl: tiempo.relojEl, relleno: tiempo.relleno, entradas, botonFin, botonSeguir,
    actualizarBotonFin, banner, panel, pausa: controles.pausa, avisoFin,
  };
}

// Pinta, mientras escribes, lo que valdría esa palabra: la misma bola de
// color que luego sale en los resultados, y la fila tintada a juego.
function pintarMarca(fila, marca, texto, letras) {
  const palabra = normalizar(texto);
  fila.classList.remove('ok', 'medio', 'mal');

  if (!palabra) {
    marca.textContent = '';
    marca.className = 'bola bola-vacia';
    marca.title = 'Escribe una palabra que lleve estas 3 letras';
    return;
  }
  if (palabra.length < 3 || !contieneLetras(palabra, letras)) {
    marca.textContent = '×';
    marca.className = 'bola bola-mal';
    marca.title = `Le faltan letras: tiene que llevar ${letras.join('-').toUpperCase()}`;
    fila.classList.add('mal');
    return;
  }
  const orden = letrasEnOrden(palabra, letras);
  marca.textContent = orden ? '2' : '1';
  marca.className = 'bola ' + (orden ? 'bola-2' : 'bola-1');
  marca.title = orden
    ? 'Las 3 letras van en orden: 2 puntos'
    : 'Lleva las 3 letras, pero desordenadas: 1 punto';
  fila.classList.add(orden ? 'ok' : 'medio');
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

function refrescarEscribiendo(refs, estado, acciones) {
  const juego = estado.juego;

  refs.entradas.forEach((entrada, id) => {
    const delServidor = juego.misPalabras[id] ?? '';
    // Solo se pisa el campo si no lo estás usando (por ejemplo al reconectar).
    if (document.activeElement !== entrada.input && !pendientes.has(id) && entrada.input.value !== delServidor) {
      entrada.input.value = delServidor;
      pintarMarca(entrada.fila, entrada.marca, delServidor, entrada.letras);
    }
    entrada.input.disabled = juego.heTerminado || juego.pausado;
  });

  refs.banner.hidden = !juego.pausado;
  if (refs.pausa) refs.pausa.textContent = juego.pausado ? 'Reanudar' : 'Pausa';

  refs.botonFin.hidden = juego.heTerminado;
  refs.botonSeguir.hidden = !juego.heTerminado || juego.pausado;
  refs.actualizarBotonFin();
  if (juego.heTerminado) refs.avisoFin.hidden = true;

  const puesto = new Map(juego.terminados.map((id, i) => [id, i + 1]));
  refs.panel.replaceChildren(panelJugadores(estado, 'Jugadores', (j) => {
    const n = puesto.get(j.id);
    return n
      ? nodo('span', 'insignia verde', `listo ${n}.º`)
      : nodo('span', 'insignia gris', 'escribiendo');
  }));
}

// ------------------------------------------------------------------ votación

function montarVotacion(contenedor, estado, acciones) {
  const juego = estado.juego;
  const tiempo = cabeceraTiempo(juego);

  const cuantas = juego.dudosas.length;
  const varias = cuantas !== 1;
  const banner = nodo('div', 'banner banner-votacion');
  banner.append(nodo('strong', null, 'Fase de votación'));
  banner.append(nodo('span', null, juego.hayDiccionario
    ? (varias ? `Hay ${cuantas} palabras que no están` : 'Hay 1 palabra que no está')
      + ` en el diccionario. Decidid entre todos si ${varias ? 'valen' : 'vale'}.`
    : `No hay diccionario cargado, así que se votan las ${cuantas} palabras. Decidid entre todos.`));

  const explicacion = nodo('p', 'pista', 'No puedes votar las tuyas. Gana la mayoría; si hay empate, la palabra vale.');

  const porVotar = juego.dudosas.filter((d) => !d.soyAutor);

  const enviar = boton('boton principal grande', 'Enviar mis votos', () => {
    acciones.enviar({ tipo: 'votos', votos: votosLocales });
  });

  function actualizarEnviar() {
    if (porVotar.length === 0) {
      enviar.disabled = true;
      enviar.textContent = 'Todas son tuyas: espera al resto';
      return;
    }
    const faltan = porVotar.filter((d) => typeof votosLocales[d.clave] !== 'boolean').length;
    enviar.disabled = faltan > 0 || juego.heVotado || juego.pausado;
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
      `${dudosa.etiqueta} (${dudosa.letras.join('-').toUpperCase()})`));
    fila.append(texto);

    if (dudosa.soyAutor) {
      fila.append(nodo('span', 'insignia gris', 'tuya'));
    } else {
      const voto = nodo('div', 'voto');
      const si = nodo('button', 'si', 'sí');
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
    }
    lista.append(fila);
  }
  actualizarEnviar();

  const bannerP = bannerPausa();
  bannerP.hidden = !juego.pausado;
  const controles = controlesAnfitrion(estado, acciones);

  const votado = new Set(juego.hanVotado);
  const panel = panelJugadores(estado, 'Jugadores', (j) => (votado.has(j.id)
    ? nodo('span', 'insignia verde', 'ha votado')
    : nodo('span', 'insignia gris', 'pendiente')));

  const hijos = [tiempo.caja, bannerP, banner, tarjeta(explicacion, lista), enviar, panel];

  if (estado.soyAnfitrion) {
    const cerrar = boton('boton fantasma', 'Cerrar votación y puntuar', () => {
      acciones.enviar({ tipo: 'cerrarVotacion' });
    });
    cerrar.disabled = juego.pausado;
    hijos.push(cerrar);
  }
  if (controles.caja) hijos.push(controles.caja);

  contenedor.replaceChildren(...hijos.filter(Boolean));
  return { relojEl: tiempo.relojEl, relleno: tiempo.relleno };
}

// ---------------------------------------------------------------- resultados

function montarResultados(contenedor, estado, acciones) {
  const juego = estado.juego;
  // Si el anfitrión corta la partida a media ronda no hay resultados que
  // enseñar: solo la clasificación con lo acumulado hasta ese momento.
  const resultados = juego.resultados;
  const final = juego.fase === 'final';
  const partes = [];

  const titulo = nodo('div', 'titulo-pantalla');
  titulo.append(nodo('h1', null, final ? 'Partida terminada' : `Ronda ${resultados?.ronda ?? juego.ronda}`));
  const quedan = juego.rondas - juego.ronda;
  if (!final) titulo.append(nodo('p', 'pista', quedan === 1 ? 'Queda 1 ronda' : `Quedan ${quedan} rondas`));
  partes.push(titulo);

  if (juego.cortada) {
    partes.push(nodo('p', 'aviso',
      'El anfitrión ha terminado la partida antes de tiempo. La ronda a medias no cuenta.'));
  }

  // Marcador: puntos de esta ronda y total, ordenado de más a menos.
  const orden = [...estado.jugadores].sort((a, b) => b.puntos - a.puntos);
  const medallas = ['\u{1F947}', '\u{1F948}', '\u{1F949}'];
  const tabla = nodo('ul', 'jugadores marcador');
  orden.forEach((j, i) => {
    const li = nodo('li', i === 0 && j.puntos > 0 ? 'primero' : '');
    li.append(nodo('span', 'medalla', j.puntos > 0 && medallas[i] ? medallas[i] : `${i + 1}.º`));

    const bloque = nodo('div', 'quien-bloque');
    bloque.append(nodo('span', 'nombre-jugador', j.nombre + (j.id === estado.yo ? ' (tú)' : '')));
    bloque.append(nodo('span', 'rol', j.esAnfitrion ? 'Anfitrión' : 'Invitado'));
    li.append(bloque);

    const ronda = resultados?.totalesRonda?.[j.id];
    if (ronda != null) li.append(nodo('span', 'suma', `+${ronda}`));
    li.append(nodo('span', 'total', String(j.puntos)));
    tabla.append(li);
  });

  const cabeceraTabla = nodo('div', 'cabecera-marcador');
  cabeceraTabla.append(nodo('h2', 'titulo-seccion', final ? 'Clasificación final' : 'Marcador'));
  if (resultados) {
    const cab = nodo('div', 'cabecera-columnas');
    cab.append(nodo('span', 'suma', 'ronda'));
    cab.append(nodo('span', 'total', 'total'));
    cabeceraTabla.append(cab);
  }
  partes.push(tarjeta(cabeceraTabla, tabla));

  if (resultados) {
    partes.push(tarjeta(cuadriculaDe(juego).grid));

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
        const fila = nodo('div', `fila-palabra p${entrada.puntos ?? 0}`);
        fila.append(bolaPuntos(entrada.puntos));

        const centro = nodo('div', 'palabra-bloque');
        const linea1 = nodo('div', 'palabra-linea');
        linea1.append(nodo('span', 'cual' + (entrada.puntos > 0 ? '' : ' invalida'),
          entrada.palabra || '—'));
        if (entrada.coincide) linea1.append(nodo('span', 'marca-coincide', 'repetida'));
        centro.append(linea1);
        centro.append(nodo('span', 'quien', acciones.nombreDe(entrada.jugadorId)
          + (entrada.motivo ? ` · ${entrada.motivo}` : '')));
        fila.append(centro);

        bloque.append(fila);
      }
      detalle.append(bloque);
    }
    partes.push(tarjeta(nodo('h2', 'titulo-seccion', 'Palabra a palabra'), detalle, leyendaResultados()));

    if (resultados.bonos.length) {
      const lista = nodo('div');
      for (const bono of resultados.bonos) {
        const fila = nodo('div', 'fila-palabra');
        fila.append(nodo('span', 'bola bola-bono', `+${bono.puntos}`));
        const centro = nodo('div', 'palabra-bloque');
        centro.append(nodo('div', 'palabra-linea', acciones.nombreDe(bono.jugadorId)));
        centro.append(nodo('span', 'quien', `${bono.puesto}.º en terminar`));
        fila.append(centro);
        lista.append(fila);
      }
      partes.push(tarjeta(nodo('h2', 'titulo-seccion', 'Bono por terminar antes'), lista));
    } else {
      partes.push(nodo('p', 'pista',
        'Nadie se ha llevado el bono: hay que pulsar «Ya he terminado» con las 6 palabras válidas.'));
    }
  }

  if (estado.soyAnfitrion) {
    partes.push(final
      ? boton('boton principal grande', 'Revancha', () => acciones.enviar({ tipo: 'revancha' }))
      : boton('boton principal grande', 'Siguiente ronda', () => acciones.enviar({ tipo: 'siguienteRonda' })));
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

  if (juego.fase === 'escribiendo') {
    if (montaje?.clave !== clave) {
      montaje = { clave, refs: montarEscribiendo(contenedor, estado, acciones) };
      votosLocales = {};
    }
    montaje.ultimoJuego = juego;
    refrescarEscribiendo(montaje.refs, estado, acciones);
  } else if (juego.fase === 'votacion') {
    montaje = { clave, refs: montarVotacion(contenedor, estado, acciones), ultimoJuego: juego };
  } else {
    montaje = { clave, refs: montarResultados(contenedor, estado, acciones), ultimoJuego: juego };
  }

  tic(acciones.ahoraServidor());
}

function tic(ahora) {
  const refs = montaje?.refs;
  const juego = montaje?.ultimoJuego;
  if (!refs?.relojEl || !juego) return;

  const fin = juego.fase === 'escribiendo' ? juego.finRonda : juego.finVotacion;
  if (!fin) { refs.relojEl.textContent = ''; return; }

  // En pausa el reloj se congela en el instante en que se paró.
  const momento = juego.pausado && juego.pausadoDesde ? juego.pausadoDesde : ahora;
  const restante = (fin - momento) / 1000;
  refs.relojEl.textContent = reloj(restante);
  refs.relojEl.classList.toggle('apremio', restante <= 15 && !juego.pausado);
  refs.relojEl.classList.toggle('parado', Boolean(juego.pausado));

  if (refs.relleno) {
    const total = juego.fase === 'escribiendo' ? juego.duracion : 120;
    refs.relleno.style.width = `${Math.max(0, Math.min(100, (restante / total) * 100))}%`;
    refs.relleno.classList.toggle('apremio', restante <= 15 && !juego.pausado);
  }
}

export default { pintar, tic, reiniciar };
