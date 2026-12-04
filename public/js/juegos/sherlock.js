// Pantallas de Sherlock 13. Tienes tus cartas en la mano, preguntas por los
// símbolos y vas tachando sospechosos en la hoja de indicios, que aquí la
// lleva el móvil: apunta sola todo lo que se ha dicho en voz alta, pero las
// conclusiones las sacas tú.

import {
  nodo, tarjeta, boton, panelJugadoresCompacto, enumerar,
} from '../ui.js';

let montaje = null;
let abierta = null;        // qué acción está eligiendo: quien | cuantos | acusar
let aQuien = null;         // a quién se le pregunta en la indagación 2
let hojaAbierta = false;
let personajeAbierto = null;
let marcas = {};           // personaje -> 'descartado' | id de jugador | 'criminal'
let claveMarcas = null;

function reiniciar() {
  montaje = null;
  abierta = null;
  aQuien = null;
  hojaAbierta = false;
  personajeAbierto = null;
  marcas = {};
  claveMarcas = null;
  document.body.classList.remove('con-hoja');
}

// --------------------------------------------------------------- mis notas

// Las marcas de la hoja son de cada uno y de cada mano, y aguantan una
// recarga: perderlas a mitad de partida sería una faena.
function cargarMarcas(estado) {
  const clave = `jm:sherlock:${estado.codigo}:${estado.juego.mano}:${estado.yo}`;
  if (claveMarcas === clave) return;
  claveMarcas = clave;
  personajeAbierto = null;
  try {
    marcas = JSON.parse(localStorage.getItem(clave) ?? '{}');
  } catch {
    marcas = {};
  }
}

function guardarMarcas() {
  try {
    localStorage.setItem(claveMarcas, JSON.stringify(marcas));
  } catch { /* si no hay sitio, al menos la partida sigue */ }
}

function marcar(personaje, valor) {
  if (valor) marcas[personaje] = valor;
  else delete marcas[personaje];
  guardarMarcas();
}

// ------------------------------------------------------------------ piezas

const simboloDe = (juego, id) => juego.catalogo.simbolos.find((s) => s.id === id);
const personajeDe = (juego, id) => juego.catalogo.personajes.find((p) => p.id === id);

function chipSimbolo(simbolo, grande) {
  const caja = nodo('span', 'simbolo' + (grande ? ' grande' : ''));
  caja.append(nodo('span', 'simbolo-icono', simbolo.icono));
  caja.title = simbolo.nombre;
  return caja;
}

// Una carta de personaje: el nombre y los símbolos que lleva.
function carta(juego, id, clase, nota) {
  const p = personajeDe(juego, id);
  const caja = nodo('div', `carta-personaje${clase ? ` ${clase}` : ''}`);
  if (nota) caja.append(nodo('span', 'carta-nota', nota));
  const fila = nodo('div', 'carta-simbolos');
  for (const s of p.simbolos) fila.append(chipSimbolo(simboloDe(juego, s)));
  caja.append(fila);
  caja.append(nodo('strong', null, p.nombre));
  return caja;
}

// Los ocho símbolos como botones grandes, para elegir por cuál preguntar.
function rejillaSimbolos(juego, alElegir) {
  const rejilla = nodo('div', 'rejilla-simbolos');
  for (const s of juego.catalogo.simbolos) {
    const b = boton('simbolo-boton', '', () => alElegir(s));
    b.append(nodo('span', 'simbolo-icono', s.icono));
    b.append(nodo('span', 'simbolo-nombre', s.nombre));
    rejilla.append(b);
  }
  return rejilla;
}

