// Cliente de la plataforma: identidad, salas, lobby y reparto a cada juego.

import tr3s from './juegos/tr3s.js';
import mentevacuna from './juegos/mentevacuna.js';
import interferencias from './juegos/interferencias.js';
import unanimo from './juegos/unanimo.js';
import farsante from './juegos/farsante.js';
import justone from './juegos/justone.js';
import sherlock from './juegos/sherlock.js';
import twins from './juegos/twins.js';
import pescao from './juegos/pescao.js';
import numerama from './juegos/numerama.js';
import pictorush from './juegos/pictorush.js';
import pintarMarkdown from './markdown.js';

const RENDERIZADORES = {
  tr3s, mentevacuna, interferencias, unanimo, farsante, justone, pescao,
  numerama, pictorush, sherlock, twins,
};

const $ = (sel) => document.querySelector(sel);
const socket = io({ transports: ['websocket', 'polling'] });

// Quien eres se guarda en el navegador, asi que dos pestañas del mismo sitio
// son el mismo jugador. Con ?yo=2 en la direccion se guarda aparte, y asi uno
// puede abrir varias pestañas y hacer de varios jugadores para probar.
const yoAparte = (new URLSearchParams(location.search).get('yo') ?? '')
  .replace(/[^a-zA-Z0-9]/g, '').slice(0, 8);
const llave = (nombre) => (yoAparte ? `${nombre}:${yoAparte}` : nombre);

const almacen = {
  get nombre() { return localStorage.getItem(llave('jm:nombre')) ?? ''; },
  set nombre(v) { localStorage.setItem(llave('jm:nombre'), v); },
  get jugadorId() { return localStorage.getItem(llave('jm:jugadorId')) ?? null; },
  set jugadorId(v) { if (v) localStorage.setItem(llave('jm:jugadorId'), v); },
  get codigo() { return sessionStorage.getItem(llave('jm:codigo')) ?? null; },
  set codigo(v) {
    if (v) sessionStorage.setItem(llave('jm:codigo'), v);
    else sessionStorage.removeItem(llave('jm:codigo'));
  },
};

let estado = null;        // ultimo snapshot del servidor
let desfase = 0;          // reloj del servidor menos el del movil
let catalogo = [];        // juegos disponibles
let configLocal = null;   // ajustes que toca el anfitrion antes de empezar

const ahoraServidor = () => Date.now() + desfase;

// ------------------------------------------------------------------ utiles

function nodo(etiqueta, clase, texto) {
  const el = document.createElement(etiqueta);
  if (clase) el.className = clase;
  if (texto != null) el.textContent = texto;
  return el;
}

function avisar(selector, mensaje) {
  const el = $(selector);
  if (!el) return;
  el.textContent = mensaje ?? '';
  el.hidden = !mensaje;
  if (mensaje) setTimeout(() => { if (el.textContent === mensaje) el.hidden = true; }, 6000);
}

function iniciales(nombre) {
  return (nombre ?? '?').trim().charAt(0) || '?';
}

export function nombreDe(jugadorId) {
  return estado?.jugadores.find((j) => j.id === jugadorId)?.nombre ?? 'Alguien';
}

// ----------------------------------------------------------------- reglas

// Las reglas de cada juego se sirven en markdown y se pintan aqui mismo, para
// poder consultarlas sin salir de la partida. Se guardan una vez pedidas.
const reglasGuardadas = new Map();
let reglasDe = null;

function abrirReglas(juego) {
  reglasDe = juego.id;
  $('#titulo-reglas').textContent = juego.nombre;
  $('#hoja-reglas').hidden = false;
  $('#hoja-reglas').scrollTop = 0;
  document.body.classList.add('con-hoja');

  const cuerpo = $('#texto-reglas');
  const guardado = reglasGuardadas.get(juego.id);
  if (guardado) return pintarMarkdown(cuerpo, guardado, { saltarTitulo: true });

  cuerpo.replaceChildren(nodo('p', 'pista', 'Cargando las reglas…'));
  fetch(`/api/reglas/${juego.id}`)
    .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
    .then((texto) => {
      reglasGuardadas.set(juego.id, texto);
      if (reglasDe === juego.id) pintarMarkdown(cuerpo, texto, { saltarTitulo: true });
    })
    .catch(() => {
      if (reglasDe === juego.id) {
        cuerpo.replaceChildren(nodo('p', 'aviso', 'No se han podido cargar las reglas.'));
      }
    });
  return undefined;
}

