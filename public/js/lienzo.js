// Lienzo de dibujo a dedo para el móvil.
//
// Los dibujos no se guardan como imagen sino como lista de trazos con las
// coordenadas en 0..1. Pesan unos pocos kilobytes, se ven nítidos en cualquier
// pantalla y deshacer es quitar el último de la lista.

import { nodo } from './ui.js';

export const COLORES = [
  '#1b1b1b', '#7a7a7a', '#ffffff', '#e23b3b',
  '#f08a24', '#f5cf3d', '#54b45a', '#2aa79b',
  '#3b7ddd', '#8b5cf6', '#ec6ba8', '#8b5a2b',
];

export const GROSORES = [0.006, 0.014, 0.03, 0.065];

// Colores con los que se reparte a los jugadores cuando cada uno pinta de un
// color distinto: el blanco se queda fuera, que el fondo tambien es blanco.
export const COLORES_JUGADOR = [0, 3, 8, 6, 4, 9, 7, 10, 11, 5];
const FONDO = '#ffffff';

// Dibuja unos trazos en un canvas ya dimensionado.
export function pintarTrazos(canvas, trazos) {
  const ctx = canvas.getContext('2d');
  const lado = canvas.width;
  ctx.fillStyle = FONDO;
  ctx.fillRect(0, 0, lado, lado);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const trazo of trazos ?? []) {
    const puntos = trazo.p ?? [];
    if (puntos.length < 2) continue;
    ctx.strokeStyle = COLORES[trazo.c] ?? COLORES[0];
    ctx.lineWidth = Math.max(1, (GROSORES[trazo.w] ?? GROSORES[1]) * lado);
    ctx.beginPath();
    ctx.moveTo(puntos[0] * lado, puntos[1] * lado);
    if (puntos.length === 2) ctx.lineTo(puntos[0] * lado + 0.01, puntos[1] * lado);
    for (let i = 2; i < puntos.length; i += 2) ctx.lineTo(puntos[i] * lado, puntos[i + 1] * lado);
    ctx.stroke();
  }
}

// Canvas de solo lectura, para enseñar un dibujo hecho.
export function vistaDibujo(trazos) {
  const caja = nodo('div', 'lienzo-vista');
  const canvas = document.createElement('canvas');
  caja.append(canvas);

  const ajustar = () => {
    const lado = Math.max(1, Math.round(caja.clientWidth * (window.devicePixelRatio || 1)));
    if (canvas.width === lado) return;
    canvas.width = lado;
    canvas.height = lado;
    pintarTrazos(canvas, trazos);
  };

  requestAnimationFrame(ajustar);
  new ResizeObserver(ajustar).observe(caja);
  return caja;
}

