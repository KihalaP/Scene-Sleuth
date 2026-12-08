const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** Opaque, unguessable id (≈103 bits). Never derived from game content. */
export function newId(length = 20): string {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  let id = '';
  for (const b of bytes) id += ALPHABET[b % ALPHABET.length];
  return id;
}
