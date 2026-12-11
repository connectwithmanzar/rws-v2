import { AppError } from '../errors';
import { getAllPreviewJobs } from '../jobs/preview-jobs';
import {
  buildDefaultDigestIntro,
  buildDefaultDigestSubject,
  formatTelegramChannelDraft,
  formatWhatsAppChannelDraft,
  jobPublicToDigestRole,
  pickWeeklyDigestRoles,
} from '../digest/format';
import type {
  AdminChannelPost,
  AdminDigestIssue,
  ChannelDraftUpdateInput,
  DigestUpdateInput,
} from '../../schemas/alerts';

// TODO(secret DATABASE_URL_PUBLIC / DATABASE_URL_ADMIN): In-memory preview alerts/digest
// store is used ONLY when WORKER_ENV === 'preview' and DB secrets are absent.

export interface PreviewSubscriberRow {
  email: string;
  status: 'pending' | 'confirmed' | 'unsubscribed';
  tokenHash: string;
  tokenExpiresAtMs: number;
  interests: string[];
  consentTextVersion: string;
  consentAt: string;
  confirmedAt: string | null;
  unsubscribedAt: string | null;
}

export interface PreviewOutboxEmail {
  id: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  confirmUrl: string;
  unsubscribeUrl: string;
  confirmToken: string;
  createdAt: string;
}

interface PreviewAlertsState {
  subscribers: PreviewSubscriberRow[];
  rateHits: Map<string, number[]>;
  outbox: PreviewOutboxEmail[];
  digestIssues: AdminDigestIssue[];
  channelPosts: AdminChannelPost[];
  nextIdCounter: number;
}

declare global {
  var __rwsPreviewAlertsState: PreviewAlertsState | undefined;
}

function makeUuid(prefix: string, n: number): string {
  return `${prefix}-0000-4000-8000-${String(n).padStart(12, '0')}`;
}

function createInitialPreviewAlertsState(): PreviewAlertsState {
  const previewJobs = pickWeeklyDigestRoles(getAllPreviewJobs(), 5);
  const digestRoles = previewJobs.map((j) => jobPublicToDigestRole(j, 'https://rws.workers.dev'));
  const weekStart = '2026-12-07';

  const initialIssue: AdminDigestIssue = {
    id: makeUuid('90000000', 1),
    weekStart,
    status: 'draft',
    subject: buildDefaultDigestSubject(weekStart, digestRoles.length),
    intro: buildDefaultDigestIntro(digestRoles),
    jobIds: digestRoles.map((r) => r.id),
    approvedBy: null,
    approvedAt: null,
    sentAt: null,
    providerBroadcastId: null,
    createdAt: '2026-12-11T06:00:00.000Z',
    roles: digestRoles,
  };

  const telegramDraft: AdminChannelPost = {
    id: makeUuid('91000000', 1),
    channel: 'telegram',
    status: 'draft',
    body: formatTelegramChannelDraft(digestRoles, 'https://rws.workers.dev', '2026-12-11'),
    jobIds: digestRoles.slice(0, 5).map((r) => r.id),
    approvedBy: null,
    approvedAt: null,
    postedAt: null,
    externalMessageId: null,
    createdAt: '2026-12-11T06:05:00.000Z',
  };

  const whatsappDraft: AdminChannelPost = {
    id: makeUuid('91000000', 2),
    channel: 'whatsapp',
    status: 'draft',
    body: formatWhatsAppChannelDraft(digestRoles, 'https://rws.workers.dev', '2026-12-11'),
    jobIds: digestRoles.slice(0, 5).map((r) => r.id),
    approvedBy: null,
    approvedAt: null,
    postedAt: null,
    externalMessageId: null,
    createdAt: '2026-12-11T06:05:00.000Z',
  };

  const softLaunchTelegramDraft: AdminChannelPost = {
    id: makeUuid('91000000', 3),
    channel: 'telegram',
    status: 'draft',
    body: [
      'Remote Work Syndicate v2 preview is live.',
      '',
      'Every listing is hand-vetted against scam signals, verified on its original employer URL, and tagged with hours overlap and pay transparency. Zero accounts required.',
      '',
      'Explore roles: https://rws.workers.dev/jobs',
      'Private CV & 5-question match (on-device): https://rws.workers.dev/match',
      'Verified referral programs: https://rws.workers.dev/referral-programs',
    ].join('\n'),
    jobIds: digestRoles.slice(0, 5).map((r) => r.id),
    approvedBy: null,
    approvedAt: null,
    postedAt: null,
    externalMessageId: null,
    createdAt: '2026-12-11T06:10:00.000Z',
  };

  return {
    subscribers: [],
    rateHits: new Map(),
    outbox: [],
    digestIssues: [initialIssue],
    channelPosts: [telegramDraft, whatsappDraft, softLaunchTelegramDraft],
    nextIdCounter: 10,
  };
}

