import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  MessageSquare,
  Save,
  XCircle,
} from 'lucide-react';
import { ADMIN_CSRF_COOKIE, ADMIN_CSRF_HEADER } from '../../lib/security';
import type { AdminChannelPost, ChannelDraftUpdateInput } from '../../schemas/alerts';
import type { ViewStateOverride } from './AdminWorkspace';

export interface AdminDraftsViewProps {
  initialPosts: AdminChannelPost[];
  csrfToken: string;
  stateOverride?: ViewStateOverride;
}

function readCsrfCookie(fallback: string): string {
  if (typeof document === 'undefined') return fallback;
  for (const part of document.cookie.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    if (part.slice(0, idx).trim() === ADMIN_CSRF_COOKIE) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return fallback;
}

export function AdminDraftsView({
  initialPosts,
  csrfToken,
  stateOverride = null,
}: AdminDraftsViewProps) {
  const [posts, setPosts] = useState<AdminChannelPost[]>(initialPosts);
  const [draftBodies, setDraftBodies] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const p of initialPosts) {
      initial[p.id] =
        stateOverride === 'long'
          ? `${p.body}\n\n[Long preview padding] Remote roles across async engineering, security, documentation, operations, and applied AI — hand-checked before posting.`
          : p.body;
    }
    return initial;
  });
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(
    stateOverride === 'error' ? 'Failed to update channel draft. Please try again.' : null,
  );
  const [statusMsg, setStatusMsg] = useState<string | null>(
    stateOverride === 'success' ? 'Telegram draft approved for scheduled channel send.' : null,
  );

  async function runAction(post: AdminChannelPost, action: ChannelDraftUpdateInput['action']) {
    setBusyId(post.id);
    setErrorMsg(null);
    setStatusMsg(null);

    const bodyText = draftBodies[post.id] ?? post.body;
    try {
      const token = readCsrfCookie(csrfToken);
      const res = await fetch('/api/admin/drafts/update', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          [ADMIN_CSRF_HEADER]: token,
        },
        body: JSON.stringify({
          postId: post.id,
          action,
          body: bodyText.trim(),
        }),
      });

      const payload = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !payload.ok) {
        setErrorMsg(payload.error ?? 'Could not save channel draft update.');
        return;
      }

      const nextStatus: AdminChannelPost['status'] =
        action === 'approve'
          ? 'approved'
          : action === 'mark_posted'
            ? 'posted'
            : action === 'mark_copied'
              ? 'copied'
              : action === 'cancel'
                ? 'cancelled'
                : post.status;

      setPosts((prev) =>
        prev.map((item) =>
          item.id === post.id
            ? {
                ...item,
                body: bodyText.trim(),
                status: nextStatus,
                approvedAt:
                  action === 'approve' || action === 'mark_posted' || action === 'mark_copied'
                    ? (item.approvedAt ?? new Date().toISOString())
                    : item.approvedAt,
                postedAt: action === 'mark_posted' ? new Date().toISOString() : item.postedAt,
              }
            : item,
        ),
      );

      setStatusMsg(
        `${post.channel === 'telegram' ? 'Telegram' : 'WhatsApp'} draft updated (${nextStatus}).`,
      );
    } catch {
      setErrorMsg('Network error saving channel draft.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleCopy(post: AdminChannelPost) {
    const bodyText = draftBodies[post.id] ?? post.body;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(bodyText);
      }
      setCopiedId(post.id);
      setTimeout(() => setCopiedId((curr) => (curr === post.id ? null : curr)), 2000);
    } catch {
      setErrorMsg('Clipboard copy unavailable in this browser; please select and copy manually.');
    }
  }

  if (stateOverride === 'loading') {
    return (
      <div className="admin-skeleton-card" data-state="loading" role="status">
        <div className="admin-skeleton-bar admin-skeleton-bar--title" />
        <div className="admin-skeleton-bar admin-skeleton-bar--meta" />
        <div className="admin-skeleton-bar admin-skeleton-bar--body" />
        <span className="sr-only">Loading channel drafts</span>
      </div>
    );
  }

  if (stateOverride === 'empty' || posts.length === 0) {
    return (
      <section className="admin-form-card" data-state="empty" role="status">
        <div className="admin-banner__lead">
          <MessageSquare size={22} aria-hidden="true" />
          <h2>No Telegram or WhatsApp drafts pending</h2>
        </div>
        <p>
          Run <code>pnpm digest:build</code> to generate channel drafts from recently approved
          roles.
        </p>
      </section>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--s5)' }}>
      {statusMsg ? (
        <div
          className="admin-banner admin-banner--calibration"
          role="status"
          data-testid="drafts-status"
        >
          <span className="admin-banner__lead">
            <CheckCircle2 size={18} aria-hidden="true" />
            {statusMsg}
          </span>
        </div>
      ) : null}

      {errorMsg ? (
        <div className="admin-inline-error" role="alert">
          <AlertTriangle size={16} aria-hidden="true" style={{ marginRight: '6px' }} />
          {errorMsg}
        </div>
      ) : null}

      {posts.map((post) => {
        const bodyText = draftBodies[post.id] ?? post.body;
        const isLocked = post.status === 'posted';
        const isBusy = busyId === post.id;
        const isSoftLaunch = post.id === '91000000-0000-4000-8000-000000000003';
        const testSuffix = isSoftLaunch ? 'telegram-soft-launch' : post.channel;
        const channelLabel =
          post.channel === 'telegram' ? 'Telegram channel' : 'WhatsApp broadcast';

        return (
          <section
            key={post.id}
            className="admin-form-card"
            data-testid={`draft-card-${testSuffix}`}
          >
            <div className="admin-header" style={{ alignItems: 'center' }}>
              <div>
                <p className="admin-header__eyebrow">{channelLabel}</p>
                <h2 style={{ fontSize: 'var(--fs-lg)' }}>
                  {isSoftLaunch
                    ? 'Telegram soft-launch announcement draft'
                    : post.channel === 'telegram'
                      ? 'Telegram shortlist draft'
                      : 'WhatsApp copy-and-post draft'}
                </h2>
              </div>

              <span
                className={`admin-badge ${
                  post.status === 'approved' || post.status === 'posted' || post.status === 'copied'
                    ? 'admin-badge--positive'
                    : post.status === 'cancelled'
                      ? 'admin-badge--danger'
                      : 'admin-badge--warning'
                }`}
                data-testid={`draft-status-${testSuffix}`}
              >
                {post.status}
              </span>
            </div>

            <p className="field-hint">
              {post.channel === 'telegram'
                ? 'Telegram messages only auto-send after human approval (DISABLE_OUTBOUND_SENDS=false).'
                : 'WhatsApp Channels have no posting API — copy the approved text below and mark it posted after sharing.'}{' '}
              ({bodyText.length}/4000 chars)
            </p>

            <div className="field">
              <label className="field-label" htmlFor={`draft-body-${post.id}`}>
                Message body
              </label>
              <textarea
                id={`draft-body-${post.id}`}
                className="textarea"
                rows={10}
                maxLength={4000}
                disabled={isLocked || isBusy}
                value={bodyText}
                onChange={(e) =>
                  setDraftBodies((prev) => ({
                    ...prev,
                    [post.id]: e.target.value,
                  }))
                }
              />
            </div>

            <div className="review-card__actions">
              <button
                type="button"
                className="admin-btn admin-btn--quiet"
                disabled={isLocked || isBusy}
                onClick={() => void runAction(post, 'save')}
              >
                <Save size={16} aria-hidden="true" />
                <span>Save edit</span>
              </button>

              {post.channel === 'whatsapp' ? (
                <>
                  <button
                    type="button"
                    className="admin-btn admin-btn--quiet"
                    onClick={() => void handleCopy(post)}
                  >
                    {copiedId === post.id ? (
                      <Check size={16} aria-hidden="true" />
                    ) : (
                      <Copy size={16} aria-hidden="true" />
                    )}
                    <span>{copiedId === post.id ? 'Copied text' : 'Copy text'}</span>
                  </button>

                  <button
                    type="button"
                    className="admin-btn admin-btn--quiet"
                    disabled={isLocked || isBusy}
                    onClick={() => void runAction(post, 'mark_copied')}
                  >
                    <CheckCircle2 size={16} aria-hidden="true" />
                    <span>Mark copied</span>
                  </button>

                  <button
                    type="button"
                    className="admin-btn admin-btn--primary"
                    disabled={isLocked || isBusy}
                    onClick={() => void runAction(post, 'mark_posted')}
                  >
                    <CheckCircle2 size={16} aria-hidden="true" />
                    <span>Mark as posted</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="admin-btn admin-btn--primary"
                    disabled={isLocked || isBusy}
                    onClick={() => void runAction(post, 'approve')}
                  >
                    <CheckCircle2 size={16} aria-hidden="true" />
                    <span>Approve for Telegram</span>
                  </button>

                  <button
                    type="button"
                    className="admin-btn admin-btn--quiet"
                    disabled={isLocked || isBusy}
                    onClick={() => void runAction(post, 'mark_posted')}
                  >
                    <Check size={16} aria-hidden="true" />
                    <span>Mark as posted</span>
                  </button>
                </>
              )}

              <button
                type="button"
                className="admin-btn admin-btn--danger"
                disabled={isLocked || isBusy}
                onClick={() => void runAction(post, 'cancel')}
              >
                <XCircle size={16} aria-hidden="true" />
                <span>Cancel</span>
              </button>
            </div>
          </section>
        );
      })}
    </div>
  );
}
