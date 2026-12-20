/* GET /api/health — reports whether shared KV storage is bound.
   Never breaks the static deploy: no binding = kv:false, still 200. */
export async function onRequestGet(context) {
  const kv = !!(context.env && context.env.BABYPI_KV);
  return Response.json(
    { ok: true, app: "BabyPi", kv, storage: kv ? "shared" : "on-device" },
    { headers: { "Cache-Control": "no-store" } }
  );
}