function cerrarReglas() {
  reglasDe = null;
  $('#hoja-reglas').hidden = true;
  document.body.classList.remove('con-hoja');
}

// ------------------------------------------------------------ salir de la sala

// Antes de dejar la sala se le dice al que se va como queda: si los demas
// pueden seguir jugando o si les corta la partida.
function comoQuedaLaSala() {
  const juego = catalogo.find((j) => j.id === estado?.juegoId);
  const quedan = Math.max(0, (estado?.jugadores.length ?? 1) - 1);
  const enPartida = estado?.fase === 'jugando' && estado.juego?.fase !== 'final';
  const minimo = juego?.minJugadores ?? 0;

  if (enPartida && quedan < minimo) {
    return {
      grave: `Si te vas se quedan ${quedan} y ${juego.nombre} necesita ${minimo}: `
        + 'la partida se corta y les fastidias el juego a todos.',
      pista: 'Si puedes, espera a que acabe la partida y sales luego.',
    };
  }
  if (enPartida) {
    return {
      grave: null,
      pista: `La partida sigue sin ti con los ${quedan} que quedan, y les avisamos de que te has ido. `
        + 'Puedes volver a entrar con el código, pero te perderás lo que pase mientras.',
    };
  }
  return {
    grave: null,
    pista: 'Si quieres seguir jugando con los mismos, quédate en la sala: el anfitrión puede '
      + 'proponer otro juego y no hace falta que vuelvas a entrar. Al salir, la dejas del todo.',
  };
}

function abrirSalida() {
  if (!estado) return;
  const { grave, pista } = comoQuedaLaSala();
  $('#codigo-salir').textContent = estado.codigo;
  $('#aviso-salir').textContent = grave ?? '';
  $('#aviso-salir').hidden = !grave;
  $('#pista-salir').textContent = pista;
  $('#hoja-salir').hidden = false;
  $('#hoja-salir').scrollTop = 0;
  document.body.classList.add('con-hoja');
}

function cerrarSalida() {
  $('#hoja-salir').hidden = true;
  document.body.classList.remove('con-hoja');
}

const hojaAbierta = () => !$('#hoja-reglas').hidden || !$('#hoja-salir').hidden;

// El recado de la sala ("tal se ha ido") sale un rato y se va solo.
let recadoVisto = 0;
let recadoReloj = null;

function pintarRecado() {
  const recado = estado?.aviso;
  const caja = $('#recado-sala');
  if (!recado || recado.id === recadoVisto) return;
  recadoVisto = recado.id;
  // Al recargar la pagina no se vuelven a enseñar los recados viejos.
  if (ahoraServidor() - recado.cuando > 20000) return;

  caja.textContent = recado.texto;
  caja.hidden = false;
  clearTimeout(recadoReloj);
  recadoReloj = setTimeout(() => { caja.hidden = true; }, 10000);
}

// Los juegos van en dos estantes: los de echar unas risas en diez minutos y
// los de cartas, que piden mesa y cabeza.
const ESTANTES = [
  { id: 'rapidos', titulo: 'Rápidos' },
  { id: 'cartas', titulo: 'Con cartas' },
];

const porEstante = (id) => catalogo.filter((j) => (j.coleccion ?? 'rapidos') === id);

// Cuanta gente hace falta, que es lo primero que se mira al elegir juego.
function cuantosJuegan(juego) {
  if (!juego?.minJugadores || !juego?.maxJugadores) return '';
  return `${juego.minJugadores}-${juego.maxJugadores}`;
}

