-- Migración 005: planes comerciales, tamaño de tablero (50/100/1000) y combos promocionales (SQLite)

ALTER TABLE admins ADD COLUMN plan TEXT NOT NULL DEFAULT 'free';
ALTER TABLE admins ADD COLUMN max_raffles INTEGER NOT NULL DEFAULT 1;

UPDATE admins SET plan = 'pro', max_raffles = 999 WHERE username = 'admin';

PRAGMA foreign_keys = OFF;

CREATE TABLE raffles_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  admin_id INTEGER NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  draw_date TEXT NOT NULL,
  prize_text TEXT NOT NULL,
  prize_image TEXT NOT NULL DEFAULT '',
  organizer_name TEXT NOT NULL DEFAULT '',
  organizer_phone TEXT NOT NULL DEFAULT '',
  lottery_name TEXT NOT NULL,
  ticket_price_cop INTEGER NOT NULL CHECK(ticket_price_cop >= 1000),
  board_size INTEGER NOT NULL DEFAULT 100 CHECK(board_size IN (50, 100, 1000)),
  combo_count INTEGER NULL,
  combo_price_cop INTEGER NULL,
  payment_instructions TEXT NOT NULL,
  release_hours INTEGER NOT NULL DEFAULT 24 CHECK(release_hours >= 1 AND release_hours <= 720),
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft', 'active', 'closed')),
  winning_number TEXT NULL CHECK(winning_number IS NULL OR winning_number GLOB '[0-9][0-9]' OR winning_number GLOB '[0-9][0-9][0-9]'),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT INTO raffles_new (
  id, admin_id, slug, name, description, draw_date, prize_text, prize_image,
  organizer_name, organizer_phone, lottery_name, ticket_price_cop, board_size,
  payment_instructions, release_hours, status, winning_number, created_at, updated_at
)
SELECT
  id, admin_id, slug, name, description, draw_date, prize_text, prize_image,
  organizer_name, organizer_phone, lottery_name, ticket_price_cop, 100,
  payment_instructions, release_hours, status, winning_number, created_at, updated_at
FROM raffles;

DROP TABLE raffles;
ALTER TABLE raffles_new RENAME TO raffles;

CREATE INDEX IF NOT EXISTS idx_raffles_admin_id ON raffles(admin_id);
CREATE INDEX IF NOT EXISTS idx_raffles_slug ON raffles(slug);
CREATE INDEX IF NOT EXISTS idx_raffles_status ON raffles(status);

CREATE TABLE raffle_numbers_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  raffle_id INTEGER NOT NULL REFERENCES raffles(id) ON DELETE CASCADE,
  number TEXT NOT NULL CHECK(number GLOB '[0-9][0-9]' OR number GLOB '[0-9][0-9][0-9]'),
  buyer_id INTEGER NOT NULL REFERENCES buyers(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK(status IN ('pending', 'paid')),
  payment_method TEXT NOT NULL DEFAULT '',
  reserved_at TEXT NOT NULL,
  expires_at TEXT NULL,
  paid_at TEXT NULL,
  UNIQUE(raffle_id, number)
);

INSERT INTO raffle_numbers_new (
  id, raffle_id, number, buyer_id, status, payment_method, reserved_at, expires_at, paid_at
)
SELECT
  id, raffle_id, number, buyer_id, status, payment_method, reserved_at, expires_at, paid_at
FROM raffle_numbers;

DROP TABLE raffle_numbers;
ALTER TABLE raffle_numbers_new RENAME TO raffle_numbers;

CREATE INDEX IF NOT EXISTS idx_raffle_numbers_raffle_status ON raffle_numbers(raffle_id, status);
CREATE INDEX IF NOT EXISTS idx_raffle_numbers_buyer_id ON raffle_numbers(buyer_id);
CREATE INDEX IF NOT EXISTS idx_raffle_numbers_expires_at ON raffle_numbers(status, expires_at);

PRAGMA foreign_keys = ON;
