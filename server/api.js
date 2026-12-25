/* واجهة الـ API — كل التحقق والصلاحيات على السيرفر */
'use strict';
const A = require('./auth');
const TZ = require('./tz');
const { hashPin } = require('./seed');

const STATUSES = ['review', 'ready', 'transit', 'delivered', 'postponed', 'returned'];
const COURIER_STATUSES = ['transit', 'delivered', 'postponed', 'returned'];
const LOCKED_FOR_COURIER = ['delivered', 'returned'];

class HttpError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
const bad = (m) => new HttpError(400, 'BAD_REQUEST', m);
const forbidden = (m) => new HttpError(403, 'FORBIDDEN', m || 'مالكش صلاحية على العملية دي.');
const notFound = (m) => new HttpError(404, 'NOT_FOUND', m || 'الشحنة غير موجودة.');
const conflict = (code, m) => new HttpError(409, code, m);

/* ---------- أدوات ---------- */
function str(v, min, max, field) {
  const s = String(v == null ? '' : v).trim();
  if (s.length < min || s.length > max) throw bad('حقل غير صالح: ' + field);
  return s;
}
function int(v, min, max, field) {
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) throw bad('قيمة غير صالحة: ' + field);
  return Math.round(n);
}
function num(v, min, max, field) {
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) throw bad('قيمة غير صالحة: ' + field);
  return n;
}

async function historyFor(repo, ids) {
  const map = new Map();
  if (!ids.length) return map;
  const marks = ids.map(() => '?').join(',');
  const rows = await repo.all('SELECT shipment_id, status, note, by_name, at FROM shipment_events WHERE shipment_id IN (' + marks + ') ORDER BY seq', ids);
  rows.forEach((r) => {
    if (!map.has(r.shipment_id)) map.set(r.shipment_id, []);
    map.get(r.shipment_id).push({ status: r.status, at: r.at, by: r.by_name || 'النظام', note: r.note || '' });
  });
  return map;
}

function shipJson(r, hist) {
  return {
    id: r.id,
    merchantId: r.merchant_id,
    courierId: r.courier_id,
    customerName: r.customer_name,
    phone: r.phone,
    governorate: r.governorate,
    area: r.area || '',
    address: r.address,
    payment: r.payment,
    cod: Number(r.cod),
    fee: Number(r.fee),
    weight: Number(r.weight),
    pieces: Number(r.pieces),
    item: r.item || '',
    notes: r.notes || '',
    status: r.status,
    codCollected: !!Number(r.cod_collected),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    history: hist || []
  };
}

async function listShipments(repo, where, params) {
  const rows = await repo.all('SELECT * FROM shipments ' + (where ? 'WHERE ' + where : '') + ' ORDER BY created_at DESC', params || []);
  const hist = await historyFor(repo, rows.map((r) => r.id));
  return rows.map((r) => shipJson(r, hist.get(r.id) || []));
}

async function oneShipment(repo, id) {
  const r = await repo.get('SELECT * FROM shipments WHERE id = ?', [id]);
  if (!r) return null;
  const hist = await historyFor(repo, [id]);
  return shipJson(r, hist.get(id) || []);
}

/* ---------- نطاق الرؤية حسب الدور ---------- */
function scopeWhere(user) {
  if (user.role === 'admin' || user.role === 'employee') return { where: '', params: [] };
  if (user.role === 'courier') {
    if (!user.courier_id) throw forbidden();
    return { where: 'courier_id = ?', params: [user.courier_id] };
  }
  if (user.role === 'merchant') {
    if (!user.merchant_id) throw forbidden();
    return { where: 'merchant_id = ?', params: [user.merchant_id] };
  }
  throw forbidden();
}

function canSee(user, ship) {
  if (!user) return false;
  if (user.role === 'admin' || user.role === 'employee') return true;
  if (user.role === 'courier') return ship.courier_id === user.courier_id;
  if (user.role === 'merchant') return ship.merchant_id === user.merchant_id;
  return false;
}

function requireAdmin(user) {
  if (!user) throw new HttpError(401, 'UNAUTHENTICATED', 'لازم تسجّل الدخول الأول.');
  if (user.role !== 'admin') throw forbidden('العملية دي للإدارة بس.');
}
const PERMS = [
  { key: 'shipments.view', label: 'عرض الشحنات', hint: 'يشوف الشحنات ويفتح أي شحنة ويطبع بوليصة' },
  { key: 'shipments.create', label: 'إنشاء شحنة', hint: 'يعمل شحنة جديدة' },
  { key: 'shipments.status', label: 'تغيير حالة الشحنة', hint: 'يغيّر الحالة ويعيّن مندوب' },
  { key: 'couriers.view', label: 'المناديب', hint: 'يشوف المناديب وشحناتهم' },
  { key: 'merchants.view', label: 'التجار', hint: 'يشوف التجار وشحنات كل تاجر' },
  { key: 'pickups.manage', label: 'طلبات الاستلام', hint: 'يشوف طلبات الاستلام ويأكّدها' },
  { key: 'money.view', label: 'الفلوس والتحصيل', hint: 'يشوف النقد والمستحقات وأرقام اليوم' },
  { key: 'money.handover', label: 'تأكيد استلام النقدية', hint: 'يأكّد إن المندوب سلّم الفلوس' },
  { key: 'rates.manage', label: 'أسعار الشحن', hint: 'يعدّل سعر الشحن لكل محافظة' },
  { key: 'users.manage', label: 'المستخدمون', hint: 'يضيف ويعدّل حسابات الناس' },
  { key: 'audit.view', label: 'سجل الحركات', hint: 'يشوف كل العمليات اللي حصلت' }
];

function requirePerm(user, key) {
  if (!user) throw new HttpError(401, 'UNAUTHENTICATED', 'لازم تسجّل الدخول الأول.');
  if (user.role === 'admin') return;
  if (user.role === 'employee' && (user.perms || []).indexOf(key) >= 0) return;
  throw forbidden('مالكش صلاحية على الحاجة دي.');
}

function cleanPerms(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  list.forEach((k) => { const s = String(k); if (A.ALL_PERMS.indexOf(s) >= 0 && out.indexOf(s) < 0) out.push(s); });
  return out;
}

function parseOverride(raw) {
  return A.overrideOf(raw);
}

/* الصلاحيات الفعلية = صلاحيات المسمى، وبعدها تعديلات الشخص نفسه */
function effectivePerms(row) {
  return A.permsOf(row);
}

function requireOffice(user) {
  if (!user) throw new HttpError(401, 'UNAUTHENTICATED', 'لازم تسجّل الدخول الأول.');
  if (user.role !== 'admin' && user.role !== 'employee') throw forbidden('العملية دي لمكتب الشركة بس.');
}
function requireUser(user) {
  if (!user) throw new HttpError(401, 'UNAUTHENTICATED', 'لازم تسجّل الدخول الأول.');
}

/* ---------- bootstrap ---------- */
async function bootstrap(ctx) {
  const { repo, user } = ctx;
  requireUser(user);
  const perms = user.perms || [];
  const can = (k) => user.role === 'admin' || perms.indexOf(k) >= 0;
  const seesShipments = user.role !== 'employee' || can('shipments.view') || can('shipments.status') || can('shipments.create');
  const sc = scopeWhere(user);
  const shipments = seesShipments ? await listShipments(repo, sc.where, sc.params) : [];
  const governorates = (await repo.all('SELECT name, fee FROM governorates ORDER BY sort')).map((g) => ({ name: g.name, fee: Number(g.fee) }));

  let couriers = [];
  if (can('couriers.view')) {
    couriers = await repo.all('SELECT id, name, phone, zone FROM couriers WHERE active = 1 ORDER BY id');
  } else if (user.role === 'courier') {
    couriers = await repo.all('SELECT id, name, phone, zone FROM couriers WHERE id = ?', [user.courier_id]);
  }

  let merchants;
  if (user.role === 'merchant') {
    merchants = await repo.all('SELECT id, name, phone FROM merchants WHERE id = ?', [user.merchant_id]);
  } else if (user.role === 'admin' || can('merchants.view') || can('money.view')) {
    merchants = await repo.all('SELECT id, name, phone FROM merchants ORDER BY id');
  } else {
    merchants = [];
  }

  return {
    status: 200,
    body: {
      me: Object.assign(A.publicUser(user), (user.role === 'employee' || user.role === 'admin')
        ? { jobTitle: await jobTitleName(repo, user.job_title_id) } : {}),
      company: { name: 'موسى سبيد', latin: 'MOUSSA SPEED', phone: '01000000000' },
      governorates, merchants, couriers, shipments,
      serverTime: new Date().toISOString()
    }
  };
}

