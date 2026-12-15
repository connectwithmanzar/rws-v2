import React from 'react';
import { Check } from 'lucide-react';

export interface CheckedTickProps {
  label?: string;
}

export const CheckedTick: React.FC<CheckedTickProps> = ({ label = 'Checked' }) => {
  return (
    <span className="checked-tick">
      <Check size={14} strokeWidth={2.2} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
};
