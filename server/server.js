/* موسى سبيد — السيرفر: ملفات ثابتة + API، بدون أي مكتبات خارجية (SQLite محلي أو Postgres مستضاف) */
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const url = require('node:url');

const { createRepo } = require('./repo');
const { seedIfEmpty } = require('./seed');
const A = require('./auth');
const API = require('./api');

const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.HOST || '0.0.0.0';
const ROOT = path.resolve(__dirname, '..');
const MAX_BODY = 4 * 1024 * 1024;

const log = (...a) => console.log(new Date().toISOString(), ...a);
const repo = createRepo();

/* ---------- أدوات الرد ---------- */
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff',
  '.ttf': 'font/ttf', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json'
};

const SEC_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'Permissions-Policy': 'geolocation=(), camera=(self), microphone=()'
};

function sendJson(res, status, obj, extra) {
  const body = JSON.stringify(obj);
  res.writeHead(status, Object.assign({
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store'
  }, SEC_HEADERS, extra || {}));
  res.end(body);
}

/* صورة أو ملف ورقة: بايتات خام بذاكرة طويلة و ETag */
function sendRaw(req, res, raw) {
  const etag = '"' + raw.etag + '"';
  const safeName = String(raw.filename || 'file').replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 60) || 'file';
  const headers = Object.assign({
    'Content-Type': raw.mime,
    'Content-Length': raw.bytes.length,
    'Cache-Control': 'private, max-age=31536000, immutable',
    'ETag': etag,
    'Content-Disposition': (raw.mime === 'application/pdf' ? 'attachment' : 'inline') + '; filename="' + safeName + '"'
  }, SEC_HEADERS);
  if (String(req.headers['if-none-match'] || '') === etag) { res.writeHead(304, headers); return res.end(); }
  res.writeHead(200, headers);
  res.end(req.method === 'HEAD' ? undefined : raw.bytes);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(new API.HttpError(413, 'TOO_LARGE', 'الطلب كبير أوي')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch (e) { reject(new API.HttpError(400, 'BAD_JSON', 'صيغة الطلب غير صحيحة')); }
    });
    req.on('error', reject);
  });
}

