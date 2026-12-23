/* POST /api/testnet-a2u — BabyPi Testnet App-to-User verification payout.
   Purpose: Pi requires the paired Testnet app to complete A2U transactions
   to 5 unique wallets before the Mainnet app wallet can be approved.
   Policy (owner-confirmed Dec 10, 2026): 0.01 Test Pi, one per verified
   Pi uid, hard cap 10 total, hidden page only, off by default.

   Guards — ALL must hold or this refuses before touching Pi:
   - env TESTNET_A2U_ENABLED === "true" (owner flips it on, then off)
   - env PI_TESTNET_API_KEY (Testnet app server key, owner-entered)
   - env PI_TESTNET_WALLET_SEED (fresh Testnet app wallet seed,
     owner-entered; a seed pasted in chat Dec 10 is burned, never use it)
   - BABYPI_KV binding (idempotency + cap records; persist before paying)

   Flow (Pi Advanced Payments / pi-nodejs): verify caller token via /v2/me
   -> create payment (Platform API) -> persist paymentId -> sign + submit
   blockchain tx with memo = payment identifier -> persist txid ->
   complete payment. States: created/submitted/completed/failed so a
   crash or retry cannot double-pay. One A2U at a time: an ongoing
   payment for another user returns 409 to retry shortly. */
import { json, bearerToken, verifyAccessToken, platformApi } from "../_lib/pi.js";
import { buildSignedPaymentTx, strKeyDecode, strKeyEncode, ed25519KeypairFromSeed } from "../_lib/stellar.js";

const AMOUNT_PI = 0.01;
const AMOUNT_STROOPS = 100000n; // 0.01 Pi * 10^7
const MEMO = "BabyPi Testnet A2U verification";
const CAP = 10;
const HORIZON = "https://api.testnet.minepi.com";
const PASSPHRASE = "Pi Testnet";

function gate(env) {
  if (!env || env.TESTNET_A2U_ENABLED !== "true") return "testnet_a2u_disabled";
  if (!env.PI_TESTNET_API_KEY) return "testnet_key_not_configured";
  if (!env.PI_TESTNET_WALLET_SEED) return "testnet_seed_not_configured";
  if (!env.BABYPI_KV) return "storage_not_connected";
  return null;
}

async function submitToHorizon(env, payment) {
  const seedBytes = strKeyDecode(env.PI_TESTNET_WALLET_SEED, 144).bytes;
  const { publicKey } = await ed25519KeypairFromSeed(seedBytes);
  const source = strKeyEncode(48, publicKey);
  for (let attempt = 0; attempt < 2; attempt++) {
    const acctRes = await fetch(`${HORIZON}/accounts/${source}`);
    if (!acctRes.ok) throw new Error("app_wallet_account_not_found");
    const account = await acctRes.json();
    const sequence = (BigInt(account.sequence) + 1n).toString();
    let fee = 100000;
    try {
      const feeRes = await fetch(`${HORIZON}/fee_stats`);
      if (feeRes.ok) {
        const stats = await feeRes.json();
        const base = Number(stats.last_ledger_base_fee);
        if (Number.isFinite(base) && base > 0) fee = Math.max(base, 100);
      }
    } catch { /* fallback fee above */ }
    const { xdrBase64 } = await buildSignedPaymentTx({
      seedStrKey: env.PI_TESTNET_WALLET_SEED,
      destinationStrKey: payment.recipient,
      amountStroops: AMOUNT_STROOPS,
      memoText: payment.paymentId,
      sequence,
      feeStroops: fee,
      networkPassphrase: PASSPHRASE,
      maxTimeSeconds: Math.floor(Date.now() / 1000) + 180,
    });
    const res = await fetch(`${HORIZON}/transactions`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ tx: xdrBase64 }).toString(),
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data && data.id) return data.id;
    const codes = data && data.extras && data.extras.result_codes;
    if (attempt === 0 && codes && codes.transaction === "tx_bad_seq") continue;
    throw new Error("horizon_submit_failed");
  }
  throw new Error("horizon_submit_failed");
}

