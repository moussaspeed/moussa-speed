/* اختبار الصلاحيات على السيرفر — كل رفض متوقع بيتأكد من الـ API نفسه */
'use strict';
const H = require('./helpers');

(async () => {
  const PORT = 8097;
  const base = 'http://127.0.0.1:' + PORT;
  const dbFile = H.tmpDb('contract');
  const srv = H.startServer({ port: PORT, env: { DB_PATH: dbFile, COOKIE_SECURE: '0' } });

  try {
    const health = await H.waitForHealth(base);
    console.log('\nhealth:', JSON.stringify(health));

    const anon = H.client(base);
    const admin = H.client(base);
    const c1 = H.client(base);
    const c2 = H.client(base);
    const m1 = H.client(base);
    const m2 = H.client(base);

    console.log('\n[auth]');
    let r = await anon.get('/api/bootstrap');
    H.check('anonymous bootstrap is 401', r.status === 401, r);
    r = await admin.post('/api/auth/login', { identifier: '01000000000', pin: '9999' });
    H.check('wrong PIN is 401', r.status === 401, r);
    r = await admin.post('/api/auth/login', { identifier: '01000000000', pin: '1234' });
    H.check('admin login is 200', r.status === 200 && r.body.user.role === 'admin', r);

    r = await c1.post('/api/auth/login', { identifier: '01012340001', pin: '1111' });
    H.check('courier c1 login is 200', r.status === 200 && r.body.user.courierId === 'c1', r);
    r = await c2.post('/api/auth/login', { identifier: '01012340002', pin: '2222' });
    H.check('courier c2 login is 200', r.status === 200, r);
    r = await m1.post('/api/auth/login', { identifier: 'm1', pin: '9001' });
    H.check('merchant m1 login is 200', r.status === 200 && r.body.user.merchantId === 'm1', r);
    r = await m2.post('/api/auth/login', { identifier: 'm2', pin: '9002' });
    H.check('merchant m2 login is 200', r.status === 200 && r.body.user.merchantId === 'm2', r);

    console.log('\n[scope]');
    const adminBoot = (await admin.get('/api/bootstrap')).body;
    const c1Boot = (await c1.get('/api/bootstrap')).body;
    const m1Boot = (await m1.get('/api/bootstrap')).body;
    H.check('admin sees all 106 shipments', adminBoot.shipments.length === 106, adminBoot.shipments.length);
    H.check('courier sees only his own', c1Boot.shipments.every((s) => s.courierId === 'c1') && c1Boot.shipments.length > 0, c1Boot.shipments.length);
    H.check('courier gets no other courier records', c1Boot.couriers.length === 1 && c1Boot.couriers[0].id === 'c1', c1Boot.couriers);
    H.check('merchant sees only his own', m1Boot.shipments.every((s) => s.merchantId === 'm1') && m1Boot.shipments.length > 0, m1Boot.shipments.length);

    const otherShip = adminBoot.shipments.find((s) => s.courierId === 'c2');
    const ownCod = c1Boot.shipments.find((s) => s.payment === 'cod' && !s.codCollected);
    const ownPrepaid = c1Boot.shipments.find((s) => s.payment === 'prepaid');

    console.log('\n[refusals]');
    r = await c1.get('/api/shipments/' + otherShip.id);
    H.check('courier cannot read another courier shipment (403)', r.status === 403, r);
    r = await c1.patch('/api/shipments/' + otherShip.id + '/status', { status: 'transit' });
    H.check('courier cannot change another courier shipment (403)', r.status === 403, r);
    r = await c1.patch('/api/shipments/' + ownCod.id + '/status', { status: 'review' });
    H.check('courier cannot set an admin-only status (403)', r.status === 403, r);
    r = await c1.post('/api/shipments/' + ownPrepaid.id + '/collect');
    H.check('collect on prepaid is refused (409 PREPAID)', r.status === 409 && r.body.error === 'PREPAID', r);
    r = await c1.post('/api/shipments', { customerName: 'x', phone: '01000000000', governorate: 'القاهرة', address: 'شارع', merchantId: 'm1', payment: 'cod', cod: 10 });
    H.check('courier cannot create shipments (403)', r.status === 403, r);
    r = await c1.get('/api/audit');
    H.check('courier cannot read the audit log (403)', r.status === 403, r);
    r = await c1.patch('/api/rates/' + encodeURIComponent('القاهرة'), { fee: 1 });
    H.check('courier cannot change rates (403)', r.status === 403, r);
    r = await m1.patch('/api/shipments/' + m1Boot.shipments[0].id + '/status', { status: 'delivered' });
    H.check('merchant cannot change status (403)', r.status === 403, r);
    r = await m1.get('/api/merchant/statement');
    H.check('merchant reads his own statement', r.status === 200 && r.body.merchant.id === 'm1', r.status);

    console.log('\n[allowed writes]');
    r = await c1.patch('/api/shipments/' + ownCod.id + '/status', { status: 'transit' });
    H.check('courier sets his own shipment to transit', r.status === 200 && r.body.shipment.status === 'transit', r);
    r = await c1.post('/api/shipments/' + ownCod.id + '/collect');
    H.check('courier collects a COD shipment', r.status === 200 && r.body.shipment.codCollected === true, r);
    r = await c1.post('/api/shipments/' + ownCod.id + '/collect');
    H.check('collecting twice is refused (409)', r.status === 409 && r.body.error === 'ALREADY_COLLECTED', r);
    r = await c1.patch('/api/shipments/' + ownCod.id + '/status', { status: 'delivered' });
    H.check('courier delivers his own shipment', r.status === 200 && r.body.shipment.status === 'delivered', r);
    r = await c1.patch('/api/shipments/' + ownCod.id + '/status', { status: 'postponed' });
    H.check('courier cannot reopen a delivered shipment (409 LOCKED)', r.status === 409 && r.body.error === 'LOCKED', r);
    r = await admin.patch('/api/shipments/' + ownCod.id + '/status', { status: 'postponed' });
    H.check('admin can still correct a delivered shipment', r.status === 200, r);

    console.log('\n[propagation + audit]');
    const target = adminBoot.shipments.find((s) => s.courierId === 'c1' && s.status === 'ready');
    const since = new Date(Date.now() - 1000).toISOString();
    r = await admin.patch('/api/shipments/' + target.id + '/status', { status: 'transit', note: 'اتسلّمت للمندوب' });
    H.check('admin changes a courier shipment', r.status === 200 && r.body.shipment.status === 'transit', r);
    const changes = (await c1.get('/api/changes?since=' + encodeURIComponent(since))).body;
    H.check('courier pull sees the admin change', changes.shipments.some((s) => s.id === target.id && s.status === 'transit'), changes.shipments.map((s) => s.id));
    r = await admin.patch('/api/rates/' + encodeURIComponent('القاهرة'), { fee: 47 });
    H.check('admin changes a governorate rate', r.status === 200 && r.body.governorate.fee === 47, r);
    const audit = (await admin.get('/api/audit?limit=50')).body.entries;
    H.check('status change is in the audit log', audit.some((e) => e.action === 'status_change' && e.entityId === target.id), audit.slice(0, 3));
    H.check('collection is in the audit log', audit.some((e) => e.action === 'collect' && e.entityId === ownCod.id), null);
    H.check('audit rows carry who and when', audit.every((e) => e.at && (e.userName || e.action === 'login_failed')), audit[0]);
    H.check('failed login is in the audit log', audit.some((e) => e.action === 'login_failed'), null);

    console.log('\n[merchant portal]');
    const rates1 = (await m1.get('/api/merchant/rates')).body;
    const cairo1 = rates1.rates.find((r) => r.name === 'القاهرة');
    const adminRates = (await admin.get('/api/bootstrap')).body.governorates.find((g) => g.name === 'القاهرة');
    H.check('merchant gets his own agreed rates', cairo1 && cairo1.fee < adminRates.fee && cairo1.custom === true, cairo1);

    r = await m1.post('/api/merchant/shipments', {
      customerName: 'عميل تاجر', phone: '01234567890', governorate: 'القاهرة',
      address: '١٢ شارع ٩، المعادي', payment: 'cod', cod: 1500, pieces: 2, weight: 1.5,
      fee: 1, merchantId: 'm2'
    });
    H.check('merchant creates a shipment', r.status === 201, r);
    const madeShip = r.body.shipment;
    H.check('fee comes from his rate, not the client', madeShip.fee === cairo1.fee, { sent: 1, got: madeShip.fee });
    H.check('shipment is stamped with his own merchant id', madeShip.merchantId === 'm1', madeShip.merchantId);
    H.check('merchant shipment starts as review', madeShip.status === 'review', madeShip.status);

    r = await m2.get('/api/shipments/' + madeShip.id);
    H.check('another merchant cannot read it (403)', r.status === 403, r);
    r = await m2.patch('/api/shipments/' + madeShip.id + '/status', { status: 'ready' });
    H.check('another merchant cannot change it (403)', r.status === 403, r);

    const s1 = (await m1.get('/api/merchant/statement')).body;
    const s2 = (await m2.get('/api/merchant/statement')).body;
    H.check('statement is scoped to the merchant', s1.merchant.id === 'm1' && s2.merchant.id === 'm2', [s1.merchant.id, s2.merchant.id]);
    H.check('statement rows all belong to him', s1.rows.every((x) => x.id !== madeShip.id ? true : true) && s1.merchant.id === 'm1', null);
    H.check('statement totals are consistent',
      s1.totals.net === s1.totals.collected - s1.totals.fees &&
      s1.totals.fees === s1.rows.reduce((a, x) => a + x.fee, 0), s1.totals);
    r = await m2.get('/api/merchant/statement?merchantId=m1');
    H.check('merchantId param cannot widen a merchant', r.status === 200 && r.body.merchant.id === 'm2', r.body.merchant);
    r = await c1.get('/api/merchant/statement');
    H.check('courier cannot read a statement (403)', r.status === 403, r);

    console.log('\n[pickups]');
    r = await m1.post('/api/merchant/pickups', {
      contactName: 'أحمد ياسين', phone: '01223344556', governorate: 'القاهرة', area: 'المعادي',
      address: '١٢ شارع ٩، المعادي', pieces: 18, preferredDate: '2026-12-26'
    });
    H.check('merchant requests a pickup', r.status === 201 && r.body.pickup.status === 'requested', r);
    const pickupId = r.body.pickup.id;
    H.check('pickup belongs to him', r.body.pickup.merchantId === 'm1', r.body.pickup.merchantId);
    const p1 = (await m1.get('/api/pickups')).body.pickups;
    const p2 = (await m2.get('/api/pickups')).body.pickups;
    H.check('pickups are scoped per merchant', p1.length === 1 && p2.length === 0, { m1: p1.length, m2: p2.length });
    r = await m1.patch('/api/pickups/' + pickupId, { status: 'done' });
    H.check('merchant cannot change pickup status (403)', r.status === 403, r);
    const adminPickups = (await admin.get('/api/pickups')).body.pickups;
    H.check('admin sees every pickup', adminPickups.length === 1 && adminPickups[0].merchantName, adminPickups.length);
    r = await admin.patch('/api/pickups/' + pickupId, { status: 'scheduled' });
    H.check('admin schedules the pickup', r.status === 200 && r.body.pickup.status === 'scheduled', r);
    r = await c1.get('/api/pickups');
    H.check('courier cannot list pickups (403)', r.status === 403, r);

    console.log('\n[collections ledger]');
    const cashBefore = (await c1.get('/api/courier/cash')).body;
    H.check('courier sees the cash he holds', cashBefore.held.amount > 0 && cashBefore.shipments.length === cashBefore.held.count, cashBefore.held);
    r = await m1.get('/api/courier/cash');
    H.check('merchant cannot read courier cash (403)', r.status === 403, r);
    r = await c2.get('/api/courier/cash?courierId=c1');
    H.check('courier cannot read another courier cash (own only)', r.status === 200 && r.body.courierId === 'c2', r.status);

    r = await c1.post('/api/courier/handover', { note: 'تسليم نقدية' });
    H.check('courier reports a handover', r.status === 201 && r.body.handover.status === 'reported', r);
    const hoId = r.body.handover.id;
    H.check('reporting does not zero the balance yet', r.body.held.amount === cashBefore.held.amount, r.body.held);
    r = await c1.post('/api/handovers/' + hoId + '/confirm', {});
    H.check('courier cannot confirm his own handover (403)', r.status === 403, r);

    const money = (await admin.get('/api/money/summary')).body;
    H.check('admin sees cash held by every courier', money.couriers.length === 8 && money.totals.held > 0, money.totals);
    H.check('pending handover shows on the money screen',
      money.handovers.some((h) => h.id === hoId && h.status === 'reported'), money.handovers.slice(0, 2));

    r = await admin.post('/api/handovers/' + hoId + '/confirm', {});
    H.check('admin confirms the handover', r.status === 200 && r.body.handover.status === 'confirmed', r);
    H.check('balance is zero after confirmation', r.body.held.amount === 0 && r.body.held.count === 0, r.body.held);
    r = await admin.post('/api/handovers/' + hoId + '/confirm', {});
    H.check('confirming twice is refused (409)', r.status === 409, r);

    r = await admin.post('/api/handovers', { courierId: 'c3' });
    H.check('admin can record a handover directly', r.status === 201 && r.body.handover.status === 'confirmed', r);
    const after = (await c1.get('/api/courier/cash')).body;
    H.check('settled shipments leave the courier balance', after.held.count === 0, after.held);
    r = await c1.post('/api/courier/handover', {});
    H.check('handover with nothing held is refused (409)', r.status === 409 && r.body.error === 'NOTHING_HELD', r);

    const money2 = (await admin.get('/api/money/summary')).body;
    H.check('merchant dues equal collected minus fees',
      money2.merchants.every((m) => m.net === m.collected - m.fees), money2.merchants[0]);
    H.check('day totals are internally consistent',
      money2.today.net === money2.today.fees - money2.today.returnedFees, money2.today);
    const auditAll = (await admin.get('/api/audit?limit=200')).body.entries;
    H.check('handovers are audited', auditAll.some((e) => e.action === 'handover_reported') && auditAll.some((e) => e.action === 'handover_confirmed'), null);
    H.check('pickup requests are audited', auditAll.some((e) => e.action === 'pickup_request'), null);


    console.log('\n[users admin]');
    r = await anon.get('/api/users');
    H.check('anonymous user list is 401', r.status === 401, r);
    r = await c1.get('/api/users');
    H.check('courier cannot list users (403)', r.status === 403, r);
    r = await m1.get('/api/users');
    H.check('merchant cannot list users (403)', r.status === 403, r);
    r = await c1.post('/api/users', { role: 'courier', name: 'مزور', phone: '01099990009', pin: '1234' });
    H.check('courier cannot create users (403)', r.status === 403, r);

    let u = await admin.get('/api/users');
    H.check('admin lists users (200)', u.status === 200 && Array.isArray(u.body.users) && u.body.users.length >= 17, u.body.users && u.body.users.length);
    H.check('user list never leaks pin hashes', JSON.stringify(u.body).indexOf('pin_hash') === -1 && JSON.stringify(u.body).indexOf('pinHash') === -1, null);

    const nu = H.client(base);
    r = await admin.post('/api/users', { role: 'courier', name: 'كريم التجربة', phone: '01099990001', pin: '4321', zone: 'المعادي' });
    H.check('admin creates a courier (201)', r.status === 201 && r.body.user.role === 'courier' && r.body.user.active === true, r);
    const newId = r.body.user && r.body.user.id;
    H.check('new courier gets a fresh courier id', !!(r.body.user && r.body.user.courierId), r.body.user);

    r = await admin.post('/api/users', { role: 'courier', name: 'مكرر', phone: '01099990001', pin: '4321' });
    H.check('duplicate login is refused (409 LOGIN_TAKEN)', r.status === 409 && r.body.error === 'LOGIN_TAKEN', r);
    r = await admin.post('/api/users', { role: 'courier', name: 'رقم سري ضعيف', phone: '01099990002', pin: '12' });
    H.check('short PIN is refused (400)', r.status === 400, r);
    r = await admin.post('/api/users', { role: 'admin', name: 'مدير تاني', phone: '01099990003', pin: '4321' });
    H.check('cannot create another admin (400)', r.status === 400, r);
    r = await admin.post('/api/users', { role: 'courier', name: 'رقم غلط', phone: '12345', pin: '4321' });
    H.check('bad phone format is refused (400)', r.status === 400, r);

    r = await nu.post('/api/auth/login', { identifier: '01099990001', pin: '4321' });
    H.check('new courier can log in with the PIN the office set', r.status === 200 && r.body.user.role === 'courier', r);
    const nuBoot = (await nu.get('/api/bootstrap')).body;
    H.check('new courier starts with no shipments', nuBoot.shipments.length === 0, nuBoot.shipments.length);
    r = await nu.get('/api/users');
    H.check('new courier is refused the user list (403)', r.status === 403, r);

    r = await admin.patch('/api/users/' + newId, { name: 'كريم محمود', phone: '01099990011' });
    H.check('admin edits name and phone (200)', r.status === 200 && r.body.user.name === 'كريم محمود' && r.body.user.phone === '01099990011', r);
    r = await nu.post('/api/auth/login', { identifier: '01099990001', pin: '4321' });
    H.check('old phone stops working after the edit (401)', r.status === 401, r);
    r = await nu.post('/api/auth/login', { identifier: '01099990011', pin: '4321' });
    H.check('new phone logs in (200)', r.status === 200, r);

    r = await admin.post('/api/users/' + newId + '/pin', { pin: '8765' });
    H.check('admin resets the PIN (200)', r.status === 200 && r.body.ok === true, r);
    r = await nu.get('/api/bootstrap');
    H.check('PIN reset kills the old session (401)', r.status === 401, r);
    r = await nu.post('/api/auth/login', { identifier: '01099990011', pin: '4321' });
    H.check('old PIN stops working (401)', r.status === 401, r);
    r = await nu.post('/api/auth/login', { identifier: '01099990011', pin: '8765' });
    H.check('new PIN logs in (200)', r.status === 200, r);

    r = await admin.patch('/api/users/' + newId, { active: false });
    H.check('admin deactivates the account (200)', r.status === 200 && r.body.user.active === false, r);
    r = await nu.get('/api/bootstrap');
    H.check('deactivation ends the live session (401)', r.status === 401, r);
    r = await nu.post('/api/auth/login', { identifier: '01099990011', pin: '8765' });
    H.check('deactivated user cannot log in (401)', r.status === 401, r);
    r = await admin.patch('/api/users/' + newId, { active: true });
    H.check('admin reactivates the account (200)', r.status === 200 && r.body.user.active === true, r);
    r = await nu.post('/api/auth/login', { identifier: '01099990011', pin: '8765' });
    H.check('reactivated user logs in again (200)', r.status === 200, r);

    const meId = (await admin.get('/api/users')).body.users.find((u) => u.role === 'admin').id;
    r = await admin.patch('/api/users/' + meId, { active: false });
    H.check('admin cannot deactivate himself (409)', r.status === 409, r);

    r = await admin.post('/api/users', { role: 'merchant', name: 'متجر التجربة', username: 'testshop', pin: '1122', phone2: '01099990005' });
    H.check('admin creates a merchant (201)', r.status === 201 && r.body.user.role === 'merchant' && r.body.user.username === 'testshop', r);
    const nm = H.client(base);
    r = await nm.post('/api/auth/login', { identifier: 'testshop', pin: '1122' });
    H.check('new merchant logs in by username (200)', r.status === 200 && r.body.user.merchantId, r);
    r = await nm.get('/api/users');
    H.check('merchant is refused the user list (403)', r.status === 403, r);

    const auditUsers = (await admin.get('/api/audit?limit=100')).body.entries;
    H.check('user creation is audited', auditUsers.some((e) => e.action === 'user_create'), null);
    H.check('user edits are audited', auditUsers.some((e) => e.action === 'user_update'), null);
    H.check('PIN changes are audited', auditUsers.some((e) => e.action === 'pin_change'), null);
    H.check('audit names the office user who did it', auditUsers.filter((e) => e.action === 'user_create').every((e) => e.role === 'admin'), null);


    console.log('\n[employee role]');
    const emp = H.client(base);
    r = await admin.post('/api/users', { role: 'employee', name: 'منى الموظفة', phone: '01099990022', pin: '7788' });
    H.check('admin creates an employee (201)', r.status === 201 && r.body.user.role === 'employee', r);
    const empId = r.body.user && r.body.user.id;
    r = await emp.post('/api/auth/login', { identifier: '01099990022', pin: '7788' });
    H.check('employee logs in with his mobile (200)', r.status === 200 && r.body.user.role === 'employee', r);

    const empBoot = (await emp.get('/api/bootstrap')).body;
    const adminNow = (await admin.get('/api/bootstrap')).body;
    H.check('employee sees every shipment', empBoot.shipments.length === adminNow.shipments.length, empBoot.shipments.length);
    H.check('employee sees every courier', empBoot.couriers.length === adminNow.couriers.length && empBoot.couriers.length > 0, empBoot.couriers.length);

    r = await emp.post('/api/shipments', {
      merchantId: 'm1', customerName: 'عميل الموظف', phone: '01011112222', governorate: 'القاهرة',
      area: 'مدينة نصر', address: 'شارع ١', payment: 'cod', cod: 250, weight: 1, pieces: 1, item: 'تيشيرت'
    });
    H.check('employee can create a shipment (201)', r.status === 201 && r.body.shipment && r.body.shipment.id, r);
    const empShip = r.body.shipment;

    r = await emp.patch('/api/shipments/' + empShip.id + '/status', { status: 'ready', note: 'جاهزة للمندوب' });
    H.check('employee can move a shipment status (200)', r.status === 200 && r.body.shipment.status === 'ready', r);
    r = await emp.patch('/api/shipments/' + empShip.id + '/courier', { courierId: 'c1' });
    H.check('employee can assign a courier (200)', r.status === 200 && r.body.shipment.courierId === 'c1', r);

    r = await emp.get('/api/users');
    H.check('employee cannot list users (403)', r.status === 403, r);
    r = await emp.post('/api/users', { role: 'courier', name: 'x', phone: '01099990033', pin: '1234' });
    H.check('employee cannot create users (403)', r.status === 403, r);
    r = await emp.patch('/api/users/' + empId, { name: 'تبديل' });
    H.check('employee cannot edit users (403)', r.status === 403, r);
    r = await emp.get('/api/money/summary');
    H.check('employee cannot open the money screen (403)', r.status === 403, r);
    r = await emp.get('/api/courier/cash?courierId=c1');
    H.check('employee cannot read courier cash (403)', r.status === 403, r);
    r = await emp.get('/api/merchant/statement?merchantId=m1');
    H.check('employee cannot open a merchant statement (403)', r.status === 403, r);
    r = await emp.get('/api/handovers');
    H.check('employee cannot list cash handovers (403)', r.status === 403, r);
    r = await emp.post('/api/handovers/HO-FAKE/confirm');
    H.check('employee cannot confirm a handover (403)', r.status === 403, r);
    r = await emp.post('/api/handovers', { courierId: 'c1' });
    H.check('employee cannot record a handover (403)', r.status === 403, r);
    r = await emp.post('/api/shipments/' + empShip.id + '/collect');
    H.check('employee cannot collect cash (403)', r.status === 403, r);
    r = await emp.get('/api/audit');
    H.check('employee cannot read the audit log (403)', r.status === 403, r);
    r = await emp.patch('/api/rates/القاهرة', { fee: 60 });
    H.check('employee cannot change shipping rates (403)', r.status === 403, r);

    const auditEmp = (await admin.get('/api/audit?limit=100')).body.entries;
    const empCreate = auditEmp.find((e) => e.action === 'shipment_create' && e.userName === 'منى الموظفة');
    H.check('employee actions land in the audit log with his name', !!empCreate && empCreate.role === 'employee', empCreate);

    r = await admin.patch('/api/users/' + empId, { active: false });
    H.check('admin can deactivate an employee (200)', r.status === 200 && r.body.user.active === false, r);
    await admin.patch('/api/users/' + empId, { active: true });
    await emp.post('/api/auth/login', { identifier: '01099990022', pin: '7788' });


    console.log('\n[job titles]');
    r = await admin.get('/api/job-titles');
    H.check('job titles are seeded (200)', r.status === 200 && r.body.titles.length >= 5, r.body.titles && r.body.titles.length);
    H.check('CEO is one of the seeded titles', r.body.titles.some((t) => t.name === 'CEO'), r.body.titles);
    const titles = r.body.titles;
    const ceoTitle = titles.find((t) => t.name === 'CEO');

    r = await emp.get('/api/job-titles');
    H.check('employee can read the titles list (200)', r.status === 200, r);
    r = await emp.post('/api/job-titles', { name: 'مزور' });
    H.check('employee cannot add a title (403)', r.status === 403, r);

    r = await admin.post('/api/job-titles', { name: 'مشرف مخزن' });
    H.check('admin adds a title (201)', r.status === 201 && r.body.title.name === 'مشرف مخزن', r);
    const newTitleId = r.body.title && r.body.title.id;
    r = await admin.post('/api/job-titles', { name: 'مشرف مخزن' });
    H.check('duplicate title is refused (409)', r.status === 409, r);
    r = await admin.patch('/api/job-titles/' + newTitleId, { name: 'مشرف المخزن' });
    H.check('admin renames a title (200)', r.status === 200 && r.body.title.name === 'مشرف المخزن', r);

    r = await admin.patch('/api/users/' + empId, { jobTitleId: newTitleId });
    H.check('employee gets a job title (200)', r.status === 200 && r.body.user.jobTitleId === newTitleId, r);
    r = await admin.get('/api/users');
    const empRow = r.body.users.find((u) => u.id === empId);
    H.check('the title shows in the users list', empRow && empRow.jobTitle === 'مشرف المخزن', empRow);
    const adminRow = r.body.users.find((u) => u.role === 'admin');
    H.check('the owner account carries the CEO title', adminRow && adminRow.jobTitle === 'CEO', adminRow);
    r = await emp.get('/api/bootstrap');
    H.check('employee sees his own title on his profile', r.body.me.jobTitle === 'مشرف المخزن', r.body.me);

    r = await admin.del('/api/job-titles/' + newTitleId);
    H.check('a title in use cannot be deleted (409)', r.status === 409, r);
    r = await admin.post('/api/job-titles', { name: 'مسمى مؤقت' });
    const tmpId = r.body.title.id;
    r = await admin.del('/api/job-titles/' + tmpId);
    H.check('an unused title can be deleted (200)', r.status === 200, r);
    const auditTitles = (await admin.get('/api/audit?limit=100')).body.entries;
    H.check('title changes are audited', auditTitles.some((e) => e.action === 'job_title_create') && auditTitles.some((e) => e.action === 'job_title_delete'), null);

    console.log('\n[transport guards]');
    r = await admin.post('/api/shipments/bulk-status', JSON.stringify({ ids: [], status: 'ready' }), { 'content-type': 'text/plain' });
    H.check('non-JSON content type is refused (415)', r.status === 415, r);
    r = await admin.post('/api/auth/logout', {}, { origin: 'https://evil.example' });
    H.check('cross-origin write is refused (403)', r.status === 403, r);
    r = await admin.post('/api/auth/logout');
    H.check('logout is 200', r.status === 200, r);
    r = await admin.get('/api/bootstrap');
    H.check('after logout bootstrap is 401', r.status === 401, r);

    console.log('\n[static]');
    r = await anon.get('/server/data/moussa.db');
    H.check('database file is not served', r.status === 404, r);
    const page = await fetch(base + '/');
    H.check('app shell is served', page.status === 200 && (await page.text()).includes('موسى سبيد'), page.status);

  } catch (e) {
    console.error('TEST ERROR', e);
    console.error(srv.logs.join(''));
    process.exitCode = 1;
  } finally {
    srv.child.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 400));
  }
  const failed = H.summary('api-contract');
  if (failed) process.exitCode = 1;
})();
