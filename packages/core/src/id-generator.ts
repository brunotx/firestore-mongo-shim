/**
 * Default id generator used by `.add()`.
 *
 * Mirrors Firestore's auto-id: 20-character random string from a
 * URL-safe base62 alphabet. Statistically unique enough for any
 * realistic workload, and a string so it round-trips cleanly as
 * MongoDB's `_id`.
 */

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

export function generateId(length = 20): string {
  let id = '';
  const bytes = randomBytes(length);
  for (let i = 0; i < length; i++) {
    id += ALPHABET[bytes[i]! % ALPHABET.length];
  }
  return id;
}

function randomBytes(n: number): Uint8Array {
  const arr = new Uint8Array(n);
  // Node 18+ exposes globalThis.crypto.getRandomValues
  globalThis.crypto.getRandomValues(arr);
  return arr;
}
