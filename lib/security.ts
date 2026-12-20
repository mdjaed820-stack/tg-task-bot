import { roundUsdt } from './types';

export function sanitizeHttpUrl(raw: string): string | null {
  try {
    const trimmed = raw.trim();
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function isSafeGatewayUrl(raw: string, allowHttpLocal = false): boolean {
  try {
    const parsed = new URL(raw.trim());
    const host = parsed.hostname.toLowerCase();

    if (
      host === '169.254.169.254' ||
      host === 'metadata.google.internal' ||
      host.endsWith('.internal')
    ) {
      return false;
    }

    const isPrivateIp =
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      /^127\./.test(host) ||
      host === '::1';

    if (parsed.protocol === 'https:') {
      return !isPrivateIp && host !== 'localhost';
    }

    if (allowHttpLocal && parsed.protocol === 'http:') {
      return host === 'localhost' || host === '127.0.0.1';
    }

    return false;
  } catch {
    return false;
  }
}

export function isValidBep20Address(address: string): boolean {
  return /^0x[a-fA-F0-9]{40}$/.test(address.trim());
}

export function isValidBep20TxHash(txHash: string): boolean {
  return /^0x[a-fA-F0-9]{64}$/.test(txHash.trim());
}

export function maskSecret(value: string | null | undefined): string {
  if (!value || !value.trim()) return '';
  const v = value.trim();
  if (v.length <= 4) return '••••';
  return `••••••••${v.slice(-4)}`;
}

export function safeAmount(value: unknown, min = 0.01, max = 1_000_000): number | null {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num) || num < min || num > max) return null;
  return roundUsdt(num);
}

export function isValidTgId(id: string | null | undefined): boolean {
  return typeof id === 'string' && /^\d{4,20}$/.test(id.trim());
}

export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i += 1) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}
