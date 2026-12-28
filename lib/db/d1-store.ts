import {
  roundUsdt,
  type AdminOverview,
  type AppConfigPublic,
  type DepositRecord,
  type SettingItem,
  type SubmissionStatus,
  type TaskRecord,
  type TaskSubmissionRecord,
  type TransactionRecord,
  type TransactionType,
  type UserRecord,
  type WithdrawalRecord,
  type WithdrawalStatus,
} from '../types';
import type { TelegramAuthUser } from '../telegram-auth';
import type {
  BootstrapData,
  ClaimAdminResult,
  CreateDepositInput,
  CreateTaskInput,
  CreateWithdrawalInput,
  D1DatabaseLike,
  GoogleProfileInput,
  TaskBotEnv,
  TaskBotRepository,
  UpdateTaskPatch,
} from './types';

function buildPublicConfigFromMap(
  map: Map<string, string>,
  env: TaskBotEnv,
  adminClaimed: boolean
): { config: AppConfigPublic; botConfigured: boolean } {
  const getNum = (key: string, fallback: number) => {
    const val = map.get(key);
    const parsed = val !== undefined ? Number(val) : NaN;
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
  };
  const tpEnabled = map.get('takapulse_enabled') === '1';
  const tpUrl = (map.get('takapulse_base_url') || env.TAKAPULSE_BASE_URL || '').trim();
  const tpKey = (map.get('takapulse_brand_key') || env.TAKAPULSE_BRAND_KEY || '').trim();
  const gwUrl = (map.get('payment_gateway_url') || env.PAYMENT_GATEWAY_URL || '').trim();
  const gwKey = (map.get('payment_gateway_api_key') || env.PAYMENT_GATEWAY_API_KEY || '').trim();
  const depositAddr = map.get('bep20_deposit_address') || env.BEP20_DEPOSIT_ADDRESS || '';
  const botUsername =
    map.get('bot_username') || env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME || 'TaskBotApp';
  const supportHandle = map.get('support_handle') || env.SUPPORT_TG_HANDLE || 'TaskBotSupport';
  const siteName = map.get('site_name') || 'Task Bot';
  const siteTagline = map.get('site_tagline') || 'Instant micro-tasks and USDT rewards';
  const siteLogoUrl = map.get('site_logo_url') || '';
  const siteFaviconUrl = map.get('site_favicon_url') || '';
  const siteUrl = map.get('site_url') || '';
  const googleEnabledRaw = map.get('google_login_enabled') || 'false';
  const googleClientId = map.get('google_client_id') || env.GOOGLE_CLIENT_ID || '';
  const googleClientSecret = map.get('google_client_secret') || env.GOOGLE_CLIENT_SECRET || '';
  const webhookConnected = map.get('bot_webhook_connected') === 'true';
  const botTokenRaw = (map.get('bot_token') || '').trim();
  const botConfigured = Boolean(
    botTokenRaw || env.TELEGRAM_BOT_TOKEN?.trim() || env.BOT_TOKEN?.trim()
  );

  return {
    botConfigured,
    config: {
      min_deposit_usdt: getNum('min_deposit_usdt', 5),
      min_withdraw_usdt: getNum('min_withdraw_usdt', 5),
      withdraw_fee_percent: getNum('withdraw_fee_percent', 2),
      referral_bonus_percent: getNum('referral_bonus_percent', 5),
      platform_fee_percent: getNum('platform_fee_percent', 0),
      support_handle: supportHandle,
      bot_username: botUsername,
      bep20_deposit_address: depositAddr,
      takapay_configured: (tpEnabled && Boolean(tpUrl && tpKey)) || Boolean(gwUrl && gwKey),
      site_name: siteName,
      site_tagline: siteTagline,
      site_logo_url: siteLogoUrl,
      site_favicon_url: siteFaviconUrl,
      site_url: siteUrl,
      google_login_enabled: googleEnabledRaw === 'true',
      google_configured: Boolean(googleClientId.trim() && googleClientSecret.trim()),
      bot_webhook_connected: webhookConnected,
      bot_configured: botConfigured,
      admin_claimed: adminClaimed,
    },
  };
}

// Pure parameterized Cloudflare D1 repository.
// Schema is managed exclusively via Wrangler D1 migrations in migrations/0001_init.sql.
export class D1TaskBotRepository implements TaskBotRepository {
  constructor(private readonly db: D1DatabaseLike) {}