function botonReglas(juego) {
  const b = nodo('button', 'boton-reglas', 'Reglas');
  b.type = 'button';
  b.title = `Reglas de ${juego.nombre}`;
  b.addEventListener('click', (e) => { e.stopPropagation(); abrirReglas(juego); });
  return b;
}

// ---------------------------------------------------------------- pantallas

function mostrarPantalla(cual) {
  for (const id of ['inicio', 'lobby', 'juego']) {
    $(`#pantalla-${id}`).hidden = id !== cual;
  }
}

function pintar() {
  if (!estado) {
    mostrarPantalla('inicio');
    $('#boton-dudas').hidden = true;
    $('#boton-puerta').hidden = true;
    return;
  }
  if (estado.fase === 'lobby') {
    mostrarPantalla('lobby');
    pintarLobby();
  } else {
    mostrarPantalla('juego');
    pintarJuego();
  }
  // Las dudas de reglas salen jugando, no en el lobby. Lo de salir de la sala
  // tambien, que en el lobby ya hay su boton abajo.
  $('#boton-dudas').hidden = estado.fase === 'lobby'
    || !catalogo.find((j) => j.id === estado.juegoId)?.reglas;
  $('#boton-puerta').hidden = estado.fase === 'lobby';

  pintarRecado();
}

// -------------------------------------------------------------------- lobby

function pintarLobby() {
  $('#texto-codigo').textContent = estado.codigo;
  $('#contador-jugadores').textContent = `${estado.jugadores.length}`;

  const lista = $('#lista-jugadores');
  lista.replaceChildren(...estado.jugadores.map((j) => {
    const li = nodo('li', [j.conectado ? '' : 'ausente', j.bot ? 'es-bot' : ''].filter(Boolean).join(' '));
    li.append(nodo('span', 'avatar', j.bot ? '🤖' : iniciales(j.nombre)));

    const bloque = nodo('div', 'quien-bloque');
    bloque.append(nodo('span', 'nombre-jugador', j.nombre + (j.id === estado.yo ? ' (tú)' : '')));
    bloque.append(nodo('span', 'rol', j.bot ? 'Bot' : (j.esAnfitrion ? 'Anfitrión' : 'Invitado')));
    li.append(bloque);

    if (j.bot && estado.soyAnfitrion) {
      const fuera = nodo('button', 'boton pequeno fantasma', 'Quitar');
      fuera.type = 'button';
      fuera.addEventListener('click', () => {
        socket.emit('sala:bot', { accion: 'quitar', jugadorId: j.id }, (r) => {
          if (!r?.ok) avisar('#aviso-lobby', r?.error);
        });
      });
      li.append(fuera);
    } else if (!j.conectado) {
      li.append(nodo('span', 'insignia gris', 'sin conexión'));
    }
    return li;
  }));

  // Bots: para probar un juego o para completar una mesa corta.
  const sentarBot = $('#boton-bot');
  if (sentarBot) {
    const juegoElegido = catalogo.find((j) => j.id === estado.juegoId);
    const lleno = juegoElegido ? estado.jugadores.length >= juegoElegido.maxJugadores : false;
    sentarBot.hidden = !estado.soyAnfitrion;
    sentarBot.disabled = lleno;
    sentarBot.textContent = lleno ? 'La mesa está llena' : '🤖 Sentar un bot';
  }

  const selector = $('#selector-juegos');
  const filaDeJuego = (juego) => {
    const fila = nodo('div', 'juego-fila');
    const boton = nodo('button', 'juego' + (juego.id === estado.juegoId ? ' elegido' : ''));
    boton.type = 'button';
    boton.disabled = !juego.disponible || !estado.soyAnfitrion;
    const titulo = nodo('div', 'juego-titulo');
    titulo.append(nodo('strong', null, juego.nombre + (juego.disponible ? '' : ' · próximamente')));
    const cuantos = cuantosJuegan(juego);
    // Solo el rango: con el nombre al lado, "3-12 jugadores" no cabe en una
    // linea de movil y se parte, y entonces ya no hay columna que valga.
    if (cuantos) titulo.append(nodo('span', 'cuantos', cuantos));
    boton.append(titulo);
    boton.append(nodo('small', null, juego.descripcion));
    boton.addEventListener('click', () => {
      configLocal = null;
      socket.emit('sala:configurar', { juegoId: juego.id }, (r) => {
        if (!r?.ok) avisar('#aviso-lobby', r?.error);
      });
    });
    fila.append(boton);
    if (juego.reglas) fila.append(botonReglas(juego));
    return fila;
  };

  const trozos = [];
  for (const estante of ESTANTES) {
    const suyos = porEstante(estante.id);
    if (!suyos.length) continue;
    // Con un solo estante no hace falta decir de cual se trata.
    if (ESTANTES.filter((e) => porEstante(e.id).length).length > 1) {
      trozos.push(nodo('p', 'titulo-estante', estante.titulo));
    }
    trozos.push(...suyos.map(filaDeJuego));
  }
  selector.replaceChildren(...trozos);

  pintarConfig();

  const juego = catalogo.find((j) => j.id === estado.juegoId);
  const faltan = juego ? juego.minJugadores - estado.jugadores.length : 0;
  const empezar = $('#boton-empezar');
  empezar.disabled = !estado.soyAnfitrion || faltan > 0;
  empezar.textContent = !estado.soyAnfitrion
    ? 'Esperando al anfitrión...'
    : faltan > 0
      ? `Faltan ${faltan} jugador${faltan > 1 ? 'es' : ''}`
      : 'Empezar partida';
}

