/* Minimal Stellar/Pi transaction signing for Cloudflare Pages Functions.
   No npm dependencies and no build step: StrKey decode/encode, pure-JS
   Ed25519 (RFC 8032, BigInt + WebCrypto SHA-512), and XDR encoding for a
   single native-asset payment operation. Used only server-side for the
   Testnet A2U flow; the wallet seed never leaves the server environment.
   Verified against RFC 8032 test vectors in tests/run-tests.mjs. */

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Decode(str) {
  const clean = String(str).trim().toUpperCase().replace(/=+$/, "");
  let bits = 0, value = 0;
  const out = [];
  for (const ch of clean) {
    const idx = B32.indexOf(ch);
    if (idx < 0) throw new Error("invalid_base32");
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

export function base32Encode(bytes) {
  let bits = 0, value = 0, out = "";
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

function crc16(bytes) {
  let crc = 0;
  for (const b of bytes) {
    crc ^= b << 8;
    for (let i = 0; i < 8; i++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc;
}

/* StrKey: version byte + 32-byte payload + CRC16-XMODEM (little-endian).
   Public key version = 48 ('G...'), secret seed version = 144 ('S...'). */
export function strKeyDecode(str, expectedVersion) {
  const raw = base32Decode(str);
  if (raw.length !== 35) throw new Error("invalid_strkey_length");
  const payload = raw.slice(0, 33);
  const checksum = raw[33] | (raw[34] << 8);
  if (crc16(payload) !== checksum) throw new Error("invalid_strkey_checksum");
  if (expectedVersion !== undefined && payload[0] !== expectedVersion) {
    throw new Error("invalid_strkey_version");
  }
  return { version: payload[0], bytes: payload.slice(1) };
}

export function strKeyEncode(version, bytes32) {
  if (bytes32.length !== 32) throw new Error("invalid_key_length");
  const payload = new Uint8Array(33);
  payload[0] = version;
  payload.set(bytes32, 1);
  const crc = crc16(payload);
  const raw = new Uint8Array(35);
  raw.set(payload, 0);
  raw[33] = crc & 0xff;
  raw[34] = (crc >> 8) & 0xff;
  return base32Encode(raw);
}

/* ---------- Ed25519 (RFC 8032) ---------- */
const P = (1n << 255n) - 19n;
const L = (1n << 252n) + 27742317777372353535851937790883648493n;
const mod = (a) => ((a % P) + P) % P;
function modPow(a, e) {
  let r = 1n, b = mod(a);
  while (e > 0n) {
    if (e & 1n) r = mod(r * b);
    b = mod(b * b);
    e >>= 1n;
  }
  return r;
}
const modInv = (a) => modPow(a, P - 2n);
const D = mod(-121665n * modInv(121666n));
const I = modPow(2n, (P - 1n) / 4n);

function xRecover(y) {
  const xx = mod((y * y - 1n) * modInv(D * y * y + 1n));
  let x = modPow(xx, (P + 3n) / 8n);
  if (mod(x * x - xx) !== 0n) x = mod(x * I);
  if (x & 1n) x = P - x; // base point x is even
  return x;
}
const BY = mod(4n * modInv(5n));
const B = [xRecover(BY), BY];

function pointAdd([x1, y1], [x2, y2]) {
  const t = mod(D * x1 * x2 * y1 * y2);
  const x3 = mod((x1 * y2 + x2 * y1) * modInv(1n + t));
  const y3 = mod((y1 * y2 + x1 * x2) * modInv(1n - t));
  return [x3, y3];
}
function scalarMult(point, scalar) {
  let result = [0n, 1n];
  let addend = point;
  let s = scalar;
  while (s > 0n) {
    if (s & 1n) result = pointAdd(result, addend);
    addend = pointAdd(addend, addend);
    s >>= 1n;
  }
  return result;
}
function encodePoint([x, y]) {
  const out = new Uint8Array(32);
  let v = y;
  for (let i = 0; i < 32; i++) { out[i] = Number(v & 0xffn); v >>= 8n; }
  if (x & 1n) out[31] |= 0x80;
  return out;
}
function intFromBytesLE(bytes) {
  let v = 0n;
  for (let i = bytes.length - 1; i >= 0; i--) v = (v << 8n) | BigInt(bytes[i]);
  return v;
}
function bytesFromIntLE(v, len) {
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) { out[i] = Number(v & 0xffn); v >>= 8n; }
  return out;
}
async function sha512(bytes) {
  return new Uint8Array(await crypto.subtle.digest("SHA-512", bytes));
}
async function sha256(bytes) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
}
function concat(...parts) {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) { out.set(p, off); off += p.length; }
  return out;
}

/* Derive the Ed25519 public key bytes + clamped scalar from a 32-byte seed. */
export async function ed25519KeypairFromSeed(seed32) {
  if (seed32.length !== 32) throw new Error("invalid_seed_length");
  const h = await sha512(seed32);
  const aBytes = h.slice(0, 32);
  aBytes[0] &= 248;
  aBytes[31] &= 127;
  aBytes[31] |= 64;
  const a = intFromBytesLE(aBytes);
  const publicKey = encodePoint(scalarMult(B, a));
  return { publicKey, scalar: a, prefix: h.slice(32) };
}

export async function ed25519Sign(seed32, message) {
  const { publicKey, scalar, prefix } = await ed25519KeypairFromSeed(seed32);
  const r = intFromBytesLE(await sha512(concat(prefix, message))) % L;
  const rEncoded = encodePoint(scalarMult(B, r));
  const k = intFromBytesLE(await sha512(concat(rEncoded, publicKey, message))) % L;
  const s = (r + k * scalar) % L;
  return concat(rEncoded, bytesFromIntLE(s, 32));
}

/* ---------- Stellar XDR: one native payment operation ---------- */
function u32(n) {
  const out = new Uint8Array(4);
  new DataView(out.buffer).setUint32(0, n >>> 0, false);
  return out;
}
function i64(v) {
  const out = new Uint8Array(8);
  new DataView(out.buffer).setBigInt64(0, BigInt(v), false);
  return out;
}
function xdrString(str) {
  const bytes = new TextEncoder().encode(str);
  const pad = (4 - (bytes.length % 4)) % 4;
  return concat(u32(bytes.length), bytes, new Uint8Array(pad));
}
const muxedEd25519 = (pub32) => concat(u32(0), pub32);

/* Build + sign a payment transaction envelope. Returns base64 XDR.
   amountStroops: BigInt (1 Pi = 10^7 stroops). memoText: <= 28 bytes
   (Pi A2U requires the payment identifier as memo text). */
export async function buildSignedPaymentTx({
  seedStrKey, destinationStrKey, amountStroops, memoText,
  sequence, feeStroops, networkPassphrase, maxTimeSeconds,
}) {
  const seed = strKeyDecode(seedStrKey, 144).bytes;
  const destination = strKeyDecode(destinationStrKey, 48).bytes;
  const { publicKey } = await ed25519KeypairFromSeed(seed);
  if (new TextEncoder().encode(memoText).length > 28) {
    throw new Error("memo_too_long");
  }
  const tx = concat(
    muxedEd25519(publicKey),          // sourceAccount
    u32(feeStroops),                  // fee
    i64(BigInt(sequence)),            // seqNum (account sequence + 1)
    u32(1), i64(0n), i64(BigInt(maxTimeSeconds)), // cond: PRECOND_TIME
    u32(1), xdrString(memoText),      // memo: MEMO_TEXT
    u32(1),                           // operations count
    u32(0),                           // operation sourceAccount: absent
    u32(0),                           // operation body: PAYMENT
    muxedEd25519(destination),        // destination
    u32(0),                           // asset: native
    i64(BigInt(amountStroops)),       // amount
    u32(0),                           // transaction ext v0
  );
  const networkId = await sha256(new TextEncoder().encode(networkPassphrase));
  const signingPayload = concat(networkId, u32(2), tx); // ENVELOPE_TYPE_TX
  const txHash = await sha256(signingPayload);
  const signature = await ed25519Sign(seed, txHash);
  const envelope = concat(
    u32(2), tx,
    u32(1),                           // signatures count
    publicKey.slice(28),              // hint: last 4 bytes of public key
    u32(signature.length), signature, // opaque signature (64 bytes)
  );
  let binary = "";
  for (const b of envelope) binary += String.fromCharCode(b);
  return {
    xdrBase64: btoa(binary),
    sourcePublicKey: strKeyEncode(48, publicKey),
  };
}
