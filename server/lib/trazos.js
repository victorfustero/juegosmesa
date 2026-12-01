// Los dibujos viajan como lista de trazos, no como imagenes: pesan mucho
// menos, se ven nitidos en cualquier pantalla y permiten deshacer.
//
// Cada trazo es { c: color, w: grosor, p: [x, y, x, y, ...] } con las
// coordenadas entre 0 y 1. Aqui se recorta lo que llega del movil, que nunca
// hay que fiarse de ello.

export const MAX_TRAZOS = 400;
export const MAX_PUNTOS = 1200;

export function limpiarTrazos(trazos, { maxTrazos = MAX_TRAZOS } = {}) {
  if (!Array.isArray(trazos)) return [];
  return trazos.slice(0, maxTrazos).map((t) => ({
    c: Math.max(0, Math.min(11, Math.round(Number(t?.c) || 0))),
    w: Math.max(0, Math.min(3, Math.round(Number(t?.w) || 0))),
    p: (Array.isArray(t?.p) ? t.p : [])
      .slice(0, MAX_PUNTOS)
      .map((v) => Math.max(0, Math.min(1, Math.round(Number(v) * 1000) / 1000 || 0))),
  })).filter((t) => t.p.length >= 2);
}

// Un solo trazo, que es lo que deja cada jugador por turno en Fake Artist NY.
export function limpiarUnTrazo(trazos) {
  return limpiarTrazos(trazos, { maxTrazos: 1 })[0] ?? null;
}
