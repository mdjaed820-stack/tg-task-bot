-- Task Bot — One-Time Claim Admin Schema (0002_claim_admin.sql)
-- Adds user role column and atomic first-come admin claim flags.

ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user';

INSERT OR IGNORE INTO settings (key, value, is_secret) VALUES
  ('admin_claimed', '0', 0),
  ('admin_tg_id', '', 0);
