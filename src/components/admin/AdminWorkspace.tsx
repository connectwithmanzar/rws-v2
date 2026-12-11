import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  Inbox,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { ADMIN_CSRF_COOKIE, ADMIN_CSRF_HEADER } from '../../lib/security';
import type {
  AdminJobItem,
  AdminReferralItem,
  AdminReportItem,
  AdminRoleEditFields,
  AdminSnapshot,
  AdminSourceItem,
  AdminTab,
} from '../../schemas/admin';
import type { LocationPolicy, PayPeriod, RejectReason, WorkType } from '../../schemas/jobs';
import { AdminTable, type AdminColumn } from './AdminTable';
import { KeyHint } from './KeyHint';
import { ReviewCard } from './ReviewCard';

const REJECT_REASONS: Array<{ code: RejectReason; label: string }> = [
  { code: 'asks_money', label: 'Asks candidate for money / kit / fee' },
  { code: 'unverifiable_company', label: 'Unverifiable company or young domain' },
  { code: 'messaging_app_apply', label: 'Telegram / WhatsApp-only application' },
  { code: 'shortener_or_unrelated_url', label: 'URL shortener or unrelated apply host' },
  { code: 'id_or_bank_before_offer', label: 'Asks for ID / bank details before offer' },
  { code: 'guaranteed_income_or_mlm', label: 'Guaranteed income or MLM pattern' },
  { code: 'blocklisted', label: 'Matches blocklist entry' },
  { code: 'dead_link', label: 'Dead link' },
  { code: 'pay_missing', label: 'Pay missing on non-full-time role' },
  { code: 'duplicate', label: 'Duplicate role' },
  { code: 'expired', label: 'Expired posting' },
  { code: 'not_remote', label: 'Not truly remote (on-site / hybrid)' },
  { code: 'low_quality', label: 'Low quality or vague scope' },
  { code: 'other', label: 'Other reason' },
];

export type ViewStateOverride = 'loading' | 'empty' | 'error' | 'long' | 'success' | null;

export interface AdminWorkspaceProps {
  initialTab: AdminTab;
  initialSnapshot: AdminSnapshot;
  csrfToken: string;
  stateOverride?: ViewStateOverride;
}

