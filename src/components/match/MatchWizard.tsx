import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, FileText, Lock, SlidersHorizontal, Trash2 } from 'lucide-react';
import {
  DEFAULT_EMPTY_PROFILE,
  clearDeviceProfile,
  extractProfileFromText,
  loadDeviceProfile,
  saveDeviceProfile,
} from '../../lib/match/profile';
import { rankRolesForProfile } from '../../lib/match/score';
import type { MatchIndexItem, MatchProfile, MatchResult } from '../../schemas/match';
import { MatchList } from './MatchList';
import { ProfileEditor } from './ProfileEditor';
import { QuestionStep } from './QuestionStep';

const LazyCvDrop = React.lazy(() => import('./CvDrop'));

export interface MatchWizardProps {
  stateOverride?: 'loading' | 'empty' | 'error' | 'long' | 'success';
  isPreview?: boolean;
}

type WizardStep = 'choose' | 'cv' | 'questions' | 'profile' | 'results';

export const MatchWizard: React.FC<MatchWizardProps> = ({ stateOverride, isPreview = false }) => {
  const [step, setStep] = useState<WizardStep>(stateOverride ? 'results' : 'choose');
  const [profile, setProfile] = useState<MatchProfile>(DEFAULT_EMPTY_PROFILE);
  const [rememberOnDevice, setRememberOnDevice] = useState(false);
  const [savedProfileBanner, setSavedProfileBanner] = useState<MatchProfile | null>(null);
  const [results, setResults] = useState<MatchResult[]>([]);
  const [loadingIndex, setLoadingIndex] = useState(stateOverride === 'loading');
  const [fetchError, setFetchError] = useState<string | null>(
    stateOverride === 'error' ? 'Could not load the live role index right now.' : null,
  );
  const cachedIndexRef = useRef<MatchIndexItem[] | null>(null);

  useEffect(() => {
    const existing = loadDeviceProfile();
    if (existing) {
      setSavedProfileBanner(existing);
    }
  }, []);

  const runMatchingWithProfile = useCallback(
    async (targetProfile: MatchProfile) => {
      setStep('results');
      setFetchError(null);

      if (stateOverride && stateOverride !== 'success') {
        return;
      }

      if (cachedIndexRef.current && (!stateOverride || stateOverride === 'success')) {
        setResults(rankRolesForProfile(cachedIndexRef.current, targetProfile));
        setLoadingIndex(false);
        return;
      }

      setLoadingIndex(true);
      try {
        const suffix =
          isPreview && stateOverride && stateOverride !== 'success' && stateOverride !== 'long'
            ? `?state=${stateOverride}`
            : '';
        const res = await fetch(`/api/match-index.json${suffix}`, {
          headers: { Accept: 'application/json' },
        });
        if (!res.ok) {
          throw new Error('Index unavailable');
        }
        const json = (await res.json()) as { ok?: boolean; items?: MatchIndexItem[] };
        if (!json.ok || !Array.isArray(json.items)) {
          throw new Error('Malformed index');
        }
        cachedIndexRef.current = json.items;
        setResults(rankRolesForProfile(json.items, targetProfile));
        setLoadingIndex(false);
      } catch {
        setLoadingIndex(false);
        setFetchError(
          'Could not load the live role index right now. Please check your connection and try again.',
        );
      }
    },
    [isPreview, stateOverride],
  );

  useEffect(() => {
    if (stateOverride === 'success') {
      const sampleProfile: MatchProfile = {
        workTypes: ['full_time', 'ai_training', 'freelance'],
        hoursPerWeek: 40,
        country: null,
        categories: ['software-engineering', 'ai-training-data'],
        skills: ['TypeScript', 'PostgreSQL', 'Python'],
        minPay: null,
        payPeriod: 'hour',
        seniority: null,
        source: 'questions',
      };
      setProfile(sampleProfile);
      void runMatchingWithProfile(sampleProfile);
    }
  }, [runMatchingWithProfile, stateOverride]);

  const handleParsedCvText = useCallback(
    (text: string) => {
      const extracted = extractProfileFromText(text);
      setProfile(extracted);
      if (rememberOnDevice) {
        saveDeviceProfile(extracted);
        setSavedProfileBanner(extracted);
      }
      setStep('profile');
    },
    [rememberOnDevice],
  );

  const handleCompletedQuestions = useCallback(
    (answered: MatchProfile) => {
      setProfile(answered);
      if (rememberOnDevice) {
        saveDeviceProfile(answered);
        setSavedProfileBanner(answered);
      }
      setStep('profile');
    },
    [rememberOnDevice],
  );

  const handleProfileChange = (next: MatchProfile) => {
    setProfile(next);
    if (rememberOnDevice) {
      saveDeviceProfile(next);
      setSavedProfileBanner(next);
    }
  };

  const handleToggleRemember = (checked: boolean) => {
    setRememberOnDevice(checked);
    if (checked) {
      saveDeviceProfile(profile);
      setSavedProfileBanner(profile);
    } else {
      clearDeviceProfile();
      setSavedProfileBanner(null);
    }
  };

  const handleForgetSaved = () => {
    clearDeviceProfile();
    setRememberOnDevice(false);
    setSavedProfileBanner(null);
  };

  const handleResumeSaved = () => {
    if (!savedProfileBanner) return;
    setProfile(savedProfileBanner);
    setRememberOnDevice(true);
    setStep('profile');
  };

  const handleStartOver = () => {
    setFetchError(null);
    setStep('choose');
  };

  return (
    <div className="shell match-shell" data-testid="match-wizard">
      <header className="match-header">
        <div>
          <p className="jobs-top__eyebrow">Private on-device matching</p>
          <h1 className="jobs-top__title">Match me to vetted remote roles</h1>
          <p className="jobs-top__sub">
            Drop a CV or answer 5 quick questions. Everything runs in your browser against our
            compact public index — no uploads, no accounts, and no fake percentage scores.
          </p>
        </div>

        <div className="match-privacy-pill" data-testid="match-privacy-notice">
          <Lock size={15} strokeWidth={1.75} aria-hidden="true" />
          <span>Your CV never leaves this device</span>
        </div>
      </header>

      {step === 'choose' && (
        <>
          {savedProfileBanner && (
            <div className="match-saved-banner" data-testid="saved-profile-banner">
              <div>
                <strong>Saved browser profile found</strong>
                <p className="field-hint">
                  {savedProfileBanner.skills.length > 0
                    ? `Skills: ${savedProfileBanner.skills.slice(0, 5).join(', ')}`
                    : 'Saved on this device in localStorage.'}
                </p>
              </div>
              <div className="match-results-toolbar__actions">
                <button
                  type="button"
                  className="jobs-btn jobs-btn--primary"
                  onClick={handleResumeSaved}
                >
                  Resume saved profile
                </button>
                <button
                  type="button"
                  className="jobs-btn jobs-btn--quiet"
                  onClick={handleForgetSaved}
                >
                  <Trash2 size={15} strokeWidth={1.75} aria-hidden="true" />
                  Forget
                </button>
              </div>
            </div>
          )}

          <div className="match-paths-grid">
            <article className="match-path-card">
              <div className="match-path-card__icon" aria-hidden="true">
                <FileText size={22} strokeWidth={1.75} />
              </div>
              <h2 className="match-card__title">Path A: Use my CV</h2>
              <p className="match-card__sub">
                Drop a PDF, DOCX, or TXT file — or paste resume text. Parsed strictly on your device
                using local skill matching.
              </p>
              <button
                type="button"
                className="jobs-btn jobs-btn--primary"
                onClick={() => setStep('cv')}
                data-testid="choose-cv-path"
              >
                Upload or paste CV
                <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
              </button>
            </article>

            <article className="match-path-card">
              <div className="match-path-card__icon" aria-hidden="true">
                <SlidersHorizontal size={22} strokeWidth={1.75} />
              </div>
              <h2 className="match-card__title">Path B: Answer 5 quick questions</h2>
              <p className="match-card__sub">
                Pick work types, weekly hours, country eligibility, skills, and optional minimum pay
                in under 30 seconds.
              </p>
              <button
                type="button"
                className="jobs-btn jobs-btn--quiet"
                onClick={() => setStep('questions')}
                data-testid="choose-questions-path"
              >
                Start 5 questions
                <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
              </button>
            </article>
          </div>
        </>
      )}

      {step === 'cv' && (
        <Suspense
          fallback={
            <section className="match-card" role="status" aria-busy="true">
              <p className="field-hint">Preparing local CV workspace...</p>
            </section>
          }
        >
          <LazyCvDrop onParsedText={handleParsedCvText} onBack={handleStartOver} />
        </Suspense>
      )}

      {step === 'questions' && (
        <QuestionStep
          initialProfile={profile}
          onComplete={handleCompletedQuestions}
          onBackToStart={handleStartOver}
        />
      )}

      {step === 'profile' && (
        <ProfileEditor
          profile={profile}
          rememberOnDevice={rememberOnDevice}
          hasSavedDeviceProfile={Boolean(savedProfileBanner)}
          onChangeProfile={handleProfileChange}
          onToggleRemember={handleToggleRemember}
          onForgetDeviceProfile={handleForgetSaved}
          onRunMatch={() => void runMatchingWithProfile(profile)}
          onStartOver={handleStartOver}
        />
      )}

      {step === 'results' && (
        <MatchList
          profile={profile}
          results={results}
          loading={loadingIndex}
          errorMessage={fetchError}
          stateOverride={stateOverride}
          hasSavedDeviceProfile={Boolean(savedProfileBanner)}
          onEditProfile={() => setStep('profile')}
          onStartOver={handleStartOver}
          onRetry={() => void runMatchingWithProfile(profile)}
          onForgetDeviceProfile={handleForgetSaved}
        />
      )}
    </div>
  );
};
