/* مشغّل Postgres (Neon / Supabase / Render / أي قاعدة مجانية أو مدفوعة) */
'use strict';
const fs = require('node:fs');
const path = require('node:path');

/* ?  ->  $1, $2 ... (كل الاستعلامات عندنا بتستخدم ? والترتيب نفسه) */
function toPg(sql) {
  let i = 0;
  return sql.replace(/\?/g, () => '$' + (++i));
}

function createPostgresRepo(opts) {
  const connectionString = (opts && opts.url) || process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL مطلوب لتشغيل Postgres');
  let pg;
  try { pg = require('pg'); }
  catch (e) { throw new Error("مكتبة pg مش متسطّبة. شغّل: npm install"); }

  const ssl = /sslmode=disable/.test(connectionString) ? false : { rejectUnauthorized: false };
  const pool = new pg.Pool({
    connectionString,
    ssl,
    max: Number(process.env.PG_POOL_MAX || 3),          // خطط مجانية بتحدد الاتصالات
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 15000
  });
  pool.on('error', (e) => console.error('pg pool error', e.message));

  const schemaPath = path.join(__dirname, '..', 'schema', 'postgres.sql');
  let ready = null;
  async function ensureSchema() {
    if (!ready) {
      ready = (async () => {
        const sql = fs.readFileSync(schemaPath, 'utf8');
        const client = await pool.connect();
        try { await client.query(sql); } finally { client.release(); }
      })().catch((e) => { ready = null; throw e; });
    }
    return ready;
  }

  const repo = {
    kind: 'postgres',
    async all(sql, params) { await ensureSchema(); const r = await pool.query(toPg(sql), params || []); return r.rows; },
    async get(sql, params) { const rows = await repo.all(sql, params); return rows[0] || null; },
    async run(sql, params) { await ensureSchema(); const r = await pool.query(toPg(sql), params || []); return { changes: r.rowCount || 0 }; },
    async exec(sql) { await ensureSchema(); await pool.query(sql); },
    async tx(fn) {
      await ensureSchema();
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const scoped = {
          kind: 'postgres',
          all: async (s, p) => (await client.query(toPg(s), p || [])).rows,
          get: async (s, p) => (await client.query(toPg(s), p || [])).rows[0] || null,
          run: async (s, p) => ({ changes: (await client.query(toPg(s), p || [])).rowCount || 0 }),
          exec: async (s) => { await client.query(s); },
          tx: (f) => f(scoped)
        };
        const out = await fn(scoped);
        await client.query('COMMIT');
        return out;
      } catch (e) {
        try { await client.query('ROLLBACK'); } catch (_) {}
        throw e;
      } finally { client.release(); }
    },
    async close() { try { await pool.end(); } catch (_) {} }
  };
  return repo;
}

module.exports = { createPostgresRepo };
