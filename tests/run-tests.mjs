/* BabyPi server-code tests. Run: node tests/run-tests.mjs
   No real secrets, no network: Pi calls are mocked. */
import assert from "node:assert";
import {
  strKeyDecode, strKeyEncode, ed25519KeypairFromSeed, ed25519Sign,
  buildSignedPaymentTx,
} from "../functions/_lib/stellar.js";
import { verifyAccessToken, validateU2aPayment, u2aGate } from "../functions/_lib/pi.js";
import { onRequestPost as memorialPost } from "../functions/api/memorials.js";
import { onRequestPost as approvePost } from "../functions/api/payments/approve.js";
import { onRequestPost as a2uPost } from "../functions/api/testnet-a2u.js";
import { onRequestGet as validationKeyGet } from "../functions/validation-key.txt.js";

const hex = (s) => new Uint8Array(s.match(/../g).map((b) => parseInt(b, 16)));
const toHex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
let passed = 0;
async function test(name, fn) {
  await fn();
  passed++;
  console.log("ok -", name);
}

await test("ed25519 known-answer (RFC 8032 #1)", async () => {
  const realSeed = new Uint8Array([
    0x9d,0x61,0xb1,0x9d,0xef,0xfd,0x5a,0x60,0xba,0x84,0x4a,0xf4,0x92,0xec,0x2c,0xc4,
    0x44,0x49,0xc5,0x69,0x7b,0x32,0x69,0x19,0x70,0x3b,0xac,0x03,0x1c,0xae,0x7f,0x60,
  ]);
  const { publicKey } = await ed25519KeypairFromSeed(realSeed);
  assert.equal(toHex(publicKey),
    "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a");
  const sig = await ed25519Sign(realSeed, new Uint8Array(0));
  assert.equal(toHex(sig),
    "e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e06522490155" +
    "5fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b");
});

await test("strkey roundtrip + checksum rejection", async () => {
  const bytes = hex("00".repeat(31) + "01");
  const pub = strKeyEncode(48, bytes);
  assert.ok(pub.startsWith("G") && pub.length === 56);
  assert.deepEqual(strKeyDecode(pub, 48).bytes, bytes);
  const bad = pub.slice(0, -1) + (pub.endsWith("A") ? "B" : "A");
  assert.throws(() => strKeyDecode(bad, 48));
  assert.throws(() => strKeyDecode(pub, 144));
});

await test("signed payment tx XDR shape", async () => {
  const seedBytes = new Uint8Array(32).fill(7);
  const seedStr = strKeyEncode(144, seedBytes);
  const destStr = strKeyEncode(48, new Uint8Array(32).fill(9));
  const { xdrBase64, sourcePublicKey } = await buildSignedPaymentTx({
    seedStrKey: seedStr, destinationStrKey: destStr,
    amountStroops: 100000n, memoText: "pay123",
    sequence: "12345", feeStroops: 100000,
    networkPassphrase: "Pi Testnet", maxTimeSeconds: 1893456000,
  });
  const raw = Buffer.from(xdrBase64, "base64");
  assert.equal(raw.readUInt32BE(0), 2); // ENVELOPE_TYPE_TX
  assert.ok(sourcePublicKey.startsWith("G"));
  assert.ok(raw.includes(Buffer.from("pay123")));
  // amount 100000 stroops present as int64
  assert.ok(raw.includes(Buffer.from([0,0,0,0,0,1,0x86,0xa0])));
  await assert.rejects(() => buildSignedPaymentTx({
    seedStrKey: seedStr, destinationStrKey: destStr, amountStroops: 1n,
    memoText: "x".repeat(29), sequence: "1", feeStroops: 100,
    networkPassphrase: "Pi Testnet", maxTimeSeconds: 1,
  }), /memo_too_long/);
});

await test("fake token rejected, real-shaped token verified", async () => {
  const fakeFetch = async () => ({ ok: false, status: 401, json: async () => ({}) });
  assert.equal(await verifyAccessToken("fake-token-123456", fakeFetch), null);
  const okFetch = async (url, opts) => {
    assert.equal(url, "https://api.minepi.com/v2/me");
    assert.match(opts.headers.Authorization, /^Bearer /);
    return { ok: true, status: 200, json: async () => ({ uid: "u1", username: "Pioneer1" }) };
  };
  assert.deepEqual(await verifyAccessToken("real-token-123456", okFetch),
    { uid: "u1", username: "Pioneer1" });
  const nested = async () => ({ ok: true, status: 200, json: async () => ({ user: { uid: "u2", username: "P2" } }) });
  assert.deepEqual(await verifyAccessToken("real-token-123456", nested),
    { uid: "u2", username: "P2" });
});

await test("u2a catalog validation", async () => {
  const good = { direction: "user_to_app", user_uid: "u1", amount: 0.00001, metadata: { productId: "basic-plan" } };
  assert.equal(validateU2aPayment(good, "u1"), null);
  assert.equal(validateU2aPayment(good, "other"), "user_mismatch");
  assert.equal(validateU2aPayment({ ...good, amount: 5 }, "u1"), "amount_mismatch");
  assert.equal(validateU2aPayment({ ...good, metadata: { productId: "nope" } }, "u1"), "unknown_product");
  assert.equal(u2aGate({}).live, false);
  assert.equal(u2aGate({ PAYMENTS_LIVE: "true" }).reason, "server_key_not_configured");
});

function fakeKv() {
  const map = new Map();
  return {
    async get(k, opts) {
      const v = map.get(k);
      if (v === undefined) return null;
      return opts && opts.type === "json" ? JSON.parse(v) : v;
    },
    async put(k, v) { map.set(k, v); },
    map,
  };
}
function req(body, headers = {}) {
  return new Request("https://example.test/api", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

await test("memorial write requires verified token", async () => {
  const kv = fakeKv();
  const res = await memorialPost({ env: { BABYPI_KV: kv }, request: req({ name: "Test" }) });
  assert.equal(res.status, 401);
  const noKv = await memorialPost({ env: {}, request: req({ name: "Test" }) });
  assert.equal(noKv.status, 501);
});

await test("payment approve refuses while not live", async () => {
  const res = await approvePost({ env: {}, request: req({ paymentId: "abc123" }) });
  assert.equal(res.status, 501);
  const data = await res.json();
  assert.equal(data.error, "payments_not_live");
});

await test("testnet a2u refuses while disabled", async () => {
  const res = await a2uPost({ env: {}, request: req({}) });
  assert.equal(res.status, 501);
  const data = await res.json();
  assert.equal(data.error, "testnet_a2u_disabled");
});

await test("validation key public proof + env override", async () => {
  const proof = await validationKeyGet({ env: {}, request: req({}) });
  assert.equal(proof.status, 200);
  const proofBody = await proof.text();
  assert.match(proofBody, /^[0-9a-f]{100,}$/);
  const withEnv = await validationKeyGet({
    env: { PI_VALIDATION_KEY: "test-only-value" }, request: req({}),
  });
  assert.equal(await withEnv.text(), "test-only-value");
  assert.equal(withEnv.headers.get("Cache-Control"), "no-store");
});

console.log(`\n${passed} tests passed`);
