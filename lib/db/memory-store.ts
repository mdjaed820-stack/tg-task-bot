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
  CreateDepositInput,
  CreateTaskInput,
  CreateWithdrawalInput,
  GoogleProfileInput,
  TaskBotEnv,
  TaskBotRepository,
} from './types';

function nowSql(): string {
  return new Date().toISOString().replace('T', ' ').slice(0, 19);
}

interface MemoryState {
  nextUserId: number;
  nextTaskId: number;
  nextSubmissionId: number;
  nextDepositId: number;
  nextWithdrawalId: number;
  nextTxId: number;
  users: Map<string, UserRecord>;
  tasks: Map<number, TaskRecord>;
  submissions: Map<number, TaskSubmissionRecord>;
  deposits: Map<number, DepositRecord>;
  withdrawals: Map<number, WithdrawalRecord>;
  transactions: TransactionRecord[];
  usedBep20Txs: Set<string>;
  settings: Map<string, SettingItem>;
}

function createInitialState(): MemoryState {
  const ts = nowSql();
  const earlier = new Date(Date.now() - 1000 * 60 * 60 * 5).toISOString().replace('T', ' ').slice(0, 19);
  const yesterday = new Date(Date.now() - 1000 * 60 * 60 * 26).toISOString().replace('T', ' ').slice(0, 19);
  const twoDaysAgo = new Date(Date.now() - 1000 * 60 * 60 * 54).toISOString().replace('T', ' ').slice(0, 19);

  const users = new Map<string, UserRecord>();
  users.set('749201884', {
    id: 1,
    tg_user_id: '749201884',
    username: 'ariyan_dev',
    first_name: 'Ariyan',
    last_name: 'Rahman',
    photo_url: null,
    wallet_balance: 48.75,
    total_earned: 86.25,
    total_spent: 37.5,
    tasks_completed: 14,
    tasks_posted: 2,
    referred_by: null,
    referral_earnings: 6.4,
    referral_count: 3,
    is_banned: 0,
    last_seen_at: ts,
    created_at: twoDaysAgo,
    updated_at: ts,
  });
  users.set('518290341', {
    id: 2,
    tg_user_id: '518290341',
    username: 'nadia_k',
    first_name: 'Nadia',
    last_name: 'Karim',
    photo_url: null,
    wallet_balance: 124.5,
    total_earned: 42.0,
    total_spent: 95.0,
    tasks_completed: 9,
    tasks_posted: 4,
    referred_by: '749201884',
    referral_earnings: 2.1,
    referral_count: 1,
    is_banned: 0,
    last_seen_at: earlier,
    created_at: twoDaysAgo,
    updated_at: earlier,
  });
  users.set('904112783', {
    id: 3,
    tg_user_id: '904112783',
    username: 'tanvir_x',
    first_name: 'Tanvir',
    last_name: 'Hasan',
    photo_url: null,
    wallet_balance: 19.2,
    total_earned: 31.8,
    total_spent: 12.6,
    tasks_completed: 11,
    tasks_posted: 1,
    referred_by: '749201884',
    referral_earnings: 0,
    referral_count: 0,
    is_banned: 0,
    last_seen_at: yesterday,
    created_at: yesterday,
    updated_at: yesterday,
  });

  const tasks = new Map<number, TaskRecord>();
  const seedTasks: TaskRecord[] = [
    {
      id: 1,
      creator_tg_id: '518290341',
      title: 'Join Obsidian Alpha Signals Channel',
      description: 'Subscribe to our daily market briefing channel on Telegram and stay joined for 24 hours.',
      category: 'telegram_join',
      target_url: 'https://t.me/TaskBotAlphaDemo',
      proof_instructions: 'Submit your @username after joining the channel.',
      reward_usdt: 0.45,
      total_slots: 120,
      remaining_slots: 47,
      completed_slots: 73,
      budget_usdt: 54.0,
      auto_approve: 0,
      featured: 1,
      status: 'active',
      created_at: yesterday,
      updated_at: earlier,
    },
    {
      id: 2,
      creator_tg_id: '904112783',
      title: 'Read Cloud Edge Latency Guide',
      description: 'Open the benchmark post, scroll to the bottom, and note the final p95 latency figure.',
      category: 'visit_link',
      target_url: 'https://developers.cloudflare.com/workers/',
      proof_instructions: 'Paste the summary phrase from the guide footer.',
      reward_usdt: 0.35,
      total_slots: 80,
      remaining_slots: 34,
      completed_slots: 46,
      budget_usdt: 28.0,
      auto_approve: 1,
      featured: 1,
      status: 'active',
      created_at: yesterday,
      updated_at: earlier,
    },
    {
      id: 3,
      creator_tg_id: '518290341',
      title: 'Follow TakaPay Updates on X',
      description: 'Follow the official announcement feed and like the pinned release post.',
      category: 'follow_social',
      target_url: 'https://x.com/example_takapay',
      proof_instructions: 'Submit your X handle or reply link.',
      reward_usdt: 0.6,
      total_slots: 60,
      remaining_slots: 29,
      completed_slots: 31,
      budget_usdt: 36.0,
      auto_approve: 0,
      featured: 1,
      status: 'active',
      created_at: twoDaysAgo,
      updated_at: yesterday,
    },
    {
      id: 4,
      creator_tg_id: '749201884',
      title: 'Join Task Bot Community Group',
      description: 'Join our verified community hub and say hello with your favorite task type.',
      category: 'telegram_join',
      target_url: 'https://t.me/TaskBotCommunityDemo',
      proof_instructions: 'Share your Telegram @username used to join.',
      reward_usdt: 0.25,
      total_slots: 100,
      remaining_slots: 82,
      completed_slots: 18,
      budget_usdt: 25.0,
      auto_approve: 0,
      featured: 0,
      status: 'active',
      created_at: yesterday,
      updated_at: earlier,
    },
    {
      id: 5,
      creator_tg_id: '518290341',
      title: 'Test Mini App Referral Flow',
      description: 'Open the preview page, copy your referral link format, and verify dark mode rendering.',
      category: 'app_action',
      target_url: 'https://t.me/TaskBotApp',
      proof_instructions: 'Write a 1-sentence confirmation note from the screen.',
      reward_usdt: 0.85,
      total_slots: 40,
      remaining_slots: 16,
      completed_slots: 24,
      budget_usdt: 34.0,
      auto_approve: 0,
      featured: 0,
      status: 'active',
      created_at: earlier,
      updated_at: ts,
    },
    {
      id: 6,
      creator_tg_id: '749201884',
      title: 'Share Announcement in One Group',
      description: 'Forward our pinned mini app launch post to an active crypto or tech group.',
      category: 'other',
      target_url: 'https://t.me/TaskBotAnnouncementsDemo',
      proof_instructions: 'Paste the forwarded message link.',
      reward_usdt: 0.5,
      total_slots: 25,
      remaining_slots: 19,
      completed_slots: 6,
      budget_usdt: 12.5,
      auto_approve: 0,
      featured: 0,
      status: 'active',
      created_at: earlier,
      updated_at: ts,
    },
  ];
  for (const t of seedTasks) tasks.set(t.id, t);

  const submissions = new Map<number, TaskSubmissionRecord>();
  submissions.set(1, {
    id: 1,
    task_id: 4,
    worker_tg_id: '518290341',
    creator_tg_id: '749201884',
    proof_text: '@nadia_k — Joined and introduced myself in General.',
    proof_url: 'https://t.me/TaskBotCommunityDemo/412',
    reward_usdt: 0.25,
    status: 'pending',
    review_note: null,
    reviewed_at: null,
    created_at: earlier,
    updated_at: earlier,
  });
  submissions.set(2, {
    id: 2,
    task_id: 6,
    worker_tg_id: '904112783',
    creator_tg_id: '749201884',
    proof_text: 'Shared in @WorkersDevBuilders group.',
    proof_url: 'https://t.me/WorkersDevBuilders/981',
    reward_usdt: 0.5,
    status: 'pending',
    review_note: null,
    reviewed_at: null,
    created_at: ts,
    updated_at: ts,
  });

  const deposits = new Map<number, DepositRecord>();
  deposits.set(1, {
    id: 1,
    tg_user_id: '749201884',
    amount_usdt: 50.0,
    currency: 'USDT_BEP20',
    method: 'takapay_bep20',
    provider_payment_id: 'tp_live_89124a',
    checkout_url: null,
    deposit_address: '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
    tx_hash: '0x4a9e8f12c0b3417a55e11c8a91d20b6e33c1f40988ab712c9a12d5432e8f9a10',
    status: 'confirmed',
    meta_json: null,
    confirmed_at: twoDaysAgo,
    created_at: twoDaysAgo,
    updated_at: twoDaysAgo,
  });

  const withdrawals = new Map<number, WithdrawalRecord>();
  withdrawals.set(1, {
    id: 1,
    tg_user_id: '518290341',
    amount_usdt: 15.0,
    fee_usdt: 0.3,
    net_amount_usdt: 14.7,
    bep20_address: '0x3a8F12b90c6e5D418A2B7cE9F0112aC44B7d9021',
    tx_hash: null,
    status: 'pending',
    admin_note: null,
    processed_at: null,
    created_at: earlier,
    updated_at: earlier,
  });
  withdrawals.set(2, {
    id: 2,
    tg_user_id: '749201884',
    amount_usdt: 20.0,
    fee_usdt: 0.4,
    net_amount_usdt: 19.6,
    bep20_address: '0x94D281e54F1c9920B7a2A11d6E5C0a908F11b320',
    tx_hash: '0x8b11e409c3a7129f66d08e2c5a1f3b8970c21d4e5f6a7b8c9d0e1f2a3b4c5d6e',
    status: 'approved',
    admin_note: 'Paid via BNB Smart Chain',
    processed_at: yesterday,
    created_at: yesterday,
    updated_at: yesterday,
  });

  const transactions: TransactionRecord[] = [
    {
      id: 4,
      tg_user_id: '749201884',
      type: 'referral_bonus',
      direction: 'credit',
      amount_usdt: 2.1,
      balance_after: 48.75,
      reference_type: 'user',
      reference_id: '518290341',
      description: 'Referral bonus (5%) from @nadia_k task earnings',
      created_at: earlier,
    },
    {
      id: 3,
      tg_user_id: '749201884',
      type: 'task_escrow',
      direction: 'debit',
      amount_usdt: 12.5,
      balance_after: 46.65,
      reference_type: 'task',
      reference_id: '6',
      description: 'Escrow funded: Share Announcement in One Group (25 slots)',
      created_at: earlier,
    },
    {
      id: 2,
      tg_user_id: '749201884',
      type: 'task_reward',
      direction: 'credit',
      amount_usdt: 9.15,
      balance_after: 59.15,
      reference_type: 'submission',
      reference_id: 'batch',
      description: 'Approved task payouts settled',
      created_at: yesterday,
    },
    {
      id: 1,
      tg_user_id: '749201884',
      type: 'deposit',
      direction: 'credit',
      amount_usdt: 50.0,
      balance_after: 50.0,
      reference_type: 'deposit',
      reference_id: '1',
      description: 'USDT (BEP20) deposit confirmed via TakaPay',
      created_at: twoDaysAgo,
    },
  ];

  const settings = new Map<string, SettingItem>();
  const defaultSettings: Array<[string, string, number]> = [
    ['min_deposit_usdt', '5', 0],
    ['min_withdraw_usdt', '5', 0],
    ['withdraw_fee_percent', '2', 0],
    ['referral_bonus_percent', '5', 0],
    ['platform_fee_percent', '0', 0],
    ['support_handle', 'TaskBotSupport', 0],
    ['bot_username', 'TaskBotApp', 0],
    ['bep20_deposit_address', '0x71C7656EC7ab88b098defB751B7401B5f6d8976F', 0],
    ['payment_gateway_url', '', 0],
    ['payment_gateway_api_key', '', 1],
    ['bot_token', '', 1],
    ['site_url', '', 0],
    ['site_name', 'Task Bot', 0],
    ['site_tagline', 'Instant micro-tasks and USDT rewards', 0],
    ['site_logo_url', '', 0],
    ['site_favicon_url', '', 0],
    ['google_login_enabled', 'true', 0],
    ['google_client_id', '', 0],
    ['google_client_secret', '', 1],
  ];
  for (const [key, value, is_secret] of defaultSettings) {
    settings.set(key, { key, value, is_secret, updated_by: 'system', updated_at: ts });
  }

  return {
    nextUserId: 4,
    nextTaskId: 7,
    nextSubmissionId: 3,
    nextDepositId: 2,
    nextWithdrawalId: 3,
    nextTxId: 5,
    users,
    tasks,
    submissions,
    deposits,
    withdrawals,
    transactions,
    usedBep20Txs: new Set(['0x4a9e8f12c0b3417a55e11c8a91d20b6e33c1f40988ab712c9a12d5432e8f9a10']),
    settings,
  };
}

