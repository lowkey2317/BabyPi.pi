/* /api/memorials — shared memorial storage scaffold (Cloudflare KV).
   Binding name: BABYPI_KV. Without the binding every call returns 501
   with a clear message and the frontend keeps using on-device storage,
   so the static deploy never breaks.
   NOTE: before public launch, add Pi access-token verification here so
   writes are tied to a verified Pi username. Do not trust a username
   sent by the browser. */
const KEY = "memorials:v1";
const MAX = 500;

function json(body, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}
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

export async function onRequestGet(context) {
  const kv = context.env && context.env.BABYPI_KV;
  if (!kv) return noBinding();
  const list = (await kv.get(KEY, { type: "json" })) || [];
  return json({ ok: true, memorials: list });
}

export async function onRequestPost(context) {
  const kv = context.env && context.env.BABYPI_KV;
  if (!kv) return noBinding();
  let body;
  try { body = await context.request.json(); }
  catch { return json({ ok: false, error: "Invalid JSON." }, 400); }
  const memorial = clean(body);
  if (!memorial) return json({ ok: false, error: "A memorial name is required." }, 400);
  const list = (await kv.get(KEY, { type: "json" })) || [];
  list.push(memorial);
  await kv.put(KEY, JSON.stringify(list.slice(-MAX)));
  return json({ ok: true, memorial }, 201);
}
