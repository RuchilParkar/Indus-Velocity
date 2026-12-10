import React from 'react';
import { Radio } from 'lucide-react';
import { getHelmetColors, NR_CHARACTER_PROFILE } from '../../data/characters';
import { HelmetConfig, StoryExpression, StorySpeaker } from '../../types/game';

interface StoryPortraitProps {
  speaker: StorySpeaker;
  expression?: StoryExpression;
  helmetConfig?: HelmetConfig;
  size?: 'sm' | 'md' | 'lg';
}

export const StoryPortrait: React.FC<StoryPortraitProps> = ({
  speaker,
  expression,
  helmetConfig,
  size = 'lg',
}) => {
  if (speaker === 'PIT WALL') {
    if (size === 'lg' || size === 'md') {
      const boxClass =
        size === 'md'
          ? 'w-24 h-28 sm:w-28 sm:h-32'
          : 'w-24 h-28 sm:w-36 sm:h-44';
      return (
        <div
          className={`${boxClass} rounded-lg bg-[#0D1017] border border-[#14B8A6]/40 flex flex-col items-center justify-center gap-2 shrink-0 shadow-inner`}
        >
          <div className="w-11 h-11 rounded-full bg-[#14B8A6]/15 border border-[#14B8A6]/50 flex items-center justify-center">
            <Radio className="w-5 h-5 text-[#2DD4BF]" strokeWidth={1.8} />
          </div>
          <div className="flex items-end gap-1 h-4">
            <span className="w-1 h-2 bg-[#14B8A6]/60 rounded-full" />
            <span className="w-1 h-3.5 bg-[#2DD4BF] rounded-full" />
            <span className="w-1 h-2.5 bg-[#14B8A6]/80 rounded-full" />
            <span className="w-1 h-4 bg-[#2DD4BF] rounded-full" />
            <span className="w-1 h-2 bg-[#14B8A6]/60 rounded-full" />
          </div>
          <span className="font-mono-tech text-[10px] tracking-widest text-[#5EEAD4] uppercase">
            Pit Radio
          </span>
        </div>
      );
    }
    return (
      <div className="w-8 h-8 rounded-full bg-[#181B22] border border-white/15 flex items-center justify-center shrink-0">
        <Radio className="w-4 h-4 text-[#E10600]" strokeWidth={1.8} />
      </div>
    );
  }

  const sizeClass =
    size === 'sm'
      ? 'w-14 h-16'
      : size === 'md'
        ? 'w-24 h-28 sm:w-28 sm:h-32'
        : 'w-24 h-28 sm:w-36 sm:h-44';

  const isNr = speaker === 'NR';
  const expr = expression ?? (isNr ? 'determined' : 'cold');
  const nrHelmetColors = getHelmetColors(helmetConfig ?? NR_CHARACTER_PROFILE.helmet);

  return (
    <div
      data-testid={`portrait-${speaker.toLowerCase()}-${expr}`}
      className={`${sizeClass} relative rounded-xl overflow-hidden border shrink-0 select-none ${
        isNr
          ? 'bg-gradient-to-b from-[#0C2124] via-[#0B1418] to-[#080B0F] border-[#14B8A6]/45 shadow-[0_8px_24px_rgba(20,184,166,0.18)]'
          : 'bg-gradient-to-b from-[#26120B] via-[#130D0E] to-[#08090D] border-[#F97316]/45 shadow-[0_8px_24px_rgba(249,115,22,0.18)]'
      }`}
      aria-label={isNr ? `Nr portrait (${expr})` : `Hades portrait (${expr})`}
    >
      {isNr ? (
        <svg viewBox="0 0 120 140" className="w-full h-full">
          <defs>
            <linearGradient id="nrSuit" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#162126" />
              <stop offset="100%" stopColor="#0C1115" />
            </linearGradient>
            <linearGradient id="nrGlow" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#14B8A6" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#14B8A6" stopOpacity="0" />
            </linearGradient>
          </defs>
          <rect width="120" height="140" fill="url(#nrGlow)" />
          {/* Ponytail & Back Hair */}
          <path d="M40 34 Q24 44 26 78 Q34 68 42 54 Z" fill="#13171F" />
          <ellipse cx="60" cy="40" rx="22" ry="22" fill="#151922" />
          {/* Racing Suit & Teal/White Shoulders */}
          <path d="M16 140 L24 102 Q42 92 60 92 Q78 92 96 102 L104 140 Z" fill="url(#nrSuit)" />
          <path d="M24 104 L42 96 L48 140 L18 140 Z" fill="#14B8A6" fillOpacity="0.88" />
          <path d="M96 104 L78 96 L72 140 L102 140 Z" fill="#F8FAFC" fillOpacity="0.22" />
          <path d="M45 94 L60 112 L75 94" fill="none" stroke="#14B8A6" strokeWidth="2.4" />
          {/* Neck */}
          <rect x="52" y="72" width="16" height="24" rx="6" fill="#D4A383" />
          <path d="M52 75 Q60 84 68 75 L68 72 L52 72 Z" fill="#B98463" />
          {/* Face */}
          <path d="M42 42 Q42 74 60 77 Q78 74 78 42 Q78 24 60 24 Q42 24 42 42 Z" fill="#DDA988" />
          {/* Sleek Swept Bangs */}
          <path d="M39 42 Q42 20 62 20 Q80 20 80 42 Q72 30 58 31 Q47 32 39 42 Z" fill="#171B24" />
          {/* Expression: Brows & Eyes */}
          {expr === 'smiling' ? (
            <>
              <path d="M46 46 Q51 43 56 46" fill="none" stroke="#11151D" strokeWidth="2" strokeLinecap="round" />
              <path d="M74 46 Q69 43 64 46" fill="none" stroke="#11151D" strokeWidth="2" strokeLinecap="round" />
              <ellipse cx="51" cy="52" rx="3.1" ry="2.2" fill="#111827" />
              <ellipse cx="69" cy="52" rx="3.1" ry="2.2" fill="#111827" />
              <circle cx="52" cy="51.2" r="1" fill="#5EEAD4" />
              <circle cx="70" cy="51.2" r="1" fill="#5EEAD4" />
            </>
          ) : expr === 'neutral' ? (
            <>
              <path d="M46 47 L55 47" stroke="#11151D" strokeWidth="2" strokeLinecap="round" />
              <path d="M74 47 L65 47" stroke="#11151D" strokeWidth="2" strokeLinecap="round" />
              <ellipse cx="51" cy="52" rx="3" ry="2" fill="#111827" />
              <ellipse cx="69" cy="52" rx="3" ry="2" fill="#111827" />
              <circle cx="51.8" cy="51.5" r="0.9" fill="#5EEAD4" />
              <circle cx="69.8" cy="51.5" r="0.9" fill="#5EEAD4" />
            </>
          ) : (
            <>
              <path d="M46 46 L55 49" stroke="#11151D" strokeWidth="2.3" strokeLinecap="round" />
              <path d="M74 46 L65 49" stroke="#11151D" strokeWidth="2.3" strokeLinecap="round" />
              <ellipse cx="51" cy="52" rx="3" ry="1.9" fill="#111827" />
              <ellipse cx="69" cy="52" rx="3" ry="1.9" fill="#111827" />
              <circle cx="52" cy="51.4" r="0.9" fill="#5EEAD4" />
              <circle cx="70" cy="51.4" r="0.9" fill="#5EEAD4" />
            </>
          )}
          {/* Nose & Expression Mouth */}
          <path d="M60 52 L59 61 L62 62" fill="none" stroke="#B98463" strokeWidth="1.5" strokeLinecap="round" />
          {expr === 'smiling' ? (
            <path d="M53 66 Q60 72 67 66" fill="none" stroke="#8C5343" strokeWidth="2" strokeLinecap="round" />
          ) : expr === 'neutral' ? (
            <path d="M55 67 L65 67" fill="none" stroke="#8C5343" strokeWidth="1.8" strokeLinecap="round" />
          ) : (
            <path d="M54 67.5 Q60 66 66 67.5" fill="none" stroke="#8C5343" strokeWidth="1.8" strokeLinecap="round" />
          )}
          {/* Suit Chest Badge */}
          <rect x="44" y="118" width="20" height="9" rx="2" fill="#0B1115" stroke="#14B8A6" strokeWidth="1" />
          <text x="54" y="125" textAnchor="middle" fill="#5EEAD4" fontSize="6.5" fontWeight="700" fontFamily="monospace">NR</text>
          {/* Helmet tucked cleanly under arm on side */}
          <g transform="translate(74, 100)">
            <path d="M2 22 C2 8 11 2 22 2 C32 2 38 9 38 20 L38 34 L4 34 C2 34 2 29 2 22 Z" fill={nrHelmetColors.shell} stroke="rgba(255,255,255,0.45)" strokeWidth="1.4" />
            <path d="M12 2.5 L20 2.5 L18 14 L10 14 Z" fill={nrHelmetColors.stripe} opacity="0.92" />
            <path d="M20 14 L37 13.5 C38 17 38 22 37 25 L20 25.5 C18 25.5 18 14 20 14 Z" fill={nrHelmetColors.visor} />
          </g>
        </svg>
      ) : (
        <svg viewBox="0 0 120 140" className="w-full h-full">
          <defs>
            <linearGradient id="hadesSuit" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#141418" />
              <stop offset="100%" stopColor="#070709" />
            </linearGradient>
            <linearGradient id="hadesGlow" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#F97316" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#EA580C" stopOpacity="0" />
            </linearGradient>
          </defs>
          <rect width="120" height="140" fill="url(#hadesGlow)" />
          {/* Obsidian Champion Suit + Ember Accent Lines */}
          <path d="M12 140 L20 98 Q40 88 60 88 Q80 88 100 98 L108 140 Z" fill="url(#hadesSuit)" />
          <path d="M22 100 L42 91 L46 140" fill="none" stroke="#F97316" strokeWidth="2.4" />
          <path d="M98 100 L78 91 L74 140" fill="none" stroke="#F97316" strokeWidth="2.4" />
          <path d="M44 92 L60 116 L76 92" fill="none" stroke="#EF4444" strokeWidth="2" />
          {/* Neck */}
          <rect x="50" y="70" width="20" height="25" rx="4" fill="#B88B72" />
          <path d="M50 75 Q60 84 70 75 L70 70 L50 70 Z" fill="#8C644E" />
          {/* Angular Jaw & Face */}
          <path d="M39 40 L41 64 L52 77 L68 77 L79 64 L81 40 Q80 22 60 22 Q40 22 39 40 Z" fill="#C7997E" />
          {/* Sharp Swept Dark Hair */}
          <path d="M38 44 Q37 18 60 17 Q83 18 82 44 Q77 29 66 28 Q54 25 46 32 Z" fill="#0B0C10" />
          {/* Expression: Cold / Calm / Half-Smile */}
          {expr === 'half-smile' ? (
            <>
              <path d="M44 46.5 Q50 45 55 46.5" fill="none" stroke="#0B0C10" strokeWidth="2.2" strokeLinecap="round" />
              <path d="M76 46 Q70 44.5 65 46.5" fill="none" stroke="#0B0C10" strokeWidth="2.2" strokeLinecap="round" />
              <rect x="46" y="50" width="7" height="3.2" rx="1.5" fill="#111827" />
              <rect x="67" y="50" width="7" height="3.2" rx="1.5" fill="#111827" />
              <circle cx="49.5" cy="51.6" r="1" fill="#F97316" />
              <circle cx="70.5" cy="51.6" r="1" fill="#F97316" />
            </>
          ) : expr === 'calm' ? (
            <>
              <path d="M44 47 L55 47" stroke="#0B0C10" strokeWidth="2.3" strokeLinecap="round" />
              <path d="M76 47 L65 47" stroke="#0B0C10" strokeWidth="2.3" strokeLinecap="round" />
              <rect x="46" y="50" width="7" height="3.2" rx="1.5" fill="#111827" />
              <rect x="67" y="50" width="7" height="3.2" rx="1.5" fill="#111827" />
              <circle cx="49.5" cy="51.6" r="1" fill="#F97316" />
              <circle cx="70.5" cy="51.6" r="1" fill="#F97316" />
            </>
          ) : (
            <>
              <path d="M44 46 L55 48.5" stroke="#0B0C10" strokeWidth="2.6" strokeLinecap="round" />
              <path d="M76 46 L65 48.5" stroke="#0B0C10" strokeWidth="2.6" strokeLinecap="round" />
              <rect x="46" y="50.5" width="7" height="2.6" rx="1.2" fill="#111827" />
              <rect x="67" y="50.5" width="7" height="2.6" rx="1.2" fill="#111827" />
              <circle cx="49.5" cy="51.8" r="1" fill="#FF5A1F" />
              <circle cx="70.5" cy="51.8" r="1" fill="#FF5A1F" />
            </>
          )}
          {/* Straight Nose & Composed / Half-Smile Mouth */}
          <path d="M60 49 L60 61 L63 62" fill="none" stroke="#9A6E58" strokeWidth="1.6" strokeLinecap="round" />
          {expr === 'half-smile' ? (
            <path d="M53 68 Q62 68.5 68 65" fill="none" stroke="#7A4C3E" strokeWidth="2" strokeLinecap="round" />
          ) : expr === 'calm' ? (
            <path d="M53 68 L66 68" stroke="#7A4C3E" strokeWidth="1.8" strokeLinecap="round" />
          ) : (
            <path d="M53 68.5 L67 67.5" stroke="#7A4C3E" strokeWidth="2" strokeLinecap="round" />
          )}
          {/* Shoulder Number #13 */}
          <rect x="49" y="118" width="22" height="9" rx="2" fill="#0A0A0D" stroke="#F97316" strokeWidth="1" />
          <text x="60" y="125" textAnchor="middle" fill="#FB923C" fontSize="6.5" fontWeight="700" fontFamily="monospace">#13</text>
        </svg>
      )}
    </div>
  );
};
