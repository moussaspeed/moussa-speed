/* اختبار من متصفح حقيقي: جلستان منفصلتان (إدارة + مندوب) على نفس الشحنة
   التشغيل: السيرفر لازم يكون شغال، ثم  BASE=http://127.0.0.1:8099/ node test/e2e.js
   محتاج puppeteer-core + كروم. */
const puppeteer = require('puppeteer-core');
const B = process.env.BASE || 'http://127.0.0.1:8080/';

async function login(page, id, pin) {
  await page.goto(B, { waitUntil: 'networkidle0' });
  await page.waitForSelector('#loginForm', { timeout: 15000 });
  await page.type('#lgId', id);
  await page.type('#lgPin', pin);
  await Promise.all([page.click('#lgBtn'), new Promise(r => setTimeout(r, 1200))]);
  await page.waitForFunction(() => !document.querySelector('#loginForm'), { timeout: 15000 });
}

(async () => {
  const browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome', headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--lang=ar-EG']
  });
  const errs = [];
  const out = {};

  // ---------- admin session ----------
  const ctxA = await browser.createBrowserContext();
  const A = await ctxA.newPage();
  await A.setViewport({ width: 1440, height: 900 });
  A.on('pageerror', e => errs.push('A: ' + e.message));
  A.on('console', m => { if (m.type() === 'error') errs.push('A console: ' + m.text()); });

  await A.goto(B, { waitUntil: 'networkidle0' });
  out.loginShown = await A.$('#loginForm') !== null;
  await login(A, '01000000000', '1234');
  out.adminHash = await A.evaluate(() => location.hash);
  out.adminShips = await A.evaluate(() => window.MS_STORE.get().shipments.length);
  out.adminName = await A.evaluate(() => window.MS_STORE.me().name);
  out.adminDashTitle = await A.$eval('.page-title', el => el.textContent.trim());

  // ---------- courier session (separate cookie jar) ----------
  const ctxB = await browser.createBrowserContext();
  const C = await ctxB.newPage();
  await C.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  C.on('pageerror', e => errs.push('C: ' + e.message));
  C.on('console', m => { if (m.type() === 'error') errs.push('C console: ' + m.text()); });

  await login(C, '01012340001', '1111');
  out.courierHash = await C.evaluate(() => location.hash);
  out.courierShips = await C.evaluate(() => window.MS_STORE.get().shipments.length);
  out.courierOwnOnly = await C.evaluate(() => [...new Set(window.MS_STORE.get().shipments.map(s => s.courierId))]);
  out.courierName = await C.evaluate(() => window.MS_STORE.me().name);

  // courier cannot reach admin screens
  await C.goto(B + '#/shipments', { waitUntil: 'networkidle0' });
  await new Promise(r => setTimeout(r, 700));
  out.courierForcedBack = await C.evaluate(() => location.hash);

  // ---------- live propagation: admin changes a shipment, courier sees it ----------
  const target = await A.evaluate(async () => {
    const db = window.MS_STORE.get();
    const s = db.shipments.find(x => x.courierId === 'c1' && x.status === 'ready');
    await window.MS_STORE.setStatus(s.id, 'transit', 'اختبار المزامنة');
    return { id: s.id, status: window.MS_STORE.get().shipments.find(x => x.id === s.id).status };
  });
  out.adminChanged = target;

  const courierBefore = await C.evaluate((id) => {
    const s = window.MS_STORE.get().shipments.find(x => x.id === id);
    return s ? s.status : 'not-in-courier-cache';
  }, target.id);

  await C.evaluate(async () => { await window.MS_STORE.pollChanges(); window.MS.render(); });
  await new Promise(r => setTimeout(r, 500));
  const courierAfter = await C.evaluate((id) => {
    const s = window.MS_STORE.get().shipments.find(x => x.id === id);
    return s ? s.status : 'missing';
  }, target.id);
  out.propagation = { before: courierBefore, after: courierAfter };
  out.cardPillShowsTransit = await C.evaluate((id) => {
    const el = document.querySelector('.m-card[data-id="' + id + '"]');
    return el ? el.querySelector('.pill').textContent.trim() : 'card not visible in this tab';
  }, target.id);

  // ---------- server-side refusals from the courier's own browser ----------
  out.refusals = await C.evaluate(async () => {
    const call = async (path, opts) => {
      const r = await fetch(path, Object.assign({ credentials: 'same-origin', headers: { 'Content-Type': 'application/json' } }, opts));
      let j = null; try { j = await r.json(); } catch (e) {}
      return { status: r.status, code: j && j.error };
    };
    const db = window.MS_STORE.get();
    const notMine = await call('/api/shipments/MS-104286');           // c2 shipment
    const notMineWrite = await call('/api/shipments/MS-104286/status', { method: 'PATCH', body: JSON.stringify({ status: 'transit' }) });
    const prepaid = db.shipments.find(s => s.payment === 'prepaid');
    const prepaidCollect = await call('/api/shipments/' + prepaid.id + '/collect', { method: 'POST', body: '{}' });
    const create = await call('/api/shipments', { method: 'POST', body: JSON.stringify({ customerName: 'x', phone: '01000000000', governorate: 'القاهرة', address: 'ش', merchantId: 'm1', payment: 'cod', cod: 1 }) });
    const audit = await call('/api/audit');
    return { notMine, notMineWrite, prepaidCollect, create, audit, prepaidId: prepaid.id };
  });

  // ---------- anonymous ----------
  const ctxC = await browser.createBrowserContext();
  const An = await ctxC.newPage();
  await An.goto(B + '#/dashboard', { waitUntil: 'networkidle0' });
  out.anonSeesLogin = await An.$('#loginForm') !== null;
  out.anonApi = await An.evaluate(async () => {
    const r = await fetch('/api/bootstrap', { credentials: 'same-origin' });
    return r.status;
  });

  // ---------- admin audit screen ----------
  await A.goto(B + '#/audit', { waitUntil: 'networkidle0' });
  await new Promise(r => setTimeout(r, 900));
  out.auditRows = await A.evaluate(() => document.querySelectorAll('#auditRows tr').length);
  out.auditFirstRow = await A.evaluate(() => {
    const tr = document.querySelector('#auditRows tr');
    return tr ? [...tr.children].map(td => td.textContent.trim().replace(/\s+/g, ' ')).slice(0, 4) : null;
  });

  out.errors = errs;
  console.log(JSON.stringify(out, null, 1));
  await browser.close();
})();
