export type MenuScreen = 'home' | 'story' | 'play' | 'garage' | 'tracks' | 'settings';

export type Difficulty = 'Rookie' | 'Pro' | 'Ace' | 'Extreme';

export type TimeOfDay = 'Morning' | 'Afternoon' | 'Evening';

export type RaceCategory = 'Grand Prix' | 'Real Race';

export type TyreCompound =
  | 'Super Soft'
  | 'Soft'
  | 'Medium'
  | 'Hard'
  | 'Endurance Hard'
  | 'Intermediate'
  | 'Full Wet';

export type EngineSoundProfile =
  | 'v6-hybrid'
  | 'v6-high-downforce'
  | 'v10-screamer'
  | 'electric-formula'
  | 'twin-exhaust-gt'
  | 'hyper-v12'
  | 'aurora-turbine';

export type GraphicsQuality = 'Low' | 'Medium' | 'High' | 'Ultra';

export type WeatherQuality = 'Off' | 'Low' | 'High';

export type CameraMode = 'Chase' | 'Cockpit' | 'TV Pod' | 'Far Chase';

export type HeadMotionMode = 'Off' | 'Low' | 'Normal';

export type CockpitHudMode = 'Minimal' | 'Full';

export type DashStyle = 'Wrap-around' | 'Compact' | 'Minimal';

export type SpeedUnit = 'kmh' | 'mph';

export type CarbonFinish = 'Gloss' | 'Matte' | 'Forged' | 'Naked';

export type SpatialThemeMode = 'Auto' | 'Dark' | 'Light';

export type TouchControlsMode = 'Auto' | 'On' | 'Off';

export type TouchSteeringMode = 'Buttons' | 'Slide' | 'Tilt';

export type TouchControlSize = 'S' | 'M' | 'L';

export type StoryRaceLength = 'Compact' | 'Medium' | 'Full';

export type HandlingPreset = 'Beginner' | 'Normal' | 'Pro';

export type TransmissionMode = 'Automatic' | 'Manual';

export interface CarPhysicsConfig {
  massKg: number;
  peakPowerKw: number;
  maxRpm: number;
  idleRpm: number;
  gearRatios: number[];
  finalDrive: number;
  downforceCoeff: number;
  dragCoeff: number;
  frontAeroBias: number;
  baseTyreGrip: number;
  brakeForceN: number;
  defaultBrakeBias: number; // 0.48..0.66 front bias
  oversteerTendency: number;
}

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

export type CarBodyVariant =
  | 'verdant-twin-keel'
  | 'mirage-arrow'
  | 'cryo-fan'
  | 'fujin-duckbill'
  | 'corsaro-corsa'
  | 'nocturne-batwing';

export type HaloStyle = 'open' | 'canopy' | 'crane';

export interface CockpitSpec {
  eyeOffset: [number, number, number];
  wheelOffset: [number, number, number];
  haloStyle: HaloStyle;
  mirrorOffset?: [number, number, number];
}

export interface CarDesign {
  noseStyle: NoseStyle;
  sidepodStyle: SidepodStyle;
  rearWingStyle: RearWingStyle;
  finStyle: FinStyle;
  wheelStyle: WheelStyle;
  bodyVariant?: CarBodyVariant;
  hasFrontFenders?: boolean;
  hasFloorWinglets?: boolean;
  hasTwinExhaust?: boolean;
  hasNoseCanards?: boolean;
  isHyperPrototype?: boolean;
  isHadesPrototype?: boolean;
  isAuroraSignature?: boolean;
  cockpit?: CockpitSpec;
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
  physics: CarPhysicsConfig;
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
  storyRaceLength: StoryRaceLength;
  handlingPreset: HandlingPreset;
  transmissionMode: TransmissionMode;
  absEnabled: boolean;
  brakeBias: number; // 48..66 (% front)
  cosmeticDamageEnabled: boolean;
  smoothPerformance: boolean;
  cameraShake: boolean;
  steeringSensitivity: number; // 50..150 (%)
  cockpitFov: number; // 80..120 (degrees)
  headMotion: HeadMotionMode;
  cockpitHud: CockpitHudMode;
  dashStyle: DashStyle;
  speedUnit: SpeedUnit;
  weatherQuality?: WeatherQuality;
  cloudResolution?: 'Quarter' | 'Half';
  cloudSteps?: number;
  spatialTheme?: SpatialThemeMode;
  reduceTransparency?: boolean;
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
  mandatoryTwoCompoundRule?: boolean;
  weather?: WeatherSelection;
}

export interface RaceResultEntry {
  id: string;
  name: string;
  carName: string;
  isPlayer: boolean;
  position: number;
  rawTimeMs?: number;
  totalTimeMs: number;
  gapMs: number;
  intervalMs?: number;
  bestLapMs: number | null;
  penaltyMs?: number;
  resetPenaltyMs?: number;
  completedLaps?: number;
  totalLaps?: number;
  scripted?: boolean;
  finished: boolean;
}

export type StorySpeaker =
  | 'NR'
  | 'HADES'
  | 'RUCH'
  | 'TEO'
  | 'VEX'
  | 'INES'
  | 'JUN'
  | 'DANNY'
  | 'MIRA'
  | 'AYAAN'
  | 'MUM'
  | 'DAD'
  | 'EREBUS CEO'
  | 'REPORTER'
  | 'LEO'
  | 'LUCAN'
  | 'ENGINEER'
  | 'NARRATOR'
  | 'TITLE'
  | 'PIT WALL';

