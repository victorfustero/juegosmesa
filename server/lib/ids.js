import crypto from 'node:crypto';

// Sin vocales ni caracteres confundibles: evita codigos impronunciables y erratas.
const ALFABETO_SALA = 'BCDFGHJKLMNPQRSTVWXYZ23456789';

export function codigoSala(longitud = 4) {
  let salida = '';
  const bytes = crypto.randomBytes(longitud);
  for (let i = 0; i < longitud; i++) salida += ALFABETO_SALA[bytes[i] % ALFABETO_SALA.length];
  return salida;
}

export function idAleatorio() {
  return crypto.randomUUID();
}
