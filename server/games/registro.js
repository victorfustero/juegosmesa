// Registro de juegos de la plataforma.
// Para anadir un juego nuevo basta con crear su carpeta con un modulo que
// exporte la misma interfaz que tr3s e incluirlo en esta lista.
//
// Interfaz de un juego:
//   id, nombre, descripcion, minJugadores, maxJugadores, disponible
//   configPorDefecto, opcionesConfig[], normalizarConfig(config)
//   crear(jugadores, config) -> estado
//   accion(estado, jugadorId, accion, api)
//   tick(estado, api)
//   vencimiento(estado) -> timestamp | null
//   estadoPublico(estado, jugadorId, jugadores)
//   alEntrarJugador(estado, jugadorId)   [opcional]
//   puntuaciones(estado) -> { jugadorId: puntos }
//
// api = { jugadores(), esAnfitrion(id) }

import tr3s from './tr3s/index.js';

const JUEGOS = [tr3s];

// Juegos previstos que todavia no estan implementados. Aparecen en el lobby
// en gris para que se vea por donde va la cosa.
export const PROXIMAMENTE = [
  { id: 'mentevacuna', nombre: 'Mente Vacuna', descripcion: 'Responde a la pregunta igual que la mayoria del grupo.' },
  { id: 'unanimo', nombre: 'Unanimo', descripcion: 'Escribe palabras relacionadas con un tema y puntua por coincidir.' },
];

export const juegos = new Map(JUEGOS.map((j) => [j.id, j]));

export function obtenerJuego(id) {
  return juegos.get(id) ?? null;
}

export function catalogo() {
  return [
    ...JUEGOS.map((j) => ({
      id: j.id,
      nombre: j.nombre,
      descripcion: j.descripcion,
      minJugadores: j.minJugadores,
      maxJugadores: j.maxJugadores,
      opcionesConfig: j.opcionesConfig,
      configPorDefecto: j.configPorDefecto,
      disponible: true,
    })),
    ...PROXIMAMENTE.map((j) => ({ ...j, disponible: false })),
  ];
}
