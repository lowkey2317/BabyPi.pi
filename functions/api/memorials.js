/* /api/memorials — shared memorial storage (Cloudflare KV, BABYPI_KV).
   Without the binding every call returns 501 and the frontend keeps using
   on-device storage, so the static deploy never breaks.
   Writes require a Pi access token verified server-side against /v2/me;
   the owner uid/username stored come from Pi, never from the browser.
   Reads return display fields only (no uid). */
import { json, bearerToken, verifyAccessToken } from "../_lib/pi.js";

const KEY = "memorials:v1";
const MAX = 500;
const MAX_PER_USER = 50;

function noBinding() {
  return json({ ok: false, error: "Shared storage is not connected yet (BABYPI_KV binding missing). Memorials stay on the device." }, 501);
}
function clean(m) {
  if (!m || typeof m.name !== "string") return null;
  const name = m.name.trim().slice(0, 60);
  if (!name) return null;
  return {
    name,
    line: String(m.line || "").slice(0, 120),
    date: /^\d{4}-\d{2}-\d{2}$/.test(m.date || "") ? m.date : new Date().toISOString().slice(0, 10),
    addedAt: new Date().toISOString(),
  };
}
function publicView(m) {
  return {
    name: m.name,
    line: m.line || "",
    date: m.date,
    addedAt: m.addedAt,
    ownerUsername: m.ownerUsername || null,
  };
}

export async function onRequestGet(context) {
  const kv = context.env && context.env.BABYPI_KV;
  if (!kv) return noBinding();
  const list = (await kv.get(KEY, { type: "json" })) || [];
  return json({ ok: true, memorials: list.map(publicView) });
}

export async function onRequestPost(context) {
  const kv = context.env && context.env.BABYPI_KV;
  if (!kv) return noBinding();
  let body;
  try { body = await context.request.json(); }
  catch { return json({ ok: false, error: "Invalid JSON." }, 400); }
  const token = bearerToken(context.request, body);
  const user = token ? await verifyAccessToken(token) : null;
  if (!user) {
    return json({ ok: false, error: "Sign in with Pi first — shared memorials need a verified Pi identity. Your on-device copy is kept." }, 401);
  }
  const memorial = clean(body);
  if (!memorial) return json({ ok: false, error: "A memorial name is required." }, 400);
  const list = (await kv.get(KEY, { type: "json" })) || [];
  const mine = list.filter((m) => m.ownerUid === user.uid);
  const duplicate = mine.some(
    (m) => m.name.toLowerCase() === memorial.name.toLowerCase() && m.date === memorial.date
  );
  if (duplicate) {
    return json({ ok: true, duplicate: true, memorial: publicView(mine.find(
      (m) => m.name.toLowerCase() === memorial.name.toLowerCase() && m.date === memorial.date
    )) });
  }
  if (mine.length >= MAX_PER_USER) {
    return json({ ok: false, error: "Shared memorial limit reached for this account. On-device memorials still work." }, 429);
  }
  const stored = { ...memorial, ownerUid: user.uid, ownerUsername: user.username };
  list.push(stored);
  await kv.put(KEY, JSON.stringify(list.slice(-MAX)));
  return json({ ok: true, memorial: publicView(stored) }, 201);
}
