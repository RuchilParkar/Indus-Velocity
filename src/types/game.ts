export type MenuScreen = 'home' | 'story' | 'play' | 'garage' | 'tracks' | 'settings';

export type Difficulty = 'Rookie' | 'Pro' | 'Ace' | 'Extreme';

export type TimeOfDay = 'Morning' | 'Afternoon' | 'Evening';

export type RaceCategory = 'Grand Prix' | 'Real Race';

export type TyreCompound = 'Soft' | 'Medium' | 'Hard';

export type EngineSoundProfile =
  | 'v6-hybrid'
  | 'v6-high-downforce'
  | 'v10-screamer'
  | 'electric-formula'
  | 'twin-exhaust-gt'
  | 'hyper-v12';

export type GraphicsQuality = 'Low' | 'Medium' | 'High';

export type CameraMode = 'Chase' | 'Cockpit' | 'TV Pod' | 'Far Chase';

export type TouchControlsMode = 'Auto' | 'On' | 'Off';

export type TouchSteeringMode = 'Buttons' | 'Slide' | 'Tilt';

export type TouchControlSize = 'S' | 'M' | 'L';

export interface CarSpecs {
  topSpeed: number; // 0-100 rating
  acceleration: number; // 0-100 rating
  handling: number; // 0-100 rating
  braking: number; // 0-100 rating
  downforce: number; // 0-100 rating
  maxSpeedKmh: number;
  zeroToHundredSec: number;
  powerUnit: string;
  horsepower: number;
  weightKg: number;
}

export interface CarLivery {
  primary: string;
  secondary: string;
  accent: string;
  wing: string;
  helmet: string;
}

export type NoseStyle = 'standard' | 'needle' | 'walrus-twin' | 'high-nose' | 'wedge-led' | 'shovel-scoop';
export type SidepodStyle = 'classic' | 'wide-aero' | 'zero-pod' | 'louvered' | 'chimney';
export type RearWingStyle = 'standard' | 'biplane-high' | 'low-drag' | 'swept-curved' | 'split-endplate';
export type FinStyle = 'shark-fin' | 'teardrop' | 'v-tail' | 't-wing' | 'dual-tunnel';
export type WheelStyle = 'open-spoke' | 'aero-disc' | 'turbine' | 'gold-lip';

export interface CarDesign {
  noseStyle: NoseStyle;
  sidepodStyle: SidepodStyle;
  rearWingStyle: RearWingStyle;
  finStyle: FinStyle;
  wheelStyle: WheelStyle;
  hasFrontFenders?: boolean;
  hasFloorWinglets?: boolean;
  hasTwinExhaust?: boolean;
  hasNoseCanards?: boolean;
  isHyperPrototype?: boolean;
  isHadesPrototype?: boolean;
}

export interface FormulaCar {
  id: string;
  name: string;
  chassis: string;
  team: string;
  number: number;
  tagline: string;
  priceCredits?: number;
  upgradeCosts?: [number, number, number, number];
  soundProfile: EngineSoundProfile;
  specs: CarSpecs;
  livery: CarLivery;
  design: CarDesign;
}

export type UpgradeCategory = 'engine' | 'aero' | 'chassis' | 'brakes';

export interface CarUpgrades {
  engine: number; // 0..3
  aero: number; // 0..3
  chassis: number; // 0..3
  brakes: number; // 0..3
}

export interface TrackWaypoint {
  x: number;
  z: number;
  y?: number;
}

export type TrackBiome =
  | 'coastal'
  | 'night-marina'
  | 'alpine'
  | 'cliffs'
  | 'parkland'
  | 'desert';

export interface CircuitTrack {
  id: string;
  name: string;
  country: string;
  city: string;
  lengthKm: number;
  corners: number;
  lapRecord: string;
  recordHolder: string;
  difficultyLabel: string;
  surfaceType: string;
  description: string;
  trackWidth: number;
  kerbColorA: string;
  kerbColorB: string;
  groundColor: string;
  skyTint: string;
  biome: TrackBiome;
  waypoints: TrackWaypoint[];
}

export interface GameSettings {
  graphicsQuality: GraphicsQuality;
  soundVolume: number; // 0 - 100
  musicVolume: number; // 0 - 100
  cameraMode: CameraMode;
  showMinimap: boolean;
  showRacingLine: boolean;
  touchControls: TouchControlsMode;
  touchSteeringMode: TouchSteeringMode;
  touchControlSize: TouchControlSize;
  touchControlOpacity: number; // 25 - 80 (%)
  touchLeftHanded: boolean;
  touchHaptics: boolean;
  skipStoryDialogue: boolean;
  showHadesGhost: boolean;
}

export interface RaceConfig {
  carId: string;
  trackId: string;
  laps: number;
  difficulty: Difficulty;
  aiCount: number;
  timeOfDay: TimeOfDay;
  raceCategory: RaceCategory;
  startingTyre: TyreCompound;
}

export interface RaceResultEntry {
  id: string;
  name: string;
  carName: string;
  isPlayer: boolean;
  position: number;
  totalTimeMs: number;
  gapMs: number;
  bestLapMs: number | null;
  finished: boolean;
}

export type StorySpeaker = 'NR' | 'HADES' | 'PIT WALL';

export type StoryExpression =
  | 'neutral'
  | 'determined'
  | 'smiling'
  | 'cold'
  | 'calm'
  | 'half-smile';

export type HelmetStripeStyle = 'center' | 'twin' | 'chevron' | 'wing';

export interface HelmetConfig {
  presetId: string;
  stripeStyle: HelmetStripeStyle;
}

export type StoryRadioTrigger = 'start' | 'rivalClose' | 'finalLap';

export interface StoryDialogueLine {
  speaker: StorySpeaker;
  text: string;
  expression?: StoryExpression;
}

export interface StoryChapter {
  id: string;
  chapterNumber: number;
  title: string;
  subtitle: string;
  rivalName: string;
  briefing: string;
  radioQuote: string;
  trackId: string;
  laps: number;
  difficulty: Difficulty;
  aiCount: number;
  timeOfDay: TimeOfDay;
  raceCategory: RaceCategory;
  startingTyre: TyreCompound;
  targetPosition: number;
  bonusRs: number;
  ghostPaceFactor: number;
  unlocksCarId?: string;
  introDialogue: StoryDialogueLine[];
  winDialogue: StoryDialogueLine[];
  failDialogue: StoryDialogueLine[];
  radioLines: Record<StoryRadioTrigger, string>;
}

export interface StoryResultSummary {
  chapterId: string;
  chapterNumber: number;
  chapterTitle: string;
  targetPosition: number;
  passed: boolean;
  bonusRsAwarded: number;
  nextChapterId: string | null;
  unlockedCarId?: string;
  unlockedCarName?: string;
  beatGhost?: boolean;
}
