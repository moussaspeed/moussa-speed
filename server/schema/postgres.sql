-- موسى سبيد — مخطط قاعدة البيانات (Postgres: Neon / Supabase / Render)
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  role TEXT NOT NULL,
  name TEXT NOT NULL,
  phone TEXT, username TEXT, email TEXT,
  pin_hash TEXT NOT NULL,
  courier_id TEXT, merchant_id TEXT, job_title_id TEXT, perms_override TEXT,
  active SMALLINT NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL, last_login_at TEXT
);
CREATE TABLE IF NOT EXISTS job_titles (id TEXT PRIMARY KEY, name TEXT NOT NULL, sort INTEGER NOT NULL DEFAULT 0, perms TEXT);
CREATE UNIQUE INDEX IF NOT EXISTS ux_users_phone ON users(phone) WHERE phone IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS ux_users_username ON users(username) WHERE username IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS ux_users_email ON users(email) WHERE email IS NOT NULL;

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY, user_id TEXT NOT NULL,
  created_at TEXT NOT NULL, expires_at TEXT NOT NULL, ip TEXT, user_agent TEXT
);
CREATE INDEX IF NOT EXISTS ix_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS governorates (name TEXT PRIMARY KEY, fee INTEGER NOT NULL DEFAULT 0, sort INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS merchants (id TEXT PRIMARY KEY, name TEXT NOT NULL, phone TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS couriers (id TEXT PRIMARY KEY, name TEXT NOT NULL, phone TEXT, zone TEXT, active SMALLINT NOT NULL DEFAULT 1);

CREATE TABLE IF NOT EXISTS shipments (
  id TEXT PRIMARY KEY,
  merchant_id TEXT, courier_id TEXT, company_id TEXT, company_order_ref TEXT,
  customer_name TEXT NOT NULL, phone TEXT NOT NULL,
  governorate TEXT NOT NULL, area TEXT, address TEXT NOT NULL,
  payment TEXT NOT NULL, cod INTEGER NOT NULL DEFAULT 0, fee INTEGER NOT NULL DEFAULT 0,
  weight REAL NOT NULL DEFAULT 1, pieces INTEGER NOT NULL DEFAULT 1,
  item TEXT, notes TEXT,
  status TEXT NOT NULL, cod_collected SMALLINT NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, created_by TEXT
);
CREATE INDEX IF NOT EXISTS ix_ship_courier ON shipments(courier_id, status);
CREATE INDEX IF NOT EXISTS ix_ship_merchant ON shipments(merchant_id, status);
CREATE INDEX IF NOT EXISTS ix_ship_updated ON shipments(updated_at);

CREATE TABLE IF NOT EXISTS shipment_events (
  seq BIGSERIAL PRIMARY KEY,
  shipment_id TEXT NOT NULL, status TEXT NOT NULL, note TEXT,
  by_user_id TEXT, by_name TEXT, at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_events_ship ON shipment_events(shipment_id, seq);

CREATE TABLE IF NOT EXISTS audit_log (
  seq BIGSERIAL PRIMARY KEY,
  at TEXT NOT NULL, user_id TEXT, user_name TEXT, role TEXT,
  action TEXT NOT NULL, entity TEXT, entity_id TEXT,
  from_value TEXT, to_value TEXT, ip TEXT, detail TEXT
);
CREATE INDEX IF NOT EXISTS ix_audit_at ON audit_log(at);


CREATE TABLE IF NOT EXISTS payouts (
  id TEXT PRIMARY KEY, merchant_id TEXT NOT NULL,
  amount INTEGER NOT NULL, method TEXT NOT NULL, note TEXT,
  at TEXT NOT NULL, created_by TEXT, created_by_name TEXT,
  reverses_id TEXT, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_payouts_merchant ON payouts(merchant_id, at);

CREATE TABLE IF NOT EXISTS merchant_rates (
  merchant_id TEXT NOT NULL, governorate TEXT NOT NULL, fee INTEGER NOT NULL,
  PRIMARY KEY (merchant_id, governorate)
);

CREATE TABLE IF NOT EXISTS pickups (
  id TEXT PRIMARY KEY, merchant_id TEXT NOT NULL,
  contact_name TEXT, phone TEXT, governorate TEXT, area TEXT, address TEXT,
  pieces INTEGER NOT NULL DEFAULT 1, notes TEXT, preferred_date TEXT,
  status TEXT NOT NULL DEFAULT 'requested',
  created_at TEXT NOT NULL, created_by TEXT,
  handled_at TEXT, handled_by TEXT
);
CREATE INDEX IF NOT EXISTS ix_pickups_merchant ON pickups(merchant_id, created_at);

CREATE TABLE IF NOT EXISTS handovers (
  id TEXT PRIMARY KEY, courier_id TEXT NOT NULL,
  amount INTEGER NOT NULL DEFAULT 0, shipments_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'confirmed',
  reported_at TEXT NOT NULL, reported_by TEXT, reported_by_name TEXT,
  confirmed_at TEXT, confirmed_by TEXT, confirmed_by_name TEXT,
  note TEXT
);
CREATE INDEX IF NOT EXISTS ix_handovers_courier ON handovers(courier_id, reported_at);

/* ---------- صور الأشخاص والأوراق (البايتات في القاعدة — القرص المؤقت بيتفضّى) ---------- */
CREATE TABLE IF NOT EXISTS blobs (
  id TEXT PRIMARY KEY,
  mime TEXT NOT NULL,
  bytes BYTEA NOT NULL,
  byte_size INTEGER NOT NULL,
  filename TEXT,
  etag TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by TEXT
);

CREATE TABLE IF NOT EXISTS document_types (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  scope TEXT NOT NULL DEFAULT 'courier',
  sort INTEGER NOT NULL DEFAULT 0,
  active SMALLINT NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS subject_documents (
  subject TEXT NOT NULL,
  type_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'missing',
  note TEXT,
  at TEXT,
  by_user_id TEXT,
  by_name TEXT,
  file_id TEXT,
  file_name TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (subject, type_id)
);

/* ---------- الشركات المتعاقدة: كيان مستقل عن التجار ---------- */
CREATE TABLE IF NOT EXISTS companies (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  legal_name TEXT,
  contact_name TEXT,
  phone TEXT,
  address TEXT,
  contract_status TEXT NOT NULL DEFAULT 'expected',
  contract_signed_at TEXT,
  contract_terms TEXT,
  active SMALLINT NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS company_rates (
  company_id TEXT NOT NULL,
  governorate TEXT NOT NULL,
  fee INTEGER NOT NULL,
  PRIMARY KEY (company_id, governorate)
);
