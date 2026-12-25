# موسى سبيد — السيرفر (Moussa Speed server)

Node + HTTP + a thin storage layer. Two engines behind one interface:

| engine | when | file |
|---|---|---|
| SQLite (`node:sqlite`, built into Node 22) | local development, or a VPS with a disk | `repo/sqlite.js` |
| Postgres (`pg`) | any hosted database: Neon / Supabase / Render / paid | `repo/postgres.js` |

The API code never talks to a database directly — it calls `repo.get / all / run / tx`,
so switching engines is an environment variable, not a rewrite.

```
server/
  server.js          HTTP server: static app + JSON API
  api.js             routes, validation, permissions
  auth.js            sessions, cookies, login rate limit
  seed.js            first-run data + accounts
  repo/index.js      picks the engine (DATABASE_URL decides)
  repo/sqlite.js     SQLite engine
  repo/postgres.js   Postgres engine
  schema/*.sql       the same tables in both dialects
  test/              end-to-end and adapter tests
```

## Run locally

```bash
cd server
node server.js          # http://localhost:8080 , SQLite in ./data/moussa.db
```

No `npm install` needed for the SQLite path — zero dependencies.

Demo accounts (seeded once, change them before real use):

| role | login | PIN |
|---|---|---|
| admin / office | `01000000000` | `1234` |
| courier (محمود سيد) | `01012340001` | `1111` |
| courier (أحمد فتحي) | `01012340002` | `2222` |
| merchant (متجر الياسمين) | `m1` | `9001` |

Every courier gets `<phone>` / `1111..8888` by index; every merchant `m1..m8` / `9001..9008`.

## Stage 2: merchant portal, statements, collections

| area | what it does |
|---|---|
| Merchant portal | own shipments with search and filters, new-shipment form priced from his agreed rates, pickup request, statement |
| Statements | per-merchant running statement: shipments, fees, COD collected, net balance, period filter, printable (A4) |
| Collections | cash held per courier, per shipment, with a handover flow and an audit entry for every step |
| Money screen (admin) | cash with couriers, dues per merchant, today's collections and net |

Endpoints added:

```
GET   /api/merchant/rates              his price list (falls back to the governorate table)
POST  /api/merchant/shipments          creates a shipment; the fee is computed server-side
GET   /api/merchant/statement          ?from&to  (admin: ?merchantId)
GET   /api/merchant/pickups            his pickup requests
POST  /api/merchant/pickups            request a pickup
GET   /api/courier/cash                what he holds + his handover history
POST  /api/courier/handover            report a handover (pending until confirmed)
GET   /api/money/summary               admin money dashboard (?date)
POST  /api/handovers                   admin records a handover (confirmed immediately)
POST  /api/handovers/:id/confirm       admin confirms a reported handover
GET   /api/pickups                     admin list of every pickup request
PATCH /api/pickups/:id                 admin: requested → scheduled → done / cancelled
```

**Handover model.** A courier can only *report* that he handed the cash over; his balance
stays until the office confirms it. The office can also record a handover directly, which
confirms it in one step. Both paths write to `audit_log` and mark the covered shipments
`settled_at`, so a shipment can never be counted twice.

**Money rules.** Courier balance = sum of collected COD on his unsettled shipments.
Merchant net = collected COD − shipping fees (positive: the company owes him).
Today's net = fees of shipments created today − fees of shipments returned today.
Day boundaries use Africa/Cairo, not UTC (`server/tz.js`), so a shipment at 11 PM belongs
to that day.

## Roles and what the server enforces

| | admin | courier | merchant |
|---|---|---|---|
| see all shipments | yes | no — only rows where `courier_id` = his | no — only rows where `merchant_id` = his |
| change status | any status | transit / delivered / postponed / returned, own shipments only, and not after delivered/returned | never |
| collect cash | yes | own shipments only, refused on prepaid and on already-collected | never |
| create shipment / set rates / read audit log | yes | no | no |
| read another merchant's statement or shipments | — | — | never (403) |
| read the money screen / pickups / handovers | yes | own cash only | never |
| confirm a handover | yes | no (report only) | never |

These are server checks, not UI hiding: every one of them is a 403/409 from the API,
proved by `test/api-contract.test.js` and `test/e2e.js`.

Every status change, collection, assignment, rate change and login lands in `audit_log`
with the user id, name, role, IP and time. The admin screen "سجل الحركات" reads it.

## Deploy for free (the plan we recommend)

Two free accounts, no credit card on either:

1. **Neon** — free Postgres. https://neon.tech → sign up with email (verify email), create a project,
   copy the connection string (`postgresql://...?sslmode=require`).
   Free tier: 0.5 GB storage, autosuspends when idle (~0.5 s wake), no card.
2. **Render** — free web service. https://render.com → sign in with GitHub, "New Web Service",
   root directory `server`, build `npm install --omit=dev`, start `node server.js`, plan **Free**.
   Free tier: 512 MB RAM, sleeps after 15 minutes idle, cold start ~30–60 s, no card.

Then in Render → Environment:

```
DATABASE_URL = <the Neon string>
COOKIE_SECURE = 1
ADMIN_PHONE  = <his real phone>
ADMIN_PIN    = <a PIN he chooses>
```

What to expect on the free plan, and how the app handles it:

- **Cold start.** The first request after 15 idle minutes waits 30–60 s. The browser shows
  a gold bar ("السيرفر بيفوق، استنى لحظة…") and retries the request up to five times, then a
  retry screen instead of an error.
- **Database autosuspend.** Neon wakes in about half a second; the first query of a burst is slower.
- **Connection limit.** The pool is capped at 3 connections (`PG_POOL_MAX`).
- **Storage.** 0.5 GB holds roughly 200k shipments at this row size.
- **Not free, avoid:** Render's own free Postgres (deleted after 30 days), Supabase free
  (pauses a project after 7 days of inactivity), Railway (no free tier), Fly.io (card required).

### Deploying to a paid VPS later

Same code, no changes: `DB_CLIENT=sqlite` with a disk, or keep Neon and move only the app.
`deploy/moussa-speed.service` and `deploy/Dockerfile` are ready.

## Security notes

- PINs are stored as scrypt hashes (`scrypt$salt$hash`), never plaintext.
- Session cookie: `HttpOnly`, `SameSite=Lax`, `Secure` when `COOKIE_SECURE=1`, 30 days.
- State-changing requests must be `application/json` and same-origin (CSRF guard).
- Login is rate limited: 8 tries per 10 minutes per phone+IP.
- CSP, `X-Frame-Options: DENY`, `nosniff`, no-referrer on every response.
- The database file and server sources are not served: `/server/*` is blocked at the static layer.
- Change the seeded PINs before handing the app to real couriers, and set `ADMIN_PIN`
  before the very first boot (it is only used while seeding).

## Tests

```bash
node test/api-contract.test.js   # permissions + audit, against a throwaway SQLite db
node test/repo-contract.test.js  # the same API driven through the Postgres adapter
node test/e2e.js                 # two real browser sessions (needs the server running)
node test/e2e2.js                # merchant + courier + admin sessions: portal, handover, isolation
```