// Lo que se sabe de cada jugador para cada símbolo, sacado de lo que se ha
// preguntado en voz alta. Esto es apuntar, no deducir.
function loQueSabemos(estado) {
  const juego = estado.juego;
  const saber = {};
  const poner = (jugador, simbolo, dato) => {
    saber[jugador] ??= {};
    const antes = saber[jugador][simbolo];
    if (antes?.tipo === 'exacto') return; // un número exacto manda sobre todo
    saber[jugador][simbolo] = dato;
  };

  // Lo mío lo sé de primera mano. En expertos cuenta lo que responderías
  // ahora mismo, que es de lo que se fían los demás: la última no cuenta.
  const mias = juego.modo === 'expertos' && (juego.cartas ?? []).length > 1
    ? juego.cartas.slice(0, -1)
    : (juego.cartas ?? []);
  for (const s of juego.catalogo.simbolos) {
    const n = mias.filter((c) => personajeDe(juego, c).simbolos.includes(s.id)).length;
    if (juego.enLaMano) poner(estado.yo, s.id, { tipo: 'exacto', n });
  }

  for (const entrada of juego.registro) {
    if (entrada.tipo === 'cuantos') {
      poner(entrada.aQuien, entrada.simbolo, { tipo: 'exacto', n: entrada.respuesta });
    }
    if (entrada.tipo === 'quien') {
      for (const id of juego.orden) {
        if (id === entrada.quien) continue; // quien pregunta no levanta la mano
        poner(id, entrada.simbolo, entrada.respuesta.includes(id)
          ? { tipo: 'alguno' }
          : { tipo: 'cero' });
      }
    }
  }
  return saber;
}

function celdaSaber(dato) {
  if (!dato) return nodo('span', 'saber', '·');
  if (dato.tipo === 'exacto') return nodo('span', 'saber exacto', String(dato.n));
  if (dato.tipo === 'cero') return nodo('span', 'saber cero', '0');
  return nodo('span', 'saber alguno', '1+');
}

// --------------------------------------------------------- hoja de indicios

function tablaRecuentos(estado, acciones) {
  const juego = estado.juego;
  const saber = loQueSabemos(estado);

  const tabla = nodo('table', 'recuentos');
  const cabecera = nodo('tr');
  cabecera.append(nodo('th', null, ''));
  for (const s of juego.catalogo.simbolos) {
    const th = nodo('th');
    th.append(nodo('span', 'simbolo-icono', s.icono));
    th.append(nodo('span', 'cuenta-tope', String(s.cuantos)));
    th.title = `${s.nombre} · hay ${s.cuantos} en las 13 cartas`;
    cabecera.append(th);
  }
  tabla.append(cabecera);

  for (const id of juego.orden) {
    const fila = nodo('tr');
    const quien = nodo('th', 'quien-fila', acciones.nombreDe(id) + (id === estado.yo ? ' (tú)' : ''));
    fila.append(quien);
    for (const s of juego.catalogo.simbolos) {
      const td = nodo('td');
      td.append(celdaSaber(saber[id]?.[s.id]));
      fila.append(td);
    }
    tabla.append(fila);
  }

  const caja = nodo('div', 'tabla-envoltorio');
  caja.append(tabla);
  return caja;
}

function listaPersonajes(estado, acciones) {
  const juego = estado.juego;
  const lista = nodo('div', 'personajes');

  for (const p of juego.catalogo.personajes) {
    const mia = marcas[p.id];
    const enMiMano = (juego.cartas ?? []).includes(p.id);
    const esElCriminal = juego.criminal === p.id;

    const fila = nodo('div', 'personaje'
      + (mia === 'descartado' || enMiMano ? ' tachado' : '')
      + (esElCriminal ? ' destapado' : ''));

    const toca = nodo('button', 'personaje-cara');
    toca.type = 'button';
    const simbolos = nodo('span', 'carta-simbolos');
    for (const s of p.simbolos) simbolos.append(chipSimbolo(simboloDe(juego, s)));
    toca.append(simbolos);
    toca.append(nodo('span', 'personaje-nombre', p.nombre));

    let etiqueta = null;
    if (esElCriminal) etiqueta = 'el criminal';
    else if (enMiMano) etiqueta = 'la tienes tú';
    else if (mia === 'criminal') etiqueta = 'sospechoso';
    else if (mia === 'descartado') etiqueta = 'descartado';
    else if (mia) etiqueta = acciones.nombreDe(mia);
    if (etiqueta) toca.append(nodo('span', 'personaje-marca', etiqueta));

    toca.addEventListener('click', () => {
      personajeAbierto = personajeAbierto === p.id ? null : p.id;
      acciones.repintar();
    });
    fila.append(toca);

    if (personajeAbierto === p.id && !enMiMano) {
      const botonera = nodo('div', 'marcas');
      const opcion = (texto, valor, clase) => {
        const b = boton(`marca${clase ? ` ${clase}` : ''}${mia === valor ? ' elegida' : ''}`, texto, () => {
          marcar(p.id, mia === valor ? null : valor);
          personajeAbierto = null;
          acciones.repintar();
        });
        botonera.append(b);
      };
      opcion('✕', 'descartado', 'descartar');
      for (const id of juego.orden) {
        if (id === estado.yo) continue;
        opcion(acciones.nombreDe(id), id);
      }
      opcion('🔍 criminal', 'criminal', 'sospechar');
      fila.append(botonera);
    }

    lista.append(fila);
  }
  return lista;
}

