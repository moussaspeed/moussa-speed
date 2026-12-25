/* واجهة تخزين واحدة: نفس الكود يشتغل على SQLite محلي أو Postgres مستضاف */
'use strict';

function createRepo() {
  const url = process.env.DATABASE_URL || '';
  const forced = (process.env.DB_CLIENT || '').toLowerCase();
  const usePg = forced === 'postgres' || (forced !== 'sqlite' && /^postgres(ql)?:\/\//.test(url));
  if (usePg) {
    const { createPostgresRepo } = require('./postgres');
    return createPostgresRepo();
  }
  const { createSqliteRepo } = require('./sqlite');
  return createSqliteRepo();
}

module.exports = { createRepo };
