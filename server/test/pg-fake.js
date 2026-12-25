/* بديل محلي لمكتبة pg — بيشغّل SQL Postgres على SQLite عشان نختبر
   مسار الـ adapter من غير ما نفتح حساب قاعدة بيانات حقيقي. للاختبار بس. */
'use strict';
const { DatabaseSync } = require('node:sqlite');

const file = process.env.FAKE_PG_FILE || '/tmp/fake-pg.db';
const db = new DatabaseSync(file);
db.exec('PRAGMA journal_mode = WAL;');

function translate(sql) {
  return String(sql)
    .replace(/\$(\d+)/g, '?')
    .replace(/BIGSERIAL PRIMARY KEY/gi, 'INTEGER PRIMARY KEY AUTOINCREMENT')
    .replace(/\bBIGSERIAL\b/gi, 'INTEGER')
    .replace(/\bSMALLSERIAL\b/gi, 'INTEGER')
    .replace(/\bSMALLINT\b/gi, 'INTEGER');
}

function isMulti(sql) {
  const parts = String(sql).split(';').map((s) => s.trim()).filter(Boolean);
  return parts.length > 1;
}

function runOne(sql, params) {
  const s = translate(sql);
  const st = db.prepare(s);
  if (/^\s*(select|with)\b/i.test(s)) {
    const rows = st.all(...(params || []));
    return { rows, rowCount: rows.length };
  }
  const r = st.run(...(params || []));
  return { rows: [], rowCount: Number(r.changes || 0) };
}

class Pool {
  constructor(cfg) { this.cfg = cfg; }
  on() {}
  async query(sql, params) {
    if (params === undefined && isMulti(sql)) {
      for (const part of String(sql).split(';').map((x) => x.trim()).filter(Boolean)) {
        db.exec(translate(part));
      }
      return { rows: [], rowCount: 0 };
    }
    return runOne(sql, params);
  }
  async connect() {
    return { query: (sql, params) => this.query(sql, params), release() {} };
  }
  async end() {}
}

module.exports = { Pool };
