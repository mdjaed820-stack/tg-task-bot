import type {
  AdminOverview,
  AppConfigPublic,
  DepositMethod,
  DepositRecord,
  DepositStatus,
  SettingItem,
  SubmissionStatus,
  TaskCategory,
  TaskRecord,
  TaskStatus,
  TaskSubmissionRecord,
  TaskVerificationType,
  TransactionRecord,
  TransactionType,
  UserRecord,
  WithdrawalRecord,
  WithdrawalStatus,
} from '../types';
import type { TelegramAuthUser } from '../telegram-auth';

// Minimal Cloudflare D1 interface (avoids external type dependency conflicts)
export interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ success: boolean; meta: { last_row_id?: number; changes?: number } }>;
}

export interface D1DatabaseLike {
  prepare(query: string): D1PreparedStatementLike;
  batch<T = unknown>(statements: D1PreparedStatementLike[]): Promise<T[]>;
  exec?(query: string): Promise<unknown>;
}

export interface R2ObjectBodyLike {
  body: ReadableStream | null;
  httpMetadata?: { contentType?: string };
}

export interface R2BucketLike {
  put(
    key: string,
    value: ArrayBuffer | Uint8Array | string,
    options?: { httpMetadata?: { contentType?: string } }
  ): Promise<unknown>;
  get(key: string): Promise<R2ObjectBodyLike | null>;
  delete(key: string): Promise<void>;
}

export interface TaskBotEnv {
  DB?: D1DatabaseLike;
  MEDIA_BUCKET?: R2BucketLike;
  R2_MEDIA_PREFIX?: string;
  R2_PUBLIC_BASE_URL?: string;
  APP_URL?: string;
  TELEGRAM_BOT_TOKEN?: string;
  BOT_TOKEN?: string;
  ADMIN_TG_IDS?: string;
  ADMIN_PASSWORD?: string;
  TAKAPULSE_BASE_URL?: string;
  TAKAPULSE_BRAND_KEY?: string;
  PAYMENT_GATEWAY_URL?: string;
  PAYMENT_GATEWAY_API_KEY?: string;
  BEP20_DEPOSIT_ADDRESS?: string;
  NEXT_PUBLIC_TELEGRAM_BOT_USERNAME?: string;
  SUPPORT_TG_HANDLE?: string;
  NODE_ENV?: string;
  APP_VERSION?: string;
  PACKAGE_SLUG?: string;
  MASTER_PANEL_URL?: string;
  DEPLOYMENT_UPDATE_TOKEN?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  SETTINGS_ENCRYPTION_KEY?: string;
  SESSION_SECRET?: string;
}

export interface GoogleProfileInput {
  google_id: string;
  email: string;
  first_name: string;
  last_name: string | null;
  photo_url: string | null;
}

export interface CreateTaskInput {
  creator_tg_id: string;
  title: string;
  description: string;
  category: TaskCategory;
  task_type: TaskVerificationType;
  chat_id?: string | null;
  target_url: string;
  proof_instructions: string;
  reward_usdt: number;
  total_slots: number;
  auto_approve: boolean;
  skip_balance_debit?: boolean;
  featured?: boolean;
}

export interface UpdateTaskPatch {
  status?: TaskStatus;
  featured?: number;
  title?: string;
  description?: string;
  category?: TaskCategory;
  task_type?: TaskVerificationType;
  chat_id?: string | null;
  target_url?: string;
  proof_instructions?: string;
  reward_usdt?: number;
  total_slots?: number;
  remaining_slots?: number;
}

export interface CreateDepositInput {
  tg_user_id: string;
  amount_usdt: number;
  method: DepositMethod;
  provider_payment_id?: string | null;
  checkout_url?: string | null;
  deposit_address?: string | null;
  tx_hash?: string | null;
  status?: DepositStatus;
  meta_json?: string | null;
}

export interface CreateWithdrawalInput {
  tg_user_id: string;
  amount_usdt: number;
  fee_usdt: number;
  net_amount_usdt: number;
  bep20_address: string;
}

export interface ClaimAdminResult {
  claimed: boolean;
  admin_id?: string;
  user?: UserRecord;
}

export interface BootstrapData {
  user: UserRecord | null;
  tasks: TaskRecord[];
  config: AppConfigPublic;
  admin_claimed: boolean;
  bot_configured: boolean;
}

