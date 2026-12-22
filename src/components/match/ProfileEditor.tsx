import React, { useState } from 'react';
import { Lock, RotateCcw, Sparkles, Trash2 } from 'lucide-react';
import { COUNTRY_OPTIONS, WORK_TYPE_LABELS } from '../../lib/jobs/filters';
import { ROLE_CATEGORY_OPTIONS } from '../../lib/match/score';
import { getAllCanonicalSkillNames, normalizeSkillName } from '../../lib/match/skills';
import type { PayPeriod, WorkType } from '../../schemas/jobs';
import type { MatchProfile } from '../../schemas/match';

export interface ProfileEditorProps {
  profile: MatchProfile;
  rememberOnDevice: boolean;
  hasSavedDeviceProfile: boolean;
  onChangeProfile: (next: MatchProfile) => void;
  onToggleRemember: (checked: boolean) => void;
  onForgetDeviceProfile: () => void;
  onRunMatch: () => void;
  onStartOver: () => void;
}

const WORK_TYPES_ORDER: WorkType[] = ['full_time', 'part_time', 'freelance', 'ai_training'];
const ALL_SKILLS = getAllCanonicalSkillNames();

export const ProfileEditor: React.FC<ProfileEditorProps> = ({
  profile,
  rememberOnDevice,
  hasSavedDeviceProfile,
  onChangeProfile,
  onToggleRemember,
  onForgetDeviceProfile,
  onRunMatch,
  onStartOver,
}) => {
  const [skillInput, setSkillInput] = useState('');

  const addSkill = (raw: string) => {
    const normalized = normalizeSkillName(raw);
    if (!normalized) return;
    if (profile.skills.some((s) => s.toLowerCase() === normalized.toLowerCase())) {
      setSkillInput('');
      return;
    }
    onChangeProfile({
      ...profile,
      skills: [...profile.skills, normalized].slice(0, 35),
    });
    setSkillInput('');
  };

  const removeSkill = (target: string) => {
    onChangeProfile({
      ...profile,
      skills: profile.skills.filter((s) => s !== target),
    });
  };

  const toggleWorkType = (wt: WorkType) => {
    const exists = profile.workTypes.includes(wt);
    onChangeProfile({
      ...profile,
      workTypes: exists ? profile.workTypes.filter((x) => x !== wt) : [...profile.workTypes, wt],
    });
  };

  const toggleCategory = (slug: string) => {
    const exists = profile.categories.includes(slug);
    onChangeProfile({
      ...profile,
      categories: exists
        ? profile.categories.filter((c) => c !== slug)
        : [...profile.categories, slug].slice(0, 6),
    });
  };

  return (
    <section
      className="match-card"
      aria-labelledby="profile-editor-heading"
      data-testid="profile-editor"
    >
      <div className="match-card__head">
        <div>
          <p className="jobs-top__eyebrow">
            {profile.source === 'cv' ? 'Extracted locally from your CV' : 'Your 5-question profile'}
          </p>
          <h2 id="profile-editor-heading" className="match-card__title">
            Review &amp; edit your match profile
          </h2>
          <p className="match-card__sub">
            Adjust any extracted skill, country rule, or work schedule before ranking roles on this
            device.
          </p>
        </div>
        <button type="button" className="jobs-btn jobs-btn--quiet" onClick={onStartOver}>
          <RotateCcw size={15} strokeWidth={1.75} aria-hidden="true" />
          Start over
        </button>
      </div>

      <div className="match-privacy-inline">
        <Lock size={16} strokeWidth={1.75} aria-hidden="true" />
        <span>
          Your CV and profile stay in memory on this device. Matching fetches the public role index
          and scores locally.
        </span>
      </div>

      <div className="match-editor-grid">
        <div className="field">
          <span className="field-label">Skills ({profile.skills.length})</span>
          <div className="match-skill-add-row">
            <input
              aria-label="Add skill"
              type="text"
              className="input"
              list="profile-skills-datalist"
              placeholder="Add another skill (e.g. PostgreSQL, Accessibility)"
              value={skillInput}
              onChange={(e) => setSkillInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addSkill(skillInput);
                }
              }}
            />
            <button
              type="button"
              className="jobs-btn jobs-btn--quiet"
              onClick={() => addSkill(skillInput)}
            >
              Add
            </button>
          </div>
          <datalist id="profile-skills-datalist">
            {ALL_SKILLS.map((sk) => (
              <option key={sk} value={sk} />
            ))}
          </datalist>

          {profile.skills.length > 0 ? (
            <div className="match-selected-chips" data-testid="profile-skills-list">
              {profile.skills.map((sk) => (
                <button
                  key={sk}
                  type="button"
                  className="pill is-active"
                  onClick={() => removeSkill(sk)}
                  aria-label={`Remove skill ${sk}`}
                >
                  {sk} ×
                </button>
              ))}
            </div>
          ) : (
            <p className="field-hint">
              No specific skills selected yet — add skills or pick role categories below.
            </p>
          )}
        </div>

        <div className="field">
          <span className="field-label">Role families</span>
          <div className="filters-pills">
            {ROLE_CATEGORY_OPTIONS.map((cat) => {
              const active = profile.categories.includes(cat.slug);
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

        <div className="match-editor-row-3">
          <div className="field">
            <span className="field-label">Work types</span>
            <div className="filters-pills">
              {WORK_TYPES_ORDER.map((wt) => {
                const active = profile.workTypes.includes(wt);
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
            </div>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="editor-country">
              I can work from
            </label>
            <select
              id="editor-country"
              className="select"
              value={profile.country ?? ''}
              onChange={(e) =>
                onChangeProfile({
                  ...profile,
                  country: e.target.value ? e.target.value : null,
                })
              }
            >
              <option value="">Anywhere</option>
              {COUNTRY_OPTIONS.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name} ({c.code})
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="editor-hours">
              Max hours / week
            </label>
            <select
              id="editor-hours"
              className="select"
              value={profile.hoursPerWeek === null ? '' : String(profile.hoursPerWeek)}
              onChange={(e) =>
                onChangeProfile({
                  ...profile,
                  hoursPerWeek: e.target.value ? Number(e.target.value) : null,
                })
              }
            >
              <option value="">Any weekly hours</option>
              <option value="15">Up to 15h / week</option>
              <option value="25">Up to 25h / week</option>
              <option value="35">Up to 35h / week</option>
              <option value="40">Up to 40h / week</option>
            </select>
          </div>
        </div>

        <div className="match-editor-row-2">
          <div className="field">
            <label className="field-label" htmlFor="editor-min-pay">
              Minimum pay (USD, optional)
            </label>
            <input
              id="editor-min-pay"
              type="number"
              min={0}
              className="input tabular"
              placeholder="No minimum"
              value={profile.minPay ?? ''}
              onChange={(e) => {
                const raw = e.target.value.trim();
                const num = raw ? Number(raw) : NaN;
                onChangeProfile({
                  ...profile,
                  minPay: Number.isFinite(num) && num > 0 ? num : null,
                });
              }}
            />
          </div>

          <div className="field">
            <label className="field-label" htmlFor="editor-pay-period">
              Pay period
            </label>
            <select
              id="editor-pay-period"
              className="select"
              value={profile.payPeriod}
              onChange={(e) =>
                onChangeProfile({
                  ...profile,
                  payPeriod: e.target.value as PayPeriod,
                })
              }
            >
              <option value="hour">per hour</option>
              <option value="month">per month</option>
              <option value="year">per year</option>
            </select>
          </div>
        </div>
      </div>

      <div className="match-storage-bar">
        <label className="check-row">
          <input
            type="checkbox"
            className="check-input"
            checked={rememberOnDevice}
            onChange={(e) => onToggleRemember(e.target.checked)}
          />
          <span>Remember profile on this device (browser localStorage only — off by default)</span>
        </label>

        {hasSavedDeviceProfile && (
          <button
            type="button"
            className="jobs-btn jobs-btn--quiet"
            onClick={onForgetDeviceProfile}
            data-testid="forget-profile-btn"
          >
            <Trash2 size={15} strokeWidth={1.75} aria-hidden="true" />
            Forget saved profile
          </button>
        )}
      </div>

      <div className="match-actions-row">
        <button
          type="button"
          className="jobs-btn jobs-btn--primary"
          onClick={onRunMatch}
          data-testid="run-match-btn"
        >
          <Sparkles size={16} strokeWidth={1.75} aria-hidden="true" />
          Find matching roles
        </button>
      </div>
    </section>
  );
};
