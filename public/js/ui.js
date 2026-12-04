// Piezas de interfaz que comparten todos los juegos: tarjetas, botones, la
// cabecera con el cronómetro, la lista de jugadores y los controles del
// anfitrión. Cada juego pone encima lo suyo.

export function nodo(etiqueta, clase, texto) {
  const el = document.createElement(etiqueta);
  if (clase) el.className = clase;
  if (texto != null) el.textContent = texto;
  return el;
}

export function tarjeta(...hijos) {
  const el = nodo('div', 'tarjeta');
  el.append(...hijos.filter(Boolean));
  return el;
}

export function boton(clase, texto, alPulsar) {
  const b = nodo('button', clase, texto);
  b.type = 'button';
  if (alPulsar) b.addEventListener('click', alPulsar);
  return b;
}

export function reloj(segundos) {
  const s = Math.max(0, Math.ceil(segundos));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function bola(valor, clase) {
  return nodo('span', `bola ${clase}`, String(valor));
}

export function leyenda(filas) {
  const caja = nodo('div', 'leyenda');
  for (const [etiqueta, texto, clase] of filas) {
    const fila = nodo('div', 'leyenda-fila');
    fila.append(bola(etiqueta, clase));
    fila.append(nodo('span', null, texto));
    caja.append(fila);
  }
  return caja;
}

// Cabecera con la ronda y el cronómetro grande, pegada arriba al bajar.
export function cabeceraTiempo(titulo) {
  const caja = nodo('div', 'tarjeta cabecera-tiempo');

  const fila = nodo('div', 'fila-tiempo');
  fila.append(nodo('p', 'ronda', titulo));
  const relojEl = nodo('p', 'reloj', '');
  fila.append(relojEl);
  caja.append(fila);

  const progreso = nodo('div', 'progreso');
  const relleno = nodo('div');
  progreso.append(relleno);
  caja.append(progreso);

  return { caja, relojEl, relleno };
}

// Lo que pone debajo del nombre de cada uno. Los bots van marcados: quien
// mira la lista tiene que saber de un vistazo con quién juega.
export const rolDe = (j) => (j.bot ? 'Bot' : (j.esAnfitrion ? 'Anfitrión' : 'Invitado'));

export const avatarDe = (j) => (j.bot ? '🤖' : (j.nombre ?? '?').charAt(0));

// Lista de jugadores con su nombre y si es anfitrión o invitado.
// `insignia` devuelve el nodo de estado que va a la derecha de cada uno.
export function panelJugadores(estado, titulo, insignia) {
  const lista = nodo('ul', 'jugadores');
  for (const j of estado.jugadores) {
    const li = nodo('li', [j.conectado ? '' : 'ausente', j.bot ? 'es-bot' : ''].filter(Boolean).join(' '));
    li.append(nodo('span', 'avatar', avatarDe(j)));

    const bloque = nodo('div', 'quien-bloque');
    bloque.append(nodo('span', 'nombre-jugador', j.nombre + (j.id === estado.yo ? ' (tú)' : '')));
    bloque.append(nodo('span', 'rol', rolDe(j)));
    li.append(bloque);

    if (!j.conectado) li.append(nodo('span', 'insignia gris', 'sin conexión'));
    const extra = insignia?.(j);
    if (extra) li.append(extra);

    lista.append(li);
  }
  return tarjeta(nodo('h2', 'titulo-seccion', titulo), lista);
}

// Los mismos jugadores pero en una tira de chips, para cuando solo hace falta
// ver de un vistazo quien ha terminado y quien no. `marca` devuelve
// { clase, nota } para cada uno.
export function panelJugadoresCompacto(estado, marca) {
  const tira = nodo('div', 'tira-jugadores');
  for (const j of estado.jugadores) {
    const m = marca?.(j) ?? {};
    const clases = ['chip-jugador', m.clase, j.bot ? 'bot' : '', j.conectado ? '' : 'ausente'];
    const chip = nodo('span', clases.filter(Boolean).join(' '));
    chip.append(nodo('span', null, j.nombre + (j.id === estado.yo ? ' (tú)' : '')));
    if (m.nota) chip.append(nodo('span', 'chip-nota', m.nota));
    tira.append(chip);
  }
  const caja = nodo('div', 'tarjeta tarjeta-fina');
  caja.append(tira);
  return caja;
}

// Una lista de nombres como se dice en castellano: "Ana, Bea y Caro".
export function enumerar(cosas) {
  const lista = [...cosas];
  if (lista.length <= 1) return lista.join('');
  return `${lista.slice(0, -1).join(', ')} y ${lista[lista.length - 1]}`;
}

// Bloque que se abre solo si te hace falta: lo que se lee una vez y luego
// estorba, como la tabla de puntos, va aqui dentro para no comerse la
// pantalla del movil.
export function plegable(titulo, ...dentro) {
  const caja = document.createElement('details');
  caja.className = 'plegable';
  const cabecera = document.createElement('summary');
  cabecera.textContent = titulo;
  caja.append(cabecera, ...dentro.filter(Boolean));
  return caja;
}

export function bannerPausa() {
  return nodo('div', 'banner banner-pausa', 'Partida en pausa');
}

// Botonera que solo ve el anfitrión: parar el reloj o cortar la partida.
// `juegoAhora` devuelve el estado del juego en el momento de pulsar, porque
// algunas pantallas se montan una vez y no se vuelven a construir.
export function controlesAnfitrion(estado, acciones, juegoAhora, opciones = {}) {
  if (!estado.soyAnfitrion) return { caja: null, pausa: null };

  const caja = nodo('div', 'controles-anfitrion');
  const actual = () => (juegoAhora ? juegoAhora() : estado.juego) ?? estado.juego;

  // Los juegos sin reloj no tienen nada que pausar.
  const pausa = opciones.sinPausa ? null : boton('boton pequeno', estado.juego.pausado ? 'Reanudar' : 'Pausa', () => {
    acciones.enviar({ tipo: actual().pausado ? 'reanudar' : 'pausa' });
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

  caja.append(...[pausa, fin].filter(Boolean));
  return { caja, pausa };
}

// Cuenta atrás compartida: devuelve lo que hay que pintar en el reloj.
export function pintarReloj(refs, juego, ahora, fin, total) {
  if (!refs?.relojEl) return;
  if (!fin) { refs.relojEl.textContent = ''; return; }

  // En pausa el reloj se congela en el instante en que se paró.
  const momento = juego.pausado && juego.pausadoDesde ? juego.pausadoDesde : ahora;
  const restante = (fin - momento) / 1000;
  refs.relojEl.textContent = reloj(restante);
  refs.relojEl.classList.toggle('apremio', restante <= 15 && !juego.pausado);
  refs.relojEl.classList.toggle('parado', Boolean(juego.pausado));

  if (refs.relleno && total) {
    refs.relleno.style.width = `${Math.max(0, Math.min(100, (restante / total) * 100))}%`;
    refs.relleno.classList.toggle('apremio', restante <= 15 && !juego.pausado);
  }
}