function getPreviewAlertsState(): PreviewAlertsState {
  if (!globalThis.__rwsPreviewAlertsState) {
    globalThis.__rwsPreviewAlertsState = createInitialPreviewAlertsState();
  }
  return globalThis.__rwsPreviewAlertsState;
}

export function resetPreviewAlertsState(): void {
  globalThis.__rwsPreviewAlertsState = createInitialPreviewAlertsState();
}

export function checkPreviewRateLimit(
  bucket: string,
  keyHash: string,
  windowSeconds: number,
  maxHits: number,
  nowMs = Date.now(),
): boolean {
  const state = getPreviewAlertsState();
  const key = `${bucket}:${keyHash}`;
  const cutoff = nowMs - windowSeconds * 1000;
  const recent = (state.rateHits.get(key) ?? []).filter((ts) => ts > cutoff);
  recent.push(nowMs);
  state.rateHits.set(key, recent);
  return recent.length <= maxHits;
}

export function previewUpsertSubscriber(params: {
  email: string;
  interests: string[];
  consentVersion: string;
  tokenHash: string;
}): void {
  const state = getPreviewAlertsState();
  const normalized = params.email.trim().toLowerCase();
  const existingIdx = state.subscribers.findIndex((s) => s.email === normalized);
  const nowIso = new Date().toISOString();
  const expiresMs = Date.now() + 48 * 3600 * 1000;

  if (existingIdx !== -1) {
    const existing = state.subscribers[existingIdx]!;
    state.subscribers[existingIdx] = {
      ...existing,
      tokenHash: params.tokenHash,
      tokenExpiresAtMs: expiresMs,
      interests: params.interests,
      consentTextVersion: params.consentVersion,
      consentAt: nowIso,
      // Mirrors 0001_init.sql: confirmed stays confirmed; pending or unsubscribed requires confirmation
      status: existing.status === 'confirmed' ? 'confirmed' : 'pending',
    };
    return;
  }

  state.subscribers.push({
    email: normalized,
    status: 'pending',
    tokenHash: params.tokenHash,
    tokenExpiresAtMs: expiresMs,
    interests: params.interests,
    consentTextVersion: params.consentVersion,
    consentAt: nowIso,
    confirmedAt: null,
    unsubscribedAt: null,
  });
}

export function previewConfirmSubscriber(tokenHash: string): boolean {
  const state = getPreviewAlertsState();
  const row = state.subscribers.find((s) => s.tokenHash === tokenHash);
  if (!row) return false;
  if (row.status !== 'pending' || row.tokenExpiresAtMs <= Date.now()) {
    return false;
  }
  row.status = 'confirmed';
  row.confirmedAt = new Date().toISOString();
  row.unsubscribedAt = null;
  return true;
}