/* ---------- المسارات ---------- */
const ROUTES = [
  ['GET', /^\/api\/health$/, async () => ({ status: 200, body: { ok: true, db: repo.kind, time: new Date().toISOString() } })],
  ['POST', /^\/api\/auth\/login$/, async (c) => A.login(c.repo, {
    identifier: (c.body || {}).identifier, pin: (c.body || {}).pin, ip: c.ip, ua: c.req.headers['user-agent']
  })],
  ['POST', /^\/api\/auth\/logout$/, async (c) => {
    await A.logout(c.repo, c.user && c.user.token);
    return { status: 200, body: { ok: true }, cookie: A.clearCookie() };
  }],
  ['GET', /^\/api\/me$/, async (c) => {
    if (!c.user) throw new API.HttpError(401, 'UNAUTHENTICATED', 'مش مسجّل دخول');
    return { status: 200, body: { user: A.publicUser(c.user) } };
  }],
  ['GET', /^\/api\/bootstrap$/, API.bootstrap],
  ['GET', /^\/api\/changes$/, API.changes],
  ['GET', /^\/api\/shipments\/([A-Za-z0-9\-_]+)$/, API.getShipment],
  ['POST', /^\/api\/shipments$/, API.createShipment],
  ['POST', /^\/api\/shipments\/bulk-status$/, API.bulkStatus],
  ['PATCH', /^\/api\/shipments\/([A-Za-z0-9\-_]+)\/status$/, API.setStatus],
  ['POST', /^\/api\/shipments\/([A-Za-z0-9\-_]+)\/collect$/, API.collect],
  ['PATCH', /^\/api\/shipments\/([A-Za-z0-9\-_]+)\/courier$/, API.assignCourier],
  ['PATCH', /^\/api\/rates\/(.+)$/, API.setRate, ['name']],
  ['GET', /^\/api\/calc\/options$/, API.calcOptions],
  ['GET', /^\/api\/calc\/quote$/, API.calcQuote],
  ['GET', /^\/api\/audit$/, API.auditList],
  ['GET', /^\/api\/job-titles$/, API.listJobTitles],
  ['POST', /^\/api\/job-titles$/, API.createJobTitle],
  ['PATCH', /^\/api\/job-titles\/([A-Za-z0-9\-_]+)$/, API.updateJobTitle],
  ['DELETE', /^\/api\/job-titles\/([A-Za-z0-9\-_]+)$/, API.deleteJobTitle],
  ['GET', /^\/api\/users$/, API.listUsers],
  ['GET', /^\/api\/people$/, API.peopleList],
  ['GET', /^\/api\/people\/([A-Za-z0-9:_-]+)\/documents$/, API.subjectDocuments, ['subject']],
  ['PATCH', /^\/api\/people\/([A-Za-z0-9:_-]+)\/documents\/([A-Za-z0-9_-]+)$/, API.setSubjectDocStatus, ['subject', 'typeId']],
  ['PUT', /^\/api\/people\/([A-Za-z0-9:_-]+)\/documents\/([A-Za-z0-9_-]+)\/file$/, API.setSubjectDocFileEndpoint, ['subject', 'typeId']],
  ['DELETE', /^\/api\/people\/([A-Za-z0-9:_-]+)\/documents\/([A-Za-z0-9_-]+)\/file$/, API.removeSubjectDocFileEndpoint, ['subject', 'typeId']],
  ['GET', /^\/api\/ceo\/people$/, API.ceoPeople],
  ['GET', /^\/api\/blobs\/([A-Za-z0-9:_-]+)$/, API.getBlob],
  ['PUT', /^\/api\/photos\/([A-Za-z0-9:_-]+)$/, API.setPhoto, ['owner']],
  ['DELETE', /^\/api\/photos\/([A-Za-z0-9:_-]+)$/, API.removePhoto, ['owner']],
  ['GET', /^\/api\/doc-types$/, API.listDocTypes],
  ['POST', /^\/api\/doc-types$/, API.createDocType],
  ['PATCH', /^\/api\/doc-types\/([A-Za-z0-9_-]+)$/, API.updateDocType],
  ['DELETE', /^\/api\/doc-types\/([A-Za-z0-9_-]+)$/, API.deleteDocType],
  ['GET', /^\/api\/couriers\/([A-Za-z0-9_-]+)\/documents$/, API.courierDocuments],
  ['PATCH', /^\/api\/couriers\/([A-Za-z0-9_-]+)\/documents\/([A-Za-z0-9_-]+)$/, API.setCourierDoc, ['id', 'typeId']],
  ['PUT', /^\/api\/couriers\/([A-Za-z0-9_-]+)\/documents\/([A-Za-z0-9_-]+)\/file$/, API.setCourierDocFile, ['id', 'typeId']],
  ['DELETE', /^\/api\/couriers\/([A-Za-z0-9_-]+)\/documents\/([A-Za-z0-9_-]+)\/file$/, API.removeCourierDocFile, ['id', 'typeId']],
  ['GET', /^\/api\/companies$/, API.listCompanies],
  ['POST', /^\/api\/companies$/, API.createCompany],
  ['GET', /^\/api\/companies\/([A-Za-z0-9_-]+)$/, API.companyDetail],
  ['PATCH', /^\/api\/companies\/([A-Za-z0-9_-]+)$/, API.updateCompany],
  ['PATCH', /^\/api\/companies\/([A-Za-z0-9_-]+)\/rate$/, API.setCompanyRate],
  ['POST', /^\/api\/companies\/([A-Za-z0-9_-]+)\/shipments$/, API.companyCreateShipment],
  ['GET', /^\/api\/companies\/([A-Za-z0-9_-]+)\/documents$/, API.companyDocuments],
  ['PATCH', /^\/api\/companies\/([A-Za-z0-9_-]+)\/documents\/([A-Za-z0-9_-]+)$/, API.setCompanyDoc, ['id', 'typeId']],
  ['PUT', /^\/api\/companies\/([A-Za-z0-9_-]+)\/documents\/([A-Za-z0-9_-]+)\/file$/, API.setCompanyDocFile, ['id', 'typeId']],
  ['DELETE', /^\/api\/companies\/([A-Za-z0-9_-]+)\/documents\/([A-Za-z0-9_-]+)\/file$/, API.removeCompanyDocFile, ['id', 'typeId']],
  ['POST', /^\/api\/users$/, API.createUser],
  ['PATCH', /^\/api\/users\/([A-Za-z0-9\-_]+)$/, API.updateUser],
  ['POST', /^\/api\/users\/([A-Za-z0-9\-_]+)\/pin$/, API.setUserPin],

  // ---- بوابة التاجر ----
  ['GET', /^\/api\/merchant\/rates$/, API.merchantRatesEndpoint],
  ['POST', /^\/api\/merchant\/shipments$/, API.merchantCreateShipment],
  ['GET', /^\/api\/merchant\/pickups$/, API.listPickups],
  ['POST', /^\/api\/merchant\/pickups$/, API.createPickup],
  ['GET', /^\/api\/merchant\/statement$/, API.statement],

  // ---- التحصيل والفلوس ----
  ['GET', /^\/api\/courier\/cash$/, API.courierCash],
  ['POST', /^\/api\/courier\/handover$/, API.createHandover],
  ['GET', /^\/api\/money\/summary$/, API.moneySummary],
  ['GET', /^\/api\/handovers$/, API.listHandovers],
  ['GET', /^\/api\/payouts$/, API.listPayouts],
  ['POST', /^\/api\/payouts$/, API.createPayout],
  ['POST', /^\/api\/payouts\/([A-Za-z0-9\-_]+)\/reverse$/, API.reversePayout],
  ['POST', /^\/api\/handovers$/, API.createHandover],
  ['POST', /^\/api\/handovers\/([A-Za-z0-9\-_]+)\/confirm$/, API.confirmHandover],
  ['GET', /^\/api\/pickups$/, API.listPickups],
  ['PATCH', /^\/api\/pickups\/([A-Za-z0-9\-_]+)$/, API.updatePickup]
];

