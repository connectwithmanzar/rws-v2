import { AlertTriangle, CalendarCheck2, ExternalLink } from 'lucide-react';
import type { ReferralProgramPublic } from '../../schemas/referrals';
import {
  REFERRAL_KIND_META,
  detectPayoutCaution,
  formatMembershipLabel,
  formatReferralCheckedDate,
  isNavigableExternalUrl,
  normalizeReferralDateIso,
} from '../../lib/referrals/sort';
import DisclosureLabel from './DisclosureLabel';

interface ReferralProgramCardProps {
  program: ReferralProgramPublic;
}

export default function ReferralProgramCard({ program }: ReferralProgramCardProps) {
  const kindMeta = REFERRAL_KIND_META[program.programKind];
  const caution = detectPayoutCaution(program.payoutText);
  const checkedHuman = formatReferralCheckedDate(program.termsCheckedAt);
  const checkedIso = normalizeReferralDateIso(program.termsCheckedAt) ?? undefined;
  const termsLink = isNavigableExternalUrl(program.termsUrl) ? program.termsUrl : null;
  const hasAffiliate = Boolean(program.affiliateUrl);

  return (
    <article
      className="ref-card"
      data-program-slug={program.slug}
      data-program-kind={program.programKind}
    >
      <div className="ref-card__top">
        <div className="ref-card__head">
          <div>
            <p className="ref-card__company">{program.companyName}</p>
            <h3 className="ref-card__title">
              <a href={`/referral-programs/${program.slug}`}>{program.name}</a>
            </h3>
          </div>
          <span className="pill-neutral">{kindMeta.badgeLabel}</span>
        </div>

        {program.hiresFor && (
          <p className="ref-card__hires">
            <strong>Hires for:</strong> {program.hiresFor}
          </p>
        )}

        <blockquote className="ref-payout-quote">
          <span className="ref-payout-quote__label">Stated payout (quoted from official page)</span>
          <p className="ref-payout-quote__text">{program.payoutText}</p>
          <span className="ref-payout-quote__checked">
            <CalendarCheck2 size={14} strokeWidth={2} aria-hidden="true" />
            <span>
              Checked on <time dateTime={checkedIso}>{checkedHuman}</time>
            </span>
          </span>
        </blockquote>

        {caution && (
          <p className="ref-caution-box" role="note">
            <AlertTriangle
              size={16}
              strokeWidth={1.75}
              aria-hidden="true"
              style={{ flexShrink: 0 }}
            />
            <span>{caution}</span>
          </p>
        )}

        <dl className="ref-facts">
          <div className="ref-fact">
            <dt>Who can refer</dt>
            <dd>{program.whoCanRefer ?? 'See official program page'}</dd>
          </div>
          <div className="ref-fact">
            <dt>Membership</dt>
            <dd>{formatMembershipLabel(program.membershipRequired)}</dd>
          </div>
          <div className="ref-fact">
            <dt>Geography</dt>
            <dd>{program.geography ?? 'Not stated'}</dd>
          </div>
          <div className="ref-fact">
            <dt>Program details</dt>
            <dd>
              <a href={`/referral-programs/${program.slug}`}>Full breakdown & FAQ</a>
            </dd>
          </div>
        </dl>
      </div>

      <div className="ref-card__footer">
        <DisclosureLabel hasAffiliate={hasAffiliate} />

        <div className="ref-card__actions">
          <a
            href={`/go/ref/${program.id}?ch=web`}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-primary"
          >
            <span>Open program</span>
            <ExternalLink size={16} strokeWidth={1.75} aria-hidden="true" />
          </a>

          {termsLink ? (
            <a
              href={termsLink}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-quiet-inline"
            >
              <span>Official terms</span>
              <ExternalLink size={14} strokeWidth={1.75} aria-hidden="true" />
            </a>
          ) : (
            <a href={`/referral-programs/${program.slug}`} className="btn-quiet-inline">
              Read details
            </a>
          )}
        </div>
      </div>
    </article>
  );
}
