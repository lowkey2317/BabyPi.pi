# BabyPi

**Gone too soon or to the Moon.** A free remembrance space for babies gone too soon —
memorial glass blocks, Candle Grove, Baby's Room, and Remembrance Circle, with a
Shop link, Premium preview, and Convert concept. English / Español.

- **One stable public link:** https://babypiy9768.pinet.com (PiNet). This is the
  link used everywhere, including social. Only the frontend URL *behind* it changes.
- **Shop:** https://babypii.myshopify.com — code `BABYPI10` (Pay with Pi coming soon)
- **Pi invitation:** Lowkey2317 — https://minepi.com/Lowkey2317
- By LeeLowkey Zuniga, in partnership with GCV Ambassador West Texas Region (@lee21806).

This is a clean static rebuild (plain HTML/CSS/JS, no build step) replacing the
offline Replit app. It is meant to live in this repo (`lowkey2317/BabyPi.pi`) and
deploy on **Cloudflare Pages Free**.

## Files

| File | Purpose |
|---|---|
| `index.html` | The whole app: gateway, memorials, Candle Grove, Baby's Room, Remembrance Circle, Shop, Premium $3.14 preview, Convert concept, EN/ES toggle, Pi sign-in UI |
| `assets/babypi-logo.webp` | Corrected 3D BabyPi logo, web-sized |
| `assets/favicon.png` | Favicon |
| `validation-key.txt` | Pi domain-ownership public proof key (served at `/validation-key.txt`) |

## Honest limits of this build

- **Visit-only:** memorial blocks, candles, and circle notes live in the browser
  visit and clear on leave. Nothing is saved or sent anywhere. The UI says so.
  Permanent memorials need a database (planned: Supabase) — not wired yet.
- **Pi sign-in verifies server-side (Dec 23, 2026).** The page loads the Pi
  SDK and calls `Pi.authenticate(['username'])`, then sends the access token
  to `POST /api/auth/verify` (Pages Function → Pi `/v2/me`). The verified
  checkmark shows only on server success; otherwise it stays "verification
  pending". Outside Pi Browser, sign-in shows a graceful "open in Pi
  Browser" message. Live proof still needs Lee's Pi Browser retest after
  the frontend cutover.
- **Premium $3.14/month is a preview.** Card/Pi toggle is illustrative; no
  payment is taken and nothing is gated.
- **Convert is a concept calculator.** The visitor enters their own rate;
  BabyPi sets and promises no Pi price, and no wallet is touched.
- **No mainnet wallet yet** — that stays blocked until the paired Testnet app
  completes App-to-User transactions to 5 unique wallets (separate workstream).
- No secrets, keys, or wallet seeds belong in this repo. Ever.

## Deploy to Cloudflare Pages (Free)

1. Push these files to `lowkey2317/BabyPi.pi` (branch `main`).
2. Cloudflare dashboard → **Workers & Pages → Create → Pages → Connect to Git**,
   authorize GitHub, and select the `BabyPi.pi` repository.
3. Build settings: **Framework preset: None**, **Build command: (leave empty)**,
   **Build output directory: `/`** (the repo root — `index.html` is at the top).
4. Deploy. Cloudflare gives a `*.pages.dev` address. Confirm the page loads,
   the logo shows, EN/ES toggles, and candles light.
5. Every future push to `main` redeploys automatically. The `pages.dev`
   address is plumbing only — **never share it as the public link.**

## Pi frontend URL cutover (keeps the one stable link)

The public link never changes: **https://babypiy9768.pinet.com**. Only the
Production app's frontend URL behind it moves from the dead Replit address to
Cloudflare.

1. In Pi Developers (signed in as Lowkey2317), open the **Production** BabyPi
   app and set its frontend URL to the new Cloudflare Pages address.
2. Pi will issue/confirm a **validation key**. Replace the contents of
   `validation-key.txt` in this repo with that exact key, push, and let
   Cloudflare redeploy. Verify `https://<your-pages-address>/validation-key.txt`
   serves the real key (not the placeholder) before asking Pi to validate.
3. Run Pi's ownership validation in Pi Developers until it reports the
   frontend URL validated.
4. **Lee retests in Pi Browser:** open https://babypiy9768.pinet.com, tap
   **Sign in with Pi**, and confirm the header responds (currently:
   "Signed in as Lowkey2317 — verification pending"). Sign-in only counts as
   working once this retest confirms it, and the verified ✓ state waits for
   the server token check described above.
5. Update nothing on social — the PiNet link they already point to now
   resolves to the live app.

## Next layers (after the app is live again)

