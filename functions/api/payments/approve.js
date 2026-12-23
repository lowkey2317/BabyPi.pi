/* POST /api/payments/approve — U2A server approval.
   Guarded off until PAYMENTS_LIVE="true" + PI_NETWORK_API_KEY + KV.
   Verifies the caller's Pi token, fetches the payment from Pi, validates
   direction/user/product/amount against the server catalog, records the
   payment before approving, then calls Pi /v2/payments/:id/approve.
   Idempotent: an already-approved payment returns ok without re-approving. */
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
  if (!paymentId) return json({ ok: false, error: "payment_id_required" }, 400);
  const token = bearerToken(context.request, body);
  const user = token ? await verifyAccessToken(token) : null;
  if (!user) return json({ ok: false, error: "token_not_verified" }, 401);

  const kv = env.BABYPI_KV;
  const recordKey = `payment:u2a:${paymentId}`;
  const existing = await kv.get(recordKey, { type: "json" });
  if (existing && existing.uid !== user.uid) {
    return json({ ok: false, error: "user_mismatch" }, 403);
  }
  if (existing && (existing.state === "approved" || existing.state === "completed")) {
    return json({ ok: true, paymentId, state: existing.state, idempotent: true });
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
    amount: CATALOG[productId].amount, state: "approving",
    updatedAt: new Date().toISOString(),
  }));
  const approved = await platformApi(
    env.PI_NETWORK_API_KEY, `/payments/${paymentId}/approve`, { method: "POST" }
  );
  if (!approved.ok) {
    return json({ ok: false, error: "pi_approve_failed", piStatus: approved.status }, 502);
  }
  await kv.put(recordKey, JSON.stringify({
    paymentId, uid: user.uid, username: user.username, productId,
    amount: CATALOG[productId].amount, state: "approved",
    updatedAt: new Date().toISOString(),
  }));
  return json({ ok: true, paymentId, state: "approved" });
}
