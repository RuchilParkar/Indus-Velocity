import React from 'react';

interface StatGaugeProps {
  label: string;
  value: number;
  max?: number;
  compareValue?: number;
  unit?: string;
  variant?: 'radial' | 'bar';
  accentColor?: string;
  size?: number;
}

export const StatGauge: React.FC<StatGaugeProps> = ({
  label,
  value,
  max = 100,
  compareValue,
  unit = '',
  variant = 'radial',
  accentColor,
  size = 86,
}) => {
  const clamped = Math.max(0, Math.min(max, value));
  const pct = clamped / Math.max(1, max);
  const delta = typeof compareValue === 'number' ? Math.round(value - compareValue) : 0;

  if (variant === 'bar') {
    const segments = 10;
    const filled = Math.round(pct * segments);
    return (
      <div className="space-y-1">
        <div className="flex items-baseline justify-between gap-2">
          <span className="font-display font-bold uppercase tracking-wider text-sm text-[#c5cedd]">
            {label}
          </span>
          <div className="flex items-baseline gap-1.5 font-mono-tech tabular-nums">
            <span className="text-xl font-bold text-[#f8fafc]">
              {Math.round(value)}
              {unit}
            </span>
            {delta !== 0 && (
              <span
                className={`text-xs font-bold ${delta > 0 ? 'text-[#22c55e]' : 'text-[#ff5c4d]'}`}
              >
                {delta > 0 ? `+${delta}` : delta}
              </span>
            )}
          </div>
        </div>
        <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${segments}, minmax(0, 1fr))` }}>
          {Array.from({ length: segments }).map((_, i) => (
            <div
              key={i}
              className="h-2 -skew-x-12 transition-opacity duration-200"
              style={{
                backgroundColor:
                  i < filled ? accentColor ?? 'var(--rc-hero)' : 'rgba(248, 250, 252, 0.12)',
              }}
            />
          ))}
        </div>
      </div>
    );
  }

  // Radial broadcast speedometer-style arc gauge
  const stroke = 7;
  const radius = (size - stroke * 2) / 2;
  const cx = size / 2;
  const cy = size / 2;
  const sweepDeg = 250;
  const circ = 2 * Math.PI * radius;
  const arcLen = circ * (sweepDeg / 360);
  const dashOffset = arcLen * (1 - pct);

  return (
    <div className="flex flex-col items-center">
      <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
          <g transform={`rotate(145 ${cx} ${cy})`}>
            <circle
              cx={cx}
              cy={cy}
              r={radius}
              fill="none"
              stroke="rgba(248, 250, 252, 0.12)"
              strokeWidth={stroke}
              strokeDasharray={`${arcLen} ${circ}`}
              strokeLinecap="butt"
            />
            {typeof compareValue === 'number' && (
              <circle
                cx={cx}
                cy={cy}
                r={radius}
                fill="none"
                stroke="rgba(0, 229, 255, 0.35)"
                strokeWidth={stroke}
                strokeDasharray={`${arcLen} ${circ}`}
                strokeDashoffset={
                  arcLen * (1 - Math.max(0, Math.min(1, compareValue / Math.max(1, max))))
                }
                strokeLinecap="butt"
              />
            )}
            <circle
              cx={cx}
              cy={cy}
              r={radius}
              fill="none"
              stroke={accentColor ?? 'var(--rc-hero)'}
              strokeWidth={stroke}
              strokeDasharray={`${arcLen} ${circ}`}
              strokeDashoffset={dashOffset}
              strokeLinecap="butt"
            />
          </g>
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center pt-1">
          <span className="font-hero font-black italic text-xl leading-none text-[#f8fafc] tabular-nums">
            {Math.round(value)}
          </span>
          {unit && (
            <span className="font-mono-tech text-[11px] font-bold text-[#c5cedd]">{unit}</span>
          )}
        </div>
      </div>
      <div className="mt-0.5 text-center">
        <span className="font-display font-bold uppercase tracking-wider text-xs text-[#c5cedd]">
          {label}
        </span>
        {delta !== 0 && (
          <span
            className={`ml-1.5 font-mono-tech text-xs font-bold ${
              delta > 0 ? 'text-[#22c55e]' : 'text-[#ff5c4d]'
            }`}
          >
            {delta > 0 ? `+${delta}` : delta}
          </span>
        )}
      </div>
    </div>
  );
};
