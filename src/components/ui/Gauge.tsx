import React from 'react';

interface GaugeProps {
  label: string;
  value: number;
  max?: number;
  unit?: string;
  size?: number;
  accentColor?: string;
}

export const Gauge: React.FC<GaugeProps> = ({
  label,
  value,
  max = 100,
  unit = '',
  size = 84,
  accentColor = 'var(--sp-accent)',
}) => {
  const pct = Math.max(0, Math.min(1, value / Math.max(1, max)));
  const r = (size - 12) / 2;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - pct);

  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth="6"
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={accentColor}
            strokeWidth="6"
            strokeLinecap="round"
            strokeDasharray={circ}
            strokeDashoffset={offset}
            style={{ transition: 'stroke-dashoffset 320ms cubic-bezier(0.22, 1, 0.36, 1)' }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-base font-semibold tabular-nums text-[var(--sp-ink)] leading-none">
            {value}
          </span>
          {unit && (
            <span className="text-[10px] text-[var(--sp-ink-muted)] mt-0.5">{unit}</span>
          )}
        </div>
      </div>
      <span className="text-xs font-medium text-[var(--sp-ink-muted)]">{label}</span>
    </div>
  );
};
