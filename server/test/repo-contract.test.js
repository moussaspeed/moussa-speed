/* نفس الـ API لكن على محرّك Postgres — بيثبت إن طبقة التخزين قابلة للتبديل */
'use strict';
const H = require('./helpers');

(async () => {
  const PORT = 8096;
  const base = 'http://127.0.0.1:' + PORT;
  const dbFile = H.tmpDb('pgpath');
  const srv = H.startServer({
    port: PORT,
    preload: require('node:path').join(__dirname, 'pg-preload.js'),
    env: {
      DB_CLIENT: 'postgres',
      DATABASE_URL: 'postgresql://fake:fake@localhost/fake?sslmode=disable',
      FAKE_PG_FILE: dbFile
    }
  });

  try {
    const health = await H.waitForHealth(base);
    console.log('\nengine:', health.db);
    H.check('server runs on the Postgres adapter', health.db === 'postgres', health);

    const admin = H.client(base);
    const c1 = H.client(base);
    let r = await admin.post('/api/auth/login', { identifier: '01000000000', pin: '1234' });
    H.check('seed + login work through the adapter', r.status === 200, r);
    const boot = (await admin.get('/api/bootstrap')).body;
    H.check('same 106 shipments as the SQLite path', boot.shipments.length === 106, boot.shipments.length);

    r = await c1.post('/api/auth/login', { identifier: '01012340001', pin: '1111' });
    H.check('courier login through the adapter', r.status === 200, r);
    const c1boot = (await c1.get('/api/bootstrap')).body;
    H.check('courier scope holds on the adapter', c1boot.shipments.every((s) => s.courierId === 'c1'), c1boot.shipments.length);

    const other = boot.shipments.find((s) => s.courierId === 'c2');
    r = await c1.get('/api/shipments/' + other.id);
    H.check('refusal holds on the adapter (403)', r.status === 403, r);

    const mine = c1boot.shipments.find((s) => s.status === 'ready');
    r = await c1.patch('/api/shipments/' + mine.id + '/status', { status: 'transit' });
    H.check('write + event + audit through the adapter', r.status === 200 && r.body.shipment.history.length >= 2, r);
    const audit = (await admin.get('/api/audit?limit=20')).body.entries;
    H.check('audit written on the adapter', audit.some((e) => e.action === 'status_change' && e.entityId === mine.id), audit.length);

    const pre = c1boot.shipments.find((s) => s.payment === 'prepaid');
    r = await c1.post('/api/shipments/' + pre.id + '/collect');
    H.check('prepaid refusal on the adapter (409)', r.status === 409, r);

  } catch (e) {
    console.error('TEST ERROR', e);
    console.error(srv.logs.join(''));
    process.exitCode = 1;
  } finally {
    srv.child.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 400));
  }
  const failed = H.summary('repo-contract');
  if (failed) process.exitCode = 1;
})();
