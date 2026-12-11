import { CarLivery, HelmetConfig, HelmetStripeStyle, StorySpeaker } from '../types/game';

export interface HelmetPreset {
  id: string;
  label: string;
  shell: string;
  stripe: string;
  visor: string;
}

export const HELMET_PRESETS: HelmetPreset[] = [
  { id: 'solaris', label: 'Solaris Crane', shell: '#F5F2EA', stripe: '#C9A227', visor: '#111318' },
  { id: 'teal', label: 'Teal Apex', shell: '#14B8A6', stripe: '#F8FAFC', visor: '#0F172A' },
  { id: 'crimson', label: 'Crimson GP', shell: '#E10600', stripe: '#F8FAFC', visor: '#111827' },
  { id: 'gold', label: 'Champ Gold', shell: '#FACC15', stripe: '#111318', visor: '#090A0C' },
  { id: 'cobalt', label: 'Cobalt Blue', shell: '#2563EB', stripe: '#E2E8F0', visor: '#0F172A' },
  { id: 'obsidian', label: 'Erebus Ash', shell: '#111114', stripe: '#B3261E', visor: '#B3261E' },
];

export const HELMET_STRIPE_STYLES: Array<{ id: HelmetStripeStyle; label: string }> = [
  { id: 'center', label: 'Center' },
  { id: 'twin', label: 'Twin' },
  { id: 'chevron', label: 'Chevron' },
  { id: 'wing', label: 'Wing' },
];

export const DEFAULT_HELMET_CONFIG: HelmetConfig = {
  presetId: 'solaris',
  stripeStyle: 'wing',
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
  id: 'NR' | 'HADES' | 'RUCH';
  name: string;
  subtitle: string;
  accentColor: string;
  secondaryColor: string;
  skinColor: string;
  helmet: HelmetConfig;
  livery?: CarLivery;
}

export const NR_CHARACTER_PROFILE: CharacterProfile = {
  id: 'NR',
  name: 'NR',
  subtitle: '#27 · Solaris Racing',
  accentColor: '#C9A227',
  secondaryColor: '#F5F2EA',
  skinColor: '#6B4226',
  helmet: {
    presetId: 'solaris',
    stripeStyle: 'wing',
  },
  livery: {
    primary: '#F5F2EA',
    secondary: '#14151B',
    accent: '#C9A227',
    wing: '#14151B',
    helmet: '#F5F2EA',
  },
};

export const HADES_CHARACTER_PROFILE: CharacterProfile = {
  id: 'HADES',
  name: 'Hades',
  subtitle: '#1 · Erebus Motorsport',
  accentColor: '#B3261E',
  secondaryColor: '#5E5E66',
  skinColor: '#DDD5CD',
  helmet: {
    presetId: 'obsidian',
    stripeStyle: 'twin',
  },
  livery: {
    primary: '#111114',
    secondary: '#191A20',
    accent: '#B3261E',
    wing: '#0A0B0E',
    helmet: '#111114',
  },
};

export const RUCH_CHARACTER_PROFILE: CharacterProfile = {
  id: 'RUCH',
  name: 'Ruch',
  subtitle: 'Grandstand C · Paper Cranes',
  accentColor: '#3E5C76',
  secondaryColor: '#EFE6D8',
  skinColor: '#7A5230',
  helmet: {
    presetId: 'solaris',
    stripeStyle: 'center',
  },
};

export interface CastDisplayMeta {
  label: string;
  role: string;
  accent: string;
  badgeBg: string;
  badgeBorder: string;
  textColor: string;
  hairColor: string;
  skinColor: string;
  outfitColor: string;
}