export type StoryExpression =
  | 'warm'
  | 'focused'
  | 'tearful-smile'
  | 'blank'
  | 'tired'
  | 'epilogue-smile'
  | 'easy-grin'
  | 'worried'
  | 'proud'
  | 'neutral'
  | 'determined'
  | 'smiling'
  | 'cold'
  | 'calm'
  | 'half-smile';

export type StoryAttire = 'track' | 'offtrack';

export type StoryMood = 'warm' | 'tense' | 'quiet' | 'driving' | 'calm';

export type StoryAchievementId =
  | 'always-come-back'
  | 'kindness-is-fast'
  | 'outside-of-the-styx';

export type StoryCampaignNodeKind =
  | 'prologue'
  | 'race'
  | 'choice'
  | 'explorable'
  | 'epilogue'
  | 'post-credits';

export type StoryScriptedEventKind =
  | 'ch1-ashford'
  | 'ch3-port-saline-crash'
  | 'ch4-kirin-rescue'
  | 'ch6-valdora-finale';

export type HelmetStripeStyle = 'center' | 'twin' | 'chevron' | 'wing';

export interface HelmetConfig {
  presetId: string;
  stripeStyle: HelmetStripeStyle;
}

export type StoryRadioTrigger = 'start' | 'rivalClose' | 'finalLap';

export interface StoryDialogueLine {
  speaker: StorySpeaker;
  text: string;
  stage?: string;
  expression?: StoryExpression;
  attire?: StoryAttire;
  sceneLabel?: string;
  sceneMood?: 'storm' | 'podium' | 'garage' | 'grid' | 'motorhome' | 'balcony' | 'street' | 'medical' | 'hotel' | 'corridor' | 'black';
  radio?: boolean;
  phone?: boolean;
  craneTouch?: boolean;
  helmetFlare?: boolean;
}

export interface StoryChoiceOption {
  id: 'SIGN' | 'DECLINE';
  label: string;
  sublabel: string;
  lines: StoryDialogueLine[];
  returnsToChoice?: boolean;
}

export interface StoryExplorableSection {
  id: string;
  title: string;
  badge: string;
  lines: StoryDialogueLine[];
}

export interface StoryCampaignChapter {
  id: string;
  order: number;
  code: string;
  chapterNumber: number;
  kind: StoryCampaignNodeKind;
  title: string;
  subtitle: string;
  briefing: string;
  objectiveSummary: string;
  bonusObjectiveLabel?: string;
  trackId: string;
  trackDisplayName: string;
  scriptLaps: number;
  difficulty: Difficulty;
  aiCount: number;
  timeOfDay: TimeOfDay;
  raceCategory: RaceCategory;
  startingTyre: TyreCompound;
  weather?: WeatherMode;
  targetPosition?: number;
  bonusRs: number;
  cockpitCraneColor?: 'blue' | 'gold';
  scriptedEvent?: StoryScriptedEventKind;
  scriptEventFraction?: number;
  ersFaultFraction?: number;
  musicMood: StoryMood;
  unlocksCarId?: string;
  unlocksTrials?: boolean;
  introLines: StoryDialogueLine[];
  eventLines?: StoryDialogueLine[];
  p2WinLines?: StoryDialogueLine[];
  genericWinLines?: StoryDialogueLine[];
  failLines?: StoryDialogueLine[];
  postLines?: StoryDialogueLine[];
  choicePrompt?: {
    prompt: string;
    options: StoryChoiceOption[];
  };
  explorableSections?: StoryExplorableSection[];
  radioLines?: {
    start: string;
    teoMid?: string;
    vexMid?: string;
    finalLap: string;
    fallback: string[];
  };
  endTitleCard?: string;
}

export type WeatherMode =
  | 'Clear'
  | 'Cloudy'
  | 'Overcast'
  | 'Light Drizzle'
  | 'Rain'
  | 'Heavy Rain'
  | 'Thunderstorm'
  | 'Fog'
  | 'Night Rain';

export type WeatherSelection = WeatherMode | 'Random' | 'Dynamic';

export type LegacyWeatherFlag = 'dry' | 'wet';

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
  hardAi?: boolean;
  conditionBadge?: string;
  weather?: WeatherMode;
  powerMultiplier?: number;
  steeringMultiplier?: number;
  startAtBack?: boolean;
  mandatoryPitStops?: number;
  requireBeatGhostLap?: boolean;
  restartPenaltyAfterLap1Sec?: number;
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
  finishPosition?: number;
  passed: boolean;
  bonusRsAwarded: number;
  bonusObjectiveMet?: boolean;
  nextChapterId: string | null;
  unlockedCarId?: string;
  unlockedCarName?: string;
  unlockedTrials?: boolean;
  newlyUnlockedAchievements?: StoryAchievementId[];
  beatGhost?: boolean;
  beatGhostLap?: boolean;
  playerBestLapMs?: number | null;
  ghostBestLapMs?: number | null;
  mandatoryPitMet?: boolean;
  photoFinishGapSec?: number | null;
  isStyxPassWin?: boolean;
  isTrial?: boolean;
  penaltyMs?: number;
  failureReason?: string;
}

export interface LapRecord {
  bestLapMs: number;
  bestSectorsMs: [number | null, number | null, number | null];
  sectorTraceMs?: number[];
  updatedAt: number;
}
