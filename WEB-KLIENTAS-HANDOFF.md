# Web klientas (play.ravenof.lt) + Stripe – įdiegimas (889)

> **Būsena 2026-12-18 (Claude padarė per Chrome):** Supabase migracija 20261219 ✓, Redirect URL'ai ✓,
> edge fn create-checkout + stripe-webhook ✓ (JWT tikrinimas išjungtas – funkcijos tikrina pačios),
> Vercel projektas ravenof-play ✓ (apsauga išjungta, domenai play / beta.play pridėti),
> Hostinger DNS CNAME play + beta.play → f344fc8761a34ae9.vercel-dns-016.com ✓,
> R2 bucket ravenof-media ✓ (EEUR, CORS ✓, viešas https://pub-4ebf0e4525d549b188591534ac1f248e.r2.dev).
> Liko: Stripe (webhook, Tax, raktai), R2 API raktas, `npx vercel login`, Supabase secrets.

Kodas padarytas commit'e 889. Žemiau – vienkartiniai nustatymai, kuriuos reikia atlikti pačiam
(paskyros, raktai, DNS). Eiga: A → B → C → D → E (testas) → F (atidarymas visiems).

## Kas padaryta kode
- `apps/digital` WEB režimas (`RAVENOF_WEB=1`): build į `apps/digital/dist-web` (OTA `dist` nepaliečiamas),
  `play.webmanifest` (fullscreen, landscape), `vercel.json` (SPA + kešas), media iš R2 (`NEXT_PUBLIC_MEDIA_BASE`).
- `WebShell.tsx` (tik naršyklėje): „Žaisti" → pilnas ekranas + garso atrakinimas; iPhone – gidas
  „Bendrinti → Įtraukti į pradžios ekraną"; Android – „Įdiegti kaip programėlę"; mygtukas grįžti į pilną ekraną;
  svečio priminimas susieti paskyrą; Stripe grįžimo pranešimai; `/sw.js` media kešas.
- `src/lib/digital/platform.ts` – `getPlatform()`: android | ios | steam | web.
- Rubinai naršyklėje: Stripe Checkout (`webPay.ts`, `RubyPacks.tsx`): tik su paskyra (svečiui – paskyros susiejimas),
  14 d. atsisakymo teisės varnelė, kainos tos pačios kaip Steam / Google Play. Kol `WEB_PAY_ENABLED = false`
  (`src/lib/digital/webPay.ts`) – mato tik admin / tester.
- Edge fn `create-checkout` (sukuria Checkout, Stripe Tax įjungtas) ir `stripe-webhook` (įskaito rubinus,
  grąžinimas / ginčas – atima). Migracija `20261219_stripe_web_purchases.sql`.
- `/admin/purchases` – visų platformų pirkimai.
- Įrankiai: `web-release.bat` (beta / prod / rollback / status), `media-r2.bat`, `tools/stripe-setup.mjs`.

## A. Supabase
1. SQL Editor → paleisti `supabase/migrations/20261219_stripe_web_purchases.sql`.
2. Authentication → URL Configuration → Redirect URLs: pridėti `https://play.ravenof.lt/**` ir `https://beta.play.ravenof.lt/**`
   (kitaip el. pašto patvirtinimo / Google prisijungimo nuorodos web'e neveiks).

## B. Stripe (ta pati paskyra kaip WooCommerce)
1. Įjungti **Test mode**.
2. Settings → Tax: įmonės adresas (MB Daiktų dėžutė), Registrations → pridėti **EU OSS (Lithuania)** ir Lietuvą.
   Numatytas produkto mokesčio kodas – „Electronically supplied services".
3. Developers → API keys → Secret key (`sk_test_…`) įrašyti į `.env.publish.local`: `STRIPE_SECRET_KEY=sk_test_...`
4. Developers → Webhooks → Add endpoint:
   `https://hrfkelcoxnfpvdynkxtw.supabase.co/functions/v1/stripe-webhook`
   įvykiai: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `charge.refunded`, `charge.dispute.created`.
   Nukopijuoti Signing secret (`whsec_…`).
5. Settings → Emails → įjungti „Successful payments" kvitus klientams.

## C. Cloudflare R2 (media)
1. R2 → Create bucket `ravenof-media`.
2. Bucket → Settings → **CORS policy**:
   ```json
   [{"AllowedOrigins":["https://play.ravenof.lt","https://beta.play.ravenof.lt","http://localhost:5173"],"AllowedMethods":["GET","HEAD"],"AllowedHeaders":["*"],"MaxAgeSeconds":86400}]
   ```
3. Viešas adresas:
   - testui galima **Public Development URL** (`https://pub-….r2.dev/`) – jį įrašyti į `RAVENOF_WEB_MEDIA_BASE`;
   - prieš atidarant visiems – **Custom domain `media.ravenof.lt`** (reikia, kad ravenof.lt DNS būtų Cloudflare;
     perkeliant DNS iš Hostinger – perkopijuoti VISUS įrašus, ypač MX / DKIM / Google TXT).
4. R2 → Manage API tokens → Create (Object Read & Write, tik šiam bucket'ui) → į `.env.publish.local`:
   `R2_ACCOUNT_ID=...`, `R2_ACCESS_KEY_ID=...`, `R2_SECRET_ACCESS_KEY=...`, `RAVENOF_WEB_MEDIA_BASE=https://media.ravenof.lt/`

## D. Vercel (Pro)
1. Naujas projektas `ravenof-play` be Git (komanda: `npx vercel project add ravenof-play`).
2. Projektas → Settings → **Deployment Protection → Vercel Authentication: Disabled** (kitaip testeriams beta prašys Vercel prisijungimo).
3. Settings → Domains: pridėti `play.ravenof.lt` ir `beta.play.ravenof.lt`. DNS (Hostinger arba Cloudflare):
   `CNAME play → cname.vercel-dns.com`, `CNAME beta.play → cname.vercel-dns.com`.
4. Account Settings → Tokens → naujas tokenas. `.env.publish.local`:
   `VERCEL_TOKEN=...`, `VERCEL_ORG_ID=...` (Team / Owner ID), `VERCEL_WEB_PROJECT_ID=prj_...` (Project → Settings → General).

## E. Testas (Stripe test mode)
- `.\web-release.bat beta` → https://beta.play.ravenof.lt (prisijungti admin arba tester paskyra).
- PC Chrome / Edge / Firefox, Android Chrome (įdiegti kaip programėlę), iPhone Safari (Įtraukti į pradžios ekraną), iPad.
- Parduotuvė → Rubinai → pirkti; test kortelė `4242 4242 4242 4242`, bet kokia ateities data, CVC 123.
  Rubinai turi atsirasti per kelias sekundes; `/admin/purchases` – įrašas „Web (Stripe)".
- Stripe Dashboard → Payments → Refund → rubinai atimami, `/admin/purchases` būsena `refunded (refund)`.

## F. Atidarymas visiems
1. Stripe → Live mode: `sk_live_…` į `.env.publish.local` ir Supabase secret, live webhook (tas pats URL) → naujas `whsec_…`.
2. `node tools\stripe-setup.mjs` su live raktu → `tools\stripe-prices.sql` paleisti SQL Editor'iuje.
3. `src/lib/digital/webPay.ts`: `WEB_PAY_ENABLED = true` → commit + `web-release.bat beta` → patikrinti → `web-release.bat prod`.
4. ravenof.lt `/terms` ir `/privacy` – pridėti web pirkimų skyrių (tekstai žemiau), ravenof.lt – mygtukas „Žaisti naršyklėje".
5. Google Play / Steam versijose nuorodų į web parduotuvę nedėti (taisyklės).

## Teisiniai tekstai (įklijuoti per WordPress)
**/terms – LT:** „Pirkimai naršyklėje. Žaidžiant https://play.ravenof.lt rubinus galima įsigyti per Stripe. Kainos nurodytos eurais su PVM.
Rubinai yra skaitmeninis turinys, pateikiamas iš karto po apmokėjimo; prieš apmokėdamas žaidėjas aiškiai sutinka su tuo ir patvirtina,
kad praranda teisę atsisakyti sutarties per 14 dienų. Jei mokėjimas grąžinamas arba užginčijamas, už jį suteikti rubinai atimami.
Rubinai nėra keičiami į pinigus ir neperleidžiami. Klausimai – info@ravenof.lt."
**/terms – EN:** "Purchases in the browser. When playing at https://play.ravenof.lt, rubies can be bought via Stripe. Prices are in euros
and include VAT. Rubies are digital content delivered immediately after payment; before paying, the player expressly agrees to this and
acknowledges losing the 14-day right of withdrawal. If a payment is refunded or disputed, the rubies granted for it are removed.
Rubies cannot be exchanged for money or transferred. Questions: info@ravenof.lt."
**/privacy – LT:** „Mokėjimus naršyklėje tvarko Stripe Payments Europe, Ltd. (Airija). Mes negauname kortelės duomenų – saugome tik
pirkimo įrašą (paketą, sumą, šalį PVM apskaitai, mokėjimo identifikatorių ir laiką). Duomenys saugomi apskaitos tikslais teisės aktų nustatytą laiką."
**/privacy – EN:** "Browser payments are processed by Stripe Payments Europe, Ltd. (Ireland). We do not receive card details – we only
store the purchase record (package, amount, country for VAT accounting, payment ID and time). Records are kept for accounting purposes
for the period required by law."

## Komandos (PowerShell, po A–D)
```powershell
cd "C:\Users\Administrator\Documents\Claude\Projects\Ravenof kortų portalas\ravenof-portal"
npx supabase login
npx supabase functions deploy create-checkout --project-ref hrfkelcoxnfpvdynkxtw
npx supabase functions deploy stripe-webhook --no-verify-jwt --project-ref hrfkelcoxnfpvdynkxtw
npx supabase secrets set STRIPE_SECRET_KEY=sk_test_XXXX STRIPE_WEBHOOK_SECRET=whsec_XXXX --project-ref hrfkelcoxnfpvdynkxtw
node tools\stripe-setup.mjs
Get-Content .\tools\stripe-prices.sql
.\media-r2.bat
.\web-release.bat beta
```
`stripe-prices.sql` turinį paleisti Supabase SQL Editor'iuje.
