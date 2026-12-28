import React from 'react';
import { Badge, BadgeTone } from './Badge';

export type ChipTone = 'neutral' | 'accent' | 'cyan' | 'gold' | 'emerald' | 'neon' | 'hero';

interface ChipProps {
  children: React.ReactNode;
  tone?: ChipTone;
  icon?: React.ReactNode;
  dot?: boolean;
  className?: string;
}

const CHIP_MAP: Record<ChipTone, BadgeTone> = {
  neutral: 'paper',
  accent: 'hero',
  hero: 'hero',
  neon: 'yellow',
  cyan: 'cyan',
  gold: 'gold',
  emerald: 'emerald',
};

export const Chip: React.FC<ChipProps> = ({
  children,
  tone = 'neutral',
  icon,
  dot: _dot = false,
  className = '',
}) => {
  return (
    <Badge tone={CHIP_MAP[tone]} icon={icon} className={className}>
      {children}
    </Badge>
  );
};