/* ---------- تغييرات جزئية للمزامنة ---------- */
async function changes(ctx) {
  const { repo, user } = ctx;
  requireUser(user);
  const since = String(ctx.query.since || '').trim() || '1970-01-01T00:00:00.000Z';
  const sc = scopeWhere(user);
  const where = (sc.where ? sc.where + ' AND ' : '') + 'updated_at > ?';
  const shipments = await listShipments(repo, where, sc.params.concat([since]));
  /* الصلاحيات بترجع مع كل سحبة، عشان لو اتغيّرت تظهر على طول من غير ما يعمل تحديث */
  return { status: 200, body: { shipments, perms: user.perms || [], serverTime: new Date().toISOString() } };
}

async function getShipment(ctx) {
  const { repo, user, params } = ctx;
  requireUser(user);
  if (user.role === 'employee') requirePerm(user, 'shipments.view');
  const row = await repo.get('SELECT * FROM shipments WHERE id = ?', [params.id]);
  if (!row) throw notFound();
  if (!canSee(user, row)) throw forbidden('الشحنة دي مش معاك.');
  return { status: 200, body: { shipment: await oneShipment(repo, params.id) } };
}

/* ---------- إنشاء شحنة (إدارة فقط) ---------- */
async function createShipment(ctx) {
  const { repo, user, body, ip } = ctx;
  requirePerm(user, 'shipments.create');
  const b = body || {};
  const merchant = await repo.get('SELECT id FROM merchants WHERE id = ?', [String(b.merchantId || '')]);
  if (!merchant) throw bad('تاجر غير معروف');
  const gov = await repo.get('SELECT name, fee FROM governorates WHERE name = ?', [String(b.governorate || '')]);
  if (!gov) throw bad('محافظة غير معروفة');
  const phone = String(b.phone || '').trim();
  if (!/^01[0-9]{9}$/.test(phone)) throw bad('رقم الموبايل لازم يبدأ بـ 01 ويكون ١١ رقم');
  const payment = b.payment === 'prepaid' ? 'prepaid' : 'cod';
  const courierId = b.courierId ? String(b.courierId) : null;
  if (courierId && !(await repo.get('SELECT id FROM couriers WHERE id = ?', [courierId]))) throw bad('مندوب غير معروف');

  const rec = {
    customerName: str(b.customerName, 2, 80, 'اسم العميل'),
    phone,
    governorate: gov.name,
    area: str(b.area || '', 0, 60, 'المنطقة'),
    address: str(b.address, 5, 200, 'العنوان'),
    payment,
    cod: payment === 'prepaid' ? 0 : int(b.cod || 0, 0, 1000000, 'المبلغ'),
    fee: b.fee == null || b.fee === '' ? Number(gov.fee) : int(b.fee, 0, 9999, 'سعر الشحن'),
    weight: num(b.weight == null || b.weight === '' ? 1 : b.weight, 0.1, 200, 'الوزن'),
    pieces: int(b.pieces || 1, 1, 200, 'القطع'),
    item: str(b.item || '', 0, 120, 'المحتوى'),
    notes: str(b.notes || '', 0, 300, 'الملاحظات')
  };

  const id = await repo.tx(async (t) => {
    const row = await t.get("SELECT COALESCE(MAX(CAST(substr(id, 4) AS INTEGER)), 104000) AS m FROM shipments WHERE id LIKE 'MS-%'");
    const newId = 'MS-' + (Number(row.m) + 1);
    const now = new Date().toISOString();
    await t.run(`INSERT INTO shipments (id, merchant_id, courier_id, customer_name, phone, governorate, area, address, payment, cod, fee, weight, pieces, item, notes, status, cod_collected, created_at, updated_at, created_by)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'review',0,?,?,?)`,
      [newId, merchant.id, courierId, rec.customerName, rec.phone, rec.governorate, rec.area, rec.address,
        rec.payment, rec.cod, rec.fee, rec.weight, rec.pieces, rec.item, rec.notes, now, now, user.id]);
    await t.run('INSERT INTO shipment_events (shipment_id, status, note, by_user_id, by_name, at) VALUES (?,?,?,?,?,?)',
      [newId, 'review', 'تم إنشاء الشحنة', user.id, user.name, now]);
    await A.logAudit(t, {
      user_id: user.id, user_name: user.name, role: user.role, action: 'shipment_create',
      entity: 'shipment', entity_id: newId, to_value: 'review', ip,
      detail: { merchantId: merchant.id, payment: rec.payment, cod: rec.cod, fee: rec.fee, courierId }
    });
    return newId;
  });

  return { status: 201, body: { shipment: await oneShipment(repo, id) } };
}

/* ---------- تغيير الحالة ---------- */
function statusNote(status, payment) {
  const def = {
    review: 'أُعيدت الشحنة للمراجعة',
    ready: 'جاهزة للاستلام من المندوب',
    transit: 'الشحنة في الطريق إلى العميل',
    delivered: payment === 'prepaid' ? 'تم التسليم — مدفوع مقدم' : 'تم التسليم وتحصيل المبلغ',
    postponed: 'العميل طلب التأجيل',
    returned: 'الشحنة مرتجعة للمخزن'
  };
  return def[status] || '';
}

async function applyStatus(t, user, row, status, note, ip) {
  const now = new Date().toISOString();
  const from = row.status;
  let collectedNow = false;
  if (status === 'delivered' && row.payment === 'cod' && !Number(row.cod_collected)) collectedNow = true;
  await t.run('UPDATE shipments SET status = ?, updated_at = ?, cod_collected = ? WHERE id = ?',
    [status, now, collectedNow ? 1 : Number(row.cod_collected), row.id]);
  await t.run('INSERT INTO shipment_events (shipment_id, status, note, by_user_id, by_name, at) VALUES (?,?,?,?,?,?)',
    [row.id, status, note || statusNote(status, row.payment), user.id, user.name, now]);
  await A.logAudit(t, {
    user_id: user.id, user_name: user.name, role: user.role, action: 'status_change',
    entity: 'shipment', entity_id: row.id, from_value: from, to_value: status, ip,
    detail: { note: note || statusNote(status, row.payment), autoCollect: collectedNow }
  });
  return collectedNow;
}

async function setStatus(ctx) {
  const { repo, user, params, body, ip } = ctx;
  requireUser(user);
  if (user.role === 'employee') requirePerm(user, 'shipments.status');
  const status = String((body || {}).status || '');
  if (!STATUSES.includes(status)) throw bad('حالة غير معروفة');
  const row = await repo.get('SELECT * FROM shipments WHERE id = ?', [params.id]);
  if (!row) throw notFound();
  if (!canSee(user, row)) throw forbidden('مش مسموح تغيّر حالة شحنة مش معاك.');

  if (user.role === 'courier') {
    if (!COURIER_STATUSES.includes(status)) throw forbidden('المندوب ميقدرش يحدد الحالة دي.');
    if (LOCKED_FOR_COURIER.includes(row.status)) throw conflict('LOCKED', 'الشحنة دي مقفولة بعد التسليم أو المرتجع.');
  }
  if (user.role === 'merchant') throw forbidden('التاجر ميقدرش يغيّر حالة الشحنة.');

  const note = body && body.note ? str(body.note, 0, 200, 'ملاحظة') : '';
  await repo.tx(async (t) => applyStatus(t, user, row, status, note, ip));
  return { status: 200, body: { shipment: await oneShipment(repo, row.id) } };
}

/* ---------- تحصيل المبلغ ---------- */
async function collect(ctx) {
  const { repo, user, params, ip } = ctx;
  requireUser(user);
  if (user.role === 'employee') throw forbidden('تحصيل الفلوس للمناديب والإدارة بس.');
  const row = await repo.get('SELECT * FROM shipments WHERE id = ?', [params.id]);
  if (!row) throw notFound();
  if (!canSee(user, row)) throw forbidden('مش مسموح تحصّل شحنة مش معاك.');
  if (row.payment === 'prepaid') throw conflict('PREPAID', 'الشحنة مدفوعة مقدمًا — مفيش مبلغ للتحصيل.');
  if (Number(row.cod_collected)) throw conflict('ALREADY_COLLECTED', 'المبلغ ده متحصّل قبل كده.');
  if (Number(row.cod) <= 0) throw conflict('NOTHING_TO_COLLECT', 'مفيش مبلغ على الشحنة دي.');

  await repo.tx(async (t) => {
    const now = new Date().toISOString();
    await t.run('UPDATE shipments SET cod_collected = 1, updated_at = ? WHERE id = ?', [now, row.id]);
    await t.run('INSERT INTO shipment_events (shipment_id, status, note, by_user_id, by_name, at) VALUES (?,?,?,?,?,?)',
      [row.id, row.status, 'تم تحصيل المبلغ نقدًا', user.id, user.name, now]);
    await A.logAudit(t, {
      user_id: user.id, user_name: user.name, role: user.role, action: 'collect',
      entity: 'shipment', entity_id: row.id, from_value: '0', to_value: String(row.cod), ip,
      detail: { amount: Number(row.cod) }
    });
  });
  return { status: 200, body: { shipment: await oneShipment(repo, row.id) } };
}

