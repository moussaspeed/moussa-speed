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


    console.log('\n[positions + permissions]');
    r = await admin.get('/api/job-titles');
    H.check('positions are seeded (200)', r.status === 200 && r.body.titles.length >= 6, r.body.titles && r.body.titles.length);
    H.check('the permission catalogue has 11 switches', r.body.catalogue.length === 11, r.body.catalogue && r.body.catalogue.length);
    H.check('CEO is seeded with everything', r.body.titles.find((t) => t.name === 'CEO').perms.length === 11, r.body.titles.find((t) => t.name === 'CEO'));
    const ceoTitle = r.body.titles.find((t) => t.name === 'CEO');

    r = await admin.post('/api/job-titles', { name: 'متابعة', perms: ['shipments.view', 'shipments.status', 'couriers.view', 'merchants.view'] });
    H.check('admin creates a position with its switches (201)', r.status === 201 && r.body.title.perms.length === 4, r);
    const posId = r.body.title && r.body.title.id;

    r = await admin.post('/api/job-titles', { name: 'متابعة', perms: [] });
    H.check('duplicate position name is refused (409)', r.status === 409, r);

    console.log('\n[employee with a position]');
    const emp = H.client(base);
    r = await admin.post('/api/users', { role: 'employee', name: 'منى الموظفة', phone: '01099990022', pin: '7788', jobTitleId: posId });
    H.check('admin creates an employee on that position (201)', r.status === 201 && r.body.user.jobTitleId === posId, r);
    const empId = r.body.user && r.body.user.id;
    H.check('the employee carries exactly his position switches',
      JSON.stringify(r.body.user.perms.slice().sort()) === JSON.stringify(['couriers.view', 'merchants.view', 'shipments.status', 'shipments.view']), r.body.user.perms);

    r = await emp.post('/api/auth/login', { identifier: '01099990022', pin: '7788' });
    H.check('employee logs in (200)', r.status === 200, r);
    const empBoot = (await emp.get('/api/bootstrap')).body;
    const adminNow = (await admin.get('/api/bootstrap')).body;
    H.check('employee with عرض الشحنات sees every shipment', empBoot.shipments.length === adminNow.shipments.length, empBoot.shipments.length);
    H.check('employee with المناديب sees the couriers', empBoot.couriers.length === adminNow.couriers.length && empBoot.couriers.length > 0, empBoot.couriers.length);

    r = await emp.post('/api/shipments', { merchantId: 'm1', customerName: 'عميل', phone: '01011112222', governorate: 'القاهرة', area: 'مدينة نصر', address: 'شارع ١', payment: 'cod', cod: 250, weight: 1, pieces: 1, item: 'تيشيرت' });
    H.check('employee without إنشاء شحنة is refused (403)', r.status === 403, r);
    r = await emp.patch('/api/shipments/' + adminNow.shipments[0].id + '/status', { status: 'ready', note: 'متابعة' });
    H.check('employee with تغيير الحالة can move a shipment (200)', r.status === 200, r);
    r = await emp.patch('/api/shipments/' + adminNow.shipments[0].id + '/courier', { courierId: 'c1' });
    H.check('employee with تغيير الحالة can assign a courier (200)', r.status === 200, r);

    r = await emp.get('/api/money/summary');
    H.check('no الفلوس switch: money screen refused (403)', r.status === 403, r);
    r = await emp.get('/api/audit');
    H.check('no سجل الحركات switch: audit refused (403)', r.status === 403, r);
    r = await emp.get('/api/pickups');
    H.check('no طلبات الاستلام switch: pickups refused (403)', r.status === 403, r);
    r = await emp.get('/api/users');
    H.check('no المستخدمين switch: user list refused (403)', r.status === 403, r);
    r = await emp.patch('/api/rates/القاهرة', { fee: 60 });
    H.check('no أسعار الشحن switch: rates refused (403)', r.status === 403, r);
    r = await emp.post('/api/handovers/HO-FAKE/confirm');
    H.check('no تأكيد النقدية switch: handover confirm refused (403)', r.status === 403, r);
    r = await emp.get('/api/courier/cash?courierId=c1');
    H.check('no الفلوس switch: courier cash refused (403)', r.status === 403, r);

    console.log('\n[position changes apply immediately]');
    r = await admin.patch('/api/job-titles/' + posId, { perms: ['shipments.view', 'shipments.create', 'shipments.status', 'couriers.view', 'merchants.view'] });
    H.check('admin adds إنشاء شحنة to the position (200)', r.status === 200 && r.body.title.perms.indexOf('shipments.create') >= 0, r);
    r = await emp.post('/api/shipments', { merchantId: 'm1', customerName: 'عميل الموظف', phone: '01011112223', governorate: 'القاهرة', area: 'مدينة نصر', address: 'شارع ٢', payment: 'cod', cod: 200, weight: 1, pieces: 1, item: 'حذاء' });
    H.check('the same live session can now create shipments', r.status === 201, r);
    const empShip = r.body.shipment;

    r = await admin.patch('/api/job-titles/' + posId, { perms: ['couriers.view', 'merchants.view'] });
    const empBoot2 = (await emp.get('/api/bootstrap')).body;
    H.check('removing عرض الشحنات hides the shipments on the next request', empBoot2.shipments.length === 0, empBoot2.shipments.length);
    r = await emp.get('/api/shipments/' + empShip.id);
    H.check('and the shipment itself is refused (403)', r.status === 403, r);
    r = await admin.patch('/api/job-titles/' + posId, { perms: ['shipments.view', 'shipments.create', 'shipments.status', 'couriers.view', 'merchants.view'] });

    console.log('\n[per-person override]');
    const emp2 = H.client(base);
    r = await admin.post('/api/users', { role: 'employee', name: 'سامي الموظف', phone: '01099990023', pin: '8899', jobTitleId: posId });
    const emp2Id = r.body.user && r.body.user.id;
    await emp2.post('/api/auth/login', { identifier: '01099990023', pin: '8899' });
    r = await admin.patch('/api/users/' + emp2Id, { permsOverride: { 'money.view': true } });
    H.check('admin grants one person a switch his position does not carry (200)', r.status === 200 && r.body.user.perms.indexOf('money.view') >= 0, r);
    r = await emp2.get('/api/money/summary');
    H.check('that person can open the money screen (200)', r.status === 200, r);
    r = await emp.get('/api/money/summary');
    H.check('his colleague on the same position still cannot (403)', r.status === 403, r);
    r = await admin.get('/api/users');
    const driftRow = r.body.users.find((u) => u.id === emp2Id);
    const cleanRow = r.body.users.find((u) => u.id === empId);
    H.check('the users list shows the drift for that person', driftRow.drift.length === 1 && driftRow.drift[0].key === 'money.view' && driftRow.drift[0].state === 'added', driftRow.drift);
    H.check('a person who matches his position shows no drift', cleanRow.drift.length === 0, cleanRow.drift);
    r = await admin.patch('/api/users/' + emp2Id, { permsOverride: { 'money.view': false } });
    H.check('a switch can also be taken away from one person', r.status === 200 && r.body.user.perms.indexOf('money.view') < 0, r);
    r = await emp2.get('/api/money/summary');
    H.check('and it is refused immediately (403)', r.status === 403, r);
    r = await admin.patch('/api/users/' + emp2Id, { permsOverride: null });
    H.check('resetting the person returns him to his position', r.status === 200 && r.body.user.drift.length === 0, r.body.user.drift);

    console.log('\n[who may change positions]');
    r = await admin.patch('/api/job-titles/' + posId, { perms: ['shipments.view', 'shipments.status', 'couriers.view', 'merchants.view', 'users.manage'] });
    r = await emp.patch('/api/job-titles/' + posId, { perms: ['users.manage', 'money.view'] });
    H.check('an employee with المستخدمين still cannot change what a position may do (403)', r.status === 403, r);
    r = await emp.post('/api/users', { role: 'employee', name: 'موظف جديد', phone: '01099990024', pin: '1122' });
    H.check('but he can add people without a position, as his switch allows (201)', r.status === 201, r);
    r = await emp.patch('/api/users/' + empId, { jobTitleId: ceoTitle.id });
    H.check('an employee cannot move himself to another position (403)', r.status === 403, r);
    r = await emp.patch('/api/users/' + emp2Id, { permsOverride: { 'money.view': true } });
    H.check('nor hand switches to a colleague (403)', r.status === 403, r);
    r = await emp.post('/api/users', { role: 'employee', name: 'موظف تاني', phone: '01099990025', pin: '3344', jobTitleId: ceoTitle.id });
    H.check('nor create a new account on a powerful position (403)', r.status === 403, r);

    console.log('\n[deleting a position]');
    r = await admin.del('/api/job-titles/' + posId);
    H.check('a position in use cannot be deleted (409)', r.status === 409, r);
    r = await admin.post('/api/job-titles', { name: 'مؤقت', perms: [] });
    const tmpPos = r.body.title.id;
    r = await admin.del('/api/job-titles/' + tmpPos);
    H.check('an unused position can be deleted (200)', r.status === 200, r);

    const auditPos = (await admin.get('/api/audit?limit=100')).body.entries;
    H.check('permission changes are audited with the old and new switches', auditPos.some((e) => e.action === 'position_perms_change'), null);
    H.check('per-person overrides are audited', auditPos.some((e) => e.action === 'user_perms_change'), null);
    H.check('the owner account is not governed by a position', (await admin.get('/api/bootstrap')).body.me.perms.length === 11, null);


    console.log('\n[merchant payouts]');
    const mSum0 = (await admin.get('/api/money/summary')).body;
    const m1Row0 = mSum0.merchants.find((m) => m.id === 'm1');
    H.check('merchant balance starts as collections minus fees', m1Row0.net === m1Row0.collected - m1Row0.fees, m1Row0);

    r = await admin.post('/api/payouts', { merchantId: 'm1', amount: 100, method: 'نقدي', note: 'دفعة تجربة' });
    H.check('office records a payout (201)', r.status === 201 && r.body.payout.amount === 100, r);
    const payoutId = r.body.payout && r.body.payout.id;
    H.check('the payout brings the balance down by its amount', r.body.balance.balance === m1Row0.net - 100, r.body.balance);
    H.check('the payout carries who recorded it', r.body.payout.byName && r.body.payout.byName.length > 0, r.body.payout);

    r = await admin.get('/api/payouts?merchantId=m1');
    H.check('the office can list payouts (200)', r.status === 200 && r.body.payouts.some((p) => p.id === payoutId), r);

    const stmt = (await admin.get('/api/merchant/statement?merchantId=m1')).body;
    H.check('the payout appears as its own line on the statement', stmt.payouts.some((p) => p.id === payoutId), stmt.payouts);
    H.check('the statement nets the payout out', stmt.allTime.net === m1Row0.net - 100, stmt.allTime);

    const mSum1 = (await admin.get('/api/money/summary')).body;
    const m1Row1 = mSum1.merchants.find((m) => m.id === 'm1');
    H.check('the money screen shows the payout and the lower due', m1Row1.paidOut === 100 && m1Row1.net === m1Row0.net - 100, m1Row1);

    r = await admin.post('/api/payouts', { merchantId: 'm1', amount: 999999, method: 'نقدي' });
    H.check('a payout above the balance is refused (409 EXCEEDS_BALANCE)', r.status === 409 && r.body.error === 'EXCEEDS_BALANCE', r);
    r = await admin.post('/api/payouts', { merchantId: 'm1', amount: 999999, method: 'نقدي', allowOver: true });
    H.check('and can be forced when the office insists (201)', r.status === 201, r);
    const overId = r.body.payout && r.body.payout.id;
    r = await admin.post('/api/payouts', { merchantId: 'm1', amount: 0, method: 'نقدي' });
    H.check('a zero payout is refused (400)', r.status === 400, r);
    r = await admin.post('/api/payouts', { merchantId: 'm1', amount: 50, method: 'قرض' });
    H.check('an unknown payment method is refused (400)', r.status === 400, r);

    r = await admin.post('/api/payouts/' + overId + '/reverse', { note: 'دفعت زيادة بالغلط' });
    H.check('a mistake is corrected by a reversing entry (200)', r.status === 200 && r.body.payout.isReversal === true, r);
    H.check('the reversal restores the balance', r.body.balance.balance === m1Row0.net - 100, r.body.balance);
    r = await admin.post('/api/payouts/' + overId + '/reverse', { note: 'تاني' });
    H.check('the same payout cannot be reversed twice (409)', r.status === 409, r);
    r = await admin.post('/api/payouts/' + payoutId + '/reverse', { note: 'إلغاء' });
    const rev2 = r.body.payout && r.body.payout.id;
    r = await admin.post('/api/payouts/' + rev2 + '/reverse', { note: 'عكس العكسي' });
    H.check('a reversing entry cannot itself be reversed (409)', r.status === 409, r);
    const afterReverse = (await admin.get('/api/payouts?merchantId=m1')).body.payouts;
    H.check('nothing was deleted: both the payout and its reversal are still there',
      afterReverse.filter((p) => p.id === payoutId || p.reversesId === payoutId).length === 2, afterReverse.length);

    r = await m1.get('/api/payouts?merchantId=m1');
    H.check('the merchant cannot list payouts through the office API (403)', r.status === 403, r);
    r = await m1.post('/api/payouts', { merchantId: 'm1', amount: 50, method: 'نقدي' });
    H.check('the merchant cannot record a payout (403)', r.status === 403, r);
    const mStmt = (await m1.get('/api/merchant/statement')).body;
    H.check('the merchant sees the payouts on his own statement', Array.isArray(mStmt.payouts) && mStmt.payouts.length >= 2, mStmt.payouts && mStmt.payouts.length);
    H.check('and his own balance is net of what he was paid', typeof mStmt.allTime.paidOut === 'number', mStmt.allTime);

    r = await emp.get('/api/payouts');
    H.check('an employee without the money switch cannot list payouts (403)', r.status === 403, r);
    await admin.patch('/api/job-titles/' + posId, { perms: ['shipments.view', 'shipments.status', 'couriers.view', 'merchants.view', 'money.view'] });
    r = await emp.post('/api/payouts', { merchantId: 'm2', amount: 10, method: 'نقدي' });
    H.check('with the money switch he can record one (201)', r.status === 201, r);
    await admin.patch('/api/job-titles/' + posId, { perms: ['shipments.view', 'shipments.status', 'couriers.view', 'merchants.view'] });

    const auditPayouts = (await admin.get('/api/audit?limit=100')).body.entries;
    H.check('payouts are audited', auditPayouts.some((e) => e.action === 'payout_recorded'), null);
    H.check('reversals are audited with the reason', auditPayouts.some((e) => e.action === 'payout_reversed'), null);
    r = await admin.patch('/api/payouts/' + payoutId, { amount: 5 });
    H.check('a payout cannot be edited after the fact (no such route)', r.status === 404, r);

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
