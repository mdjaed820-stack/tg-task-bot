export type TaskCategory =
  | 'telegram_join'
  | 'visit_link'
  | 'follow_social'
  | 'app_action'
  | 'other';

export type TaskVerificationType = 'auto_join' | 'view_redirect' | 'manual_ss';

export type TaskStatus = 'active' | 'paused' | 'completed' | 'cancelled';
export type SubmissionStatus = 'pending' | 'approved' | 'rejected';
export type DepositStatus = 'pending' | 'confirmed' | 'failed' | 'expired';
export type DepositMethod = 'takapay_bep20' | 'manual_tx_hash';
export type WithdrawalStatus = 'pending' | 'approved' | 'rejected';

export type TransactionType =
  | 'deposit'
  | 'withdraw_hold'
  | 'withdraw_refund'
  | 'task_escrow'
  | 'task_refund'
  | 'task_reward'
  | 'referral_bonus'
  | 'admin_adjustment';

export interface UserRecord {
  id: number;
  tg_user_id: string;
  username: string | null;
  first_name: string;
  last_name: string | null;
  photo_url: string | null;
  wallet_balance: number;
  total_earned: number;
  total_spent: number;
  tasks_completed: number;
  tasks_posted: number;
  referred_by: string | null;
  referral_earnings: number;
  referral_count: number;
  is_banned: number;
  email?: string | null;
  google_id?: string | null;
  auth_provider?: 'telegram' | 'google' | string;
  role?: 'user' | 'admin' | string;
  last_seen_at: string;
  created_at: string;
  updated_at: string;
}

export interface TaskRecord {
  id: number;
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
  remaining_slots: number;
  completed_slots: number;
  budget_usdt: number;
  auto_approve: number;
  featured: number;
  status: TaskStatus;
  created_at: string;
  updated_at: string;
  creator_name?: string;
  creator_username?: string | null;
  my_submission_status?: SubmissionStatus | null;
  pending_submissions?: number;
}

export interface TaskSubmissionRecord {
  id: number;
  task_id: number;
  worker_tg_id: string;
  creator_tg_id: string;
  proof_text: string;
  proof_url: string | null;
  proof_image_base64?: string | null;
  reward_usdt: number;
  status: SubmissionStatus;
  review_note: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
  task_title?: string;
  task_category?: TaskCategory;
  task_type?: TaskVerificationType;
  worker_name?: string;
  worker_username?: string | null;
}

export interface DepositRecord {
  id: number;
  tg_user_id: string;
  amount_usdt: number;
  currency: string;
  method: DepositMethod;
  provider_payment_id: string | null;
  checkout_url: string | null;
  deposit_address: string | null;
  tx_hash: string | null;
  status: DepositStatus;
  meta_json: string | null;
  confirmed_at: string | null;
  created_at: string;
  updated_at: string;
  user_name?: string;
  user_username?: string | null;
}

export interface WithdrawalRecord {
  id: number;
  tg_user_id: string;
  amount_usdt: number;
  fee_usdt: number;
  net_amount_usdt: number;
  bep20_address: string;
  tx_hash: string | null;
  status: WithdrawalStatus;
  admin_note: string | null;
  processed_at: string | null;
  created_at: string;
  updated_at: string;
  user_name?: string;
  user_username?: string | null;
}

export interface TransactionRecord {
  id: number;
  tg_user_id: string;
  type: TransactionType;
  direction: 'credit' | 'debit';
  amount_usdt: number;
  balance_after: number;
  reference_type: string | null;
  reference_id: string | null;
  description: string;
  created_at: string;
}

export interface SettingItem {
  key: string;
  value: string;
  is_secret: number;
  configured?: boolean;
  updated_by: string | null;
  updated_at: string;
}

export interface AppConfigPublic {
  min_deposit_usdt: number;
  min_withdraw_usdt: number;
  withdraw_fee_percent: number;
  referral_bonus_percent: number;
  platform_fee_percent: number;
  support_handle: string;
  bot_username: string;
  bep20_deposit_address: string;
  takapay_configured: boolean;
  site_name: string;
  site_tagline: string;
  site_logo_url: string;
  site_favicon_url: string;
  site_url: string;
  detected_origin?: string;
  google_login_enabled: boolean;
  google_configured: boolean;
  bot_webhook_connected?: boolean;
  bot_configured?: boolean;
  admin_claimed?: boolean;
}

export interface AuthSessionResponse {
  user: UserRecord;
  is_admin: boolean;
  is_preview: boolean;
  auth_provider?: 'telegram' | 'google';
  admin_claimed?: boolean;
  bot_configured?: boolean;
  config: AppConfigPublic;
}

export interface AdminOverview {
  total_users: number;
  active_tasks: number;
  pending_submissions: number;
  pending_withdrawals: number;
  pending_deposits: number;
  total_deposits_usdt: number;
  total_withdrawals_usdt: number;
  total_task_escrow_usdt: number;
}

export interface AdminUpdateStatus {
  update_available: boolean;
  current_version: string;
  latest_version: string;
  release_notes: string;
  can_trigger_update: boolean;
}

export interface AnalystCategoryMetric {
  category: TaskCategory;
  tasks: number;
  completed_slots: number;
  total_slots: number;
  volume_usdt: number;
}

export interface AnalystTrendPoint {
  label: string;
  inflow: number;
  outflow: number;
}

export interface AnalystSummary {
  completion_rate_pct: number;
  approval_rate_pct: number;
  net_flow_usdt: number;
  avg_reward_usdt: number;
  total_completed_slots: number;
  total_available_slots: number;
  pending_reviews: number;
  categories: AnalystCategoryMetric[];
  trend: AnalystTrendPoint[];
}

export const CATEGORY_LABELS: Record<TaskCategory, string> = {
  telegram_join: 'Telegram Channel',
  visit_link: 'Visit Post / Link',
  follow_social: 'Follow Social',
  app_action: 'App Action',
  other: 'Custom Task',
};

export const TASK_TYPE_LABELS: Record<TaskVerificationType, string> = {
  auto_join: 'Auto Verify Join',
  view_redirect: 'Post View Redirect',
  manual_ss: 'Manual Screenshot',
};

export function formatUsdt(value: number, decimals = 2): string {
  const num = Number.isFinite(value) ? value : 0;
  return num.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function roundUsdt(value: number): number {
  return Math.round((value + Number.EPSILON) * 10000) / 10000;
}

export function shortAddress(address: string | null | undefined, start = 6, end = 4): string {
  if (!address) return '—';
  if (address.length <= start + end + 3) return address;
  return `${address.slice(0, start)}…${address.slice(-end)}`;
}

export function formatRelativeDate(dateStr: string): string {
  const normalized = dateStr.includes('T') ? dateStr : `${dateStr.replace(' ', 'T')}Z`;
  const ms = Date.parse(normalized);
  if (Number.isNaN(ms)) return dateStr;
  const diffSec = Math.floor((Date.now() - ms) / 1000);
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}
