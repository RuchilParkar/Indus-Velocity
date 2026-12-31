import React from 'react';
import { soundEngine } from '../../audio/soundEngine';

export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'icon'
  | 'cta'
  | 'default'
  | 'ghost'
  | 'danger'
  | 'gold';
export type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  active?: boolean;
  fullWidth?: boolean;
  pulse?: boolean;
  shakeOnSelect?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

export function triggerPosterCameraShake(_intensity = 1): void {
  // Spatial UI uses smooth spring press feedback instead of brutalist shake
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-[var(--sp-accent)] text-[var(--sp-accent-ink)] font-semibold border border-white/40 shadow-[0_10px_28px_var(--sp-accent-glow)] hover:brightness-110',
  cta:
    'bg-[var(--sp-accent)] text-[var(--sp-accent-ink)] font-semibold border border-white/40 shadow-[0_10px_28px_var(--sp-accent-glow)] hover:brightness-110',
  secondary:
    'spatial-pill text-[var(--sp-ink)] font-medium hover:bg-white/15',
  default:
    'spatial-pill text-[var(--sp-ink)] font-medium hover:bg-white/15',
  ghost:
    'bg-transparent text-[var(--sp-ink-muted)] hover:text-[var(--sp-ink)] hover:bg-white/10 border border-transparent',
  danger:
    'bg-rose-500/85 text-white font-semibold border border-rose-300/40 shadow-[0_8px_24px_rgba(244,63,94,0.35)] hover:bg-rose-500',
  gold:
    'bg-amber-400 text-[#0f172a] font-semibold border border-amber-200/60 shadow-[0_8px_24px_rgba(251,191,36,0.35)] hover:brightness-105',
  icon:
    'spatial-pill text-[var(--sp-ink)] !px-0 aspect-square',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-[44px] px-4 text-sm rounded-full',
  md: 'min-h-[46px] px-5 text-base rounded-full',
  lg: 'min-h-[54px] px-7 text-base rounded-full',
};

export const Button: React.FC<ButtonProps> = ({
  variant = 'secondary',
  size = 'md',
  active = false,
  fullWidth = false,
  pulse: _pulse = false,
  shakeOnSelect: _shake = false,
  leftIcon,
  rightIcon,
  className = '',
  onClick,
  onMouseEnter,
  disabled,
  children,
  ...rest
}) => {
  const activeStyle = active
    ? 'ring-2 ring-[var(--sp-accent)] bg-white/18 text-[var(--sp-ink)]'
    : '';

  return (
    <button
      type="button"
      disabled={disabled}
      onMouseEnter={(e) => {
        if (!disabled) soundEngine.playHover();
        onMouseEnter?.(e);
      }}
      onClick={(e) => {
        if (!disabled) soundEngine.playClick();
        onClick?.(e);
      }}
      className={`spatial-interactive inline-flex items-center justify-center gap-2.5 tracking-normal select-none cursor-pointer disabled:opacity-40 disabled:pointer-events-none ${fullWidth ? 'w-full' : ''} ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${activeStyle} ${className}`}
      {...rest}
    >
      {leftIcon && <span className="shrink-0 flex items-center">{leftIcon}</span>}
      {children}
      {rightIcon && <span className="shrink-0 flex items-center">{rightIcon}</span>}
    </button>
  );
};