export function previewUnsubscribeSubscriber(tokenHash: string): boolean {
  const state = getPreviewAlertsState();
  const row = state.subscribers.find((s) => s.tokenHash === tokenHash);
  if (!row || row.status === 'unsubscribed') {
    return false;
  }
  row.status = 'unsubscribed';
  row.unsubscribedAt = new Date().toISOString();
  return true;
}

export function previewGetSubscriberByEmail(email: string): PreviewSubscriberRow | null {
  const state = getPreviewAlertsState();
  const found = state.subscribers.find((s) => s.email === email.trim().toLowerCase());
  return found ?? null;
}

export function recordPreviewOutboxEmail(
  entry: Omit<PreviewOutboxEmail, 'id' | 'createdAt'>,
): void {
  const state = getPreviewAlertsState();
  const id = makeUuid('92000000', state.nextIdCounter++);
  state.outbox.unshift({
    id,
    createdAt: new Date().toISOString(),
    ...entry,
  });
  if (state.outbox.length > 50) {
    state.outbox.length = 50;
  }
}

export function listPreviewOutboxEmails(): PreviewOutboxEmail[] {
  return [...getPreviewAlertsState().outbox];
}

export function listPreviewDigestIssues(): AdminDigestIssue[] {
  return [...getPreviewAlertsState().digestIssues];
}

export function previewUpdateDigestIssue(
  actor: string,
  input: DigestUpdateInput,
): AdminDigestIssue {
  const state = getPreviewAlertsState();
  const idx = state.digestIssues.findIndex((d) => d.id === input.issueId);
  if (idx === -1) {
    throw new AppError('NOT_FOUND', 'Digest issue not found.');
  }
  const current = state.digestIssues[idx]!;
  if (current.status === 'sent') {
    throw new AppError('CONFLICT', 'Sent digest issues cannot be edited.');
  }

  const next: AdminDigestIssue = {
    ...current,
    ...(input.subject !== undefined ? { subject: input.subject } : {}),
    ...(input.intro !== undefined ? { intro: input.intro } : {}),
  };

  if (input.action === 'approve') {
    next.status = 'approved';
    next.approvedBy = actor;
    next.approvedAt = new Date().toISOString();
  } else if (input.action === 'cancel') {
    next.status = 'cancelled';
  }

  state.digestIssues[idx] = next;
  return next;
}

export function listPreviewChannelPosts(): AdminChannelPost[] {
  return [...getPreviewAlertsState().channelPosts];
}

export function previewUpdateChannelPost(
  actor: string,
  input: ChannelDraftUpdateInput,
): AdminChannelPost {
  const state = getPreviewAlertsState();
  const idx = state.channelPosts.findIndex((p) => p.id === input.postId);
  if (idx === -1) {
    throw new AppError('NOT_FOUND', 'Channel draft not found.');
  }
  const current = state.channelPosts[idx]!;
  if (current.status === 'posted') {
    throw new AppError('CONFLICT', 'Posted messages cannot be modified.');
  }

  const next: AdminChannelPost = {
    ...current,
    ...(input.body !== undefined ? { body: input.body } : {}),
  };

  switch (input.action) {
    case 'save':
      break;
    case 'approve':
      next.status = 'approved';
      next.approvedBy = actor;
      next.approvedAt = new Date().toISOString();
      break;
    case 'mark_posted':
      next.status = 'posted';
      next.approvedBy = next.approvedBy ?? actor;
      next.approvedAt = next.approvedAt ?? new Date().toISOString();
      next.postedAt = new Date().toISOString();
      break;
    case 'mark_copied':
      next.status = 'copied';
      next.approvedBy = next.approvedBy ?? actor;
      next.approvedAt = next.approvedAt ?? new Date().toISOString();
      break;
    case 'cancel':
      next.status = 'cancelled';
      break;
    default: {
      const _exhaustive: never = input.action;
      throw new AppError('INVALID_INPUT', `Unsupported draft action: ${String(_exhaustive)}`);
    }
  }

  state.channelPosts[idx] = next;
  return next;
}
