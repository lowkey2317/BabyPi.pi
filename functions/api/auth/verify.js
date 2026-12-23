/* POST /api/auth/verify — server-side Pi access-token verification.
   Body: {accessToken} or Authorization: Bearer <token>.
   Returns the identity Pi itself reports from /v2/me. The frontend shows
   its verified state only when this returns ok:true. Fake/expired tokens
   get 401. Tokens are never stored or logged. */
import { json, bearerToken, verifyAccessToken } from "../../_lib/pi.js";

export async function onRequestPost(context) {
  let body = null;
  try { body = await context.request.json(); } catch { /* header-only ok */ }
  const token = bearerToken(context.request, body);
  if (!token) return json({ ok: false, error: "access_token_required" }, 400);
  const user = await verifyAccessToken(token);
  if (!user) return json({ ok: false, error: "token_not_verified" }, 401);
  return json({ ok: true, verified: true, user });
}
