import { Hono } from 'hono';
import { z } from 'zod';
import { getRepository, getRuntimeEnv } from '../db';
import type { TaskBotEnv, TaskBotRepository } from '../db/types';
import {
  isAdminTelegramId,
  verifyTelegramInitData,
} from '../telegram-auth';
import {
  constantTimeEqual,
  isSafeGatewayUrl,
  isValidBep20Address,
  isValidBep20TxHash,
  isValidTgId,
  maskSecret,
  sanitizeHttpUrl,
} from '../security';
import {
  roundUsdt,
  type AnalystCategoryMetric,
  type AnalystSummary,
  type SubmissionStatus,
  type TaskCategory,
  type TaskStatus,
  type TaskVerificationType,
  type UserRecord,
} from '../types';
import {
  decryptSecret,
  encryptSecret,
  randomTokenHex,
  signSessionToken,
  verifySessionToken,
} from '../crypto';
import {
  ADMIN_SESSION_COOKIE_NAME,
  buildCookieHeader,
  consumeGoogleOAuthState,
  createGoogleOAuthState,
  OAUTH_NONCE_COOKIE,
  parseCookieHeader,
  renderGoogleCallbackHtml,
  resolveSiteOrigin,
  SESSION_COOKIE_NAME,
} from '../oauth';
import releasesFeed from '../../src/data/releases.json';

type Variables = {
  env: TaskBotEnv;
  repo: TaskBotRepository;
  user: UserRecord;
  isAdmin: boolean;
  isPreview: boolean;
  authProvider: 'telegram' | 'google';
  adminSessionUid: string | null;
};

async function resolveBotToken(repo: TaskBotRepository, env: TaskBotEnv): Promise<string> {
  const stored = await repo.getSettingValue('bot_token');
  const decrypted = await decryptSecret(stored, env);
  return (decrypted || env.TELEGRAM_BOT_TOKEN || env.BOT_TOKEN || '').trim();
}

async function resolveTakaPulseConfig(
  repo: TaskBotRepository,
  env: TaskBotEnv
): Promise<{
  enabled: boolean;
  baseUrl: string;
  brandKey: string;
  usingLegacy: boolean;
}> {
  const [rawEnabled, rawBaseUrl, rawBrandKey, rawLegacyUrl, rawLegacyKey] = await Promise.all([
    repo.getSettingValue('takapulse_enabled'),
    repo.getSettingValue('takapulse_base_url'),
    repo.getSettingValue('takapulse_brand_key'),
    repo.getSettingValue('payment_gateway_url'),
    repo.getSettingValue('payment_gateway_api_key'),
  ]);

  const tpBaseUrl = (rawBaseUrl || env.TAKAPULSE_BASE_URL || '').trim().replace(/\/+$/, '');
  const tpBrandKey = (
    (await decryptSecret(rawBrandKey, env)) ||
    env.TAKAPULSE_BRAND_KEY ||
    ''
  ).trim();

  if (rawEnabled === '1') {
    return {
      enabled: true,
      baseUrl: tpBaseUrl,
      brandKey: tpBrandKey,
      usingLegacy: false,
    };
  }

  const legacyUrl = (rawLegacyUrl || env.PAYMENT_GATEWAY_URL || '').trim().replace(/\/+$/, '');
  const legacyKey = (
    (await decryptSecret(rawLegacyKey, env)) ||
    env.PAYMENT_GATEWAY_API_KEY ||
    ''
  ).trim();

  if (rawEnabled !== '1' && legacyUrl && legacyKey) {
    return {
      enabled: true,
      baseUrl: legacyUrl,
      brandKey: legacyKey,
      usingLegacy: true,
    };
  }

  return {
    enabled: false,
    baseUrl: tpBaseUrl,
    brandKey: tpBrandKey,
    usingLegacy: false,
  };
}

const taskTypeEnum = z.enum(['auto_join', 'view_redirect', 'manual_ss']);
const taskCategoryEnum = z.enum(['telegram_join', 'visit_link', 'follow_social', 'app_action', 'other']);

const createTaskSchema = z.object({
  title: z.string().trim().min(3).max(90),
  description: z.string().trim().max(400).optional().default(''),
  category: taskCategoryEnum.optional().default('telegram_join'),
  task_type: taskTypeEnum.optional().default('manual_ss'),
  chat_id: z.string().trim().max(100).optional().or(z.literal('')),
  target_url: z.string().trim().min(6).max(500),
  proof_instructions: z.string().trim().min(2).max(240).optional().default('Complete the task steps.'),
  reward_usdt: z.coerce.number().positive().min(0.01).max(500),
  total_slots: z.coerce.number().int().min(1).max(100000),
  auto_approve: z.boolean().optional().default(false),
  featured: z.boolean().optional().default(false),
});

const submitProofSchema = z.object({
  proof_text: z.string().trim().max(500).optional().default(''),
  proof_url: z.string().trim().max(500).optional().or(z.literal('')),
  proof_image_base64: z.string().max(180_000).optional().or(z.literal('')),
});

const reviewSubmissionSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  note: z.string().trim().max(240).optional().or(z.literal('')),
});

const depositCreateSchema = z.object({
  amount_usdt: z.coerce.number().positive().min(1).max(100000),
});

const verifyTxSchema = z.object({
  tx_hash: z.string().trim().min(60).max(80),
  amount_usdt: z.coerce.number().positive().min(1).max(100000),
});

const withdrawSchema = z.object({
  amount_usdt: z.coerce.number().positive().min(1).max(100000),
  bep20_address: z.string().trim().min(40).max(50),
});

const adminAdjustSchema = z.object({
  amount_delta: z.coerce.number().min(-100000).max(100000).refine((v) => v !== 0, 'Amount must be non-zero'),
  note: z.string().trim().min(2).max(200),
});

const adminWithdrawalSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  tx_hash: z.string().trim().max(90).optional().or(z.literal('')),
  admin_note: z.string().trim().max(240).optional().or(z.literal('')),
});

const adminTaskPatchSchema = z.object({
  status: z.enum(['active', 'paused', 'completed', 'cancelled']).optional(),
  featured: z.union([z.boolean(), z.number().int().min(0).max(1)]).optional(),
  title: z.string().trim().min(3).max(90).optional(),
  description: z.string().trim().max(400).optional(),
  category: taskCategoryEnum.optional(),
  task_type: taskTypeEnum.optional(),
  chat_id: z.string().trim().max(100).optional().nullable(),
  target_url: z.string().trim().min(6).max(500).optional(),
  proof_instructions: z.string().trim().min(2).max(240).optional(),
  reward_usdt: z.coerce.number().positive().min(0.01).max(500).optional(),
  total_slots: z.coerce.number().int().min(1).max(100000).optional(),
  remaining_slots: z.coerce.number().int().min(0).max(100000).optional(),
});

const adminSettingsSchema = z.object({
  bot_token: z.string().trim().optional(),
  payment_gateway_url: z.string().trim().max(300).optional(),
  payment_gateway_api_key: z.string().trim().optional(),
  bep20_deposit_address: z.string().trim().max(80).optional(),
  min_deposit_usdt: z.coerce.number().min(0.5).max(10000).optional(),
  min_withdraw_usdt: z.coerce.number().min(0.5).max(10000).optional(),
  withdraw_fee_percent: z.coerce.number().min(0).max(25).optional(),
  referral_bonus_percent: z.coerce.number().min(0).max(50).optional(),
  platform_fee_percent: z.coerce.number().min(0).max(25).optional(),
  support_handle: z.string().trim().max(64).optional(),
  bot_username: z.string().trim().max(64).optional(),
  site_url: z.string().trim().max(300).optional(),
  site_name: z.string().trim().min(1).max(60).optional(),
  site_tagline: z.string().trim().max(140).optional(),
  google_login_enabled: z.union([z.boolean(), z.enum(['true', 'false'])]).optional(),
  google_client_id: z.string().trim().max(240).optional(),
  google_client_secret: z.string().trim().max(240).optional(),
});

const takaPulseSettingsSchema = z.object({
  takapulse_enabled: z.union([z.boolean(), z.enum(['1', '0', 'true', 'false'])]),
  takapulse_base_url: z.string().trim().max(300).optional().default(''),
  takapulse_brand_key: z.string().trim().max(300).optional().default(''),
});

const brandingUploadSchema = z.object({
  kind: z.enum(['logo', 'favicon']),
  mime_type: z.string().trim().min(3).max(80),
  data_base64: z.string().min(8).max(2_200_000),
});

const LOGO_MIMES = new Map<string, string>([
  ['image/png', 'png'],
  ['image/jpeg', 'jpg'],
  ['image/jpg', 'jpg'],
  ['image/webp', 'webp'],
  ['image/svg+xml', 'svg'],
]);

const FAVICON_MIMES = new Map<string, string>([
  ['image/png', 'png'],
  ['image/x-icon', 'ico'],
  ['image/vnd.microsoft.icon', 'ico'],
  ['image/svg+xml', 'svg'],
]);

const DATA_IMAGE_REGEX = /^data:image\/(?:jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;

function sanitizeSvgString(svg: string): string {
  return svg
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '');
}

function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function extractChatIdFromTask(chatId: string | null | undefined, targetUrl: string): string {
  const explicit = (chatId || '').trim();
  if (explicit) {
    if (/^-?\d+$/.test(explicit)) return explicit;
    return explicit.startsWith('@') ? explicit : `@${explicit}`;
  }
  try {
    const u = new URL(targetUrl);
    if (u.hostname === 't.me' || u.hostname === 'telegram.me') {
      const seg = u.pathname.replace(/^\/+/, '').split('/')[0];
      if (seg && !seg.startsWith('+') && seg !== 'joinchat') {
        return `@${seg}`;
      }
    }
  } catch {
    // ignore invalid URL
  }
  return '';
}

function errorMessage(err: unknown, fallback = 'Request failed.'): string {
  if (err instanceof Error && err.message && err.message.length < 180) {
    return err.message;
  }
  return fallback;
}

function defaultCategoryForType(taskType: TaskVerificationType): TaskCategory {
  if (taskType === 'auto_join') return 'telegram_join';
  if (taskType === 'view_redirect') return 'visit_link';
  return 'other';
}