  async upsertUser(authUser: TelegramAuthUser): Promise<UserRecord> {
    const existing = await this.getUserByTgId(authUser.tg_user_id);
    if (existing) {
      await this.db
        .prepare(
          `UPDATE users
             SET username = ?, first_name = ?, last_name = ?, photo_url = ?,
                 last_seen_at = datetime('now'), updated_at = datetime('now')
           WHERE tg_user_id = ?`
        )
        .bind(
          authUser.username ?? existing.username,
          authUser.first_name || existing.first_name,
          authUser.last_name ?? existing.last_name,
          authUser.photo_url ?? existing.photo_url,
          authUser.tg_user_id
        )
        .run();
      return (await this.getUserByTgId(authUser.tg_user_id)) as UserRecord;
    }

    let referredBy: string | null = null;
    if (authUser.start_param && authUser.start_param !== authUser.tg_user_id) {
      const refOwner = await this.getUserByTgId(authUser.start_param);
      if (refOwner) referredBy = refOwner.tg_user_id;
    }

    await this.db
      .prepare(
        `INSERT INTO users (tg_user_id, username, first_name, last_name, photo_url, referred_by)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .bind(
        authUser.tg_user_id,
        authUser.username,
        authUser.first_name,
        authUser.last_name,
        authUser.photo_url,
        referredBy
      )
      .run();

    if (referredBy) {
      await this.db
        .prepare(
          `UPDATE users
             SET referral_count = referral_count + 1, updated_at = datetime('now')
           WHERE tg_user_id = ?`
        )
        .bind(referredBy)
        .run();
    }

    return (await this.getUserByTgId(authUser.tg_user_id)) as UserRecord;
  }

  async upsertGoogleUser(profile: GoogleProfileInput): Promise<UserRecord> {
    const emailNorm = profile.email.trim().toLowerCase();
    const existing = await this.db
      .prepare(`SELECT * FROM users WHERE google_id = ? OR LOWER(email) = ? LIMIT 1`)
      .bind(profile.google_id, emailNorm)
      .first<UserRecord>();

    if (existing) {
      await this.db
        .prepare(
          `UPDATE users
             SET google_id = ?, email = ?, first_name = ?, last_name = ?,
                 photo_url = COALESCE(?, photo_url),
                 last_seen_at = datetime('now'), updated_at = datetime('now')
           WHERE tg_user_id = ?`
        )
        .bind(
          profile.google_id,
          emailNorm,
          profile.first_name || existing.first_name,
          profile.last_name ?? existing.last_name,
          profile.photo_url,
          existing.tg_user_id
        )
        .run();
      return (await this.getUserByTgId(existing.tg_user_id)) as UserRecord;
    }

    const accountId = `g_${profile.google_id.replace(/[^a-zA-Z0-9]/g, '').slice(0, 24)}`;
    const handle = emailNorm.split('@')[0]?.replace(/[^a-z0-9_]/gi, '').slice(0, 32) || null;

    await this.db
      .prepare(
        `INSERT INTO users (tg_user_id, username, first_name, last_name, photo_url, email, google_id, auth_provider)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'google')`
      )
      .bind(
        accountId,
        handle,
        profile.first_name || 'Member',
        profile.last_name,
        profile.photo_url,
        emailNorm,
        profile.google_id
      )
      .run();

    return (await this.getUserByTgId(accountId)) as UserRecord;
  }

  async getUserByTgId(tgUserId: string): Promise<UserRecord | null> {
    return this.db
      .prepare(`SELECT * FROM users WHERE tg_user_id = ? LIMIT 1`)
      .bind(tgUserId)
      .first<UserRecord>();
  }

  async listUsers(search?: string, limit = 100): Promise<UserRecord[]> {
    const q = (search || '').trim();
    if (!q) {
      const { results } = await this.db
        .prepare(`SELECT * FROM users ORDER BY created_at DESC LIMIT ?`)
        .bind(limit)
        .all<UserRecord>();
      return results;
    }
    const pattern = `%${q}%`;
    const { results } = await this.db
      .prepare(
        `SELECT * FROM users
         WHERE tg_user_id LIKE ? OR first_name LIKE ? OR COALESCE(username, '') LIKE ? OR COALESCE(email, '') LIKE ?
         ORDER BY created_at DESC LIMIT ?`
      )
      .bind(pattern, pattern, pattern, pattern, limit)
      .all<UserRecord>();
    return results;
  }

  async getReferrals(tgUserId: string): Promise<UserRecord[]> {
    const { results } = await this.db
      .prepare(`SELECT * FROM users WHERE referred_by = ? ORDER BY created_at DESC LIMIT 100`)
      .bind(tgUserId)
      .all<UserRecord>();
    return results;
  }

  async adjustUserBalance(
    tgUserId: string,
    deltaUsdt: number,
    type: TransactionType,
    description: string,
    refType?: string,
    refId?: string
  ): Promise<UserRecord> {
    const user = await this.getUserByTgId(tgUserId);
    if (!user) throw new Error('User not found.');
    const delta = roundUsdt(deltaUsdt);
    const nextBalance = roundUsdt(user.wallet_balance + delta);
    if (nextBalance < 0) throw new Error('Insufficient wallet balance.');

    if (delta >= 0) {
      await this.db
        .prepare(
          `UPDATE users
             SET wallet_balance = ROUND(wallet_balance + ?, 4),
                 total_earned = CASE WHEN ? IN ('task_reward', 'referral_bonus') THEN ROUND(total_earned + ?, 4) ELSE total_earned END,
                 tasks_completed = CASE WHEN ? = 'task_reward' THEN tasks_completed + 1 ELSE tasks_completed END,
                 referral_earnings = CASE WHEN ? = 'referral_bonus' THEN ROUND(referral_earnings + ?, 4) ELSE referral_earnings END,
                 total_spent = CASE WHEN ? = 'task_refund' THEN MAX(0, ROUND(total_spent - ?, 4)) ELSE total_spent END,
                 updated_at = datetime('now')
           WHERE tg_user_id = ?`
        )
        .bind(delta, type, delta, type, type, delta, type, delta, tgUserId)
        .run();
    } else {
      const absDelta = Math.abs(delta);
      const result = await this.db
        .prepare(
          `UPDATE users
             SET wallet_balance = ROUND(wallet_balance - ?, 4),
                 total_spent = CASE WHEN ? = 'task_escrow' THEN ROUND(total_spent + ?, 4) ELSE total_spent END,
                 updated_at = datetime('now')
           WHERE tg_user_id = ? AND wallet_balance >= ?`
        )
        .bind(absDelta, type, absDelta, tgUserId, absDelta)
        .run();
      if (!result.meta.changes) throw new Error('Insufficient wallet balance.');
    }

    const updated = await this.getUserByTgId(tgUserId);
    if (!updated) throw new Error('User update failed.');

    await this.db
      .prepare(
        `INSERT INTO transactions (tg_user_id, type, direction, amount_usdt, balance_after, reference_type, reference_id, description)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        tgUserId,
        type,
        delta >= 0 ? 'credit' : 'debit',
        Math.abs(delta),
        updated.wallet_balance,
        refType ?? null,
        refId ?? null,
        description
      )
      .run();

