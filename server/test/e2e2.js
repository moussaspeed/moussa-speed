/* اختبار المتصفح للمرحلة التانية: تاجر + مندوب + إدارة على نفس البيانات
   التشغيل: BASE=http://127.0.0.1:8099/ NODE_PATH=/workspace/ms/node_modules node test/e2e2.js */
'use strict';
const puppeteer = require('puppeteer-core');
const B = process.env.BASE || 'http://127.0.0.1:8080/';

const out = {};
const errs = [];
let failed = 0;
function check(name, cond, extra) {
  if (cond) console.log('  ok   ' + name);
  else { failed++; console.log('  FAIL ' + name + (extra ? '  ->  ' + JSON.stringify(extra) : '')); }
}

async function login(page, id, pin) {
  await page.goto(B, { waitUntil: 'networkidle0' });
  await page.waitForSelector('#loginForm', { timeout: 20000 });
  await page.type('#lgId', id);
  await page.type('#lgPin', pin);
  await page.click('#lgBtn');
  await page.waitForFunction(() => !document.querySelector('#loginForm'), { timeout: 20000 });
  await new Promise((r) => setTimeout(r, 500));
}

(async () => {
  const browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome', headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--lang=ar-EG']
  });
  const ctx = async () => browser.createBrowserContext();

  // ---------- admin ----------
  const A = await (await ctx()).newPage();
  await A.setViewport({ width: 1440, height: 900 });
  A.on('pageerror', (e) => errs.push('admin: ' + e.message));
  await login(A, '01000000000', '1234');
  await A.goto(B + '#/money', { waitUntil: 'networkidle0' });
  await new Promise((r) => setTimeout(r, 800));
  const moneyBefore = await A.evaluate(() => {
    const t = [...document.querySelectorAll('.kpi-value')].map((e) => e.textContent.trim());
    return { tiles: t, pending: document.querySelectorAll('[data-confirm]').length };
  });
  out.moneyBefore = moneyBefore;

  // ---------- courier c2 ----------
  const C = await (await ctx()).newPage();
  await C.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  C.on('pageerror', (e) => errs.push('courier: ' + e.message));
  await login(C, '01012340002', '2222');
  await C.goto(B + '#/courier/cash', { waitUntil: 'networkidle0' });
  await new Promise((r) => setTimeout(r, 700));
  const cashBefore = await C.evaluate(() => ({
    amount: document.querySelector('.m-cod-box .v')?.textContent.trim(),
    rows: document.querySelectorAll('.cash-row').length
  }));
  out.courierCash = cashBefore;

  await C.click('#cashGive');
  await new Promise((r) => setTimeout(r, 400));
  await C.click('#ok');
  await new Promise((r) => setTimeout(r, 900));
  const afterReport = await C.evaluate(() => ({
    note: document.querySelector('.m-prepaid-note')?.textContent.trim() || null,
    button: !!document.querySelector('#cashGive')
  }));
  out.afterReport = afterReport;
  check('courier sees a pending-handover note after reporting', !!afterReport.note, afterReport);
  check('the handover button disappears while pending', afterReport.button === false, afterReport);

  // ---------- admin confirms ----------
  await A.reload({ waitUntil: 'networkidle0' });
  await new Promise((r) => setTimeout(r, 1100));
  const pendingRows = await A.evaluate(() => document.querySelectorAll('[data-confirm]').length);
  check('admin sees the pending handover on the money screen', pendingRows >= 1, pendingRows);
  const clicked = await A.evaluate(() => {
    const b = document.querySelector('[data-confirm]');
    if (!b) return false;
    b.click();
    return true;
  });
  if (!clicked) console.log('  (no confirm button found on the money screen)');
  await new Promise((r) => setTimeout(r, 1200));
  const afterConfirm = await A.evaluate(() => ({
    pending: document.querySelectorAll('[data-confirm]').length,
    confirmed: document.body.textContent.includes('متأكد')
  }));
  out.afterConfirm = afterConfirm;
  check('admin confirmation clears the pending row', afterConfirm.pending === pendingRows - 1, afterConfirm);

  // ---------- courier sees zero ----------
  await C.reload({ waitUntil: 'networkidle0' });
  await new Promise((r) => setTimeout(r, 900));
  const cashAfter = await C.evaluate(() => ({
    amount: document.querySelector('.m-cod-box .v')?.textContent.trim(),
    confirmed: document.body.textContent.includes('اتأكد')
  }));
  out.cashAfter = cashAfter;
  check('courier balance is zero after the admin confirms', /^0/.test((cashAfter.amount || '').replace(/\s/g, '')), cashAfter);

  // ---------- merchant ----------
  const M = await (await ctx()).newPage();
  await M.setViewport({ width: 1440, height: 900 });
  M.on('pageerror', (e) => errs.push('merchant: ' + e.message));
  await login(M, 'm1', '9001');
  const mHome = await M.evaluate(() => ({
    hash: location.hash,
    kpis: [...document.querySelectorAll('.kpi-value')].map((e) => e.textContent.trim())
  }));
  out.merchantHome = mHome;
  check('merchant lands on his portal', mHome.hash === '#/merchant', mHome.hash);

  const foreignId = await A.evaluate(() => {
    const db = window.MS_STORE.get();
    const s = db.shipments.find((x) => x.merchantId === 'm2');
    return s ? s.id : null;
  });
  const isolation = await M.evaluate(async (foreignId) => {
    const call = async (p) => {
      const r = await fetch(p, { credentials: 'same-origin' });
      let j = null; try { j = await r.json(); } catch (e) {}
      return { status: r.status, body: j };
    };
    const boot = await call('/api/bootstrap');
    const other = await call('/api/merchant/statement?merchantId=m2');
    const money = await call('/api/money/summary');
    const audit = await call('/api/audit');
    const foreignRead = foreignId ? await call('/api/shipments/' + foreignId) : null;
    return {
      ownMerchants: [...new Set(boot.body.shipments.map((s) => s.merchantId))],
      otherStatement: other.status === 200 ? other.body.merchant.id : other.status,
      money: money.status, audit: audit.status,
      foreignRead: foreignRead ? foreignRead.status : 'none-in-scope',
      foreignId
    };
  }, foreignId);
  out.isolation = isolation;
  check('merchant sees only his own shipments', isolation.ownMerchants.length === 1 && isolation.ownMerchants[0] === 'm1', isolation.ownMerchants);
  check('asking for another merchant statement returns his own', isolation.otherStatement === 'm1', isolation.otherStatement);
  check('merchant cannot read the money summary', isolation.money === 403, isolation.money);
  check('merchant cannot read the audit log', isolation.audit === 403, isolation.audit);
  check('merchant cannot read another merchant shipment (403)', isolation.foreignRead === 403, isolation);

  // ---------- merchant submits a shipment through the UI ----------
  await M.goto(B + '#/merchant/new', { waitUntil: 'networkidle0' });
  await new Promise((r) => setTimeout(r, 700));
  await M.type('#cName', 'اختبار بوابة التاجر');
  await M.type('#cPhone', '01234567890');
  await M.type('#cAddr', '١٢ شارع ٩، المعادي');
  await M.type('#cCod', '1200');
  const calc = await M.evaluate(() => ({
    fee: document.querySelector('#calcFee').textContent.trim(),
    total: document.querySelector('#calcTotal').textContent.trim()
  }));
  out.calculator = calc;
  await M.click('#mSave');
  await new Promise((r) => setTimeout(r, 1500));
  const afterSubmit = await M.evaluate(() => ({
    hash: location.hash,
    first: document.querySelector('#mRows tr')?.textContent.replace(/\s+/g, ' ').trim()
  }));
  out.afterSubmit = afterSubmit;
  check('merchant shipment goes through the form', afterSubmit.hash === '#/merchant/shipments', afterSubmit.hash);
  check('the new shipment is first in his list', (afterSubmit.first || '').includes('اختبار بوابة التاجر'), afterSubmit.first);

  // ---------- merchant pickup request ----------
  await M.goto(B + '#/merchant/pickups', { waitUntil: 'networkidle0' });
  await new Promise((r) => setTimeout(r, 700));
  await M.type('#pPhone', '01223344556');
  await M.type('#pAddr', 'المخزن — ٧ شارع التحرير');
  await M.click('#pSend');
  await new Promise((r) => setTimeout(r, 1200));
  const pickups = await M.evaluate(() => document.querySelectorAll('.pk-item').length);
  check('pickup request appears in his list', pickups >= 1, pickups);

  out.errors = errs;
  console.log('\n' + JSON.stringify(out, null, 1));
  console.log('\ne2e2: ' + (failed ? failed + ' failed' : 'all checks passed'));
  await browser.close();
  process.exitCode = failed ? 1 : 0;
})();
