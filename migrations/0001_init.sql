-- Task Bot — Cloudflare D1 Initial Schema (0001_init.sql)
-- Apply via: wrangler d1 migrations apply task-bot-db --remote
-- ZERO runtime DDL is executed inside application handlers.

PRAGMA foreign_keys = ON;

-- 1. Users (authenticated via Telegram WebApp initData HMAC-SHA256)
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tg_user_id TEXT NOT NULL UNIQUE,
  username TEXT,
  first_name TEXT NOT NULL,
  last_name TEXT,
  photo_url TEXT,
  wallet_balance REAL NOT NULL DEFAULT 0.0 CHECK (wallet_balance >= 0),
  total_earned REAL NOT NULL DEFAULT 0.0,
  total_spent REAL NOT NULL DEFAULT 0.0,
  tasks_completed INTEGER NOT NULL DEFAULT 0,
  tasks_posted INTEGER NOT NULL DEFAULT 0,
  referred_by TEXT,
  referral_earnings REAL NOT NULL DEFAULT 0.0,
  referral_count INTEGER NOT NULL DEFAULT 0,
  is_banned INTEGER NOT NULL DEFAULT 0,
  email TEXT,
  google_id TEXT,
  auth_provider TEXT NOT NULL DEFAULT 'telegram',
  last_seen_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_users_tg_user_id ON users(tg_user_id);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_google_id ON users(google_id);
CREATE INDEX IF NOT EXISTS idx_users_referred_by ON users(referred_by);
CREATE INDEX IF NOT EXISTS idx_users_created_at ON users(created_at DESC);

-- 2. Tasks (posted by users spending their wallet balance)
CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  creator_tg_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL CHECK (category IN ('telegram_join', 'visit_link', 'follow_social', 'app_action', 'other')),
  target_url TEXT NOT NULL,
  proof_instructions TEXT NOT NULL,
  reward_usdt REAL NOT NULL CHECK (reward_usdt > 0),
  total_slots INTEGER NOT NULL CHECK (total_slots > 0),
  remaining_slots INTEGER NOT NULL CHECK (remaining_slots >= 0),
  completed_slots INTEGER NOT NULL DEFAULT 0,
  budget_usdt REAL NOT NULL CHECK (budget_usdt > 0),
  auto_approve INTEGER NOT NULL DEFAULT 0,
  featured INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'completed', 'cancelled')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (creator_tg_id) REFERENCES users(tg_user_id)
);

CREATE INDEX IF NOT EXISTS idx_tasks_status_created ON tasks(status, featured DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tasks_creator ON tasks(creator_tg_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tasks_category_status ON tasks(category, status);

-- 3. Task Submissions (proof submitted by earners, reviewed by creator or admin)
CREATE TABLE IF NOT EXISTS task_submissions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id INTEGER NOT NULL,
  worker_tg_id TEXT NOT NULL,
  creator_tg_id TEXT NOT NULL,
  proof_text TEXT NOT NULL,
  proof_url TEXT,
  reward_usdt REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  review_note TEXT,
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(task_id, worker_tg_id),
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
  FOREIGN KEY (worker_tg_id) REFERENCES users(tg_user_id)
);

CREATE INDEX IF NOT EXISTS idx_submissions_task_status ON task_submissions(task_id, status);
CREATE INDEX IF NOT EXISTS idx_submissions_creator_status ON task_submissions(creator_tg_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_submissions_worker ON task_submissions(worker_tg_id, created_at DESC);

-- 4. Deposits (TakaPay / TakaPulse BEP20 & direct tx_hash verification)
CREATE TABLE IF NOT EXISTS deposits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tg_user_id TEXT NOT NULL,
  amount_usdt REAL NOT NULL CHECK (amount_usdt > 0),
  currency TEXT NOT NULL DEFAULT 'USDT_BEP20',
  method TEXT NOT NULL CHECK (method IN ('takapay_bep20', 'manual_tx_hash')),
  provider_payment_id TEXT UNIQUE,
  checkout_url TEXT,
  deposit_address TEXT,
  tx_hash TEXT UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'failed', 'expired')),
  meta_json TEXT,
  confirmed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (tg_user_id) REFERENCES users(tg_user_id)
);