export interface TaskBotRepository {
  // Users
  upsertUser(authUser: TelegramAuthUser): Promise<UserRecord>;
  upsertGoogleUser(profile: GoogleProfileInput): Promise<UserRecord>;
  getUserByTgId(tgUserId: string): Promise<UserRecord | null>;
  listUsers(search?: string, limit?: number): Promise<UserRecord[]>;
  getReferrals(tgUserId: string): Promise<UserRecord[]>;
  adjustUserBalance(
    tgUserId: string,
    deltaUsdt: number,
    type: TransactionType,
    description: string,
    refType?: string,
    refId?: string
  ): Promise<UserRecord>;
  setUserBan(tgUserId: string, banned: boolean): Promise<UserRecord | null>;

  // One-time Admin Claim
  isAdminClaimed(): Promise<boolean>;
  claimAdmin(actor: TelegramAuthUser): Promise<ClaimAdminResult>;

  // Fast batched initial load
  getBootstrapData(env: TaskBotEnv, viewerTgId: string | null, category?: string): Promise<BootstrapData>;

  // Tasks
  listAvailableTasks(viewerTgId: string | null, category?: string): Promise<TaskRecord[]>;
  listPublicTasks(category?: string): Promise<TaskRecord[]>;
  listMyPostedTasks(creatorTgId: string): Promise<TaskRecord[]>;
  listAllTasks(): Promise<TaskRecord[]>;
  getTaskById(id: number): Promise<TaskRecord | null>;
  createTask(input: CreateTaskInput, feePercent: number): Promise<TaskRecord>;
  updateTask(id: number, patch: UpdateTaskPatch): Promise<TaskRecord | null>;
  deleteTaskAndRefund(id: number, actorTgId: string, isAdmin: boolean): Promise<{ refunded: number }>;

  // Submissions & Verification
  submitTaskProof(
    taskId: number,
    workerTgId: string,
    proofText: string,
    proofUrl: string | null,
    referralBonusPercent: number,
    proofImageBase64?: string | null
  ): Promise<TaskSubmissionRecord>;
  completeVerifiedTask(
    taskId: number,
    workerTgId: string,
    proofText: string,
    referralBonusPercent: number
  ): Promise<{ submission: TaskSubmissionRecord; already_completed: boolean }>;
  recordTaskClick(taskId: number, tgUserId: string): Promise<void>;
  listSubmissionsForCreator(creatorTgId: string, status?: SubmissionStatus): Promise<TaskSubmissionRecord[]>;
  listAllSubmissions(status?: SubmissionStatus): Promise<TaskSubmissionRecord[]>;
  listSubmissionsForWorker(workerTgId: string): Promise<TaskSubmissionRecord[]>;
  reviewSubmission(
    submissionId: number,
    actorTgId: string,
    isAdmin: boolean,
    decision: 'approved' | 'rejected',
    note: string | null,
    referralBonusPercent: number
  ): Promise<TaskSubmissionRecord>;

  // Deposits
  createDeposit(input: CreateDepositInput): Promise<DepositRecord>;
  getDepositByProviderPaymentId(providerPaymentId: string): Promise<DepositRecord | null>;
  listDeposits(tgUserId?: string): Promise<DepositRecord[]>;
  confirmDepositByTxHash(
    tgUserId: string,
    txHash: string,
    amountUsdt: number,
    depositAddress: string | null
  ): Promise<DepositRecord>;
  confirmDepositById(id: number, txHash?: string | null): Promise<DepositRecord | null>;
  markDepositFailed(id: number): Promise<DepositRecord | null>;
  isTxHashUsed(txHash: string): Promise<boolean>;

  // Withdrawals
  createWithdrawal(input: CreateWithdrawalInput): Promise<WithdrawalRecord>;
  listWithdrawals(tgUserId?: string): Promise<WithdrawalRecord[]>;
  processWithdrawal(
    id: number,
    decision: WithdrawalStatus,
    txHash: string | null,
    adminNote: string | null
  ): Promise<WithdrawalRecord>;

  // Ledger
  listTransactions(tgUserId: string, limit?: number): Promise<TransactionRecord[]>;

  // Settings & Overview
  getSettings(): Promise<SettingItem[]>;
  getSettingValue(key: string): Promise<string | null>;
  upsertSetting(key: string, value: string, isSecret: boolean, updatedBy: string): Promise<void>;
  getPublicConfig(env: TaskBotEnv): Promise<AppConfigPublic>;
  getAdminOverview(): Promise<AdminOverview>;
}
