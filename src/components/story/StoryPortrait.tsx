import React from 'react';
import { getSpeakerVisualMeta, HADES_CHARACTER_PROFILE, NR_CHARACTER_PROFILE, RUCH_CHARACTER_PROFILE } from '../../data/characters';
import { HelmetConfig, StoryAttire, StoryExpression, StorySpeaker } from '../../types/game';
import { HelmetBadgeSvg } from './HelmetBadgeSvg';

interface StoryPortraitProps {
  speaker: StorySpeaker;
  expression?: StoryExpression;
  attire?: StoryAttire;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showHelmet?: boolean;
  helmetFlare?: boolean;
  craneTouch?: boolean;
  playerHelmet?: HelmetConfig;
  isPhone?: boolean;
}

const SIZE_CLASSES: Record<NonNullable<StoryPortraitProps['size']>, string> = {
  sm: 'w-14 h-16',
  md: 'w-20 h-24 sm:w-24 sm:h-28',
  lg: 'w-24 h-28 sm:w-32 sm:h-36',
  xl: 'w-28 h-32 sm:w-40 sm:h-48',
};

function normalizeNrExpression(exp?: StoryExpression): 'warm' | 'focused' | 'tearful-smile' {
  if (exp === 'focused' || exp === 'determined') return 'focused';
  if (exp === 'tearful-smile' || exp === 'smiling') return 'tearful-smile';
  return 'warm';
}

function normalizeHadesExpression(exp?: StoryExpression): 'blank' | 'tired' | 'epilogue-smile' {
  if (exp === 'epilogue-smile' || exp === 'half-smile') return 'epilogue-smile';
  if (exp === 'tired' || exp === 'calm') return 'tired';
  return 'blank';
}

function normalizeRuchExpression(exp?: StoryExpression): 'easy-grin' | 'worried' | 'proud' {
  if (exp === 'worried') return 'worried';
  if (exp === 'proud' || exp === 'smiling') return 'proud';
  return 'easy-grin';
}