function pintarConfig() {
  const juego = catalogo.find((j) => j.id === estado.juegoId);
  const contenedor = $('#config-juego');
  if (!juego?.opcionesConfig?.length) {
    $('#tarjeta-config').hidden = true;
    return;
  }
  $('#tarjeta-config').hidden = false;
  configLocal ??= { ...juego.configPorDefecto, ...estado.config };

  contenedor.replaceChildren(...juego.opcionesConfig.map((opcion) => {
    const bloque = nodo('div', 'campo');
    bloque.append(nodo('span', null, opcion.etiqueta));

    const valores = opcion.tipo === 'numero'
      ? Array.from({ length: opcion.max - opcion.min + 1 }, (_, i) => opcion.min + i)
      : opcion.valores;

    const fila = nodo('div', 'opciones');
    for (const valor of valores) {
      const actual = String(configLocal[opcion.clave]) === String(valor);
      const boton = nodo('button', 'opcion' + (actual ? ' elegida' : ''), opcion.etiquetas?.[valor] ?? String(valor));
      boton.type = 'button';
      boton.disabled = !estado.soyAnfitrion;
      boton.addEventListener('click', () => {
        if (!estado) return;
        configLocal = { ...configLocal, [opcion.clave]: valor };
        socket.emit('sala:configurar', { juegoId: estado.juegoId, config: configLocal }, (r) => {
          if (!r?.ok) avisar('#aviso-lobby', r?.error);
        });
        pintarConfig();
      });
      fila.append(boton);
    }
    bloque.append(fila);

    const ayuda = opcion.ayudas?.[configLocal[opcion.clave]];
    if (ayuda) bloque.append(nodo('p', 'pista', ayuda));

    return bloque;
  }));
}

// -------------------------------------------------------------------- juego

const acciones = {
  enviar(accion) { socket.emit('juego:accion', accion); },
  volverAlLobby() { socket.emit('partida:lobby'); },
  // Para cuando un juego cambia algo que solo vive en el móvil y necesita
  // volver a dibujarse sin esperar al servidor.
  repintar() { pintar(); },
  ahoraServidor,
  nombreDe,
};

function pintarJuego() {
  const renderizador = RENDERIZADORES[estado.juegoId];
  const contenedor = $('#contenedor-juego');
  if (!renderizador) {
    contenedor.replaceChildren(nodo('p', 'aviso', 'Este juego todavia no esta disponible.'));
    return;
  }
  renderizador.pintar(contenedor, estado, acciones);
}

