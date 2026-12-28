import { CircuitTrack, FormulaCar } from '../../types/game';

/**
 * Motorsport Poster Design System Tokens
 *
 * High-contrast graphic racing poster palette: off-white paper, carbon black,
 * thick 3-4px borders, flat hard-edged offset shadows, dynamic hero color block,
 * and neon timing accent.
 */
export const POSTER_TOKENS = {
  color: {
    paper: '#F2EFE9',
    carbon: '#0B0C10',
    carbonElevated: '#14161D',
    inkOnDark: '#F2EFE9',
    inkMutedOnDark: '#C4C9D4',
    inkOnLight: '#0B0C10',
    inkMutedOnLight: '#2A2F3D',
    hotYellow: '#FFE600',
    signalRed: '#FF1F1F',
    electricBlue: '#0066FF',
    neonCyan: '#00E5FF',
    emerald: '#16C765',
    gold: '#F5B942',
  },
  type: {
    display: "'Big Shoulders Display', 'Archivo', sans-serif",
    sans: "'Archivo', system-ui, -apple-system, sans-serif",
    mono: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
  },
  spacing: {
    touchMinPx: 44,
    borderPx: 3,
    borderThickPx: 4,
    hardShadowSm: '3px 3px 0 #0B0C10',
    hardShadowMd: '5px 5px 0 #0B0C10',
    hardShadowHero: '6px 6px 0 var(--mp-hero)',
  },
  shape: {
    clipChamferSm: 'polygon(0 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%)',
    clipChamferMd: 'polygon(12px 0, 100% 0, 100% calc(100% - 12px), calc(100% - 12px) 100%, 0 100%, 0 12px)',
    clipPosterDiag: 'polygon(0 0, 100% 0, 84% 100%, 0 100%)',
    clipTape: 'polygon(6px 0, 100% 0, calc(100% - 6px) 100%, 0 100%)',
  },
  motion: {
    easeSnap: 'cubic-bezier(0.16, 1, 0.3, 1)',
    durationSnapMs: 140,
    durationWipeMs: 320,
  },
} as const;

export const RC_TOKENS = POSTER_TOKENS;

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return [255, 31, 31];
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

function channelLuminance(c255: number): number {
  const c = c255 / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHexRgb(hex);
  return (
    0.2126 * channelLuminance(r) +
    0.7152 * channelLuminance(g) +
    0.0722 * channelLuminance(b)
  );
}

/**
 * Ensures strong WCAG AA contrast on any solid poster color block.
 */
export function getContrastInk(bgHex: string): string {
  return relativeLuminance(bgHex) > 0.32 ? '#0B0C10' : '#F2EFE9';
}

export function hexToRgbCss(hex: string): string {
  const [r, g, b] = parseHexRgb(hex);
  return `${r}, ${g}, ${b}`;
}

/**
 * Picks a bold graphic poster hero color from the car's livery + a contrasting neon accent.
 */
export function getCarHeroColor(car: FormulaCar): {
  hero: string;
  heroInk: string;
  secondary: string;
  neon: string;
} {
  const candidates = [car.livery.primary, car.livery.accent, car.livery.secondary];
  let hero = candidates.find((c) => relativeLuminance(c) >= 0.075) ?? POSTER_TOKENS.color.signalRed;
  if (relativeLuminance(hero) > 0.84 && relativeLuminance(car.livery.accent) >= 0.075) {
    hero = car.livery.accent;
  }
  const secondary =
    candidates.find((c) => c.toLowerCase() !== hero.toLowerCase() && relativeLuminance(c) >= 0.08) ??
    POSTER_TOKENS.color.hotYellow;
  const neon =
    relativeLuminance(hero) > 0.45 ? POSTER_TOKENS.color.neonCyan : POSTER_TOKENS.color.hotYellow;

  return {
    hero,
    heroInk: getContrastInk(hero),
    secondary,
    neon,
  };
}

/**
 * Picks a bold poster field color per circuit biome.
 */
export function getTrackHeroColor(track: CircuitTrack): {
  hero: string;
  heroInk: string;
  neon: string;
} {
  const biomeMap: Record<CircuitTrack['biome'], string> = {
    coastal: '#0066FF',
    'night-marina': '#00D9FF',
    alpine: '#FF1F1F',
    cliffs: '#FFE600',
    parkland: '#16C765',
    desert: '#FFE600',
  };
  const hero = biomeMap[track.biome] ?? POSTER_TOKENS.color.hotYellow;
  return {
    hero,
    heroInk: getContrastInk(hero),
    neon: relativeLuminance(hero) > 0.45 ? POSTER_TOKENS.color.neonCyan : POSTER_TOKENS.color.hotYellow,
  };
}
