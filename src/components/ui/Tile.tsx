import React from 'react';
import { ArrowUpRight } from 'lucide-react';
import { soundEngine } from '../../audio/soundEngine';
import { Badge } from './Badge';
import { triggerPosterCameraShake } from './Button';

interface TileProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  tapeLabel?: string;
  title: string;
  subtitle?: string;
  stamp?: string;
  surface?: 'paper' | 'carbon' | 'yellow' | 'hero';
  visual?: React.ReactNode;
  footer?: React.ReactNode;
  ctaLabel?: string;
  silent?: boolean;
  shakeOnSelect?: boolean;
}

const SURFACE_CLASSES: Record<NonNullable<TileProps['surface']>, string> = {
  paper: 'bg-[#f2efe9] text-[#0b0c10] border-[#0b0c10] shadow-[6px_6px_0_#0b0c10]',
  carbon: 'bg-[#0b0c10] text-[#f2efe9] border-[#f2efe9] shadow-[6px_6px_0_var(--mp-hero)]',
  yellow: 'bg-[#ffe600] text-[#0b0c10] border-[#0b0c10] shadow-[6px_6px_0_#0b0c10]',
  hero: 'bg-[var(--mp-hero)] text-[var(--mp-hero-ink)] border-[#0b0c10] shadow-[6px_6px_0_#0b0c10]',
};

export const Tile: React.FC<TileProps> = ({
  tapeLabel,
  title,
  subtitle,
  stamp,
  surface = 'paper',
  visual,
  footer,
  ctaLabel,
  silent = false,
  shakeOnSelect = true,
  className = '',
  onClick,
  onMouseEnter,
  onFocus,
  children,
  ...rest
}) => {
  const isDark = surface === 'carbon';

  return (
    <button
      type={rest.type ?? 'button'}
      onClick={(e) => {
        if (!silent) soundEngine.playClick();
        if (shakeOnSelect) triggerPosterCameraShake(0.8);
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
        'group relative w-full text-left border-[4px] mp-sweep transition-[transform] duration-140 cursor-pointer active:translate-x-[2px] active:translate-y-[2px] overflow-hidden min-h-[44px]',
        SURFACE_CLASSES[surface],
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...rest}
    >
      {visual && (
        <div className="relative overflow-hidden border-b-[3px] border-[#0b0c10] bg-[#0b0c10]">
          {visual}
          {tapeLabel && (
            <div className="absolute top-2.5 left-2.5">
              <Badge tone="yellow" tape>
                {tapeLabel}
              </Badge>
            </div>
          )}
          {stamp && (
            <div className="absolute top-2.5 right-2.5">
              <Badge tone="carbon" stamp>
                {stamp}
              </Badge>
            </div>
          )}
        </div>
      )}

      <div className="p-3.5 sm:p-4 space-y-2">
        {!visual && (tapeLabel || stamp) && (
          <div className="flex items-center justify-between gap-2">
            {tapeLabel ? (
              <Badge tone="yellow" tape>
                {tapeLabel}
              </Badge>
            ) : (
              <span />
            )}
            {stamp && (
              <Badge tone={isDark ? 'paper' : 'carbon'} stamp>
                {stamp}
              </Badge>
            )}
          </div>
        )}

        <div className="font-poster font-black uppercase text-3xl sm:text-4xl leading-[0.88] tracking-tight truncate">
          {title}
        </div>

        {subtitle && (
          <p className={`text-base font-medium leading-snug ${isDark ? 'text-[#c4c9d4]' : 'text-[#2a2f3d]'}`}>
            {subtitle}
          </p>
        )}

        {children}

        {(footer || ctaLabel) && (
          <div
            className={`pt-2.5 border-t-[2px] flex items-center justify-between gap-2 ${
              isDark ? 'border-[#f2efe9]/25' : 'border-[#0b0c10]'
            }`}
          >
            <div className="min-w-0 flex-1">{footer}</div>
            {ctaLabel && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#0b0c10] text-[#ffe600] font-poster font-black uppercase text-lg tracking-wider shrink-0 group-hover:bg-[var(--mp-hero)] group-hover:text-[var(--mp-hero-ink)] transition-colors">
                <span>{ctaLabel}</span>
                <ArrowUpRight className="w-4 h-4" strokeWidth={2.6} />
              </span>
            )}
          </div>
        )}
      </div>
    </button>
  );
};
