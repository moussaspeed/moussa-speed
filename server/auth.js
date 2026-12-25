/* الجلسات وتسجيل الدخول — فوق واجهة التخزين */
'use strict';
const crypto = require('node:crypto');
const { verifyPin } = require('./seed');

const SESSION_COOKIE = 'ms_session';
const SESSION_DAYS = Number(process.env.SESSION_DAYS || 30);

/* حد بسيط لمحاولات الدخول: 8 محاولات كل 10 دقايق لكل (رقم + IP) */
const attempts = new Map();
const WINDOW_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 8;

const key = (id, ip) => String(id || '') + '|' + String(ip || '');
function tooMany(id, ip) {
  const rec = attempts.get(key(id, ip));
  if (!rec) return false;
  if (Date.now() - rec.first > WINDOW_MS) { attempts.delete(key(id, ip)); return false; }
  return rec.count >= MAX_ATTEMPTS;
}
function noteAttempt(id, ip, ok) {
  const k = key(id, ip);
  if (ok) { attempts.delete(k); return; }
  const rec = attempts.get(k);
  if (!rec || Date.now() - rec.first > WINDOW_MS) attempts.set(k, { first: Date.now(), count: 1 });
  else rec.count++;
}
const cleaner = setInterval(() => {
  const cut = Date.now() - WINDOW_MS;
  for (const [k, v] of attempts) if (v.first < cut) attempts.delete(k);
}, 60 * 1000);
if (cleaner.unref) cleaner.unref();

function parseCookies(header) {
  const out = {};
  String(header || '').split(';').forEach((part) => {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  });
  return out;
}

function makeCookie(token, expires) {
  const bits = [SESSION_COOKIE + '=' + token, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Expires=' + expires.toUTCString()];
  if (process.env.COOKIE_SECURE === '1') bits.push('Secure');
  return bits.join('; ');
}
function clearCookie() {
  const bits = [SESSION_COOKIE + '=', 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0'];
  if (process.env.COOKIE_SECURE === '1') bits.push('Secure');
  return bits.join('; ');
}

async function logAudit(repo, e) {
  await repo.run(`INSERT INTO audit_log (at, user_id, user_name, role, action, entity, entity_id, from_value, to_value, ip, detail)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    [new Date().toISOString(), e.user_id || null, e.user_name || null, e.role || null,
      e.action, e.entity || null, e.entity_id || null,
      e.from_value == null ? null : String(e.from_value),
      e.to_value == null ? null : String(e.to_value),
      e.ip || null, e.detail ? JSON.stringify(e.detail) : null]);
}

async function login(repo, { identifier, pin, ip, ua }) {
  if (tooMany(identifier, ip)) {
    return { status: 429, body: { error: 'TOO_MANY', message: 'محاولات كتير. جرّب تاني بعد ١٠ دقايق.' } };
  }
  const id = String(identifier || '').trim();
  const user = id
    ? await repo.get('SELECT * FROM users WHERE active = 1 AND (phone = ? OR username = ?)', [id, id])
    : null;
  const ok = !!user && verifyPin(pin, user.pin_hash);
  noteAttempt(identifier, ip, ok);

  if (!ok) {
    await logAudit(repo, {
      user_id: user ? user.id : null,
      user_name: user ? user.name : String(identifier || '').slice(0, 40),
      role: user ? user.role : null, action: 'login_failed', ip
    });
    return { status: 401, body: { error: 'BAD_CREDENTIALS', message: 'رقم الموبايل أو الرقم السري غلط.' } };
  }

  const token = crypto.randomBytes(32).toString('base64url');
  const created = new Date();
  const expires = new Date(created.getTime() + SESSION_DAYS * 86400000);
  await repo.run('INSERT INTO sessions (token, user_id, created_at, expires_at, ip, user_agent) VALUES (?,?,?,?,?,?)',
    [token, user.id, created.toISOString(), expires.toISOString(), ip || null, String(ua || '').slice(0, 200)]);
  await repo.run('UPDATE users SET last_login_at = ? WHERE id = ?', [created.toISOString(), user.id]);
  await logAudit(repo, { user_id: user.id, user_name: user.name, role: user.role, action: 'login', ip });

  return { status: 200, body: { ok: true, user: publicUser(user) }, cookie: makeCookie(token, expires) };
}

async function userFromRequest(repo, req) {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  if (!token) return null;
  const row = await repo.get(`SELECT s.token, s.expires_at, u.* FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token = ? AND u.active = 1`, [token]);
  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    await repo.run('DELETE FROM sessions WHERE token = ?', [token]);
    return null;
  }
  return Object.assign({}, row, { token });
}

async function logout(repo, token) {
  if (token) await repo.run('DELETE FROM sessions WHERE token = ?', [token]);
}

function publicUser(u) {
  return {
    id: u.id, role: u.role, name: u.name,
    phone: u.phone || null,
    courierId: u.courier_id || null,
    merchantId: u.merchant_id || null,
    jobTitleId: u.job_title_id || null
  };
}

module.exports = { login, logout, userFromRequest, publicUser, logAudit, parseCookies, clearCookie, SESSION_COOKIE };
