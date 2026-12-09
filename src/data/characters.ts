import { CarLivery, HelmetConfig, HelmetStripeStyle } from '../types/game';

export interface HelmetPreset {
  id: string;
  label: string;
  shell: string;
  stripe: string;
  visor: string;
}

export const HELMET_PRESETS: HelmetPreset[] = [
  { id: 'teal', label: 'Teal Apex', shell: '#14B8A6', stripe: '#F8FAFC', visor: '#0F172A' },
  { id: 'crimson', label: 'Crimson GP', shell: '#E10600', stripe: '#F8FAFC', visor: '#111827' },
  { id: 'gold', label: 'Champ Gold', shell: '#FACC15', stripe: '#111318', visor: '#090A0C' },
  { id: 'cobalt', label: 'Cobalt Blue', shell: '#2563EB', stripe: '#E2E8F0', visor: '#0F172A' },
  { id: 'obsidian', label: 'Obsidian', shell: '#181B22', stripe: '#FF5A1F', visor: '#EA580C' },
];

export const HELMET_STRIPE_STYLES: Array<{ id: HelmetStripeStyle; label: string }> = [
  { id: 'center', label: 'Center' },
  { id: 'twin', label: 'Twin' },
  { id: 'chevron', label: 'Chevron' },
  { id: 'wing', label: 'Wing' },
];

export const DEFAULT_HELMET_CONFIG: HelmetConfig = {
  presetId: 'crimson',
  stripeStyle: 'center',
};

export function getHelmetColors(config: HelmetConfig): {
  shell: string;
  stripe: string;
  visor: string;
  stripeStyle: HelmetStripeStyle;
} {
  const preset = HELMET_PRESETS.find((p) => p.id === config.presetId) ?? HELMET_PRESETS[0];
  return {
    shell: preset.shell,
    stripe: preset.stripe,
    visor: preset.visor,
    stripeStyle: config.stripeStyle ?? 'center',
  };
}

export interface CharacterProfile {
  id: 'NR' | 'HADES';
  name: string;
  subtitle: string;
  accentColor: string;
  helmet: HelmetConfig;
  livery?: CarLivery;
}

export const NR_CHARACTER_PROFILE: CharacterProfile = {
  id: 'NR',
  name: 'Nr',
  subtitle: 'Independent Challenger · Teal Works',
  accentColor: '#14B8A6',
  helmet: {
    presetId: 'teal',
    stripeStyle: 'center',
  },
  livery: {
    primary: '#0D9488',
    secondary: '#F8FAFC',
    accent: '#2DD4BF',
    wing: '#F8FAFC',
    helmet: '#14B8A6',
  },
};

export const HADES_CHARACTER_PROFILE: CharacterProfile = {
  id: 'HADES',
  name: 'Hades',
  subtitle: 'Unbeaten Champion · #13',
  accentColor: '#F97316',
  helmet: {
    presetId: 'obsidian',
    stripeStyle: 'twin',
  },
};
