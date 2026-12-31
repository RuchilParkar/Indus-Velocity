import React from 'react';
import { soundEngine } from '../../audio/soundEngine';

interface ToggleProps {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  testId?: string;
  className?: string;
}

export const Toggle: React.FC<ToggleProps> = ({
  label,
  description,
  checked,
  onChange,
  testId,
  className = '',
}) => {
  return (
    <div className={`flex items-center justify-between gap-4 min-h-[44px] ${className}`}>
      <div className="min-w-0">
        <div className="text-sm font-medium text-[var(--sp-ink)]">{label}</div>
        {description && (
          <div className="text-xs text-[var(--sp-ink-muted)] mt-0.5">{description}</div>
        )}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        data-testid={testId}
        onClick={() => {
          soundEngine.playClick();
          onChange(!checked);
        }}
        className={`relative w-12 h-7 rounded-full p-1 transition-colors cursor-pointer shrink-0 ${
          checked
            ? 'bg-[var(--sp-accent)] shadow-[0_0_16px_var(--sp-accent-glow)]'
            : 'bg-white/15 border border-white/20'
        }`}
      >
        <span
          className={`block w-5 h-5 rounded-full bg-white shadow-md transition-transform duration-200 ease-out ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );
};
