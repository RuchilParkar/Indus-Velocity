import React from 'react';

interface StatBarProps {
  label: string;
  value: number;
  max?: number;
  delta?: number;
  color?: 'accent' | 'cyan' | 'gold' | 'emerald';
  segments?: number;
}

const FILL_CLASSES: Record<NonNullable<StatBarProps['color']>, string> = {
  accent: 'bg-[linear-gradient(90deg,#ff1e1e,#ff801f)] shadow-[0_0_10px_rgba(255,75,31,0.45)]',
  cyan: 'bg-[linear-gradient(90deg,#0891b2,#22d3ee)] shadow-[0_0_10px_rgba(34,211,238,0.45)]',
  gold: 'bg-[linear-gradient(90deg,#ca8a04,#facc15)] shadow-[0_0_10px_rgba(250,204,21,0.4)]',
  emerald: 'bg-[linear-gradient(90deg,#16a34a,#4ade80)] shadow-[0_0_10px_rgba(74,222,128,0.4)]',
};

export const StatBar: React.FC<StatBarProps> = ({
  label,
  value,
  max = 100,
  delta,
  color = 'accent',
  segments = 12,
}) => {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  const filledCount = Math.round((pct / 100) * segments);

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-[#b4bccb] uppercase tracking-wider text-[10px]">{label}</span>
        <div className="flex items-center gap-2 font-mono-tech tabular-nums">
          <span className="text-white font-semibold">{Math.round(value)}</span>
          {typeof delta === 'number' && delta !== 0 && (
            <span className={delta > 0 ? 'text-emerald-400 text-[10px]' : 'text-[#ff5d47] text-[10px]'}>
              {delta > 0 ? `+${delta}` : delta}
            </span>
          )}
        </div>
      </div>
      <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${segments}, minmax(0, 1fr))` }}>
        {Array.from({ length: segments }).map((_, i) => (
          <div
            key={i}
            className={`h-1.5 rounded-[2px] transition-all duration-300 ${
              i < filledCount ? FILL_CLASSES[color] : 'bg-white/[0.08]'
            }`}
          />
        ))}
      </div>
    </div>
  );
};
