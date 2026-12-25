/* زرع بيانات البداية (مرة واحدة) — نفس بيانات الواجهة */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

function hashPin(pin, salt) {
  const s = salt || crypto.randomBytes(16).toString('hex');
  const h = crypto.scryptSync(String(pin), s, 32).toString('hex');
  return 'scrypt$' + s + '$' + h;
}
function verifyPin(pin, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 3) return false;
  const calc = crypto.scryptSync(String(pin), parts[1], 32);
  const want = Buffer.from(parts[2], 'hex');
  return calc.length === want.length && crypto.timingSafeEqual(calc, want);
}

function loadSeedData() {
  const src = fs.readFileSync(path.join(__dirname, '..', 'assets', 'js', 'data.js'), 'utf8');
  const sandbox = { window: {}, console };
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox, { filename: 'data.js' });
  return sandbox.window.MS_SEED();
}

/* أرقام الدخول الافتراضية — تتغيّر من متغيّرات البيئة أو بعد أول تشغيل */
const ADMIN_PIN = process.env.ADMIN_PIN || '1234';
const ADMIN_PHONE = process.env.ADMIN_PHONE || '01000000000';

/* هل نزرع شحنات تجريبية؟ محليًا نعم، وعلى السيرفر الحقيقي لأ */
const SEED_DEMO = String(process.env.SEED_DEMO_SHIPMENTS || '1') !== '0';

async function seedIfEmpty(repo, log) {
  const row = await repo.get('SELECT value FROM meta WHERE key = ?', ['seeded']);
  if (row) return false;

  const seed = loadSeedData();
  const now = new Date().toISOString();

  await repo.tx(async (t) => {
    for (let i = 0; i < seed.governorates.length; i++) {
      const g = seed.governorates[i];
      await t.run('INSERT INTO governorates (name, fee, sort) VALUES (?,?,?)', [g.name, g.fee, i]);
    }
    for (const m of seed.merchants) {
      await t.run('INSERT INTO merchants (id, name, phone, created_at) VALUES (?,?,?,?)', [m.id, m.name, m.phone || null, now]);
    }
    for (const c of seed.couriers) {
      await t.run('INSERT INTO couriers (id, name, phone, zone, active) VALUES (?,?,?,?,1)', [c.id, c.name, c.phone || null, c.zone || null]);
    }
    const shipments = SEED_DEMO ? seed.shipments : [];
    for (const s of shipments) {
      await t.run(`INSERT INTO shipments
        (id, merchant_id, courier_id, customer_name, phone, governorate, area, address, payment, cod, fee, weight, pieces, item, notes, status, cod_collected, created_at, updated_at, created_by)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [s.id, s.merchantId, s.courierId, s.customerName, s.phone, s.governorate, s.area || '',
          s.address, s.payment, s.cod || 0, s.fee || 0, s.weight || 1, s.pieces || 1,
          s.item || '', s.notes || '', s.status, s.codCollected ? 1 : 0, s.createdAt, s.updatedAt, 'seed']);
      for (const h of (s.history || [])) {
        await t.run('INSERT INTO shipment_events (shipment_id, status, note, by_user_id, by_name, at) VALUES (?,?,?,?,?,?)',
          [s.id, h.status, h.note || '', null, h.by || 'النظام', h.at]);
      }
    }

    await t.run('INSERT INTO users (id, role, name, phone, username, pin_hash, courier_id, merchant_id, active, created_at) VALUES (?,?,?,?,?,?,?,?,1,?)',
      ['u-admin', 'admin', 'عبدالله الشيخ', ADMIN_PHONE, 'admin', hashPin(ADMIN_PIN), null, null, now]);
    for (let i = 0; i < seed.couriers.length; i++) {
      const c = seed.couriers[i];
      await t.run('INSERT INTO users (id, role, name, phone, username, pin_hash, courier_id, merchant_id, active, created_at) VALUES (?,?,?,?,?,?,?,?,1,?)',
        ['u-' + c.id, 'courier', c.name, c.phone || ('0110000000' + i), null, hashPin(String(i + 1).repeat(4)), c.id, null, now]);
    }
    for (let i = 0; i < seed.merchants.length; i++) {
      const m = seed.merchants[i];
      await t.run('INSERT INTO users (id, role, name, phone, username, pin_hash, courier_id, merchant_id, active, created_at) VALUES (?,?,?,?,?,?,?,?,1,?)',
        ['u-' + m.id, 'merchant', m.name, null, m.id, hashPin('90' + String(i + 1).padStart(2, '0')), null, m.id, now]);
    }

    // أسعار متفق عليها لكل تاجر (خصم ٥ ج.م للتجار الكبار على القاهرة والجيزة)
    const bigMerchants = ['m1', 'm2', 'm3'];
    for (const m of seed.merchants) {
      for (const g of seed.governorates) {
        let fee = g.fee;
        if (bigMerchants.includes(m.id) && (g.name === 'القاهرة' || g.name === 'الجيزة')) fee = Math.max(0, g.fee - 5);
        if (bigMerchants.includes(m.id)) fee = Math.max(0, fee - 5);
        await t.run('INSERT INTO merchant_rates (merchant_id, governorate, fee) VALUES (?,?,?)', [m.id, g.name, fee]);
      }
    }

    await t.run('INSERT INTO meta (key, value) VALUES (?,?)', ['seeded', now]);
    await t.run('INSERT INTO meta (key, value) VALUES (?,?)', ['schema_version', '1']);
  });

  log('seeded: ' + (SEED_DEMO ? seed.shipments.length + ' demo shipments, ' : 'no demo shipments, ') +
    seed.couriers.length + ' couriers, ' + seed.merchants.length + ' merchants, ' + seed.governorates.length + ' governorates');
  return true;
}

module.exports = { seedIfEmpty, hashPin, verifyPin, loadSeedData };