function lineaRegistro(estado, entrada, acciones) {
  const juego = estado.juego;
  const quien = acciones.nombreDe(entrada.quien);
  const linea = nodo('div', 'apunte');
  linea.append(nodo('span', 'apunte-n', String(entrada.n)));

  const texto = nodo('span', 'apunte-texto');
  if (entrada.tipo === 'quien') {
    const s = simboloDe(juego, entrada.simbolo);
    texto.append(nodo('span', null, `${quien} pregunta por ${s.icono} ${s.nombre}: `));
    texto.append(nodo('strong', null, entrada.respuesta.length
      ? enumerar(entrada.respuesta.map((id) => acciones.nombreDe(id)))
      : 'nadie'));
  } else if (entrada.tipo === 'cuantos') {
    const s = simboloDe(juego, entrada.simbolo);
    texto.append(nodo('span', null,
      `${quien} pregunta a ${acciones.nombreDe(entrada.aQuien)} por ${s.icono} ${s.nombre}: `));
    texto.append(nodo('strong', null, String(entrada.respuesta)));
  } else if (entrada.tipo === 'acusa') {
    texto.append(nodo('span', null, `${quien} acusa a ${personajeDe(juego, entrada.personaje).nombre}: `));
    texto.append(nodo('strong', entrada.acierta ? 'bien' : 'mal', entrada.acierta ? 'acierta' : 'falla'));
  } else {
    texto.append(nodo('span', null, `${quien} pasa turno`));
  }
  linea.append(texto);
  return linea;
}

function abrirHoja(acciones) {
  hojaAbierta = true;
  document.body.classList.add('con-hoja');
  acciones.repintar();
}

function cerrarHoja(acciones) {
  hojaAbierta = false;
  personajeAbierto = null;
  document.body.classList.remove('con-hoja');
  acciones.repintar();
}

function hojaDeIndicios(estado, acciones) {
  const juego = estado.juego;
  const hoja = nodo('div', 'hoja');

  const cabecera = nodo('header', 'hoja-cabecera');
  const titulos = nodo('div');
  titulos.append(nodo('p', 'etiqueta', `Mano ${juego.mano}`));
  titulos.append(nodo('p', 'hoja-titulo', 'Hoja de indicios'));
  cabecera.append(titulos);
  cabecera.append(boton('boton pequeno', 'Cerrar', () => cerrarHoja(acciones)));
  hoja.append(cabecera);

  hoja.append(tarjeta(
    nodo('h2', 'titulo-seccion', 'Lo que se ha dicho'),
    nodo('p', 'pista', 'Se apunta solo: número exacto si lo han preguntado, 1+ si levantó la mano, 0 si no.'),
    tablaRecuentos(estado, acciones),
  ));

  hoja.append(tarjeta(
    nodo('h2', 'titulo-seccion', 'Los trece'),
    nodo('p', 'pista', 'Toca un personaje para tacharlo, apuntar quién lo tiene o marcarlo como sospechoso.'),
    listaPersonajes(estado, acciones),
  ));

  if (juego.registro.length) {
    const apuntes = nodo('div', 'apuntes');
    for (const entrada of [...juego.registro].reverse()) {
      apuntes.append(lineaRegistro(estado, entrada, acciones));
    }
    hoja.append(tarjeta(nodo('h2', 'titulo-seccion', 'Turno a turno'), apuntes));
  }

  hoja.append(boton('boton grande', 'Cerrar la hoja', () => cerrarHoja(acciones)));
  return hoja;
}