1. ~~Server token verification~~ — done Dec 23, 2026 (see Mainnet-ready
   build below); Pi Browser retest after cutover still pending.
2. Database persistence (Supabase) for permanent memorials/candles.
3. Premium wiring (Stripe test mode first; live mode is a separate decision).
4. Testnet App-to-User flow → mainnet wallet application.
5. Pi Next final submission due **Jan 5, 2027, 11:59 PM PT**.

## Full app structure (Dec 20, 2026)

- `index.html` — the app (gateway, memorials, Chain of Light, Candle Grove,
  nursery builder + frames, AR preview, Remembrance Circle, Shop, tiers,
  Convert, EN/ES, Pi sign-in). Memorials, candles, nursery choices, circle
  notes, and language persist in `localStorage` ("saved on this device"),
  with JSON export/import. Photos/videos/camera never leave the device.
- `terms.html` / `privacy.html` — app-hosted Terms of Service and Privacy
  Policy (effective Dec 20, 2026, EN + ES summary), alongside babypi.com.
- `404.html`, `manifest.webmanifest`, `sw.js` (offline app shell, versioned
  cache, API never cached), `robots.txt`, `sitemap.xml`, `_headers`
  (security headers; CSP is report-only so Pi SDK/inline script cannot break).
- `functions/api/health.js` + `functions/api/memorials.js` — Cloudflare
  Pages Functions backend scaffold. Without a KV binding they return a
  graceful "not connected" response and the app stays on-device.

### Connect shared storage (Cloudflare KV, free) — owner/parent steps

1. Cloudflare dashboard → Workers & Pages → KV → Create namespace:
   name it `babypi-kv` (free tier is fine).
2. Workers & Pages → the `babypi` Pages project → Settings → Bindings
   (Functions) → Add binding → KV namespace.
3. Variable name: `BABYPI_KV` — select the `babypi-kv` namespace. Save.
4. Redeploy (push any commit, or Deployments → Retry deployment) so the
   binding attaches. Bindings apply to new deployments.
5. Verify: open `https://babypi.pages.dev/api/health` — it should show
   `"kv":true`. The app then labels shared storage as connected and posts
   new memorials to `/api/memorials` (on-device copy is always kept).
6. ~~Add Pi access-token verification before shared writes~~ — done
   Dec 23, 2026: writes require a server-verified Pi identity.

### Still owner/parent steps

- Pi Production frontend URL points at the Pages deployment and the
  public validation proof is served; run Pi URL ownership verification,
  then retest sign-in in Pi Browser. Env `PI_VALIDATION_KEY` can override
  the proof if Pi reissues it. Public link stays
  https://babypiy9768.pinet.com. Full ordered runbook below.
- Pi payments are wired but OFF (`PAYMENTS_LIVE=false` frontend + env)
  until the Mainnet wallet, confirmed amounts/periods, and Lee's go-live.

## Mainnet-ready build (Dec 23, 2026) — code done, go-live pending

What the code now does (all guarded; nothing charges or pays out yet):

- **Verified Pi sign-in:** frontend sends the Pi access token to
  `POST /api/auth/verify`; the Pages Function verifies it against Pi
  `GET /v2/me` server-side. The ✓ verified state and username come only
  from Pi's response. Token kept in memory only, never stored/logged.
- **Shared memorials protected:** `POST /api/memorials` requires a
  server-verified Pi identity; owner uid/username come from Pi, reads
  expose display fields only. Still 501 until `BABYPI_KV` is bound.
