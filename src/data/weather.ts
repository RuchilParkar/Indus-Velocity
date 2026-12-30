import { LegacyWeatherFlag, WeatherMode, WeatherSelection } from '../types/game';

export interface WeatherPreset {
  id: WeatherMode;
  label: string;
  rainIntensity: number; // 0..1
  targetWetness: number; // 0..1
  fogDensityMult: number;
  fogColorHex: number;
  skyTintHex: number;
  sunIntensityMult: number;
  hemiIntensityMult: number;
  exposure: number;
  windSpeed: number; // m/s
  trackTempC: number;
  hasLightning: boolean;
  forceNight: boolean;
  visibilityM: number;
  desc: string;
}

export const ALL_WEATHER_MODES: WeatherMode[] = [
  'Clear',
  'Cloudy',
  'Overcast',
  'Light Drizzle',
  'Rain',
  'Heavy Rain',
  'Thunderstorm',
  'Fog',
  'Night Rain',
];

export const WEATHER_PRESETS: Record<WeatherMode, WeatherPreset> = {
  Clear: {
    id: 'Clear',
    label: 'Clear',
    rainIntensity: 0,
    targetWetness: 0,
    fogDensityMult: 1.0,
    fogColorHex: 0xa8c8e8,
    skyTintHex: 0x87b8e8,
    sunIntensityMult: 1.0,
    hemiIntensityMult: 1.0,
    exposure: 1.05,
    windSpeed: 3.5,
    trackTempC: 36,
    hasLightning: false,
    forceNight: false,
    visibilityM: 2500,
    desc: 'Dry asphalt, crisp grip, optimal warm-up',
  },
  Cloudy: {
    id: 'Cloudy',
    label: 'Cloudy',
    rainIntensity: 0,
    targetWetness: 0,
    fogDensityMult: 1.2,
    fogColorHex: 0x9aa9b8,
    skyTintHex: 0x7e8f9f,
    sunIntensityMult: 0.72,
    hemiIntensityMult: 0.92,
    exposure: 0.98,
    windSpeed: 5.5,
    trackTempC: 27,
    hasLightning: false,
    forceNight: false,
    visibilityM: 1800,
    desc: 'Cooler track surface, partial cloud cover',
  },
  Overcast: {
    id: 'Overcast',
    label: 'Overcast',
    rainIntensity: 0,
    targetWetness: 0.08,
    fogDensityMult: 1.5,
    fogColorHex: 0x7c8794,
    skyTintHex: 0x626d7a,
    sunIntensityMult: 0.45,
    hemiIntensityMult: 0.85,
    exposure: 0.92,
    windSpeed: 8.0,
    trackTempC: 21,
    hasLightning: false,
    forceNight: false,
    visibilityM: 1200,
    desc: 'Heavy cloud deck, slow tyre warm-up, rain threat',
  },
  'Light Drizzle': {
    id: 'Light Drizzle',
    label: 'Light Drizzle',
    rainIntensity: 0.25,
    targetWetness: 0.35,
    fogDensityMult: 1.75,
    fogColorHex: 0x6d7987,
    skyTintHex: 0x566270,
    sunIntensityMult: 0.35,
    hemiIntensityMult: 0.8,
    exposure: 0.88,
    windSpeed: 9.5,
    trackTempC: 18,
    hasLightning: false,
    forceNight: false,
    visibilityM: 850,
    desc: 'Damp surface; crossover zone between Slicks & Inters',
  },
  Rain: {
    id: 'Rain',
    label: 'Rain',
    rainIntensity: 0.58,
    targetWetness: 0.72,
    fogDensityMult: 2.2,
    fogColorHex: 0x5b6775,
    skyTintHex: 0x434f5e,
    sunIntensityMult: 0.26,
    hemiIntensityMult: 0.76,
    exposure: 0.84,
    windSpeed: 12.0,
    trackTempC: 16,
    hasLightning: false,
    forceNight: false,
    visibilityM: 520,
    desc: 'Steady rain & spray; Intermediates recommended',
  },
  'Heavy Rain': {
    id: 'Heavy Rain',
    label: 'Heavy Rain',
    rainIntensity: 0.88,
    targetWetness: 0.95,
    fogDensityMult: 2.9,
    fogColorHex: 0x46515e,
    skyTintHex: 0x323c48,
    sunIntensityMult: 0.16,
    hemiIntensityMult: 0.7,
    exposure: 0.78,
    windSpeed: 16.5,
    trackTempC: 14,
    hasLightning: false,
    forceNight: false,
    visibilityM: 280,
    desc: 'Standing water & aquaplaning; Full Wets essential',
  },
  Thunderstorm: {
    id: 'Thunderstorm',
    label: 'Thunderstorm',
    rainIntensity: 1.0,
    targetWetness: 1.0,
    fogDensityMult: 3.3,
    fogColorHex: 0x2c3440,
    skyTintHex: 0x1d242e,
    sunIntensityMult: 0.12,
    hemiIntensityMult: 0.65,
    exposure: 0.74,
    windSpeed: 21.0,
    trackTempC: 13,
    hasLightning: true,
    forceNight: false,
    visibilityM: 210,
    desc: 'Torrential storm, gusting crosswinds, lightning & thunder',
  },
  Fog: {
    id: 'Fog',
    label: 'Fog',
    rainIntensity: 0.05,
    targetWetness: 0.18,
    fogDensityMult: 4.5,
    fogColorHex: 0x9aa4ae,
    skyTintHex: 0x89949f,
    sunIntensityMult: 0.32,
    hemiIntensityMult: 0.85,
    exposure: 0.88,
    windSpeed: 2.0,
    trackTempC: 16,
    hasLightning: false,
    forceNight: false,
    visibilityM: 145,
    desc: 'Dense mist cutting braking-point visibility',
  },
  'Night Rain': {
    id: 'Night Rain',
    label: 'Night Rain',
    rainIntensity: 0.74,
    targetWetness: 0.88,
    fogDensityMult: 2.5,
    fogColorHex: 0x101724,
    skyTintHex: 0x0a0f1a,
    sunIntensityMult: 0.08,
    hemiIntensityMult: 0.55,
    exposure: 0.82,
    windSpeed: 13.5,
    trackTempC: 15,
    hasLightning: false,
    forceNight: true,
    visibilityM: 340,
    desc: 'Floodlit wet tarmac reflections under dark night skies',
  },
};

