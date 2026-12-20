import { constantTimeEqual, isValidTgId } from './security';

export interface TelegramAuthUser {
  tg_user_id: string;
  username: string | null;
  first_name: string;
  last_name: string | null;
  photo_url: string | null;
  start_param: string | null;
  is_preview: boolean;
}

export interface VerifyTelegramResult {
  ok: boolean;
  user?: TelegramAuthUser;
  error?: string;
}

export const PREVIEW_USER: TelegramAuthUser = {
  tg_user_id: '749201884',
  username: 'ariyan_dev',
  first_name: 'Ariyan',
  last_name: 'Rahman',
  photo_url: null,
  start_param: null,
  is_preview: true,
};

function bytesToHex(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

async function hmacSha256(key: ArrayBuffer | Uint8Array, message: string): Promise<ArrayBuffer> {
  const enc = new TextEncoder();
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    key instanceof Uint8Array ? key.slice() : key,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  return crypto.subtle.sign('HMAC', cryptoKey, enc.encode(message));
}

export async function verifyTelegramInitData(
  initDataRaw: string,
  botToken: string,
  maxAgeSeconds = 86400
): Promise<VerifyTelegramResult> {
  if (!initDataRaw || !initDataRaw.trim()) {
    return { ok: false, error: 'Missing Telegram initData.' };
  }
  if (!botToken || !botToken.trim()) {
    return { ok: false, error: 'Bot authentication is not configured yet.' };
  }

  try {
    const params = new URLSearchParams(initDataRaw);
    const providedHash = params.get('hash');
    if (!providedHash || !/^[a-f0-9]{64}$/i.test(providedHash)) {
      return { ok: false, error: 'Invalid Telegram signature format.' };
    }

    const pairs: string[] = [];
    params.forEach((value, key) => {
      if (key !== 'hash') {
        pairs.push(`${key}=${value}`);
      }
    });
    pairs.sort((a, b) => a.localeCompare(b));
    const dataCheckString = pairs.join('\n');

    const enc = new TextEncoder();
    const secretKey = await hmacSha256(enc.encode('WebAppData'), botToken.trim());
    const signature = await hmacSha256(secretKey, dataCheckString);
    const computedHash = bytesToHex(signature);

    if (!constantTimeEqual(computedHash, providedHash.toLowerCase())) {
      return { ok: false, error: 'Telegram signature verification failed.' };
    }

    const authDateStr = params.get('auth_date');
    const authDate = authDateStr ? Number(authDateStr) : 0;
    const nowSec = Math.floor(Date.now() / 1000);
    if (!authDate || Number.isNaN(authDate) || nowSec - authDate > maxAgeSeconds) {
      return { ok: false, error: 'Telegram session expired. Please reopen the app.' };
    }

    const userRaw = params.get('user');
    if (!userRaw) {
      return { ok: false, error: 'Missing Telegram user payload.' };
    }

    const parsed = JSON.parse(userRaw) as {
      id?: number | string;
      username?: string;
      first_name?: string;
      last_name?: string;
      photo_url?: string;
    };

    const tgId = parsed.id !== undefined ? String(parsed.id) : '';
    if (!isValidTgId(tgId)) {
      return { ok: false, error: 'Invalid Telegram user identifier.' };
    }

    const safePhoto =
      parsed.photo_url && parsed.photo_url.startsWith('https://') ? parsed.photo_url : null;

    const rawStart = params.get('start_param');
    const refId = rawStart && rawStart.startsWith('ref_') ? rawStart.slice(4) : rawStart;

    return {
      ok: true,
      user: {
        tg_user_id: tgId,
        username: parsed.username ? String(parsed.username).slice(0, 64) : null,
        first_name: parsed.first_name ? String(parsed.first_name).slice(0, 80) : 'User',
        last_name: parsed.last_name ? String(parsed.last_name).slice(0, 80) : null,
        photo_url: safePhoto,
        start_param: refId && isValidTgId(refId) ? refId : null,
        is_preview: false,
      },
    };
  } catch {
    return { ok: false, error: 'Malformed Telegram authentication payload.' };
  }
}

export function isAdminTelegramId(
  tgUserId: string,
  adminIdsCsv: string | undefined,
  allowPreviewAdmin: boolean,
  isPreview: boolean
): boolean {
  const list = (adminIdsCsv || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

  if (list.length > 0) {
    return list.includes(tgUserId);
  }

  return allowPreviewAdmin && isPreview;
}