const DEFAULT_PARAM_NAMES = ['id'];

function matchRoute(method, pathname) {
  for (const [m, re, fn, names] of ROUTES) {
    if (m !== method) continue;
    const hit = re.exec(pathname);
    if (!hit) continue;
    const keys = names || DEFAULT_PARAM_NAMES;
    const params = {};
    hit.slice(1).forEach((v, i) => { params[keys[i] || ('p' + i)] = v; });
    return { fn, params };
  }
  return null;
}

/* ---------- الملفات الثابتة ---------- */
const BLOCKED = [/^\/server(\/|$)/, /^\/node_modules(\/|$)/, /^\/\./, /\/\.\.?\//];

function serveStatic(req, res, pathname) {
  const rel = pathname === '/' ? '/index.html' : pathname;
  if (BLOCKED.some((re) => re.test(rel))) return sendJson(res, 404, { error: 'NOT_FOUND' });
  const full = path.resolve(ROOT, '.' + rel);
  if (!full.startsWith(ROOT + path.sep) && full !== ROOT) return sendJson(res, 404, { error: 'NOT_FOUND' });

  fs.stat(full, (err, st) => {
    if (err || !st.isFile()) return sendJson(res, 404, { error: 'NOT_FOUND', message: 'الصفحة غير موجودة' });
    const ext = path.extname(full).toLowerCase();
    const type = MIME[ext] || 'application/octet-stream';
    const longCache = /\/assets\/(fonts|css|js)\//.test(rel);
    res.writeHead(200, Object.assign({
      'Content-Type': type,
      'Content-Length': st.size,
      /* القشرة: تتخزّن وتتستخدم وهي بتتحدّث في الخلفية، عشان لو السيرفر نايم تبان الصفحة فورًا
         والشاشة تقول «السيرفر بيصحى» بدل ما تفضل بيضا. الأصول كلها متعدّلة بـ ?v= في index.html. */
      'Cache-Control': ext === '.html' ? 'public, max-age=0, stale-while-revalidate=1200'
        : (longCache ? 'public, max-age=86400' : 'no-cache')
    }, SEC_HEADERS));
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(full).pipe(res);
  });
}

/* ---------- السيرفر ---------- */
const server = http.createServer(async (req, res) => {
  const started = Date.now();
  const parsed = url.parse(req.url, true);
  let pathname = parsed.pathname || '/';
  try { pathname = decodeURIComponent(pathname); } catch (_) { return sendJson(res, 400, { error: 'BAD_URL' }); }

  res.on('finish', () => {
    if (pathname.startsWith('/api/')) log(req.method, pathname, res.statusCode, (Date.now() - started) + 'ms');
  });

  if (!pathname.startsWith('/api/')) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return sendJson(res, 405, { error: 'METHOD_NOT_ALLOWED' });
    return serveStatic(req, res, pathname);
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    const origin = req.headers.origin;
    if (origin) {
      let ok = false;
      try { ok = new URL(origin).host === req.headers.host; } catch (_) { ok = false; }
      if (!ok) return sendJson(res, 403, { error: 'BAD_ORIGIN', message: 'طلب من أصل غير مسموح' });
    }
    const ct = String(req.headers['content-type'] || '');
    if (!ct.includes('application/json')) return sendJson(res, 415, { error: 'NEEDS_JSON', message: 'لازم Content-Type: application/json' });
  }

  const route = matchRoute(req.method, pathname);
  if (!route) return sendJson(res, 404, { error: 'NOT_FOUND', message: 'المسار غير موجود' });

  try {
    const body = (req.method === 'POST' || req.method === 'PATCH' || req.method === 'PUT') ? await readBody(req) : {};
    const user = await A.userFromRequest(repo, req);
    const ctx = { repo, req, user, body, params: route.params, ip: clientIp(req), query: parsed.query || {} };
    const out = await route.fn(ctx);
    if (out.raw) return sendRaw(req, res, out.raw);
    sendJson(res, out.status || 200, out.body, out.cookie ? { 'Set-Cookie': out.cookie } : undefined);
  } catch (e) {
    if (e instanceof API.HttpError) return sendJson(res, e.status, { error: e.code, message: e.message });
    log('ERROR', pathname, e && e.stack ? e.stack.split('\n').slice(0, 2).join(' | ') : String(e));
    sendJson(res, 500, { error: 'SERVER_ERROR', message: 'حصل خطأ في السيرفر، جرّب تاني' });
  }
});

