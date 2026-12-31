import React from 'react';
import { SpatialParallaxState } from './useSpatialParallax';

export interface GlassWindowProps extends React.HTMLAttributes<HTMLDivElement> {
  depth?: 1 | 2 | 3;
  parallax?: SpatialParallaxState | null;
  sheen?: boolean;
  rounded?: 'md' | 'lg';
}

export const GlassWindow: React.FC<GlassWindowProps> = ({
  depth = 2,
  parallax = null,
  sheen = true,
  rounded = 'md',
  className = '',
  style,
  children,
  ...rest
}) => {
  const depthTransform = parallax
    ? `perspective(1200px) rotateX(${parallax.rx}deg) rotateY(${parallax.ry}deg) translateZ(${
        depth === 3 ? 20 : depth === 1 ? -8 : 0
      }px)`
    : undefined;

  const radiusClass = rounded === 'lg' ? 'rounded-[32px]' : 'rounded-[26px]';

  return (
    <div
      style={{
        transform: depthTransform,
        transition: 'transform 140ms ease-out',
        ...style,
      }}
      className={`spatial-glass sp-window-enter overflow-hidden ${radiusClass} ${className}`}
      {...rest}
    >
      {sheen && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 sp-ambient-sheen"
          style={{
            background: parallax
              ? `radial-gradient(circle at ${parallax.hx}% ${parallax.hy}%, rgba(255,255,255,0.16) 0%, transparent 55%)`
              : 'radial-gradient(circle at 25% 15%, rgba(255,255,255,0.14) 0%, transparent 55%)',
          }}
        />
      )}
      <div className="relative z-10 h-full">{children}</div>
    </div>
  );
};
