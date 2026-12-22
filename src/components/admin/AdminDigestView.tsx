import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Mail, Save, XCircle } from 'lucide-react';
import { ADMIN_CSRF_COOKIE, ADMIN_CSRF_HEADER } from '../../lib/security';
import type { AdminDigestIssue } from '../../schemas/alerts';
import type { ViewStateOverride } from './AdminWorkspace';

export interface AdminDigestViewProps {
  initialIssues: AdminDigestIssue[];
  initialPreviews: Record<string, string>;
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

export function AdminDigestView({
  initialIssues,
  initialPreviews,
  csrfToken,
  stateOverride = null,
}: AdminDigestViewProps) {
  const [issues, setIssues] = useState<AdminDigestIssue[]>(initialIssues);
  const [selectedId, setSelectedId] = useState<string>(initialIssues[0]?.id ?? '');
  const selected = issues.find((i) => i.id === selectedId) ?? issues[0] ?? null;

  const [subject, setSubject] = useState(
    stateOverride === 'long'
      ? 'Remote Work Syndicate Long Weekly Digest Subject Line Checking Wrap Behaviour Across Narrow Viewports and Mobile Admin Displays'
      : (selected?.subject ?? ''),
  );
  const [intro, setIntro] = useState(selected?.intro ?? '');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(
    stateOverride === 'error'
      ? 'Could not update the digest draft right now. Please try again.'
      : null,
  );
  const [statusMsg, setStatusMsg] = useState<string | null>(
    stateOverride === 'success' ? 'Digest issue approved for Thursday broadcast send.' : null,
  );

  function selectIssue(issue: AdminDigestIssue) {
    setSelectedId(issue.id);
    setSubject(issue.subject);
    setIntro(issue.intro ?? '');
    setErrorMsg(null);
    setStatusMsg(null);
  }

  async function submitAction(action: 'save' | 'approve' | 'cancel') {
    if (!selected) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);

    try {
      const token = readCsrfCookie(csrfToken);
      const res = await fetch('/api/admin/digest/update', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          [ADMIN_CSRF_HEADER]: token,
        },
        body: JSON.stringify({
          issueId: selected.id,
          action,
          subject: subject.trim(),
          intro: intro.trim(),
        }),
      });

