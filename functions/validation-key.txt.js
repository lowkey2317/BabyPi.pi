/* GET /validation-key.txt — Pi domain-ownership validation key.
   Preferred: owner sets PI_VALIDATION_KEY in Cloudflare Pages environment
   variables (secret), and this function serves it as plain text with
   no-store. The real key is never committed to the repo or logged.
   Before cutover it serves the same placeholder as the static file, so
   the route answers 200 and Pi validation simply does not pass yet. */
export async function onRequestGet(context) {
  const key = context.env && context.env.PI_VALIDATION_KEY;
  const body = key
    ? String(key).trim()
    : "PLACEHOLDER-REPLACE-WITH-PI-VALIDATION-KEY";
  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
