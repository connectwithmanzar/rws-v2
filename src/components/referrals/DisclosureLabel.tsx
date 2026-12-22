import { Info, ShieldCheck } from 'lucide-react';
import {
  REFERRAL_DISCLOSURE_AFFILIATE,
  REFERRAL_DISCLOSURE_DIRECT,
} from '../../lib/referrals/sort';

interface DisclosureLabelProps {
  hasAffiliate: boolean;
}

export default function DisclosureLabel({ hasAffiliate }: DisclosureLabelProps) {
  if (hasAffiliate) {
    return (
      <p className="ref-disclosure ref-disclosure--affiliate" data-disclosure="affiliate">
        <Info
          size={16}
          strokeWidth={1.75}
          aria-hidden="true"
          style={{ flexShrink: 0, marginTop: '2px' }}
        />
        <span>{REFERRAL_DISCLOSURE_AFFILIATE}</span>
      </p>
    );
  }

  return (
    <p className="ref-disclosure ref-disclosure--direct" data-disclosure="direct">
      <ShieldCheck
        size={16}
        strokeWidth={1.75}
        aria-hidden="true"
        style={{ flexShrink: 0, marginTop: '2px' }}
      />
      <span>{REFERRAL_DISCLOSURE_DIRECT}</span>
    </p>
  );
}
