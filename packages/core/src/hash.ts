/**
 * Zero-dependency deterministic hashing and ID utilities.
 */

const FNV_OFFSET_32 = 0x811c9dc5;
const FNV_PRIME_32 = 0x01000193;

/**
 * Computes a deterministic 32-bit FNV-1a hash over UTF-8 bytes of the input string.
 */
export function fnv1a32(input: string, seed: number = FNV_OFFSET_32): number {
  const bytes = encodeUtf8(input);
  let hash = seed >>> 0;
  for (let i = 0; i < bytes.length; i += 1) {
    hash ^= bytes[i] ?? 0;
    hash = Math.imul(hash, FNV_PRIME_32) >>> 0;
  }
  return hash >>> 0;
}

/**
 * Computes a deterministic 64-bit hex digest (16 lowercase hex chars) using dual-lane FNV-1a.
 */
export function fnv1aHex(input: string): string {
  const lane1 = fnv1a32(input, 0x811c9dc5);
  const lane2 = fnv1a32(`${input}\u0000lane2`, 0x050c5d1f);
  return `${lane1.toString(16).padStart(8, '0')}${lane2.toString(16).padStart(8, '0')}`;
}

/**
 * Computes SHA-256 hex via Web Crypto API when available, falling back to deterministic FNV-1a.
 */
export async function sha256Hex(input: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (subtle && typeof subtle.digest === 'function') {
    const bytes = encodeUtf8(input);
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const digest = await subtle.digest('SHA-256', copy.buffer);
    const view = new Uint8Array(digest);
    let hex = '';
    for (let i = 0; i < view.length; i += 1) {
      hex += (view[i] ?? 0).toString(16).padStart(2, '0');
    }
    return hex;
  }
  return `fnv1a:${fnv1aHex(input)}`;
}

/**
 * Generates an identifier with a readable prefix.
 * Uses `crypto.randomUUID()` when no custom RNG is provided.
 */
export function generateId(prefix: string, rng?: () => number): string {
  if (!rng && typeof globalThis.crypto?.randomUUID === 'function') {
    return `${prefix}_${globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  }
  const nextRand = rng ?? Math.random;
  let hex = '';
  for (let i = 0; i < 4; i += 1) {
    const value = Math.floor(nextRand() * 0x100000000) >>> 0;
    hex += value.toString(16).padStart(8, '0');
  }
  return `${prefix}_${hex.slice(0, 16)}`;
}

/**
 * Generates a deterministic RFC-4122-shaped UUID string from an arbitrary key.
 */
export function deterministicUuid(seed: string): string {
  const h1 = fnv1aHex(`uuid-a:${seed}`);
  const h2 = fnv1aHex(`uuid-b:${seed}`);
  const raw = `${h1}${h2}`;
  // Version 4 nibble & RFC 4122 variant nibble
  const p1 = raw.slice(0, 8);
  const p2 = raw.slice(8, 12);
  const p3 = `4${raw.slice(13, 16)}`;
  const variantNibble = ((parseInt(raw.slice(16, 17), 16) & 0x3) | 0x8).toString(16);
  const p4 = `${variantNibble}${raw.slice(17, 20)}`;
  const p5 = raw.slice(20, 32);
  return `${p1}-${p2}-${p3}-${p4}-${p5}`;
}

function encodeUtf8(input: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(input);
  }
  const bytes: number[] = [];
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    }
  }
  return new Uint8Array(bytes);
}