/* ---------- تعيين مندوب (إدارة) ---------- */
async function assignCourier(ctx) {
  const { repo, user, params, body, ip } = ctx;
  requirePerm(user, 'shipments.status');
  const row = await repo.get('SELECT * FROM shipments WHERE id = ?', [params.id]);
  if (!row) throw notFound();
  const courierId = (body || {}).courierId ? String(body.courierId) : null;
  const c = courierId ? await repo.get('SELECT id, name FROM couriers WHERE id = ?', [courierId]) : null;
  if (courierId && !c) throw bad('مندوب غير معروف');
  const now = new Date().toISOString();
  await repo.tx(async (t) => {
    await t.run('UPDATE shipments SET courier_id = ?, updated_at = ? WHERE id = ?', [courierId, now, row.id]);
    await t.run('INSERT INTO shipment_events (shipment_id, status, note, by_user_id, by_name, at) VALUES (?,?,?,?,?,?)',
      [row.id, row.status, c ? 'تم تعيين المندوب: ' + c.name : 'تم إلغاء تعيين المندوب', user.id, user.name, now]);
    await A.logAudit(t, {
      user_id: user.id, user_name: user.name, role: user.role, action: 'courier_assign',
      entity: 'shipment', entity_id: row.id, from_value: row.courier_id, to_value: courierId, ip
    });
  });
  return { status: 200, body: { shipment: await oneShipment(repo, row.id) } };
}

/* ---------- تغيير حالة جماعي (إدارة) ---------- */
async function bulkStatus(ctx) {
  const { repo, user, body, ip } = ctx;
  requirePerm(user, 'shipments.status');
  const ids = Array.isArray((body || {}).ids) ? body.ids.map(String) : [];
  if (!ids.length || ids.length > 200) throw bad('اختار من ١ لـ ٢٠٠ شحنة');
  const status = String((body || {}).status || '');
  if (!STATUSES.includes(status)) throw bad('حالة غير معروفة');
  const updated = await repo.tx(async (t) => {
    const done = [];
    for (const id of ids) {
      const row = await t.get('SELECT * FROM shipments WHERE id = ?', [id]);
      if (!row) continue;
      await applyStatus(t, user, row, status, '', ip);
      done.push(id);
    }
    return done;
  });
  const shipments = updated.length
    ? await listShipments(repo, 'id IN (' + updated.map(() => '?').join(',') + ')', updated)
    : [];
  return { status: 200, body: { updated: updated.length, ids: updated, shipments } };
}

/* ---------- تعديل سعر محافظة (إدارة) ---------- */
async function setRate(ctx) {
  const { repo, user, params, body, ip } = ctx;
  requirePerm(user, 'rates.manage');
  const name = params.name;
  const row = await repo.get('SELECT name, fee FROM governorates WHERE name = ?', [name]);
  if (!row) throw notFound('المحافظة غير موجودة');
  const fee = int((body || {}).fee, 0, 9999, 'السعر');
  await repo.run('UPDATE governorates SET fee = ? WHERE name = ?', [fee, name]);
  await A.logAudit(repo, {
    user_id: user.id, user_name: user.name, role: user.role, action: 'rate_change',
    entity: 'governorate', entity_id: name, from_value: row.fee, to_value: fee, ip
  });
  return { status: 200, body: { governorate: { name, fee } } };
}

/* ---------- سجل الحركات (إدارة) ---------- */
async function auditList(ctx) {
  const { repo, user, query } = ctx;
  requirePerm(user, 'audit.view');
  const limit = Math.min(Number(query.limit || 100), 500);
  const action = query.action ? String(query.action) : null;
  const rows = action
    ? await repo.all('SELECT * FROM audit_log WHERE action = ? ORDER BY seq DESC LIMIT ' + limit, [action])
    : await repo.all('SELECT * FROM audit_log ORDER BY seq DESC LIMIT ' + limit);
  return {
    status: 200,
    body: {
      entries: rows.map((r) => ({
        seq: Number(r.seq), at: r.at, userId: r.user_id, userName: r.user_name, role: r.role,
        action: r.action, entity: r.entity, entityId: r.entity_id,
        from: r.from_value, to: r.to_value, ip: r.ip, detail: r.detail ? JSON.parse(r.detail) : null
      }))
    }
  };
}


/* ======================================================================
   المرحلة التانية: بوابة التاجر، كشوف الحساب، دفتر التحصيل
   ====================================================================== */

function requireMerchant(user) {
  if (!user || user.role !== 'merchant') throw forbidden('الصفحة دي للتجار بس.');
  if (!user.merchant_id) throw forbidden();
}
function requireCourier(user) {
  if (!user || user.role !== 'courier') throw forbidden('الصفحة دي للمناديب بس.');
  if (!user.courier_id) throw forbidden();
}

const newId = (prefix) => prefix + '-' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 6).toUpperCase();

/* ---------- أسعار التاجر ---------- */
async function ratesFor(repo, merchantId) {
  const base = await repo.all('SELECT name, fee FROM governorates ORDER BY sort');
  const own = await repo.all('SELECT governorate, fee FROM merchant_rates WHERE merchant_id = ?', [merchantId]);
  const map = new Map(own.map((r) => [r.governorate, Number(r.fee)]));
  return base.map((g) => ({
    name: g.name,
    fee: map.has(g.name) ? map.get(g.name) : Number(g.fee),
    custom: map.has(g.name)
  }));
}

async function merchantRatesEndpoint(ctx) {
  requireMerchant(ctx.user);
  const rates = await ratesFor(ctx.repo, ctx.user.merchant_id);
  const m = await ctx.repo.get('SELECT id, name, phone FROM merchants WHERE id = ?', [ctx.user.merchant_id]);
  return { status: 200, body: { merchant: m, rates } };
}

/* ---------- إنشاء شحنة من التاجر ---------- */
async function merchantCreateShipment(ctx) {
  const { repo, user, body, ip } = ctx;
  requireMerchant(user);
  const b = body || {};
  const rates = await ratesFor(repo, user.merchant_id);
  const gov = rates.find((g) => g.name === String(b.governorate || ''));
  if (!gov) throw bad('محافظة غير معروفة');
  const phone = String(b.phone || '').trim();
  if (!/^01[0-9]{9}$/.test(phone)) throw bad('رقم الموبايل لازم يبدأ بـ 01 ويكون ١١ رقم');
  const payment = b.payment === 'prepaid' ? 'prepaid' : 'cod';
  const rec = {
    customerName: str(b.customerName, 2, 80, 'اسم العميل'),
    phone,
    governorate: gov.name,
    area: str(b.area || '', 0, 60, 'المنطقة'),
    address: str(b.address, 5, 200, 'العنوان'),
    payment,
    cod: payment === 'prepaid' ? 0 : int(b.cod || 0, 0, 1000000, 'المبلغ'),
    fee: gov.fee,                              // السعر من جدول التاجر — السيرفر هو اللي بيحدده
    weight: num(b.weight == null || b.weight === '' ? 1 : b.weight, 0.1, 200, 'الوزن'),
    pieces: int(b.pieces || 1, 1, 200, 'القطع'),
    item: str(b.item || '', 0, 120, 'المحتوى'),
    notes: str(b.notes || '', 0, 300, 'الملاحظات')
  };

  const id = await repo.tx(async (t) => {
    const row = await t.get("SELECT COALESCE(MAX(CAST(substr(id, 4) AS INTEGER)), 104000) AS m FROM shipments WHERE id LIKE 'MS-%'");
    const newShipId = 'MS-' + (Number(row.m) + 1);
    const now = new Date().toISOString();
    await t.run(`INSERT INTO shipments (id, merchant_id, courier_id, customer_name, phone, governorate, area, address, payment, cod, fee, weight, pieces, item, notes, status, cod_collected, created_at, updated_at, created_by)
      VALUES (?,?,NULL,?,?,?,?,?,?,?,?,?,?,?,?,'review',0,?,?,?)`,
      [newShipId, user.merchant_id, rec.customerName, rec.phone, rec.governorate, rec.area, rec.address,
        rec.payment, rec.cod, rec.fee, rec.weight, rec.pieces, rec.item, rec.notes, now, now, user.id]);
    await t.run('INSERT INTO shipment_events (shipment_id, status, note, by_user_id, by_name, at) VALUES (?,?,?,?,?,?)',
      [newShipId, 'review', 'طلب تاجر — قيد المراجعة', user.id, user.name, now]);
    await A.logAudit(t, {
      user_id: user.id, user_name: user.name, role: user.role, action: 'shipment_create',
      entity: 'shipment', entity_id: newShipId, to_value: 'review', ip,
      detail: { source: 'merchant', merchantId: user.merchant_id, fee: rec.fee, cod: rec.cod }
    });
    return newShipId;
  });

  return { status: 201, body: { shipment: await oneShipment(repo, id) } };
}

