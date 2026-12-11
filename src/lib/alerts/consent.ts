import type { RawEnvMap } from '../../env';

export const DEFAULT_CONSENT_TEXT_VERSION = '2026-12-v1';

export function resolveConsentTextVersion(rawEnv?: RawEnvMap): string {
  const candidate = rawEnv?.CONSENT_TEXT_VERSION;
  if (
    typeof candidate === 'string' &&
    candidate.trim().length > 0 &&
    candidate.trim().length <= 40
  ) {
    return candidate.trim();
  }
  return DEFAULT_CONSENT_TEXT_VERSION;
}

export function getConsentStatement(consentVersion: string): string {
  return `Send me weekly vetted remote role alerts by email. I understand I must confirm via email and can unsubscribe in one click at any time (${consentVersion}).`;
}
