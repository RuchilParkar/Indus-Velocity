import React from 'react';
import { Bar } from './Bar';

interface StatBarProps {
  label: string;
  value: number;
  max?: number;
  delta?: number;
  color?: 'accent' | 'cyan' | 'gold' | 'emerald' | 'hero' | 'neon';
  segments?: number;
}

const TONE_MAP: Record<NonNullable<StatBarProps['color']>, 'hero' | 'yellow' | 'cyan' | 'gold' | 'emerald'> = {
  accent: 'hero',
  hero: 'hero',
  neon: 'yellow',
  cyan: 'cyan',
  gold: 'gold',
  emerald: 'emerald',
};

export const StatBar: React.FC<StatBarProps> = ({
  label,
  value,
  max = 100,
  delta,
  color = 'accent',
  segments = 10,
}) => {
  return (
    <Bar
      label={label}
      value={value}
      max={max}
      delta={delta}
      tone={TONE_MAP[color]}
      segments={segments}
    />
  );
};