// Lienzo con el que se puede dibujar.
//
//   trazosFondo  lo que ya hay pintado debajo y no se toca (los trazos de los
//                demas en Fake Artist NY)
//   soloUno      solo deja hacer un trazo: al levantar el dedo se acabo
//   colorFijo    el jugador no elige color, se le ha asignado uno
//   grosorFijo   igual con el grosor
//   sinHerramientas  ni paleta ni deshacer: para cuando no da tiempo ni a
//                pensar, como en Picto Rush
export function crearLienzo({
  trazosIniciales, trazosFondo, soloUno, colorFijo, grosorFijo, sinHerramientas,
  alCambiar,
} = {}) {
  let trazos = Array.isArray(trazosIniciales) ? trazosIniciales.map((t) => ({ ...t, p: [...t.p] })) : [];
  const fondo = Array.isArray(trazosFondo) ? trazosFondo : [];
  let color = colorFijo ?? 0;
  let grosor = grosorFijo ?? 1;
  let trazando = null;

  const caja = nodo('div', 'lienzo');
  const marco = nodo('div', 'lienzo-vista');
  const canvas = document.createElement('canvas');
  marco.append(canvas);
  caja.append(marco);

  const repintar = () => pintarTrazos(canvas, [...fondo, ...trazos]);

  const ajustar = () => {
    const lado = Math.max(1, Math.round(marco.clientWidth * (window.devicePixelRatio || 1)));
    if (canvas.width === lado) return;
    canvas.width = lado;
    canvas.height = lado;
    repintar();
  };

  // --------------------------------------------------------------- dibujar

  const puntoDe = (e) => {
    const r = canvas.getBoundingClientRect();
    return [
      Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)),
      Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)),
    ];
  };

  const redondea = (v) => Math.round(v * 1000) / 1000;

  canvas.addEventListener('pointerdown', (e) => {
    if (soloUno && trazos.length >= 1) return; // ya has hecho tu raya
    e.preventDefault();
    try { canvas.setPointerCapture(e.pointerId); } catch { /* el navegador no siempre deja */ }
    const [x, y] = puntoDe(e);
    trazando = { c: color, w: grosor, p: [redondea(x), redondea(y)] };
    trazos.push(trazando);
    repintar();
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!trazando) return;
    e.preventDefault();
    const [x, y] = puntoDe(e);
    const p = trazando.p;
    // Se tiran los puntos casi pegados: menos peso y la línea queda igual.
    const dx = x - p[p.length - 2];
    const dy = y - p[p.length - 1];
    if (dx * dx + dy * dy < 0.00002) return;
    p.push(redondea(x), redondea(y));
    repintar();
  });

  const soltar = () => {
    if (!trazando) return;
    trazando = null;
    alCambiar?.(trazos);
  };
  canvas.addEventListener('pointerup', soltar);
  canvas.addEventListener('pointercancel', soltar);
  canvas.addEventListener('pointerleave', soltar);

  // ------------------------------------------------------------ herramientas

  const paleta = nodo('div', 'paleta');
  const botonesColor = colorFijo != null ? [] : COLORES.map((c, i) => {
    const b = nodo('button', 'color' + (i === color ? ' elegido' : ''));
    b.type = 'button';
    b.style.background = c;
    b.title = 'Color';
    b.addEventListener('click', () => {
      color = i;
      for (const otro of botonesColor) otro.classList.remove('elegido');
      b.classList.add('elegido');
    });
    paleta.append(b);
    return b;
  });

  const barra = nodo('div', 'herramientas');
  const botonesGrosor = grosorFijo != null ? [] : GROSORES.map((g, i) => {
    const b = nodo('button', 'grosor' + (i === grosor ? ' elegido' : ''));
    b.type = 'button';
    b.title = 'Grosor';
    const punto = nodo('span');
    punto.style.width = `${6 + i * 6}px`;
    punto.style.height = `${6 + i * 6}px`;
    b.append(punto);
    b.addEventListener('click', () => {
      grosor = i;
      for (const otro of botonesGrosor) otro.classList.remove('elegido');
      b.classList.add('elegido');
    });
    barra.append(b);
    return b;
  });

  const deshacer = nodo('button', 'boton pequeno', soloUno ? 'Borrar y repetir' : 'Deshacer');
  deshacer.type = 'button';
  deshacer.addEventListener('click', () => {
    trazos.pop();
    repintar();
    alCambiar?.(trazos);
  });

  const limpiar = nodo('button', 'boton pequeno peligro', 'Borrar todo');
  limpiar.type = 'button';
  let armado = false;
  limpiar.addEventListener('click', () => {
    if (!armado) {
      armado = true;
      limpiar.textContent = 'Pulsa otra vez';
      setTimeout(() => { armado = false; limpiar.textContent = 'Borrar todo'; }, 3000);
      return;
    }
    armado = false;
    limpiar.textContent = 'Borrar todo';
    trazos = [];
    repintar();
    alCambiar?.(trazos);
  });

  // Con un solo trazo, "borrar todo" y "deshacer" son lo mismo.
  if (!sinHerramientas) {
    barra.append(deshacer);
    if (!soloUno) barra.append(limpiar);
    if (colorFijo == null) caja.append(paleta);
    caja.append(barra);
  }

  requestAnimationFrame(ajustar);
  const observador = new ResizeObserver(ajustar);
  observador.observe(marco);

  return {
    caja,
    obtenerTrazos: () => trazos,
    hayAlgo: () => trazos.length > 0,
    // Vaciar el lienzo sin volver a montarlo, para encadenar dibujos.
    vaciar() {
      trazos = [];
      trazando = null;
      repintar();
    },
    bloquear(si) {
      canvas.style.pointerEvents = si ? 'none' : '';
      for (const b of [...botonesColor, ...botonesGrosor, deshacer, limpiar]) b.disabled = si;
    },
  };
}
