CREATE TABLE IF NOT EXISTS password_reset_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  contact_name TEXT NOT NULL,
  contact_phone TEXT NOT NULL,
  username_hint TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL,
  resolved_at TEXT NULL
);

CREATE INDEX IF NOT EXISTS idx_reset_requests_status ON password_reset_requests(status, created_at);
