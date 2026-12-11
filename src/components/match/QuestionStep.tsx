import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { COUNTRY_OPTIONS, WORK_TYPE_LABELS } from '../../lib/jobs/filters';
import { buildProfileFromQuestions } from '../../lib/match/profile';
import { ROLE_CATEGORY_OPTIONS } from '../../lib/match/score';
import { getAllCanonicalSkillNames, normalizeSkillName } from '../../lib/match/skills';
import type { PayPeriod, WorkType } from '../../schemas/jobs';
import type { MatchProfile, QuestionAnswers } from '../../schemas/match';

export interface QuestionStepProps {
  initialProfile?: MatchProfile | null;
  onComplete: (profile: MatchProfile) => void;
  onBackToStart: () => void;
}

const WORK_TYPES_ORDER: WorkType[] = ['full_time', 'part_time', 'freelance', 'ai_training'];
const HOURS_CHOICES: ReadonlyArray<{ label: string; value: number | null }> = [
  { label: 'Up to 15 hours / week', value: 15 },
  { label: 'Up to 25 hours / week', value: 25 },
  { label: 'Up to 35 hours / week', value: 35 },
  { label: '40+ hours / week (full-time)', value: 40 },
  { label: 'Any weekly hours', value: null },
];
const QUICK_SUGGESTED_SKILLS = [
  'TypeScript',
  'Python',
  'PostgreSQL',
  'React',
  'RLHF',
  'LLM Evaluation',
  'Accessibility',
  'Figma',
  'SQL',
  'Customer Support',
  'Technical Writing',
  'Bookkeeping',
];

const ALL_SKILLS = getAllCanonicalSkillNames();

