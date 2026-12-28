-- Task Bot — TakaPulse Payment Gateway Settings (0003_takapulse_settings.sql)
-- Idempotently seeds TakaPulse gateway configuration keys in D1 settings.

INSERT OR IGNORE INTO settings (key, value, is_secret) VALUES
  ('takapulse_enabled', '0', 0),
  ('takapulse_base_url', '', 0),
  ('takapulse_brand_key', '', 1);
