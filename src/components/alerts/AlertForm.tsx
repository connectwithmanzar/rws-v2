import { useCallback, useId, useState, type SyntheticEvent } from 'react';
import { AlertCircle, CheckCircle2, Mail } from 'lucide-react';
import { TurnstileField } from '../TurnstileField';

const WORK_TYPE_OPTIONS = [
  { id: 'full_time', label: 'Full-time remote' },
  { id: 'part_time', label: 'Part-time remote' },
  { id: 'freelance', label: 'Freelance / contract' },
  { id: 'ai_training', label: 'AI training & eval' },
] as const;

const CATEGORY_OPTIONS = [
  { id: 'engineering', label: 'Engineering' },
  { id: 'product', label: 'Product' },
  { id: 'design', label: 'Design' },
  { id: 'ai_data', label: 'AI & Data' },
  { id: 'operations', label: 'Operations' },
  { id: 'marketing', label: 'Marketing' },
  { id: 'support', label: 'Support' },
  { id: 'writing', label: 'Writing' },
] as const;

const COUNTRY_OPTIONS = [
  { code: 'WORLDWIDE', label: 'Worldwide / Anywhere' },
  { code: 'IN', label: 'India' },
  { code: 'GB', label: 'United Kingdom' },
  { code: 'US', label: 'United States' },
  { code: 'CA', label: 'Canada' },
  { code: 'EU', label: 'European Union' },
] as const;

export interface AlertFormProps {
  initialEmail?: string;
  initialTopic?: string;
  consentVersion: string;
  consentStatement: string;
  turnstileSiteKey: string;
  turnstileIsTest: boolean;
  stateOverride?: 'loading' | 'empty' | 'error' | 'long' | 'success' | null;
  compact?: boolean;
}

