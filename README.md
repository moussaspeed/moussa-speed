# موسى سبيد — Moussa Speed

Shipping management system for Moussa Speed (Arabic, RTL). One codebase, three roles:
office/admin, courier (phone + PIN) and merchant (username + PIN).

```
index.html            app shell
assets/               CSS, self-hosted Cairo fonts, client JS
  js/data.js          seed data (governorates, couriers, merchants) — used by the server on first boot
  js/store.js         API client
  js/app.js           router, shell, auth gate
  js/views-*.js       admin, courier, merchant and money screens
server/               Node HTTP server (no framework)
  api.js              routes, validation, permissions
  auth.js             sessions, cookies, login rate limit
  seed.js             first-run data + accounts
  repo/               storage interface: SQLite (local) or Postgres (hosted)
  schema/             both dialects
  test/               API contract, adapter contract, browser end-to-end
  deploy/             render.yaml, systemd unit, Dockerfile
```

## Run locally

```bash
cd server
node server.js        # http://localhost:8080 — SQLite in server/data/moussa.db
```

## Deploy (free)

Neon (Postgres, no card) for the database and Render (free web service, no card) for the app.
Set `DATABASE_URL`, `COOKIE_SECURE=1`, `ADMIN_PHONE`, `ADMIN_PIN` in Render's environment.
Details, limits and cold-start behaviour: `server/README.md`.

Production seeds the 27 governorates, the couriers, the merchants and the three logins,
with **no demo shipments** (`SEED_DEMO_SHIPMENTS=0`). Set it to `1` for a populated demo.

## Tests

```bash
cd server
npm test              # API contract + storage adapter
node test/e2e.js      # browser: admin and courier sessions
node test/e2e2.js     # browser: merchant, courier and admin money flows
```