function clientIp(req) {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || req.socket.remoteAddress || '';
}

const MIGRATIONS = [
  'ALTER TABLE shipments ADD COLUMN settled_at TEXT',
  'ALTER TABLE shipments ADD COLUMN handover_id TEXT',
  'ALTER TABLE users ADD COLUMN job_title_id TEXT',
  'ALTER TABLE users ADD COLUMN perms_override TEXT',
  'ALTER TABLE job_titles ADD COLUMN perms TEXT',
  'ALTER TABLE users ADD COLUMN email TEXT',
  'CREATE UNIQUE INDEX IF NOT EXISTS ux_users_email ON users(email) WHERE email IS NOT NULL',
  'ALTER TABLE shipments ADD COLUMN company_id TEXT',
  'ALTER TABLE shipments ADD COLUMN company_order_ref TEXT'
];

async function start() {
  for (const m of MIGRATIONS) {
    try { await repo.exec(m); } catch (e) { /* العمود موجود بالفعل */ }
  }
  try {
    await seedIfEmpty(repo, log);
  } catch (e) {
    log('SEED ERROR', e.message);
  }
  try {
    await API.ensureDefaults(repo);
  } catch (e) {
    log('DEFAULTS ERROR', e.message);
  }
  server.listen(PORT, HOST, () => log('موسى سبيد server on http://' + HOST + ':' + PORT + '  db=' + repo.kind));
}
start();

function shutdown(sig) {
  log('shutting down (' + sig + ')');
  server.close(async () => { try { await repo.close(); } catch (_) {} process.exit(0); });
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
