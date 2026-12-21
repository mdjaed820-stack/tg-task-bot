import type { TaskBotEnv } from './db/types';
import { constantTimeEqual } from './security';

const ENC_PREFIX = 'enc:v1:';
const SESSION_TTL_SEC = 60 * 60 * 24 * 7; // 7 days

const globalCrypto = globalThis as typeof globalThis & {
  __taskBotFallbackSecret?: string;
};

function getMasterSecret(env: TaskBotEnv): string {
  const configured =
    env.SETTINGS_ENCRYPTION_KEY?.trim() ||
    env.SESSION_SECRET?.trim() ||
    env.TELEGRAM_BOT_TOKEN?.trim() ||
    env.BOT_TOKEN?.trim() ||
    env.DEPLOYMENT_UPDATE_TOKEN?.trim();

  if (configured) return configured;

  if (!globalCrypto.__taskBotFallbackSecret) {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    globalCrypto.__taskBotFallbackSecret = bytesToBase64Url(bytes);
  }
  return globalCrypto.__taskBotFallbackSecret;
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + '='.repeat(padLen));
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function deriveAesKey(env: TaskBotEnv): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const digest = await crypto.subtle.digest(
    'SHA-256',
    enc.encode(`taskbot:aes-gcm:v1:${getMasterSecret(env)}`)
  );
  return crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, [
    'encrypt',
    'decrypt',
  ]);
}

async function deriveHmacKey(env: TaskBotEnv, purpose: string): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const digest = await crypto.subtle.digest(
    'SHA-256',
    enc.encode(`taskbot:${purpose}:v1:${getMasterSecret(env)}`)
  );
  return crypto.subtle.importKey(
    'raw',
    digest,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
}

export async function encryptSecret(plaintext: string, env: TaskBotEnv): Promise<string> {
  const clean = plaintext.trim();
  if (!clean) return '';
  if (clean.startsWith(ENC_PREFIX)) return clean;

  const key = await deriveAesKey(env);
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const encoded = new TextEncoder().encode(clean);
  const cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);
  return `${ENC_PREFIX}${bytesToBase64Url(iv)}:${bytesToBase64Url(new Uint8Array(cipherBuf))}`;
}

export async function decryptSecret(stored: string | null | undefined, env: TaskBotEnv): Promise<string> {
  if (!stored) return '';
  if (!stored.startsWith(ENC_PREFIX)) return stored;

  try {
    const rest = stored.slice(ENC_PREFIX.length);
    const sep = rest.indexOf(':');
    if (sep <= 0) return '';
    const iv = base64UrlToBytes(rest.slice(0, sep));
    const data = base64UrlToBytes(rest.slice(sep + 1));
    const key = await deriveAesKey(env);
    const plainBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv.slice() },
      key,
      data.slice()
    );
    return new TextDecoder().decode(plainBuf);
  } catch {
    return '';
  }
}

export interface SignedSessionPayload {
  uid: string;
  provider: 'google' | 'telegram' | 'admin';
  email?: string | null;
  exp: number;
}

export async function signSessionToken(
  payload: Omit<SignedSessionPayload, 'exp'>,
  env: TaskBotEnv,
  ttlSeconds = SESSION_TTL_SEC
): Promise<string> {
  const full: SignedSessionPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const body = bytesToBase64Url(new TextEncoder().encode(JSON.stringify(full)));
  const key = await deriveHmacKey(env, 'session');
  const sigBuf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body));
  return `${body}.${bytesToBase64Url(new Uint8Array(sigBuf))}`;
}

export async function verifySessionToken(
  token: string | null | undefined,
  env: TaskBotEnv
): Promise<SignedSessionPayload | null> {
  if (!token) return null;
  const dot = token.indexOf('.');
  if (dot <= 0) return null;
  const body = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!body || !sig) return null;

  try {
    const key = await deriveHmacKey(env, 'session');
    const expectedBuf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body));
    const expectedSig = bytesToBase64Url(new Uint8Array(expectedBuf));
    if (!constantTimeEqual(expectedSig, sig)) return null;

    const json = new TextDecoder().decode(base64UrlToBytes(body));
    const parsed = JSON.parse(json) as SignedSessionPayload;
    if (!parsed?.uid || !parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function sha256Base64Url(value: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return bytesToBase64Url(new Uint8Array(buf));
}

export function randomTokenHex(byteLen = 24): string {
  const bytes = new Uint8Array(byteLen);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}