- **U2A payments wired, OFF:** `POST /api/payments/approve`,
  `/complete`, `/incomplete` validate direction/user/product/amount
  against a server catalog (Basic 0.00001 Pi, Super Premium 0.001 Pi —
  Lee's GCV model; billing periods still unconfirmed), record state in
  KV before calling Pi, and grant entitlements exactly once after Pi
  completion succeeds. They refuse with 501 until env
  `PAYMENTS_LIVE=true` + `PI_NETWORK_API_KEY` + KV all exist. Frontend
  `PAYMENTS_LIVE` in `index.html` must also be flipped at go-live, and
  sign-in scopes must add `payments` (Pioneers re-authenticate).
- **Testnet A2U wired, OFF:** hidden page `/testnet-a2u.html` (noindex,
  not linked) + `POST /api/testnet-a2u`. 0.01 Test Pi, one per verified
  uid, cap 10, KV state machine (created/submitted/completed), memo =
  payment identifier, signed server-side (pure-JS Ed25519, no npm).
  Refuses until `TESTNET_A2U_ENABLED=true` + `PI_TESTNET_API_KEY` +
  `PI_TESTNET_WALLET_SEED` (fresh seed — a seed pasted in chat Dec 10 is
  burned, never use it) + KV. Note: Pi docs say A2U is currently
  Testnet-only; Mainnet micro-gifting waits for Pi to open it.
- **Validation key:** `GET /validation-key.txt` serves the Pi
  domain-ownership public proof (no-store); env `PI_VALIDATION_KEY`
  overrides it if Pi reissues a key.
- **Health:** `GET /api/health` reports readiness flags only
  (`kv`, `authVerify`, `paymentsLive`, `testnetA2uEnabled`,
  `validationKeyConfigured`) — never secret values.
- **Tests:** `node tests/run-tests.mjs` (RFC 8032 signing vector,
  StrKey, XDR shape, fake-token rejection, auth/payment/A2U guards).

### Owner-only steps, in order (phone-friendly)

Legend: **[Lee tap]** = only Lee can do it. **[Pi review]** = Pi decides.
Everything not listed here is already built in code.

1. **[Lee tap] Cloudflare KV:** dashboard → Workers & Pages → KV →
   Create namespace `babypi-kv`. Then Pages project `babypi` →
   Settings → Bindings → Add KV binding, variable name `BABYPI_KV`,
   select `babypi-kv`, save, redeploy. Check `/api/health` shows
   `"kv":true`.
2. **[Lee tap] Cloudflare env vars** (Pages project → Settings →
   Environment variables; add as secrets, Production):
   `PI_VALIDATION_KEY` (from step 3), later `PI_NETWORK_API_KEY`,
   `PI_TESTNET_API_KEY`, `PI_TESTNET_WALLET_SEED`. Leave
   `PAYMENTS_LIVE=false` and `TESTNET_A2U_ENABLED=false` until the
   matching test below. Never paste any of these into chat.
3. **[Lee tap] Pi frontend cutover:** Pi Developers → Production BabyPi
   → set frontend URL to the Cloudflare Pages address
   (`https://babypi.pages.dev`, plumbing only — public link stays
   https://babypiy9768.pinet.com). Pi shows a validation key: put it in
   Cloudflare env `PI_VALIDATION_KEY` (step 2), redeploy, confirm
   `/validation-key.txt` no longer says PLACEHOLDER, then run Pi URL
   ownership validation until validated.
4. **[Lee tap] Pi Browser retest:** open https://babypiy9768.pinet.com
   in Pi Browser, tap Sign in with Pi, confirm it shows
   "✓ Verified with Pi as Lowkey2317". Sign-in counts as working only
   after this.
5. **[Lee tap] Testnet A2U:** in Pi Developers open the **Testnet**
   BabyPi app: confirm its app wallet (create a fresh wallet/seed if
   the old seed is lost — save the seed yourself), generate its API
   key, enter both in Cloudflare env (step 2), set
   `TESTNET_A2U_ENABLED=true`, redeploy. Five unique Pi users (Lee +
   4 others) each open `/testnet-a2u.html` in Pi Browser/Sandbox and
   claim 0.01 Test Pi once. Then set `TESTNET_A2U_ENABLED=false`.
6. **[Lee tap + Pi review] Mainnet wallet:** Pi Developers →
   Production BabyPi → Settings → App wallets: apply for incoming
   (U2A) and outgoing wallets. Pi reviews each application; the
   Testnet A2U history from step 5 is the prerequisite. Activate the
   multisig wallet yourself; save any seed yourself, never in chat.
7. **[Lee tap] U2A go-live:** confirm Basic/Super amounts and billing
   periods, generate the Production API key into Cloudflare env
   `PI_NETWORK_API_KEY`, set `PAYMENTS_LIVE=true`, flip frontend
   `PAYMENTS_LIVE` + add `payments` scope (code change), redeploy,
   then one small real U2A purchase end-to-end in Pi Browser and
   confirm it on the Pi Blockexplorer Mainnet account page for the
   app wallet before announcing payments.
8. **[Lee tap] Terms/privacy URLs:** Pi listing still points at
   babypi.com terms/privacy (unreachable when checked Dec 23).
   App-hosted copies live at `/terms.html` and `/privacy.html` behind
   the PiNet link. Recommendation: after cutover, update the Pi
   listing URLs to the app-hosted pages (or restore babypi.com) so
   reviewers never hit a dead page.
9. **[Lee tap] Listing + Pi Next:** Pi Next final submission due
   **Jan 5, 2027, 11:59 PM PT** — registration (unconfirmed), demo
   video ≤3 min, preview images, description. Ecosystem listing
   submission is a separate **[Pi review]** after wallet + payments
   are proven. Nothing here submits a listing automatically.