export function AlertForm({
  initialEmail = '',
  initialTopic = '',
  consentVersion,
  consentStatement,
  turnstileSiteKey,
  turnstileIsTest,
  stateOverride = null,
  compact = false,
}: AlertFormProps) {
  const emailId = useId();
  const countryId = useId();
  const consentId = useId();

  const initialLongEmail =
    stateOverride === 'long'
      ? 'alexandra-christopher.remote-alerts-long-address-sample@global-distributed-engineering.example'
      : initialEmail;

  const [email, setEmail] = useState(initialLongEmail);
  const [workTypes, setWorkTypes] = useState<string[]>(
    stateOverride === 'empty'
      ? []
      : stateOverride === 'long'
        ? WORK_TYPE_OPTIONS.map((w) => w.id)
        : ['full_time'],
  );
  const [categories, setCategories] = useState<string[]>(
    stateOverride === 'long' ? CATEGORY_OPTIONS.map((c) => c.id) : [],
  );
  const [country, setCountry] = useState<string>('WORLDWIDE');
  const [includeReferralTopic, setIncludeReferralTopic] = useState(
    initialTopic === 'referral-programs' || stateOverride === 'long',
  );
  // Consent checkbox MUST start unticked every time (double opt-in + GDPR/DPDP compliance).
  const [consentChecked, setConsentChecked] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState(
    turnstileIsTest ? 'preview-test-turnstile-ok' : '',
  );
  const [submitting, setSubmitting] = useState(stateOverride === 'loading');
  const [errorMsg, setErrorMsg] = useState<string | null>(
    stateOverride === 'error'
      ? 'We could not save your alert subscription right now. Please check your email and consent, then try again.'
      : null,
  );
  const [successMsg, setSuccessMsg] = useState<string | null>(
    stateOverride === 'success' ? 'Check your inbox' : null,
  );

  const handleTokenChange = useCallback((token: string) => {
    setTurnstileToken(token);
  }, []);

  function toggleValue(list: string[], value: string, setter: (next: string[]) => void) {
    if (list.includes(value)) {
      setter(list.filter((item) => item !== value));
    } else {
      setter([...list, value]);
    }
  }

  async function handleSubmit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }

    if (!consentChecked) {
      setErrorMsg('Please tick the consent checkbox so we can send your confirmation email.');
      return;
    }

    if (!turnstileToken) {
      setErrorMsg('Please complete the human verification check before subscribing.');
      return;
    }

    const interests = [
      ...workTypes.map((wt) => `work_type:${wt}`),
      ...categories.map((cat) => `category:${cat}`),
      ...(country ? [`country:${country}`] : []),
      ...(includeReferralTopic ? ['topic:referral-programs'] : []),
    ];

    setSubmitting(true);
    try {
      const response = await fetch('/api/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: trimmedEmail,
          interests,
          consentChecked: true,
          consentVersion,
          turnstileToken,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: string;
        error?: string;
      };

      if (!response.ok || !payload.ok) {
        setErrorMsg(
          payload.error ?? 'Could not save your alert subscription right now. Please try again.',
        );
        return;
      }

      setSuccessMsg(payload.message ?? 'Check your inbox');
    } catch {
      setErrorMsg('Network error while subscribing. Please check your connection and try again.');
    } finally {
      setSubmitting(false);
    }
  }

  if (stateOverride === 'loading') {
    return (
      <div className="alerts-card alerts-card--ink" aria-busy="true">
        <div className="alerts-skeleton" style={{ width: '48%' }} />
        <div className="alerts-skeleton" style={{ width: '100%', height: '48px' }} />
        <div className="alerts-skeleton" style={{ width: '82%' }} />
        <div className="alerts-skeleton" style={{ width: '60%', height: '48px' }} />
      </div>
    );
  }

  return (
    <div className="alerts-card alerts-card--ink">
      {successMsg ? (
        <div
          className="alerts-status alerts-status--success"
          role="status"
          data-testid="alert-success"
        >
          <CheckCircle2 size={20} style={{ flexShrink: 0, marginTop: '2px' }} aria-hidden="true" />
          <div>
            <strong>{successMsg}</strong>
            <p style={{ margin: '4px 0 0', color: 'var(--text-primary)' }}>
              If your address is valid, we sent a double opt-in confirmation link (valid for 48
              hours). Click the link inside that email to activate your weekly shortlist.
            </p>
          </div>
        </div>
      ) : null}

      {errorMsg ? (
        <div className="alerts-status alerts-status--error" role="alert" data-testid="alert-error">
          <AlertCircle size={20} style={{ flexShrink: 0, marginTop: '2px' }} aria-hidden="true" />
          <div>{errorMsg}</div>
        </div>
      ) : null}

      <form className="alerts-form" onSubmit={handleSubmit} noValidate>
        <div className="alerts-field">
          <label className="alerts-label" htmlFor={emailId}>
            Email address
          </label>
          <input
            id={emailId}
            name="email"
            type="email"
            autoComplete="email"
            required
            className="input"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <p className="alerts-help">
            One digest email per week when vetted roles match. Zero third-party sharing.
          </p>
        </div>

        {!compact ? (
          <>
            <fieldset className="alerts-fieldset">
              <legend className="alerts-legend">Work types (optional)</legend>
              <div className="alerts-chip-grid">
                {WORK_TYPE_OPTIONS.map((opt) => (
                  <label key={opt.id} className="alerts-chip-label">
                    <span className="check-hit">
                      <input
                        type="checkbox"
                        checked={workTypes.includes(opt.id)}
                        onChange={() => toggleValue(workTypes, opt.id, setWorkTypes)}
                      />
                    </span>
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <fieldset className="alerts-fieldset">
              <legend className="alerts-legend">Categories (optional)</legend>
              <div className="alerts-chip-grid">
                {CATEGORY_OPTIONS.map((opt) => (
                  <label key={opt.id} className="alerts-chip-label">
                    <span className="check-hit">
                      <input
                        type="checkbox"
                        checked={categories.includes(opt.id)}
                        onChange={() => toggleValue(categories, opt.id, setCategories)}
                      />
                    </span>
                    <span>{opt.label}</span>
                  </label>
                ))}
                <label className="alerts-chip-label">
                  <span className="check-hit">
                    <input
                      type="checkbox"
                      checked={includeReferralTopic}
                      onChange={(e) => setIncludeReferralTopic(e.target.checked)}
                    />
                  </span>
                  <span>Referral programs</span>
                </label>
              </div>
            </fieldset>

            <div className="alerts-field">
              <label className="alerts-label" htmlFor={countryId}>
                Preferred work location
              </label>
              <select
                id={countryId}
                name="country"
                className="select"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
              >
                {COUNTRY_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </>
        ) : null}

        <div className="alerts-consent-box">
          <span className="check-hit">
            <input
              id={consentId}
              name="consentChecked"
              type="checkbox"
              checked={consentChecked}
              onChange={(e) => setConsentChecked(e.target.checked)}
            />
          </span>
          <label className="alerts-consent-text" htmlFor={consentId}>
            {consentStatement} <a href="/privacy">Privacy notice</a> (consent version{' '}
            {consentVersion}).
          </label>
        </div>

        <TurnstileField
          siteKey={turnstileSiteKey}
          isTestMode={turnstileIsTest}
          onTokenChange={handleTokenChange}
        />

        <div>
          <button
            type="submit"
            className="btn-primary-full"
            disabled={submitting}
            style={{ width: 'auto', minWidth: '240px', paddingInline: '24px' }}
          >
            <Mail size={18} aria-hidden="true" />
            <span>{submitting ? 'Sending confirmation…' : 'Subscribe to weekly digest'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
