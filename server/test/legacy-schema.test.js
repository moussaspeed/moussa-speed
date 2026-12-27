/* الهجرة على قاعدة بشكل الإنتاج: الجداول موجودة من زمان والأعمدة الجديدة لسه مش موجودة.
   الحالة دي بالظبط هي اللي كسرت الموقع مرة: اختبار على قاعدة جديدة مش بيكشفها. */
'use strict';
const H = require('./helpers');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { hashPin } = require('../seed');

const OLD_USERS = `CREATE TABLE users (
  id TEXT PRIMARY KEY, role TEXT NOT NULL, name TEXT NOT NULL,
  phone TEXT, username TEXT, pin_hash TEXT NOT NULL,
  courier_id TEXT, merchant_id TEXT,
  active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, last_login_at TEXT);`;
const OLD_SHIPMENTS = `CREATE TABLE shipments (
  id TEXT PRIMARY KEY, merchant_id TEXT, courier_id TEXT,
  customer_name TEXT NOT NULL, phone TEXT NOT NULL,
  governorate TEXT NOT NULL, area TEXT, address TEXT NOT NULL,
  payment TEXT NOT NULL, cod INTEGER NOT NULL DEFAULT 0, fee INTEGER NOT NULL DEFAULT 0,
  weight REAL NOT NULL DEFAULT 1, pieces INTEGER NOT NULL DEFAULT 1,
  item TEXT, notes TEXT, status TEXT NOT NULL, cod_collected INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, created_by TEXT);`;

(async () => {
  const PORT = 8098;
  const base = 'http://127.0.0.1:' + PORT;
  const dbFile = H.tmpDb('legacy');

  /* 1) قاعدة بالشكل القديم، وفيها بيانات */
  const db = new DatabaseSync(dbFile);
  db.exec(OLD_USERS);
  db.exec(OLD_SHIPMENTS);
  db.exec('CREATE TABLE couriers (id TEXT PRIMARY KEY, name TEXT NOT NULL, phone TEXT, zone TEXT, active INTEGER NOT NULL DEFAULT 1);');
  db.exec("INSERT INTO couriers (id, name, phone, zone, active) VALUES ('c1','مندوب قديم','01012340001','مدينة نصر',1);");
  /* الأوراق اللي كانت موجودة قبل ما نضيف نطاق الموظفين — زي قاعدة الإنتاج بالظبط */
  db.exec(`CREATE TABLE document_types (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, scope TEXT NOT NULL DEFAULT 'courier',
    sort INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL);`);
  const seededAt = new Date().toISOString();
  const oldTypes = [
    ['dtseed1', 'بطاقة الرقم القومي', 'courier'], ['dtseed2', 'فيش جنائي', 'courier'], ['dtseed3', 'عقد عمل', 'courier'],
    ['dtseed7', 'السجل التجاري', 'company'], ['dtseed8', 'البطاقة الضريبية', 'company'], ['dtseed9', 'عقد التوريد', 'company']
  ];
  oldTypes.forEach((t, i) => db.prepare('INSERT INTO document_types (id, name, scope, sort, active, created_at) VALUES (?,?,?,?,1,?)')
    .run(t[0], t[1], t[2], i + 1, seededAt));
  db.exec('CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);');
  db.exec("INSERT INTO meta VALUES ('seeded', '2026-12-25T00:00:00.000Z');");
  const now = new Date().toISOString();
  db.prepare('INSERT INTO users (id, role, name, phone, username, pin_hash, active, created_at) VALUES (?,?,?,?,?,?,1,?)')
    .run('u-admin', 'admin', 'عبدالله الشيخ', '01000000000', 'admin', hashPin('1234'), now);
  db.prepare('INSERT INTO users (id, role, name, phone, username, pin_hash, courier_id, active, created_at) VALUES (?,?,?,?,NULL,?,?,1,?)')
    .run('u-c1', 'courier', 'مندوب قديم', '01012340001', hashPin('1111'), 'c1', now);
  db.prepare(`INSERT INTO shipments (id, merchant_id, courier_id, customer_name, phone, governorate, area, address,
      payment, cod, fee, weight, pieces, item, notes, status, cod_collected, created_at, updated_at, created_by)
      VALUES ('MS-104001','m1','c1','عميل قديم','01000000001','القاهرة','المعادي','شارع ١','cod',500,40,1,1,'','','delivered',1,?,?,'u-admin')`)
    .run(now, now);
  db.close();

  const srv = H.startServer({ port: PORT, env: { DB_PATH: dbFile, COOKIE_SECURE: '0' } });
  try {
    await H.waitForHealth(base);
    const admin = H.client(base);
    let r = await admin.post('/api/auth/login', { identifier: '01000000000', pin: '1234' });
    H.check('sign-in works on a database that predates the new columns', r.status === 200 && r.body.user.role === 'admin', r);

    const after = new DatabaseSync(dbFile);
    const userCols = after.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
    const shipCols = after.prepare('PRAGMA table_info(shipments)').all().map((c) => c.name);
    const tables = after.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((t) => t.name);
    after.close();
    H.check('the email column was added by the migration', userCols.indexOf('email') >= 0, userCols);
    H.check('the shipment company columns were added', shipCols.indexOf('company_id') >= 0 && shipCols.indexOf('company_order_ref') >= 0, shipCols);
    H.check('the old shipment columns are still there', shipCols.indexOf('settled_at') >= 0 && shipCols.indexOf('handover_id') >= 0, shipCols);
    H.check('the new tables were created', ['blobs', 'companies', 'company_rates', 'document_types', 'subject_documents']
      .every((t) => tables.indexOf(t) >= 0), tables);

    const scopes = new DatabaseSync(dbFile);
    const byScope = (sc) => scopes.prepare('SELECT COUNT(*) AS n FROM document_types WHERE scope = ?').get(sc).n;
    const counts = { courier: byScope('courier'), employee: byScope('employee'), company: byScope('company') };
    scopes.close();
    H.check('the new scope is seeded on a database that already had the other two', counts.employee === 3, counts);
    H.check('and the scopes that were already there are not duplicated', counts.courier === 3 && counts.company === 3, counts);

    r = await admin.get('/api/bootstrap');
    H.check('bootstrap reads the old data without a 500', r.status === 200 && r.body.shipments.length === 1, r.status);

    r = await admin.post('/api/companies', { name: 'شركة بعد الهجرة' });
    H.check('a company can be created after the migration (201)', r.status === 201, r);

    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 5)]);
    r = await admin.put('/api/photos/courier:c1', { dataUrl: 'data:image/jpeg;base64,' + jpeg.toString('base64') });
    H.check('a photo can be stored after the migration (200)', r.status === 200, r);

    r = await admin.patch('/api/users/u-admin', { email: 'ceo@moussaspeed.com' });
    H.check('an email can be set on the migrated table (200)', r.status === 200 && r.body.user.email === 'ceo@moussaspeed.com', r);
    const byMail = H.client(base);
    r = await byMail.post('/api/auth/login', { identifier: 'ceo@moussaspeed.com', pin: '1234' });
    H.check('and signing in by email works on the migrated table', r.status === 200, r.status);
    r = await byMail.get('/api/ceo/people');
    H.check('his page answers on the migrated database', r.status === 200, r.status);
  } catch (e) {
    console.error('TEST ERROR', e);
    console.error(srv.logs.join(''));
    process.exitCode = 1;
  } finally {
    srv.child.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 400));
  }
  const failed = H.summary('legacy-schema');
  if (failed) process.exitCode = 1;
})();