const globalForTaskBot = globalThis as unknown as { __taskBotMemoryState?: MemoryState };

function getState(): MemoryState {
  if (!globalForTaskBot.__taskBotMemoryState) {
    globalForTaskBot.__taskBotMemoryState = createInitialState();
  }
  return globalForTaskBot.__taskBotMemoryState;
}

export class MemoryTaskBotRepository implements TaskBotRepository {
  private pushTx(
    state: MemoryState,
    tgUserId: string,
    type: TransactionType,
    direction: 'credit' | 'debit',
    amountUsdt: number,
    balanceAfter: number,
    description: string,
    refType?: string,
    refId?: string
  ) {
    state.transactions.unshift({
      id: state.nextTxId++,
      tg_user_id: tgUserId,
      type,
      direction,
      amount_usdt: roundUsdt(amountUsdt),
      balance_after: roundUsdt(balanceAfter),
      reference_type: refType ?? null,
      reference_id: refId ?? null,
      description,
      created_at: nowSql(),
    });
  }

  async upsertUser(authUser: TelegramAuthUser): Promise<UserRecord> {
    const state = getState();
    const existing = state.users.get(authUser.tg_user_id);
    const ts = nowSql();
    if (existing) {
      existing.username = authUser.username ?? existing.username;
      existing.first_name = authUser.first_name || existing.first_name;
      existing.last_name = authUser.last_name ?? existing.last_name;
      existing.photo_url = authUser.photo_url ?? existing.photo_url;
      existing.last_seen_at = ts;
      existing.updated_at = ts;
      return { ...existing };
    }

    const referredBy =
      authUser.start_param &&
      authUser.start_param !== authUser.tg_user_id &&
      state.users.has(authUser.start_param)
        ? authUser.start_param
        : null;

    const record: UserRecord = {
      id: state.nextUserId++,
      tg_user_id: authUser.tg_user_id,
      username: authUser.username,
      first_name: authUser.first_name,
      last_name: authUser.last_name,
      photo_url: authUser.photo_url,
      wallet_balance: 0,
      total_earned: 0,
      total_spent: 0,
      tasks_completed: 0,
      tasks_posted: 0,
      referred_by: referredBy,
      referral_earnings: 0,
      referral_count: 0,
      is_banned: 0,
      last_seen_at: ts,
      created_at: ts,
      updated_at: ts,
    };
    state.users.set(record.tg_user_id, record);
    if (referredBy) {
      const refUser = state.users.get(referredBy);
      if (refUser) refUser.referral_count += 1;
    }
    return { ...record };
  }