export function createTaskBotApp(workerEnv?: Partial<TaskBotEnv>) {
  const app = new Hono<{ Variables: Variables }>().basePath('/api');

  app.onError((err, c) => {
    console.error('[task-bot-api]', err);
    return c.json({ error: errorMessage(err, 'Unable to complete request right now.') }, 500);
  });

  // Public health endpoint
  app.get('/health', (c) => c.json({ ok: true }));

  // Public ZxStudio-compatible release notes feed (CORS enabled, 5-min cache)
  app.options('/releases', (c) => {
    c.header('Access-Control-Allow-Origin', '*');
    c.header('Access-Control-Allow-Methods', 'GET, OPTIONS');
    c.header('Access-Control-Allow-Headers', 'Content-Type');
    c.header('Cache-Control', 'public, max-age=300');
    return c.body(null, 204);
  });

  app.get('/releases', (c) => {
    c.header('Access-Control-Allow-Origin', '*');
    c.header('Access-Control-Allow-Methods', 'GET, OPTIONS');
    c.header('Cache-Control', 'public, max-age=300');
    return c.json(releasesFeed);
  });

  // Public site branding & auth capabilities (no auth required)
  app.get('/branding', async (c) => {
    const env = getRuntimeEnv(workerEnv);
    const repo = getRepository(env);
    const config = await repo.getPublicConfig(env);
    const origin = resolveSiteOrigin(c.req.raw, env, config.site_url);
    c.header('Cache-Control', 'public, max-age=15, stale-while-revalidate=30');
    return c.json({
      config: {
        ...config,
        detected_origin: origin,
      },
    });
  });

  // Public read-only active tasks feed (short Edge cache for fast mobile load)
  app.get('/tasks/public', async (c) => {
    const env = getRuntimeEnv(workerEnv);
    const repo = getRepository(env);
    const category = c.req.query('category') || 'all';
    const tasks = await repo.listPublicTasks(category);
    c.header('Cache-Control', 'public, max-age=15, s-maxage=30, stale-while-revalidate=60');
    return c.json({ tasks });
  });

  // Single round-trip D1 batched bootstrap (loads settings, tasks, and optional verified user in 1 batch)
  app.get('/bootstrap', async (c) => {
    const env = getRuntimeEnv(workerEnv);
    const repo = getRepository(env);
    const category = c.req.query('category') || 'all';
    const cookies = parseCookieHeader(c.req.header('cookie'));
    const initData =
      c.req.header('x-telegram-init-data') ||
      c.req.header('authorization')?.replace(/^tma\s+/i, '') ||
      '';

    let viewerTgId: string | null = null;
    let authProvider: 'telegram' | 'google' | null = null;
    let authError: string | null = null;
    let setupRequired = false;

    const botToken = await resolveBotToken(repo, env);
    if (initData.trim()) {
      if (!botToken) {
        setupRequired = true;
        authError = 'Bot token is not configured yet. Claim admin to open Bot Settings.';
      } else {
        const verified = await verifyTelegramInitData(initData, botToken);
        if (verified.ok && verified.user) {
          const upserted = await repo.upsertUser(verified.user);
          viewerTgId = upserted.tg_user_id;
          authProvider = 'telegram';
        } else {
          authError = verified.error || 'Telegram verification failed.';
        }
      }
    } else if (cookies[SESSION_COOKIE_NAME]) {
      const session = await verifySessionToken(cookies[SESSION_COOKIE_NAME], env);
      if (session) {
        viewerTgId = session.uid;
        authProvider = 'google';
      }
    }

    const bootstrap = await repo.getBootstrapData(env, viewerTgId, category);
    const origin = resolveSiteOrigin(c.req.raw, env, bootstrap.config.site_url);
    const adminSession = await verifySessionToken(cookies[ADMIN_SESSION_COOKIE_NAME], env);
    const hasAdminCookie = Boolean(adminSession && adminSession.provider === 'admin');
    const isAdmin =
      hasAdminCookie ||
      Boolean(
        bootstrap.user &&
          isAdminTelegramId(bootstrap.user.tg_user_id, env.ADMIN_TG_IDS, bootstrap.user.role)
      );

    if (!viewerTgId) {
      c.header('Cache-Control', 'public, max-age=10, s-maxage=20, stale-while-revalidate=30');
    } else {
      c.header('Cache-Control', 'private, no-store');
    }

    return c.json({
      user: bootstrap.user,
      tasks: bootstrap.tasks,
      is_admin: isAdmin,
      is_preview: false,
      auth_provider: authProvider,
      admin_claimed: bootstrap.admin_claimed,
      bot_configured: Boolean(botToken || bootstrap.bot_configured),
      setup_required: setupRequired || (!bootstrap.admin_claimed && !botToken),
      auth_error: authError,
      config: {
        ...bootstrap.config,
        bot_configured: Boolean(botToken || bootstrap.bot_configured),
        admin_claimed: bootstrap.admin_claimed,
        detected_origin: origin,
      },
    });
  });

  // Telegram Mini App auth endpoint (reads bot_token from D1 settings or env.TELEGRAM_BOT_TOKEN / env.BOT_TOKEN)
  app.post('/auth/telegram', async (c) => {
    const env = getRuntimeEnv(workerEnv);
    const repo = getRepository(env);
    const body = (await c.req.json().catch(() => ({}))) as { initData?: string };
    const initData =
      body.initData ||
      c.req.header('x-telegram-init-data') ||
      c.req.header('authorization')?.replace(/^tma\s+/i, '') ||
      '';

    const botToken = await resolveBotToken(repo, env);
    const adminClaimed = await repo.isAdminClaimed();

    if (!botToken) {
      return c.json(
        {
          ok: false,
          setup_required: true,
          admin_claimed: adminClaimed,
          bot_configured: false,
          error: adminClaimed
            ? 'Bot authentication is not configured yet. Please sign in to /admin -> Bot Settings to add your Bot Token.'
            : 'Bot authentication is not configured yet. Click Claim Admin to complete initial Bot Settings setup.',
        },
        200
      );
    }

    if (!initData.trim()) {
      return c.json(
        {
          ok: false,
          setup_required: false,
          admin_claimed: adminClaimed,
          bot_configured: true,
          error: 'Missing Telegram initData.',
        },
        401
      );
    }

    const verified = await verifyTelegramInitData(initData, botToken);
    if (!verified.ok || !verified.user) {
      return c.json({ ok: false, error: verified.error || 'Telegram verification failed.' }, 401);
    }

    const user = await repo.upsertUser(verified.user);
    if (user.is_banned === 1) {
      return c.json({ ok: false, error: 'This account has been suspended.' }, 403);
    }

    const config = await repo.getPublicConfig(env);
    const origin = resolveSiteOrigin(c.req.raw, env, config.site_url);
    const isAdmin = isAdminTelegramId(user.tg_user_id, env.ADMIN_TG_IDS, user.role);

    return c.json({
      ok: true,
      user,
      is_admin: isAdmin,
      is_preview: false,
      auth_provider: 'telegram',
      admin_claimed: adminClaimed,
      bot_configured: true,
      config: {
        ...config,
        bot_configured: true,
        admin_claimed: adminClaimed,
        detected_origin: origin,
      },
    });
  });

  // One-time atomic first-come Claim Admin route (permanently returns HTTP 403 once claimed)
  app.post('/admin/claim', async (c) => {
    const env = getRuntimeEnv(workerEnv);
    const repo = getRepository(env);
    const config = await repo.getPublicConfig(env);
    const origin = resolveSiteOrigin(c.req.raw, env, config.site_url);
    const reqOrigin = c.req.header('origin');
    if (reqOrigin && reqOrigin !== origin && reqOrigin !== new URL(c.req.url).origin) {
      return c.json({ error: 'Cross-origin request blocked.' }, 403);
    }

    const alreadyClaimed = await repo.isAdminClaimed();
    if (alreadyClaimed) {
      return c.json({ error: 'Admin has already been claimed.' }, 403);
    }

    const cookies = parseCookieHeader(c.req.header('cookie'));
    const initData =
      c.req.header('x-telegram-init-data') ||
      c.req.header('authorization')?.replace(/^tma\s+/i, '') ||
      '';
    const botToken = await resolveBotToken(repo, env);
    const body = (await c.req.json().catch(() => ({}))) as {
      initData?: string;
      first_name?: string;
    };
    const effectiveInitData = initData.trim() || (body.initData || '').trim();

    let claimActor: {
      tg_user_id: string;
      username: string | null;
      first_name: string;
      last_name: string | null;
      photo_url: string | null;
      start_param: string | null;
    } | null = null;

    if (effectiveInitData && botToken) {
      const verified = await verifyTelegramInitData(effectiveInitData, botToken);
      if (!verified.ok || !verified.user) {
        return c.json({ error: verified.error || 'Telegram verification failed.' }, 401);
      }
      claimActor = verified.user;
    } else if (cookies[SESSION_COOKIE_NAME]) {
      const session = await verifySessionToken(cookies[SESSION_COOKIE_NAME], env);
      if (session) {
        const existing = await repo.getUserByTgId(session.uid);
        if (existing) {
          claimActor = {
            tg_user_id: existing.tg_user_id,
            username: existing.username,
            first_name: existing.first_name,
            last_name: existing.last_name,
            photo_url: existing.photo_url,
            start_param: null,
          };
        }
      }
    } else if (!botToken) {
      // Allow initial owner setup before Bot Token is saved so they can open /admin -> Bot Settings
      const label = (body.first_name || 'Owner').trim().slice(0, 60) || 'Owner';
      claimActor = {
        tg_user_id: 'owner_admin',
        username: 'owner',
        first_name: label,
        last_name: null,
        photo_url: null,
        start_param: null,
      };
    }

    if (!claimActor) {
      return c.json(
        { error: 'Please open this app inside Telegram or sign in with Google to claim admin.' },
        401
      );
    }

    const result = await repo.claimAdmin(claimActor);
    if (!result.claimed || !result.admin_id) {
      return c.json({ error: 'Admin has already been claimed.' }, 403);
    }

    const token = await signSessionToken(
      { uid: result.admin_id, provider: 'admin' },
      env,
      60 * 60 * 12
    );
    const isHttps = origin.startsWith('https://');
    c.header(
      'Set-Cookie',
      buildCookieHeader(ADMIN_SESSION_COOKIE_NAME, token, {
        maxAge: 60 * 60 * 12,
        path: '/',
        isHttps,
      })
    );

    return c.json({
      ok: true,
      claimed: true,
      admin_id: result.admin_id,
      user: result.user,
      bot_configured: Boolean(botToken),
    });
  });

  // Public media streaming route for Cloudflare R2 branding assets
  app.get('/media/*', async (c) => {
    const env = getRuntimeEnv(workerEnv);
    if (!env.MEDIA_BUCKET) {
      return c.json({ error: 'Media storage is not active.' }, 404);
    }
    const rawKey = c.req.path.replace(/^\/api\/media\//, '').replace(/^\/+/, '');
    if (!rawKey || rawKey.includes('..') || !/^[a-zA-Z0-9/_\-.]+$/.test(rawKey)) {
      return c.json({ error: 'Invalid media key.' }, 400);
    }
    const obj = await env.MEDIA_BUCKET.get(rawKey);
    if (!obj || !obj.body) {
      return c.json({ error: 'Asset not found.' }, 404);
    }
    const contentType = obj.httpMetadata?.contentType || 'application/octet-stream';
    return new Response(obj.body, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=86400',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  });

  // ---- 1. TELEGRAM BOT WEBHOOK & /start HOSTING (Zero Separate Server) ----
  app.post('/bot/webhook', async (c) => {
    const env = getRuntimeEnv(workerEnv);
    const repo = getRepository(env);

    // Verify Telegram webhook secret token when configured
    const storedSecret = await repo.getSettingValue('bot_webhook_secret');
    const expectedSecret = await decryptSecret(storedSecret, env);
    if (expectedSecret) {
      const receivedSecret = c.req.header('x-telegram-bot-api-secret-token') || '';
      if (!receivedSecret || !constantTimeEqual(receivedSecret, expectedSecret)) {
        return c.json({ error: 'Unauthorized webhook request.' }, 401);
      }
    }

    const update = (await c.req.json().catch(() => null)) as {
      message?: {
        chat?: { id?: number | string };
        from?: {
          id?: number | string;
          is_bot?: boolean;
          username?: string;
          first_name?: string;
          last_name?: string;
        };
        text?: string;
      };
    } | null;

    const msg = update?.message;
    const from = msg?.from;
    const chatId = msg?.chat?.id ?? from?.id;

    if (!from?.id || from.is_bot) {
      return c.json({ ok: true });
    }

    const tgUserId = String(from.id);
    const text = (msg?.text || '').trim();
    let referrerId: string | null = null;

    if (text.startsWith('/start')) {
      const parts = text.split(/\s+/);
      const payload = (parts[1] || '').trim();
      const rawRef = payload.startsWith('ref_') ? payload.slice(4) : payload;
      if (rawRef && isValidTgId(rawRef) && rawRef !== tgUserId) {
        referrerId = rawRef;
      }
    }

    // Automatically register/upsert Telegram user in D1
    if (isValidTgId(tgUserId)) {
      await repo.upsertUser({
        tg_user_id: tgUserId,
        username: from.username ? String(from.username).slice(0, 64) : null,
        first_name: from.first_name ? String(from.first_name).slice(0, 80) : 'Member',
        last_name: from.last_name ? String(from.last_name).slice(0, 80) : null,
        photo_url: null,
        start_param: referrerId,
      });
    }

    if (text.startsWith('/start') && chatId !== undefined) {
      const botToken = await resolveBotToken(repo, env);
      const config = await repo.getPublicConfig(env);
      const origin = resolveSiteOrigin(c.req.raw, env, config.site_url);

      if (botToken.trim()) {
        const siteName = config.site_name || 'Task Bot';
        const firstName = from.first_name ? String(from.first_name).slice(0, 60) : 'there';
        const welcomeText =
          `Welcome to ${siteName}, ${firstName}!\n\n` +
          `Complete quick community tasks, verify in one tap, and earn instant rewards straight to your balance.\n\n` +
          `Tap the button below to launch the app.`;

        await fetch(`https://api.telegram.org/bot${botToken.trim()}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            text: welcomeText,
            reply_markup: {
              inline_keyboard: [
                [
                  {
                    text: `Open ${siteName}`,
                    web_app: { url: origin },
                  },
                ],
              ],
            },
          }),
          signal: AbortSignal.timeout(8000),
        }).catch(() => {
          // Never fail webhook response back to Telegram
        });
      }
    }

    return c.json({ ok: true });
  });

  // ---- STRICT ADMIN SESSION COOKIE AUTH (/api/admin/auth/*) ----
  app.get('/admin/auth/status', async (c) => {
    const env = getRuntimeEnv(workerEnv);
    const repo = getRepository(env);
    const cookies = parseCookieHeader(c.req.header('cookie'));
    const adminSession = await verifySessionToken(cookies[ADMIN_SESSION_COOKIE_NAME], env);
    const authenticated = Boolean(adminSession && adminSession.provider === 'admin');

    const [botToken, adminClaimed] = await Promise.all([
      resolveBotToken(repo, env),
      repo.isAdminClaimed(),
    ]);

    let canTelegramUnlock = false;
    const initData =
      c.req.header('x-telegram-init-data') ||
      c.req.header('authorization')?.replace(/^tma\s+/i, '') ||
      '';

    if (initData.trim() && botToken) {
      const verified = await verifyTelegramInitData(initData, botToken);
      if (verified.ok && verified.user) {
        const existing = await repo.getUserByTgId(verified.user.tg_user_id);
        canTelegramUnlock = isAdminTelegramId(
          verified.user.tg_user_id,
          env.ADMIN_TG_IDS,
          existing?.role
        );
      }
    } else if (cookies[SESSION_COOKIE_NAME]) {
      const session = await verifySessionToken(cookies[SESSION_COOKIE_NAME], env);
      if (session) {
        const existing = await repo.getUserByTgId(session.uid);
        if (existing) {
          canTelegramUnlock = isAdminTelegramId(
            existing.tg_user_id,
            env.ADMIN_TG_IDS,
            existing.role
          );
        }
      }
    }

    return c.json({
      authenticated,
      admin_id: authenticated ? adminSession?.uid : null,
      passcode_configured: Boolean(env.ADMIN_PASSWORD?.trim()),
      can_telegram_unlock: canTelegramUnlock,
      admin_claimed: adminClaimed,
      bot_configured: Boolean(botToken),
    });
  });

  app.post('/admin/auth/login', async (c) => {
    const env = getRuntimeEnv(workerEnv);
    const repo = getRepository(env);
    const config = await repo.getPublicConfig(env);
    const origin = resolveSiteOrigin(c.req.raw, env, config.site_url);
    const reqOrigin = c.req.header('origin');
    if (reqOrigin && reqOrigin !== origin && reqOrigin !== new URL(c.req.url).origin) {
      return c.json({ error: 'Cross-origin request blocked.' }, 403);
    }

    const body = (await c.req.json().catch(() => ({}))) as {
      password?: string;
      method?: 'password' | 'telegram';
    };

    const botToken = await resolveBotToken(repo, env);
    const cookies = parseCookieHeader(c.req.header('cookie'));

    let verifiedAdminId: string | null = null;

    // Path A: Admin Password authentication
    if (typeof body.password === 'string' && body.password.trim()) {
      const expectedPassword = (env.ADMIN_PASSWORD || '').trim();
      if (!expectedPassword) {
        return c.json(
          { error: 'Admin password is not set. Configure ADMIN_PASSWORD or unlock via authorized Telegram ID.' },
          400
        );
      }
      if (!constantTimeEqual(body.password.trim(), expectedPassword)) {
        return c.json({ error: 'Invalid admin password.' }, 401);
      }
      const savedAdminId = (await repo.getSettingValue('admin_tg_id')) || '';
      const primaryAdminId =
        savedAdminId.trim() ||
        (env.ADMIN_TG_IDS || '').split(',').map((s) => s.trim()).find(Boolean) ||
        'owner_admin';
      verifiedAdminId = primaryAdminId;
    } else {
      // Path B: Verified Telegram WebApp initData or Google session admin check
      const initData =
        c.req.header('x-telegram-init-data') ||
        c.req.header('authorization')?.replace(/^tma\s+/i, '') ||
        '';

      if (initData.trim() && botToken) {
        const verified = await verifyTelegramInitData(initData, botToken);
        if (!verified.ok || !verified.user) {
          return c.json({ error: verified.error || 'Telegram verification failed.' }, 401);
        }
        const upserted = await repo.upsertUser(verified.user);
        if (isAdminTelegramId(upserted.tg_user_id, env.ADMIN_TG_IDS, upserted.role)) {
          verifiedAdminId = upserted.tg_user_id;
        }
      } else if (cookies[SESSION_COOKIE_NAME]) {
        const session = await verifySessionToken(cookies[SESSION_COOKIE_NAME], env);
        if (session) {
          const existing = await repo.getUserByTgId(session.uid);
          if (existing && isAdminTelegramId(existing.tg_user_id, env.ADMIN_TG_IDS, existing.role)) {
            verifiedAdminId = existing.tg_user_id;
          }
        }
      }
    }

    if (!verifiedAdminId) {
      return c.json({ error: 'Administrator verification failed.' }, 403);
    }

    // Ensure admin actor exists in users table (so foreign keys for admin-created tasks always resolve)
    const existingAdmin = await repo.getUserByTgId(verifiedAdminId);
    if (!existingAdmin) {
      await repo.upsertUser({
        tg_user_id: verifiedAdminId,
        username: 'admin',
        first_name: 'Admin',
        last_name: null,
        photo_url: null,
        start_param: null,
      });
    }

    const token = await signSessionToken(
      { uid: verifiedAdminId, provider: 'admin' },
      env,
      60 * 60 * 12 // 12-hour signed admin session
    );
    const isHttps = origin.startsWith('https://');
    c.header(
      'Set-Cookie',
      buildCookieHeader(ADMIN_SESSION_COOKIE_NAME, token, {
        maxAge: 60 * 60 * 12,
        path: '/',
        isHttps,
      })
    );
    return c.json({ ok: true, authenticated: true, admin_id: verifiedAdminId });
  });

  app.post('/admin/auth/logout', async (c) => {
    const env = getRuntimeEnv(workerEnv);
    const repo = getRepository(env);
    const config = await repo.getPublicConfig(env);
    const origin = resolveSiteOrigin(c.req.raw, env, config.site_url);
    const isHttps = origin.startsWith('https://');
    c.header(
      'Set-Cookie',
      buildCookieHeader(ADMIN_SESSION_COOKIE_NAME, '', { maxAge: 0, path: '/', isHttps })
    );
    return c.json({ ok: true });
  });

  // ---- Google OAuth 2.0 Routes ----
  app.get('/auth/google', async (c) => {
    const env = getRuntimeEnv(workerEnv);
    const repo = getRepository(env);
    const config = await repo.getPublicConfig(env);
    const clientId =
      (await repo.getSettingValue('google_client_id')) || env.GOOGLE_CLIENT_ID || '';
    const storedSecret = await repo.getSettingValue('google_client_secret');
    const clientSecret = (await decryptSecret(storedSecret, env)) || env.GOOGLE_CLIENT_SECRET || '';
    const mode = c.req.query('mode') === 'popup' ? 'popup' : 'redirect';

    if (!config.google_login_enabled || !clientId.trim() || !clientSecret.trim()) {
      if (mode === 'popup') {
        return c.json({ error: 'Google Login is not enabled yet.' }, 400);
      }
      return c.redirect('/login?error=google_disabled', 302);
    }

    const origin = resolveSiteOrigin(c.req.raw, env, config.site_url);
    const redirectUri = `${origin}/api/auth/google/callback`;
    const { state, nonce } = await createGoogleOAuthState(redirectUri, mode);

    const params = new URLSearchParams({
      client_id: clientId.trim(),
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      access_type: 'online',
      prompt: 'select_account',
      state,
    });
    const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
    const isHttps = origin.startsWith('https://');
    c.header(
      'Set-Cookie',
      buildCookieHeader(OAUTH_NONCE_COOKIE, nonce, {
        maxAge: 600,
        path: '/api/auth/google/callback',
        isHttps,
      })
    );

    if (mode === 'popup') {
      return c.json({ url: authUrl });
    }
    return c.redirect(authUrl, 302);
  });

  const handleGoogleCallback = async (c: import('hono').Context<{ Variables: Variables }>) => {
    const env = getRuntimeEnv(workerEnv);
    const repo = getRepository(env);
    const config = await repo.getPublicConfig(env);
    const origin = resolveSiteOrigin(c.req.raw, env, config.site_url);
    const isHttps = origin.startsWith('https://');

    const clearNonce = () => {
      c.header(
        'Set-Cookie',
        buildCookieHeader(OAUTH_NONCE_COOKIE, '', {
          maxAge: 0,
          path: '/api/auth/google/callback',
          isHttps,
        }),
        { append: true }
      );
    };

    const oauthErr = c.req.query('error');
    const code = c.req.query('code');
    const state = c.req.query('state');
    const cookies = parseCookieHeader(c.req.header('cookie'));
    const cookieNonce = cookies[OAUTH_NONCE_COOKIE];

    clearNonce();

    if (oauthErr || !code || !state) {
      return c.html(renderGoogleCallbackHtml(false, 'Google sign-in was cancelled.'), 400);
    }

    const stateCheck = await consumeGoogleOAuthState(state, cookieNonce);
    if (!stateCheck.valid || !stateCheck.redirectUri) {
      return c.html(renderGoogleCallbackHtml(false, 'Session verification expired. Please try again.'), 400);
    }

    const clientId =
      (await repo.getSettingValue('google_client_id')) || env.GOOGLE_CLIENT_ID || '';
    const storedSecret = await repo.getSettingValue('google_client_secret');
    const clientSecret = (await decryptSecret(storedSecret, env)) || env.GOOGLE_CLIENT_SECRET || '';

    if (!clientId.trim() || !clientSecret.trim()) {
      return c.html(renderGoogleCallbackHtml(false, 'Google Login is not configured.'), 400);
    }

    try {
      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: clientId.trim(),
          client_secret: clientSecret.trim(),
          redirect_uri: stateCheck.redirectUri,
          grant_type: 'authorization_code',
        }).toString(),
        signal: AbortSignal.timeout(10000),
      });

      const tokenJson = (await tokenRes.json().catch(() => null)) as
        | { access_token?: string }
        | null;
      if (!tokenRes.ok || !tokenJson?.access_token) {
        return c.html(renderGoogleCallbackHtml(false, 'Could not complete Google authentication.'), 400);
      }

      const profileRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
        headers: { Authorization: `Bearer ${tokenJson.access_token}` },
        signal: AbortSignal.timeout(8000),
      });
      const profile = (await profileRes.json().catch(() => null)) as {
        id?: string;
        email?: string;
        name?: string;
        given_name?: string;
        family_name?: string;
        picture?: string;
      } | null;

      if (!profileRes.ok || !profile?.id || !profile?.email) {
        return c.html(renderGoogleCallbackHtml(false, 'Unable to read Google account profile.'), 400);
      }

      const firstName =
        (profile.given_name || profile.name?.split(' ')[0] || profile.email.split('@')[0] || 'Member').slice(0, 80);
      const lastName = profile.family_name ? profile.family_name.slice(0, 80) : null;
      const safePicture =
        profile.picture && profile.picture.startsWith('https://') ? profile.picture : null;

      const user = await repo.upsertGoogleUser({
        google_id: String(profile.id),
        email: String(profile.email),
        first_name: firstName,
        last_name: lastName,
        photo_url: safePicture,
      });

      if (user.is_banned === 1) {
        return c.html(renderGoogleCallbackHtml(false, 'This account has been suspended.'), 403);
      }

      const sessionToken = await signSessionToken(
        { uid: user.tg_user_id, provider: 'google', email: user.email ?? null },
        env
      );

      c.header(
        'Set-Cookie',
        buildCookieHeader(SESSION_COOKIE_NAME, sessionToken, {
          maxAge: 60 * 60 * 24 * 7,
          path: '/',
          isHttps,
        }),
        { append: true }
      );

      return c.html(renderGoogleCallbackHtml(true), 200);
    } catch {
      return c.html(renderGoogleCallbackHtml(false, 'Sign-in failed. Please try again.'), 500);
    }
  };

  app.get('/auth/google/callback', handleGoogleCallback);
  app.get('/auth/google/callback/', handleGoogleCallback);

  app.post('/auth/logout', async (c) => {
    const env = getRuntimeEnv(workerEnv);
    const repo = getRepository(env);
    const config = await repo.getPublicConfig(env);
    const origin = resolveSiteOrigin(c.req.raw, env, config.site_url);
    const reqOrigin = c.req.header('origin');
    if (reqOrigin && reqOrigin !== origin && reqOrigin !== new URL(c.req.url).origin) {
      return c.json({ error: 'Invalid request origin.' }, 403);
    }
    const isHttps = origin.startsWith('https://');
    c.header(
      'Set-Cookie',
      buildCookieHeader(SESSION_COOKIE_NAME, '', { maxAge: 0, path: '/', isHttps })
    );
    return c.json({ ok: true });
  });

  // TakaPulse / TakaPay payment webhook (server-to-server)
  const handlePaymentWebhook = async (c: import('hono').Context<{ Variables: Variables }>) => {
    const env = getRuntimeEnv(workerEnv);
    const repo = getRepository(env);
    const [storedBrandKey, storedLegacyKey] = await Promise.all([
      repo.getSettingValue('takapulse_brand_key'),
      repo.getSettingValue('payment_gateway_api_key'),
    ]);
    const takaPulseKey =
      (await decryptSecret(storedBrandKey, env)) || env.TAKAPULSE_BRAND_KEY || '';
    const legacyKey =
      (await decryptSecret(storedLegacyKey, env)) || env.PAYMENT_GATEWAY_API_KEY || '';
    const expectedKey = (takaPulseKey || legacyKey).trim();
    const receivedKey = (
      c.req.header('x-brand-key') ||
      c.req.header('brand-key') ||
      c.req.header('x-api-key') ||
      c.req.header('authorization')?.replace(/^Bearer\s+/i, '') ||
      ''
    ).trim();

    if (!expectedKey || !receivedKey || !constantTimeEqual(receivedKey, expectedKey)) {
      return c.json({ error: 'Unauthorized webhook caller.' }, 401);
    }

    const body = (await c.req.json().catch(() => null)) as {
      payment_id?: string | number;
      id?: string | number;
      order_id?: string | number;
      status?: string;
      tx_hash?: string | null;
      data?: {
        payment_id?: string | number;
        id?: string | number;
        order_id?: string | number;
        status?: string;
        tx_hash?: string | null;
      };
    } | null;
    const paymentId =
      body?.payment_id ||
      body?.id ||
      body?.data?.payment_id ||
      body?.data?.id ||
      body?.order_id ||
      body?.data?.order_id;
    const status = String(body?.status || body?.data?.status || '').toLowerCase();
    const txHash = body?.tx_hash || body?.data?.tx_hash || null;

    if (!paymentId) {
      return c.json({ error: 'Missing payment_id.' }, 400);
    }

    const match = await repo.getDepositByProviderPaymentId(String(paymentId));
    if (!match) {
      return c.json({ error: 'Deposit record not found.' }, 404);
    }

    if (['paid', 'confirmed', 'completed', 'success'].includes(status)) {
      await repo.confirmDepositById(match.id, txHash ? String(txHash) : null);
    } else if (['failed', 'expired', 'cancelled'].includes(status)) {
      await repo.markDepositFailed(match.id);
    }

    return c.json({ received: true });
  };

  app.post('/webhooks/takapulse', handlePaymentWebhook);
  app.post('/webhooks/takapay', handlePaymentWebhook);

  // Auth middleware for interactive Mini App & Admin endpoints
  app.use('*', async (c, next) => {
    const path = c.req.path;
    if (
      path === '/api/health' ||
      path === '/api/releases' ||
      path === '/api/branding' ||
      path === '/api/tasks/public' ||
      path === '/api/bootstrap' ||
      path === '/api/auth/telegram' ||
      path === '/api/admin/claim' ||
      path.startsWith('/api/media/') ||
      path === '/api/bot/webhook' ||
      path === '/api/webhooks/takapulse' ||
      path === '/api/webhooks/takapay' ||
      path === '/api/auth/google' ||
      path === '/api/auth/google/callback' ||
      path === '/api/auth/google/callback/' ||
      path === '/api/auth/logout' ||
      path.startsWith('/api/admin/auth/')
    ) {
      return next();
    }

    const env = getRuntimeEnv(workerEnv);
    const repo = getRepository(env);
    const cookies = parseCookieHeader(c.req.header('cookie'));

    // Check signed HttpOnly Admin session cookie first (needed for /api/admin/* separation)
    const adminSession = await verifySessionToken(cookies[ADMIN_SESSION_COOKIE_NAME], env);
    const adminSessionUid =
      adminSession && adminSession.provider === 'admin' ? adminSession.uid : null;

    if (path.startsWith('/api/admin/')) {
      if (!adminSessionUid) {
        return c.json({ error: 'Admin sign-in required.' }, 401);
      }
      const method = c.req.method.toUpperCase();
      if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
        const reqOrigin = c.req.header('origin');
        const siteUrlOverride = await repo.getSettingValue('site_url');
        const expectedOrigin = resolveSiteOrigin(c.req.raw, env, siteUrlOverride);
        const requestOrigin = new URL(c.req.url).origin;
        if (reqOrigin && reqOrigin !== expectedOrigin && reqOrigin !== requestOrigin) {
          return c.json({ error: 'Cross-origin request blocked.' }, 403);
        }
      }

      let adminUser = await repo.getUserByTgId(adminSessionUid);
      if (!adminUser) {
        adminUser = await repo.upsertUser({
          tg_user_id: adminSessionUid,
          username: 'admin',
          first_name: 'Admin',
          last_name: null,
          photo_url: null,
          start_param: null,
        });
      }
      c.set('env', env);
      c.set('repo', repo);
      c.set('user', adminUser);
      c.set('isAdmin', true);
      c.set('isPreview', false);
      c.set('authProvider', 'telegram');
      c.set('adminSessionUid', adminSessionUid);
      return next();
    }

    const initData =
      c.req.header('x-telegram-init-data') ||
      c.req.header('authorization')?.replace(/^tma\s+/i, '') ||
      '';

    const botToken = await resolveBotToken(repo, env);
    const sessionCookie = cookies[SESSION_COOKIE_NAME];

    let user: UserRecord | null = null;
    let authProvider: 'telegram' | 'google' = 'telegram';

    if (initData.trim()) {
      if (!botToken) {
        const adminClaimed = await repo.isAdminClaimed();
        return c.json(
          {
            error: adminClaimed
              ? 'Bot token is not configured yet. Sign in to /admin -> Bot Settings.'
              : 'Bot token is not configured yet. Claim Admin to configure your Bot Token.',
            setup_required: !adminClaimed,
            admin_claimed: adminClaimed,
            bot_configured: false,
          },
          401
        );
      }
      const verified = await verifyTelegramInitData(initData, botToken);
      if (!verified.ok || !verified.user) {
        return c.json({ error: verified.error || 'Telegram authentication failed.' }, 401);
      }
      user = await repo.upsertUser(verified.user);
      authProvider = 'telegram';
    } else if (sessionCookie) {
      const session = await verifySessionToken(sessionCookie, env);
      if (session) {
        const method = c.req.method.toUpperCase();
        if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
          const reqOrigin = c.req.header('origin');
          const siteUrlOverride = await repo.getSettingValue('site_url');
          const expectedOrigin = resolveSiteOrigin(c.req.raw, env, siteUrlOverride);
          const requestOrigin = new URL(c.req.url).origin;
          if (reqOrigin && reqOrigin !== expectedOrigin && reqOrigin !== requestOrigin) {
            return c.json({ error: 'Cross-origin request blocked.' }, 403);
          }
        }
        const existing = await repo.getUserByTgId(session.uid);
        if (existing) {
          user = existing;
          authProvider = 'google';
        }
      }
    }

    if (!user) {
      const adminClaimed = await repo.isAdminClaimed();
      return c.json(
        {
          error: !botToken && !adminClaimed
            ? 'Initial setup required. Claim Admin to open Bot Settings and connect your Telegram Bot.'
            : 'Please open this app in Telegram or sign in with Google.',
          setup_required: !botToken && !adminClaimed,
          admin_claimed: adminClaimed,
          bot_configured: Boolean(botToken),
        },
        401
      );
    }

    if (user.is_banned === 1) {
      return c.json({ error: 'This account has been suspended.' }, 403);
    }

    const isAdmin =
      Boolean(adminSessionUid) ||
      isAdminTelegramId(user.tg_user_id, env.ADMIN_TG_IDS, user.role);

    c.set('env', env);
    c.set('repo', repo);
    c.set('user', user);
    c.set('isAdmin', isAdmin);
    c.set('isPreview', false);
    c.set('authProvider', authProvider);
    c.set('adminSessionUid', adminSessionUid);
    return next();
  });

  // ---- Auth & Bootstrap ----
  app.get('/auth/me', async (c) => {
    const repo = c.get('repo');
    const env = c.get('env');
    const [config, adminClaimed, botToken] = await Promise.all([
      repo.getPublicConfig(env),
      repo.isAdminClaimed(),
      resolveBotToken(repo, env),
    ]);
    const origin = resolveSiteOrigin(c.req.raw, env, config.site_url);
    return c.json({
      user: c.get('user'),
      is_admin: c.get('isAdmin'),
      is_preview: false,
      auth_provider: c.get('authProvider'),
      admin_claimed: adminClaimed,
      bot_configured: Boolean(botToken),
      config: {
        ...config,
        admin_claimed: adminClaimed,
        bot_configured: Boolean(botToken),
        detected_origin: origin,
      },
    });
  });

  // ---- Analytics Summary (powers Analyst Card on Home & Admin) ----
  app.get('/analytics/summary', async (c) => {
    const repo = c.get('repo');
    const [tasks, deposits, withdrawals, creatorSubs] = await Promise.all([
      repo.listAllTasks(),
      repo.listDeposits(),
      repo.listWithdrawals(),
      repo.listSubmissionsForCreator(c.get('user').tg_user_id),
    ]);

    let totalSlots = 0;
    let completedSlots = 0;
    let remainingSlots = 0;
    let rewardSum = 0;
    const catMap = new Map<TaskCategory, AnalystCategoryMetric>();

    for (const t of tasks) {
      totalSlots += t.total_slots;
      completedSlots += t.completed_slots;
      remainingSlots += t.remaining_slots;
      rewardSum += t.reward_usdt;
      const cur = catMap.get(t.category) || {
        category: t.category,
        tasks: 0,
        completed_slots: 0,
        total_slots: 0,
        volume_usdt: 0,
      };
      cur.tasks += 1;
      cur.completed_slots += t.completed_slots;
      cur.total_slots += t.total_slots;
      cur.volume_usdt = roundUsdt(cur.volume_usdt + t.budget_usdt);
      catMap.set(t.category, cur);
    }

    let inflowTotal = 0;
    let outflowTotal = 0;
    for (const d of deposits) {
      if (d.status === 'confirmed') inflowTotal += d.amount_usdt;
    }
    for (const w of withdrawals) {
      if (w.status === 'approved') outflowTotal += w.amount_usdt;
    }

    const approvedSubs = creatorSubs.filter((s) => s.status === 'approved').length;
    const reviewedSubs = creatorSubs.filter((s) => s.status !== 'pending').length;
    const pendingReviews = creatorSubs.filter((s) => s.status === 'pending').length;

    const completionRate = totalSlots > 0 ? Math.round((completedSlots / totalSlots) * 100) : 0;
    const approvalRate = reviewedSubs > 0 ? Math.round((approvedSubs / reviewedSubs) * 100) : 100;
    const avgReward = tasks.length > 0 ? roundUsdt(rewardSum / tasks.length) : 0;

    const dayLabels = ['6d', '5d', '4d', '3d', '2d', '1d', 'Now'];
    const nowMs = Date.now();
    const dayMs = 86_400_000;
    const trend = dayLabels.map((label, idx) => {
      const start = nowMs - (7 - idx) * dayMs;
      const end = start + dayMs;
      let inflow = 0;
      let outflow = 0;
      for (const d of deposits) {
        if (d.status !== 'confirmed') continue;
        const t = Date.parse(d.created_at.includes('T') ? d.created_at : `${d.created_at.replace(' ', 'T')}Z`);
        if (t >= start && t < end) inflow += d.amount_usdt;
      }
      for (const w of withdrawals) {
        if (w.status !== 'approved') continue;
        const t = Date.parse(w.created_at.includes('T') ? w.created_at : `${w.created_at.replace(' ', 'T')}Z`);
        if (t >= start && t < end) outflow += w.amount_usdt;
      }
      for (const task of tasks) {
        const t = Date.parse(task.created_at.includes('T') ? task.created_at : `${task.created_at.replace(' ', 'T')}Z`);
        if (t >= start && t < end) inflow += roundUsdt(task.completed_slots * task.reward_usdt * 0.25);
      }
      return {
        label,
        inflow: roundUsdt(inflow),
        outflow: roundUsdt(outflow),
      };
    });

    const summary: AnalystSummary = {
      completion_rate_pct: completionRate,
      approval_rate_pct: approvalRate,
      net_flow_usdt: roundUsdt(inflowTotal - outflowTotal),
      avg_reward_usdt: avgReward,
      total_completed_slots: completedSlots,
      total_available_slots: remainingSlots,
      pending_reviews: pendingReviews,
      categories: Array.from(catMap.values()).sort((a, b) => b.volume_usdt - a.volume_usdt),
      trend,
    };

    return c.json({ summary });
  });

  // ---- Tasks (Earn, Post, Verify Join, Manual Screenshot Proof) ----
  app.get('/tasks', async (c) => {
    const repo = c.get('repo');
    const user = c.get('user');
    const category = c.req.query('category') || 'all';
    const tasks = await repo.listAvailableTasks(user.tg_user_id, category);
    return c.json({ tasks });
  });

  app.get('/tasks/mine', async (c) => {
    const repo = c.get('repo');
    const user = c.get('user');
    const [posted, submissions, myWork] = await Promise.all([
      repo.listMyPostedTasks(user.tg_user_id),
      repo.listSubmissionsForCreator(user.tg_user_id),
      repo.listSubmissionsForWorker(user.tg_user_id),
    ]);
    return c.json({ posted, submissions, my_work: myWork });
  });

  app.post('/tasks', async (c) => {
    const repo = c.get('repo');
    const user = c.get('user');
    const env = c.get('env');
    const parsed = createTaskSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: parsed.error.issues[0]?.message || 'Invalid task details.' }, 400);
    }

    const safeUrl = sanitizeHttpUrl(parsed.data.target_url);
    if (!safeUrl) {
      return c.json({ error: 'Target URL must start with https:// or http://.' }, 400);
    }

    const config = await repo.getPublicConfig(env);
    try {
      const task = await repo.createTask(
        {
          creator_tg_id: user.tg_user_id,
          title: parsed.data.title,
          description: parsed.data.description,
          category: parsed.data.category as TaskCategory,
          task_type: parsed.data.task_type as TaskVerificationType,
          chat_id: parsed.data.chat_id ? parsed.data.chat_id.trim() : null,
          target_url: safeUrl,
          proof_instructions: parsed.data.proof_instructions,
          reward_usdt: parsed.data.reward_usdt,
          total_slots: parsed.data.total_slots,
          auto_approve: parsed.data.auto_approve,
        },
        config.platform_fee_percent
      );
      const refreshedUser = await repo.getUserByTgId(user.tg_user_id);
      return c.json({ task, user: refreshedUser }, 201);
    } catch (err) {
      return c.json({ error: errorMessage(err) }, 400);
    }
  });

  // Auto Verify (`type: "auto_join"`): calls Telegram getChatMember API and instantly credits reward
  app.post('/tasks/:id/verify-join', async (c) => {
    const repo = c.get('repo');
    const user = c.get('user');
    const env = c.get('env');
    const taskId = Number(c.req.param('id'));
    if (!Number.isInteger(taskId) || taskId <= 0) {
      return c.json({ error: 'Invalid task ID.' }, 400);
    }

    const task = await repo.getTaskById(taskId);
    if (!task || task.status !== 'active') {
      return c.json({ error: 'Task is no longer active.' }, 404);
    }
    if (task.task_type !== 'auto_join') {
      return c.json({ error: 'This task does not use automatic channel verification.' }, 400);
    }
    if (!isValidTgId(user.tg_user_id)) {
      return c.json({ error: 'Open this Mini App inside Telegram to verify channel membership.' }, 400);
    }

    const chatId = extractChatIdFromTask(task.chat_id, task.target_url);
    if (!chatId) {
      return c.json({ error: 'Channel ID or @username is missing for this task.' }, 400);
    }

    const botToken = await resolveBotToken(repo, env);
    if (!botToken) {
      return c.json({ error: 'Bot token is not configured yet in Admin Settings.' }, 400);
    }

    try {
      const apiUrl =
        `https://api.telegram.org/bot${botToken.trim()}/getChatMember` +
        `?chat_id=${encodeURIComponent(chatId)}` +
        `&user_id=${encodeURIComponent(user.tg_user_id)}`;

      const tgRes = await fetch(apiUrl, { signal: AbortSignal.timeout(8000) });
      const tgJson = (await tgRes.json().catch(() => null)) as {
        ok?: boolean;
        description?: string;
        result?: { status?: string };
      } | null;

      if (!tgRes.ok || !tgJson?.ok) {
        return c.json(
          {
            error:
              'Could not verify membership right now. Make sure you joined the channel and the bot is added as an admin.',
          },
          400
        );
      }

      const memberStatus = String(tgJson.result?.status || '');
      if (!['member', 'administrator', 'creator'].includes(memberStatus)) {
        return c.json(
          { error: 'Membership not detected yet. Please join the channel/group first, then tap Verify.' },
          400
        );
      }

      const config = await repo.getPublicConfig(env);
      const result = await repo.completeVerifiedTask(
        task.id,
        user.tg_user_id,
        `Verified Telegram membership (${chatId})`,
        config.referral_bonus_percent
      );
      const refreshedUser = await repo.getUserByTgId(user.tg_user_id);

      return c.json({
        ok: true,
        verified: true,
        already_completed: result.already_completed,
        submission: result.submission,
        user: refreshedUser,
      });
    } catch (err) {
      return c.json({ error: errorMessage(err, 'Verification failed. Please try again.') }, 400);
    }
  });

  // Manual Verify (`type: "manual_ss"`) & general proof submission (with Base64 screenshot support)
  app.post('/tasks/:id/submit', async (c) => {
    const repo = c.get('repo');
    const user = c.get('user');
    const env = c.get('env');
    const taskId = Number(c.req.param('id'));
    if (!Number.isInteger(taskId) || taskId <= 0) {
      return c.json({ error: 'Invalid task ID.' }, 400);
    }

    const parsed = submitProofSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: parsed.error.issues[0]?.message || 'Please provide valid proof.' }, 400);
    }

    let safeProofUrl: string | null = null;
    if (parsed.data.proof_url) {
      safeProofUrl = sanitizeHttpUrl(parsed.data.proof_url);
      if (!safeProofUrl) {
        return c.json({ error: 'Proof URL must start with https:// or http://.' }, 400);
      }
    }

    let safeImageBase64: string | null = null;
    if (parsed.data.proof_image_base64) {
      const rawImg = parsed.data.proof_image_base64.trim();
      if (!DATA_IMAGE_REGEX.test(rawImg)) {
        return c.json({ error: 'Screenshot must be a compressed JPEG, PNG, or WebP image.' }, 400);
      }
      safeImageBase64 = rawImg;
    }

    const finalProofText =
      parsed.data.proof_text.trim() || (safeImageBase64 ? 'Screenshot proof attached' : '');
    if (finalProofText.length < 2) {
      return c.json({ error: 'Please attach a screenshot or enter proof details.' }, 400);
    }

    const config = await repo.getPublicConfig(env);
    try {
      const submission = await repo.submitTaskProof(
        taskId,
        user.tg_user_id,
        finalProofText,
        safeProofUrl,
        config.referral_bonus_percent,
        safeImageBase64
      );
      const refreshedUser = await repo.getUserByTgId(user.tg_user_id);
      return c.json({ submission, user: refreshedUser }, 201);
    } catch (err) {
      return c.json({ error: errorMessage(err) }, 400);
    }
  });

  app.post('/tasks/:id/cancel', async (c) => {
    const repo = c.get('repo');
    const user = c.get('user');
    const taskId = Number(c.req.param('id'));
    if (!Number.isInteger(taskId) || taskId <= 0) {
      return c.json({ error: 'Invalid task ID.' }, 400);
    }
    try {
      const result = await repo.deleteTaskAndRefund(taskId, user.tg_user_id, c.get('isAdmin'));
      const refreshedUser = await repo.getUserByTgId(user.tg_user_id);
      return c.json({ ...result, user: refreshedUser });
    } catch (err) {
      return c.json({ error: errorMessage(err) }, 400);
    }
  });

  app.post('/submissions/:id/review', async (c) => {
    const repo = c.get('repo');
    const user = c.get('user');
    const env = c.get('env');
    const submissionId = Number(c.req.param('id'));
    if (!Number.isInteger(submissionId) || submissionId <= 0) {
      return c.json({ error: 'Invalid submission ID.' }, 400);
    }

    const parsed = reviewSubmissionSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: 'Invalid review decision.' }, 400);
    }

    const config = await repo.getPublicConfig(env);
    try {
      const submission = await repo.reviewSubmission(
        submissionId,
        user.tg_user_id,
        c.get('isAdmin'),
        parsed.data.decision,
        parsed.data.note || null,
        config.referral_bonus_percent
      );
      return c.json({ submission });
    } catch (err) {
      return c.json({ error: errorMessage(err) }, 400);
    }
  });

  // ---- Wallet & BEP20 Deposits / Withdrawals ----
  app.get('/wallet', async (c) => {
    const repo = c.get('repo');
    const user = c.get('user');
    const env = c.get('env');
    const [transactions, deposits, withdrawals, config] = await Promise.all([
      repo.listTransactions(user.tg_user_id, 50),
      repo.listDeposits(user.tg_user_id),
      repo.listWithdrawals(user.tg_user_id),
      repo.getPublicConfig(env),
    ]);
    return c.json({ user, transactions, deposits, withdrawals, config });
  });

  app.post('/wallet/deposit/bep20', async (c) => {
    const repo = c.get('repo');
    const user = c.get('user');
    const env = c.get('env');
    const parsed = depositCreateSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: 'Enter a valid USDT amount.' }, 400);
    }

    const config = await repo.getPublicConfig(env);
    const amount = roundUsdt(parsed.data.amount_usdt);
    if (amount < config.min_deposit_usdt) {
      return c.json({ error: `Minimum deposit is ${config.min_deposit_usdt.toFixed(2)} USDT.` }, 400);
    }

    const tp = await resolveTakaPulseConfig(repo, env);
    if (tp.enabled) {
      if (!tp.baseUrl || !tp.brandKey) {
        return c.json(
          { error: 'TakaPulse is enabled, but App Base URL or Brand Key is missing in Admin Settings.' },
          400
        );
      }
      const allowHttpLocal = env.NODE_ENV !== 'production';
      if (!isSafeGatewayUrl(tp.baseUrl, allowHttpLocal)) {
        return c.json({ error: 'Payment gateway URL is not allowed.' }, 400);
      }

      const origin = resolveSiteOrigin(c.req.raw, env, config.site_url);
      try {
        const orderRef = `tb_${user.tg_user_id}_${Date.now()}`;
        const response = await fetch(`${tp.baseUrl}/api/v1/payment/create`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-API-Key': tp.brandKey,
            'X-Brand-Key': tp.brandKey,
          },
          body: JSON.stringify({
            amount,
            currency: 'USDT_BEP20',
            order_id: orderRef,
            customer_id: user.tg_user_id,
            customer_name: user.first_name,
            webhook_url: `${origin}/api/webhooks/takapulse`,
            callback_url: `${origin}/wallet`,
            description: `${config.site_name} wallet deposit (${amount} USDT)`,
          }),
          signal: AbortSignal.timeout(12000),
        });

        const payload = (await response.json().catch(() => null)) as Record<string, unknown> | null;
        if (!response.ok || !payload) {
          const msg =
            (payload?.message as string) ||
            (payload?.error as string) ||
            'Payment provider declined the request.';
          return c.json({ error: msg }, 502);
        }

        const dataObj = (payload.data as Record<string, unknown>) || payload;
        const checkoutRaw =
          (dataObj.checkout_url as string) || (dataObj.payment_url as string) || (dataObj.url as string) || '';
        const checkoutUrl = checkoutRaw ? sanitizeHttpUrl(checkoutRaw) : null;
        const depositAddr =
          (dataObj.deposit_address as string) ||
          (dataObj.wallet_address as string) ||
          config.bep20_deposit_address ||
          null;
        const providerPaymentId = String(
          dataObj.payment_id || dataObj.id || orderRef
        );

        const deposit = await repo.createDeposit({
          tg_user_id: user.tg_user_id,
          amount_usdt: amount,
          method: 'takapay_bep20',
          provider_payment_id: providerPaymentId,
          checkout_url: checkoutUrl,
          deposit_address: depositAddr,
          status: 'pending',
          meta_json: JSON.stringify({ order_id: orderRef }),
        });

        return c.json({ deposit, mode: tp.usingLegacy ? 'takapay_live' : 'takapulse_live' }, 201);
      } catch (err) {
        return c.json({ error: errorMessage(err, 'Unable to reach TakaPulse payment gateway.') }, 502);
      }
    }

    const deposit = await repo.createDeposit({
      tg_user_id: user.tg_user_id,
      amount_usdt: amount,
      method: 'manual_tx_hash',
      provider_payment_id: `inv_${user.tg_user_id}_${Date.now()}`,
      deposit_address: config.bep20_deposit_address || null,
      status: 'pending',
    });

    return c.json({
      deposit,
      mode: 'manual_tx_fallback',
      message: 'Send USDT (BEP20) to the address shown and submit your transaction hash to verify.',
    }, 201);
  });

  app.post('/wallet/deposit/verify-tx', async (c) => {
    const repo = c.get('repo');
    const user = c.get('user');
    const env = c.get('env');
    const parsed = verifyTxSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: 'Enter a valid BEP20 transaction hash and amount.' }, 400);
    }

    const txHash = parsed.data.tx_hash.trim();
    if (!isValidBep20TxHash(txHash)) {
      return c.json({ error: 'Transaction hash must be a 66-character 0x hex string.' }, 400);
    }

    const config = await repo.getPublicConfig(env);
    if (parsed.data.amount_usdt < config.min_deposit_usdt) {
      return c.json({ error: `Minimum deposit is ${config.min_deposit_usdt.toFixed(2)} USDT.` }, 400);
    }

    try {
      const deposit = await repo.confirmDepositByTxHash(
        user.tg_user_id,
        txHash,
        parsed.data.amount_usdt,
        config.bep20_deposit_address || null
      );
      return c.json({ deposit }, 201);
    } catch (err) {
      return c.json({ error: errorMessage(err) }, 400);
    }
  });

  app.post('/wallet/withdraw', async (c) => {
    const repo = c.get('repo');
    const user = c.get('user');
    const env = c.get('env');
    const parsed = withdrawSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: 'Enter a valid amount and BEP20 address.' }, 400);
    }

    if (!isValidBep20Address(parsed.data.bep20_address)) {
      return c.json({ error: 'BEP20 address must start with 0x and be 42 characters long.' }, 400);
    }

    const config = await repo.getPublicConfig(env);
    const amount = roundUsdt(parsed.data.amount_usdt);
    if (amount < config.min_withdraw_usdt) {
      return c.json({ error: `Minimum withdrawal is ${config.min_withdraw_usdt.toFixed(2)} USDT.` }, 400);
    }

    const fee = roundUsdt((amount * config.withdraw_fee_percent) / 100);
    const netAmount = roundUsdt(amount - fee);

    try {
      const withdrawal = await repo.createWithdrawal({
        tg_user_id: user.tg_user_id,
        amount_usdt: amount,
        fee_usdt: fee,
        net_amount_usdt: netAmount,
        bep20_address: parsed.data.bep20_address,
      });
      const refreshedUser = await repo.getUserByTgId(user.tg_user_id);
      return c.json({ withdrawal, user: refreshedUser }, 201);
    } catch (err) {
      return c.json({ error: errorMessage(err) }, 400);
    }
  });

  // ---- Profile ----
  app.get('/profile', async (c) => {
    const repo = c.get('repo');
    const user = c.get('user');
    const env = c.get('env');
    const [referrals, withdrawals, submissions, config] = await Promise.all([
      repo.getReferrals(user.tg_user_id),
      repo.listWithdrawals(user.tg_user_id),
      repo.listSubmissionsForWorker(user.tg_user_id),
      repo.getPublicConfig(env),
    ]);
    const referralLink = `https://t.me/${config.bot_username}?start=ref_${user.tg_user_id}`;
    return c.json({
      user,
      is_admin: c.get('isAdmin'),
      referral_link: referralLink,
      referrals,
      withdrawals,
      submissions,
      config,
    });
  });

  // ---- ADMIN PANEL ROUTES (Strictly protected by signed HttpOnly tb_admin_session cookie) ----
  app.get('/admin/overview', async (c) => {
    const overview = await c.get('repo').getAdminOverview();
    return c.json({ overview });
  });

  // Connect / Set Telegram Bot Webhook pointing to <current_origin>/api/bot/webhook
  app.post('/admin/bot/connect-webhook', async (c) => {
    const repo = c.get('repo');
    const env = c.get('env');
    const actor = c.get('user').tg_user_id;
    const body = (await c.req.json().catch(() => ({}))) as { bot_token?: string };

    if (body.bot_token && body.bot_token.trim() && !body.bot_token.includes('••')) {
      const encrypted = await encryptSecret(body.bot_token.trim(), env);
      await repo.upsertSetting('bot_token', encrypted, true, actor);
    }

    const botToken = await resolveBotToken(repo, env);
    if (!botToken) {
      return c.json({ error: 'Enter and save your Telegram Bot Token first.' }, 400);
    }

    const config = await repo.getPublicConfig(env);
    const origin = resolveSiteOrigin(c.req.raw, env, config.site_url);
    const webhookUrl = `${origin}/api/bot/webhook`;

    let webhookSecret = await decryptSecret(await repo.getSettingValue('bot_webhook_secret'), env);
    if (!webhookSecret) {
      webhookSecret = randomTokenHex(24);
      const encryptedSecret = await encryptSecret(webhookSecret, env);
      await repo.upsertSetting('bot_webhook_secret', encryptedSecret, true, actor);
    }

    try {
      // Auto-discover bot username via getMe
      let discoveredUsername = config.bot_username;
      const meRes = await fetch(`https://api.telegram.org/bot${botToken.trim()}/getMe`, {
        signal: AbortSignal.timeout(8000),
      });
      const meJson = (await meRes.json().catch(() => null)) as {
        ok?: boolean;
        result?: { username?: string };
      } | null;
      if (meRes.ok && meJson?.ok && meJson.result?.username) {
        discoveredUsername = meJson.result.username;
        await repo.upsertSetting('bot_username', discoveredUsername, false, actor);
      }

      const whRes = await fetch(`https://api.telegram.org/bot${botToken.trim()}/setWebhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: webhookUrl,
          secret_token: webhookSecret,
          allowed_updates: ['message'],
          drop_pending_updates: false,
        }),
        signal: AbortSignal.timeout(10000),
      });

      const whJson = (await whRes.json().catch(() => null)) as {
        ok?: boolean;
        description?: string;
      } | null;

      if (!whRes.ok || !whJson?.ok) {
        await repo.upsertSetting('bot_webhook_connected', 'false', false, actor);
        return c.json(
          { error: whJson?.description || 'Telegram rejected the webhook URL. Verify your Bot Token and HTTPS origin.' },
          400
        );
      }

      await repo.upsertSetting('bot_webhook_connected', 'true', false, actor);
      await repo.upsertSetting('bot_webhook_url', webhookUrl, false, actor);

      return c.json({
        ok: true,
        connected: true,
        webhook_url: webhookUrl,
        bot_username: discoveredUsername,
      });
    } catch {
      return c.json({ error: 'Unable to reach Telegram right now. Please try again.' }, 502);
    }
  });

  // Admin Tasks CRUD (supports all 3 task types: auto_join, view_redirect, manual_ss)
  app.get('/admin/tasks', async (c) => {
    const tasks = await c.get('repo').listAllTasks();
    return c.json({ tasks });
  });

  app.post('/admin/tasks', async (c) => {
    const repo = c.get('repo');
    const actor = c.get('user').tg_user_id;
    const parsed = createTaskSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: parsed.error.issues[0]?.message || 'Invalid task fields.' }, 400);
    }

    const safeUrl = sanitizeHttpUrl(parsed.data.target_url);
    if (!safeUrl) {
      return c.json({ error: 'Target URL must start with https:// or http://.' }, 400);
    }

    const taskType = parsed.data.task_type as TaskVerificationType;
    const category = (parsed.data.category || defaultCategoryForType(taskType)) as TaskCategory;

    try {
      const task = await repo.createTask(
        {
          creator_tg_id: actor,
          title: parsed.data.title,
          description: parsed.data.description,
          category,
          task_type: taskType,
          chat_id: parsed.data.chat_id ? parsed.data.chat_id.trim() : null,
          target_url: safeUrl,
          proof_instructions:
            parsed.data.proof_instructions ||
            (taskType === 'auto_join'
              ? 'Join the Telegram channel/group and tap Verify.'
              : taskType === 'view_redirect'
              ? 'Tap Open Post to view and earn instantly.'
              : 'Upload a screenshot showing completion.'),
          reward_usdt: parsed.data.reward_usdt,
          total_slots: parsed.data.total_slots,
          auto_approve: taskType !== 'manual_ss',
          skip_balance_debit: true,
          featured: parsed.data.featured,
        },
        0
      );
      return c.json({ task }, 201);
    } catch (err) {
      return c.json({ error: errorMessage(err) }, 400);
    }
  });

  app.patch('/admin/tasks/:id', async (c) => {
    const id = Number(c.req.param('id'));
    const parsed = adminTaskPatchSchema.safeParse(await c.req.json().catch(() => null));
    if (!Number.isInteger(id) || id <= 0 || !parsed.success) {
      return c.json({ error: 'Invalid task update.' }, 400);
    }

    let safeUrl: string | undefined;
    if (parsed.data.target_url !== undefined) {
      const checked = sanitizeHttpUrl(parsed.data.target_url);
      if (!checked) {
        return c.json({ error: 'Target URL must start with https:// or http://.' }, 400);
      }
      safeUrl = checked;
    }

    const task = await c.get('repo').updateTask(id, {
      status: parsed.data.status as TaskStatus | undefined,
      featured:
        parsed.data.featured === undefined ? undefined : parsed.data.featured ? 1 : 0,
      title: parsed.data.title,
      description: parsed.data.description,
      category: parsed.data.category as TaskCategory | undefined,
      task_type: parsed.data.task_type as TaskVerificationType | undefined,
      chat_id: parsed.data.chat_id,
      target_url: safeUrl,
      proof_instructions: parsed.data.proof_instructions,
      reward_usdt: parsed.data.reward_usdt,
      total_slots: parsed.data.total_slots,
      remaining_slots: parsed.data.remaining_slots,
    });
    if (!task) return c.json({ error: 'Task not found.' }, 404);
    return c.json({ task });
  });

  app.delete('/admin/tasks/:id', async (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: 'Invalid task ID.' }, 400);
    try {
      const res = await c.get('repo').deleteTaskAndRefund(id, c.get('user').tg_user_id, true);
      return c.json(res);
    } catch (err) {
      return c.json({ error: errorMessage(err) }, 400);
    }
  });

  // Admin Submissions Review Queue (Manual Screenshot Proof Approval/Rejection)
  app.get('/admin/submissions', async (c) => {
    const statusParam = c.req.query('status') as SubmissionStatus | undefined;
    const validStatus =
      statusParam && ['pending', 'approved', 'rejected'].includes(statusParam)
        ? statusParam
        : undefined;
    const submissions = await c.get('repo').listAllSubmissions(validStatus);
    return c.json({ submissions });
  });

  app.post('/admin/submissions/:id/review', async (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) {
      return c.json({ error: 'Invalid submission ID.' }, 400);
    }
    const parsed = reviewSubmissionSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: 'Invalid review decision.' }, 400);
    }
    const repo = c.get('repo');
    const config = await repo.getPublicConfig(c.get('env'));
    try {
      const submission = await repo.reviewSubmission(
        id,
        c.get('user').tg_user_id,
        true,
        parsed.data.decision,
        parsed.data.note || null,
        config.referral_bonus_percent
      );
      return c.json({ submission });
    } catch (err) {
      return c.json({ error: errorMessage(err) }, 400);
    }
  });

  app.get('/admin/users', async (c) => {
    const q = c.req.query('q') || '';
    const users = await c.get('repo').listUsers(q, 150);
    return c.json({ users });
  });

  app.post('/admin/users/:tgId/adjust', async (c) => {
    const tgId = c.req.param('tgId');
    if (!isValidTgId(tgId) && !/^g_[a-zA-Z0-9]{4,32}$/.test(tgId)) {
      return c.json({ error: 'Invalid user ID.' }, 400);
    }
    const parsed = adminAdjustSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: parsed.error.issues[0]?.message || 'Invalid adjustment.' }, 400);
    }
    try {
      const updated = await c
        .get('repo')
        .adjustUserBalance(
          tgId,
          parsed.data.amount_delta,
          'admin_adjustment',
          `Admin adjustment: ${parsed.data.note}`,
          'admin',
          c.get('user').tg_user_id
        );
      return c.json({ user: updated });
    } catch (err) {
      return c.json({ error: errorMessage(err) }, 400);
    }
  });

  app.post('/admin/users/:tgId/ban', async (c) => {
    const tgId = c.req.param('tgId');
    if (!isValidTgId(tgId) && !/^g_[a-zA-Z0-9]{4,32}$/.test(tgId)) {
      return c.json({ error: 'Invalid user ID.' }, 400);
    }
    const body = (await c.req.json().catch(() => ({}))) as { banned?: boolean };
    const banned = Boolean(body?.banned);
    const updated = await c.get('repo').setUserBan(tgId, banned);
    if (!updated) return c.json({ error: 'User not found.' }, 404);
    return c.json({ user: updated });
  });

  app.get('/admin/deposits', async (c) => {
    const deposits = await c.get('repo').listDeposits();
    return c.json({ deposits });
  });

  app.post('/admin/deposits/:id/confirm', async (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: 'Invalid deposit ID.' }, 400);
    const body = (await c.req.json().catch(() => ({}))) as { tx_hash?: string };
    const txHash = typeof body?.tx_hash === 'string' && body.tx_hash.trim() ? body.tx_hash.trim() : null;
    if (txHash && !isValidBep20TxHash(txHash)) {
      return c.json({ error: 'Invalid BEP20 transaction hash.' }, 400);
    }
    const deposit = await c.get('repo').confirmDepositById(id, txHash);
    if (!deposit) return c.json({ error: 'Deposit not found.' }, 404);
    return c.json({ deposit });
  });

  app.post('/admin/deposits/:id/fail', async (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: 'Invalid deposit ID.' }, 400);
    const deposit = await c.get('repo').markDepositFailed(id);
    if (!deposit) return c.json({ error: 'Deposit not found.' }, 404);
    return c.json({ deposit });
  });

  app.get('/admin/withdrawals', async (c) => {
    const withdrawals = await c.get('repo').listWithdrawals();
    return c.json({ withdrawals });
  });

  app.post('/admin/withdrawals/:id', async (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: 'Invalid withdrawal ID.' }, 400);
    const parsed = adminWithdrawalSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Invalid withdrawal update.' }, 400);
    try {
      const withdrawal = await c.get('repo').processWithdrawal(
        id,
        parsed.data.decision,
        parsed.data.tx_hash || null,
        parsed.data.admin_note || null
      );
      return c.json({ withdrawal });
    } catch (err) {
      return c.json({ error: errorMessage(err) }, 400);
    }
  });

  // ---- Admin TakaPulse Payment Gateway Settings ----
  app.get('/admin/payment-settings', async (c) => {
    const repo = c.get('repo');
    const env = c.get('env');
    const [rawEnabled, rawBaseUrl, rawBrandKey, siteUrlVal] = await Promise.all([
      repo.getSettingValue('takapulse_enabled'),
      repo.getSettingValue('takapulse_base_url'),
      repo.getSettingValue('takapulse_brand_key'),
      repo.getSettingValue('site_url'),
    ]);

    const decryptedKey = await decryptSecret(rawBrandKey, env);
    const effectiveBaseUrl = (rawBaseUrl || env.TAKAPULSE_BASE_URL || '').trim().replace(/\/+$/, '');
    const hasBrandKey = Boolean((decryptedKey || env.TAKAPULSE_BRAND_KEY || '').trim());
    const detectedOrigin = resolveSiteOrigin(c.req.raw, env, siteUrlVal);

    return c.json({
      takapulse_enabled: rawEnabled === '1',
      takapulse_base_url: effectiveBaseUrl,
      has_brand_key: hasBrandKey,
      webhook_url: `${detectedOrigin}/api/webhooks/takapulse`,
    });
  });

  app.post('/admin/payment-settings', async (c) => {
    const repo = c.get('repo');
    const env = c.get('env');
    const actor = c.get('user').tg_user_id;
    const parsed = takaPulseSettingsSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json(
        { error: parsed.error.issues[0]?.message || 'Invalid TakaPulse payment settings.' },
        400
      );
    }

    const enabled =
      parsed.data.takapulse_enabled === true ||
      parsed.data.takapulse_enabled === '1' ||
      parsed.data.takapulse_enabled === 'true';
    const normalizedBaseUrl = parsed.data.takapulse_base_url.trim().replace(/\/+$/, '');

    if (
      normalizedBaseUrl !== '' &&
      !isSafeGatewayUrl(normalizedBaseUrl, env.NODE_ENV !== 'production')
    ) {
      return c.json({ error: 'App Base URL must be a valid public HTTPS URL.' }, 400);
    }

    await repo.upsertSetting('takapulse_enabled', enabled ? '1' : '0', false, actor);
    await repo.upsertSetting('takapulse_base_url', normalizedBaseUrl, false, actor);

    const newKey = parsed.data.takapulse_brand_key.trim();
    if (newKey && !newKey.includes('••')) {
      const encrypted = await encryptSecret(newKey, env);
      await repo.upsertSetting('takapulse_brand_key', encrypted, true, actor);
    }

    const storedKey = await repo.getSettingValue('takapulse_brand_key');
    const decryptedKey = await decryptSecret(storedKey, env);
    const hasBrandKey = Boolean((decryptedKey || env.TAKAPULSE_BRAND_KEY || '').trim());

    return c.json({
      ok: true,
      takapulse_enabled: enabled,
      takapulse_base_url: normalizedBaseUrl,
      has_brand_key: hasBrandKey,
    });
  });

  app.get('/admin/settings', async (c) => {
    const repo = c.get('repo');
    const env = c.get('env');
    const items = await repo.getSettings();
    const siteUrlVal = items.find((i) => i.key === 'site_url')?.value || '';
    const detectedOrigin = resolveSiteOrigin(c.req.raw, env, siteUrlVal);

    const mapped = await Promise.all(
      items.map(async (item) => {
        if (item.is_secret === 1) {
          const decrypted = await decryptSecret(item.value, env);
          const envFallback =
            item.key === 'bot_token'
              ? env.TELEGRAM_BOT_TOKEN || env.BOT_TOKEN
              : item.key === 'takapulse_brand_key'
              ? env.TAKAPULSE_BRAND_KEY
              : item.key === 'payment_gateway_api_key'
              ? env.PAYMENT_GATEWAY_API_KEY
              : item.key === 'google_client_secret'
              ? env.GOOGLE_CLIENT_SECRET
              : '';
          const effective = decrypted || envFallback || '';
          return {
            ...item,
            value:
              item.key === 'google_client_secret' || item.key === 'takapulse_brand_key'
                ? ''
                : maskSecret(effective),
            configured: Boolean(effective.trim()),
          };
        }
        return { ...item, configured: Boolean(item.value.trim()) };
      })
    );
    return c.json({ settings: mapped, detected_origin: detectedOrigin });
  });

  app.put('/admin/settings', async (c) => {
    const repo = c.get('repo');
    const env = c.get('env');
    const actor = c.get('user').tg_user_id;
    const parsed = adminSettingsSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: parsed.error.issues[0]?.message || 'Invalid settings payload.' }, 400);
    }

    const d = parsed.data;
    if (d.payment_gateway_url !== undefined && d.payment_gateway_url !== '') {
      if (!isSafeGatewayUrl(d.payment_gateway_url, env.NODE_ENV !== 'production')) {
        return c.json({ error: 'Payment gateway URL must be a valid public HTTPS URL.' }, 400);
      }
      await repo.upsertSetting('payment_gateway_url', d.payment_gateway_url, false, actor);
    } else if (d.payment_gateway_url === '') {
      await repo.upsertSetting('payment_gateway_url', '', false, actor);
    }

    if (d.site_url !== undefined) {
      const cleanedSiteUrl = d.site_url.replace(/\/+$/, '');
      if (cleanedSiteUrl !== '' && !isSafeGatewayUrl(cleanedSiteUrl, env.NODE_ENV !== 'production')) {
        return c.json({ error: 'Site URL override must be a valid HTTPS origin.' }, 400);
      }
      await repo.upsertSetting('site_url', cleanedSiteUrl, false, actor);
    }

    if (d.bep20_deposit_address !== undefined) {
      if (d.bep20_deposit_address !== '' && !isValidBep20Address(d.bep20_deposit_address)) {
        return c.json({ error: 'Deposit address must be a valid 42-char 0x BEP20 address.' }, 400);
      }
      await repo.upsertSetting('bep20_deposit_address', d.bep20_deposit_address, false, actor);
    }

    // Encrypt all sensitive credentials at rest with Web Crypto AES-GCM
    if (d.bot_token && !d.bot_token.includes('••')) {
      const encrypted = await encryptSecret(d.bot_token, env);
      await repo.upsertSetting('bot_token', encrypted, true, actor);
    }
    if (d.payment_gateway_api_key && !d.payment_gateway_api_key.includes('••')) {
      const encrypted = await encryptSecret(d.payment_gateway_api_key, env);
      await repo.upsertSetting('payment_gateway_api_key', encrypted, true, actor);
    }
    if (d.google_client_secret && !d.google_client_secret.includes('••')) {
      const encrypted = await encryptSecret(d.google_client_secret, env);
      await repo.upsertSetting('google_client_secret', encrypted, true, actor);
    }

    if (d.site_name !== undefined) {
      await repo.upsertSetting('site_name', d.site_name, false, actor);
    }
    if (d.site_tagline !== undefined) {
      await repo.upsertSetting('site_tagline', d.site_tagline, false, actor);
    }
    if (d.google_login_enabled !== undefined) {
      const enabled =
        d.google_login_enabled === true || d.google_login_enabled === 'true';
      await repo.upsertSetting('google_login_enabled', enabled ? 'true' : 'false', false, actor);
    }
    if (d.google_client_id !== undefined) {
      await repo.upsertSetting('google_client_id', d.google_client_id, false, actor);
    }

    const numericKeys: Array<[keyof typeof d, string]> = [
      ['min_deposit_usdt', 'min_deposit_usdt'],
      ['min_withdraw_usdt', 'min_withdraw_usdt'],
      ['withdraw_fee_percent', 'withdraw_fee_percent'],
      ['referral_bonus_percent', 'referral_bonus_percent'],
      ['platform_fee_percent', 'platform_fee_percent'],
    ];
    for (const [prop, dbKey] of numericKeys) {
      const v = d[prop];
      if (typeof v === 'number' && Number.isFinite(v)) {
        await repo.upsertSetting(dbKey, String(v), false, actor);
      }
    }

    if (d.support_handle !== undefined) {
      await repo.upsertSetting('support_handle', d.support_handle.replace(/^@/, ''), false, actor);
    }
    if (d.bot_username !== undefined) {
      await repo.upsertSetting('bot_username', d.bot_username.replace(/^@/, ''), false, actor);
    }

    return c.json({ ok: true });
  });

  // ---- Admin Site Branding Media Upload (Logo & Favicon) ----
  app.post('/admin/branding/upload', async (c) => {
    const repo = c.get('repo');
    const env = c.get('env');
    const actor = c.get('user').tg_user_id;
    const parsed = brandingUploadSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: 'Invalid image upload payload.' }, 400);
    }

    const { kind, mime_type, data_base64 } = parsed.data;
    const allowedMap = kind === 'logo' ? LOGO_MIMES : FAVICON_MIMES;
    const ext = allowedMap.get(mime_type.toLowerCase());
    if (!ext) {
      return c.json(
        {
          error:
            kind === 'logo'
              ? 'Logo must be PNG, JPG, SVG, or WebP.'
              : 'Favicon must be PNG, ICO, or SVG.',
        },
        400
      );
    }

    let bytes: Uint8Array;
    try {
      bytes = base64ToBytes(data_base64);
    } catch {
      return c.json({ error: 'Could not decode uploaded image.' }, 400);
    }

    const maxBytes = kind === 'logo' ? 1_500_000 : 512_000;
    if (bytes.byteLength === 0 || bytes.byteLength > maxBytes) {
      return c.json(
        { error: `File size must be under ${kind === 'logo' ? '1.5 MB' : '512 KB'}.` },
        400
      );
    }

    let finalBytes = bytes;
    if (ext === 'svg') {
      const sanitized = sanitizeSvgString(new TextDecoder().decode(bytes));
      finalBytes = new TextEncoder().encode(sanitized);
    }

    let storedUrl = '';
    if (env.MEDIA_BUCKET) {
      const prefix = (env.R2_MEDIA_PREFIX || 'branding').replace(/^\/+|\/+$/g, '');
      const key = `${prefix}/${kind}-${Date.now()}.${ext}`;
      await env.MEDIA_BUCKET.put(key, finalBytes, {
        httpMetadata: { contentType: mime_type.toLowerCase() },
      });
      const publicBase = (env.R2_PUBLIC_BASE_URL || '').trim().replace(/\/+$/, '');
      storedUrl = publicBase ? `${publicBase}/${key}` : `/api/media/${key}`;
    } else {
      storedUrl = `data:${mime_type.toLowerCase()};base64,${bytesToBase64(finalBytes)}`;
    }

    const settingKey = kind === 'logo' ? 'site_logo_url' : 'site_favicon_url';
    await repo.upsertSetting(settingKey, storedUrl, false, actor);
    return c.json({ ok: true, url: storedUrl });
  });

  app.delete('/admin/branding/:kind', async (c) => {
    const kind = c.req.param('kind');
    if (kind !== 'logo' && kind !== 'favicon') {
      return c.json({ error: 'Invalid branding asset type.' }, 400);
    }
    const settingKey = kind === 'logo' ? 'site_logo_url' : 'site_favicon_url';
    await c.get('repo').upsertSetting(settingKey, '', false, c.get('user').tg_user_id);
    return c.json({ ok: true });
  });

  // ---- Admin-Only Managed Release Updates ----
  app.get('/admin/check-update', async (c) => {
    const env = c.get('env');
    const currentVersion = (env.APP_VERSION || '1.0.0').trim() || '1.0.0';
    const packageSlug = (env.PACKAGE_SLUG || '').trim();
    const masterPanelUrl = (env.MASTER_PANEL_URL || '').trim().replace(/\/+$/, '');
    const canTrigger = Boolean((env.DEPLOYMENT_UPDATE_TOKEN || '').trim());

    const fallback = {
      update_available: false,
      current_version: currentVersion,
      latest_version: currentVersion,
      release_notes: '',
      can_trigger_update: canTrigger,
    };

    if (
      !masterPanelUrl ||
      !packageSlug ||
      !isSafeGatewayUrl(masterPanelUrl, env.NODE_ENV !== 'production')
    ) {
      return c.json(fallback);
    }

    try {
      const checkUrl =
        `${masterPanelUrl}/api/public/version` +
        `?slug=${encodeURIComponent(packageSlug)}` +
        `&current=${encodeURIComponent(currentVersion)}`;

      const response = await fetch(checkUrl, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(3000),
      });

      if (!response.ok) {
        return c.json(fallback);
      }

      const payload = (await response.json().catch(() => null)) as Record<string, unknown> | null;
      if (!payload) {
        return c.json(fallback);
      }

      const data = (payload.data as Record<string, unknown>) || payload;
      const latestRaw = data.latest_version ?? data.latestVersion ?? data.version ?? currentVersion;
      const latestVersion = String(latestRaw || currentVersion).trim();
      const updateAvailable = Boolean(
        data.update_available ?? data.updateAvailable ?? (latestVersion !== currentVersion)
      );
      const rawNotes = String(
        data.release_notes ?? data.releaseNotes ?? data.notes ?? data.changelog ?? ''
      )
        .replace(/https?:\/\/\S+/gi, '')
        .replace(/\b(github|git|repo|repository|commit|branch|workflow)\b/gi, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 260);

      return c.json({
        update_available: updateAvailable,
        current_version: currentVersion,
        latest_version: latestVersion,
        release_notes: rawNotes,
        can_trigger_update: canTrigger,
      });
    } catch {
      return c.json(fallback);
    }
  });

  app.post('/admin/trigger-update', async (c) => {
    const env = c.get('env');
    const currentVersion = (env.APP_VERSION || '1.0.0').trim() || '1.0.0';
    const packageSlug = (env.PACKAGE_SLUG || '').trim();
    const masterPanelUrl = (env.MASTER_PANEL_URL || '').trim().replace(/\/+$/, '');
    const updateToken = (env.DEPLOYMENT_UPDATE_TOKEN || '').trim();

    if (!masterPanelUrl || !updateToken) {
      return c.json({ error: 'Automatic updates are not enabled for this site yet.' }, 400);
    }

    if (!isSafeGatewayUrl(masterPanelUrl, env.NODE_ENV !== 'production')) {
      return c.json({ error: 'Update service address is not valid.' }, 400);
    }

    try {
      const response = await fetch(`${masterPanelUrl}/api/client/request-update`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${updateToken}`,
          'X-Update-Token': updateToken,
        },
        body: JSON.stringify({
          slug: packageSlug || undefined,
          current_version: currentVersion,
          requested_by: c.get('user').tg_user_id,
        }),
        signal: AbortSignal.timeout(15000),
      });

      if (!response.ok) {
        return c.json(
          { error: 'Unable to start the update right now. Please try again shortly.' },
          502
        );
      }

      return c.json({
        ok: true,
        status: 'updating',
        message: 'Update started. Your site will refresh automatically in a moment.',
      });
    } catch {
      return c.json(
        { error: 'Update request timed out. Please try again in a moment.' },
        504
      );
    }
  });

  return app;
}
