/* GET /validation-key.txt — Pi domain-ownership validation key.
   This key is a public ownership proof: Pi requires it to be served
   unauthenticated at this exact URL, so it is not a secret credential.
   PI_VALIDATION_KEY in Cloudflare can override it if Pi reissues a key. */
export async function onRequestGet(context) {
  const key = context.env && context.env.PI_VALIDATION_KEY;
  const body = key
    ? String(key).trim()
    : "ddbb5a6a1300aac58a9d5959d6e26db2bd42de8846cbd107300a79da7154d6595c6bf163bd95200da9f7e236262b2feca3dd879240989730dc15f479fd9208d6";
  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