export const QuestionStep: React.FC<QuestionStepProps> = ({
  initialProfile,
  onComplete,
  onBackToStart,
}) => {
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<QuestionAnswers>({
    workTypes: initialProfile?.workTypes ?? [],
    hoursPerWeek: initialProfile?.hoursPerWeek ?? null,
    country: initialProfile?.country ?? null,
    categories: initialProfile?.categories ?? [],
    skills: initialProfile?.skills ?? [],
    minPay: initialProfile?.minPay ?? null,
    payPeriod: initialProfile?.payPeriod ?? 'hour',
  });
  const [skillDraft, setSkillDraft] = useState('');
  const [payDraft, setPayDraft] = useState(
    initialProfile?.minPay ? String(initialProfile.minPay) : '',
  );

  const toggleWorkType = (wt: WorkType) => {
    setAnswers((prev) => ({
      ...prev,
      workTypes: prev.workTypes.includes(wt)
        ? prev.workTypes.filter((x) => x !== wt)
        : [...prev.workTypes, wt],
    }));
  };

  const toggleCategory = (slug: string) => {
    setAnswers((prev) => {
      const exists = prev.categories.includes(slug);
      if (exists) {
        return { ...prev, categories: prev.categories.filter((c) => c !== slug) };
      }
      if (prev.categories.length >= 6) return prev;
      return { ...prev, categories: [...prev.categories, slug] };
    });
  };

  const addSkill = (rawSkill: string) => {
    const normalized = normalizeSkillName(rawSkill);
    if (!normalized) return;
    setAnswers((prev) => {
      if (prev.skills.some((s) => s.toLowerCase() === normalized.toLowerCase())) {
        return prev;
      }
      if (prev.skills.length >= 25) return prev;
      return { ...prev, skills: [...prev.skills, normalized] };
    });
    setSkillDraft('');
  };

  const removeSkill = (skill: string) => {
    setAnswers((prev) => ({
      ...prev,
      skills: prev.skills.filter((s) => s !== skill),
    }));
  };

  const finishWizard = () => {
    const parsedPay = payDraft.trim() ? Number(payDraft.trim()) : NaN;
    const minPay = Number.isFinite(parsedPay) && parsedPay > 0 ? parsedPay : null;
    const finalProfile = buildProfileFromQuestions({
      ...answers,
      minPay,
    });
    onComplete(finalProfile);
  };

  const stepTitles = [
    'What kind of remote work are you looking for?',
    'How many hours per week can you commit?',
    'Which country will you work from?',
    'Which role families and skills fit you best?',
    'What is your target minimum pay? (Optional)',
  ];

  return (
    <section className="match-card" aria-labelledby="qstep-heading" data-testid="questions-panel">
      <div className="match-card__head">
        <div>
          <p className="jobs-top__eyebrow tabular" data-testid="question-step-counter">
            Question {step + 1} of 5
          </p>
          <h2 id="qstep-heading" className="match-card__title">
            {stepTitles[step]}
          </h2>
        </div>
        <button
          type="button"
          className="jobs-btn jobs-btn--quiet"
          onClick={step === 0 ? onBackToStart : () => setStep((s) => s - 1)}
        >
          <ArrowLeft size={16} strokeWidth={1.75} aria-hidden="true" />
          Back
        </button>
      </div>

      <div className="match-progress" aria-hidden="true">
        {[0, 1, 2, 3, 4].map((idx) => (
          <div
            key={idx}
            className={idx <= step ? 'match-progress__seg is-done' : 'match-progress__seg'}
          />
        ))}
      </div>

      {step === 0 && (
        <div className="match-step-body" data-testid="question-1">
          <p className="field-hint">
            Pick one or more formats, or leave unselected to view all work types.
          </p>
          <div className="filters-pills">
            {WORK_TYPES_ORDER.map((wt) => {
              const active = answers.workTypes.includes(wt);
              return (
                <button
                  key={wt}
                  type="button"
                  className="pill"
                  aria-pressed={active}
                  onClick={() => toggleWorkType(wt)}
                >
                  {WORK_TYPE_LABELS[wt]}
                </button>
              );
            })}
            <button
              type="button"
              className="pill"
              aria-pressed={answers.workTypes.length === 0}
              onClick={() => setAnswers((prev) => ({ ...prev, workTypes: [] }))}
            >
              Open to any type
            </button>
          </div>
        </div>
      )}

      {step === 1 && (
        <div className="match-step-body" data-testid="question-2">
          <p className="field-hint">
            Roles requiring significantly more hours per week are filtered out automatically.
          </p>
          <div className="match-choice-grid">
            {HOURS_CHOICES.map((opt) => {
              const active = answers.hoursPerWeek === opt.value;
              return (
                <button
                  key={String(opt.value)}
                  type="button"
                  className={active ? 'match-choice-btn is-selected' : 'match-choice-btn'}
                  aria-pressed={active}
                  onClick={() => setAnswers((prev) => ({ ...prev, hoursPerWeek: opt.value }))}
                >
                  <span>{opt.label}</span>
                  {active && <Check size={16} strokeWidth={2} aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="match-step-body" data-testid="question-3">
          <div className="field">
            <label className="field-label" htmlFor="q-country-select">
              I can legally work from
            </label>
            <span className="field-hint">
              We exclude country-restricted roles that do not include your location.
            </span>
            <select
              id="q-country-select"
              className="select"
              value={answers.country ?? ''}
              onChange={(e) =>
                setAnswers((prev) => ({
                  ...prev,
                  country: e.target.value ? e.target.value : null,
                }))
              }
            >
              <option value="">Anywhere / check all locations</option>
              {COUNTRY_OPTIONS.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name} ({c.code})
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="match-step-body" data-testid="question-4">
          <div className="field">
            <span className="field-label">Role families (up to 6)</span>
            <div className="filters-pills">
              {ROLE_CATEGORY_OPTIONS.map((cat) => {
                const active = answers.categories.includes(cat.slug);
                return (
                  <button
                    key={cat.slug}
                    type="button"
                    className="pill"
                    aria-pressed={active}
                    onClick={() => toggleCategory(cat.slug)}
                  >
                    {cat.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="q-skill-input">
              Key skills or tools
            </label>
            <div className="match-skill-add-row">
              <input
                id="q-skill-input"
                type="text"
                className="input"
                list="rws-skills-datalist"
                placeholder="Type a skill (e.g. TypeScript, RLHF, Figma)"
                value={skillDraft}
                onChange={(e) => setSkillDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addSkill(skillDraft);
                  }
                }}
              />
              <button
                type="button"
                className="jobs-btn jobs-btn--quiet"
                onClick={() => addSkill(skillDraft)}
              >
                Add skill
              </button>
            </div>
            <datalist id="rws-skills-datalist">
              {ALL_SKILLS.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </div>

          <div className="field">
            <span className="field-hint">Quick-pick popular skills:</span>
            <div className="filters-pills">
              {QUICK_SUGGESTED_SKILLS.map((sk) => {
                const active = answers.skills.includes(sk);
                return (
                  <button
                    key={sk}
                    type="button"
                    className="pill"
                    aria-pressed={active}
                    onClick={() => (active ? removeSkill(sk) : addSkill(sk))}
                  >
                    {sk}
                  </button>
                );
              })}
            </div>
          </div>

          {answers.skills.length > 0 && (
            <div className="match-selected-chips" aria-label="Selected skills">
              {answers.skills.map((sk) => (
                <button
                  key={sk}
                  type="button"
                  className="pill is-active"
                  onClick={() => removeSkill(sk)}
                  aria-label={`Remove ${sk}`}
                >
                  {sk} ×
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {step === 4 && (
        <div className="match-step-body" data-testid="question-5">
          <p className="field-hint">
            Leave blank to see all roles including those without stated pay. Values are compared in
            USD equivalent on your device.
          </p>
          <div className="filters-pay-row">
            <div className="field">
              <label className="field-label" htmlFor="q-min-pay">
                Minimum pay (USD)
              </label>
              <input
                id="q-min-pay"
                type="number"
                min={0}
                step={5}
                className="input tabular"
                placeholder="e.g. 40"
                value={payDraft}
                onChange={(e) => setPayDraft(e.target.value)}
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="q-pay-period">
                Pay period
              </label>
              <select
                id="q-pay-period"
                className="select"
                value={answers.payPeriod}
                onChange={(e) =>
                  setAnswers((prev) => ({
                    ...prev,
                    payPeriod: e.target.value as PayPeriod,
                  }))
                }
              >
                <option value="hour">per hour</option>
                <option value="month">per month</option>
                <option value="year">per year</option>
              </select>
            </div>
          </div>
        </div>
      )}

      <div className="match-actions-row">
        {step < 4 ? (
          <button
            type="button"
            className="jobs-btn jobs-btn--primary"
            onClick={() => setStep((s) => s + 1)}
            data-testid="question-next-btn"
          >
            Next question
            <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
          </button>
        ) : (
          <button
            type="button"
            className="jobs-btn jobs-btn--primary"
            onClick={finishWizard}
            data-testid="question-finish-btn"
          >
            Review profile &amp; match
            <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
          </button>
        )}
      </div>
    </section>
  );
};
