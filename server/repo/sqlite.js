/* مشغّل SQLite المحلي (ملف على القرص) — للتطوير والتشغيل على سيرفر خاص */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

function createSqliteRepo(opts) {
  const file = (opts && opts.file) || process.env.DB_PATH || path.join(__dirname, '..', 'data', 'moussa.db');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  const schema = fs.readFileSync(path.join(__dirname, '..', 'schema', 'sqlite.sql'), 'utf8');
  db.exec(schema);

  const repo = {
    kind: 'sqlite',
    file,
    async all(sql, params) { return db.prepare(sql).all(...(params || [])); },
    async get(sql, params) { return db.prepare(sql).get(...(params || [])); },
    async run(sql, params) {
      const r = db.prepare(sql).run(...(params || []));
      return { changes: Number(r.changes || 0), lastId: Number(r.lastInsertRowid || 0) };
    },
    async exec(sql) { db.exec(sql); },
    async tx(fn) {
      db.exec('BEGIN IMMEDIATE');
      try { const out = await fn(repo); db.exec('COMMIT'); return out; }
      catch (e) { try { db.exec('ROLLBACK'); } catch (_) {} throw e; }
    },
    async close() { try { db.close(); } catch (_) {} }
  };
  return repo;
}

module.exports = { createSqliteRepo };
