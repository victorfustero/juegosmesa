// Los bots: jugadores de mentira para cuando faltan manos.
//
// No piensan nada. Cada juego dice que jugadas son legales en cada momento y
// el bot elige una al azar; cuando hay que escribir algo, escribe una palabra
// cualquiera. Sirven para probar el interfaz y para completar una mesa corta,
// no para echar una partida de verdad.

const NOMBRES = [
  'Chispa', 'Tuerca', 'Chatarra', 'Hojalata', 'Tostadora', 'Clavija',
  'Remache', 'Muelle', 'Pilas', 'Cacharro', 'Latón', 'Perno',
];

// El vocabulario entero de un bot. Son palabras corrientes para que lo que
// escriba parezca una respuesta y no un error.
const TONTERIAS = [
  'queso', 'farola', 'pingüino', 'calcetín', 'melón', 'trompeta', 'escoba',
  'buzón', 'alcachofa', 'semáforo', 'pulpo', 'cremallera', 'bombilla',
  'tortilla', 'cacahuete', 'paraguas', 'sardina', 'almohada', 'tobillo',
  'mermelada', 'canica', 'pestaña', 'cucaracha', 'taburete', 'nube',
  'chancla', 'ombligo', 'persiana', 'gamba', 'tenedor', 'ladrillo', 'pepino',
  'bigote', 'caracol', 'flan', 'zapatilla', 'grifo', 'sombrilla', 'tiza',
  'morcilla', 'cartera', 'hormiga', 'rodilla', 'bufanda', 'churro', 'cometa',
  'rana', 'tambor', 'maceta', 'anzuelo', 'cepillo', 'cuchara', 'pomada',
  'molino', 'cigarra', 'tarta', 'botón', 'manguera', 'serrín', 'avellana',
];

export const esBot = (jugador) => Boolean(jugador?.bot);

export function nombreLibre(usados) {
  const tomados = new Set(usados.map((n) => n.toLowerCase()));
  const libre = NOMBRES.find((n) => !tomados.has(n.toLowerCase()));
  if (libre) return libre;
  for (let i = 2; i < 50; i += 1) {
    const intento = `${NOMBRES[(i - 2) % NOMBRES.length]} ${i}`;
    if (!tomados.has(intento.toLowerCase())) return intento;
  }
  return 'Bot';
}

export const alAzar = (lista) => (lista.length
  ? lista[Math.floor(Math.random() * lista.length)]
  : null);

export const unaTonteria = () => alAzar(TONTERIAS);

// Varias palabras distintas de una tacada, para los juegos que piden listas.
export function tonterias(cuantas) {
  const bolsa = [...TONTERIAS];
  const sacadas = [];
  while (sacadas.length < cuantas && bolsa.length) {
    sacadas.push(bolsa.splice(Math.floor(Math.random() * bolsa.length), 1)[0]);
  }
  return sacadas;
}

export const dado = (n) => Math.floor(Math.random() * n);

// Para decidir cosas tipo "¿se planta o sigue?".
export const aVeces = (probabilidad) => Math.random() < probabilidad;

// Un garabato de dos o tres rayas, en el formato que guarda el lienzo:
// coordenadas en 0..1 y nada mas.
export function garabato() {
  const trazos = [];
  const cuantos = 1 + dado(3);
  for (let t = 0; t < cuantos; t += 1) {
    const puntos = [];
    let x = 0.15 + Math.random() * 0.7;
    let y = 0.15 + Math.random() * 0.7;
    const largo = 3 + dado(6);
    for (let i = 0; i < largo; i += 1) {
      puntos.push(Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000);
      x = Math.min(0.95, Math.max(0.05, x + (Math.random() - 0.5) * 0.35));
      y = Math.min(0.95, Math.max(0.05, y + (Math.random() - 0.5) * 0.35));
    }
    trazos.push({ c: 0, w: 1, p: puntos });
  }
  return trazos;
}

// Un solo trazo, para Fake Artist NY, que solo deja pintar una raya por turno.
export function unaRaya() {
  return garabato().slice(0, 1);
}
