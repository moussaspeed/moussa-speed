/* المخزن: حالة التطبيق من السيرفر (بدل localStorage) */
(function () {
  'use strict';

  const STATUS = {
    review:    { label: 'قيد المراجعة', short: 'مراجعة' },
    ready:     { label: 'جاهز للاستلام', short: 'جاهز' },
    transit:   { label: 'في الطريق', short: 'في الطريق' },
    delivered: { label: 'تم التسليم', short: 'مسلّمة' },
    postponed: { label: 'تأجيل', short: 'مؤجلة' },
    returned:  { label: 'مرتجع', short: 'مرتجعة' }
  };
  const STATUS_ORDER = ['review', 'ready', 'transit', 'delivered', 'postponed', 'returned'];

  let db = null;
  let lastSync = null;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  /* شريط بسيط بيظهر لو السيرفر بيفوق (cold start على الخطط المجانية) */
  let bannerEl = null;
  function banner(show, msg) {
    if (!document.body) return;
    if (!bannerEl) {
      bannerEl = document.createElement('div');
      bannerEl.className = 'net-banner';
      document.body.appendChild(bannerEl);
    }
    bannerEl.textContent = msg || '';
    bannerEl.classList.toggle('on', !!show);
  }

  /* السيرفر المجاني بينام، وأول طلب بعد النوم بياخد لحد ٥٠ ثانية.
     فبنجرّب كتير وبنتحلّى: الرسالة بتقول إنه بيصحى، مش إنه باظ. */
  const WAKE_MSG = 'السيرفر بيصحى… استنى ثانية';
  const TRY_TIMEOUT_MS = 25000;      // لو الطلب اتعلّق أكتر من كده، نعيده
  const sleepPlan = (i) => Math.min(5000, 900 + i * 900);

  async function fetchOnce(path, o, timeoutMs) {
    const ctl = (timeoutMs && typeof AbortController !== 'undefined') ? new AbortController() : null;
    let timer = null;
    const opts = Object.assign({}, o);
    if (ctl) {
      opts.signal = ctl.signal;
      timer = setTimeout(() => { try { ctl.abort(); } catch (e) {} }, timeoutMs);
    }
    try { return await fetch(path, opts); }
    finally { if (timer) clearTimeout(timer); }
  }

  async function api(path, opts) {
    const o = Object.assign({ credentials: 'same-origin', headers: {} }, opts || {});
    const quiet = !!o.quiet;
    const maxTries = o.tries || (o.method && o.method !== 'GET' ? 1 : 14);
    if (o.quiet) delete o.quiet;
    if (o.tries) delete o.tries;
    if (o.body !== undefined) {
      o.headers['Content-Type'] = 'application/json';
      o.body = JSON.stringify(o.body);
    }
    const isGet = !o.method || o.method === 'GET';
    let lastErr = null;

    for (let i = 0; i < maxTries; i++) {
      let res = null;
      try {
        res = await fetchOnce(path, o, isGet ? TRY_TIMEOUT_MS : 0);
      } catch (e) {
        lastErr = new Error(WAKE_MSG);
        lastErr.code = 'OFFLINE';
        lastErr.waking = true;
        if (isGet && i < maxTries - 1) {
          if (!quiet) banner(true, WAKE_MSG);
          await sleep(sleepPlan(i));
          continue;
        }
        if (!quiet) banner(false);
        throw lastErr;
      }

      /* 502/503/504 = السيرفر لسه بيصحى أو بيرستر */
      if ((res.status === 502 || res.status === 503 || res.status === 504) && isGet && i < maxTries - 1) {
        if (!quiet) banner(true, WAKE_MSG);
        await sleep(sleepPlan(i));
        continue;
      }
      if (!quiet) banner(false);

      let data = null;
      try { data = await res.json(); } catch (e) { data = null; }
      if (!res.ok) {
        const err = new Error((data && data.message) || 'حصل خطأ');
        err.status = res.status;
        err.code = (data && data.error) || 'ERROR';
        throw err;
      }
      return data;
    }
    if (!quiet) banner(false);
    throw lastErr || new Error(WAKE_MSG);
  }

  function applyShipment(s) {
    if (!db) return;
    const i = db.shipments.findIndex((x) => x.id === s.id);
    if (i >= 0) db.shipments[i] = s;
    else db.shipments.unshift(s);
  }

  async function boot() {
    try {
      const r = await api('/api/bootstrap');
      db = r;
      lastSync = r.serverTime;
      return r;
    } catch (e) {
      if (e.status === 401) { db = null; lastSync = null; return null; }
      throw e;
    }
  }

  async function login(identifier, pin) {
    await api('/api/auth/login', { method: 'POST', body: { identifier, pin } });
    return boot();
  }

  async function logout() {
    try { await api('/api/auth/logout', { method: 'POST', body: {} }); } catch (e) { /* تجاهل */ }
    db = null;
    lastSync = null;
  }

  /* سحب التغييرات اللي حصلت من أجهزة تانية */
  async function pollChanges() {
    if (!db || !lastSync) return false;
    const r = await api('/api/changes?since=' + encodeURIComponent(lastSync), { quiet: true, tries: 3 });
    lastSync = r.serverTime;
    let changed = false;
    /* لو صلاحياتي اتغيّرت، نعيد تحميل الجلسة عشان القوايم والشاشات تتظبط فورًا */
    if (Array.isArray(r.perms)) {
      const mine = (db.me.perms || []).slice().sort().join(',');
      const theirs = r.perms.slice().sort().join(',');
      if (mine !== theirs) {
        await boot();
        return true;
      }
    }
    (r.shipments || []).forEach((s) => {
      const old = db.shipments.find((x) => x.id === s.id);
      if (!old || old.updatedAt !== s.updatedAt || old.status !== s.status || old.codCollected !== s.codCollected) {
        applyShipment(s);
        changed = true;
      }
    });
    return changed;
  }

  const get = () => db;
  const me = () => (db ? db.me : null);
  const isAdmin = () => !!db && db.me.role === 'admin';
  const merchantById = (id) => (db ? db.merchants.find((m) => m.id === id) || null : null);
  const courierById = (id) => (db ? db.couriers.find((c) => c.id === id) || null : null);
  const govFee = (name) => {
    const g = db ? db.governorates.find((x) => x.name === name) : null;
    return g ? g.fee : 0;
  };

  /* ---------- عمليات بتتسجل على السيرفر ---------- */
  async function addShipment(data) {
    const r = await api('/api/shipments', { method: 'POST', body: data });
    applyShipment(r.shipment);
    return r.shipment;
  }

  async function setStatus(id, status, note) {
    const r = await api('/api/shipments/' + encodeURIComponent(id) + '/status', {
      method: 'PATCH', body: { status, note: note || '' }
    });
    applyShipment(r.shipment);
    return r.shipment;
  }

  async function collect(id) {
    const r = await api('/api/shipments/' + encodeURIComponent(id) + '/collect', { method: 'POST', body: {} });
    applyShipment(r.shipment);
    return r.shipment;
  }

  async function assignCourier(id, courierId) {
    const r = await api('/api/shipments/' + encodeURIComponent(id) + '/courier', {
      method: 'PATCH', body: { courierId: courierId || null }
    });
    applyShipment(r.shipment);
    return r.shipment;
  }

  async function bulkStatus(ids, status) {
    const r = await api('/api/shipments/bulk-status', { method: 'POST', body: { ids: ids, status } });
    (r.shipments || []).forEach(applyShipment);
    return r.updated;
  }

  async function setGovFee(name, fee) {
    const r = await api('/api/rates/' + encodeURIComponent(name), { method: 'PATCH', body: { fee: Number(fee) || 0 } });
    const g = db.governorates.find((x) => x.name === r.governorate.name);
    if (g) g.fee = r.governorate.fee;
    return r.governorate;
  }

  async function audit(limit) {
    const r = await api('/api/audit?limit=' + (limit || 100));
    return r.entries || [];
  }

  /* ---------- المرحلة التانية: التاجر والفلوس ---------- */
  async function merchantRates() {
    return api('/api/merchant/rates');
  }
  async function merchantCreateShipment(data) {
    const r = await api('/api/merchant/shipments', { method: 'POST', body: data });
    applyShipment(r.shipment);
    return r.shipment;
  }
  async function pickups() {
    const r = await api('/api/pickups');
    return r.pickups || [];
  }
  async function createPickup(data) {
    const r = await api('/api/merchant/pickups', { method: 'POST', body: data });
    return r.pickup;
  }
  async function setPickupStatus(id, status) {
    const r = await api('/api/pickups/' + encodeURIComponent(id), { method: 'PATCH', body: { status } });
    return r.pickup;
  }
  async function statement(params) {
    const p = params || {};
    const qs = [];
    if (p.merchantId) qs.push('merchantId=' + encodeURIComponent(p.merchantId));
    if (p.from) qs.push('from=' + encodeURIComponent(p.from));
    if (p.to) qs.push('to=' + encodeURIComponent(p.to));
    return api('/api/merchant/statement' + (qs.length ? '?' + qs.join('&') : ''));
  }
  async function moneySummary(date) {
    return api('/api/money/summary' + (date ? '?date=' + encodeURIComponent(date) : ''));
  }
  async function courierCash() {
    return api('/api/courier/cash');
  }
  async function reportHandover(note) {
    return api('/api/courier/handover', { method: 'POST', body: { note: note || '' } });
  }
  async function createHandover(courierId, note) {
    return api('/api/handovers', { method: 'POST', body: { courierId, note: note || '' } });
  }
  async function confirmHandover(id) {
    return api('/api/handovers/' + encodeURIComponent(id) + '/confirm', { method: 'POST', body: {} });
  }

  /* ---------- المستخدمون (إدارة فقط) ---------- */
  async function users() {
    return api('/api/users');
  }
  async function createUser(data) {
    return api('/api/users', { method: 'POST', body: data });
  }
  async function updateUser(id, data) {
    return api('/api/users/' + encodeURIComponent(id), { method: 'PATCH', body: data });
  }
  async function jobTitles() {
    const r = await api('/api/job-titles');
    return { titles: r.titles || [], catalogue: r.catalogue || [] };
  }
  async function createJobTitle(data) {
    const body = typeof data === 'string' ? { name: data } : data;
    const r = await api('/api/job-titles', { method: 'POST', body });
    return r.title;
  }
  async function updateJobTitle(id, data) {
    const body = typeof data === 'string' ? { name: data } : data;
    const r = await api('/api/job-titles/' + encodeURIComponent(id), { method: 'PATCH', body });
    return r.title;
  }
  async function deleteJobTitle(id) {
    return api('/api/job-titles/' + encodeURIComponent(id), { method: 'DELETE', body: {} });
  }
  async function payouts(merchantId) {
    const r = await api('/api/payouts' + (merchantId ? '?merchantId=' + encodeURIComponent(merchantId) : ''));
    return r.payouts || [];
  }
  async function createPayout(data) {
    return api('/api/payouts', { method: 'POST', body: data });
  }
  async function reversePayout(id, note) {
    return api('/api/payouts/' + encodeURIComponent(id) + '/reverse', { method: 'POST', body: { note } });
  }
  async function handovers() {
    const r = await api('/api/handovers');
    return r.handovers || [];
  }
  async function setUserPin(id, pin) {
    return api('/api/users/' + encodeURIComponent(id) + '/pin', { method: 'POST', body: { pin } });
  }

  /* ---------- صور الناس ---------- */
  function setRowPhoto(owner, photo) {
    if (!db) return;
    const parts = String(owner).split(':');
    const kind = parts[0];
    const id = parts[1];
    if (kind === 'courier') { const c = db.couriers.find((x) => x.id === id); if (c) c.photo = photo; }
    else if (kind === 'merchant') { const m = db.merchants.find((x) => x.id === id); if (m) m.photo = photo; }
    if (db.me && db.me.photoOwner === owner) db.me.photo = photo;
  }
  async function setPhoto(owner, dataUrl) {
    const r = await api('/api/photos/' + encodeURIComponent(owner), { method: 'PUT', body: { dataUrl } });
    setRowPhoto(owner, r.photo);
    return r.photo;
  }
  async function removePhoto(owner) {
    const r = await api('/api/photos/' + encodeURIComponent(owner), { method: 'DELETE', body: {} });
    setRowPhoto(owner, null);
    return null;
  }

  /* ---------- الناس والأوراق ---------- */
  async function people(ceo) {
    return api(ceo ? '/api/ceo/people' : '/api/people');
  }
  async function docTypes(scope) {
    const r = await api('/api/doc-types?scope=' + encodeURIComponent(scope || 'courier'));
    return r.types || [];
  }
  async function createDocType(name, scope) {
    const r = await api('/api/doc-types', { method: 'POST', body: { name, scope: scope || 'courier' } });
    return r.type;
  }
  async function updateDocType(id, data) {
    const r = await api('/api/doc-types/' + encodeURIComponent(id), { method: 'PATCH', body: data });
    return r.type;
  }
  async function deleteDocType(id) {
    return api('/api/doc-types/' + encodeURIComponent(id), { method: 'DELETE', body: {} });
  }
  /* صاحب الأوراق زي ما هو: 'courier:c1' أو 'user:u-x' أو 'company:co1' */
  const docBase = (subject) => '/api/people/' + encodeURIComponent(subject) + '/documents';
  async function documents(subject) {
    return api(docBase(subject));
  }
  async function setDocStatus(subject, typeId, status, note) {
    return api(docBase(subject) + '/' + encodeURIComponent(typeId), { method: 'PATCH', body: { status, note: note || '' } });
  }
  async function attachDocFile(subject, typeId, dataUrl, filename) {
    return api(docBase(subject) + '/' + encodeURIComponent(typeId) + '/file', { method: 'PUT', body: { dataUrl, filename } });
  }
  async function removeDocFile(subject, typeId) {
    return api(docBase(subject) + '/' + encodeURIComponent(typeId) + '/file', { method: 'DELETE', body: {} });
  }

  /* ---------- الشركات المتعاقدة ---------- */
  async function companies() {
    return api('/api/companies');
  }
  async function companyDetail(id) {
    return api('/api/companies/' + encodeURIComponent(id));
  }
  async function createCompany(data) {
    const r = await api('/api/companies', { method: 'POST', body: data });
    return r.company;
  }
  async function updateCompany(id, data) {
    const r = await api('/api/companies/' + encodeURIComponent(id), { method: 'PATCH', body: data });
    return r.company;
  }
  async function setCompanyRate(id, governorate, fee) {
    const r = await api('/api/companies/' + encodeURIComponent(id) + '/rate', { method: 'PATCH', body: { governorate, fee } });
    return r.rates || [];
  }
  async function companyShipment(id, data) {
    const r = await api('/api/companies/' + encodeURIComponent(id) + '/shipments', { method: 'POST', body: data });
    applyShipment(r.shipment);
    return r.shipment;
  }

  /* ---------- حاسبة الشحن: حساب بس، مفيش أي تسجيل ---------- */
  async function calcOptions() {
    return api('/api/calc/options');
  }
  async function calcQuote(params) {
    const qs = new URLSearchParams();
    Object.keys(params || {}).forEach((k) => {
      const v = params[k];
      if (v !== null && v !== undefined && v !== '') qs.set(k, String(v));
    });
    const r = await api('/api/calc/quote?' + qs.toString());
    return r.quote;
  }

  window.MS_STORE = {
    STATUS, STATUS_ORDER,
    boot, login, logout, pollChanges,
    get, me, isAdmin, merchantById, courierById, govFee,
    addShipment, setStatus, collect, assignCourier, bulkStatus, setGovFee, audit,
    merchantRates, merchantCreateShipment, pickups, createPickup, setPickupStatus,
    statement, moneySummary, courierCash, reportHandover, createHandover, confirmHandover,
    users, createUser, updateUser, setUserPin, handovers,
    jobTitles, createJobTitle, updateJobTitle, deleteJobTitle,
    payouts, createPayout, reversePayout,
    setPhoto, removePhoto, people, docTypes, createDocType, updateDocType, deleteDocType,
    documents, setDocStatus, attachDocFile, removeDocFile,
    companies, companyDetail, createCompany, updateCompany, setCompanyRate, companyShipment,
    calcOptions, calcQuote
  };
})();
