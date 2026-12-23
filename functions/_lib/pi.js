/* Shared Pi Platform helpers for BabyPi Pages Functions.
   Rules (Pi official docs, AccessToken + Payments):
   - Only the uid/username returned by GET https://api.minepi.com/v2/me
     after server-side access-token verification counts as identity.
     Never trust a browser-supplied uid/username/wallet address.
   - Server API keys and wallet seeds live only in Cloudflare environment
     variables, entered by the owner. Names only in code; never log values. */

export const PI_API_BASE = "https://api.minepi.com/v2";

/* Server-owned U2A catalog. Amounts follow Lee's GCV model
   ($3.14 = 0.00001 Pi, $314 ~= 0.001 Pi at 1 Pi = $314,159).
   Billing periods are UNCONFIRMED and payments stay off
   (PAYMENTS_LIVE env must be "true") until Lee confirms amounts/periods,
   the Mainnet wallet exists, and he gives the go-live. The browser may
   name a productId only; amount/memo/entitlement come from here. */
export const CATALOG = {
  "basic-plan": {
    amount: 0.00001,
    memo: "BabyPi Basic plan",
    entitlement: "basic",
  },
  "super-premium": {
    amount: 0.001,
    memo: "BabyPi Super Premium",
    entitlement: "super",
  },
};

export function json(body, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export function bearerToken(request, body) {
  const header = request.headers.get("Authorization") || "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (match) return match[1].trim();
  if (body && typeof body.accessToken === "string") return body.accessToken;
  return null;
}

/* Verify a Pi access token server-side. Returns {uid, username} from Pi,
   or null when Pi rejects the token (401) or the response is unusable.
   fetchImpl is injectable for tests. */
export async function verifyAccessToken(accessToken, fetchImpl = fetch) {
  if (!accessToken || typeof accessToken !== "string" || accessToken.length < 10) {
    return null;
  }
  let res;
  try {
    res = await fetchImpl(`${PI_API_BASE}/me`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
  } catch {
    return null;
  }
  if (!res.ok) return null;
  let data;
  try { data = await res.json(); } catch { return null; }
  const user = (data && data.user) || data || {};
  if (!user.uid || !user.username) return null;
  return { uid: String(user.uid), username: String(user.username) };
}

/* Pi Platform API call with a server API key (Authorization: Key ...).
   Returns {status, data}; data is parsed JSON when possible. */
export async function platformApi(apiKey, path, options = {}, fetchImpl = fetch) {
  const res = await fetchImpl(`${PI_API_BASE}${path}`, {
    method: options.method || "GET",
    headers: {
      Authorization: `Key ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { /* non-JSON body */ }
  return { status: res.status, ok: res.ok, data };
}

/* U2A go-live gate: env flag + server key + KV (for exactly-once
   fulfillment records) must all be present. Anything missing = not live,
   and endpoints refuse before touching Pi. */
export function u2aGate(env) {
  if (!env || env.PAYMENTS_LIVE !== "true") {
    return { live: false, reason: "payments_not_live" };
  }
  if (!env.PI_NETWORK_API_KEY) {
    return { live: false, reason: "server_key_not_configured" };
  }
  if (!env.BABYPI_KV) {
    return { live: false, reason: "storage_not_connected" };
  }
  return { live: true };
}

export function paymentIdFrom(body) {
  const id = body && (body.paymentId || body.payment_id || body.identifier);
  return typeof id === "string" && /^[A-Za-z0-9_-]{4,128}$/.test(id) ? id : null;
}

/* Validate a Pi payment object against server-owned expectations.
   Returns an error string, or null when the payment matches. */
export function validateU2aPayment(payment, verifiedUid) {
  if (!payment || typeof payment !== "object") return "payment_not_found";
  if (payment.direction && payment.direction !== "user_to_app") {
    return "wrong_direction";
  }
  if (String(payment.user_uid || "") !== String(verifiedUid)) {
    return "user_mismatch";
  }
  const productId = payment.metadata && payment.metadata.productId;
  const product = CATALOG[productId];
  if (!product) return "unknown_product";
  if (Math.abs(Number(payment.amount) - product.amount) > 1e-12) {
    return "amount_mismatch";
  }
  return null;
}
