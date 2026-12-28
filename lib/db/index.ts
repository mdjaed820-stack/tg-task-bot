import { D1TaskBotRepository } from './d1-store';
import { MemoryTaskBotRepository } from './memory-store';
import type { TaskBotEnv, TaskBotRepository } from './types';

export function getRepository(env: TaskBotEnv): TaskBotRepository {
  if (env.DB) {
    return new D1TaskBotRepository(env.DB);
  }
  if (env.NODE_ENV === 'production') {
    throw new Error('D1 database binding (DB) is required in production.');
  }
  return new MemoryTaskBotRepository();
}

export function getRuntimeEnv(workerEnv?: Partial<TaskBotEnv>): TaskBotEnv {
  const proc: Record<string, string | undefined> =
    typeof process !== 'undefined' ? (process.env as Record<string, string | undefined>) : {};
  return {
    DB: workerEnv?.DB,
    MEDIA_BUCKET: workerEnv?.MEDIA_BUCKET,
    R2_MEDIA_PREFIX: workerEnv?.R2_MEDIA_PREFIX ?? proc.R2_MEDIA_PREFIX,
    R2_PUBLIC_BASE_URL: workerEnv?.R2_PUBLIC_BASE_URL ?? proc.R2_PUBLIC_BASE_URL,
    APP_URL: workerEnv?.APP_URL ?? proc.APP_URL,
    TELEGRAM_BOT_TOKEN: workerEnv?.TELEGRAM_BOT_TOKEN ?? proc.TELEGRAM_BOT_TOKEN,
    BOT_TOKEN: workerEnv?.BOT_TOKEN ?? proc.BOT_TOKEN,
    ADMIN_TG_IDS: workerEnv?.ADMIN_TG_IDS ?? proc.ADMIN_TG_IDS,
    ADMIN_PASSWORD: workerEnv?.ADMIN_PASSWORD ?? proc.ADMIN_PASSWORD,
    TAKAPULSE_BASE_URL: workerEnv?.TAKAPULSE_BASE_URL ?? proc.TAKAPULSE_BASE_URL,
    TAKAPULSE_BRAND_KEY: workerEnv?.TAKAPULSE_BRAND_KEY ?? proc.TAKAPULSE_BRAND_KEY,
    PAYMENT_GATEWAY_URL: workerEnv?.PAYMENT_GATEWAY_URL ?? proc.PAYMENT_GATEWAY_URL,
    PAYMENT_GATEWAY_API_KEY: workerEnv?.PAYMENT_GATEWAY_API_KEY ?? proc.PAYMENT_GATEWAY_API_KEY,
    BEP20_DEPOSIT_ADDRESS: workerEnv?.BEP20_DEPOSIT_ADDRESS ?? proc.BEP20_DEPOSIT_ADDRESS,
    NEXT_PUBLIC_TELEGRAM_BOT_USERNAME:
      workerEnv?.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME ?? proc.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME,
    SUPPORT_TG_HANDLE: workerEnv?.SUPPORT_TG_HANDLE ?? proc.SUPPORT_TG_HANDLE,
    NODE_ENV: workerEnv?.NODE_ENV ?? proc.NODE_ENV,
    APP_VERSION: workerEnv?.APP_VERSION ?? proc.APP_VERSION ?? '1.0.0',
    PACKAGE_SLUG: workerEnv?.PACKAGE_SLUG ?? proc.PACKAGE_SLUG,
    MASTER_PANEL_URL: workerEnv?.MASTER_PANEL_URL ?? proc.MASTER_PANEL_URL,
    DEPLOYMENT_UPDATE_TOKEN:
      workerEnv?.DEPLOYMENT_UPDATE_TOKEN ?? proc.DEPLOYMENT_UPDATE_TOKEN,
    GOOGLE_CLIENT_ID: workerEnv?.GOOGLE_CLIENT_ID ?? proc.GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: workerEnv?.GOOGLE_CLIENT_SECRET ?? proc.GOOGLE_CLIENT_SECRET,
    SETTINGS_ENCRYPTION_KEY:
      workerEnv?.SETTINGS_ENCRYPTION_KEY ?? proc.SETTINGS_ENCRYPTION_KEY,
    SESSION_SECRET: workerEnv?.SESSION_SECRET ?? proc.SESSION_SECRET,
  };
}
