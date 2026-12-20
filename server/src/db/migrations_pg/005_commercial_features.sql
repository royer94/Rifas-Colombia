-- Migración 005: planes comerciales, tamaño de tablero (50/100/1000) y combos promocionales (PostgreSQL / Supabase)

ALTER TABLE admins ADD COLUMN IF NOT EXISTS plan TEXT NOT NULL DEFAULT 'free';
ALTER TABLE admins ADD COLUMN IF NOT EXISTS max_raffles INTEGER NOT NULL DEFAULT 1;

UPDATE admins SET plan = 'pro', max_raffles = 999 WHERE username = 'admin';

ALTER TABLE raffles ADD COLUMN IF NOT EXISTS board_size INTEGER NOT NULL DEFAULT 100;
ALTER TABLE raffles ADD COLUMN IF NOT EXISTS combo_count INTEGER NULL;
ALTER TABLE raffles ADD COLUMN IF NOT EXISTS combo_price_cop INTEGER NULL;

ALTER TABLE raffles DROP CONSTRAINT IF EXISTS raffles_board_size_check;
ALTER TABLE raffles ADD CONSTRAINT raffles_board_size_check CHECK (board_size IN (50, 100, 1000));

ALTER TABLE raffles DROP CONSTRAINT IF EXISTS raffles_winning_number_check;
ALTER TABLE raffles ADD CONSTRAINT raffles_winning_number_check CHECK (winning_number IS NULL OR winning_number ~ '^[0-9]{2,3}$');

ALTER TABLE raffle_numbers DROP CONSTRAINT IF EXISTS raffle_numbers_number_check;
ALTER TABLE raffle_numbers ADD CONSTRAINT raffle_numbers_number_check CHECK (number ~ '^[0-9]{2,3}$');
