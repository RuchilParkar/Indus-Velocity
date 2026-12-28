import React from 'react';

export interface TickerItem {
  id: string;
  tag: string;
  text: string;
  accent?: 'hero' | 'neon' | 'cyan' | 'gold';
}

interface TickerProps {
  label?: string;
  items: TickerItem[];
  rightSlot?: React.ReactNode;
  className?: string;
}

const TAG_DOT: Record<NonNullable<TickerItem['accent']>, string> = {
  hero: 'var(--rc-hero)',
  neon: 'var(--rc-neon)',
  cyan: 'var(--rc-cyan)',
  gold: 'var(--rc-gold)',
};

export const Ticker: React.FC<TickerProps> = ({
  label = 'STORY FEED',
  items,
  rightSlot,
  className = '',
}) => {
  if (items.length === 0) return null;
  const doubled = [...items, ...items];

  return (
    <div
      className={`relative z-20 flex items-center h-11 sm:h-12 border-t border-white/15 rc-carbon-strong overflow-hidden shrink-0 ${className}`}
      aria-label={label}
    >
      {/* Left skew broadcast flag */}
      <div className="relative z-10 h-full flex items-center pl-4 pr-5 bg-[var(--rc-hero)] text-[var(--rc-hero-ink)] rc-clip-diag shrink-0">
        <span className="w-2 h-2 mr-2 bg-[#e8ff00] rc-live-dot-pulse shrink-0" />
        <span className="font-display font-black italic uppercase tracking-wider text-sm sm:text-base whitespace-nowrap">
          {label}
        </span>
      </div>

      {/* Marquee stream */}
      <div className="relative flex-1 min-w-0 overflow-hidden h-full flex items-center">
        <div className="rc-ticker-scroll items-center gap-8 px-4">
          {doubled.map((item, idx) => (
            <div key={`${item.id}-${idx}`} className="flex items-center gap-2.5 shrink-0 whitespace-nowrap">
              <span
                className="w-2 h-3 -skew-x-12 shrink-0"
                style={{ backgroundColor: TAG_DOT[item.accent ?? 'neon'] }}
                aria-hidden="true"
              />
              <span className="font-mono-tech text-xs font-bold uppercase tracking-wider text-[#e8ff00]">
                {item.tag}
              </span>
              <span className="text-sm sm:text-base font-medium text-[#f8fafc]">{item.text}</span>
              <span className="text-white/25 pl-4" aria-hidden="true">
                //
              </span>
            </div>
          ))}
        </div>
      </div>

      {rightSlot && (
        <div className="hidden lg:flex items-center gap-3 px-4 border-l border-white/12 h-full shrink-0">
          {rightSlot}
        </div>
      )}
    </div>
  );
};
