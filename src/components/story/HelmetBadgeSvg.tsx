import React from 'react';
import { getHelmetColors } from '../../data/characters';
import { HelmetConfig } from '../../types/game';

interface HelmetBadgeSvgProps {
  helmet: HelmetConfig;
  className?: string;
  variant?: 'auto' | 'nr' | 'hades';
  flare?: boolean;
}

export const HelmetBadgeSvg: React.FC<HelmetBadgeSvgProps> = ({
  helmet,
  className = 'w-10 h-10',
  variant = 'auto',
  flare = false,
}) => {
  const { shell, stripe, visor, stripeStyle } = getHelmetColors(helmet);
  const resolvedVariant =
    variant !== 'auto'
      ? variant
      : helmet.presetId === 'obsidian' || helmet.presetId === 'hades'
        ? 'hades'
        : helmet.presetId === 'solaris'
          ? 'nr'
          : 'player';

  const uid = React.useId().replace(/:/g, '');

  return (
    <svg
      viewBox="0 0 64 64"
      className={className}
      aria-label={`Helmet ${helmet.presetId} ${stripeStyle}`}
    >
      <defs>
        <linearGradient id={`nr-grad-${uid}`} x1="0%" y1="15%" x2="100%" y2="85%">
          <stop offset="0%" stopColor="#F5F2EA" />
          <stop offset="58%" stopColor="#EFE3BE" />
          <stop offset="100%" stopColor="#C9A227" />
        </linearGradient>
      </defs>

      {/* Outer Helmet Dome & Chin Guard */}
      <path
        d="M12 37 C12 20 22 11 35 11 C47 11 54 19 54 32 L54 44 C54 49 49 52 42 52 L20 52 C14 52 12 47 12 37 Z"
        fill={resolvedVariant === 'nr' ? `url(#nr-grad-${uid})` : resolvedVariant === 'hades' ? '#111114' : shell}
        stroke={resolvedVariant === 'hades' ? 'rgba(179,38,30,0.55)' : 'rgba(255,255,255,0.25)'}
        strokeWidth="1.6"
      />

      {resolvedVariant === 'nr' ? (
        <>
          {/* White-to-Gold Crown Accent + Stylized Flying Paper Crane (with subtle M & A wing marks) */}
          <path d="M18 19 C26 12 40 12 48 20" stroke="#C9A227" strokeWidth="2.2" fill="none" />
          <g transform="translate(22, 13) scale(0.9)">
            <path
              d="M2 10 L11 4 L20 7 L14 11 L21 15 L10 13 L4 16 Z"
              fill="#C9A227"
              stroke="#FFFFFF"
              strokeWidth="0.7"
              strokeLinejoin="round"
            />
            <text x="8" y="10.2" fontSize="3.3" fill="#181208" fontWeight="bold" fontFamily="sans-serif">
              M
            </text>
            <text x="13" y="13.2" fontSize="3.3" fill="#181208" fontWeight="bold" fontFamily="sans-serif">
              A
            </text>
          </g>
        </>
      ) : resolvedVariant === 'hades' ? (
        <>
          {/* Hades Matte Black Crown + Cracked Ember Red Fissures */}
          <path
            d="M31 24 L25 17 L20 20 M31 24 L37 14 L43 17 M28 38 L19 42 L15 39 M44 37 L50 43 M34 25 L35 12"
            fill="none"
            stroke={flare ? '#FF4D2D' : '#B3261E'}
            strokeWidth={flare ? '1.9' : '1.4'}
            strokeLinecap="round"
          />
          {flare && (
            <path
              d="M31 24 L25 17 L20 20 M31 24 L37 14 L43 17 M28 38 L19 42"
              fill="none"
              stroke="#FF9B54"
              strokeWidth="0.7"
              strokeLinecap="round"
              opacity="0.9"
            />
          )}
          {/* Subtle 'L' for Lucan inside chin strap */}
          <text x="17" y="49.5" fontSize="4.2" fill="#8C8C96" fontWeight="bold" fontFamily="monospace">
            L
          </text>
        </>
      ) : (
        <>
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
            <path d="M17 24 L31 15 L45 24 L42 28 L31 21 L20 28 Z" fill={stripe} opacity="0.94" />
          )}
          {stripeStyle === 'wing' && (
            <path d="M14 39 L27 29 L48 25 L48 30 L28 34 L14 45 Z" fill={stripe} opacity="0.92" />
          )}
        </>
      )}

      {/* Tinted Aero Visor */}
      <path
        d="M27 25 L52 24 C53.5 28 53.5 34 52 38 L29 39 C26 39 25 36 25 32 C25 28 25.5 25 27 25 Z"
        fill={resolvedVariant === 'hades' ? '#1E0C0C' : resolvedVariant === 'nr' ? '#17202B' : visor}
        stroke={resolvedVariant === 'hades' ? '#B3261E' : 'rgba(255,255,255,0.35)'}
        strokeWidth="1.2"
      />
      {/* Visor Highlight */}
      <path d="M31 27.5 L49 26.8 L48 29.2 L30 29.8 Z" fill="rgba(255,255,255,0.34)" />

      {/* Lower Collar Trim */}
      <path d="M16 48 L48 48 L46 52 L19 52 Z" fill="rgba(10,12,16,0.68)" />
    </svg>
  );
};
