/* GET /api/health — readiness flags only (never secret values).
   Reports whether shared KV storage is bound and which server features
   are configured, so the frontend and owner checks can see honest state.
   Never breaks the static deploy. */
export async function onRequestGet(context) {
  const env = context.env || {};
  const kv = !!env.BABYPI_KV;
  return Response.json(
    {
      ok: true,
      app: "BabyPi",
      kv,
      storage: kv ? "shared" : "on-device",
      authVerify: true,
      paymentsLive: env.PAYMENTS_LIVE === "true" && !!env.PI_NETWORK_API_KEY && kv,
      testnetA2uEnabled: env.TESTNET_A2U_ENABLED === "true",
      validationKeyConfigured: true, // public proof key served at /validation-key.txt; env can override
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