/* ---------- طلبات الاستلام ---------- */
async function createPickup(ctx) {
  const { repo, user, body, ip } = ctx;
  requireMerchant(user);
  const b = body || {};
  const rates = await ratesFor(repo, user.merchant_id);
  const gov = rates.find((g) => g.name === String(b.governorate || ''));
  if (!gov) throw bad('محافظة غير معروفة');
  const id = newId('PK');
  const now = new Date().toISOString();
  const rec = {
    contact_name: str(b.contactName || user.name, 2, 60, 'اسم المسؤول'),
    phone: String(b.phone || '').trim(),
    governorate: gov.name,
    area: str(b.area || '', 0, 60, 'المنطقة'),
    address: str(b.address, 5, 200, 'العنوان'),
    pieces: int(b.pieces || 1, 1, 500, 'عدد الشحنات'),
    notes: str(b.notes || '', 0, 300, 'ملاحظات'),
    preferred_date: str(b.preferredDate || '', 0, 30, 'اليوم المطلوب')
  };
  if (!/^01[0-9]{9}$/.test(rec.phone)) throw bad('رقم الموبايل لازم يبدأ بـ 01 ويكون ١١ رقم');
  await repo.run(`INSERT INTO pickups (id, merchant_id, contact_name, phone, governorate, area, address, pieces, notes, preferred_date, status, created_at, created_by)
    VALUES (?,?,?,?,?,?,?,?,?,?,'requested',?,?)`,
    [id, user.merchant_id, rec.contact_name, rec.phone, rec.governorate, rec.area, rec.address,
      rec.pieces, rec.notes, rec.preferred_date, now, user.id]);
  await A.logAudit(repo, {
    user_id: user.id, user_name: user.name, role: user.role, action: 'pickup_request',
    entity: 'pickup', entity_id: id, ip, detail: { merchantId: user.merchant_id, pieces: rec.pieces }
  });
  return { status: 201, body: { pickup: await pickupJson(repo, id) } };
}

async function pickupJson(repo, id) {
  const r = await repo.get('SELECT * FROM pickups WHERE id = ?', [id]);
  if (!r) return null;
  return {
    id: r.id, merchantId: r.merchant_id, contactName: r.contact_name, phone: r.phone,
    governorate: r.governorate, area: r.area, address: r.address, pieces: Number(r.pieces),
    notes: r.notes, preferredDate: r.preferred_date, status: r.status,
    createdAt: r.created_at, handledAt: r.handled_at
  };
}

async function listPickups(ctx) {
  const { repo, user } = ctx;
  requireUser(user);
  let rows;
  if (user.role === 'merchant') {
    rows = await repo.all('SELECT * FROM pickups WHERE merchant_id = ? ORDER BY created_at DESC LIMIT 100', [user.merchant_id]);
  } else {
    requirePerm(user, 'pickups.manage');
    rows = await repo.all('SELECT * FROM pickups ORDER BY created_at DESC LIMIT 200');
  }
  const ids = rows.map((r) => r.merchant_id);
  const names = new Map();
  if (ids.length) {
    const ms = await repo.all('SELECT id, name FROM merchants WHERE id IN (' + ids.map(() => '?').join(',') + ')', ids);
    ms.forEach((m) => names.set(m.id, m.name));
  }
  return {
    status: 200,
    body: {
      pickups: rows.map((r) => Object.assign({
        id: r.id, merchantId: r.merchant_id, merchantName: names.get(r.merchant_id) || r.merchant_id,
        contactName: r.contact_name, phone: r.phone, governorate: r.governorate, area: r.area,
        address: r.address, pieces: Number(r.pieces), notes: r.notes, preferredDate: r.preferred_date,
        status: r.status, createdAt: r.created_at, handledAt: r.handled_at
      }))
    }
  };
}

async function updatePickup(ctx) {
  const { repo, user, params, body, ip } = ctx;
  requirePerm(user, 'pickups.manage');
  const status = String((body || {}).status || '');
  if (!['requested', 'scheduled', 'done', 'cancelled'].includes(status)) throw bad('حالة غير معروفة');
  const row = await repo.get('SELECT * FROM pickups WHERE id = ?', [params.id]);
  if (!row) throw notFound('طلب الاستلام غير موجود');
  const now = new Date().toISOString();
  await repo.run('UPDATE pickups SET status = ?, handled_at = ?, handled_by = ? WHERE id = ?', [status, now, user.id, params.id]);
  await A.logAudit(repo, {
    user_id: user.id, user_name: user.name, role: user.role, action: 'pickup_status',
    entity: 'pickup', entity_id: params.id, from_value: row.status, to_value: status, ip
  });
  return { status: 200, body: { pickup: await pickupJson(repo, params.id) } };
}

/* ---------- كشف الحساب ---------- */
function periodBounds(query) {
  const today = TZ.todayInTz();
  const fromQ = String(query.from || '').trim();
  const toQ = String(query.to || '').trim();
  const from = TZ.validDate(fromQ) ? fromQ : today.slice(0, 8) + '01';
  const to = TZ.validDate(toQ) ? toQ : today;
  return {
    from, to,
    fromIso: TZ.dayStartIso(from),
    toIso: TZ.dayEndIso(to)
  };
}

/* ---------- دفعات التجار ---------- */
const PAYOUT_METHODS = ['نقدي', 'تحويل بنكي', 'محفظة إلكترونية', 'شيك'];

function payoutJson(r) {
  return {
    id: r.id, merchantId: r.merchant_id, amount: Number(r.amount), method: r.method,
    note: r.note || '', at: r.at, byName: r.created_by_name || null,
    reversesId: r.reverses_id || null, isReversal: !!r.reverses_id
  };
}

/* صافي المستحق للتاجر = المحصّل - الرسوم - الدفعات (والقيد العكسي بيرجّعها) */
async function merchantBalance(repo, merchantId) {
  const ship = await repo.get(`SELECT
      COALESCE(SUM(fee),0) AS fees,
      COALESCE(SUM(CASE WHEN cod_collected = 1 THEN cod ELSE 0 END),0) AS collected
    FROM shipments WHERE merchant_id = ?`, [merchantId]);
  const paid = await repo.get(`SELECT
      COALESCE(SUM(CASE WHEN reverses_id IS NULL THEN amount ELSE -amount END),0) AS net
    FROM payouts WHERE merchant_id = ?`, [merchantId]);
  const collected = Number(ship.collected);
  const fees = Number(ship.fees);
  const paidOut = Number(paid.net);
  return { collected, fees, paidOut, balance: collected - fees - paidOut };
}

async function createPayout(ctx) {
  const { repo, user, body, ip } = ctx;
  requirePerm(user, 'money.view');
  const b = body || {};
  const merchantId = str(b.merchantId, 1, 20, 'التاجر');
  const m = await repo.get('SELECT id, name FROM merchants WHERE id = ?', [merchantId]);
  if (!m) throw notFound('التاجر غير موجود');
  const amount = int(b.amount, 1, 100000000, 'المبلغ');
  const method = str(b.method, 2, 30, 'طريقة الدفع');
  if (PAYOUT_METHODS.indexOf(method) < 0) throw bad('طريقة الدفع غير معروفة');
  const note = str(b.note || '', 0, 200, 'ملاحظة');
  const at = b.date && TZ.validDate(String(b.date)) ? String(b.date) + 'T12:00:00.000Z' : new Date().toISOString();

  const bal = await merchantBalance(repo, merchantId);
  if (amount > bal.balance && !b.allowOver) {
    throw conflict('EXCEEDS_BALANCE', 'المبلغ أكبر من المستحق (' + bal.balance + ' ج.م). راجع الرقم أو أكّد إنك عايز تدفع زيادة.');
  }

  const id = newId('PO');
  const now = new Date().toISOString();
  await repo.tx(async (t) => {
    await t.run(`INSERT INTO payouts (id, merchant_id, amount, method, note, at, created_by, created_by_name, reverses_id, created_at)
      VALUES (?,?,?,?,?,?,?,?,NULL,?)`,
      [id, merchantId, amount, method, note, at, user.id, user.name, now]);
    await A.logAudit(t, {
      user_id: user.id, user_name: user.name, role: user.role, action: 'payout_recorded',
      entity: 'merchant', entity_id: merchantId, to_value: String(amount), ip,
      detail: { payoutId: id, merchant: m.name, method, note, date: at }
    });
  });
  const row = await repo.get('SELECT * FROM payouts WHERE id = ?', [id]);
  return { status: 201, body: { payout: payoutJson(row), balance: await merchantBalance(repo, merchantId) } };
}

