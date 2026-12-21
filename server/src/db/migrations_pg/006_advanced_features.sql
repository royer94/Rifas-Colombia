-- Migración 006: recuperación autónoma por correo, métricas, premios múltiples, vendedores, comprobantes y auditoría (PostgreSQL / Supabase)

ALTER TABLE admins ADD COLUMN IF NOT EXISTS email TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id TEXT PRIMARY KEY,
  admin_id INTEGER NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  used_at TEXT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_reset_tokens_admin ON password_reset_tokens(admin_id);

ALTER TABLE raffles ADD COLUMN IF NOT EXISTS views_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE raffles ADD COLUMN IF NOT EXISTS extra_prizes TEXT NOT NULL DEFAULT '[]';

CREATE TABLE IF NOT EXISTS raffle_sellers (
  id SERIAL PRIMARY KEY,
  raffle_id INTEGER NOT NULL REFERENCES raffles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  code TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  commission_pct INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  UNIQUE(raffle_id, code)
);

CREATE INDEX IF NOT EXISTS idx_raffle_sellers_raffle ON raffle_sellers(raffle_id);

ALTER TABLE raffle_numbers ADD COLUMN IF NOT EXISTS payment_proof TEXT NOT NULL DEFAULT '';
ALTER TABLE raffle_numbers ADD COLUMN IF NOT EXISTS seller_id INTEGER NULL REFERENCES raffle_sellers(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS raffle_audit_logs (
  id SERIAL PRIMARY KEY,
  raffle_id INTEGER NOT NULL REFERENCES raffles(id) ON DELETE CASCADE,
  actor_name TEXT NOT NULL,
  action TEXT NOT NULL,
  details TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_raffle ON raffle_audit_logs(raffle_id, id DESC);