  async upsertGoogleUser(profile: GoogleProfileInput): Promise<UserRecord> {
    const state = getState();
    const emailNorm = profile.email.trim().toLowerCase();
    const ts = nowSql();

    for (const existing of state.users.values()) {
      if (
        existing.google_id === profile.google_id ||
        (existing.email && existing.email.toLowerCase() === emailNorm)
      ) {
        existing.google_id = profile.google_id;
        existing.email = emailNorm;
        existing.first_name = profile.first_name || existing.first_name;
        existing.last_name = profile.last_name ?? existing.last_name;
        existing.photo_url = profile.photo_url ?? existing.photo_url;
        existing.last_seen_at = ts;
        existing.updated_at = ts;
        return { ...existing };
      }
    }

    const accountId = `g_${profile.google_id.replace(/[^a-zA-Z0-9]/g, '').slice(0, 24)}`;
    const handle = emailNorm.split('@')[0]?.replace(/[^a-z0-9_]/gi, '').slice(0, 32) || null;
    const record: UserRecord = {
      id: state.nextUserId++,
      tg_user_id: accountId,
      username: handle,
      first_name: profile.first_name || 'Member',
      last_name: profile.last_name,
      photo_url: profile.photo_url,
      wallet_balance: 0,
      total_earned: 0,
      total_spent: 0,
      tasks_completed: 0,
      tasks_posted: 0,
      referred_by: null,
      referral_earnings: 0,
      referral_count: 0,
      is_banned: 0,
      email: emailNorm,
      google_id: profile.google_id,
      auth_provider: 'google',
      last_seen_at: ts,
      created_at: ts,
      updated_at: ts,
    };
    state.users.set(record.tg_user_id, record);
    return { ...record };
  }