async function reversePayout(ctx) {
  const { repo, user, params, body, ip } = ctx;
  requirePerm(user, 'money.view');
  const row = await repo.get('SELECT * FROM payouts WHERE id = ?', [params.id]);
  if (!row) throw notFound('الدفعة غير موجودة');
  if (row.reverses_id) throw conflict('IS_REVERSAL', 'القيد ده عكسي بنفسه — مينفعش يتعكس تاني.');
  const done = await repo.get('SELECT id FROM payouts WHERE reverses_id = ?', [row.id]);
  if (done) throw conflict('ALREADY_REVERSED', 'الدفعة دي اتلغت بقيد عكسي قبل كده.');
  const note = str((body || {}).note || 'إلغاء دفعة بالخطأ', 2, 200, 'سبب الإلغاء');
  const id = newId('PO');
  const now = new Date().toISOString();
  await repo.tx(async (t) => {
    await t.run(`INSERT INTO payouts (id, merchant_id, amount, method, note, at, created_by, created_by_name, reverses_id, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?)`,
      [id, row.merchant_id, Number(row.amount), 'قيد عكسي', note, now, user.id, user.name, row.id, now]);
    await A.logAudit(t, {
      user_id: user.id, user_name: user.name, role: user.role, action: 'payout_reversed',
      entity: 'merchant', entity_id: row.merchant_id, from_value: String(row.amount), to_value: '0', ip,
      detail: { payoutId: row.id, reversalId: id, reason: note }
    });
  });
  const fresh = await repo.get('SELECT * FROM payouts WHERE id = ?', [id]);
  return { status: 200, body: { payout: payoutJson(fresh), balance: await merchantBalance(repo, row.merchant_id) } };
}

async function listPayouts(ctx) {
  const { repo, user, query } = ctx;
  requirePerm(user, 'money.view');
  const merchantId = String(query.merchantId || '').trim();
  const rows = merchantId
    ? await repo.all('SELECT * FROM payouts WHERE merchant_id = ? ORDER BY at DESC, created_at DESC LIMIT 200', [merchantId])
    : await repo.all('SELECT p.*, m.name AS merchant_name FROM payouts p LEFT JOIN merchants m ON m.id = p.merchant_id ORDER BY p.at DESC, p.created_at DESC LIMIT 200');
  return {
    status: 200,
    body: { payouts: rows.map((r) => Object.assign(payoutJson(r), { merchantName: r.merchant_name || null })) }
  };
}

async function statementData(repo, merchantId, query) {
  const merchant = await repo.get('SELECT id, name, phone FROM merchants WHERE id = ?', [merchantId]);
  if (!merchant) throw notFound('التاجر غير موجود');
  const { from, to, fromIso, toIso } = periodBounds(query);
  const rows = await repo.all(
    'SELECT * FROM shipments WHERE merchant_id = ? AND created_at >= ? AND created_at <= ? ORDER BY created_at',
    [merchantId, fromIso, toIso]);
  const all = await repo.all('SELECT cod, fee, cod_collected, status FROM shipments WHERE merchant_id = ?', [merchantId]);
  const payoutRows = await repo.all('SELECT * FROM payouts WHERE merchant_id = ? AND at >= ? AND at <= ? ORDER BY at', [merchantId, fromIso, toIso]);
  const paidInPeriod = payoutRows.reduce((a, p) => a + (p.reverses_id ? -Number(p.amount) : Number(p.amount)), 0);

  const sum = (list, fn) => list.reduce((a, s) => a + fn(s), 0);
  const totals = {
    count: rows.length,
    fees: sum(rows, (s) => Number(s.fee)),
    collected: sum(rows, (s) => (Number(s.cod_collected) ? Number(s.cod) : 0)),
    pending: sum(rows, (s) => (!Number(s.cod_collected) && s.status !== 'returned' ? Number(s.cod) : 0)),
    returned: rows.filter((s) => s.status === 'returned').length,
    delivered: rows.filter((s) => s.status === 'delivered').length
  };
  totals.paidOut = paidInPeriod;
  totals.net = totals.collected - totals.fees - totals.paidOut;
  const allTime = {
    fees: sum(all, (s) => Number(s.fee)),
    collected: sum(all, (s) => (Number(s.cod_collected) ? Number(s.cod) : 0))
  };
  const bal = await merchantBalance(repo, merchantId);
  allTime.paidOut = bal.paidOut;
  allTime.net = bal.balance;

  return {
    merchant,
    from, to,
    rows: rows.map((r) => ({
      id: r.id, createdAt: r.created_at, customerName: r.customer_name, governorate: r.governorate,
      status: r.status, fee: Number(r.fee), cod: Number(r.cod), codCollected: !!Number(r.cod_collected)
    })),
    totals, allTime,
    payouts: payoutRows.map(payoutJson)
  };
}

async function statement(ctx) {
  const { repo, user, query } = ctx;
  requireUser(user);
  let merchantId;
  if (user.role === 'merchant') merchantId = user.merchant_id;
  else {
    requirePerm(user, 'money.view');
    merchantId = String(query.merchantId || '');
    if (!merchantId) throw bad('حدد التاجر');
  }
  return { status: 200, body: await statementData(repo, merchantId, query) };
}

/* ---------- دفتر التحصيل ---------- */
async function courierHeld(repo, courierId) {
  const row = await repo.get(
    'SELECT COALESCE(SUM(cod), 0) AS amount, COUNT(*) AS cnt FROM shipments WHERE courier_id = ? AND cod_collected = 1 AND settled_at IS NULL',
    [courierId]);
  return { amount: Number(row.amount), count: Number(row.cnt) };
}

async function courierCash(ctx) {
  const { repo, user } = ctx;
  requireUser(user);
  if (user.role === 'merchant') throw forbidden('الصفحة دي للمناديب والإدارة بس.');
  if (user.role === 'employee') requirePerm(user, 'money.view');
  const courierId = user.role === 'admin' ? String(ctx.query.courierId || '') : user.courier_id;
  if (!courierId) throw bad('حدد المندوب');
  if (user.role === 'courier' && courierId !== user.courier_id) throw forbidden();
  if (user.role === 'merchant') throw forbidden();

  const held = await courierHeld(repo, courierId);
  const rows = await repo.all(
    'SELECT id, customer_name, cod, governorate, status, updated_at FROM shipments WHERE courier_id = ? AND cod_collected = 1 AND settled_at IS NULL ORDER BY updated_at DESC',
    [courierId]);
  const hist = await repo.all('SELECT * FROM handovers WHERE courier_id = ? ORDER BY reported_at DESC LIMIT 30', [courierId]);
  return {
    status: 200,
    body: {
      courierId,
      held,
      shipments: rows.map((r) => ({
        id: r.id, customerName: r.customer_name, cod: Number(r.cod),
        governorate: r.governorate, status: r.status, at: r.updated_at
      })),
      handovers: hist.map(handoverJson)
    }
  };
}

function handoverJson(r) {
  return {
    id: r.id, courierId: r.courier_id, amount: Number(r.amount), shipmentsCount: Number(r.shipments_count),
    status: r.status, reportedAt: r.reported_at, reportedByName: r.reported_by_name || null,
    confirmedAt: r.confirmed_at, confirmedByName: r.confirmed_by_name || null, note: r.note || ''
  };
}

