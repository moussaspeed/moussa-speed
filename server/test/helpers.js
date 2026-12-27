/* أدوات مشتركة للاختبارات: تشغيل السيرفر + عميل HTTP بكوكيز */
'use strict';
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const SERVER_DIR = path.resolve(__dirname, '..');

function startServer(opts) {
  const env = Object.assign({}, process.env, opts.env || {});
  env.PORT = String(opts.port);
  env.HOST = '127.0.0.1';
  const args = (opts.preload ? ['-r', opts.preload] : []).concat(['server.js']);
  const child = spawn(process.execPath, args, { cwd: SERVER_DIR, env, stdio: ['ignore', 'pipe', 'pipe'] });
  const logs = [];
  child.stdout.on('data', (d) => logs.push(String(d)));
  child.stderr.on('data', (d) => logs.push(String(d)));
  return { child, logs };
}

async function waitForHealth(base, tries) {
  for (let i = 0; i < (tries || 80); i++) {
    try {
      const r = await fetch(base + '/api/health');
      if (r.ok) return await r.json();
    } catch (e) { /* لسه بيقوم */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('server did not start');
}

function client(base) {
  let cookie = '';
  async function call(method, path, body, extraHeaders) {
    const headers = Object.assign({}, extraHeaders || {});
    if (cookie) headers.cookie = cookie;
    if (body !== undefined && !headers['content-type']) headers['content-type'] = 'application/json';
    const res = await fetch(base + path, {
      method, headers,
      body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body))
    });
    const setCookie = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    if (setCookie.length) cookie = setCookie.map((c) => c.split(';')[0]).join('; ');
    let json = null;
    try { json = await res.json(); } catch (e) { json = null; }
    return { status: res.status, body: json };
  }
  return {
    get: (p) => call('GET', p),
    post: (p, b, h) => call('POST', p, b === undefined ? {} : b, h),
    patch: (p, b, h) => call('PATCH', p, b === undefined ? {} : b, h),
    put: (p, b, h) => call('PUT', p, b === undefined ? {} : b, h),
    del: (p, h) => call('DELETE', p, {}, h),
    get cookie() { return cookie; }
  };
}

function tmpDb(name) {
  const file = path.join('/tmp', 'ms-test-' + (name || 'db') + '-' + process.pid + '.db');
  for (const suffix of ['', '-wal', '-shm']) { try { fs.rmSync(file + suffix, { force: true }); } catch (e) {} }
  return file;
}

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? '  ->  ' + JSON.stringify(extra) : '')); }
}
function summary(label) {
  console.log('\n' + label + ': ' + pass + ' passed, ' + fail + ' failed');
  return fail;
}

module.exports = { startServer, waitForHealth, client, tmpDb, check, summary, SERVER_DIR };
