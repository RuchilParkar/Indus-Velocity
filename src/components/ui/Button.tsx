import React from 'react';
import { soundEngine } from '../../audio/soundEngine';

export function triggerPosterCameraShake(intensity = 1.0): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('iv-poster-shake', { detail: { intensity } }));
}

export type ButtonVariant = 'cta' | 'primary' | 'secondary' | 'gold' | 'ghost' | 'yellow' | 'paper';
export type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  pulse?: boolean;
  fullWidth?: boolean;
  silent?: boolean;
  soundRole?: 'select' | 'back';
  shakeOnSelect?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  cta:
    'bg-[var(--mp-hero)] text-[var(--mp-hero-ink)] border-[3px] border-[#0b0c10] shadow-[4px_4px_0_#0b0c10] hover:bg-[#ffe600] hover:text-[#0b0c10] mp-sweep',
  yellow:
    'bg-[#ffe600] text-[#0b0c10] border-[3px] border-[#0b0c10] shadow-[4px_4px_0_#0b0c10] hover:bg-[#f2efe9] mp-sweep',
  paper:
    'bg-[#f2efe9] text-[#0b0c10] border-[3px] border-[#0b0c10] shadow-[4px_4px_0_#0b0c10] hover:bg-[#ffe600] mp-sweep',
  primary:
    'bg-[#f2efe9] text-[#0b0c10] border-[3px] border-[#0b0c10] shadow-[4px_4px_0_#0b0c10] hover:bg-[#ffe600] mp-sweep',
  secondary:
    'bg-[#14161d] text-[#f2efe9] border-[3px] border-[#f2efe9] shadow-[4px_4px_0_var(--mp-hero)] hover:bg-[#ffe600] hover:text-[#0b0c10] hover:border-[#0b0c10] mp-sweep',
  gold:
    'bg-[#f5b942] text-[#0b0c10] border-[3px] border-[#0b0c10] shadow-[4px_4px_0_#0b0c10] hover:bg-[#ffe600] mp-sweep',
  ghost:
    'bg-transparent text-[#f2efe9] border-[3px] border-transparent hover:border-[#f2efe9] hover:bg-[#14161d]',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-[44px] px-4 text-sm gap-2',
  md: 'min-h-[48px] px-5 text-base gap-2.5',
  lg: 'min-h-[56px] px-7 text-lg gap-3',
};

export const Button: React.FC<ButtonProps> = ({
  variant = 'secondary',
  size = 'md',
  leftIcon,
  rightIcon,
  pulse: _pulse = false,
  fullWidth = false,
  silent = false,
  soundRole = 'select',
  shakeOnSelect = false,
  className = '',
  onClick,
  onMouseEnter,
  onFocus,
  children,
  ...rest
}) => {
  return (
    <button
      type={rest.type ?? 'button'}
      onClick={(e) => {
        if (!silent) {
          if (soundRole === 'back') soundEngine.playBack();
          else soundEngine.playClick();
        }
        if (shakeOnSelect) triggerPosterCameraShake(0.9);
        onClick?.(e);
      }}
      onMouseEnter={(e) => {
        if (!silent) soundEngine.playHover();
        onMouseEnter?.(e);
      }}
      onFocus={(e) => {
        if (!silent) soundEngine.playHover();
        onFocus?.(e);
      }}
      className={[
        'group relative inline-flex items-center justify-center font-body font-bold uppercase tracking-wider mp-clip-sm transition-[transform,background-color,color,border-color] duration-140 cursor-pointer select-none active:translate-x-[2px] active:translate-y-[2px] active:shadow-none disabled:opacity-45 disabled:pointer-events-none',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        fullWidth ? 'w-full' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...rest}
    >
      {leftIcon && <span className="shrink-0 flex items-center">{leftIcon}</span>}
      <span className="truncate">{children}</span>
      {rightIcon && (
        <span className="shrink-0 flex items-center transition-transform duration-140 group-hover:translate-x-1">
          {rightIcon}
        </span>
      )}
    </button>
  );
};
