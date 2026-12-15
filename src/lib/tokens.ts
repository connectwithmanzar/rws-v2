import { sha256Hex } from './hash';

export interface SubscriberTokenPair {
  token: string;
  tokenHash: string;
}

const SUBSCRIBER_TOKEN_RE = /^[A-Za-z0-9_-]{32,128}$/;

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

/**
 * Generates a cryptographically random 32-byte URL-safe subscriber token
 * and its SHA-256 hex digest (stored in `subscribers.token_hash`).
 */
export async function generateSubscriberToken(): Promise<SubscriberTokenPair> {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const token = toBase64Url(bytes);
  const tokenHash = await sha256Hex(token);
  return { token, tokenHash };
}

export function isValidSubscriberTokenFormat(raw: string | null | undefined): raw is string {
  if (!raw) return false;
  return SUBSCRIBER_TOKEN_RE.test(raw.trim());
}

export async function hashSubscriberToken(rawToken: string): Promise<string | null> {
  if (!isValidSubscriberTokenFormat(rawToken)) {
    return null;
  }
  return sha256Hex(rawToken.trim());
}
