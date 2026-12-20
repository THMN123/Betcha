/**
 * Secrets in a room where every message reaches every phone.
 *
 * The game's messages go over a broadcast channel, so anything sent in the clear could be read by any
 * phone in the room. Each phone has its own key pair (P-256, kept on the phone). The host's phone and a
 * player's phone work out a shared AES key (ECDH) that nobody else can, and the host seals that player's
 * secrets (their role, the Mafia's picks, the Detective's findings) with it. Players seal their night
 * picks the same way, for the host's phone alone.
 *
 * The host's phone runs the game, so it knows every role: the screen never shows them, but the host is
 * on their honour.
 */

export interface Box {
  iv: string;
  ct: string;
}

export interface KeyPair {
  priv: CryptoKey;
  pub: JsonWebKey;
}

const KEY_STORE = 'betcha_mafia_keys';
const ALGO = { name: 'ECDH', namedCurve: 'P-256' } as const;

export function sealingAvailable(): boolean {
  return typeof crypto !== 'undefined' && Boolean(crypto.subtle) && typeof TextEncoder !== 'undefined';
}

let pairPromise: Promise<KeyPair | null> | null = null;

/** This phone's key pair, made once and kept (so a reload still opens its secrets). */
export function myKeys(): Promise<KeyPair | null> {
  if (!pairPromise) pairPromise = loadOrMake().catch(() => null);
  return pairPromise;
}

async function loadOrMake(): Promise<KeyPair | null> {
  if (!sealingAvailable()) return null;
  try {
    const saved = JSON.parse(localStorage.getItem(KEY_STORE) || 'null') as { priv: JsonWebKey; pub: JsonWebKey } | null;
    if (saved?.priv && saved.pub) {
      const priv = await crypto.subtle.importKey('jwk', saved.priv, ALGO, true, ['deriveKey']);
      return { priv, pub: saved.pub };
    }
  } catch {
    /* nothing saved, or unreadable: make a new pair */
  }
  const pair = await crypto.subtle.generateKey(ALGO, true, ['deriveKey']);
  const pub = await crypto.subtle.exportKey('jwk', pair.publicKey);
  const priv = await crypto.subtle.exportKey('jwk', pair.privateKey);
  try {
    localStorage.setItem(KEY_STORE, JSON.stringify({ priv, pub }));
  } catch {
    /* storage unavailable: the pair lasts this session */
  }
  return { priv: pair.privateKey, pub: { kty: pub.kty, crv: pub.crv, x: pub.x, y: pub.y } };
}

const shared = new Map<string, Promise<CryptoKey | null>>();

/** The AES key this phone shares with the owner of `theirs`. */
export function sharedKey(mine: KeyPair, theirs: JsonWebKey): Promise<CryptoKey | null> {
  const id = `${mine.pub.x}|${theirs.x}|${theirs.y}`;
  let k = shared.get(id);
  if (!k) {
    k = (async () => {
      const pub = await crypto.subtle.importKey('jwk', { kty: theirs.kty, crv: theirs.crv, x: theirs.x, y: theirs.y }, ALGO, false, []);
      return crypto.subtle.deriveKey({ name: 'ECDH', public: pub }, mine.priv, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    })().catch(() => null);
    shared.set(id, k);
  }
  return k;
}

function b64(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function unb64(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function seal(key: CryptoKey, value: unknown): Promise<Box> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new TextEncoder().encode(JSON.stringify(value));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data));
  return { iv: b64(iv), ct: b64(ct) };
}

export async function open<T>(key: CryptoKey, box: Box): Promise<T | null> {
  try {
    const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv) }, key, unb64(box.ct));
    return JSON.parse(new TextDecoder().decode(data)) as T;
  } catch {
    return null;
  }
}
