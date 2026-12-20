import type { TaskBotEnv } from './db/types';
import { isSafeGatewayUrl } from './security';
import { randomTokenHex, sha256Base64Url } from './crypto';
import { constantTimeEqual } from './security';

const STATE_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_STATES = 500;

interface PendingOAuthState {
  nonceHash: string;
  redirectUri: string;
  mode: 'popup' | 'redirect';
  expiresAt: number;
}

const globalOAuth = globalThis as typeof globalThis & {
  __tbGoogleOAuthStates?: Map<string, PendingOAuthState>;
};

const pendingStates = (globalOAuth.__tbGoogleOAuthStates ??= new Map());

export const OAUTH_NONCE_COOKIE = 'tb_google_oauth_nonce';
export const SESSION_COOKIE_NAME = 'tb_session';
export const ADMIN_SESSION_COOKIE_NAME = 'tb_admin_session';

export function resolveSiteOrigin(
  request: Request,
  env: TaskBotEnv,
  siteUrlOverride?: string | null
): string {
  const override = (siteUrlOverride || '').trim().replace(/\/+$/, '');
  if (override && isSafeGatewayUrl(override, env.NODE_ENV !== 'production')) {
    try {
      return new URL(override).origin;
    } catch {
      // ignore invalid override
    }
  }

  const envAppUrl = (env.APP_URL || '').trim().replace(/\/+$/, '');
  if (envAppUrl && envAppUrl !== 'MY_APP_URL') {
    try {
      const parsed = new URL(envAppUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // ignore malformed APP_URL
    }
  }

  const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || 'https';
  if (forwardedHost && !forwardedHost.startsWith('localhost')) {
    try {
      return new URL(`${forwardedProto}://${forwardedHost}`).origin;
    } catch {
      // fallback to request.url
    }
  }

  return new URL(request.url).origin;
}

export function parseCookieHeader(header: string | null | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  const parts = header.split(';');
  for (const part of parts) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

export function buildCookieHeader(
  name: string,
  value: string,
  options: {
    maxAge: number;
    path?: string;
    isHttps: boolean;
  }
): string {
  const attrs = [
    `${name}=${encodeURIComponent(value)}`,
    `Path=${options.path || '/'}`,
    `Max-Age=${options.maxAge}`,
    'HttpOnly',
  ];
  if (options.isHttps) {
    attrs.push('Secure', 'SameSite=None');
  } else {
    attrs.push('SameSite=Lax');
  }
  return attrs.join('; ');
}

export async function createGoogleOAuthState(
  redirectUri: string,
  mode: 'popup' | 'redirect'
): Promise<{ state: string; nonce: string }> {
  const now = Date.now();
  for (const [k, v] of pendingStates.entries()) {
    if (v.expiresAt <= now) pendingStates.delete(k);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldest = pendingStates.keys().next().value;
    if (!oldest) break;
    pendingStates.delete(oldest);
  }

  const state = randomTokenHex(24);
  const nonce = randomTokenHex(24);
  const nonceHash = await sha256Base64Url(nonce);
  pendingStates.set(state, {
    nonceHash,
    redirectUri,
    mode,
    expiresAt: now + STATE_TTL_MS,
  });
  return { state, nonce };
}

export async function consumeGoogleOAuthState(
  state: string | undefined,
  cookieNonce: string | undefined
): Promise<{ valid: boolean; redirectUri?: string; mode?: 'popup' | 'redirect' }> {
  if (!state || !cookieNonce) return { valid: false };
  const entry = pendingStates.get(state);
  if (!entry) return { valid: false };
  pendingStates.delete(state);
  if (entry.expiresAt <= Date.now()) return { valid: false };

  const actualHash = await sha256Base64Url(cookieNonce);
  if (!constantTimeEqual(entry.nonceHash, actualHash)) {
    return { valid: false };
  }
  return { valid: true, redirectUri: entry.redirectUri, mode: entry.mode };
}

export function renderGoogleCallbackHtml(success: boolean, errorMessage?: string): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS' }
    : { type: 'OAUTH_AUTH_ERROR', error: errorMessage || 'Sign-in could not be completed.' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const title = success ? 'Signed in' : 'Sign-in error';
  const copy = success
    ? 'Authentication complete. Returning to the app…'
    : 'Unable to complete sign-in. You can close this window and try again.';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${title}</title>
  <style>
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #07090f; color: #e2e8f0; font-family: system-ui, -apple-system, sans-serif; }
    p { font-size: 14px; color: #94a3b8; text-align: center; padding: 24px; }
  </style>
</head>
<body>
  <script>
    (function () {
      var msg = ${safeJson};
      if (window.opener) {
        window.opener.postMessage(msg, window.location.origin);
        window.close();
      } else {
        window.location.replace(${success ? "'/'" : "'/login?error=google_failed'"});
      }
    })();
  </script>
  <p>${copy}</p>
</body>
</html>`;
}