      const payload = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !payload.ok) {
        setErrorMsg(payload.error ?? 'Failed to update digest draft.');
        return;
      }

      const nextStatus =
        action === 'approve' ? 'approved' : action === 'cancel' ? 'cancelled' : selected.status;

      setIssues((prev) =>
        prev.map((item) =>
          item.id === selected.id
            ? {
                ...item,
                subject: subject.trim(),
                intro: intro.trim(),
                status: nextStatus,
                approvedAt: action === 'approve' ? new Date().toISOString() : item.approvedAt,
              }
            : item,
        ),
      );

      setStatusMsg(
        action === 'approve'
          ? 'Digest issue approved. Ready for Thursday broadcast job.'
          : action === 'cancel'
            ? 'Digest draft cancelled.'
            : 'Digest draft saved.',
      );
    } catch {
      setErrorMsg('Network error updating digest draft.');
    } finally {
      setBusy(false);
    }
  }

  if (stateOverride === 'loading') {
    return (
      <div className="admin-skeleton-card" data-state="loading" role="status">
        <div className="admin-skeleton-bar admin-skeleton-bar--title" />
        <div className="admin-skeleton-bar admin-skeleton-bar--meta" />
        <div className="admin-skeleton-bar admin-skeleton-bar--body" />
        <span className="sr-only">Loading digest issues</span>
      </div>
    );
  }

  if (stateOverride === 'empty' || issues.length === 0 || !selected) {
    return (
      <section className="admin-form-card" data-state="empty" role="status">
        <div className="admin-banner__lead">
          <Mail size={22} aria-hidden="true" />
          <h2>No weekly digest drafts yet</h2>
        </div>
        <p>
          Run <code>pnpm digest:build</code> (or wait for the Thursday build workflow) to draft this
          week&apos;s shortlist from approved roles.
        </p>
      </section>
    );
  }

  const previewHtml = initialPreviews[selected.id] ?? '';
  const isLocked = selected.status === 'sent';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--s5)' }}>
      {statusMsg ? (
        <div
          className="admin-banner admin-banner--calibration"
          role="status"
          data-testid="digest-status"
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

      {issues.length > 1 ? (
        <div className="admin-tabs" role="tablist" aria-label="Digest issues">
          {issues.map((issue) => (
            <button
              key={issue.id}
              type="button"
              role="tab"
              aria-selected={issue.id === selected.id}
              className="admin-tab"
              onClick={() => selectIssue(issue)}
            >
              <span>{issue.weekStart}</span>
              <span className="admin-tab__count">{issue.status}</span>
            </button>
          ))}
        </div>
      ) : null}

      <section className="admin-form-card" data-testid="digest-editor-card">
        <div className="admin-header" style={{ alignItems: 'center' }}>
          <div>
            <p className="admin-header__eyebrow">Week starting {selected.weekStart}</p>
            <h2 style={{ fontSize: 'var(--fs-lg)' }}>{selected.subject}</h2>
          </div>
          <span
            className={`admin-badge ${
              selected.status === 'approved' || selected.status === 'sent'
                ? 'admin-badge--positive'
                : selected.status === 'cancelled'
                  ? 'admin-badge--danger'
                  : 'admin-badge--warning'
            }`}
            data-testid="digest-status-badge"
          >
            {selected.status}
          </span>
        </div>

        <p className="field-hint">
          {selected.roles.length} approved roles included · Sent drafts are never editable · Draft
          status issues never send automatically.
        </p>

        <div className="field">
          <label className="field-label" htmlFor="digest-subject">
            Email subject
          </label>
          <input
            id="digest-subject"
            type="text"
            className="input"
            maxLength={150}
            value={subject}
            disabled={isLocked || busy}
            onChange={(e) => setSubject(e.target.value)}
          />
        </div>

        <div className="field">
          <label className="field-label" htmlFor="digest-intro">
            Editorial intro
          </label>
          <textarea
            id="digest-intro"
            className="textarea"
            rows={4}
            maxLength={1500}
            value={intro}
            disabled={isLocked || busy}
            onChange={(e) => setIntro(e.target.value)}
          />
        </div>

        <div className="review-card__actions">
          <button
            type="button"
            className="admin-btn admin-btn--quiet"
            disabled={isLocked || busy}
            onClick={() => void submitAction('save')}
          >
            <Save size={16} aria-hidden="true" />
            <span>Save draft</span>
          </button>

          <button
            type="button"
            className="admin-btn admin-btn--primary"
            disabled={isLocked || busy}
            onClick={() => void submitAction('approve')}
          >
            <CheckCircle2 size={16} aria-hidden="true" />
            <span>Approve for send</span>
          </button>

          <button
            type="button"
            className="admin-btn admin-btn--danger"
            disabled={isLocked || busy}
            onClick={() => void submitAction('cancel')}
          >
            <XCircle size={16} aria-hidden="true" />
            <span>Cancel issue</span>
          </button>
        </div>
      </section>

      <section className="admin-form-card" data-testid="digest-preview-card">
        <h3 style={{ fontSize: 'var(--fs-md)', marginBottom: 'var(--s3)' }}>
          Email preview ({selected.roles.length} roles)
        </h3>

        <div
          style={{
            backgroundColor: 'var(--bg-canvas)',
            padding: 'var(--s5)',
            borderRadius: 'var(--r)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <div
            style={{
              maxWidth: '600px',
              marginInline: 'auto',
              backgroundColor: '#fbfcfb',
              border: '1px solid #d5dad8',
              borderRadius: '10px',
              padding: '24px',
              color: 'var(--text-primary)',
            }}
          >
            <p
              style={{
                fontSize: '12px',
                fontWeight: 700,
                letterSpacing: '0.04em',
                textTransform: 'uppercase',
                color: '#5a6576',
                margin: '0 0 8px 0',
              }}
            >
              Remote Work Syndicate · Week of {selected.weekStart}
            </p>
            <h4 style={{ fontSize: '20px', margin: '0 0 12px 0', color: 'var(--text-primary)' }}>
              {subject || selected.subject}
            </h4>
            {(intro || selected.intro) && (
              <p
                style={{
                  fontSize: '15px',
                  lineHeight: 1.5,
                  margin: '0 0 20px 0',
                  color: 'var(--text-primary)',
                }}
              >
                {intro || selected.intro}
              </p>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {selected.roles.map((role) => (
                <div
                  key={role.id}
                  style={{
                    padding: '16px',
                    borderRadius: '10px',
                    border: '1px solid #d5dad8',
                    backgroundColor: 'var(--bg-canvas)',
                  }}
                >
                  <div style={{ fontSize: '12px', fontWeight: 700, color: '#5a6576' }}>
                    {role.companyName} · {role.workTypeLabel}
                  </div>
                  <div style={{ fontSize: '16px', fontWeight: 700, marginTop: '4px' }}>
                    <a href={role.roleUrl}>{role.title}</a>
                  </div>
                  <div style={{ fontSize: '13px', color: '#434e5f', marginTop: '4px' }}>
                    {role.payLabel} · {role.locationLabel}
                  </div>
                  <p style={{ fontSize: '14px', color: '#434e5f', margin: '8px 0 10px 0' }}>
                    {role.summary}
                  </p>
                  <a
                    href={role.applyRedirectUrl}
                    style={{ fontSize: '13px', fontWeight: 700, color: 'var(--accent-action)' }}
                  >
                    Apply directly →
                  </a>
                </div>
              ))}
            </div>
          </div>
        </div>

        {previewHtml ? (
          <details style={{ marginTop: 'var(--s4)' }}>
            <summary className="field-label">Inspect rendered HTML template</summary>
            <pre
              className="field-hint"
              style={{
                maxHeight: '260px',
                overflow: 'auto',
                padding: 'var(--s3)',
                backgroundColor: 'var(--bg-canvas)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 'var(--r)',
              }}
            >
              {previewHtml}
            </pre>
          </details>
        ) : null}
      </section>
    </div>
  );
}
