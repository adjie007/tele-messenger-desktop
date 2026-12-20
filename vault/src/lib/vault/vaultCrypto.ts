export const PIN_ITERATIONS = 200000;
const SALT_BYTES = 16;
const IV_BYTES = 12;

export type PinRecord = {hash: Uint8Array, salt: Uint8Array, iterations: number};

const encoder = new TextEncoder();

export function constantTimeEqual(a: Uint8Array, b: Uint8Array) {
  if(a.length !== b.length) return false;
  let diff = 0;
  for(let i = 0; i < a.length; ++i) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function derive(pin: string, salt: Uint8Array, iterations: number) {
  const base = await crypto.subtle.importKey('raw', encoder.encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations}, base, 256);
  return new Uint8Array(bits);
}

export async function hashPin(pin: string, salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES))): Promise<PinRecord> {
  return {hash: await derive(pin, salt, PIN_ITERATIONS), salt, iterations: PIN_ITERATIONS};
}

export async function verifyPin(pin: string, record: PinRecord) {
  return constantTimeEqual(await derive(pin, record.salt, record.iterations), record.hash);
}

export function generateDataKey() {
  return crypto.getRandomValues(new Uint8Array(32));
}

const importAes = (key: Uint8Array) => crypto.subtle.importKey('raw', key as BufferSource, 'AES-GCM', false, ['encrypt', 'decrypt']);

export async function encryptJson(key: Uint8Array, value: unknown) {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const data = new Uint8Array(await crypto.subtle.encrypt({name: 'AES-GCM', iv}, await importAes(key), encoder.encode(JSON.stringify(value))));
  const out = new Uint8Array(IV_BYTES + data.length);
  out.set(iv);
  out.set(data, IV_BYTES);
  return out;
}

export async function decryptJson<T>(key: Uint8Array, blob: Uint8Array): Promise<T> {
  try {
    if(blob.length <= IV_BYTES) throw new Error('short');
    const plain = await crypto.subtle.decrypt({name: 'AES-GCM', iv: blob.slice(0, IV_BYTES)}, await importAes(key), blob.slice(IV_BYTES));
    return JSON.parse(new TextDecoder().decode(plain));
  } catch{
    throw new Error('VAULT_CORRUPT');
  }
}
