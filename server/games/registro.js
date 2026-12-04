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
//   alSalirJugador(estado, jugadorId, api)   [opcional]
//   bot(estado, jugadorId, api)   [opcional] una jugada legal, o varias en
//                                 un array, o null si no le toca mover
//   puntuaciones(estado) -> { jugadorId: puntos }
//   reglas            [opcional] fichero markdown con las reglas del juego
//   coleccion         [opcional] 'rapidos' (por defecto) o 'cartas'
//
// api = { jugadores(), jugadoresConectados(), esAnfitrion(id) }
// Los jugadores que son bots llevan `bot: true`.
//
// Dos cosas que da por supuestas la sala:
//   - el estado tiene una `fase`, y vale 'final' cuando la partida ha
//     terminado (la sala lo mira para no cortar una partida ya acabada);
//   - alSalirJugador se llama cuando alguien abandona la sala a mitad de
//     partida, para que el juego siga sin el en vez de quedarse esperandole.

import tr3s from './tr3s/index.js';
import mentevacuna from './mentevacuna/index.js';
import interferencias from './interferencias/index.js';
import unanimo from './unanimo/index.js';
import farsante from './farsante/index.js';
import justone from './justone/index.js';
import sherlock from './sherlock/index.js';
import twins from './twins/index.js';
import pescao from './pescao/index.js';
import numerama from './numerama/index.js';
import pictorush from './pictorush/index.js';

const JUEGOS = [
  tr3s, mentevacuna, interferencias, unanimo, farsante, justone, pescao,
  numerama, pictorush,
  sherlock, twins,
];

// Juegos previstos que todavia no estan implementados. Aparecen en el lobby
// en gris para que se vea por donde va la cosa.
export const PROXIMAMENTE = [];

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
      coleccion: j.coleccion ?? 'rapidos',
      configPorDefecto: j.configPorDefecto,
      disponible: true,
      reglas: Boolean(j.reglas),
    })),
    ...PROXIMAMENTE.map((j) => ({ ...j, disponible: false })),
  ];
}