export function resolveInitialWeather(selection?: WeatherSelection | string): {
  mode: WeatherMode;
  isDynamic: boolean;
} {
  if (selection === 'Dynamic') {
    return { mode: 'Clear', isDynamic: true };
  }
  if (selection === 'Random') {
    const idx = Math.floor(Math.random() * ALL_WEATHER_MODES.length);
    return { mode: ALL_WEATHER_MODES[idx], isDynamic: false };
  }
  if (selection === 'wet') return { mode: 'Rain', isDynamic: false };
  if (selection === 'dry') return { mode: 'Clear', isDynamic: false };
  if (selection && selection in WEATHER_PRESETS) {
    return { mode: selection as WeatherMode, isDynamic: false };
  }
  return { mode: 'Clear', isDynamic: false };
}

export function weatherToLegacyFlag(mode: WeatherMode): LegacyWeatherFlag {
  return WEATHER_PRESETS[mode].rainIntensity > 0.15 || WEATHER_PRESETS[mode].targetWetness > 0.3
    ? 'wet'
    : 'dry';
}

export interface DynamicWeatherState {
  currentMode: WeatherMode;
  nextMode: WeatherMode;
  transitionFrac: number; // 0..1 between currentMode & nextMode
  rainIntensity: number;
  windSpeed: number;
  trackTempC: number;
  fogDensityMult: number;
  wasRaining: boolean;
  rainbowAlpha: number;
  forecastText: string;
}

const DYNAMIC_CYCLE: WeatherMode[] = [
  'Clear',
  'Cloudy',
  'Light Drizzle',
  'Rain',
  'Heavy Rain',
  'Overcast',
  'Clear',
];

export function createDynamicWeatherState(initialMode: WeatherMode, isDynamic: boolean): DynamicWeatherState {
  const preset = WEATHER_PRESETS[initialMode];
  const idx = Math.max(0, DYNAMIC_CYCLE.indexOf(initialMode));
  const nextMode = isDynamic ? DYNAMIC_CYCLE[(idx + 1) % DYNAMIC_CYCLE.length] : initialMode;
  return {
    currentMode: initialMode,
    nextMode,
    transitionFrac: 0,
    rainIntensity: preset.rainIntensity,
    windSpeed: preset.windSpeed,
    trackTempC: preset.trackTempC,
    fogDensityMult: preset.fogDensityMult,
    wasRaining: preset.rainIntensity > 0.25,
    rainbowAlpha: 0,
    forecastText: isDynamic ? `${nextMode} in ~1:30 · 75%` : `${initialMode} (Fixed)`,
  };
}

export function stepDynamicWeather(
  state: DynamicWeatherState,
  isDynamic: boolean,
  dt: number
): void {
  if (!isDynamic) return;
  const STAGE_DURATION_SEC = 75; // ~1m15s per weather phase for visible dynamic races
  state.transitionFrac += dt / STAGE_DURATION_SEC;
  if (state.transitionFrac >= 1) {
    state.transitionFrac -= 1;
    state.currentMode = state.nextMode;
    const idx = Math.max(0, DYNAMIC_CYCLE.indexOf(state.currentMode));
    state.nextMode = DYNAMIC_CYCLE[(idx + 1) % DYNAMIC_CYCLE.length];
  }

  const a = WEATHER_PRESETS[state.currentMode];
  const b = WEATHER_PRESETS[state.nextMode];
  const t = state.transitionFrac;

  state.rainIntensity = a.rainIntensity + (b.rainIntensity - a.rainIntensity) * t;
  state.windSpeed = a.windSpeed + (b.windSpeed - a.windSpeed) * t;
  state.trackTempC = a.trackTempC + (b.trackTempC - a.trackTempC) * t;
  state.fogDensityMult = a.fogDensityMult + (b.fogDensityMult - a.fogDensityMult) * t;

  if (state.rainIntensity > 0.3) {
    state.wasRaining = true;
  }
  const showRainbow = state.wasRaining && state.rainIntensity < 0.12;
  state.rainbowAlpha += ((showRainbow ? 0.65 : 0) - state.rainbowAlpha) * Math.min(1, dt * 0.4);

  const remSec = Math.max(1, Math.round((1 - t) * STAGE_DURATION_SEC));
  const m = Math.floor(remSec / 60);
  const s = remSec % 60;
  const prob = b.rainIntensity > 0.15 ? '80%' : '75%';
  state.forecastText = `${state.nextMode} in ${m}:${String(s).padStart(2, '0')} · ${prob}`;
}