// Refresco del reloj una vez por segundo sin pedir nada al servidor.
setInterval(() => {
  if (estado?.fase === 'jugando') RENDERIZADORES[estado.juegoId]?.tic?.(ahoraServidor());
}, 250);

// ------------------------------------------------------------------- socket

socket.on('estado', (nuevo) => {
  desfase = nuevo.ahora - Date.now();
  const cambioDeSala = estado?.codigo !== nuevo.codigo;
  estado = nuevo;
  almacen.codigo = nuevo.codigo;
  almacen.jugadorId = nuevo.yo;
  if (cambioDeSala) {
    RENDERIZADORES[nuevo.juegoId]?.reiniciar?.();
    recadoVisto = nuevo.aviso?.id ?? 0; // los recados de otra sala no son cosa nuestra
  }
  pintar();
});

socket.on('connect', () => {
  $('#aviso-conexion').hidden = true;
  // Al recargar la pagina o recuperar la conexion, volvemos a entrar solos.
  if (almacen.codigo && almacen.nombre) {
    socket.emit('sala:unirse', {
      codigo: almacen.codigo,
      nombre: almacen.nombre,
      jugadorId: almacen.jugadorId,
    }, (r) => {
      if (!r?.ok) {
        almacen.codigo = null;
        estado = null;
        pintar();
      }
    });
  }
});

socket.on('disconnect', () => { $('#aviso-conexion').hidden = false; });

// ------------------------------------------------------------------- inicio

function pedirNombre() {
  const nombre = $('#entrada-nombre').value.trim();
  if (!nombre) {
    avisar('#aviso-inicio', 'Escribe tu nombre para empezar');
    $('#entrada-nombre').focus();
    return null;
  }
  almacen.nombre = nombre;
  return nombre;
}

// En la portada se elige camino: o montas sala o entras en la de otro.
function elegirCamino(cual) {
  const crear = cual === 'crear';
  $('#camino-crear').classList.toggle('elegida', crear);
  $('#camino-unirse').classList.toggle('elegida', !crear);
  $('#camino-crear-cuerpo').hidden = !crear;
  $('#camino-unirse-cuerpo').hidden = crear;
  $('#aviso-inicio').hidden = true;
  if (!crear && !$('#entrada-codigo').value) $('#entrada-codigo').focus();
}

$('#camino-crear').addEventListener('click', () => elegirCamino('crear'));
$('#camino-unirse').addEventListener('click', () => elegirCamino('unirse'));

$('#boton-crear').addEventListener('click', () => {
  const nombre = pedirNombre();
  if (!nombre) return;
  socket.emit('sala:crear', { nombre, jugadorId: almacen.jugadorId }, (r) => {
    if (!r?.ok) avisar('#aviso-inicio', r?.error ?? 'No se ha podido crear la sala');
  });
});

$('#boton-unirse').addEventListener('click', unirse);

function unirse() {
  const nombre = pedirNombre();
  if (!nombre) return;
  const codigo = $('#entrada-codigo').value.trim().toUpperCase();
  if (codigo.length < 4) {
    avisar('#aviso-inicio', 'El código tiene 4 caracteres');
    return;
  }
  socket.emit('sala:unirse', { codigo, nombre, jugadorId: almacen.jugadorId }, (r) => {
    if (!r?.ok) avisar('#aviso-inicio', r?.error ?? 'No se ha podido entrar');
  });
}

$('#entrada-codigo').addEventListener('input', (e) => {
  e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
});
$('#entrada-codigo').addEventListener('keydown', (e) => { if (e.key === 'Enter') unirse(); });
$('#entrada-nombre').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.blur(); });

$('#boton-empezar').addEventListener('click', () => {
  socket.emit('partida:empezar', { config: configLocal }, (r) => {
    if (!r?.ok) avisar('#aviso-lobby', r?.error ?? 'No se ha podido empezar');
  });
});

