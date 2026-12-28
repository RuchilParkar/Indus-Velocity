import React from 'react';
import { Badge } from './Badge';

export type ToastTone = 'hero' | 'neon' | 'cyan' | 'emerald' | 'danger';

interface ToastProps {
  visible?: boolean;
  label?: string;
  message: string;
  tone?: ToastTone;
  icon?: React.ReactNode;
  className?: string;
}

const SURFACE_TONE: Record<ToastTone, string> = {
  hero: 'bg-[#f2efe9] text-[#0b0c10] border-[#0b0c10]',
  neon: 'bg-[#ffe600] text-[#0b0c10] border-[#0b0c10]',
  cyan: 'bg-[#00e5ff] text-[#0b0c10] border-[#0b0c10]',
  emerald: 'bg-[#16c765] text-[#0b0c10] border-[#0b0c10]',
  danger: 'bg-[#ff1f1f] text-[#f2efe9] border-[#0b0c10]',
};

export const Toast: React.FC<ToastProps> = ({
  visible = true,
  label = 'RACE CONTROL',
  message,
  tone = 'neon',
  icon,
  className = '',
}) => {
  if (!visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`mp-anim-rise border-[3px] shadow-[5px_5px_0_#0b0c10] px-3.5 py-2 flex items-center gap-3 ${SURFACE_TONE[tone]} ${className}`}
    >
      <Badge tone="carbon" tape>
        {label}
      </Badge>
      {icon && <span className="shrink-0">{icon}</span>}
      <span className="font-body font-bold uppercase text-base tracking-wide truncate">
        {message}
      </span>
    </div>
  );
};
