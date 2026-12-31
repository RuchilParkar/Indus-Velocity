import React from 'react';

export interface PillProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: 'neutral' | 'accent' | 'emerald' | 'amber' | 'rose';
}

const TONE_MAP: Record<NonNullable<PillProps['tone']>, string> = {
  neutral: 'spatial-pill text-[var(--sp-ink)]',
  accent: 'bg-[var(--sp-accent)] text-[var(--sp-accent-ink)] font-semibold shadow-[0_6px_20px_var(--sp-accent-glow)]',
  emerald: 'bg-emerald-400/20 text-emerald-200 border border-emerald-400/35',
  amber: 'bg-amber-400/20 text-amber-200 border border-amber-400/35',
  rose: 'bg-rose-500/20 text-rose-200 border border-rose-400/35',
};

export const Pill: React.FC<PillProps> = ({
  tone = 'neutral',
  className = '',
  children,
  ...rest
}) => {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-medium tracking-normal tabular-nums ${TONE_MAP[tone]} ${className}`}
      {...rest}
    >
      {children}
    </span>
  );
};
