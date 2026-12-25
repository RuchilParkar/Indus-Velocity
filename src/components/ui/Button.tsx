import React from 'react';
import { soundEngine } from '../../audio/soundEngine';

export type ButtonVariant = 'cta' | 'primary' | 'secondary' | 'gold' | 'ghost';
export type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  pulse?: boolean;
  fullWidth?: boolean;
  silent?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  cta:
    'bg-[linear-gradient(115deg,#ff1e1e_0%,#ff5514_55%,#ff8a1f_100%)] text-white border border-[#ff9d5c]/50 shadow-[0_10px_28px_rgba(255,42,24,0.38)] hover:brightness-110 iv-sheen',
  primary:
    'bg-white text-[#080a0f] border border-white/80 hover:bg-[#f2f5fa] shadow-[0_8px_22px_rgba(0,0,0,0.4)] iv-sheen',
  secondary:
    'bg-[linear-gradient(145deg,rgba(26,31,44,0.88),rgba(14,17,25,0.82))] text-[#f4f6fa] border border-white/14 hover:border-white/30 hover:bg-[rgba(34,40,56,0.92)] backdrop-blur-md shadow-[0_8px_24px_rgba(0,0,0,0.35)]',
  gold:
    'bg-[linear-gradient(115deg,#cf8f1e_0%,#f7c857_55%,#e1a328_100%)] text-[#111216] border border-[#ffe294]/65 shadow-[0_8px_26px_rgba(245,185,66,0.3)] hover:brightness-105 iv-sheen',
  ghost:
    'bg-transparent text-[#b8c0d0] border border-transparent hover:text-white hover:bg-white/[0.08]',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'h-9 px-3.5 text-xs rounded-lg gap-1.5',
  md: 'h-11 px-4.5 text-sm rounded-xl gap-2',
  lg: 'h-13 px-6 text-sm sm:text-base rounded-xl gap-2.5',
};

export const Button: React.FC<ButtonProps> = ({
  variant = 'secondary',
  size = 'md',
  leftIcon,
  rightIcon,
  pulse = false,
  fullWidth = false,
  silent = false,
  className = '',
  onClick,
  onMouseEnter,
  children,
  ...rest
}) => {
  return (
    <button
      type={rest.type ?? 'button'}
      onClick={(e) => {
        if (!silent) soundEngine.playClick();
        onClick?.(e);
      }}
      onMouseEnter={(e) => {
        if (!silent) soundEngine.playHover();
        onMouseEnter?.(e);
      }}
      className={[
        'inline-flex items-center justify-center font-display font-bold tracking-wide transition-all duration-200 cursor-pointer select-none active:scale-[0.97] disabled:opacity-45 disabled:pointer-events-none',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        pulse ? 'iv-cta-pulse' : '',
        fullWidth ? 'w-full' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...rest}
    >
      {leftIcon && <span className="shrink-0 flex items-center">{leftIcon}</span>}
      <span className="truncate">{children}</span>
      {rightIcon && <span className="shrink-0 flex items-center">{rightIcon}</span>}
    </button>
  );
};
