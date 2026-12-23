/* POST /api/payments/complete — U2A server completion + fulfillment.
   Guarded off until PAYMENTS_LIVE="true" + PI_NETWORK_API_KEY + KV.
   Verifies caller + payment against the server catalog, calls Pi
   /v2/payments/:id/complete with the txid, and grants the entitlement
   exactly once (KV record state completed = already fulfilled). */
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
  const paymentId = paymentIdFrom(body);
  const txid = typeof body.txid === "string" && /^[0-9a-fA-F]{64}$/.test(body.txid)
    ? body.txid.toLowerCase() : null;
  if (!paymentId) return json({ ok: false, error: "payment_id_required" }, 400);
  if (!txid) return json({ ok: false, error: "txid_required" }, 400);
  const token = bearerToken(context.request, body);
  const user = token ? await verifyAccessToken(token) : null;
  if (!user) return json({ ok: false, error: "token_not_verified" }, 401);

  const kv = env.BABYPI_KV;
  const recordKey = `payment:u2a:${paymentId}`;
  const existing = await kv.get(recordKey, { type: "json" });
  if (existing && existing.uid !== user.uid) {
    return json({ ok: false, error: "user_mismatch" }, 403);
  }
  if (existing && existing.state === "completed") {
    return json({
      ok: true, paymentId, state: "completed", idempotent: true,
      entitlement: CATALOG[existing.productId]?.entitlement || null,
    });
  }

  const fetched = await platformApi(env.PI_NETWORK_API_KEY, `/payments/${paymentId}`);
  if (!fetched.ok || !fetched.data) {
    return json({ ok: false, error: "payment_lookup_failed" }, 502);
  }
  const invalid = validateU2aPayment(fetched.data, user.uid);
  if (invalid) return json({ ok: false, error: invalid }, 422);
  const productId = fetched.data.metadata.productId;

  await kv.put(recordKey, JSON.stringify({
    paymentId, uid: user.uid, username: user.username, productId,
    amount: CATALOG[productId].amount, txid, state: "completing",
    updatedAt: new Date().toISOString(),
  }));
  const completed = await platformApi(
    env.PI_NETWORK_API_KEY, `/payments/${paymentId}/complete`,
    { method: "POST", body: { txid } }
  );
  if (!completed.ok) {
    return json({ ok: false, error: "pi_complete_failed", piStatus: completed.status }, 502);
  }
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
  return json({
    ok: true, paymentId, state: "completed",
    entitlement: CATALOG[productId].entitlement,
  });
}