/* تسليم المبلغ: المندوب بيسجّل، والإدارة بتأكّد */
async function createHandover(ctx) {
  const { repo, user, body, ip } = ctx;
  requireUser(user);
  let courierId;
  let status;
  if (user.role === 'courier') { courierId = user.courier_id; status = 'reported'; }
  else if (user.role === 'admin') { courierId = String((body || {}).courierId || ''); status = 'confirmed'; }
  else throw forbidden();

  const c = await repo.get('SELECT id, name FROM couriers WHERE id = ?', [courierId]);
  if (!c) throw bad('مندوب غير معروف');
  const held = await courierHeld(repo, courierId);
  if (!held.count) throw conflict('NOTHING_HELD', 'مفيش مبالغ مستحقة على المندوب ده.');

  const id = newId('HO');
  const now = new Date().toISOString();
  const note = str((body || {}).note || '', 0, 200, 'ملاحظة');

  await repo.tx(async (t) => {
    await t.run(`INSERT INTO handovers (id, courier_id, amount, shipments_count, status, reported_at, reported_by, reported_by_name, confirmed_at, confirmed_by, confirmed_by_name, note)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      [id, courierId, held.amount, held.count, status, now, user.id, user.name,
        status === 'confirmed' ? now : null, status === 'confirmed' ? user.id : null,
        status === 'confirmed' ? user.name : null, note]);
    if (status === 'confirmed') {
      await t.run('UPDATE shipments SET settled_at = ?, handover_id = ? WHERE courier_id = ? AND cod_collected = 1 AND settled_at IS NULL',
        [now, id, courierId]);
    }
    await A.logAudit(t, {
      user_id: user.id, user_name: user.name, role: user.role,
      action: status === 'confirmed' ? 'handover_confirmed' : 'handover_reported',
      entity: 'handover', entity_id: id, to_value: String(held.amount), ip,
      detail: { courierId, amount: held.amount, shipments: held.count, note }
    });
  });

  const row = await repo.get('SELECT * FROM handovers WHERE id = ?', [id]);
  return { status: 201, body: { handover: handoverJson(row), held: await courierHeld(repo, courierId) } };
}

async function confirmHandover(ctx) {
  const { repo, user, params, ip } = ctx;
  requirePerm(user, 'money.handover');
  const row = await repo.get('SELECT * FROM handovers WHERE id = ?', [params.id]);
  if (!row) throw notFound('التسليم غير موجود');
  if (row.status === 'confirmed') throw conflict('ALREADY_CONFIRMED', 'التسليم ده متأكد قبل كده.');
  const now = new Date().toISOString();
  await repo.tx(async (t) => {
    await t.run('UPDATE handovers SET status = ?, confirmed_at = ?, confirmed_by = ?, confirmed_by_name = ? WHERE id = ?',
      ['confirmed', now, user.id, user.name, params.id]);
    await t.run('UPDATE shipments SET settled_at = ?, handover_id = ? WHERE courier_id = ? AND cod_collected = 1 AND settled_at IS NULL',
      [now, params.id, row.courier_id]);
    await A.logAudit(t, {
      user_id: user.id, user_name: user.name, role: user.role, action: 'handover_confirmed',
      entity: 'handover', entity_id: params.id, from_value: 'reported', to_value: 'confirmed', ip,
      detail: { courierId: row.courier_id, amount: Number(row.amount) }
    });
  });
  const fresh = await repo.get('SELECT * FROM handovers WHERE id = ?', [params.id]);
  return { status: 200, body: { handover: handoverJson(fresh), held: await courierHeld(repo, row.courier_id) } };
}

/* ---------- قائمة تسليمات النقدية (مكتب الشركة) ---------- */
async function listHandovers(ctx) {
  const { repo, user } = ctx;
  requirePerm(user, 'money.view');
  const rows = await repo.all('SELECT * FROM handovers ORDER BY reported_at DESC LIMIT 100');
  return { status: 200, body: { handovers: rows.map(handoverJson) } };
}

/* ---------- شاشة الفلوس للإدارة ---------- */
async function moneySummary(ctx) {
  const { repo, user } = ctx;
  requirePerm(user, 'money.view');
  const dayQ = String(ctx.query.date || '').trim();
  const day = TZ.validDate(dayQ) ? dayQ : TZ.todayInTz();
  const dayStart = TZ.dayStartIso(day);
  const dayEnd = TZ.dayEndIso(day);

  const couriers = await repo.all('SELECT id, name, phone, zone FROM couriers WHERE active = 1 ORDER BY id');
  const courierRows = [];
  for (const c of couriers) {
    const held = await courierHeld(repo, c.id);
    const rep = await repo.get("SELECT COALESCE(SUM(amount),0) AS a, COUNT(*) AS n FROM handovers WHERE courier_id = ? AND status = 'reported'", [c.id]);
    courierRows.push({
      id: c.id, name: c.name, phone: c.phone, zone: c.zone,
      held: held.amount, heldCount: held.count,
      reported: Number(rep.a), reportedCount: Number(rep.n)
    });
  }

  const merchants = await repo.all('SELECT id, name, phone FROM merchants ORDER BY id');
  const merchantRows = [];
  for (const m of merchants) {
    const r = await repo.get(`SELECT
        COUNT(*) AS n,
        COALESCE(SUM(fee),0) AS fees,
        COALESCE(SUM(CASE WHEN cod_collected = 1 THEN cod ELSE 0 END),0) AS collected,
        COALESCE(SUM(CASE WHEN cod_collected = 0 AND status <> 'returned' THEN cod ELSE 0 END),0) AS pending
      FROM shipments WHERE merchant_id = ?`, [m.id]);
    const bal = await merchantBalance(repo, m.id);
    merchantRows.push({
      id: m.id, name: m.name, phone: m.phone,
      shipments: Number(r.n), fees: Number(r.fees), collected: Number(r.collected),
      pending: Number(r.pending), paidOut: bal.paidOut, net: bal.balance
    });
  }

  const createdToday = await repo.get('SELECT COALESCE(SUM(fee),0) AS f, COUNT(*) AS n FROM shipments WHERE created_at >= ? AND created_at <= ?', [dayStart, dayEnd]);
  const returnedToday = await repo.get("SELECT COALESCE(SUM(fee),0) AS f, COUNT(*) AS n FROM shipments WHERE status = 'returned' AND updated_at >= ? AND updated_at <= ?", [dayStart, dayEnd]);
  const collectedToday = await repo.get('SELECT COALESCE(SUM(cod),0) AS c, COUNT(*) AS n FROM shipments WHERE cod_collected = 1 AND updated_at >= ? AND updated_at <= ?', [dayStart, dayEnd]);

  const today = {
    date: day,
    created: Number(createdToday.n),
    fees: Number(createdToday.f),
    returnedCount: Number(returnedToday.n),
    returnedFees: Number(returnedToday.f),
    collected: Number(collectedToday.c),
    collectedCount: Number(collectedToday.n),
    net: Number(createdToday.f) - Number(returnedToday.f)
  };

  const totals = {
    held: courierRows.reduce((a, c) => a + c.held, 0),
    reported: courierRows.reduce((a, c) => a + c.reported, 0),
    merchantDues: merchantRows.reduce((a, m) => a + Math.max(0, m.net), 0),
    merchantOwes: merchantRows.reduce((a, m) => a + Math.max(0, -m.net), 0)
  };

  const handovers = await repo.all(`SELECT h.*, c.name AS courier_name FROM handovers h
    LEFT JOIN couriers c ON c.id = h.courier_id ORDER BY h.reported_at DESC LIMIT 40`);

  const recentPayouts = await repo.all(`SELECT p.*, m.name AS merchant_name FROM payouts p
    LEFT JOIN merchants m ON m.id = p.merchant_id ORDER BY p.at DESC, p.created_at DESC LIMIT 30`);

  return {
    status: 200,
    body: {
      today, couriers: courierRows, merchants: merchantRows, totals,
      handovers: handovers.map((h) => Object.assign(handoverJson(h), { courierName: h.courier_name })),
      payouts: recentPayouts.map((p) => Object.assign(payoutJson(p), { merchantName: p.merchant_name })),
      payoutMethods: PAYOUT_METHODS
    }
  };
}


/* ---------- المسميات الوظيفية ---------- */
const SEED_POSITIONS = [
  { name: 'CEO', perms: A.ALL_PERMS.slice() },
  { name: 'مدير مكتب', perms: A.ALL_PERMS.filter((k) => k !== 'users.manage') },
  { name: 'موظف خدمة عملاء', perms: ['shipments.view', 'shipments.create', 'couriers.view', 'merchants.view'] },
  { name: 'موظف متابعة شحنات', perms: ['shipments.view', 'shipments.status', 'couriers.view', 'merchants.view'] },
  { name: 'محاسب', perms: ['shipments.view', 'merchants.view', 'money.view', 'money.handover', 'audit.view'] },
  { name: 'مسؤول مخزن', perms: ['shipments.view', 'shipments.status'] }
];
const DEFAULT_TITLES = SEED_POSITIONS.map((p) => p.name);

async function jobTitleName(repo, id) {
  if (!id) return null;
  const r = await repo.get('SELECT name FROM job_titles WHERE id = ?', [id]);
  return r ? r.name : null;
}

async function ensureDefaults(repo) {
  let rows = await repo.all('SELECT id, name, perms FROM job_titles ORDER BY sort, name');
  if (!rows.length) {
    for (let i = 0; i < SEED_POSITIONS.length; i++) {
      const p = SEED_POSITIONS[i];
      try {
        await repo.run('INSERT INTO job_titles (id, name, sort, perms) VALUES (?,?,?,?)',
          ['jt' + (i + 1), p.name, i + 1, JSON.stringify(p.perms)]);
      } catch (e) { /* موجود */ }
    }
    rows = await repo.all('SELECT id, name, perms FROM job_titles ORDER BY sort, name');
  }
  /* مسميات اتزرعت قبل الصلاحيات: تاخد الافتراضي مرة واحدة */
  for (const r of rows) {
    if (!r.perms) {
      const seed = SEED_POSITIONS.find((p) => p.name === r.name);
      const perms = seed ? seed.perms : [];
      await repo.run('UPDATE job_titles SET perms = ? WHERE id = ?', [JSON.stringify(perms), r.id]);
      r.perms = JSON.stringify(perms);
    }
  }
  /* حساب صاحب الشركة بياخد مسمى CEO لحد ما هو يغيّره بنفسه */
  const ceo = rows.find((r) => r.name === 'CEO');
  if (ceo) await repo.run("UPDATE users SET job_title_id = ? WHERE role = 'admin' AND job_title_id IS NULL", [ceo.id]);
  return rows;
}

async function listJobTitles(ctx) {
  const { repo, user } = ctx;
  requireUser(user);
  const rows = await ensureDefaults(repo);
  return {
    status: 200,
    body: {
      titles: rows.map((r) => ({ id: r.id, name: r.name, perms: A.parsePerms(r.perms) })),
      catalogue: PERMS
    }
  };
}

async function createJobTitle(ctx) {
  const { repo, user, body, ip } = ctx;
  requireAdmin(user);
  const name = str((body || {}).name, 2, 40, 'المسمى الوظيفي');
  const perms = cleanPerms((body || {}).perms);
  const dup = await repo.get('SELECT id FROM job_titles WHERE name = ?', [name]);
  if (dup) throw conflict('TITLE_TAKEN', 'المسمى ده موجود بالفعل');
  const max = await repo.get('SELECT COALESCE(MAX(sort), 0) AS m FROM job_titles');
  const id = 'jt' + Date.now().toString(36);
  await repo.tx(async (t) => {
    await t.run('INSERT INTO job_titles (id, name, sort, perms) VALUES (?,?,?,?)', [id, name, Number(max.m) + 1, JSON.stringify(perms)]);
    await A.logAudit(t, {
      user_id: user.id, user_name: user.name, role: user.role, action: 'job_title_create',
      entity: 'job_title', entity_id: id, to_value: name, ip, detail: { perms }
    });
  });
  return { status: 201, body: { title: { id, name, perms } } };
}

async function updateJobTitle(ctx) {
  const { repo, user, params, body, ip } = ctx;
  requireAdmin(user);
  const row = await repo.get('SELECT * FROM job_titles WHERE id = ?', [params.id]);
  if (!row) throw notFound('المسمى غير موجود');
  const b = body || {};
  const name = b.name === undefined ? row.name : str(b.name, 2, 40, 'المسمى الوظيفي');
  const oldPerms = A.parsePerms(row.perms);
  const perms = b.perms === undefined ? oldPerms : cleanPerms(b.perms);
  const dup = await repo.get('SELECT id FROM job_titles WHERE name = ? AND id <> ?', [name, row.id]);
  if (dup) throw conflict('TITLE_TAKEN', 'المسمى ده موجود بالفعل');
  const changedPerms = JSON.stringify(oldPerms.slice().sort()) !== JSON.stringify(perms.slice().sort());
  await repo.tx(async (t) => {
    await t.run('UPDATE job_titles SET name = ?, perms = ? WHERE id = ?', [name, JSON.stringify(perms), row.id]);
    await A.logAudit(t, {
      user_id: user.id, user_name: user.name, role: user.role,
      action: changedPerms ? 'position_perms_change' : 'job_title_update',
      entity: 'job_title', entity_id: row.id, from_value: row.name, to_value: name, ip,
      detail: changedPerms ? { before: oldPerms, after: perms } : undefined
    });
  });
  return { status: 200, body: { title: { id: row.id, name, perms } } };
}

async function deleteJobTitle(ctx) {
  const { repo, user, params, ip } = ctx;
  requireAdmin(user);
  const row = await repo.get('SELECT * FROM job_titles WHERE id = ?', [params.id]);
  if (!row) throw notFound('المسمى غير موجود');
  const used = await repo.get('SELECT COUNT(*) AS n FROM users WHERE job_title_id = ?', [row.id]);
  if (Number(used.n) > 0) throw conflict('TITLE_IN_USE', 'المسمى ده مستخدم مع ' + Number(used.n) + ' موظف — غيّر مسماهم الأول.');
  await repo.tx(async (t) => {
    await t.run('DELETE FROM job_titles WHERE id = ?', [row.id]);
    await A.logAudit(t, {
      user_id: user.id, user_name: user.name, role: user.role, action: 'job_title_delete',
      entity: 'job_title', entity_id: row.id, from_value: row.name, ip
    });
  });
  return { status: 200, body: { ok: true } };
}

/* ---------- إدارة المستخدمين (إدارة فقط) ---------- */
function userJson(r) {
  return {
    id: r.id, role: r.role, name: r.name,
    phone: r.phone || null, username: r.username || null,
    courierId: r.courier_id || null, merchantId: r.merchant_id || null,
    jobTitleId: r.job_title_id || null, jobTitle: r.job_title || null,
    perms: effectivePerms(r), permsOverride: parseOverride(r.perms_override),
    positionPerms: A.parsePerms(r.title_perms),
    drift: r.role === 'employee' ? driftOf(r) : [],
    active: !!Number(r.active), lastLoginAt: r.last_login_at || null,
    createdAt: r.created_at
  };
}

function driftOf(r) {
  const base = A.parsePerms(r.title_perms);
  const eff = effectivePerms(r);
  const added = eff.filter((k) => base.indexOf(k) < 0);
  const removed = base.filter((k) => eff.indexOf(k) < 0);
  return added.map((k) => ({ key: k, state: 'added' })).concat(removed.map((k) => ({ key: k, state: 'removed' })));
}

function validPin(pin) {
  const p = String(pin || '').trim();
  if (!/^\d{4,8}$/.test(p)) throw bad('الرقم السري لازم من ٤ لـ ٨ أرقام');
  return p;
}

async function listUsers(ctx) {
  const { repo, user } = ctx;
  requirePerm(user, 'users.manage');
  const rows = await repo.all('SELECT u.*, j.name AS job_title, j.perms AS title_perms FROM users u LEFT JOIN job_titles j ON j.id = u.job_title_id ORDER BY u.role, u.name');
  return { status: 200, body: { users: rows.map(userJson) } };
}

async function createUser(ctx) {
  const { repo, user, body, ip } = ctx;
  requirePerm(user, 'users.manage');
  const b = body || {};
  const role = String(b.role || '');
  if (role !== 'courier' && role !== 'merchant' && role !== 'employee') throw bad('النوع لازم مندوب أو تاجر أو موظف');
  const name = str(b.name, 2, 60, 'الاسم');
  const pin = validPin(b.pin);

  let login = null;
  if (role === 'courier' || role === 'employee') {
    login = String(b.phone || '').trim();
    if (!/^01[0-9]{9}$/.test(login)) throw bad('رقم الموبايل لازم يبدأ بـ 01 ويكون ١١ رقم');
  } else {
    login = String(b.username || '').trim().toLowerCase();
    if (!/^[a-z0-9_-]{3,20}$/.test(login)) throw bad('اسم المستخدم: ٣-٢٠ حرف إنجليزي أو رقم');
  }
  const clash = await repo.get('SELECT id FROM users WHERE phone = ? OR username = ?', [login, login]);
  if (clash) throw conflict('LOGIN_TAKEN', 'الدخول ده مستخدم بالفعل');

  if ((b.jobTitleId !== undefined || b.permsOverride !== undefined) && user.role !== 'admin') {
    throw forbidden('تعيين الوظيفة أو تعديل صلاحيات الشخص لصاحب الحساب بس.');
  }
  let permsOverride = null;
  if (role === 'employee' && b.permsOverride && typeof b.permsOverride === 'object') {
    permsOverride = JSON.stringify(parseOverride(JSON.stringify(b.permsOverride)));
  }
  let jobTitleId = null;
  if (role === 'employee' && (b.jobTitleId || b.jobTitle)) {
    const t = b.jobTitleId
      ? await repo.get('SELECT id FROM job_titles WHERE id = ?', [String(b.jobTitleId)])
      : await repo.get('SELECT id FROM job_titles WHERE name = ?', [String(b.jobTitle)]);
    if (!t) throw bad('المسمى الوظيفي غير معروف');
    jobTitleId = t.id;
  }

  const out = await repo.tx(async (t) => {
    const now = new Date().toISOString();
    let courierId = null, merchantId = null, userId;
    if (role === 'employee') {
      userId = 'u-emp' + Date.now().toString(36).slice(-5);
      await t.run('INSERT INTO users (id, role, name, phone, username, pin_hash, courier_id, merchant_id, job_title_id, perms_override, active, created_at) VALUES (?,?,?,?,NULL,?,NULL,NULL,?,?,1,?)',
        [userId, 'employee', name, login, hashPin(pin), jobTitleId, permsOverride, now]);
    } else if (role === 'courier') {
      const max = await t.get("SELECT COALESCE(MAX(CAST(substr(id, 2) AS INTEGER)), 0) AS m FROM couriers WHERE id LIKE 'c%'");
      courierId = 'c' + (Number(max.m) + 1);
      await t.run('INSERT INTO couriers (id, name, phone, zone, active) VALUES (?,?,?,?,1)', [courierId, name, login, str(b.zone || '', 0, 60, 'المنطقة')]);
      userId = 'u-' + courierId;
      await t.run('INSERT INTO users (id, role, name, phone, username, pin_hash, courier_id, merchant_id, active, created_at) VALUES (?,?,?,?,NULL,?,?,NULL,1,?)',
        [userId, 'courier', name, login, hashPin(pin), courierId, now]);
    } else {
      const max = await t.get("SELECT COALESCE(MAX(CAST(substr(id, 2) AS INTEGER)), 0) AS m FROM merchants WHERE id LIKE 'm%'");
      merchantId = 'm' + (Number(max.m) + 1);
      await t.run('INSERT INTO merchants (id, name, phone, created_at) VALUES (?,?,?,?)', [merchantId, name, str(b.phone2 || '', 0, 20, 'تليفون'), now]);
      userId = 'u-' + merchantId;
      await t.run('INSERT INTO users (id, role, name, phone, username, pin_hash, courier_id, merchant_id, active, created_at) VALUES (?,?,?,NULL,?,?,NULL,?,1,?)',
        [userId, 'merchant', name, login, hashPin(pin), merchantId, now]);
    }
    await A.logAudit(t, {
      user_id: user.id, user_name: user.name, role: user.role, action: 'user_create',
      entity: 'user', entity_id: userId, to_value: role, ip,
      detail: { role, name, login, courierId, merchantId }
    });
    return userId;
  });

  const row = await repo.get('SELECT u.*, j.name AS job_title, j.perms AS title_perms FROM users u LEFT JOIN job_titles j ON j.id = u.job_title_id WHERE u.id = ?', [out]);
  return { status: 201, body: { user: userJson(row) } };
}

async function updateUser(ctx) {
  const { repo, user, params, body, ip } = ctx;
  requirePerm(user, 'users.manage');
  const row = await repo.get('SELECT * FROM users WHERE id = ?', [params.id]);
  if (!row) throw notFound('المستخدم غير موجود');
  const b = body || {};

  const changes = {};
  if (b.name !== undefined) changes.name = str(b.name, 2, 60, 'الاسم');
  if (b.phone !== undefined && (row.role === 'courier' || row.role === 'employee')) {
    const ph = String(b.phone).trim();
    if (!/^01[0-9]{9}$/.test(ph)) throw bad('رقم الموبايل غير صحيح');
    const clash = await repo.get('SELECT id FROM users WHERE phone = ? AND id <> ?', [ph, row.id]);
    if (clash) throw conflict('LOGIN_TAKEN', 'الرقم ده مستخدم بالفعل');
    changes.phone = ph;
  }
  if (b.username !== undefined && row.role === 'merchant') {
    const un = String(b.username).trim().toLowerCase();
    if (!/^[a-z0-9_-]{3,20}$/.test(un)) throw bad('اسم المستخدم غير صحيح');
    const clash = await repo.get('SELECT id FROM users WHERE username = ? AND id <> ?', [un, row.id]);
    if (clash) throw conflict('LOGIN_TAKEN', 'الاسم ده مستخدم بالفعل');
    changes.username = un;
  }
  if (b.active !== undefined) {
    if (row.id === user.id && !b.active) throw conflict('SELF', 'مينفعش توقف حسابك إنت');
    changes.active = b.active ? 1 : 0;
  }
  if (b.zone !== undefined && row.courier_id) changes.zone = str(b.zone, 0, 60, 'المنطقة');
  if ((b.jobTitleId !== undefined || b.permsOverride !== undefined) && user.role !== 'admin') {
    throw forbidden('تعيين الوظيفة أو تعديل صلاحيات الشخص لصاحب الحساب بس.');
  }
  if (b.permsOverride !== undefined && row.role === 'employee') {
    if (b.permsOverride === null) changes.permsOverride = null;
    else changes.permsOverride = JSON.stringify(parseOverride(JSON.stringify(b.permsOverride)));
  }
  if (b.jobTitleId !== undefined && (row.role === 'employee' || row.role === 'admin')) {
    if (b.jobTitleId === null || b.jobTitleId === '') changes.jobTitleId = null;
    else {
      const t = await repo.get('SELECT id FROM job_titles WHERE id = ?', [String(b.jobTitleId)]);
      if (!t) throw bad('المسمى الوظيفي غير معروف');
      changes.jobTitleId = t.id;
    }
  }
  if (!Object.keys(changes).length) throw bad('مفيش تغييرات');

  await repo.tx(async (t) => {
    const sets = [];
    const vals = [];
    ['name', 'phone', 'username', 'active'].forEach((k) => {
      if (changes[k] !== undefined) { sets.push(k + ' = ?'); vals.push(changes[k]); }
    });
    if (changes.jobTitleId !== undefined) { sets.push('job_title_id = ?'); vals.push(changes.jobTitleId); }
    if (changes.permsOverride !== undefined) { sets.push('perms_override = ?'); vals.push(changes.permsOverride); }
    await t.run('UPDATE users SET ' + sets.join(', ') + ' WHERE id = ?', vals.concat([row.id]));
    if (row.courier_id) {
      if (changes.name !== undefined) await t.run('UPDATE couriers SET name = ? WHERE id = ?', [changes.name, row.courier_id]);
      if (changes.phone !== undefined) await t.run('UPDATE couriers SET phone = ? WHERE id = ?', [changes.phone, row.courier_id]);
      if (changes.zone !== undefined) await t.run('UPDATE couriers SET zone = ? WHERE id = ?', [changes.zone, row.courier_id]);
      if (changes.active !== undefined) await t.run('UPDATE couriers SET active = ? WHERE id = ?', [changes.active, row.courier_id]);
    }
    if (row.merchant_id && changes.name !== undefined) {
      await t.run('UPDATE merchants SET name = ? WHERE id = ?', [changes.name, row.merchant_id]);
    }
    if (changes.active !== undefined && !changes.active) {
      await t.run('DELETE FROM sessions WHERE user_id = ?', [row.id]);
    }
    await A.logAudit(t, {
      user_id: user.id, user_name: user.name, role: user.role,
      action: changes.permsOverride !== undefined ? 'user_perms_change' : 'user_update',
      entity: 'user', entity_id: row.id, ip, detail: changes
    });
  });

  const fresh = await repo.get('SELECT u.*, j.name AS job_title, j.perms AS title_perms FROM users u LEFT JOIN job_titles j ON j.id = u.job_title_id WHERE u.id = ?', [row.id]);
  return { status: 200, body: { user: userJson(fresh) } };
}

async function setUserPin(ctx) {
  const { repo, user, params, body, ip } = ctx;
  requirePerm(user, 'users.manage');
  const row = await repo.get('SELECT * FROM users WHERE id = ?', [params.id]);
  if (!row) throw notFound('المستخدم غير موجود');
  const pin = validPin((body || {}).pin);
  await repo.tx(async (t) => {
    await t.run('UPDATE users SET pin_hash = ? WHERE id = ?', [hashPin(pin), row.id]);
    await t.run('DELETE FROM sessions WHERE user_id = ?', [row.id]);
    await A.logAudit(t, {
      user_id: user.id, user_name: user.name, role: user.role, action: 'pin_change',
      entity: 'user', entity_id: row.id, ip, detail: { target: row.name }
    });
  });
  return { status: 200, body: { ok: true, user: userJson(row) } };
}

module.exports = {
  HttpError, STATUSES,
  bootstrap, changes, getShipment, createShipment, setStatus, collect,
  assignCourier, bulkStatus, setRate, auditList, requireUser,
  // المرحلة التانية
  merchantRatesEndpoint, merchantCreateShipment, createPickup, listPickups, updatePickup,
  statement, courierCash, createHandover, confirmHandover, moneySummary,
  listUsers, createUser, updateUser, setUserPin, listHandovers,
  listJobTitles, createJobTitle, updateJobTitle, deleteJobTitle, ensureDefaults,
  createPayout, reversePayout, listPayouts
};