export const CAST_DISPLAY_META: Record<StorySpeaker, CastDisplayMeta> = {
  NR: {
    label: 'NR · #27',
    role: 'Solaris Racing',
    accent: '#C9A227',
    badgeBg: 'bg-[#C9A227]/15',
    badgeBorder: 'border-[#C9A227]/55',
    textColor: 'text-[#FDE68A]',
    hairColor: '#191311',
    skinColor: '#6B4226',
    outfitColor: '#F5F2EA',
  },
  HADES: {
    label: 'Hades · #1',
    role: 'Cassius Rourke · Erebus',
    accent: '#B3261E',
    badgeBg: 'bg-[#B3261E]/20',
    badgeBorder: 'border-[#B3261E]/55',
    textColor: 'text-[#FCA5A5]',
    hairColor: '#111114',
    skinColor: '#DDD5CD',
    outfitColor: '#111114',
  },
  RUCH: {
    label: 'Ruch',
    role: 'Grandstand C',
    accent: '#3E5C76',
    badgeBg: 'bg-[#3E5C76]/25',
    badgeBorder: 'border-[#C9A227]/45',
    textColor: 'text-[#EFE6D8]',
    hairColor: '#1D1816',
    skinColor: '#7A5230',
    outfitColor: '#3E5C76',
  },
  TEO: {
    label: 'Teo Marchetti',
    role: 'Solaris Race Engineer',
    accent: '#38BDF8',
    badgeBg: 'bg-[#0F172A]',
    badgeBorder: 'border-[#38BDF8]/45',
    textColor: 'text-[#BAE6FD]',
    hairColor: '#3B2F2F',
    skinColor: '#C89E7E',
    outfitColor: '#1E293B',
  },
  VEX: {
    label: 'Vex',
    role: 'Erebus Race Engineer',
    accent: '#94A3B8',
    badgeBg: 'bg-[#18181B]',
    badgeBorder: 'border-[#B3261E]/45',
    textColor: 'text-[#E2E8F0]',
    hairColor: '#27272A',
    skinColor: '#CBD5E1',
    outfitColor: '#111114',
  },
  INES: {
    label: 'Ines Okafor',
    role: 'Solaris Team Principal',
    accent: '#D97706',
    badgeBg: 'bg-[#2A1B0E]',
    badgeBorder: 'border-[#C9A227]/50',
    textColor: 'text-[#FDE68A]',
    hairColor: '#181312',
    skinColor: '#5B3724',
    outfitColor: '#F5F2EA',
  },
  JUN: {
    label: 'Jun Sato · #2',
    role: 'Erebus Rookie',
    accent: '#22D3EE',
    badgeBg: 'bg-[#0E1E26]',
    badgeBorder: 'border-[#22D3EE]/45',
    textColor: 'text-[#A5F3FC]',
    hairColor: '#121318',
    skinColor: '#E0C3AA',
    outfitColor: '#18181D',
  },
  DANNY: {
    label: 'Danny',
    role: 'Solaris Mechanic',
    accent: '#F59E0B',
    badgeBg: 'bg-[#251A0E]',
    badgeBorder: 'border-[#F59E0B]/45',
    textColor: 'text-[#FDE68A]',
    hairColor: '#4A3222',
    skinColor: '#BA8B6B',
    outfitColor: '#E7E2D6',
  },
  MIRA: {
    label: 'Mira',
    role: "NR's Sister (17)",
    accent: '#EC4899',
    badgeBg: 'bg-[#2B1421]',
    badgeBorder: 'border-[#EC4899]/45',
    textColor: 'text-[#FBCFE8]',
    hairColor: '#1A1311',
    skinColor: '#6E442A',
    outfitColor: '#D98E8E',
  },
  AYAAN: {
    label: 'Ayaan',
    role: "NR's Brother (12)",
    accent: '#60A5FA',
    badgeBg: 'bg-[#122036]',
    badgeBorder: 'border-[#60A5FA]/45',
    textColor: 'text-[#BFDBFE]',
    hairColor: '#171210',
    skinColor: '#75492D',
    outfitColor: '#3E5C76',
  },
  MUM: {
    label: 'Mum',
    role: 'Home',
    accent: '#FB7185',
    badgeBg: 'bg-[#2B1519]',
    badgeBorder: 'border-[#FB7185]/45',
    textColor: 'text-[#FECDD3]',
    hairColor: '#28201E',
    skinColor: '#6D4329',
    outfitColor: '#C9A227',
  },
  DAD: {
    label: 'Dad',
    role: 'Home',
    accent: '#A3E635',
    badgeBg: 'bg-[#1B2613]',
    badgeBorder: 'border-[#A3E635]/40',
    textColor: 'text-[#D9F99D]',
    hairColor: '#424246',
    skinColor: '#6A4027',
    outfitColor: '#475569',
  },
  'EREBUS CEO': {
    label: 'Erebus CEO',
    role: 'Erebus Board',
    accent: '#E2E8F0',
    badgeBg: 'bg-[#18181D]',
    badgeBorder: 'border-white/25',
    textColor: 'text-[#E2E8F0]',
    hairColor: '#9CA3AF',
    skinColor: '#C9B2A2',
    outfitColor: '#0F1014',
  },
  REPORTER: {
    label: 'Media Pen',
    role: 'Press Corps',
    accent: '#FBBF24',
    badgeBg: 'bg-[#261E0D]',
    badgeBorder: 'border-[#FBBF24]/45',
    textColor: 'text-[#FDE68A]',
    hairColor: '#3D2A20',
    skinColor: '#D4A88B',
    outfitColor: '#334155',
  },
  LEO: {
    label: 'Leo',
    role: 'Erebus Mechanic',
    accent: '#34D399',
    badgeBg: 'bg-[#0F241D]',
    badgeBorder: 'border-[#34D399]/45',
    textColor: 'text-[#A7F3D0]',
    hairColor: '#2C2119',
    skinColor: '#DFB699',
    outfitColor: '#1E2028',
  },
  LUCAN: {
    label: 'Lucan Rourke',
    role: 'Voice Call',
    accent: '#9CA3AF',
    badgeBg: 'bg-[#181B22]',
    badgeBorder: 'border-white/25',
    textColor: 'text-[#D1D5DB]',
    hairColor: '#111114',
    skinColor: '#DDD5CD',
    outfitColor: '#111114',
  },
  ENGINEER: {
    label: 'Engineer (10 yrs ago)',
    role: 'Erebus Pit Wall',
    accent: '#94A3B8',
    badgeBg: 'bg-[#171920]',
    badgeBorder: 'border-white/25',
    textColor: 'text-[#CBD5E1]',
    hairColor: '#334155',
    skinColor: '#CBD5E1',
    outfitColor: '#111114',
  },
  NARRATOR: {
    label: 'Scene',
    role: 'Stage Direction',
    accent: '#C9A227',
    badgeBg: 'bg-[#15171F]',
    badgeBorder: 'border-white/15',
    textColor: 'text-[#D1D5DB]',
    hairColor: '#111114',
    skinColor: '#111114',
    outfitColor: '#111114',
  },
  TITLE: {
    label: 'Title',
    role: 'Chapter Card',
    accent: '#C9A227',
    badgeBg: 'bg-[#15171F]',
    badgeBorder: 'border-[#C9A227]/45',
    textColor: 'text-[#FDE68A]',
    hairColor: '#111114',
    skinColor: '#111114',
    outfitColor: '#111114',
  },
  'PIT WALL': {
    label: 'Teo Marchetti',
    role: 'Solaris Radio',
    accent: '#38BDF8',
    badgeBg: 'bg-[#0F172A]',
    badgeBorder: 'border-[#38BDF8]/45',
    textColor: 'text-[#BAE6FD]',
    hairColor: '#3B2F2F',
    skinColor: '#C89E7E',
    outfitColor: '#1E293B',
  },
};

export function getSpeakerVisualMeta(speaker: StorySpeaker): {
  label: string;
  role: string;
  accent: string;
  bg: string;
  monogram: string;
} {
  const m = CAST_DISPLAY_META[speaker] ?? CAST_DISPLAY_META.TEO;
  const monogram =
    speaker === 'EREBUS CEO'
      ? 'CEO'
      : speaker === 'PIT WALL'
        ? 'TEO'
        : speaker.slice(0, 3).toUpperCase();
  return {
    label: m.label,
    role: m.role,
    accent: m.accent,
    bg: '#13161E',
    monogram,
  };
}
