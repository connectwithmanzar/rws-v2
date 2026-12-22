import React from 'react';

export interface KeyHintProps {
  shortcut: string;
}

export const KeyHint: React.FC<KeyHintProps> = ({ shortcut }) => (
  <kbd className="key-hint" aria-hidden="true">
    {shortcut}
  </kbd>
);
