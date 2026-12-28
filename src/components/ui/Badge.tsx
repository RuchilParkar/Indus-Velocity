import React from 'react';

export type BadgeTone =
  | 'hero'
  | 'yellow'
  | 'carbon'
  | 'paper'
  | 'cyan'
  | 'emerald'
  | 'gold'
  | 'red'
  | 'tape';

interface BadgeProps {
  children: React.ReactNode;
  tone?: BadgeTone;
  stamp?: boolean;
  tape?: boolean;
  icon?: React.ReactNode;
  className?: string;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  hero: 'bg-[var(--mp-hero)] text-[var(--mp-hero-ink)] border-[#0b0c10]',
  yellow: 'bg-[#ffe600] text-[#0b0c10] border-[#0b0c10]',
  carbon: 'bg-[#0b0c10] text-[#f2efe9] border-[#f2efe9]',
  paper: 'bg-[#f2efe9] text-[#0b0c10] border-[#0b0c10]',
  cyan: 'bg-[#00e5ff] text-[#0b0c10] border-[#0b0c10]',
  emerald: 'bg-[#16c765] text-[#0b0c10] border-[#0b0c10]',
  gold: 'bg-[#f5b942] text-[#0b0c10] border-[#0b0c10]',
  red: 'bg-[#ff1f1f] text-[#f2efe9] border-[#0b0c10]',
  tape: 'bg-[#ffe600] text-[#0b0c10] border-[#0b0c10]',
};

export const Badge: React.FC<BadgeProps> = ({
  children,
  tone = 'yellow',
  stamp = false,
  tape = false,
  icon,
  className = '',
}) => {
  const hasDisplayOverride = /\bhidden\b/.test(className);
  return (
    <span
      className={[
        hasDisplayOverride ? 'items-center gap-1.5' : 'inline-flex items-center gap-1.5',
        'px-2.5 py-0.5 border-[2px] font-mono-tech font-bold uppercase tracking-wider text-xs select-none',
        tape ? 'mp-clip-tape -rotate-1' : '',
        stamp ? '-rotate-2 shadow-[2px_2px_0_#0b0c10]' : 'shadow-[2px_2px_0_#0b0c10]',
        TONE_CLASSES[tone],
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {icon && <span className="shrink-0 flex items-center">{icon}</span>}
      <span>{children}</span>
    </span>
  );
};