// ---------------------------------------------------------------- acciones

function panelAcciones(estado, acciones) {
  const juego = estado.juego;
  const caja = nodo('div', 'tarjeta');

  if (!abierta) {
    caja.append(nodo('h2', 'titulo-seccion', 'Te toca: una sola cosa'));
    const fila = nodo('div', 'acciones-juego');
    fila.append(boton('boton principal', '¿Quién tiene…?', () => { abierta = 'quien'; acciones.repintar(); }));
    fila.append(boton('boton', '¿Cuántos tienes…?', () => { abierta = 'cuantos'; aQuien = null; acciones.repintar(); }));
    fila.append(boton('boton peligro', 'Acusar', () => { abierta = 'acusar'; acciones.repintar(); }));
    caja.append(fila);
    return caja;
  }

  const volver = boton('boton fantasma', 'Volver', () => { abierta = null; aQuien = null; acciones.repintar(); });

  if (abierta === 'quien') {
    caja.append(nodo('h2', 'titulo-seccion', '¿Quién tiene este símbolo?'));
    caja.append(nodo('p', 'pista', 'Levantan la mano todos los que tengan al menos uno. No dicen cuántos.'));
    caja.append(rejillaSimbolos(juego, (s) => acciones.enviar({ tipo: 'quienTiene', simbolo: s.id })), volver);
    return caja;
  }

  if (abierta === 'cuantos') {
    if (!aQuien) {
      caja.append(nodo('h2', 'titulo-seccion', '¿A quién se lo preguntas?'));
      const fila = nodo('div', 'tira-jugadores');
      for (const id of juego.orden) {
        if (id === estado.yo) continue;
        fila.append(boton('chip-jugador pulsable', acciones.nombreDe(id), () => {
          aQuien = id;
          acciones.repintar();
        }));
      }
      caja.append(fila, volver);
      return caja;
    }
    caja.append(nodo('h2', 'titulo-seccion', `¿Cuántos tiene ${acciones.nombreDe(aQuien)}?`));
    caja.append(nodo('p', 'pista', 'Tiene que decir el número exacto.'));
    caja.append(rejillaSimbolos(juego, (s) => acciones.enviar({
      tipo: 'cuantosTiene', jugador: aQuien, simbolo: s.id,
    })), volver);
    return caja;
  }

  // Acusar: dos toques, que acertar gana la mano y fallar te deja fuera.
  caja.append(nodo('h2', 'titulo-seccion', '¿Quién es el criminal?'));
  caja.append(nodo('p', 'pista', 'Si aciertas ganas la mano. Si fallas te quedas fuera, aunque tus cartas sigan contestando.'));
  const lista = nodo('div', 'personajes');
  for (const p of juego.catalogo.personajes) {
    if ((juego.cartas ?? []).includes(p.id)) continue; // los tuyos no pueden ser
    const fila = nodo('div', 'personaje');
    let armado = false;
    const b = nodo('button', 'personaje-cara');
    b.type = 'button';
    const simbolos = nodo('span', 'carta-simbolos');
    for (const s of p.simbolos) simbolos.append(chipSimbolo(simboloDe(juego, s)));
    b.append(simbolos);
    b.append(nodo('span', 'personaje-nombre', p.nombre));
    const confirma = nodo('span', 'personaje-marca', '');
    b.append(confirma);
    b.addEventListener('click', () => {
      if (!armado) {
        armado = true;
        confirma.textContent = 'toca otra vez';
        fila.classList.add('armado');
        setTimeout(() => {
          armado = false;
          confirma.textContent = '';
          fila.classList.remove('armado');
        }, 4000);
        return;
      }
      acciones.enviar({ tipo: 'acusar', personaje: p.id });
    });
    fila.append(b);
    lista.append(fila);
  }
  caja.append(lista, volver);
  return caja;
}

