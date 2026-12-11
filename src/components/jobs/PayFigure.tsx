import React from 'react';
import { formatPayDisplay } from '../../lib/jobs/filters';
import type { JobPublic } from '../../schemas/jobs';

export interface PayFigureProps {
  job: Pick<JobPublic, 'payMin' | 'payMax' | 'currency' | 'payPeriod'>;
  size?: 'default' | 'xl';
}

export const PayFigure: React.FC<PayFigureProps> = ({ job, size = 'default' }) => {
  const formatted = formatPayDisplay(job);
  if (formatted.isMissing) {
    return <span className="pay-figure--missing">Pay not stated</span>;
  }
  return (
    <span className={size === 'xl' ? 'pay-figure pay-figure--xl tabular' : 'pay-figure tabular'}>
      {formatted.text}
    </span>
  );
};
