import React from 'react';
import { getCompanyInitials } from '../../lib/jobs/filters';

export interface CompanyMarkProps {
  companyName: string;
}

export const CompanyMark: React.FC<CompanyMarkProps> = ({ companyName }) => {
  const initials = getCompanyInitials(companyName);
  return (
    <div className="company-mark" aria-hidden="true">
      {initials}
    </div>
  );
};
