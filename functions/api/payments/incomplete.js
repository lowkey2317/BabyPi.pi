/* POST /api/payments/incomplete — reconcile an interrupted U2A payment
   reported by Pi SDK onIncompletePaymentFound.
   Guarded off until PAYMENTS_LIVE="true" + PI_NETWORK_API_KEY + KV.
   - Already completed/cancelled at Pi: record and report, no action.
   - Has a blockchain txid but not verified: complete it (fulfills once).
   - No txid yet: approve it so the Pioneer can finish in Pi Wallet;
     fulfillment still waits for the completion callback. Never grants
     an entitlement from this endpoint without Pi completion success. */
import {
  json, bearerToken, verifyAccessToken, platformApi,
  u2aGate, paymentIdFrom, validateU2aPayment, CATALOG,
} from "../../_lib/pi.js";

export async function onRequestPost(context) {
  const env = context.env || {};
  const gate = u2aGate(env);
  if (!gate.live) {
    return json({ ok: false, error: gate.reason, message: "BabyPi payments are not live yet. Nothing was charged." }, 501);
  }
  let body;
  try { body = await context.request.json(); }
  catch { return json({ ok: false, error: "invalid_json" }, 400); }
  const paymentId = paymentIdFrom(body) ||
    (body.payment && paymentIdFrom(body.payment));
  if (!paymentId) return json({ ok: false, error: "payment_id_required" }, 400);
  const token = bearerToken(context.request, body);
  const user = token ? await verifyAccessToken(token) : null;
  if (!user) return json({ ok: false, error: "token_not_verified" }, 401);

  const fetched = await platformApi(env.PI_NETWORK_API_KEY, `/payments/${paymentId}`);
  if (!fetched.ok || !fetched.data) {
    return json({ ok: false, error: "payment_lookup_failed" }, 502);
  }
  const payment = fetched.data;
  const invalid = validateU2aPayment(payment, user.uid);
  if (invalid) return json({ ok: false, error: invalid }, 422);
  const productId = payment.metadata.productId;
  const status = payment.status || {};
  const kv = env.BABYPI_KV;
  const recordKey = `payment:u2a:${paymentId}`;

  if (status.cancelled || status.user_cancelled) {
    await kv.put(recordKey, JSON.stringify({
      paymentId, uid: user.uid, productId, state: "cancelled",
      updatedAt: new Date().toISOString(),
    }));
    return json({ ok: true, paymentId, state: "cancelled" });
  }
  const txid = payment.transaction && payment.transaction.txid;
  if (txid && !status.transaction_verified) {
    const completed = await platformApi(
      env.PI_NETWORK_API_KEY, `/payments/${paymentId}/complete`,
      { method: "POST", body: { txid } }
    );
    if (!completed.ok) {
      return json({ ok: false, error: "pi_complete_failed", piStatus: completed.status }, 502);
    }
    const existing = await kv.get(recordKey, { type: "json" });
    if (!existing || existing.state !== "completed") {
      await kv.put(recordKey, JSON.stringify({
        paymentId, uid: user.uid, username: user.username, productId,
        amount: CATALOG[productId].amount, txid, state: "completed",
        completedAt: new Date().toISOString(),
      }));
      await kv.put(`entitlement:${user.uid}`, JSON.stringify({
        uid: user.uid, username: user.username,
        entitlement: CATALOG[productId].entitlement, productId, paymentId,
        grantedAt: new Date().toISOString(),
      }));
    }
    return json({
      ok: true, paymentId, state: "completed",
      entitlement: CATALOG[productId].entitlement,
    });
  }
  if (status.transaction_verified) {
    return json({ ok: true, paymentId, state: "completed", idempotent: true });
  }
  if (!status.developer_approved) {
    const approved = await platformApi(
      env.PI_NETWORK_API_KEY, `/payments/${paymentId}/approve`, { method: "POST" }
    );
    if (!approved.ok) {
      return json({ ok: false, error: "pi_approve_failed", piStatus: approved.status }, 502);
    }
  }
  return json({ ok: true, paymentId, state: "approved", action: "finish_in_pi_wallet" });
}