// ----------------------------------------------------------------- jugando

function montarJugando(contenedor, estado, acciones) {
  const juego = estado.juego;
  const partes = [];

  const cabecera = nodo('div', 'tarjeta cabecera-turno');
  cabecera.append(nodo('p', 'ronda', `Mano ${juego.mano}`));
  cabecera.append(nodo('p', 'rol', `${juego.cartas.length || 0} cartas`
    + (juego.modo === 'expertos' ? ' · expertos' : ' en tu mano')));
  partes.push(cabecera);

  const turno = nodo('div', `banner ${juego.meToca ? 'banner-turno' : 'banner-espera'}`);
  if (juego.estoyFuera) {
    turno.className = 'banner banner-fallo';
    turno.append(nodo('strong', null, 'Estás fuera de la mano'));
    turno.append(nodo('span', null, 'Sigues contestando con tus cartas, pero ya no juegas turnos.'));
  } else if (juego.meToca) {
    turno.append(nodo('strong', null, '🔍 Te toca a ti'));
  } else {
    turno.append(nodo('strong', null, `Juega ${acciones.nombreDe(juego.turnoDe)}`));
  }
  partes.push(turno);

  if (juego.enLaMano) {
    const expertos = juego.modo === 'expertos';
    const mano = nodo('div', 'mano-cartas');
    juego.cartas.forEach((id, i) => {
      const muda = expertos && i === juego.cartas.length - 1;
      mano.append(carta(juego, id, muda ? 'muda' : '', muda ? 'no cuenta' : ''));
    });
    const piezas = [nodo('h2', 'titulo-seccion', 'Tus cartas'), mano];
    if (expertos) {
      piezas.push(nodo('p', 'pista',
        'La última no cuenta cuando contestas. Al empezar tu turno, la primera se va al final.'));
    }
    partes.push(tarjeta(...piezas));
  } else {
    partes.push(tarjeta(nodo('p', 'pista', 'Esta mano la ves desde fuera: entras en la siguiente.')));
  }

  if (juego.criminal && juego.estoyFuera) {
    const sabes = nodo('div', 'banner banner-espera');
    sabes.append(nodo('strong', null, `Viste la carta: ${personajeDe(juego, juego.criminal).nombre}`));
    partes.push(sabes);
  }

  if (juego.meToca) partes.push(panelAcciones(estado, acciones));

  partes.push(boton('boton grande', '📋 Hoja de indicios', () => abrirHoja(acciones)));

  if (juego.registro.length) {
    const ultimos = nodo('div', 'apuntes');
    for (const entrada of [...juego.registro].slice(-3).reverse()) {
      ultimos.append(lineaRegistro(estado, entrada, acciones));
    }
    partes.push(tarjeta(nodo('h2', 'titulo-seccion', 'Lo último'), ultimos));
  }

  const fuera = new Set(juego.fuera);
  partes.push(panelJugadoresCompacto(estado, (j) => {
    if (fuera.has(j.id)) return { clase: 'ausente', nota: 'fuera' };
    if (j.id === juego.turnoDe) return { clase: 'turno', nota: 'juega' };
    return {};
  }));

  if (estado.soyAnfitrion) {
    const controles = nodo('div', 'controles-anfitrion');
    controles.append(boton('boton pequeno', 'Pasar turno', () => acciones.enviar({ tipo: 'pasarTurno' })));
    let armado = false;
    const fin = boton('boton pequeno peligro', 'Terminar partida', () => {
      if (!armado) {
        armado = true;
        fin.textContent = 'Pulsa otra vez';
        setTimeout(() => { armado = false; fin.textContent = 'Terminar partida'; }, 4000);
        return;
      }
      acciones.enviar({ tipo: 'terminarPartida' });
    });
    controles.append(fin);
    partes.push(controles);
  }

  if (hojaAbierta) partes.push(hojaDeIndicios(estado, acciones));

  contenedor.replaceChildren(...partes.filter(Boolean));
}