function getCookieValue(name: string): string | null {
  if (typeof document === 'undefined') return null;
  for (const part of document.cookie.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

function isEditableFocused(): boolean {
  if (typeof document === 'undefined') return false;
  const el = document.activeElement;
  if (!el) return false;
  const tag = el.tagName.toLowerCase();
  return (
    tag === 'input' ||
    tag === 'textarea' ||
    tag === 'select' ||
    (el as HTMLElement).isContentEditable
  );
}

const LONG_STRESS_JOB: AdminJobItem = {
  id: '99999999-0000-4000-8000-000000000001',
  title:
    'Principal Distributed Systems and Remote Developer Experience Engineer with Deep Asynchronous Documentation Habits Globally',
  slug: 'long-stress-test-role',
  summary:
    'International Asynchronous Cloud Infrastructure Cooperative Holdings Ltd seeks a principal systems architect for globally distributed core infrastructure and database reliability.',
  workType: 'full_time',
  seniority: 'senior',
  categorySlug: 'software-engineering',
  categoryName: 'Software Engineering',
  skills: [
    'TypeScript',
    'PostgreSQL',
    'Cloudflare Workers',
    'Astro',
    'React',
    'Distributed Systems',
    'Async Writing',
    'API Design',
    'Security',
    'Accessibility',
    'Performance',
    'Observability',
  ],
  hoursMin: 35,
  hoursMax: 40,
  locationPolicy: 'anywhere',
  allowedCountries: [],
  allowedRegions: [],
  payMin: 185000,
  payMax: 240000,
  currency: 'USD',
  payPeriod: 'year',
  paySource: 'posting',
  applyUrl: 'https://international-async-coop.example/careers/principal-distributed-systems',
  sourceUrl: 'https://international-async-coop.example/jobs/principal-distributed-systems',
  linkStatus: 'live',
  status: 'review',
  rejectReason: null,
  riskScore: 18,
  riskBand: 'low',
  riskFlags: [],
  aiVerdict: 'legit',
  aiConfidence: 0.94,
  aiFlags: [],
  evidenceQuotes: [
    'Work asynchronously across global time zones with $185,000 to $240,000 annual compensation.',
  ],
  rulesFlags: [],
  autoApproved: true,
  approvedAt: '2026-12-11T10:00:00.000Z',
  postedAt: '2026-12-11T08:00:00.000Z',
  createdAt: '2026-12-11T09:00:00.000Z',
  companyId: '99999999-0000-4000-8000-000000000002',
  companyName: 'International Asynchronous Cloud Infrastructure Cooperative Holdings Ltd',
  companyDomain: 'international-async-coop.example',
  companyTier: 'A',
  companyEvidence: [],
  sourceId: '99999999-0000-4000-8000-000000000003',
  sourceName: 'Greenhouse Verified Board Long Source Integration Label',
  sourceKind: 'greenhouse_board',
};

export const AdminWorkspace: React.FC<AdminWorkspaceProps> = ({
  initialTab,
  initialSnapshot,
  csrfToken,
  stateOverride = null,
}) => {
  const [tab, setTab] = useState<AdminTab>(initialTab);
  const [snapshot, setSnapshot] = useState<AdminSnapshot>(() => {
    if (stateOverride === 'long') {
      return {
        ...initialSnapshot,
        queue: [LONG_STRESS_JOB, ...initialSnapshot.queue],
        spotCheck: [LONG_STRESS_JOB, ...initialSnapshot.spotCheck],
        rejected: [
          { ...LONG_STRESS_JOB, status: 'rejected', rejectReason: 'other' },
          ...initialSnapshot.rejected,
        ],
        reports: [
          {
            id: '99999999-0000-4000-8000-000000000010',
            jobId: LONG_STRESS_JOB.id,
            jobTitle: LONG_STRESS_JOB.title,
            companyName: LONG_STRESS_JOB.companyName,
            jobStatus: 'under_review',
            sourceUrl: LONG_STRESS_JOB.sourceUrl,
            reason: 'wrong_pay',
            details:
              'Verification reporter notes an updated band listing $185,000 - $240,000 USD annually for all global engineering levels.',
            status: 'open',
            reportCount: 2,
            createdAt: '2026-12-11T12:00:00.000Z',
          },
          ...initialSnapshot.reports,
        ],
      };
    }
    return initialSnapshot;
  });

  const [selectedQueueIdx, setSelectedQueueIdx] = useState(0);
  const [editingJobId, setEditingJobId] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<{
    jobId: string;
    mode: 'reject' | 'spot_check_fail';
  } | null>(null);
  const [rejectReason, setRejectReason] = useState<RejectReason>('low_quality');
  const [rejectNote, setRejectNote] = useState('');
  const [showHelpModal, setShowHelpModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(
    stateOverride === 'success' ? 'Approved · next role' : null,
  );
  const [liveMsg, setLiveMsg] = useState('');

  // Manual Add state
  const [manualTitle, setManualTitle] = useState('');
  const [manualCompany, setManualCompany] = useState('');
  const [manualDomain, setManualDomain] = useState('');
  const [manualApplyUrl, setManualApplyUrl] = useState('');
  const [manualWorkType, setManualWorkType] = useState<WorkType>('full_time');
  const [manualCat, setManualCat] = useState('software-engineering');
  const [manualSummary, setManualSummary] = useState('');
  const [manualPayMin, setManualPayMin] = useState('');
  const [manualPayMax, setManualPayMax] = useState('');
  const [manualCurrency, setManualCurrency] = useState('USD');
  const [manualPeriod, setManualPeriod] = useState<PayPeriod>('year');
  const [manualLoc, setManualLoc] = useState<LocationPolicy>('anywhere');
  const [manualCountries, setManualCountries] = useState('');
  const [manualSkills, setManualSkills] = useState('');
  const [manualStatusMsg, setManualStatusMsg] = useState<string | null>(null);

  // Referral drawer state
  const [editingReferral, setEditingReferral] = useState<AdminReferralItem | null>(null);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    setHydrated(true);
  }, []);
  const [refPayout, setRefPayout] = useState('');
  const [refTermsUrl, setRefTermsUrl] = useState('');
  const [refAffiliateUrl, setRefAffiliateUrl] = useState('');
  const [refTermsDate, setRefTermsDate] = useState('');
  const [refPublicAllowed, setRefPublicAllowed] = useState<'unknown' | 'yes' | 'no'>('unknown');
  const [refNeedsRecheck, setRefNeedsRecheck] = useState(true);
  const [refError, setRefError] = useState<string | null>(null);

  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setLiveMsg(msg);
    if (toastTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(toastTimerRef.current);
    }
    if (typeof window !== 'undefined') {
      toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 4000);
    }
  }, []);

  const postJson = useCallback(
    async <TResp extends { ok: boolean; error?: string }>(
      url: string,
      body: Record<string, unknown>,
    ): Promise<TResp> => {
      const cookieCsrf = getCookieValue(ADMIN_CSRF_COOKIE) ?? csrfToken;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          [ADMIN_CSRF_HEADER]: cookieCsrf,
        },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as TResp;
      if (!res.ok || !data.ok) {
        throw new Error(data.error ?? 'Request failed. Please retry.');
      }
      return data;
    },
    [csrfToken],
  );

  const refreshSnapshot = useCallback(async () => {
    const res = await fetch('/api/admin/snapshot', { cache: 'no-store' });
    const data = (await res.json()) as { ok: boolean; snapshot?: AdminSnapshot; error?: string };
    if (!res.ok || !data.ok || !data.snapshot) {
      throw new Error(data.error ?? 'Could not reload admin data.');
    }
    setSnapshot(data.snapshot);
  }, []);

  const switchTab = useCallback((nextTab: AdminTab) => {
    setTab(nextTab);
    setInlineError(null);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('tab', nextTab);
      window.history.replaceState({}, '', url.toString());
    }
  }, []);

  const queueItems = snapshot.queue;
  const activeQueueItem =
    queueItems[Math.min(selectedQueueIdx, Math.max(0, queueItems.length - 1))] ?? null;

  const handleQueueApprove = useCallback(
    async (jobId: string, mode: 'queue' | 'spot_check', edits?: AdminRoleEditFields) => {
      setSubmitting(true);
      setInlineError(null);
      try {
        await postJson(`/api/admin/jobs/${jobId}/action`, {
          action: mode === 'spot_check' ? 'spot_check_ok' : 'approve',
          ...(edits ? { edits } : {}),
        });
        await refreshSnapshot();
        setEditingJobId(null);
        setSelectedQueueIdx((prev) => Math.max(0, Math.min(prev, queueItems.length - 2)));
        showToast(mode === 'spot_check' ? 'Spot-check marked OK' : 'Approved · next role');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Approval failed.';
        setInlineError(msg);
        showToast(msg);
      } finally {
        setSubmitting(false);
      }
    },
    [postJson, refreshSnapshot, queueItems.length, showToast],
  );

  const handleQueueSaveEdit = useCallback(
    async (jobId: string, edits: AdminRoleEditFields) => {
      setSubmitting(true);
      setInlineError(null);
      try {
        await postJson(`/api/admin/jobs/${jobId}/action`, {
          action: 'edit',
          edits,
        });
        await refreshSnapshot();
        setEditingJobId(null);
        showToast('Edits saved');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to save edits.';
        setInlineError(msg);
      } finally {
        setSubmitting(false);
      }
    },
    [postJson, refreshSnapshot, showToast],
  );

  const handleConfirmReject = useCallback(
    async (e: React.SyntheticEvent) => {
      e.preventDefault();
      if (!rejectTarget) return;
      setSubmitting(true);
      setInlineError(null);
      try {
        await postJson(`/api/admin/jobs/${rejectTarget.jobId}/action`, {
          action: rejectTarget.mode,
          reasonCode: rejectReason,
          note: rejectNote.trim() || undefined,
        });
        setRejectTarget(null);
        setRejectNote('');
        setEditingJobId(null);
        await refreshSnapshot();
        setSelectedQueueIdx((prev) => Math.max(0, Math.min(prev, queueItems.length - 2)));
        showToast(
          rejectTarget.mode === 'spot_check_fail'
            ? 'Spot-check failed · role unpublished'
            : 'Rejected · next role',
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Reject failed.';
        setInlineError(msg);
      } finally {
        setSubmitting(false);
      }
    },
    [
      rejectTarget,
      rejectReason,
      rejectNote,
      postJson,
      refreshSnapshot,
      queueItems.length,
      showToast,
    ],
  );

  const handleSkip = useCallback(() => {
    if (queueItems.length <= 1) return;
    setEditingJobId(null);
    setInlineError(null);
    setSelectedQueueIdx((prev) => (prev + 1) % queueItems.length);
    setLiveMsg('Skipped to next role in queue.');
  }, [queueItems.length]);

  useEffect(() => {
    if (tab !== 'queue' || stateOverride === 'loading' || stateOverride === 'error') return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === 'Escape') {
        setRejectTarget(null);
        setShowHelpModal(false);
        return;
      }
      if (rejectTarget || showHelpModal || isEditableFocused()) return;
      if (!activeQueueItem && event.key !== '?') return;

      const key = event.key.toLowerCase();
      if (key === '?') {
        event.preventDefault();
        setShowHelpModal((v) => !v);
      } else if (key === 'j') {
        event.preventDefault();
        setEditingJobId(null);
        setInlineError(null);
        setSelectedQueueIdx((prev) =>
          queueItems.length === 0 ? 0 : (prev + 1) % queueItems.length,
        );
      } else if (key === 'k') {
        event.preventDefault();
        setEditingJobId(null);
        setInlineError(null);
        setSelectedQueueIdx((prev) =>
          queueItems.length === 0 ? 0 : (prev - 1 + queueItems.length) % queueItems.length,
        );
      } else if (key === 's' && activeQueueItem) {
        event.preventDefault();
        handleSkip();
      } else if (key === 'e' && activeQueueItem) {
        event.preventDefault();
        setEditingJobId((cur) => (cur === activeQueueItem.id ? null : activeQueueItem.id));
      } else if (key === 'r' && activeQueueItem) {
        event.preventDefault();
        setRejectTarget({ jobId: activeQueueItem.id, mode: 'reject' });
      } else if (key === 'a' && activeQueueItem && !submitting) {
        event.preventDefault();
        void handleQueueApprove(activeQueueItem.id, 'queue');
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    tab,
    stateOverride,
    rejectTarget,
    showHelpModal,
    activeQueueItem,
    queueItems.length,
    submitting,
    handleSkip,
    handleQueueApprove,
  ]);

  const handleManualSubmit = async (e: React.SyntheticEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setInlineError(null);
    setManualStatusMsg(null);
    try {
      const parsedMin = manualPayMin.trim() ? Number(manualPayMin) : null;
      const parsedMax = manualPayMax.trim() ? Number(manualPayMax) : null;
      const hasPay = parsedMin !== null || parsedMax !== null;
      await postJson('/api/admin/manual-add', {
        title: manualTitle.trim(),
        companyName: manualCompany.trim(),
        companyDomain: manualDomain.trim() ? manualDomain.trim().toLowerCase() : null,
        applyUrl: manualApplyUrl.trim(),
        workType: manualWorkType,
        categorySlug: manualCat || null,
        summary: manualSummary.trim(),
        payMin: parsedMin,
        payMax: parsedMax,
        currency: hasPay ? manualCurrency.trim().toUpperCase() || 'USD' : null,
        payPeriod: hasPay ? manualPeriod : null,
        locationPolicy: manualLoc,
        allowedCountries: manualCountries
          .split(',')
          .map((c) => c.trim().toUpperCase())
          .filter((c) => /^[A-Z]{2}$/.test(c)),
        skills: manualSkills
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      });
      await refreshSnapshot();
      setManualTitle('');
      setManualCompany('');
      setManualDomain('');
      setManualApplyUrl('');
      setManualSummary('');
      setManualPayMin('');
      setManualPayMax('');
      setManualCountries('');
      setManualSkills('');
      setManualStatusMsg('Added to Queue after Stage 1 rules evaluation.');
      showToast('Manual role queued for review');
    } catch (err) {
      setInlineError(err instanceof Error ? err.message : 'Manual add failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRescue = async (jobId: string) => {
    setSubmitting(true);
    setInlineError(null);
    try {
      await postJson(`/api/admin/jobs/${jobId}/action`, { action: 'rescue' });
      await refreshSnapshot();
      showToast('Role rescued back to queue');
    } catch (err) {
      setInlineError(err instanceof Error ? err.message : 'Rescue failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResolveReport = async (reportId: string, resolution: 'uphold' | 'dismiss') => {
    setSubmitting(true);
    setInlineError(null);
    try {
      await postJson('/api/admin/reports/resolve', { reportId, resolution });
      await refreshSnapshot();
      showToast(resolution === 'uphold' ? 'Report upheld · role rejected' : 'Report dismissed');
    } catch (err) {
      setInlineError(err instanceof Error ? err.message : 'Failed to resolve report.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleSource = async (
    source: AdminSourceItem,
    patch: { enabled?: boolean; allowListed?: boolean; termsCheckedAt?: string | null },
  ) => {
    setSubmitting(true);
    setInlineError(null);
    try {
      await postJson('/api/admin/sources/update', {
        sourceId: source.id,
        ...patch,
      });
      await refreshSnapshot();
      showToast(`Updated source: ${source.name}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update source.';
      setInlineError(msg);
      showToast(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const openReferralEditor = (rp: AdminReferralItem) => {
    setEditingReferral(rp);
    setRefPayout(rp.payoutText);
    setRefTermsUrl(rp.termsUrl ?? '');
    setRefAffiliateUrl(rp.affiliateUrl ?? '');
    setRefTermsDate(rp.termsCheckedAt ?? '');
    setRefPublicAllowed(
      rp.publicPostingAllowed === true
        ? 'yes'
        : rp.publicPostingAllowed === false
          ? 'no'
          : 'unknown',
    );
    setRefNeedsRecheck(rp.needsRecheck);
    setRefError(null);
  };

  const handleSaveReferral = async (nextStatus?: 'draft' | 'published' | 'retired') => {
    if (!editingReferral) return;
    setSubmitting(true);
    setRefError(null);
    try {
      await postJson('/api/admin/referrals/update', {
        programId: editingReferral.id,
        payoutText: refPayout.trim(),
        termsUrl: refTermsUrl.trim() || null,
        affiliateUrl: refAffiliateUrl.trim() || null,
        termsCheckedAt: refTermsDate.trim() || null,
        publicPostingAllowed:
          refPublicAllowed === 'yes' ? true : refPublicAllowed === 'no' ? false : null,
        needsRecheck: refNeedsRecheck,
        ...(nextStatus ? { status: nextStatus } : {}),
      });
      await refreshSnapshot();
      setEditingReferral(null);
      showToast(
        nextStatus === 'published' ? 'Referral program published' : 'Referral program saved',
      );
    } catch (err) {
      setRefError(err instanceof Error ? err.message : 'Could not update referral program.');
    } finally {
      setSubmitting(false);
    }
  };

  const reportColumns: AdminColumn<AdminReportItem>[] = useMemo(
    () => [
      {
        key: 'role',
        label: 'Role',
        render: (r) => (
          <div>
            <strong>{r.jobTitle}</strong>
            <div className="field-hint">{r.companyName}</div>
          </div>
        ),
      },
      {
        key: 'reason',
        label: 'Reason',
        render: (r) => (
          <div>
            <span className="admin-badge admin-badge--warning">{r.reason}</span>
            {r.details && <div className="field-hint">{r.details}</div>}
          </div>
        ),
      },
      {
        key: 'status',
        label: 'Job Status',
        render: (r) => (
          <span className="admin-badge tabular">
            {r.jobStatus} ({r.reportCount} open)
          </span>
        ),
      },
      {
        key: 'actions',
        label: 'Actions',
        render: (r) => (
          <div className="review-card__actions">
            <button
              type="button"
              className="admin-btn admin-btn--danger"
              disabled={submitting}
              onClick={() => handleResolveReport(r.id, 'uphold')}
            >
              Uphold
            </button>
            <button
              type="button"
              className="admin-btn admin-btn--quiet"
              disabled={submitting}
              onClick={() => handleResolveReport(r.id, 'dismiss')}
            >
              Dismiss
            </button>
          </div>
        ),
      },
    ],
    [submitting],
  );

  const rejectedColumns: AdminColumn<AdminJobItem>[] = useMemo(
    () => [
      {
        key: 'role',
        label: 'Role',
        render: (j) => (
          <div>
            <strong>{j.title}</strong>
            <div className="field-hint">{j.companyName}</div>
          </div>
        ),
      },
      {
        key: 'reason',
        label: 'Reject Reason',
        render: (j) => (
          <span className="admin-badge admin-badge--negative">{j.rejectReason ?? 'other'}</span>
        ),
      },
      {
        key: 'risk',
        label: 'Risk',
        render: (j) => <span className="admin-badge tabular">{j.riskScore ?? '—'}</span>,
      },
      {
        key: 'rescue',
        label: 'Action',
        render: (j) => (
          <button
            type="button"
            className="admin-btn admin-btn--quiet"
            disabled={submitting}
            onClick={() => handleRescue(j.id)}
          >
            <RotateCcw size={16} strokeWidth={1.75} aria-hidden="true" />
            <span>Rescue</span>
          </button>
        ),
      },
    ],
    [submitting],
  );

  const sourceColumns: AdminColumn<AdminSourceItem>[] = useMemo(
    () => [
      {
        key: 'name',
        label: 'Source',
        render: (s) => (
          <div>
            <strong>{s.name}</strong>
            <div className="field-hint">
              {s.kind} · trust {s.trust}/5
            </div>
          </div>
        ),
      },
      {
        key: 'enabled',
        label: 'Enabled',
        render: (s) => (
          <button
            type="button"
            className="admin-btn admin-btn--quiet"
            disabled={submitting}
            aria-label={`${s.enabled ? 'Enabled' : 'Disabled'} — toggle ${s.name}`}
            onClick={() => handleToggleSource(s, { enabled: !s.enabled })}
          >
            {s.enabled ? 'Enabled' : 'Disabled'}
          </button>
        ),
      },
      {
        key: 'allowListed',
        label: 'Auto-approve allow_listed',
        render: (s) => (
          <div>
            <button
              type="button"
              className="admin-btn admin-btn--quiet"
              disabled={submitting || !snapshot.calibrationMet}
              aria-label={`${s.allowListed ? 'Allow-listed' : 'Not allow-listed'} — toggle ${s.name}`}
              onClick={() => handleToggleSource(s, { allowListed: !s.allowListed })}
            >
              {s.allowListed ? 'Allow-listed' : 'Not allow-listed'}
            </button>
            {!snapshot.calibrationMet && (
              <div className="field-hint">Locked until calibration gate passes</div>
            )}
          </div>
        ),
      },
      {
        key: 'terms',
        label: 'Terms checked',
        render: (s) => (
          <div className="field">
            <label className="sr-only" htmlFor={`source-terms-${s.id}`}>
              Terms checked date for {s.name}
            </label>
            <input
              id={`source-terms-${s.id}`}
              type="date"
              className="input tabular"
              defaultValue={s.termsCheckedAt ?? ''}
              onBlur={(e) => {
                const nextDate = e.target.value || null;
                if (nextDate !== s.termsCheckedAt) {
                  void handleToggleSource(s, { termsCheckedAt: nextDate });
                }
              }}
            />
          </div>
        ),
      },
    ],
    [submitting, snapshot.calibrationMet],
  );

  const referralColumns: AdminColumn<AdminReferralItem>[] = useMemo(
    () => [
      {
        key: 'program',
        label: 'Program',
        render: (rp) => (
          <div>
            <strong>{rp.name}</strong>
            <div className="field-hint">
              {rp.companyName} · {rp.programKind}
            </div>
          </div>
        ),
      },
      {
        key: 'payout',
        label: 'Payout (verbatim)',
        render: (rp) => <span>{rp.payoutText}</span>,
      },
      {
        key: 'status',
        label: 'Status',
        render: (rp) => (
          <div>
            <span
              className={`admin-badge ${
                rp.status === 'published'
                  ? 'admin-badge--positive'
                  : rp.needsRecheck
                    ? 'admin-badge--warning'
                    : ''
              }`}
            >
              {rp.status}
            </span>
            <div className="field-hint tabular">
              Checked: {rp.termsCheckedAt ?? 'not rechecked'} · {rp.clickCount ?? 0} clicks
            </div>
          </div>
        ),
      },
      {
        key: 'edit',
        label: 'Manage',
        render: (rp) => (
          <button
            type="button"
            className="admin-btn admin-btn--quiet"
            aria-label={`Edit / Publish — ${rp.name}`}
            onClick={() => openReferralEditor(rp)}
          >
            Edit / Publish
          </button>
        ),
      },
    ],
    [],
  );

  const auditColumns: AdminColumn<AdminSnapshot['audit'][number]>[] = useMemo(
    () => [
      {
        key: 'id',
        label: 'ID',
        render: (a) => <span className="tabular">#{a.id}</span>,
      },
      {
        key: 'actor',
        label: 'Actor',
        render: (a) => <span>{a.actor}</span>,
      },
      {
        key: 'action',
        label: 'Action',
        render: (a) => (
          <div>
            <span className="admin-badge">{a.action}</span>
            {a.aiAgreed !== null && (
              <div className="field-hint">
                AI ({a.aiVerdict ?? '—'}): {a.aiAgreed ? 'Agreed' : 'Disagreed'}
              </div>
            )}
          </div>
        ),
      },
      {
        key: 'entity',
        label: 'Entity',
        render: (a) => (
          <span>
            {a.entityType}
            {a.entityId ? ` · ${a.entityId.slice(0, 8)}` : ''}
          </span>
        ),
      },
      {
        key: 'diff',
        label: 'Before / After',
        render: (a) => (
          <details>
            <summary className="field-label">Inspect JSON</summary>
            <pre className="field-hint">
              {JSON.stringify({ before: a.before, after: a.after }, null, 2)}
            </pre>
          </details>
        ),
      },
    ],
    [],
  );

  const tabs: Array<{ id: AdminTab; label: string; count?: number }> = [
    { id: 'queue', label: 'Queue', count: queueItems.length },
    { id: 'manual', label: 'Manual add' },
    { id: 'spot-check', label: 'Spot-check', count: snapshot.spotCheck.length },
    { id: 'reports', label: 'Reports', count: snapshot.reports.length },
    { id: 'rejected', label: 'Rejected rescue', count: snapshot.rejected.length },
    { id: 'sources', label: 'Sources', count: snapshot.sources.length },
    { id: 'referrals', label: 'Referrals', count: snapshot.referrals.length },
    { id: 'audit', label: 'Audit log', count: snapshot.audit.length },
  ];

  const renderStateView = () => {
    if (stateOverride === 'loading') {
      return (
        <div className="admin-skeleton-card" data-state="loading" role="status">
          <div className="admin-skeleton-bar admin-skeleton-bar--title" />
          <div className="admin-skeleton-bar admin-skeleton-bar--meta" />
          <div className="admin-skeleton-bar admin-skeleton-bar--body" />
          <span className="sr-only">Loading admin workspace</span>
        </div>
      );
    }

    if (stateOverride === 'error') {
      return (
        <section className="admin-form-card" data-state="error" role="alert">
          <div className="admin-banner__lead">
            <AlertTriangle size={24} strokeWidth={1.75} aria-hidden="true" />
            <h3>Could not load admin workspace</h3>
          </div>
          <p>
            A temporary database connection error occurred. No changes were lost — try loading this
            tab again.
          </p>
          <div className="review-card__actions">
            <button
              type="button"
              className="admin-btn admin-btn--primary"
              onClick={() => void refreshSnapshot()}
            >
              Try again
            </button>
          </div>
        </section>
      );
    }

    return null;
  };

  const overrideView = renderStateView();

  const effectiveEmpty = stateOverride === 'empty';

  return (
    <div data-testid="admin-workspace" data-hydrated={hydrated ? 'true' : undefined}>
      <div className="sr-only" aria-live="polite">
        {liveMsg}
      </div>

      <div className="admin-tabs" aria-label="Admin sections" role="tablist">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            className="admin-tab"
            aria-selected={tab === item.id}
            data-testid={`admin-tab-${item.id}`}
            onClick={() => switchTab(item.id)}
          >
            <span>{item.label}</span>
            {item.count !== undefined && (
              <span className="admin-tab__count">{effectiveEmpty ? 0 : item.count}</span>
            )}
          </button>
        ))}
      </div>

      {inlineError && tab !== 'queue' && (
        <div className="admin-inline-error" role="alert" style={{ marginTop: 'var(--s4)' }}>
          {inlineError}
        </div>
      )}

      <div style={{ marginTop: 'var(--s5)' }}>
        {overrideView ? (
          overrideView
        ) : tab === 'queue' ? (
          effectiveEmpty || queueItems.length === 0 ? (
            <section className="admin-form-card" data-state="empty" role="status">
              <div className="admin-banner__lead">
                <Inbox size={24} strokeWidth={1.75} aria-hidden="true" />
                <h3>Queue is clear</h3>
              </div>
              <p>
                All roles needing review have been triaged. Check spot-checks or add a role
                manually.
              </p>
              <div className="review-card__actions">
                <button
                  type="button"
                  className="admin-btn admin-btn--primary"
                  onClick={() => switchTab('manual')}
                >
                  Manual add role
                </button>
                <button
                  type="button"
                  className="admin-btn admin-btn--quiet"
                  onClick={() => switchTab('spot-check')}
                >
                  Open spot-check
                </button>
              </div>
            </section>
          ) : (
            <div data-state={stateOverride === 'long' ? 'long' : 'success'}>
              <div className="admin-toolbar" style={{ marginBottom: 'var(--s4)' }}>
                <p className="field-label tabular" data-testid="queue-remaining-count">
                  {queueItems.length} roles remaining in queue
                </p>
                <div className="admin-shortcut-bar">
                  <span>
                    <KeyHint shortcut="A" /> Approve
                  </span>
                  <span>
                    <KeyHint shortcut="E" /> Edit
                  </span>
                  <span>
                    <KeyHint shortcut="R" /> Reject
                  </span>
                  <span>
                    <KeyHint shortcut="S" /> Skip
                  </span>
                  <span>
                    <KeyHint shortcut="J" /> / <KeyHint shortcut="K" /> Move
                  </span>
                  <button
                    type="button"
                    className="admin-btn admin-btn--quiet"
                    aria-label="Keyboard shortcuts"
                    title="Keyboard shortcuts (?)"
                    onClick={() => setShowHelpModal(true)}
                  >
                    <HelpCircle size={16} strokeWidth={1.75} aria-hidden="true" />
                    <KeyHint shortcut="?" />
                  </button>
                </div>
              </div>

              <div className="admin-queue-grid">
                <div className="admin-queue-rail" aria-label="Roles awaiting review">
                  {queueItems.map((item, idx) => (
                    <button
                      key={item.id}
                      type="button"
                      className="queue-rail-item"
                      aria-current={idx === selectedQueueIdx ? 'true' : undefined}
                      onClick={() => {
                        setSelectedQueueIdx(idx);
                        setEditingJobId(null);
                        setInlineError(null);
                      }}
                    >
                      <span className="queue-rail-item__title">{item.title}</span>
                      <span className="queue-rail-item__meta">
                        <span>{item.companyName}</span>
                        <span className="tabular">Risk {item.riskScore ?? '—'}</span>
                      </span>
                    </button>
                  ))}
                </div>

                {activeQueueItem && (
                  <ReviewCard
                    job={activeQueueItem}
                    categories={snapshot.categories}
                    editing={editingJobId === activeQueueItem.id}
                    submitting={submitting}
                    inlineError={inlineError}
                    mode="queue"
                    onToggleEdit={() =>
                      setEditingJobId((cur) =>
                        cur === activeQueueItem.id ? null : activeQueueItem.id,
                      )
                    }
                    onApprove={(edits) => handleQueueApprove(activeQueueItem.id, 'queue', edits)}
                    onSaveEdit={(edits) => handleQueueSaveEdit(activeQueueItem.id, edits)}
                    onOpenReject={() =>
                      setRejectTarget({ jobId: activeQueueItem.id, mode: 'reject' })
                    }
                    onSkip={handleSkip}
                  />
                )}
              </div>
            </div>
          )
        ) : tab === 'manual' ? (
          effectiveEmpty ? (
            <section className="admin-form-card" data-state="empty" role="status">
              <div className="admin-banner__lead">
                <Inbox size={24} strokeWidth={1.75} aria-hidden="true" />
                <h3>No manual submissions in this view</h3>
              </div>
              <p>Use the Manual add form to vet and queue a hand-picked remote posting.</p>
            </section>
          ) : (
            <form
              className="admin-form-card"
              data-state={stateOverride === 'long' ? 'long' : 'success'}
              onSubmit={handleManualSubmit}
            >
              <h3>Add a role manually</h3>
              <p className="field-hint">
                Runs Stage 1 safety rules and risk scoring before landing in the Queue tab.
              </p>

              {manualStatusMsg && (
                <div className="admin-banner admin-banner--calibration" role="status">
                  <span className="admin-banner__lead">
                    <CheckCircle2 size={18} strokeWidth={1.75} aria-hidden="true" />
                    {manualStatusMsg}
                  </span>
                  <button
                    type="button"
                    className="admin-btn admin-btn--quiet"
                    onClick={() => switchTab('queue')}
                  >
                    Open queue
                  </button>
                </div>
              )}

              <div className="admin-form-grid">
                <div className="field">
                  <label className="field-label" htmlFor="man-title">
                    Role title
                  </label>
                  <input
                    id="man-title"
                    className="input"
                    required
                    minLength={3}
                    value={manualTitle}
                    onChange={(e) => setManualTitle(e.target.value)}
                    placeholder="e.g. Senior Support Engineer"
                  />
                </div>

                <div className="field">
                  <label className="field-label" htmlFor="man-company">
                    Company name
                  </label>
                  <input
                    id="man-company"
                    className="input"
                    required
                    value={manualCompany}
                    onChange={(e) => setManualCompany(e.target.value)}
                    placeholder="e.g. Acme Distributed Ltd"
                  />
                </div>

                <div className="field">
                  <label className="field-label" htmlFor="man-domain">
                    Company domain
                  </label>
                  <input
                    id="man-domain"
                    className="input"
                    value={manualDomain}
                    onChange={(e) => setManualDomain(e.target.value)}
                    placeholder="acme.com"
                  />
                </div>

                <div className="field">
                  <label className="field-label" htmlFor="man-url">
                    Apply / posting URL (https://)
                  </label>
                  <input
                    id="man-url"
                    className="input"
                    type="url"
                    required
                    value={manualApplyUrl}
                    onChange={(e) => setManualApplyUrl(e.target.value)}
                    placeholder="https://acme.com/careers/support-engineer"
                  />
                </div>

                <div className="field">
                  <label className="field-label" htmlFor="man-wt">
                    Work type
                  </label>
                  <select
                    id="man-wt"
                    className="select"
                    value={manualWorkType}
                    onChange={(e) => setManualWorkType(e.target.value as WorkType)}
                  >
                    <option value="full_time">Full-time</option>
                    <option value="part_time">Part-time</option>
                    <option value="freelance">Freelance</option>
                    <option value="ai_training">AI training</option>
                  </select>
                </div>

                <div className="field">
                  <label className="field-label" htmlFor="man-cat">
                    Category
                  </label>
                  <select
                    id="man-cat"
                    className="select"
                    value={manualCat}
                    onChange={(e) => setManualCat(e.target.value)}
                  >
                    {snapshot.categories.map((c) => (
                      <option key={c.slug} value={c.slug}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label className="field-label" htmlFor="man-pmin">
                    Pay min
                  </label>
                  <input
                    id="man-pmin"
                    className="input tabular"
                    type="number"
                    min="0"
                    value={manualPayMin}
                    onChange={(e) => setManualPayMin(e.target.value)}
                  />
                </div>

                <div className="field">
                  <label className="field-label" htmlFor="man-pmax">
                    Pay max
                  </label>
                  <input
                    id="man-pmax"
                    className="input tabular"
                    type="number"
                    min="0"
                    value={manualPayMax}
                    onChange={(e) => setManualPayMax(e.target.value)}
                  />
                </div>

                <div className="field">
                  <label className="field-label" htmlFor="man-curr">
                    Currency
                  </label>
                  <input
                    id="man-curr"
                    className="input"
                    maxLength={3}
                    value={manualCurrency}
                    onChange={(e) => setManualCurrency(e.target.value)}
                  />
                </div>

                <div className="field">
                  <label className="field-label" htmlFor="man-period">
                    Pay period
                  </label>
                  <select
                    id="man-period"
                    className="select"
                    value={manualPeriod}
                    onChange={(e) => setManualPeriod(e.target.value as PayPeriod)}
                  >
                    <option value="hour">hour</option>
                    <option value="task">task</option>
                    <option value="day">day</option>
                    <option value="week">week</option>
                    <option value="month">month</option>
                    <option value="year">year</option>
                    <option value="project">project</option>
                  </select>
                </div>

                <div className="field">
                  <label className="field-label" htmlFor="man-loc">
                    Location policy
                  </label>
                  <select
                    id="man-loc"
                    className="select"
                    value={manualLoc}
                    onChange={(e) => setManualLoc(e.target.value as LocationPolicy)}
                  >
                    <option value="anywhere">Anywhere</option>
                    <option value="countries">Specific countries</option>
                    <option value="regions">Regions</option>
                    <option value="timezones">Timezones</option>
                    <option value="unknown">Unknown</option>
                  </select>
                </div>

                <div className="field">
                  <label className="field-label" htmlFor="man-countries">
                    Allowed countries (ISO-2)
                  </label>
                  <input
                    id="man-countries"
                    className="input"
                    placeholder="US, GB, DE"
                    value={manualCountries}
                    onChange={(e) => setManualCountries(e.target.value)}
                  />
                </div>

                <div className="field admin-form-grid--full">
                  <label className="field-label" htmlFor="man-skills">
                    Skills (comma-separated)
                  </label>
                  <input
                    id="man-skills"
                    className="input"
                    placeholder="TypeScript, Postgres, Async Support"
                    value={manualSkills}
                    onChange={(e) => setManualSkills(e.target.value)}
                  />
                </div>

                <div className="field admin-form-grid--full">
                  <label className="field-label" htmlFor="man-summary">
                    Our plain-language summary (never copied from posting)
                  </label>
                  <textarea
                    id="man-summary"
                    className="textarea"
                    rows={3}
                    required
                    minLength={10}
                    maxLength={600}
                    value={manualSummary}
                    onChange={(e) => setManualSummary(e.target.value)}
                  />
                </div>
              </div>

              <div className="review-card__actions">
                <button
                  type="submit"
                  className="admin-btn admin-btn--primary"
                  disabled={submitting}
                >
                  Run rules &amp; add to queue
                </button>
              </div>
            </form>
          )
        ) : tab === 'spot-check' ? (
          effectiveEmpty || snapshot.spotCheck.length === 0 ? (
            <section className="admin-form-card" data-state="empty" role="status">
              <div className="admin-banner__lead">
                <ShieldCheck size={24} strokeWidth={1.75} aria-hidden="true" />
                <h3>No auto-approved roles due for spot-check</h3>
              </div>
              <p>
                Auto-approve stays OFF until calibration passes; 10% of auto-approved roles appear
                here.
              </p>
            </section>
          ) : (
            <div
              style={{ display: 'flex', flexDirection: 'column', gap: 'var(--s4)' }}
              data-state={stateOverride === 'long' ? 'long' : 'success'}
            >
              {snapshot.spotCheck.map((item) => (
                <ReviewCard
                  key={item.id}
                  job={item}
                  categories={snapshot.categories}
                  editing={false}
                  submitting={submitting}
                  inlineError={null}
                  mode="spot_check"
                  onToggleEdit={() => undefined}
                  onApprove={() => handleQueueApprove(item.id, 'spot_check')}
                  onSaveEdit={() => undefined}
                  onOpenReject={() => setRejectTarget({ jobId: item.id, mode: 'spot_check_fail' })}
                />
              ))}
            </div>
          )
        ) : tab === 'reports' ? (
          effectiveEmpty || snapshot.reports.length === 0 ? (
            <section className="admin-form-card" data-state="empty" role="status">
              <div className="admin-banner__lead">
                <Inbox size={24} strokeWidth={1.75} aria-hidden="true" />
                <h3>No open job reports</h3>
              </div>
              <p>User-submitted scam and expired-link reports will appear here for resolution.</p>
            </section>
          ) : (
            <div data-state={stateOverride === 'long' ? 'long' : 'success'}>
              <AdminTable
                caption="Open user job reports"
                columns={reportColumns}
                rows={snapshot.reports}
                rowKey={(r) => r.id}
              />
            </div>
          )
        ) : tab === 'rejected' ? (
          effectiveEmpty || snapshot.rejected.length === 0 ? (
            <section className="admin-form-card" data-state="empty" role="status">
              <div className="admin-banner__lead">
                <Inbox size={24} strokeWidth={1.75} aria-hidden="true" />
                <h3>No rejected roles</h3>
              </div>
              <p>
                Roles auto-rejected by rules or rejected in triage appear here for rescue if needed.
              </p>
            </section>
          ) : (
            <div data-state={stateOverride === 'long' ? 'long' : 'success'}>
              <AdminTable
                caption="Rejected roles available for rescue"
                columns={rejectedColumns}
                rows={snapshot.rejected}
                rowKey={(j) => j.id}
              />
            </div>
          )
        ) : tab === 'sources' ? (
          effectiveEmpty || snapshot.sources.length === 0 ? (
            <section className="admin-form-card" data-state="empty" role="status">
              <div className="admin-banner__lead">
                <Inbox size={24} strokeWidth={1.75} aria-hidden="true" />
                <h3>No ingestion sources found</h3>
              </div>
              <p>Add an official JSON ATS board or API source using pnpm source:add.</p>
            </section>
          ) : (
            <div data-state={stateOverride === 'long' ? 'long' : 'success'}>
              <AdminTable
                caption="Configured ingestion sources"
                columns={sourceColumns}
                rows={snapshot.sources}
                rowKey={(s) => s.id}
              />
            </div>
          )
        ) : tab === 'referrals' ? (
          effectiveEmpty || snapshot.referrals.length === 0 ? (
            <section className="admin-form-card" data-state="empty" role="status">
              <div className="admin-banner__lead">
                <Inbox size={24} strokeWidth={1.75} aria-hidden="true" />
                <h3>No referral programs found</h3>
              </div>
              <p>Seeded referral programs await terms recheck before they can be published.</p>
            </section>
          ) : (
            <div data-state={stateOverride === 'long' ? 'long' : 'success'}>
              <AdminTable
                caption="Referral programs awaiting recheck or published"
                columns={referralColumns}
                rows={snapshot.referrals}
                rowKey={(rp) => rp.id}
              />
            </div>
          )
        ) : effectiveEmpty || snapshot.audit.length === 0 ? (
          <section className="admin-form-card" data-state="empty" role="status">
            <div className="admin-banner__lead">
              <Inbox size={24} strokeWidth={1.75} aria-hidden="true" />
              <h3>No audit events recorded yet</h3>
            </div>
            <p>Every admin action writes immutable rows to review_actions and admin_audit.</p>
          </section>
        ) : (
          <div data-state={stateOverride === 'long' ? 'long' : 'success'}>
            <AdminTable
              caption="Append-only admin audit log"
              columns={auditColumns}
              rows={snapshot.audit}
              rowKey={(a) => String(a.id)}
            />
          </div>
        )}
      </div>

      {rejectTarget && (
        <div className="admin-modal-backdrop" role="presentation">
          <div
            className="admin-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="reject-modal-title"
          >
            <h3 id="reject-modal-title">
              {rejectTarget.mode === 'spot_check_fail'
                ? 'Fail spot-check & unpublish role'
                : 'Reject role'}
            </h3>
            <form
              onSubmit={handleConfirmReject}
              style={{ display: 'flex', flexDirection: 'column', gap: 'var(--s4)' }}
            >
              <div className="field">
                <label className="field-label" htmlFor="reject-reason-select">
                  Reject reason
                </label>
                <select
                  id="reject-reason-select"
                  className="select"
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value as RejectReason)}
                >
                  {REJECT_REASONS.map((opt) => (
                    <option key={opt.code} value={opt.code}>
                      {opt.label} ({opt.code})
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label className="field-label" htmlFor="reject-note-input">
                  Internal note (optional)
                </label>
                <textarea
                  id="reject-note-input"
                  className="textarea"
                  rows={2}
                  value={rejectNote}
                  onChange={(e) => setRejectNote(e.target.value)}
                />
              </div>

              <div className="review-card__actions">
                <button type="submit" className="admin-btn admin-btn--danger" disabled={submitting}>
                  Confirm reject
                </button>
                <button
                  type="button"
                  className="admin-btn admin-btn--quiet"
                  onClick={() => setRejectTarget(null)}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {editingReferral && (
        <div className="admin-modal-backdrop" role="presentation">
          <div
            className="admin-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ref-modal-title"
          >
            <h3 id="ref-modal-title">Manage referral program: {editingReferral.name}</h3>
            {refError && (
              <div className="admin-inline-error" role="alert">
                {refError}
              </div>
            )}
            <div className="field">
              <label className="field-label" htmlFor="ref-payout-input">
                Verbatim payout text
              </label>
              <textarea
                id="ref-payout-input"
                className="textarea"
                rows={2}
                value={refPayout}
                onChange={(e) => setRefPayout(e.target.value)}
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="ref-terms-url">
                Terms URL (https://)
              </label>
              <input
                id="ref-terms-url"
                className="input"
                type="url"
                value={refTermsUrl}
                onChange={(e) => setRefTermsUrl(e.target.value)}
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="ref-aff-url">
                Affiliate / referral URL (https://)
              </label>
              <input
                id="ref-aff-url"
                className="input"
                type="url"
                value={refAffiliateUrl}
                onChange={(e) => setRefAffiliateUrl(e.target.value)}
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="ref-checked-date">
                Terms checked date
              </label>
              <input
                id="ref-checked-date"
                className="input tabular"
                type="date"
                value={refTermsDate}
                onChange={(e) => setRefTermsDate(e.target.value)}
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="ref-public-allowed">
                Public posting allowed by program terms?
              </label>
              <select
                id="ref-public-allowed"
                className="select"
                value={refPublicAllowed}
                onChange={(e) => setRefPublicAllowed(e.target.value as 'unknown' | 'yes' | 'no')}
              >
                <option value="unknown">Not yet confirmed</option>
                <option value="yes">Yes — public posting allowed</option>
                <option value="no">No — forbidden by terms</option>
              </select>
            </div>

            <label className="check-row" htmlFor="ref-recheck-check">
              <input
                id="ref-recheck-check"
                className="check-input"
                type="checkbox"
                checked={!refNeedsRecheck}
                onChange={(e) => setRefNeedsRecheck(!e.target.checked)}
              />
              <span>Recheck complete (clears needs_recheck)</span>
            </label>

            <div className="review-card__actions">
              <button
                type="button"
                className="admin-btn admin-btn--quiet"
                disabled={submitting}
                onClick={() => void handleSaveReferral('draft')}
              >
                Save draft
              </button>
              <button
                type="button"
                className="admin-btn admin-btn--primary"
                disabled={submitting}
                onClick={() => void handleSaveReferral('published')}
              >
                Publish program
              </button>
              <button
                type="button"
                className="admin-btn admin-btn--quiet"
                onClick={() => setEditingReferral(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {showHelpModal && (
        <div className="admin-modal-backdrop" role="presentation">
          <div
            className="admin-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="help-modal-title"
          >
            <h3 id="help-modal-title">Keyboard shortcuts</h3>
            <p className="field-hint">
              Works in the Queue tab whenever focus is outside form inputs.
            </p>
            <ul className="review-quote-list">
              <li>
                <KeyHint shortcut="A" /> Approve focused role (blocked if non-full-time lacks pay)
              </li>
              <li>
                <KeyHint shortcut="E" /> Toggle inline summary &amp; facts editor
              </li>
              <li>
                <KeyHint shortcut="R" /> Open reject reason picker
              </li>
              <li>
                <KeyHint shortcut="S" /> Skip to next role without changing status
              </li>
              <li>
                <KeyHint shortcut="J" /> / <KeyHint shortcut="K" /> Move focus down / up the queue
              </li>
              <li>
                <KeyHint shortcut="?" /> Toggle this help dialog
              </li>
            </ul>
            <div className="review-card__actions">
              <button
                type="button"
                className="admin-btn admin-btn--primary"
                onClick={() => setShowHelpModal(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {toastMsg && (
        <div className="admin-toast" role="status" data-testid="admin-toast">
          {toastMsg}
        </div>
      )}
    </div>
  );
};
