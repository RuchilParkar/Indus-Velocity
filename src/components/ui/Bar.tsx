import React from 'react';

interface BarProps {
  label: string;
  value: number;
  max?: number;
  delta?: number;
  unit?: string;
  tone?: 'hero' | 'yellow' | 'cyan' | 'emerald' | 'gold' | 'carbon';
  segments?: number;
  inverted?: boolean;
}

const BAR_COLORS: Record<NonNullable<BarProps['tone']>, string> = {
  hero: 'var(--mp-hero)',
  yellow: '#ffe600',
  cyan: '#00e5ff',
  emerald: '#16c765',
  gold: '#f5b942',
  carbon: '#0b0c10',
};

export const Bar: React.FC<BarProps> = ({
  label,
  value,
  max = 100,
  delta,
  unit = '',
  tone = 'hero',
  segments = 10,
  inverted = false,
}) => {
  const pct = Math.max(0, Math.min(100, (value / Math.max(1, max)) * 100));
  const filledCount = Math.round((pct / 100) * segments);
  const textMain = inverted ? 'text-[#0b0c10]' : 'text-[#f2efe9]';
  const textSub = inverted ? 'text-[#2a2f3d]' : 'text-[#c4c9d4]';
  const trackBg = inverted ? 'bg-[#0b0c10]/15 border-[#0b0c10]' : 'bg-[#1d202b] border-[#f2efe9]/30';

  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className={`font-body font-bold uppercase tracking-wider text-sm ${textSub}`}>
          {label}
        </span>
        <div className="flex items-baseline gap-2 font-mono-tech tabular-nums">
          <span className={`text-lg font-bold ${textMain}`}>
            {Math.round(value)}
            {unit}
          </span>
          {typeof delta === 'number' && delta !== 0 && (
            <span
              className={`text-xs font-bold ${
                delta > 0 ? 'text-[#16c765]' : 'text-[#ff1f1f]'
              }`}
            >
              {delta > 0 ? `+${delta}` : delta}
            </span>
          )}
        </div>
      </div>

      <div
        className="grid gap-1"
        style={{ gridTemplateColumns: `repeat(${segments}, minmax(0, 1fr))` }}
      >
        {Array.from({ length: segments }).map((_, i) => (
          <div
            key={i}
            className={`h-3 border-[2px] ${i < filledCount ? 'border-[#0b0c10]' : trackBg}`}
            style={{
              backgroundColor: i < filledCount ? BAR_COLORS[tone] : undefined,
            }}
          />
        ))}
      </div>
    </div>
  );
};