    return updated;
  }

  async setUserBan(tgUserId: string, banned: boolean): Promise<UserRecord | null> {
    await this.db
      .prepare(`UPDATE users SET is_banned = ?, updated_at = datetime('now') WHERE tg_user_id = ?`)
      .bind(banned ? 1 : 0, tgUserId)
      .run();
    return this.getUserByTgId(tgUserId);
  }

  async isAdminClaimed(): Promise<boolean> {
    const row = await this.db
      .prepare(`SELECT value FROM settings WHERE key = 'admin_claimed' LIMIT 1`)
      .first<{ value: string }>();
    if (row?.value === '1') return true;
    try {
      const adminUser = await this.db
        .prepare(`SELECT 1 AS ok FROM users WHERE role = 'admin' LIMIT 1`)
        .first<{ ok: number }>();
      return Boolean(adminUser?.ok);
    } catch {
      return false;
    }
  }

  async claimAdmin(actor: TelegramAuthUser): Promise<ClaimAdminResult> {
    await this.db
      .prepare(
        `INSERT OR IGNORE INTO settings (key, value, is_secret) VALUES ('admin_claimed', '0', 0)`
      )
      .run();

    // Check atomically whether an admin already exists before flipping the flag.
    let adminRoleExists = false;
    try {
      const existingAdmin = await this.db
        .prepare(`SELECT 1 AS ok FROM users WHERE role = 'admin' LIMIT 1`)
        .first<{ ok: number }>();
      adminRoleExists = Boolean(existingAdmin?.ok);
    } catch {
      adminRoleExists = false;
    }
    if (adminRoleExists) {
      return { claimed: false };
    }

    const lockRes = await this.db
      .prepare(
        `UPDATE settings
            SET value = '1', updated_by = ?, updated_at = datetime('now')
          WHERE key = 'admin_claimed' AND value = '0'`
      )
      .bind(actor.tg_user_id)
      .run();

    if (!lockRes.meta.changes) {
      return { claimed: false };
    }

    const user = await this.upsertUser(actor);
    try {
      await this.db
        .prepare(`UPDATE users SET role = 'admin', updated_at = datetime('now') WHERE tg_user_id = ?`)
        .bind(user.tg_user_id)
        .run();
    } catch {
      // If migration 0002 has not been applied yet, settings.admin_claimed + admin_tg_id still lock access.
    }

    await this.upsertSetting('admin_tg_id', user.tg_user_id, false, user.tg_user_id);
    const updatedUser = (await this.getUserByTgId(user.tg_user_id)) ?? { ...user, role: 'admin' };
    return {
      claimed: true,
      admin_id: user.tg_user_id,
      user: { ...updatedUser, role: 'admin' },
    };
  }

  async getBootstrapData(
    env: TaskBotEnv,
    viewerTgId: string | null,
    category?: string
  ): Promise<BootstrapData> {
    const hasCategory = Boolean(category && category !== 'all');
    const tasksSql = viewerTgId
      ? hasCategory
        ? `SELECT t.*, u.first_name AS creator_name, u.username AS creator_username,
                  s.status AS my_submission_status
           FROM tasks t
           LEFT JOIN users u ON u.tg_user_id = t.creator_tg_id
           LEFT JOIN task_submissions s ON s.task_id = t.id AND s.worker_tg_id = ?
           WHERE t.status = 'active' AND t.remaining_slots > 0 AND t.category = ?
           ORDER BY t.featured DESC, t.created_at DESC
           LIMIT 50`
        : `SELECT t.*, u.first_name AS creator_name, u.username AS creator_username,
                  s.status AS my_submission_status
           FROM tasks t
           LEFT JOIN users u ON u.tg_user_id = t.creator_tg_id
           LEFT JOIN task_submissions s ON s.task_id = t.id AND s.worker_tg_id = ?
           WHERE t.status = 'active' AND t.remaining_slots > 0
           ORDER BY t.featured DESC, t.created_at DESC
           LIMIT 50`
      : hasCategory
      ? `SELECT t.id, t.creator_tg_id, t.title, t.description, t.category, t.task_type,
                t.target_url, t.proof_instructions, t.reward_usdt, t.total_slots,
                t.remaining_slots, t.completed_slots, t.budget_usdt, t.auto_approve,
                t.featured, t.status, t.created_at, t.updated_at
         FROM tasks t
         WHERE t.status = 'active' AND t.remaining_slots > 0 AND t.category = ?
         ORDER BY t.featured DESC, t.created_at DESC
         LIMIT 50`
      : `SELECT t.id, t.creator_tg_id, t.title, t.description, t.category, t.task_type,
                t.target_url, t.proof_instructions, t.reward_usdt, t.total_slots,
                t.remaining_slots, t.completed_slots, t.budget_usdt, t.auto_approve,
                t.featured, t.status, t.created_at, t.updated_at
         FROM tasks t
         WHERE t.status = 'active' AND t.remaining_slots > 0
         ORDER BY t.featured DESC, t.created_at DESC
         LIMIT 50`;

    const settingsStmt = this.db.prepare(`SELECT key, value FROM settings`);
    const tasksStmt = viewerTgId
      ? hasCategory
        ? this.db.prepare(tasksSql).bind(viewerTgId, category)
        : this.db.prepare(tasksSql).bind(viewerTgId)
      : hasCategory
      ? this.db.prepare(tasksSql).bind(category)
      : this.db.prepare(tasksSql);

    const stmts = viewerTgId
      ? [
          settingsStmt,
          tasksStmt,
          this.db.prepare(`SELECT * FROM users WHERE tg_user_id = ? LIMIT 1`).bind(viewerTgId),
        ]
      : [settingsStmt, tasksStmt];

    // Single Cloudflare D1 batch round-trip for settings + tasks + optional user profile
    const batchResults = await this.db.batch<{ results?: unknown[] }>(stmts);
    const settingsRows = (batchResults[0]?.results ?? []) as Array<{ key: string; value: string }>;
    const taskRows = (batchResults[1]?.results ?? []) as TaskRecord[];
    const userRows = viewerTgId ? ((batchResults[2]?.results ?? []) as UserRecord[]) : [];

    const map = new Map<string, string>();
    for (const r of settingsRows) {
      map.set(r.key, r.value);
    }

    const user = userRows[0] ?? null;
    const adminClaimed = map.get('admin_claimed') === '1' || user?.role === 'admin';
    const { config, botConfigured } = buildPublicConfigFromMap(map, env, adminClaimed);

    return {
      user,
      tasks: taskRows.map((r) => ({ ...r, task_type: r.task_type || 'manual_ss' })),
      config,
      admin_claimed: adminClaimed,
      bot_configured: botConfigured,
    };
  }

  async listAvailableTasks(viewerTgId: string | null, category?: string): Promise<TaskRecord[]> {
    if (!viewerTgId) {
      return this.listPublicTasks(category);
    }
    const hasCategory = Boolean(category && category !== 'all');
    const sql = hasCategory
      ? `SELECT t.*, u.first_name AS creator_name, u.username AS creator_username,
                s.status AS my_submission_status
         FROM tasks t
         LEFT JOIN users u ON u.tg_user_id = t.creator_tg_id
         LEFT JOIN task_submissions s ON s.task_id = t.id AND s.worker_tg_id = ?
         WHERE t.status = 'active' AND t.remaining_slots > 0 AND t.category = ?
         ORDER BY t.featured DESC, t.created_at DESC
         LIMIT 100`
      : `SELECT t.*, u.first_name AS creator_name, u.username AS creator_username,
                s.status AS my_submission_status
         FROM tasks t
         LEFT JOIN users u ON u.tg_user_id = t.creator_tg_id
         LEFT JOIN task_submissions s ON s.task_id = t.id AND s.worker_tg_id = ?
         WHERE t.status = 'active' AND t.remaining_slots > 0
         ORDER BY t.featured DESC, t.created_at DESC
         LIMIT 100`;

    const stmt = hasCategory
      ? this.db.prepare(sql).bind(viewerTgId, category)
      : this.db.prepare(sql).bind(viewerTgId);
    const { results } = await stmt.all<TaskRecord>();
    return results.map((r) => ({ ...r, task_type: r.task_type || 'manual_ss' }));
  }

  async listPublicTasks(category?: string): Promise<TaskRecord[]> {
    const hasCategory = Boolean(category && category !== 'all');
    const sql = hasCategory
      ? `SELECT id, creator_tg_id, title, description, category, task_type, target_url,
                proof_instructions, reward_usdt, total_slots, remaining_slots, completed_slots,
                budget_usdt, auto_approve, featured, status, created_at, updated_at
         FROM tasks
         WHERE status = 'active' AND remaining_slots > 0 AND category = ?
         ORDER BY featured DESC, created_at DESC
         LIMIT 60`
      : `SELECT id, creator_tg_id, title, description, category, task_type, target_url,
                proof_instructions, reward_usdt, total_slots, remaining_slots, completed_slots,
                budget_usdt, auto_approve, featured, status, created_at, updated_at
         FROM tasks
         WHERE status = 'active' AND remaining_slots > 0
         ORDER BY featured DESC, created_at DESC
         LIMIT 60`;
    const stmt = hasCategory ? this.db.prepare(sql).bind(category) : this.db.prepare(sql);
    const { results } = await stmt.all<TaskRecord>();
    return results.map((r) => ({ ...r, task_type: r.task_type || 'manual_ss' }));
  }

  async listMyPostedTasks(creatorTgId: string): Promise<TaskRecord[]> {
    const { results } = await this.db
      .prepare(
        `SELECT t.*,
                (SELECT COUNT(*) FROM task_submissions s WHERE s.task_id = t.id AND s.status = 'pending') AS pending_submissions
         FROM tasks t
         WHERE t.creator_tg_id = ?
         ORDER BY t.created_at DESC`
      )
      .bind(creatorTgId)
      .all<TaskRecord>();
    return results.map((r) => ({ ...r, task_type: r.task_type || 'manual_ss' }));
  }

  async listAllTasks(): Promise<TaskRecord[]> {
    const { results } = await this.db
      .prepare(
        `SELECT t.*, u.first_name AS creator_name, u.username AS creator_username,
                (SELECT COUNT(*) FROM task_submissions s WHERE s.task_id = t.id AND s.status = 'pending') AS pending_submissions
         FROM tasks t
         LEFT JOIN users u ON u.tg_user_id = t.creator_tg_id
         ORDER BY t.created_at DESC
         LIMIT 200`
      )
      .all<TaskRecord>();
    return results.map((r) => ({ ...r, task_type: r.task_type || 'manual_ss' }));
  }

  async getTaskById(id: number): Promise<TaskRecord | null> {
    const row = await this.db
      .prepare(
        `SELECT t.*, u.first_name AS creator_name, u.username AS creator_username
         FROM tasks t
         LEFT JOIN users u ON u.tg_user_id = t.creator_tg_id
         WHERE t.id = ? LIMIT 1`
      )
      .bind(id)
      .first<TaskRecord>();
    return row ? { ...row, task_type: row.task_type || 'manual_ss' } : null;
  }

  async createTask(input: CreateTaskInput, feePercent: number): Promise<TaskRecord> {
    const baseCost = roundUsdt(input.reward_usdt * input.total_slots);
    const fee = roundUsdt((baseCost * Math.max(0, feePercent)) / 100);
    const totalCost = roundUsdt(baseCost + fee);

    if (!input.skip_balance_debit) {
      const debit = await this.db
        .prepare(
          `UPDATE users
             SET wallet_balance = ROUND(wallet_balance - ?, 4),
                 total_spent = ROUND(total_spent + ?, 4),
                 tasks_posted = tasks_posted + 1,
                 updated_at = datetime('now')
           WHERE tg_user_id = ? AND wallet_balance >= ?`
        )
        .bind(totalCost, totalCost, input.creator_tg_id, totalCost)
        .run();

      if (!debit.meta.changes) {
        throw new Error(`Insufficient balance. Need ${totalCost.toFixed(2)} USDT.`);
      }
    }

    const insert = await this.db
      .prepare(
        `INSERT INTO tasks (creator_tg_id, title, description, category, task_type, chat_id, target_url,
                            proof_instructions, reward_usdt, total_slots, remaining_slots, budget_usdt,
                            auto_approve, featured, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`
      )
      .bind(
        input.creator_tg_id,
        input.title,
        input.description,
        input.category,
        input.task_type,
        input.chat_id ?? null,
        input.target_url,
        input.proof_instructions,
        roundUsdt(input.reward_usdt),
        input.total_slots,
        input.total_slots,
        baseCost,
        input.auto_approve ? 1 : 0,
        input.featured ? 1 : 0
      )
      .run();

    const taskId = Number(insert.meta.last_row_id);

    if (!input.skip_balance_debit) {
      const creator = await this.getUserByTgId(input.creator_tg_id);
      await this.db
        .prepare(
          `INSERT INTO transactions (tg_user_id, type, direction, amount_usdt, balance_after, reference_type, reference_id, description)
           VALUES (?, 'task_escrow', 'debit', ?, ?, 'task', ?, ?)`
        )
        .bind(
          input.creator_tg_id,
          totalCost,
          creator?.wallet_balance ?? 0,
          String(taskId),
          `Task funded: ${input.title} (${input.total_slots} slots)`
        )
        .run();
    }

    return (await this.getTaskById(taskId)) as TaskRecord;
  }

  async updateTask(id: number, patch: UpdateTaskPatch): Promise<TaskRecord | null> {
    const current = await this.getTaskById(id);
    if (!current) return null;

    const nextReward = patch.reward_usdt ? roundUsdt(patch.reward_usdt) : current.reward_usdt;
    const nextTotal = patch.total_slots ?? current.total_slots;
    const nextRemaining =
      patch.remaining_slots !== undefined ? patch.remaining_slots : current.remaining_slots;
    const nextBudget = roundUsdt(nextReward * nextTotal);

    await this.db
      .prepare(
        `UPDATE tasks
           SET status = ?, featured = ?, title = ?, description = ?, category = ?, task_type = ?,
               chat_id = ?, target_url = ?, proof_instructions = ?, reward_usdt = ?,
               total_slots = ?, remaining_slots = ?, budget_usdt = ?, updated_at = datetime('now')
         WHERE id = ?`
      )
      .bind(
        patch.status ?? current.status,
        patch.featured ?? current.featured,
        patch.title ?? current.title,
        patch.description !== undefined ? patch.description : current.description,
        patch.category ?? current.category,
        patch.task_type ?? current.task_type,
        patch.chat_id !== undefined ? patch.chat_id : current.chat_id ?? null,
        patch.target_url ?? current.target_url,
        patch.proof_instructions ?? current.proof_instructions,
        nextReward,
        nextTotal,
        nextRemaining,
        nextBudget,
        id
      )
      .run();
    return this.getTaskById(id);
  }

  async deleteTaskAndRefund(
    id: number,
    actorTgId: string,
    isAdmin: boolean
  ): Promise<{ refunded: number }> {
    const task = await this.getTaskById(id);
    if (!task) throw new Error('Task not found.');
    if (!isAdmin && task.creator_tg_id !== actorTgId) throw new Error('Not authorized.');
    if (task.status === 'cancelled') return { refunded: 0 };

    const refund = roundUsdt(task.remaining_slots * task.reward_usdt);
    await this.db
      .prepare(
        `UPDATE tasks SET status = 'cancelled', remaining_slots = 0, updated_at = datetime('now') WHERE id = ?`
      )
      .bind(id)
      .run();

    if (refund > 0 && !isAdmin) {
      await this.adjustUserBalance(
        task.creator_tg_id,
        refund,
        'task_refund',
        `Refunded remaining slots for "${task.title}"`,
        'task',
        String(id)
      );
    }
    return { refunded: isAdmin ? 0 : refund };
  }

  async recordTaskClick(taskId: number, tgUserId: string): Promise<void> {
    await this.db
      .prepare(
        `INSERT OR IGNORE INTO task_clicks (task_id, tg_user_id) VALUES (?, ?)`
      )
      .bind(taskId, tgUserId)
      .run();
  }

  async completeVerifiedTask(
    taskId: number,
    workerTgId: string,
    proofText: string,
    referralBonusPercent: number
  ): Promise<{ submission: TaskSubmissionRecord; already_completed: boolean }> {
    const existing = await this.db
      .prepare(
        `SELECT s.*, t.title AS task_title, t.category AS task_category, t.task_type AS task_type,
                u.first_name AS worker_name, u.username AS worker_username
         FROM task_submissions s
         LEFT JOIN tasks t ON t.id = s.task_id
         LEFT JOIN users u ON u.tg_user_id = s.worker_tg_id
         WHERE s.task_id = ? AND s.worker_tg_id = ? LIMIT 1`
      )
      .bind(taskId, workerTgId)
      .first<TaskSubmissionRecord>();

    if (existing) {
      return { submission: existing, already_completed: true };
    }

    const task = await this.getTaskById(taskId);
    if (!task || task.status !== 'active') throw new Error('Task is no longer active.');

    const reserve = await this.db
      .prepare(
        `UPDATE tasks
           SET remaining_slots = remaining_slots - 1, updated_at = datetime('now')
         WHERE id = ? AND status = 'active' AND remaining_slots > 0`
      )
      .bind(taskId)
      .run();
    if (!reserve.meta.changes) throw new Error('All slots for this task are filled.');

    const insert = await this.db
      .prepare(
        `INSERT INTO task_submissions (task_id, worker_tg_id, creator_tg_id, proof_text, reward_usdt, status)
         VALUES (?, ?, ?, ?, ?, 'pending')`
      )
      .bind(taskId, workerTgId, task.creator_tg_id, proofText, task.reward_usdt)
      .run();

    const subId = Number(insert.meta.last_row_id);
    const approved = await this.reviewSubmission(
      subId,
      task.creator_tg_id,
      true,
      'approved',
      'Verified automatically',
      referralBonusPercent
    );
    return { submission: approved, already_completed: false };
  }

  async submitTaskProof(
    taskId: number,
    workerTgId: string,
    proofText: string,
    proofUrl: string | null,
    referralBonusPercent: number,
    proofImageBase64?: string | null
  ): Promise<TaskSubmissionRecord> {
    const task = await this.getTaskById(taskId);
    if (!task || task.status !== 'active') throw new Error('Task is no longer active.');

    const existing = await this.db
      .prepare(`SELECT id FROM task_submissions WHERE task_id = ? AND worker_tg_id = ? LIMIT 1`)
      .bind(taskId, workerTgId)
      .first();
    if (existing) throw new Error('You already submitted proof for this task.');

    const reserve = await this.db
      .prepare(
        `UPDATE tasks
           SET remaining_slots = remaining_slots - 1, updated_at = datetime('now')
         WHERE id = ? AND status = 'active' AND remaining_slots > 0`
      )
      .bind(taskId)
      .run();
    if (!reserve.meta.changes) throw new Error('All slots for this task are filled.');

    const insert = await this.db
      .prepare(
        `INSERT INTO task_submissions (task_id, worker_tg_id, creator_tg_id, proof_text, proof_url, proof_image_base64, reward_usdt, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`
      )
      .bind(
        taskId,
        workerTgId,
        task.creator_tg_id,
        proofText,
        proofUrl,
        proofImageBase64 ?? null,
        task.reward_usdt
      )
      .run();

    const subId = Number(insert.meta.last_row_id);
    if (task.auto_approve === 1 && task.task_type !== 'manual_ss') {
      return this.reviewSubmission(
        subId,
        task.creator_tg_id,
        true,
        'approved',
        'Auto-approved',
        referralBonusPercent
      );
    }

    return (await this.db
      .prepare(
        `SELECT s.*, t.title AS task_title, t.category AS task_category, t.task_type AS task_type,
                u.first_name AS worker_name, u.username AS worker_username
         FROM task_submissions s
         LEFT JOIN tasks t ON t.id = s.task_id
         LEFT JOIN users u ON u.tg_user_id = s.worker_tg_id
         WHERE s.id = ? LIMIT 1`
      )
      .bind(subId)
      .first<TaskSubmissionRecord>()) as TaskSubmissionRecord;
  }

  async listSubmissionsForCreator(
    creatorTgId: string,
    status?: SubmissionStatus
  ): Promise<TaskSubmissionRecord[]> {
    const sql = status
      ? `SELECT s.*, t.title AS task_title, t.category AS task_category, t.task_type AS task_type,
                u.first_name AS worker_name, u.username AS worker_username
         FROM task_submissions s
         LEFT JOIN tasks t ON t.id = s.task_id
         LEFT JOIN users u ON u.tg_user_id = s.worker_tg_id
         WHERE s.creator_tg_id = ? AND s.status = ?
         ORDER BY s.created_at DESC LIMIT 100`
      : `SELECT s.*, t.title AS task_title, t.category AS task_category, t.task_type AS task_type,
                u.first_name AS worker_name, u.username AS worker_username
         FROM task_submissions s
         LEFT JOIN tasks t ON t.id = s.task_id
         LEFT JOIN users u ON u.tg_user_id = s.worker_tg_id
         WHERE s.creator_tg_id = ?
         ORDER BY s.created_at DESC LIMIT 100`;
    const stmt = status
      ? this.db.prepare(sql).bind(creatorTgId, status)
      : this.db.prepare(sql).bind(creatorTgId);
    const { results } = await stmt.all<TaskSubmissionRecord>();
    return results;
  }

  async listAllSubmissions(status?: SubmissionStatus): Promise<TaskSubmissionRecord[]> {
    const sql = status
      ? `SELECT s.*, t.title AS task_title, t.category AS task_category, t.task_type AS task_type,
                u.first_name AS worker_name, u.username AS worker_username
         FROM task_submissions s
         LEFT JOIN tasks t ON t.id = s.task_id
         LEFT JOIN users u ON u.tg_user_id = s.worker_tg_id
         WHERE s.status = ?
         ORDER BY s.created_at DESC LIMIT 150`
      : `SELECT s.*, t.title AS task_title, t.category AS task_category, t.task_type AS task_type,
                u.first_name AS worker_name, u.username AS worker_username
         FROM task_submissions s
         LEFT JOIN tasks t ON t.id = s.task_id
         LEFT JOIN users u ON u.tg_user_id = s.worker_tg_id
         ORDER BY CASE WHEN s.status = 'pending' THEN 0 ELSE 1 END, s.created_at DESC LIMIT 150`;
    const stmt = status ? this.db.prepare(sql).bind(status) : this.db.prepare(sql);
    const { results } = await stmt.all<TaskSubmissionRecord>();
    return results;
  }

  async listSubmissionsForWorker(workerTgId: string): Promise<TaskSubmissionRecord[]> {
    const { results } = await this.db
      .prepare(
        `SELECT s.*, t.title AS task_title, t.category AS task_category, t.task_type AS task_type
         FROM task_submissions s
         LEFT JOIN tasks t ON t.id = s.task_id
         WHERE s.worker_tg_id = ?
         ORDER BY s.created_at DESC LIMIT 100`
      )
      .bind(workerTgId)
      .all<TaskSubmissionRecord>();
    return results;
  }

  async reviewSubmission(
    submissionId: number,
    actorTgId: string,
    isAdmin: boolean,
    decision: 'approved' | 'rejected',
    note: string | null,
    referralBonusPercent: number
  ): Promise<TaskSubmissionRecord> {
    const sub = await this.db
      .prepare(`SELECT * FROM task_submissions WHERE id = ? LIMIT 1`)
      .bind(submissionId)
      .first<TaskSubmissionRecord>();
    if (!sub) throw new Error('Submission not found.');
    if (!isAdmin && sub.creator_tg_id !== actorTgId) {
      throw new Error('Not authorized to review this proof.');
    }

    const update = await this.db
      .prepare(
        `UPDATE task_submissions
           SET status = ?, review_note = ?, reviewed_at = datetime('now'), updated_at = datetime('now')
         WHERE id = ? AND status = 'pending'`
      )
      .bind(decision, note, submissionId)
      .run();
    if (!update.meta.changes) throw new Error('Submission has already been reviewed.');

    const task = await this.getTaskById(sub.task_id);
    if (decision === 'approved') {
      if (task) {
        await this.db
          .prepare(
            `UPDATE tasks
               SET completed_slots = completed_slots + 1,
                   status = CASE WHEN remaining_slots = 0 AND completed_slots + 1 >= total_slots THEN 'completed' ELSE status END,
                   updated_at = datetime('now')
             WHERE id = ?`
          )
          .bind(task.id)
          .run();
      }
      await this.adjustUserBalance(
        sub.worker_tg_id,
        sub.reward_usdt,
        'task_reward',
        `Task reward: ${task?.title ?? `#${sub.task_id}`}`,
        'submission',
        String(sub.id)
      );

      const worker = await this.getUserByTgId(sub.worker_tg_id);
      if (worker?.referred_by && referralBonusPercent > 0) {
        const bonus = roundUsdt((sub.reward_usdt * referralBonusPercent) / 100);
        if (bonus >= 0.01) {
          await this.adjustUserBalance(
            worker.referred_by,
            bonus,
            'referral_bonus',
            `Referral bonus (${referralBonusPercent}%) from ${worker.first_name}`,
            'submission',
            String(sub.id)
          );
        }
      }
    } else if (task && task.status !== 'cancelled') {
      await this.db
        .prepare(
          `UPDATE tasks
             SET remaining_slots = remaining_slots + 1,
                 status = CASE WHEN status = 'completed' THEN 'active' ELSE status END,
                 updated_at = datetime('now')
           WHERE id = ?`
        )
        .bind(task.id)
        .run();
    }

    return (await this.db
      .prepare(
        `SELECT s.*, t.title AS task_title, t.category AS task_category, t.task_type AS task_type,
                u.first_name AS worker_name, u.username AS worker_username
         FROM task_submissions s
         LEFT JOIN tasks t ON t.id = s.task_id
         LEFT JOIN users u ON u.tg_user_id = s.worker_tg_id
         WHERE s.id = ? LIMIT 1`
      )
      .bind(submissionId)
      .first<TaskSubmissionRecord>()) as TaskSubmissionRecord;
  }

  async createDeposit(input: CreateDepositInput): Promise<DepositRecord> {
    const res = await this.db
      .prepare(
        `INSERT INTO deposits (tg_user_id, amount_usdt, currency, method, provider_payment_id, checkout_url, deposit_address, tx_hash, status, meta_json)
         VALUES (?, ?, 'USDT_BEP20', ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        input.tg_user_id,
        roundUsdt(input.amount_usdt),
        input.method,
        input.provider_payment_id ?? null,
        input.checkout_url ?? null,
        input.deposit_address ?? null,
        input.tx_hash ?? null,
        input.status ?? 'pending',
        input.meta_json ?? null
      )
      .run();
    return (await this.db
      .prepare(`SELECT * FROM deposits WHERE id = ? LIMIT 1`)
      .bind(Number(res.meta.last_row_id))
      .first<DepositRecord>()) as DepositRecord;
  }

  async getDepositByProviderPaymentId(providerPaymentId: string): Promise<DepositRecord | null> {
    return this.db
      .prepare(`SELECT * FROM deposits WHERE provider_payment_id = ? LIMIT 1`)
      .bind(providerPaymentId)
      .first<DepositRecord>();
  }

  async listDeposits(tgUserId?: string): Promise<DepositRecord[]> {
    const sql = tgUserId
      ? `SELECT d.*, u.first_name AS user_name, u.username AS user_username
         FROM deposits d LEFT JOIN users u ON u.tg_user_id = d.tg_user_id
         WHERE d.tg_user_id = ? ORDER BY d.created_at DESC LIMIT 100`
      : `SELECT d.*, u.first_name AS user_name, u.username AS user_username
         FROM deposits d LEFT JOIN users u ON u.tg_user_id = d.tg_user_id
         ORDER BY d.created_at DESC LIMIT 150`;
    const stmt = tgUserId ? this.db.prepare(sql).bind(tgUserId) : this.db.prepare(sql);
    const { results } = await stmt.all<DepositRecord>();
    return results;
  }

  async isTxHashUsed(txHash: string): Promise<boolean> {
    const row = await this.db
      .prepare(`SELECT tx_hash FROM used_bep20_txs WHERE tx_hash = ? LIMIT 1`)
      .bind(txHash.trim().toLowerCase())
      .first();
    return Boolean(row);
  }

  async confirmDepositByTxHash(
    tgUserId: string,
    txHash: string,
    amountUsdt: number,
    depositAddress: string | null
  ): Promise<DepositRecord> {
    const normalized = txHash.trim().toLowerCase();
    if (await this.isTxHashUsed(normalized)) {
      throw new Error('This BEP20 transaction hash has already been submitted.');
    }
    const deposit = await this.createDeposit({
      tg_user_id: tgUserId,
      amount_usdt: amountUsdt,
      method: 'manual_tx_hash',
      deposit_address: depositAddress,
      tx_hash: normalized,
      status: 'pending',
    });
    await this.db
      .prepare(
        `INSERT INTO used_bep20_txs (tx_hash, tg_user_id, deposit_id, amount_usdt)
         VALUES (?, ?, ?, ?)`
      )
      .bind(normalized, tgUserId, deposit.id, roundUsdt(amountUsdt))
      .run();
    return deposit;
  }

  async confirmDepositById(id: number, txHash?: string | null): Promise<DepositRecord | null> {
    const deposit = await this.db
      .prepare(`SELECT * FROM deposits WHERE id = ? LIMIT 1`)
      .bind(id)
      .first<DepositRecord>();
    if (!deposit) return null;
    if (deposit.status === 'confirmed') return deposit;

    const normalized = txHash ? txHash.trim().toLowerCase() : deposit.tx_hash;
    const upd = await this.db
      .prepare(
        `UPDATE deposits
           SET status = 'confirmed', tx_hash = ?, confirmed_at = datetime('now'), updated_at = datetime('now')
         WHERE id = ? AND status != 'confirmed'`
      )
      .bind(normalized ?? null, id)
      .run();
    if (!upd.meta.changes) return deposit;

    if (normalized) {
      await this.db
        .prepare(
          `INSERT OR IGNORE INTO used_bep20_txs (tx_hash, tg_user_id, deposit_id, amount_usdt)
           VALUES (?, ?, ?, ?)`
        )
        .bind(normalized, deposit.tg_user_id, deposit.id, deposit.amount_usdt)
        .run();
    }

    await this.adjustUserBalance(
      deposit.tg_user_id,
      deposit.amount_usdt,
      'deposit',
      `USDT (BEP20) deposit confirmed`,
      'deposit',
      String(deposit.id)
    );

    return this.db
      .prepare(`SELECT * FROM deposits WHERE id = ? LIMIT 1`)
      .bind(id)
      .first<DepositRecord>();
  }

  async markDepositFailed(id: number): Promise<DepositRecord | null> {
    await this.db
      .prepare(
        `UPDATE deposits SET status = 'failed', updated_at = datetime('now') WHERE id = ? AND status = 'pending'`
      )
      .bind(id)
      .run();
    return this.db
      .prepare(`SELECT * FROM deposits WHERE id = ? LIMIT 1`)
      .bind(id)
      .first<DepositRecord>();
  }

  async createWithdrawal(input: CreateWithdrawalInput): Promise<WithdrawalRecord> {
    const amount = roundUsdt(input.amount_usdt);
    const debit = await this.db
      .prepare(
        `UPDATE users
           SET wallet_balance = ROUND(wallet_balance - ?, 4), updated_at = datetime('now')
         WHERE tg_user_id = ? AND wallet_balance >= ?`
      )
      .bind(amount, input.tg_user_id, amount)
      .run();
    if (!debit.meta.changes) throw new Error('Insufficient wallet balance for this withdrawal.');

    const res = await this.db
      .prepare(
        `INSERT INTO withdrawals (tg_user_id, amount_usdt, fee_usdt, net_amount_usdt, bep20_address, status)
         VALUES (?, ?, ?, ?, ?, 'pending')`
      )
      .bind(
        input.tg_user_id,
        amount,
        roundUsdt(input.fee_usdt),
        roundUsdt(input.net_amount_usdt),
        input.bep20_address.trim()
      )
      .run();

    const wId = Number(res.meta.last_row_id);
    const user = await this.getUserByTgId(input.tg_user_id);

    await this.db
      .prepare(
        `INSERT INTO transactions (tg_user_id, type, direction, amount_usdt, balance_after, reference_type, reference_id, description)
         VALUES (?, 'withdraw_hold', 'debit', ?, ?, 'withdrawal', ?, ?)`
      )
      .bind(
        input.tg_user_id,
        amount,
        user?.wallet_balance ?? 0,
        String(wId),
        `Withdrawal requested to ${input.bep20_address.slice(0, 8)}…${input.bep20_address.slice(-4)}`
      )
      .run();

    return (await this.db
      .prepare(`SELECT * FROM withdrawals WHERE id = ? LIMIT 1`)
      .bind(wId)
      .first<WithdrawalRecord>()) as WithdrawalRecord;
  }

  async listWithdrawals(tgUserId?: string): Promise<WithdrawalRecord[]> {
    const sql = tgUserId
      ? `SELECT w.*, u.first_name AS user_name, u.username AS user_username
         FROM withdrawals w LEFT JOIN users u ON u.tg_user_id = w.tg_user_id
         WHERE w.tg_user_id = ? ORDER BY w.created_at DESC LIMIT 100`
      : `SELECT w.*, u.first_name AS user_name, u.username AS user_username
         FROM withdrawals w LEFT JOIN users u ON u.tg_user_id = w.tg_user_id
         ORDER BY w.created_at DESC LIMIT 150`;
    const stmt = tgUserId ? this.db.prepare(sql).bind(tgUserId) : this.db.prepare(sql);
    const { results } = await stmt.all<WithdrawalRecord>();
    return results;
  }

  async processWithdrawal(
    id: number,
    decision: WithdrawalStatus,
    txHash: string | null,
    adminNote: string | null
  ): Promise<WithdrawalRecord> {
    const row = await this.db
      .prepare(`SELECT * FROM withdrawals WHERE id = ? LIMIT 1`)
      .bind(id)
      .first<WithdrawalRecord>();
    if (!row) throw new Error('Withdrawal not found.');

    const upd = await this.db
      .prepare(
        `UPDATE withdrawals
           SET status = ?, tx_hash = ?, admin_note = ?, processed_at = datetime('now'), updated_at = datetime('now')
         WHERE id = ? AND status = 'pending'`
      )
      .bind(decision, txHash, adminNote, id)
      .run();
    if (!upd.meta.changes) throw new Error('Withdrawal has already been processed.');

    if (decision === 'rejected') {
      await this.adjustUserBalance(
        row.tg_user_id,
        row.amount_usdt,
        'withdraw_refund',
        `Withdrawal #${row.id} refunded`,
        'withdrawal',
        String(row.id)
      );
    }

    return (await this.db
      .prepare(`SELECT * FROM withdrawals WHERE id = ? LIMIT 1`)
      .bind(id)
      .first<WithdrawalRecord>()) as WithdrawalRecord;
  }

  async listTransactions(tgUserId: string, limit = 60): Promise<TransactionRecord[]> {
    const { results } = await this.db
      .prepare(
        `SELECT * FROM transactions WHERE tg_user_id = ? ORDER BY created_at DESC LIMIT ?`
      )
      .bind(tgUserId, limit)
      .all<TransactionRecord>();
    return results;
  }

  async getSettings(): Promise<SettingItem[]> {
    const { results } = await this.db
      .prepare(`SELECT * FROM settings ORDER BY key ASC`)
      .all<SettingItem>();
    return results;
  }

  async getSettingValue(key: string): Promise<string | null> {
    const row = await this.db
      .prepare(`SELECT value FROM settings WHERE key = ? LIMIT 1`)
      .bind(key)
      .first<{ value: string }>();
    return row?.value ?? null;
  }

  async upsertSetting(
    key: string,
    value: string,
    isSecret: boolean,
    updatedBy: string
  ): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO settings (key, value, is_secret, updated_by, updated_at)
         VALUES (?, ?, ?, ?, datetime('now'))
         ON CONFLICT(key) DO UPDATE SET
           value = excluded.value,
           is_secret = excluded.is_secret,
           updated_by = excluded.updated_by,
           updated_at = datetime('now')`
      )
      .bind(key, value, isSecret ? 1 : 0, updatedBy)
      .run();
  }

  async getPublicConfig(env: TaskBotEnv): Promise<AppConfigPublic> {
    const { results } = await this.db
      .prepare(`SELECT key, value FROM settings`)
      .all<{ key: string; value: string }>();
    const map = new Map<string, string>();
    for (const r of results) {
      map.set(r.key, r.value);
    }
    let adminClaimed = map.get('admin_claimed') === '1';
    if (!adminClaimed) {
      try {
        const existingAdmin = await this.db
          .prepare(`SELECT 1 AS ok FROM users WHERE role = 'admin' LIMIT 1`)
          .first<{ ok: number }>();
        adminClaimed = Boolean(existingAdmin?.ok);
      } catch {
        adminClaimed = false;
      }
    }
    return buildPublicConfigFromMap(map, env, adminClaimed).config;
  }

  async getAdminOverview(): Promise<AdminOverview> {
    const batch = await this.db.batch<{ results?: Record<string, unknown>[] }>([
      this.db.prepare(`SELECT COUNT(*) AS c FROM users`),
      this.db.prepare(
        `SELECT COUNT(*) AS c, COALESCE(SUM(remaining_slots * reward_usdt), 0) AS escrow
         FROM tasks WHERE status = 'active'`
      ),
      this.db.prepare(`SELECT COUNT(*) AS c FROM task_submissions WHERE status = 'pending'`),
      this.db.prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END), 0) AS pending_c,
           COALESCE(SUM(CASE WHEN status = 'confirmed' THEN amount_usdt ELSE 0 END), 0) AS total_usdt
         FROM deposits`
      ),
      this.db.prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END), 0) AS pending_c,
           COALESCE(SUM(CASE WHEN status = 'approved' THEN amount_usdt ELSE 0 END), 0) AS total_usdt
         FROM withdrawals`
      ),
    ]);

    const users = (batch[0]?.results?.[0] ?? {}) as { c?: number };
    const tasks = (batch[1]?.results?.[0] ?? {}) as { c?: number; escrow?: number };
    const submissions = (batch[2]?.results?.[0] ?? {}) as { c?: number };
    const deposits = (batch[3]?.results?.[0] ?? {}) as { pending_c?: number; total_usdt?: number };
    const withdrawals = (batch[4]?.results?.[0] ?? {}) as {
      pending_c?: number;
      total_usdt?: number;
    };

    return {
      total_users: Number(users.c ?? 0),
      active_tasks: Number(tasks.c ?? 0),
      pending_submissions: Number(submissions.c ?? 0),
      pending_withdrawals: Number(withdrawals.pending_c ?? 0),
      pending_deposits: Number(deposits.pending_c ?? 0),
      total_deposits_usdt: roundUsdt(Number(deposits.total_usdt ?? 0)),
      total_withdrawals_usdt: roundUsdt(Number(withdrawals.total_usdt ?? 0)),
      total_task_escrow_usdt: roundUsdt(Number(tasks.escrow ?? 0)),
    };
  }
}