export async function onRequestPost(context) {
  const env = context.env || {};
  const blocked = gate(env);
  if (blocked) {
    return json({ ok: false, error: blocked, message: "Testnet A2U verification is not enabled." }, 501);
  }
  let body = null;
  try { body = await context.request.json(); } catch { /* header token ok */ }
  const token = bearerToken(context.request, body);
  const user = token ? await verifyAccessToken(token) : null;
  if (!user) return json({ ok: false, error: "token_not_verified" }, 401);

  const kv = env.BABYPI_KV;
  const recordKey = `a2u:testnet:${user.uid}`;
  let record = await kv.get(recordKey, { type: "json" });
  if (record && record.state === "completed") {
    return json({ ok: true, state: "completed", idempotent: true, txid: record.txid || null });
  }

  try {
    if (!record || record.state === "failed") {
      const count = Number((await kv.get("a2u:testnet:count")) || 0);
      if (count >= CAP) {
        return json({ ok: false, error: "cap_reached", message: "Testnet verification cap reached." }, 429);
      }
      // Reserve the slot before creating anything at Pi.
      record = {
        uid: user.uid, username: user.username, amount: AMOUNT_PI,
        state: "creating", updatedAt: new Date().toISOString(),
      };
      await kv.put(recordKey, JSON.stringify(record));
      await kv.put("a2u:testnet:count", String(count + 1));

      const created = await platformApi(env.PI_TESTNET_API_KEY, "/payments", {
        method: "POST",
        body: {
          amount: AMOUNT_PI,
          memo: MEMO,
          metadata: { purpose: "testnet_a2u_verification", app: "BabyPi" },
          uid: user.uid,
        },
      });
      if (!created.ok || !created.data || !created.data.identifier) {
        const ongoing = created.data && created.data.payment;
        if (ongoing && String(ongoing.user_uid || "") === user.uid && ongoing.identifier) {
          record = {
            ...record, paymentId: ongoing.identifier,
            recipient: ongoing.recipient || ongoing.to_address || null,
            state: "created", updatedAt: new Date().toISOString(),
          };
          await kv.put(recordKey, JSON.stringify(record));
        } else if (ongoing) {
          // Another payout is in flight (Pi allows one A2U at a time).
          await kv.put(recordKey, JSON.stringify({ ...record, state: "failed", reason: "ongoing_other" }));
          const c = Number((await kv.get("a2u:testnet:count")) || 1);
          await kv.put("a2u:testnet:count", String(Math.max(0, c - 1)));
          return json({ ok: false, error: "ongoing_payment_found", message: "Another verification payout is in flight. Try again in a minute." }, 409);
        } else {
          await kv.put(recordKey, JSON.stringify({ ...record, state: "failed", reason: "create_failed" }));
          return json({ ok: false, error: "pi_create_failed", piStatus: created.status }, 502);
        }
      } else {
        record = {
          ...record,
          paymentId: created.data.identifier,
          recipient: created.data.recipient || created.data.to_address || null,
          state: "created", updatedAt: new Date().toISOString(),
        };
        await kv.put(recordKey, JSON.stringify(record));
      }
    }

    if (!record.recipient) {
      const fetched = await platformApi(
        env.PI_TESTNET_API_KEY, `/payments/${record.paymentId}`
      );
      if (fetched.ok && fetched.data) {
        record.recipient = fetched.data.recipient || fetched.data.to_address || null;
        const txid = fetched.data.transaction && fetched.data.transaction.txid;
        if (txid && !record.txid) {
          record = { ...record, txid, state: "submitted" };
          await kv.put(recordKey, JSON.stringify(record));
        }
      }
    }
    if (!record.txid) {
      if (!record.recipient) {
        return json({ ok: false, error: "recipient_not_available" }, 502);
      }
      const txid = await submitToHorizon(env, record);
      record = { ...record, txid, state: "submitted", updatedAt: new Date().toISOString() };
      await kv.put(recordKey, JSON.stringify(record));
    }
    const completed = await platformApi(
      env.PI_TESTNET_API_KEY, `/payments/${record.paymentId}/complete`,
      { method: "POST", body: { txid: record.txid } }
    );
    if (!completed.ok) {
      return json({ ok: false, error: "pi_complete_failed", piStatus: completed.status, txid: record.txid }, 502);
    }
    record = { ...record, state: "completed", completedAt: new Date().toISOString() };
    await kv.put(recordKey, JSON.stringify(record));
    return json({ ok: true, state: "completed", amount: AMOUNT_PI, txid: record.txid });
  } catch (err) {
    // Keep the record (with paymentId/txid if any) so a retry resumes
    // instead of paying twice. Never surface seed/key material.
    return json({ ok: false, error: "a2u_failed", detail: String(err && err.message || "unknown").slice(0, 120) }, 502);
  }
}