$('#boton-dudas').addEventListener('click', () => {
  const juego = catalogo.find((j) => j.id === estado?.juegoId);
  if (juego) abrirReglas(juego);
});
$('#boton-cerrar-reglas').addEventListener('click', cerrarReglas);
$('#boton-cerrar-reglas-pie').addEventListener('click', cerrarReglas);
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !hojaAbierta()) return;
  cerrarReglas();
  cerrarSalida();
});

$('#boton-salir').addEventListener('click', abrirSalida);
$('#boton-puerta').addEventListener('click', abrirSalida);
$('#boton-cerrar-salir').addEventListener('click', cerrarSalida);
$('#boton-quedarme').addEventListener('click', cerrarSalida);

$('#boton-confirmar-salir').addEventListener('click', () => {
  const codigo = estado?.codigo;
  socket.emit('sala:salir', {}, () => {
    cerrarSalida();
    almacen.codigo = null;
    estado = null;
    pintar();
    if (codigo) avisar('#aviso-inicio', `Has salido de la sala ${codigo}.`);
  });
});

$('#boton-bot')?.addEventListener('click', () => {
  socket.emit('sala:bot', { accion: 'sentar' }, (r) => {
    if (!r?.ok) avisar('#aviso-lobby', r?.error);
  });
});

$('#boton-compartir').addEventListener('click', async () => {
  if (!estado) return;
  const url = `${location.origin}/?sala=${estado.codigo}`;
  const texto = `Entra en mi sala ${estado.codigo}: ${url}`;
  try {
    if (navigator.share) await navigator.share({ title: 'Juegos de mesa', text: texto, url });
    else {
      await navigator.clipboard.writeText(url);
      avisar('#aviso-lobby', 'Enlace copiado al portapapeles');
    }
  } catch { /* el usuario ha cancelado el menu de compartir */ }
});

// ------------------------------------------------------------------ arranque

$('#entrada-nombre').value = almacen.nombre;

const salaEnUrl = new URLSearchParams(location.search).get('sala');
if (salaEnUrl) {
  // Si llega por el enlace de otro, lo suyo es que vea ya el hueco del codigo.
  $('#entrada-codigo').value = salaEnUrl.toUpperCase().slice(0, 4);
  elegirCamino('unirse');
  // Se quita el código de la barra de direcciones, pero el ?yo= se queda: si
  // no, la pestaña perdería su identidad al recargar.
  history.replaceState(null, '', location.pathname + (yoAparte ? `?yo=${yoAparte}` : ''));
}

// Al abrir varias pestañas para probar conviene saber cuál es cuál.
if (yoAparte) {
  document.title = `Juegos de mesa · ${yoAparte}`;
  $('.marca').append(nodo('p', 'insignia gris', `prueba · identidad ${yoAparte}`));
}

fetch('/api/juegos')
  .then((r) => r.json())
  .then((datos) => {
    catalogo = datos.juegos ?? [];
    const chip = (j) => {
      const li = nodo('li', j.disponible ? 'activo' : '');
      if (j.reglas) {
        const b = nodo('button', 'enlace-juego', j.nombre);
        b.type = 'button';
        b.addEventListener('click', () => abrirReglas(j));
        li.append(b);
      } else {
        li.append(nodo('span', null, j.nombre));
      }
      const cuantos = cuantosJuegan(j);
      if (cuantos) li.append(nodo('span', 'cuantos', cuantos));
      return li;
    };

    const pie = $('#lista-juegos-inicio');
    pie.replaceChildren(...ESTANTES.flatMap((estante) => {
      const suyos = porEstante(estante.id);
      if (!suyos.length) return [];
      const caja = nodo('div', 'estante');
      caja.append(nodo('p', 'titulo-estante', estante.titulo));
      const ul = nodo('ul', 'lista-juegos');
      ul.append(...suyos.map(chip));
      caja.append(ul);
      return [caja];
    }));

    if (estado) pintar();
  })
  .catch(() => {});

pintar();