export const StoryPortrait: React.FC<StoryPortraitProps> = ({
  speaker,
  expression,
  attire = 'track',
  size = 'lg',
  showHelmet = false,
  helmetFlare = false,
  craneTouch = false,
  playerHelmet,
  isPhone = false,
}) => {
  const sizeClass = SIZE_CLASSES[size];

  if (speaker === 'NR') {
    const exp = normalizeNrExpression(expression);
    const isOffTrack = attire === 'offtrack';
    return (
      <div
        className={`relative shrink-0 rounded-xl overflow-hidden border border-[#C9A227]/45 bg-[#111319] shadow-[0_12px_30px_rgba(0,0,0,0.55)] ${sizeClass}`}
        style={{ background: 'linear-gradient(160deg, #1E1A16 0%, #0E1016 100%)' }}
      >
        <svg viewBox="0 0 120 144" className="w-full h-full" aria-label={NR_CHARACTER_PROFILE.name}>
          <defs>
            <linearGradient id="nrSuitGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#F5F2EA" />
              <stop offset="100%" stopColor="#DCD5C2" />
            </linearGradient>
            <linearGradient id="nrHairGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#261914" />
              <stop offset="100%" stopColor="#140D0A" />
            </linearGradient>
          </defs>

          {/* Warm Solaris Golden Halo Backdrop */}
          <circle cx="60" cy="48" r="44" fill="#C9A227" opacity="0.14" />

          {/* Back Hair: High braided ponytail on track, loose waves off-track */}
          {isOffTrack ? (
            <path
              d="M32 38 C26 56 26 78 30 96 L90 96 C94 78 94 56 88 38 C82 20 38 20 32 38 Z"
              fill="url(#nrHairGrad)"
            />
          ) : (
            <>
              <ellipse cx="60" cy="22" rx="11" ry="12" fill="#18100C" />
              <path
                d="M66 20 C76 28 79 44 77 66 C75 76 72 82 70 84"
                stroke="#18100C"
                strokeWidth="9"
                strokeLinecap="round"
                fill="none"
              />
              <circle cx="71" cy="28" r="2.2" fill="#C9A227" />
            </>
          )}

          {/* Slim Athletic Shoulders & Torso */}
          {isOffTrack ? (
            <>
              {/* Cream Knit Sweater */}
              <path d="M20 144 L26 104 C32 95 45 92 60 92 C75 92 88 95 94 104 L100 144 Z" fill="#EFE6D8" />
              {/* Solaris Jacket Draped Over Shoulders */}
              <path d="M18 144 L23 102 C31 94 40 93 45 96 L40 144 Z" fill="#1D222D" />
              <path d="M102 144 L97 102 C89 94 80 93 75 96 L80 144 Z" fill="#1D222D" />
              <path d="M23 103 L40 144 M97 103 L80 144" stroke="#C9A227" strokeWidth="2.5" />
              {/* Sister's Thread Bracelet hint */}
              <path d="M28 128 C33 125 36 127 38 131" stroke="#D98E8E" strokeWidth="2.5" fill="none" />
            </>
          ) : (
            <>
              {/* Pearl White Race Suit with Gold Shoulder-to-Sleeve Stripes */}
              <path d="M20 144 L26 102 C32 94 45 91 60 91 C75 91 88 94 94 102 L100 144 Z" fill="url(#nrSuitGrad)" />
              <path d="M28 100 L22 144" stroke="#C9A227" strokeWidth="4.2" />
              <path d="M92 100 L98 144" stroke="#C9A227" strokeWidth="4.2" />
              {/* Collar & Tiny Embroidered Paper Crane */}
              <path d="M46 92 L60 105 L74 92" fill="none" stroke="#C9A227" strokeWidth="2.4" />
              <path d="M67 98 L72 95 L75 97 L71 100 Z" fill="#C9A227" />
              {/* Number 27 */}
              <text x="60" y="128" textAnchor="middle" fontSize="13" fontWeight="800" fill="#1B1E26" fontFamily="monospace">
                27
              </text>
            </>
          )}

          {/* Neck */}
          <rect x="52" y="75" width="16" height="20" rx="6" fill="#7D5134" />
          <path d="M52 80 Q60 85 68 80" fill="#5D3A24" opacity="0.4" />

          {/* Gold Stud Earrings */}
          <circle cx="38" cy="60" r="2.1" fill="#C9A227" />
          <circle cx="82" cy="60" r="2.1" fill="#C9A227" />

          {/* Soft Determined Oval Face */}
          <path
            d="M40 44 C40 27 80 27 80 44 C80 61 73 79 60 80 C47 79 40 61 40 44 Z"
            fill="#8D5D3E"
          />

          {/* Framed Hair */}
          <path
            d="M38 49 C37 31 46 22 60 22 C74 22 83 31 82 49 C78 36 69 32 60 33 C51 32 42 36 38 49 Z"
            fill="url(#nrHairGrad)"
          />

          {/* Brows */}
          {exp === 'focused' ? (
            <>
              <path d="M46 47 L56 49.5" stroke="#18100C" strokeWidth="2.2" strokeLinecap="round" />
              <path d="M74 47 L64 49.5" stroke="#18100C" strokeWidth="2.2" strokeLinecap="round" />
            </>
          ) : (
            <>
              <path d="M46 47 Q51 45 56 47" stroke="#18100C" strokeWidth="1.9" fill="none" strokeLinecap="round" />
              <path d="M64 47 Q69 45 74 47" stroke="#18100C" strokeWidth="1.9" fill="none" strokeLinecap="round" />
            </>
          )}

          {/* Expressive Dark Eyes */}
          <ellipse cx="51" cy="54" rx={exp === 'focused' ? 3.8 : 4.2} ry={exp === 'focused' ? 2.4 : 3.3} fill="#FFFFFF" />
          <ellipse cx="69" cy="54" rx={exp === 'focused' ? 3.8 : 4.2} ry={exp === 'focused' ? 2.4 : 3.3} fill="#FFFFFF" />
          <circle cx="51" cy="54" r="2.3" fill="#1C120E" />
          <circle cx="69" cy="54" r="2.3" fill="#1C120E" />
          <circle cx="51.8" cy="53.1" r="0.8" fill="#FFFFFF" />
          <circle cx="69.8" cy="53.1" r="0.8" fill="#FFFFFF" />

          {/* Tear glistening highlight */}
          {exp === 'tearful-smile' && (
            <>
              <path d="M47 57 Q51 59 54 57" stroke="#BAE6FD" strokeWidth="1.3" fill="none" opacity="0.85" />
              <path d="M66 57 Q69 59 73 57" stroke="#BAE6FD" strokeWidth="1.3" fill="none" opacity="0.85" />
            </>
          )}

          {/* Small Signature Beauty Mark under Left Eye */}
          <circle cx="47.5" cy="59.8" r="1.15" fill="#3B2316" />

          {/* Nose */}
          <path d="M60 54 L58.5 62 L61.5 62.5" stroke="#623C25" strokeWidth="1.4" fill="none" strokeLinecap="round" />

          {/* Mouth by Expression */}
          {exp === 'focused' && (
            <path d="M54.5 69.5 L65.5 69.5" stroke="#532B24" strokeWidth="2" strokeLinecap="round" />
          )}
          {exp === 'warm' && (
            <path d="M53.5 69 Q60 72.5 67 68" stroke="#68312B" strokeWidth="2" fill="none" strokeLinecap="round" />
          )}
          {exp === 'tearful-smile' && (
            <path d="M52.5 68.5 Q60 74.5 67.5 68.5" stroke="#D98E8E" strokeWidth="2.3" fill="none" strokeLinecap="round" />
          )}
        </svg>

        {/* Helmet under arm or touch crane indicator */}
        {(showHelmet || playerHelmet) && (
          <div className="absolute -bottom-0.5 -right-0.5 w-8 h-8 sm:w-10 sm:h-10 drop-shadow-md">
            <HelmetBadgeSvg
              helmet={playerHelmet ?? NR_CHARACTER_PROFILE.helmet}
              variant="nr"
              className="w-full h-full"
            />
          </div>
        )}
        {craneTouch && (
          <div
            title="Touches the paper crane"
            className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-[#C9A227]/25 border border-[#C9A227]/60 text-[8px] font-mono uppercase tracking-wider text-[#F5F2EA] animate-pulse"
          >
            Crane
          </div>
        )}
      </div>
    );
  }

  if (speaker === 'HADES') {
    const exp = normalizeHadesExpression(expression);
    const isOffTrack = attire === 'offtrack';
    return (
      <div
        className={`relative shrink-0 rounded-xl overflow-hidden border border-[#B3261E]/55 bg-[#09090D] shadow-[0_12px_30px_rgba(0,0,0,0.75)] ${sizeClass}`}
        style={{ background: 'linear-gradient(165deg, #1E0D0E 0%, #09090C 100%)' }}
      >
        <svg viewBox="0 0 120 144" className="w-full h-full" aria-label={HADES_CHARACTER_PROFILE.name}>
          {/* Sharp Ember Backlight */}
          <ellipse cx="60" cy="52" rx="42" ry="42" fill="#B3261E" opacity="0.16" />

          {/* Broad Angular Shoulders */}
          {isOffTrack ? (
            <>
              {/* Long Black Coat & Turtleneck */}
              <path d="M10 144 L20 96 C32 88 88 88 100 96 L110 144 Z" fill="#131318" stroke="#24242D" strokeWidth="1" />
              <rect x="46" y="79" width="28" height="20" rx="4" fill="#0B0B0E" />
              <path d="M40 94 L50 124 M80 94 L70 124" stroke="#2D2D36" strokeWidth="2.5" />
              {/* Silver Watch Stopped at Crash */}
              <rect x="21" y="127" width="8" height="7" rx="1.5" fill="#9CA3AF" stroke="#E5E7EB" strokeWidth="0.6" />
            </>
          ) : (
            <>
              {/* Matte Obsidian Race Suit + Ember Stripe + 5 Gold Title Stars on Left Sleeve */}
              <path d="M10 144 L18 96 C32 88 88 88 102 96 L110 144 Z" fill="#111114" stroke="#26262F" strokeWidth="1.2" />
              <path d="M36 96 L32 144" stroke="#B3261E" strokeWidth="3.5" />
              <path d="M84 96 L88 144" stroke="#B3261E" strokeWidth="3.5" />
              {/* 5 Gold Stars on Left Sleeve */}
              {[0, 1, 2, 3, 4].map((sIdx) => (
                <circle key={sIdx} cx={92 + sIdx * 1} cy={107 + sIdx * 6} r="1.8" fill="#C9A227" />
              ))}
              {/* Heavy Bold #1 */}
              <text x="60" y="128" textAnchor="middle" fontSize="15" fontWeight="900" fill="#E5E7EB" fontFamily="monospace">
                1
              </text>
            </>
          )}

          {/* Neck */}
          <rect x="51" y="73" width="18" height="19" rx="4" fill="#CEC7C2" />

          {/* Sharp Pale Jawline & Cheekbones */}
          <path d="M39 42 C39 24 81 24 81 42 L77 68 L60 80 L43 68 Z" fill="#DDD7D2" />
          <path d="M43 56 L47 68 M77 56 L73 68" stroke="#B7B0AB" strokeWidth="1.2" opacity="0.7" />

          {/* Swept-Back Black Hair + Early Grey Streak at Temple */}
          <path
            d="M37 46 C36 24 47 17 60 17 C73 17 84 24 83 46 L79 34 C71 27 49 27 41 34 Z"
            fill="#141418"
          />
          <path d="M40 31 C45 25 50 23 54 22" stroke="#9CA3AF" strokeWidth="2.4" strokeLinecap="round" />

          {/* Cold Tired Grey Eyes + Faint Scar Through Right Eyebrow */}
          <path d="M44 47 L55 48.5" stroke="#18181D" strokeWidth="2.3" strokeLinecap="round" />
          <path d="M65 48.5 L76 47" stroke="#18181D" strokeWidth="2.3" strokeLinecap="round" />
          {/* Scar across viewer's left / his right eyebrow */}
          <path d="M49 42 L47 52" stroke="#9D7E7D" strokeWidth="1.4" strokeLinecap="round" />

          <rect x="46" y="51" width="8.5" height={exp === 'tired' ? 3.5 : 4.2} rx="1.6" fill="#ECEEEF" />
          <rect x="65.5" y="51" width="8.5" height={exp === 'tired' ? 3.5 : 4.2} rx="1.6" fill="#ECEEEF" />
          <circle cx="50.2" cy="53" r="1.9" fill="#68727E" />
          <circle cx="69.8" cy="53" r="1.9" fill="#68727E" />
          {exp === 'tired' && (
            <>
              <path d="M46 57 Q50 58.5 54 57" stroke="#A69EA0" strokeWidth="1" fill="none" />
              <path d="M66 57 Q70 58.5 74 57" stroke="#A69EA0" strokeWidth="1" fill="none" />
            </>
          )}

          {/* Nose */}
          <path d="M60 51 L59 61 L61.5 62" stroke="#AEA7A2" strokeWidth="1.4" fill="none" />

          {/* Mouth */}
          {exp === 'epilogue-smile' ? (
            <path d="M52 68.5 Q60 73.5 68 68" stroke="#6E4C4A" strokeWidth="2" fill="none" strokeLinecap="round" />
          ) : (
            <path d="M53.5 69.5 L66.5 69.5" stroke="#7A6C6B" strokeWidth="1.9" strokeLinecap="round" />
          )}
        </svg>

        {(showHelmet || helmetFlare) && (
          <div
            className={`absolute -bottom-0.5 -right-0.5 w-8 h-8 sm:w-10 sm:h-10 ${
              helmetFlare ? 'drop-shadow-[0_0_10px_rgba(255,77,45,0.85)]' : ''
            }`}
          >
            <HelmetBadgeSvg
              helmet={HADES_CHARACTER_PROFILE.helmet}
              variant="hades"
              flare={helmetFlare}
              className="w-full h-full"
            />
          </div>
        )}
      </div>
    );
  }

  if (speaker === 'RUCH') {
    const exp = normalizeRuchExpression(expression);
    return (
      <div
        className={`relative shrink-0 rounded-xl overflow-hidden border border-[#C9A227]/45 bg-[#12161E] shadow-[0_12px_30px_rgba(0,0,0,0.55)] ${sizeClass}`}
        style={{ background: 'linear-gradient(165deg, #1A2330 0%, #101319 100%)' }}
      >
        <svg viewBox="0 0 120 144" className="w-full h-full" aria-label={RUCH_CHARACTER_PROFILE.name}>
          <circle cx="60" cy="48" r="42" fill="#3E5C76" opacity="0.2" />

          {/* Denim Solaris Supporter Jacket over Oversized Cream Hoodie */}
          <path d="M16 144 L22 103 C30 92 44 89 60 89 C76 89 90 92 98 103 L104 144 Z" fill="#3E5C76" />
          <path d="M36 93 L42 144 L78 144 L84 93 C74 89 46 89 36 93 Z" fill="#EFE6D8" />
          {/* Gold & White Scarf */}
          <path d="M41 91 Q60 105 79 91 L74 108 Q60 114 46 108 Z" fill="#C9A227" />
          <path d="M52 106 L48 134 L56 134 L59 106 Z" fill="#F5F2EA" />
          {/* Grandstand C Pass on Lanyard */}
          <path d="M53 96 L59 121 L66 96" fill="none" stroke="#181C24" strokeWidth="1.5" />
          <rect x="54" y="119" width="12" height="15" rx="1.5" fill="#F5F2EA" stroke="#C9A227" strokeWidth="1" />
          <text x="60" y="128" textAnchor="middle" fontSize="5" fontWeight="bold" fill="#181C24">
            C
          </text>

          {/* Neck */}
          <rect x="51" y="74" width="18" height="18" rx="5" fill="#7A5230" />

          {/* Soft Rounded Face */}
          <path d="M39 45 C39 27 81 27 81 45 C81 64 73 79 60 80 C47 79 39 64 39 45 Z" fill="#8D613C" />

          {/* Messy Dark Curly Hair */}
          <path
            d="M35 46 C33 32 40 20 51 19 C57 14 66 15 72 19 C82 21 86 33 84 46 C80 35 71 31 60 32 C49 31 40 35 35 46 Z"
            fill="#1D1512"
          />
          <circle cx="43" cy="28" r="5.5" fill="#1D1512" />
          <circle cx="53" cy="22" r="6" fill="#1D1512" />
          <circle cx="67" cy="22" r="6" fill="#1D1512" />
          <circle cx="77" cy="28" r="5" fill="#1D1512" />

          {/* Neat Short Beard */}
          <path
            d="M42 62 C44 74 52 80 60 80 C68 80 76 74 78 62 C75 68 68 72 60 72 C52 72 45 68 42 62 Z"
            fill="#2B1E18"
            opacity="0.88"
          />

          {/* Brows & Kind Eyes Behind Round Glasses */}
          <path d="M45 46 Q50 44 55 46" stroke="#1D1512" strokeWidth="1.9" fill="none" strokeLinecap="round" />
          <path d="M65 46 Q70 44 75 46" stroke="#1D1512" strokeWidth="1.9" fill="none" strokeLinecap="round" />

          {exp === 'proud' || exp === 'easy-grin' ? (
            <>
              <path d="M46 54 Q50.5 50.5 55 54" stroke="#1A120E" strokeWidth="2.1" fill="none" strokeLinecap="round" />
              <path d="M65 54 Q69.5 50.5 74 54" stroke="#1A120E" strokeWidth="2.1" fill="none" strokeLinecap="round" />
            </>
          ) : (
            <>
              <ellipse cx="50.5" cy="54" rx="3.4" ry="2.8" fill="#FFFFFF" />
              <ellipse cx="69.5" cy="54" rx="3.4" ry="2.8" fill="#FFFFFF" />
              <circle cx="50.5" cy="54" r="1.8" fill="#1E1410" />
              <circle cx="69.5" cy="54" r="1.8" fill="#1E1410" />
            </>
          )}

          {/* Round Glasses */}
          <circle cx="50.5" cy="54" r="6.8" fill="none" stroke="#D1D5DB" strokeWidth="1.3" />
          <circle cx="69.5" cy="54" r="6.8" fill="none" stroke="#D1D5DB" strokeWidth="1.3" />
          <line x1="57.3" y1="53.5" x2="62.7" y2="53.5" stroke="#D1D5DB" strokeWidth="1.2" />

          {/* Mouth & Worried Thumb */}
          {exp === 'worried' ? (
            <>
              <path d="M54 69 L66 69.5" stroke="#6B3C33" strokeWidth="1.8" strokeLinecap="round" />
              <path d="M59 86 L62 72" stroke="#8D613C" strokeWidth="4.5" strokeLinecap="round" />
            </>
          ) : (
            <path d="M52.5 67.5 Q60 73 67.5 67.5" stroke="#F5F2EA" strokeWidth="2.2" fill="none" strokeLinecap="round" />
          )}
        </svg>
      </div>
    );
  }

  // Supporting Cast / Voice / Radio / Phone Stylized Cards
  const meta = getSpeakerVisualMeta(speaker);
  const showPhoneBadge = isPhone || speaker === 'LUCAN';
  return (
    <div
      className={`relative shrink-0 rounded-xl overflow-hidden flex flex-col items-center justify-center border shadow-lg ${sizeClass}`}
      style={{
        borderColor: `${meta.accent}66`,
        background: `radial-gradient(circle at 50% 35%, ${meta.bg}, #0B0D12 90%)`,
      }}
    >
      {showPhoneBadge ? (
        <svg viewBox="0 0 64 64" className="w-11 h-11" aria-label={meta.label}>
          <circle cx="32" cy="32" r="24" fill="none" stroke={meta.accent} strokeWidth="2" strokeDasharray="4 3" />
          <path
            d="M23 19 C25 18 27 20 28 23 C28.5 25 27 26.5 26 27.5 C27.8 31 30.8 34 34.5 36 C35.5 35 37 33.5 39 34 C42 35 44 37 43 39.5 C42 42 38.5 43.5 34.5 42 C27 39.5 21.5 34 19 26.5 C17.5 22.5 19 19.8 23 19 Z"
            fill={meta.accent}
          />
        </svg>
      ) : speaker === 'VEX' || speaker === 'ENGINEER' || speaker === 'PIT WALL' ? (
        <svg viewBox="0 0 64 64" className="w-11 h-11" aria-label={meta.label}>
          <circle cx="32" cy="30" r="14" fill="none" stroke={meta.accent} strokeWidth="2.2" />
          <path d="M18 31 A14 14 0 0 1 46 31" fill="none" stroke={meta.accent} strokeWidth="3.2" />
          <rect x="14" y="28" width="5" height="10" rx="2" fill={meta.accent} />
          <rect x="45" y="28" width="5" height="10" rx="2" fill={meta.accent} />
          <path d="M46 37 C43 44 36 46 31 46" fill="none" stroke={meta.accent} strokeWidth="2" strokeLinecap="round" />
          <circle cx="31" cy="46" r="2.2" fill={meta.accent} />
        </svg>
      ) : (
        <svg viewBox="0 0 80 96" className="w-full h-full" aria-label={meta.label}>
          <circle cx="40" cy="34" r="14" fill={meta.accent} opacity="0.22" />
          <path
            d="M14 96 L20 72 C24 64 56 64 60 72 L66 96 Z"
            fill={meta.accent}
            opacity="0.82"
          />
          <circle cx="40" cy="42" r="15" fill={meta.accent} />
          <text
            x="40"
            y="47"
            textAnchor="middle"
            fontSize="13"
            fontWeight="900"
            fill="#0D0F14"
            fontFamily="monospace"
          >
            {meta.monogram}
          </text>
        </svg>
      )}
      <span
        className="mt-0.5 text-[9px] font-mono uppercase tracking-[0.14em] px-1.5 py-0.5 rounded bg-black/55"
        style={{ color: meta.accent }}
      >
        {meta.monogram}
      </span>
    </div>
  );
};
