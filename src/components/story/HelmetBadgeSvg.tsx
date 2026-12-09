import React from 'react';
import { getHelmetColors } from '../../data/characters';
import { HelmetConfig } from '../../types/game';

interface HelmetBadgeSvgProps {
  helmet: HelmetConfig;
  className?: string;
}

export const HelmetBadgeSvg: React.FC<HelmetBadgeSvgProps> = ({
  helmet,
  className = 'w-10 h-10',
}) => {
  const { shell, stripe, visor, stripeStyle } = getHelmetColors(helmet);

  return (
    <svg
      viewBox="0 0 64 64"
      className={className}
      aria-label={`Helmet ${helmet.presetId} ${stripeStyle}`}
    >
      {/* Outer Helmet Dome & Chin Guard */}
      <path
        d="M12 37 C12 20 22 11 35 11 C47 11 54 19 54 32 L54 44 C54 49 49 52 42 52 L20 52 C14 52 12 47 12 37 Z"
        fill={shell}
        stroke="rgba(255,255,255,0.22)"
        strokeWidth="1.6"
      />

      {/* Racing Stripe Patterns */}
      {stripeStyle === 'center' && (
        <path d="M27 11.5 L35 11.5 L33 25 L25 25 Z" fill={stripe} opacity="0.92" />
      )}
      {stripeStyle === 'twin' && (
        <>
          <path d="M24 12 L28.5 12 L26.5 25 L22 25 Z" fill={stripe} opacity="0.92" />
          <path d="M32 11.5 L36.5 11.5 L34.5 25 L30 25 Z" fill={stripe} opacity="0.92" />
        </>
      )}
      {stripeStyle === 'chevron' && (
        <path
          d="M17 24 L31 15 L45 24 L42 28 L31 21 L20 28 Z"
          fill={stripe}
          opacity="0.94"
        />
      )}
      {stripeStyle === 'wing' && (
        <path
          d="M14 39 L27 29 L48 25 L48 30 L28 34 L14 45 Z"
          fill={stripe}
          opacity="0.92"
        />
      )}

      {/* Tinted Aero Visor */}
      <path
        d="M27 25 L52 24 C53.5 28 53.5 34 52 38 L29 39 C26 39 25 36 25 32 C25 28 25.5 25 27 25 Z"
        fill={visor}
        stroke="rgba(255,255,255,0.35)"
        strokeWidth="1.2"
      />
      {/* Visor Highlight */}
      <path d="M31 27.5 L49 26.8 L48 29.2 L30 29.8 Z" fill="rgba(255,255,255,0.34)" />

      {/* Lower Collar Trim */}
      <path d="M16 48 L48 48 L46 52 L19 52 Z" fill="rgba(10,12,16,0.65)" />
    </svg>
  );
};
