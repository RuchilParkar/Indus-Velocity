import { CircuitTrack, FormulaCar, SpatialThemeMode, TimeOfDay } from '../../types/game';

/**
 * Spatial UI Design Tokens
 *
 * Floating translucent glass windows over a softly lit 3D scene:
 * neutral glass, specular top/left edge highlights, 3 depth layers,
 * adaptive scene tint, and a single bright primary accent.
 */
export const SPATIAL_TOKENS = {
  color: {
    bgDark: '#090B10',
    bgLight: '#DBE4F0',
    inkDark: '#F5F7FB',
    inkMutedDark: 'rgba(235, 240, 250, 0.72)',
    inkLight: '#0F172A',
    inkMutedLight: 'rgba(15, 23, 42, 0.72)',
    accent: '#38BDF8',
    accentEmerald: '#34D399',
    accentAmber: '#FBBF24',
    accentRose: '#F43F5E',
    // Compatibility color keys
    paper: '#F5F7FB',
    carbon: '#090B10',
    carbonElevated: 'rgba(22, 26, 38, 0.76)',
    inkOnDark: '#F5F7FB',
    inkMutedOnDark: 'rgba(235, 240, 250, 0.72)',
    inkOnLight: '#0F172A',
    inkMutedOnLight: 'rgba(15, 23, 42, 0.72)',
    hotYellow: '#38BDF8',
    signalRed: '#F43F5E',
    electricBlue: '#3B82F6',
    neonCyan: '#38BDF8',
    emerald: '#34D399',
    gold: '#FBBF24',
  },
  blur: {
    none: '0px',
    glass: '16px',
    pill: '12px',
  },
  radius: {
    window: '28px',
    windowLg: '34px',
    card: '22px',
    pill: '9999px',
  },
  depth: {
    back: { z: -20, scale: 0.97, shadow: '0 12px 32px -12px rgba(0,0,0,0.42)' },
    mid: { z: 0, scale: 1, shadow: 'var(--sp-shadow-mid)' },
    front: { z: 24, scale: 1.01, shadow: 'var(--sp-shadow-high)' },
  },
  type: {
    display: "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif",
    sans: "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif",
    mono: "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif",
  },
  spacing: {
    touchMinPx: 44,
  },
  motion: {
    easeSpring: 'cubic-bezier(0.22, 1, 0.36, 1)',
    durationMs: 280,
    windowEnterMs: 380,
  },
} as const;

export const POSTER_TOKENS = SPATIAL_TOKENS;
export const RC_TOKENS = SPATIAL_TOKENS;

export function resolveSpatialTheme(
  preference: SpatialThemeMode | undefined,
  timeOfDay: TimeOfDay
): 'dark' | 'light' {
  if (preference === 'Light') return 'light';
  if (preference === 'Dark') return 'dark';
  return timeOfDay === 'Morning' ? 'light' : 'dark';
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return [56, 189, 248];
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

export function getContrastInk(bgHex: string): string {
  return relativeLuminance(bgHex) > 0.36 ? '#0F172A' : '#F5F7FB';
}

export function hexToRgbCss(hex: string): string {
  const [r, g, b] = parseHexRgb(hex);
  return `${r}, ${g}, ${b}`;
}

export function getCarHeroColor(car: FormulaCar): {
  hero: string;
  heroInk: string;
  secondary: string;
  neon: string;
} {
  const candidates = [car.livery.primary, car.livery.accent, car.livery.secondary];
  let hero = candidates.find((c) => relativeLuminance(c) >= 0.08) ?? SPATIAL_TOKENS.color.accent;
  if (relativeLuminance(hero) > 0.85 && relativeLuminance(car.livery.accent) >= 0.08) {
    hero = car.livery.accent;
  }
  const secondary =
    candidates.find((c) => c.toLowerCase() !== hero.toLowerCase() && relativeLuminance(c) >= 0.08) ??
    SPATIAL_TOKENS.color.accent;
  const neon = SPATIAL_TOKENS.color.accent;

  return {
    hero,
    heroInk: getContrastInk(hero),
    secondary,
    neon,
  };
}

export function getTrackHeroColor(track: CircuitTrack): {
  hero: string;
  heroInk: string;
  neon: string;
} {
  const map: Record<CircuitTrack['biome'], string> = {
    coastal: '#38BDF8',
    'night-marina': '#818CF8',
    alpine: '#34D399',
    cliffs: '#38BDF8',
    parkland: '#34D399',
    desert: '#F59E0B',
  };
  const hero = map[track.biome] ?? SPATIAL_TOKENS.color.accent;
  return {
    hero,
    heroInk: getContrastInk(hero),
    neon: hero,
  };
}
