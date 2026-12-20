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
| `validation-key.txt` | **Placeholder** — replace with the real Pi validation key during cutover (below) |

## Honest limits of this build

- **Visit-only:** memorial blocks, candles, and circle notes live in the browser
  visit and clear on leave. Nothing is saved or sent anywhere. The UI says so.
  Permanent memorials need a database (planned: Supabase) — not wired yet.
- **Pi sign-in is pending-verification only.** The page loads the Pi SDK
  (`https://sdk.minepi.com/pi-sdk.js`) and calls `Pi.authenticate(['username'])`.
  Static hosting has no server, so the result is shown as "verification pending"
  with **no verified checkmark**. A verified state requires a server endpoint
  (e.g. a Cloudflare Pages Function) that validates the access token against
  Pi's `/v2/me` before trusting the username. Outside Pi Browser, sign-in shows
  a graceful "open in Pi Browser" message.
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

1. Server token verification (Pages Function → Pi `/v2/me`) for a true
   verified sign-in state.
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
6. Before public launch of shared writes, add Pi access-token verification
   in `functions/api/memorials.js` (verify against Pi `/v2/me` server-side);
   never trust a username sent by the browser.

### Still owner/parent steps

- Replace `validation-key.txt` placeholder with the real Pi validation key,
  point the Pi Production frontend URL at the Pages deployment, run Pi URL
  ownership verification, then retest sign-in in Pi Browser. Public link
  stays https://babypiy9768.pinet.com.
- Pi payments stay stubbed (`BabyPiPayments.live = false`) until the
  Mainnet wallet + server approval/completion endpoints are ready.