  async getUserByTgId(tgUserId: string): Promise<UserRecord | null> {
    const u = getState().users.get(tgUserId);
    return u ? { ...u } : null;
  }

  async listUsers(search?: string, limit = 100): Promise<UserRecord[]> {
    const q = (search || '').trim().toLowerCase();
    return Array.from(getState().users.values())
      .filter((u) => {
        if (!q) return true;
        return (
          u.tg_user_id.includes(q) ||
          u.first_name.toLowerCase().includes(q) ||
          (u.username || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, limit)
      .map((u) => ({ ...u }));
  }

  async getReferrals(tgUserId: string): Promise<UserRecord[]> {
    return Array.from(getState().users.values())
      .filter((u) => u.referred_by === tgUserId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((u) => ({ ...u }));
  }

  async adjustUserBalance(
    tgUserId: string,
    deltaUsdt: number,
    type: TransactionType,
    description: string,
    refType?: string,
    refId?: string
  ): Promise<UserRecord> {
    const state = getState();
    const user = state.users.get(tgUserId);
    if (!user) throw new Error('User not found.');
    const nextBalance = roundUsdt(user.wallet_balance + deltaUsdt);
    if (nextBalance < 0) throw new Error('Insufficient wallet balance.');
    user.wallet_balance = nextBalance;
    if (type === 'task_reward') {
      user.total_earned = roundUsdt(user.total_earned + deltaUsdt);
      user.tasks_completed += 1;
    } else if (type === 'referral_bonus') {
      user.total_earned = roundUsdt(user.total_earned + deltaUsdt);
      user.referral_earnings = roundUsdt(user.referral_earnings + deltaUsdt);
    } else if (type === 'task_escrow') {
      user.total_spent = roundUsdt(user.total_spent + Math.abs(deltaUsdt));
    } else if (type === 'task_refund') {
      user.total_spent = Math.max(0, roundUsdt(user.total_spent - deltaUsdt));
    }
    user.updated_at = nowSql();
    this.pushTx(
      state,
      tgUserId,
      type,
      deltaUsdt >= 0 ? 'credit' : 'debit',
      Math.abs(deltaUsdt),
      nextBalance,
      description,
      refType,
      refId
    );
    return { ...user };
  }

  async setUserBan(tgUserId: string, banned: boolean): Promise<UserRecord | null> {
    const user = getState().users.get(tgUserId);
    if (!user) return null;
    user.is_banned = banned ? 1 : 0;
    user.updated_at = nowSql();
    return { ...user };
  }

  private hydrateTask(state: MemoryState, t: TaskRecord, viewerTgId?: string): TaskRecord {
    const creator = state.users.get(t.creator_tg_id);
    let mySubmissionStatus: SubmissionStatus | null = null;
    let pendingSubmissions = 0;
    for (const s of state.submissions.values()) {
      if (s.task_id === t.id) {
        if (s.status === 'pending') pendingSubmissions += 1;
        if (viewerTgId && s.worker_tg_id === viewerTgId) {
          mySubmissionStatus = s.status;
        }
      }
    }
    return {
      ...t,
      creator_name: creator?.first_name ?? 'Creator',
      creator_username: creator?.username ?? null,
      my_submission_status: mySubmissionStatus,
      pending_submissions: pendingSubmissions,
    };
  }

  async listAvailableTasks(viewerTgId: string, category?: string): Promise<TaskRecord[]> {
    const state = getState();
    return Array.from(state.tasks.values())
      .filter((t) => t.status === 'active' && t.remaining_slots > 0)
      .filter((t) => (!category || category === 'all' ? true : t.category === category))
      .sort((a, b) => {
        if (b.featured !== a.featured) return b.featured - a.featured;
        return b.created_at.localeCompare(a.created_at);
      })
      .map((t) => this.hydrateTask(state, t, viewerTgId));
  }

  async listMyPostedTasks(creatorTgId: string): Promise<TaskRecord[]> {
    const state = getState();
    return Array.from(state.tasks.values())
      .filter((t) => t.creator_tg_id === creatorTgId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((t) => this.hydrateTask(state, t, creatorTgId));
  }

  async listAllTasks(): Promise<TaskRecord[]> {
    const state = getState();
    return Array.from(state.tasks.values())
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((t) => this.hydrateTask(state, t));
  }

  async getTaskById(id: number): Promise<TaskRecord | null> {
    const state = getState();
    const t = state.tasks.get(id);
    return t ? this.hydrateTask(state, t) : null;
  }

  async createTask(input: CreateTaskInput, feePercent: number): Promise<TaskRecord> {
    const state = getState();
    const creator = state.users.get(input.creator_tg_id);
    if (!creator) throw new Error('Account not found.');

    const baseCost = roundUsdt(input.reward_usdt * input.total_slots);
    const fee = roundUsdt((baseCost * Math.max(0, feePercent)) / 100);
    const totalCost = roundUsdt(baseCost + fee);
    if (creator.wallet_balance < totalCost) {
      throw new Error(`Insufficient balance. Need ${totalCost.toFixed(2)} USDT.`);
    }

    const ts = nowSql();
    const id = state.nextTaskId++;
    const task: TaskRecord = {
      id,
      creator_tg_id: input.creator_tg_id,
      title: input.title,
      description: input.description,
      category: input.category,
      target_url: input.target_url,
      proof_instructions: input.proof_instructions,
      reward_usdt: roundUsdt(input.reward_usdt),
      total_slots: input.total_slots,
      remaining_slots: input.total_slots,
      completed_slots: 0,
      budget_usdt: baseCost,
      auto_approve: input.auto_approve ? 1 : 0,
      featured: 0,
      status: 'active',
      created_at: ts,
      updated_at: ts,
    };

    creator.wallet_balance = roundUsdt(creator.wallet_balance - totalCost);
    creator.total_spent = roundUsdt(creator.total_spent + totalCost);
    creator.tasks_posted += 1;
    creator.updated_at = ts;
    state.tasks.set(id, task);

    this.pushTx(
      state,
      creator.tg_user_id,
      'task_escrow',
      'debit',
      totalCost,
      creator.wallet_balance,
      `Task funded: ${task.title} (${task.total_slots} slots)`,
      'task',
      String(id)
    );

    return this.hydrateTask(state, task, creator.tg_user_id);
  }

  async updateTask(
    id: number,
    patch: Partial<Pick<TaskRecord, 'status' | 'featured' | 'title' | 'reward_usdt'>>
  ): Promise<TaskRecord | null> {
    const state = getState();
    const task = state.tasks.get(id);
    if (!task) return null;
    if (patch.status) task.status = patch.status;
    if (patch.featured !== undefined) task.featured = patch.featured;
    if (patch.title) task.title = patch.title;
    if (patch.reward_usdt && patch.reward_usdt > 0) task.reward_usdt = roundUsdt(patch.reward_usdt);
    task.updated_at = nowSql();
    return this.hydrateTask(state, task);
  }

  async deleteTaskAndRefund(
    id: number,
    actorTgId: string,
    isAdmin: boolean
  ): Promise<{ refunded: number }> {
    const state = getState();
    const task = state.tasks.get(id);
    if (!task) throw new Error('Task not found.');
    if (!isAdmin && task.creator_tg_id !== actorTgId) throw new Error('Not authorized.');
    if (task.status === 'cancelled') return { refunded: 0 };

    const refund = roundUsdt(task.remaining_slots * task.reward_usdt);
    task.status = 'cancelled';
    task.remaining_slots = 0;
    task.updated_at = nowSql();
    if (refund > 0) {
      await this.adjustUserBalance(
        task.creator_tg_id,
        refund,
        'task_refund',
        `Refunded remaining slots for "${task.title}"`,
        'task',
        String(id)
      );
    }
    return { refunded: refund };
  }

  private hydrateSubmission(state: MemoryState, s: TaskSubmissionRecord): TaskSubmissionRecord {
    const task = state.tasks.get(s.task_id);
    const worker = state.users.get(s.worker_tg_id);
    return {
      ...s,
      task_title: task?.title ?? `Task #${s.task_id}`,
      task_category: task?.category,
      worker_name: worker?.first_name ?? 'Member',
      worker_username: worker?.username ?? null,
    };
  }

  async submitTaskProof(
    taskId: number,
    workerTgId: string,
    proofText: string,
    proofUrl: string | null,
    referralBonusPercent: number
  ): Promise<TaskSubmissionRecord> {
    const state = getState();
    const task = state.tasks.get(taskId);
    if (!task || task.status !== 'active') throw new Error('Task is no longer active.');
    if (task.creator_tg_id === workerTgId) throw new Error('You cannot complete your own task.');
    if (task.remaining_slots <= 0) throw new Error('All slots for this task are filled.');

    for (const existing of state.submissions.values()) {
      if (existing.task_id === taskId && existing.worker_tg_id === workerTgId) {
        throw new Error('You already submitted proof for this task.');
      }
    }

    const ts = nowSql();
    const id = state.nextSubmissionId++;
    const sub: TaskSubmissionRecord = {
      id,
      task_id: taskId,
      worker_tg_id: workerTgId,
      creator_tg_id: task.creator_tg_id,
      proof_text: proofText,
      proof_url: proofUrl,
      reward_usdt: task.reward_usdt,
      status: 'pending',
      review_note: null,
      reviewed_at: null,
      created_at: ts,
      updated_at: ts,
    };
    state.submissions.set(id, sub);
    task.remaining_slots = Math.max(0, task.remaining_slots - 1);
    task.updated_at = ts;

    if (task.auto_approve === 1) {
      return this.reviewSubmission(id, task.creator_tg_id, true, 'approved', 'Auto-approved', referralBonusPercent);
    }

    return this.hydrateSubmission(state, sub);
  }

  async listSubmissionsForCreator(
    creatorTgId: string,
    status?: SubmissionStatus
  ): Promise<TaskSubmissionRecord[]> {
    const state = getState();
    return Array.from(state.submissions.values())
      .filter((s) => s.creator_tg_id === creatorTgId)
      .filter((s) => (status ? s.status === status : true))
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((s) => this.hydrateSubmission(state, s));
  }

  async listSubmissionsForWorker(workerTgId: string): Promise<TaskSubmissionRecord[]> {
    const state = getState();
    return Array.from(state.submissions.values())
      .filter((s) => s.worker_tg_id === workerTgId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((s) => this.hydrateSubmission(state, s));
  }

  async reviewSubmission(
    submissionId: number,
    actorTgId: string,
    isAdmin: boolean,
    decision: 'approved' | 'rejected',
    note: string | null,
    referralBonusPercent: number
  ): Promise<TaskSubmissionRecord> {
    const state = getState();
    const sub = state.submissions.get(submissionId);
    if (!sub) throw new Error('Submission not found.');
    if (!isAdmin && sub.creator_tg_id !== actorTgId) throw new Error('Not authorized to review this proof.');
    if (sub.status !== 'pending') throw new Error('This submission has already been reviewed.');

    const task = state.tasks.get(sub.task_id);
    const ts = nowSql();
    sub.status = decision;
    sub.review_note = note;
    sub.reviewed_at = ts;
    sub.updated_at = ts;

    if (decision === 'approved') {
      if (task) {
        task.completed_slots += 1;
        if (task.remaining_slots === 0 && task.completed_slots >= task.total_slots) {
          task.status = 'completed';
        }
        task.updated_at = ts;
      }
      await this.adjustUserBalance(
        sub.worker_tg_id,
        sub.reward_usdt,
        'task_reward',
        `Task reward: ${task?.title ?? `#${sub.task_id}`}`,
        'submission',
        String(sub.id)
      );

      const worker = state.users.get(sub.worker_tg_id);
      if (worker?.referred_by && referralBonusPercent > 0) {
        const bonus = roundUsdt((sub.reward_usdt * referralBonusPercent) / 100);
        if (bonus >= 0.01 && state.users.has(worker.referred_by)) {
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
      task.remaining_slots += 1;
      if (task.status === 'completed') task.status = 'active';
      task.updated_at = ts;
    }

    return this.hydrateSubmission(state, sub);
  }

  async createDeposit(input: CreateDepositInput): Promise<DepositRecord> {
    const state = getState();
    const ts = nowSql();
    const id = state.nextDepositId++;
    const deposit: DepositRecord = {
      id,
      tg_user_id: input.tg_user_id,
      amount_usdt: roundUsdt(input.amount_usdt),
      currency: 'USDT_BEP20',
      method: input.method,
      provider_payment_id: input.provider_payment_id ?? null,
      checkout_url: input.checkout_url ?? null,
      deposit_address: input.deposit_address ?? null,
      tx_hash: input.tx_hash ?? null,
      status: input.status ?? 'pending',
      meta_json: input.meta_json ?? null,
      confirmed_at: input.status === 'confirmed' ? ts : null,
      created_at: ts,
      updated_at: ts,
    };
    state.deposits.set(id, deposit);
    return { ...deposit };
  }

  async listDeposits(tgUserId?: string): Promise<DepositRecord[]> {
    const state = getState();
    return Array.from(state.deposits.values())
      .filter((d) => (tgUserId ? d.tg_user_id === tgUserId : true))
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((d) => {
        const u = state.users.get(d.tg_user_id);
        return { ...d, user_name: u?.first_name ?? 'User', user_username: u?.username ?? null };
      });
  }

  async isTxHashUsed(txHash: string): Promise<boolean> {
    return getState().usedBep20Txs.has(txHash.trim().toLowerCase());
  }

  async confirmDepositByTxHash(
    tgUserId: string,
    txHash: string,
    amountUsdt: number,
    depositAddress: string | null
  ): Promise<DepositRecord> {
    const state = getState();
    const normalized = txHash.trim().toLowerCase();
    if (state.usedBep20Txs.has(normalized)) {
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
    state.usedBep20Txs.add(normalized);
    return deposit;
  }

  async confirmDepositById(id: number, txHash?: string | null): Promise<DepositRecord | null> {
    const state = getState();
    const deposit = state.deposits.get(id);
    if (!deposit) return null;
    if (deposit.status === 'confirmed') return { ...deposit };
    const ts = nowSql();
    deposit.status = 'confirmed';
    deposit.confirmed_at = ts;
    deposit.updated_at = ts;
    if (txHash) {
      const normalized = txHash.trim().toLowerCase();
      deposit.tx_hash = normalized;
      state.usedBep20Txs.add(normalized);
    }
    await this.adjustUserBalance(
      deposit.tg_user_id,
      deposit.amount_usdt,
      'deposit',
      `USDT (BEP20) deposit confirmed`,
      'deposit',
      String(deposit.id)
    );
    return { ...deposit };
  }

  async markDepositFailed(id: number): Promise<DepositRecord | null> {
    const state = getState();
    const deposit = state.deposits.get(id);
    if (!deposit || deposit.status === 'confirmed') return deposit ? { ...deposit } : null;
    deposit.status = 'failed';
    deposit.updated_at = nowSql();
    return { ...deposit };
  }

  async createWithdrawal(input: CreateWithdrawalInput): Promise<WithdrawalRecord> {
    const state = getState();
    const user = state.users.get(input.tg_user_id);
    if (!user) throw new Error('Account not found.');
    if (user.wallet_balance < input.amount_usdt) {
      throw new Error('Insufficient wallet balance for this withdrawal.');
    }

    const ts = nowSql();
    const id = state.nextWithdrawalId++;
    const row: WithdrawalRecord = {
      id,
      tg_user_id: input.tg_user_id,
      amount_usdt: roundUsdt(input.amount_usdt),
      fee_usdt: roundUsdt(input.fee_usdt),
      net_amount_usdt: roundUsdt(input.net_amount_usdt),
      bep20_address: input.bep20_address.trim(),
      tx_hash: null,
      status: 'pending',
      admin_note: null,
      processed_at: null,
      created_at: ts,
      updated_at: ts,
    };

    user.wallet_balance = roundUsdt(user.wallet_balance - row.amount_usdt);
    user.updated_at = ts;
    state.withdrawals.set(id, row);

    this.pushTx(
      state,
      user.tg_user_id,
      'withdraw_hold',
      'debit',
      row.amount_usdt,
      user.wallet_balance,
      `Withdrawal requested to ${row.bep20_address.slice(0, 8)}…${row.bep20_address.slice(-4)}`,
      'withdrawal',
      String(id)
    );
    return { ...row };
  }

  async listWithdrawals(tgUserId?: string): Promise<WithdrawalRecord[]> {
    const state = getState();
    return Array.from(state.withdrawals.values())
      .filter((w) => (tgUserId ? w.tg_user_id === tgUserId : true))
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((w) => {
        const u = state.users.get(w.tg_user_id);
        return { ...w, user_name: u?.first_name ?? 'User', user_username: u?.username ?? null };
      });
  }

  async processWithdrawal(
    id: number,
    decision: WithdrawalStatus,
    txHash: string | null,
    adminNote: string | null
  ): Promise<WithdrawalRecord> {
    const state = getState();
    const row = state.withdrawals.get(id);
    if (!row) throw new Error('Withdrawal not found.');
    if (row.status !== 'pending') throw new Error('Withdrawal has already been processed.');

    const ts = nowSql();
    row.status = decision;
    row.tx_hash = txHash;
    row.admin_note = adminNote;
    row.processed_at = ts;
    row.updated_at = ts;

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

    return { ...row };
  }

  async listTransactions(tgUserId: string, limit = 60): Promise<TransactionRecord[]> {
    return getState()
      .transactions.filter((tx) => tx.tg_user_id === tgUserId)
      .slice(0, limit)
      .map((tx) => ({ ...tx }));
  }

  async getSettings(): Promise<SettingItem[]> {
    return Array.from(getState().settings.values()).map((s) => ({ ...s }));
  }

  async getSettingValue(key: string): Promise<string | null> {
    return getState().settings.get(key)?.value ?? null;
  }

  async upsertSetting(
    key: string,
    value: string,
    isSecret: boolean,
    updatedBy: string
  ): Promise<void> {
    getState().settings.set(key, {
      key,
      value,
      is_secret: isSecret ? 1 : 0,
      updated_by: updatedBy,
      updated_at: nowSql(),
    });
  }

  async getPublicConfig(env: TaskBotEnv): Promise<AppConfigPublic> {
    const getNum = async (key: string, fallback: number) => {
      const val = await this.getSettingValue(key);
      const parsed = val !== null ? Number(val) : NaN;
      return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
    };
    const gwUrl = (await this.getSettingValue('payment_gateway_url')) || env.PAYMENT_GATEWAY_URL || '';
    const gwKey =
      (await this.getSettingValue('payment_gateway_api_key')) || env.PAYMENT_GATEWAY_API_KEY || '';
    const depositAddr =
      (await this.getSettingValue('bep20_deposit_address')) || env.BEP20_DEPOSIT_ADDRESS || '';
    const botUsername =
      (await this.getSettingValue('bot_username')) ||
      env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME ||
      'TaskBotApp';
    const supportHandle =
      (await this.getSettingValue('support_handle')) || env.SUPPORT_TG_HANDLE || 'TaskBotSupport';
    const siteName = (await this.getSettingValue('site_name')) || 'Task Bot';
    const siteTagline =
      (await this.getSettingValue('site_tagline')) || 'Instant micro-tasks and USDT rewards';
    const siteLogoUrl = (await this.getSettingValue('site_logo_url')) || '';
    const siteFaviconUrl = (await this.getSettingValue('site_favicon_url')) || '';
    const siteUrl = (await this.getSettingValue('site_url')) || '';
    const googleEnabledRaw = (await this.getSettingValue('google_login_enabled')) || 'false';
    const googleClientId =
      (await this.getSettingValue('google_client_id')) || env.GOOGLE_CLIENT_ID || '';
    const googleClientSecret =
      (await this.getSettingValue('google_client_secret')) || env.GOOGLE_CLIENT_SECRET || '';

    return {
      min_deposit_usdt: await getNum('min_deposit_usdt', 5),
      min_withdraw_usdt: await getNum('min_withdraw_usdt', 5),
      withdraw_fee_percent: await getNum('withdraw_fee_percent', 2),
      referral_bonus_percent: await getNum('referral_bonus_percent', 5),
      platform_fee_percent: await getNum('platform_fee_percent', 0),
      support_handle: supportHandle,
      bot_username: botUsername,
      bep20_deposit_address: depositAddr,
      takapay_configured: Boolean(gwUrl.trim() && gwKey.trim()),
      site_name: siteName,
      site_tagline: siteTagline,
      site_logo_url: siteLogoUrl,
      site_favicon_url: siteFaviconUrl,
      site_url: siteUrl,
      google_login_enabled: googleEnabledRaw === 'true',
      google_configured: Boolean(googleClientId.trim() && googleClientSecret.trim()),
    };
  }

  async getAdminOverview(): Promise<AdminOverview> {
    const state = getState();
    let activeTasks = 0;
    let totalTaskEscrow = 0;
    for (const t of state.tasks.values()) {
      if (t.status === 'active') {
        activeTasks += 1;
        totalTaskEscrow += t.remaining_slots * t.reward_usdt;
      }
    }
    let pendingDeposits = 0;
    let totalDeposits = 0;
    for (const d of state.deposits.values()) {
      if (d.status === 'pending') pendingDeposits += 1;
      if (d.status === 'confirmed') totalDeposits += d.amount_usdt;
    }
    let pendingWithdrawals = 0;
    let totalWithdrawals = 0;
    for (const w of state.withdrawals.values()) {
      if (w.status === 'pending') pendingWithdrawals += 1;
      if (w.status === 'approved') totalWithdrawals += w.amount_usdt;
    }

    return {
      total_users: state.users.size,
      active_tasks: activeTasks,
      pending_withdrawals: pendingWithdrawals,
      pending_deposits: pendingDeposits,
      total_deposits_usdt: roundUsdt(totalDeposits),
      total_withdrawals_usdt: roundUsdt(totalWithdrawals),
      total_task_escrow_usdt: roundUsdt(totalTaskEscrow),
    };
  }
}