CREATE INDEX IF NOT EXISTS idx_deposits_user ON deposits(tg_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_deposits_status ON deposits(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_deposits_tx_hash ON deposits(tx_hash);

-- 5. Withdrawals (BEP20 payout requests reviewed by Admin)
CREATE TABLE IF NOT EXISTS withdrawals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tg_user_id TEXT NOT NULL,
  amount_usdt REAL NOT NULL CHECK (amount_usdt > 0),
  fee_usdt REAL NOT NULL DEFAULT 0.0,
  net_amount_usdt REAL NOT NULL CHECK (net_amount_usdt > 0),
  bep20_address TEXT NOT NULL,
  tx_hash TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  admin_note TEXT,
  processed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (tg_user_id) REFERENCES users(tg_user_id)
);

CREATE INDEX IF NOT EXISTS idx_withdrawals_user ON withdrawals(tg_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_withdrawals_status ON withdrawals(status, created_at DESC);

-- 6. Immutable Wallet Ledger (every balance change writes a transaction row)
CREATE TABLE IF NOT EXISTS transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tg_user_id TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN (
    'deposit',
    'withdraw_hold',
    'withdraw_refund',
    'task_escrow',
    'task_refund',
    'task_reward',
    'referral_bonus',
    'admin_adjustment'
  )),
  direction TEXT NOT NULL CHECK (direction IN ('credit', 'debit')),
  amount_usdt REAL NOT NULL CHECK (amount_usdt > 0),
  balance_after REAL NOT NULL,
  reference_type TEXT,
  reference_id TEXT,
  description TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (tg_user_id) REFERENCES users(tg_user_id)
);

CREATE INDEX IF NOT EXISTS idx_transactions_user_created ON transactions(tg_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_type ON transactions(type, created_at DESC);

-- 7. Replay protection registry for verified BEP20 transaction hashes
CREATE TABLE IF NOT EXISTS used_bep20_txs (
  tx_hash TEXT PRIMARY KEY,
  tg_user_id TEXT NOT NULL,
  deposit_id INTEGER,
  amount_usdt REAL NOT NULL,
  verified_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (tg_user_id) REFERENCES users(tg_user_id),
  FOREIGN KEY (deposit_id) REFERENCES deposits(id)
);

CREATE INDEX IF NOT EXISTS idx_used_bep20_user ON used_bep20_txs(tg_user_id);

-- 8. Runtime settings (managed from Admin panel; secrets remain encrypted/masked in API responses)
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  is_secret INTEGER NOT NULL DEFAULT 0,
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Seed non-secret defaults safely (idempotent)
INSERT OR IGNORE INTO settings (key, value, is_secret) VALUES
  ('min_deposit_usdt', '5', 0),
  ('min_withdraw_usdt', '5', 0),
  ('withdraw_fee_percent', '2', 0),
  ('referral_bonus_percent', '5', 0),
  ('platform_fee_percent', '0', 0),
  ('support_handle', 'TaskBotSupport', 0),
  ('bot_username', 'TaskBotApp', 0),
  ('bep20_deposit_address', '', 0),
  ('payment_gateway_url', '', 0),
  ('payment_gateway_api_key', '', 1),
  ('bot_token', '', 1),
  ('site_url', '', 0),
  ('site_name', 'Task Bot', 0),
  ('site_tagline', 'Instant micro-tasks and USDT rewards', 0),
  ('site_logo_url', '', 0),
  ('site_favicon_url', '', 0),
  ('google_login_enabled', 'false', 0),
  ('google_client_id', '', 0),
  ('google_client_secret', '', 1);
