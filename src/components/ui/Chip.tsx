import React from 'react';

export type ChipTone = 'neutral' | 'accent' | 'cyan' | 'gold' | 'emerald';

interface ChipProps {
  children: React.ReactNode;
  tone?: ChipTone;
  icon?: React.ReactNode;
  dot?: boolean;
  className?: string;
}

const TONE_CLASSES: Record<ChipTone, string> = {
  neutral: 'bg-white/[0.06] border-white/12 text-[#d7dde8]',
  accent: 'bg-[#ff2b1a]/15 border-[#ff4d24]/40 text-[#ff9b7a]',
  cyan: 'bg-[#22d3ee]/12 border-[#22d3ee]/38 text-[#7eeeff]',
  gold: 'bg-[#f5b942]/14 border-[#f5b942]/45 text-[#fbd87f]',
  emerald: 'bg-[#22c55e]/14 border-[#22c55e]/40 text-[#86efac]',
};

const DOT_CLASSES: Record<ChipTone, string> = {
  neutral: 'bg-[#94a3b8]',
  accent: 'bg-[#ff3b1f]',
  cyan: 'bg-[#22d3ee]',
  gold: 'bg-[#f5b942]',
  emerald: 'bg-[#22c55e]',
};

export const Chip: React.FC<ChipProps> = ({
  children,
  tone = 'neutral',
  icon,
  dot = false,
  className = '',
}) => {
  return (
    <span
      className={[
        'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-semibold font-display tracking-wide backdrop-blur-sm',
        TONE_CLASSES[tone],
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {dot && <span className={`w-1.5 h-1.5 rounded-full ${DOT_CLASSES[tone]}`} />}
      {icon && <span className="shrink-0 flex items-center">{icon}</span>}
      <span>{children}</span>
    </span>
  );
};