// ------------------------------------------------------------------- final

function montarFinal(contenedor, estado, acciones) {
  const juego = estado.juego;
  const r = juego.resultados;
  const partes = [];

  const titulo = nodo('div', 'titulo-pantalla');
  titulo.append(nodo('h1', null, `Mano ${juego.mano}`));
  partes.push(titulo);

  if (juego.anulada) {
    partes.push(nodo('p', 'aviso', r?.motivo === 'sevaalguien'
      ? 'Alguien ha abandonado la sala y sus cartas se han ido con él: esta mano no vale.'
      : 'El anfitrión ha cortado la partida.'));
  } else if (r?.ganador) {
    const gana = nodo('div', 'banner banner-ganador');
    gana.append(nodo('strong', null, `🏆 Gana ${acciones.nombreDe(r.ganador)}`));
    gana.append(nodo('span', null, r.motivo === 'acierto'
      ? 'Acusó bien.'
      : 'Los demás fallaron su acusación.'));
    partes.push(gana);
  } else if (r?.motivo === 'nadie') {
    partes.push(nodo('p', 'aviso', 'Todos habéis fallado la acusación: el criminal se va de rositas.'));
  }

  if (r?.criminal) {
    const caja = nodo('div', 'tarjeta tema-secreto');
    caja.append(nodo('p', 'etiqueta', 'El criminal era'));
    caja.append(carta(juego, r.criminal, 'destapada'));
    partes.push(caja);
  }

  if (r?.manos) {
    const manos = nodo('div', 'manos-finales');
    for (const id of juego.orden) {
      const bloque = nodo('div', 'mano-jugador');
      bloque.append(nodo('p', 'rol', acciones.nombreDe(id) + (id === estado.yo ? ' (tú)' : '')));
      const fila = nodo('div', 'mano-cartas');
      for (const c of r.manos[id] ?? []) fila.append(carta(juego, c));
      bloque.append(fila);
      manos.append(bloque);
    }
    partes.push(tarjeta(nodo('h2', 'titulo-seccion', 'Quién tenía qué'), manos));
  }

  const lista = nodo('ul', 'jugadores marcador');
  const orden = [...estado.jugadores].sort((a, b) => b.puntos - a.puntos);
  orden.forEach((j, i) => {
    const li = nodo('li', j.id === r?.ganador ? 'primero' : '');
    li.append(nodo('span', 'medalla', j.id === r?.ganador ? '\u{1F3C6}' : `${i + 1}.º`));
    const bloque = nodo('div', 'quien-bloque');
    bloque.append(nodo('span', 'nombre-jugador', j.nombre + (j.id === estado.yo ? ' (tú)' : '')));
    bloque.append(nodo('span', 'rol', j.esAnfitrion ? 'Anfitrión' : 'Invitado'));
    li.append(bloque);
    li.append(nodo('span', 'total', String(j.puntos)));
    lista.append(li);
  });
  partes.push(tarjeta(nodo('h2', 'titulo-seccion', 'Manos ganadas'), lista));

  if (estado.soyAnfitrion) {
    partes.push(boton('boton principal grande', 'Otra mano', () => acciones.enviar({ tipo: 'siguienteMano' })));
    partes.push(boton('boton fantasma', 'Volver al lobby', () => acciones.volverAlLobby()));
  } else {
    partes.push(nodo('p', 'pista', 'Esperando a que el anfitrión reparta otra mano...'));
  }

  contenedor.replaceChildren(...partes.filter(Boolean));
}

// ------------------------------------------------------------------ público

function pintar(contenedor, estado, acciones) {
  const juego = estado.juego;
  if (!juego) return;
  cargarMarcas(estado);

  if (juego.fase === 'final') {
    hojaAbierta = false;
    document.body.classList.remove('con-hoja');
    montarFinal(contenedor, estado, acciones);
  } else {
    if (!juego.meToca) { abierta = null; aQuien = null; }
    montarJugando(contenedor, estado, acciones);
  }
  montaje = { fase: juego.fase };
}

export default { pintar, reiniciar };
