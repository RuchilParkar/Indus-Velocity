import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { CSM } from 'three/examples/jsm/csm/CSM.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ALL_TYRE_COMPOUNDS, FORMULA_CARS, TYRE_COMPOUNDS, getCarById, getUpgradedCarSpecs } from '../../data/cars';
import { getHelmetColors, NR_CHARACTER_PROFILE } from '../../data/characters';
import { getTrackById } from '../../data/tracks';
import {
  WEATHER_PRESETS,
  createDynamicWeatherState,
  resolveInitialWeather,
  stepDynamicWeather,
  weatherToLegacyFlag,
} from '../../data/weather';
import { buildFormulaCar, FormulaCarRig } from '../../engine/carBuilder';
import { updateTyreMaterialState } from '../../engine/carMaterials';
import { createVolumetricCloudSystem } from '../../engine/volumetricClouds';
import {
  CarDynamicState,
  createInitialCarDynamicState,
  getWorldVelocity,
  shapeSteeringInput,
  stepCarDynamics,
} from '../../engine/carPhysics';
import { createSoftSmokeSystem } from '../../engine/smokeParticles';
import {
  clampAnisotropy,
  getCarContactShadowTexture,
  getCachedTextureMemoryBytes,
  getTyreSidewallDecalTexture,
  getTyreTreadNormalMap,
} from '../../engine/proceduralTextures';
import { buildCircuitTrack, PitStation, TrackFrameSample } from '../../engine/trackBuilder';
import {
  configureAtmosphericFogShader,
  initKtx2Loader,
  isMonzaUltra,
  loadMonzaHdri,
  setupCsmMaterialSafely,
  waitForUltraPbrReady,
} from '../../engine/ultraAssets';
import { soundEngine } from '../../audio/soundEngine';
import {
  createRacingGamepadReader,
  triggerGamepadRumble,
  useMenuGamepadNavigation,
} from '../../input/gamepad';
import {
  CameraMode,
  CarUpgrades,
  EngineSoundProfile,
  GameSettings,
  GraphicsQuality,
  HelmetConfig,
  LapRecord,
  RaceConfig,
  RaceResultEntry,
  StoryCampaignChapter,
  StoryChapter,
  StoryResultSummary,
  StorySpeaker,
  TyreCompound,
} from '../../types/game';
import {
  RaceHUD,
  RaceTelemetry,
  RadioToastMessage,
  StoryEventUiState,
} from '../race/RaceHUD';
import { LiveDashData } from '../race/WrapAroundDash';
import { TouchDriveState } from '../race/MobileControls';
import { detectPrimaryTouchDevice, syncAppHeightVar } from '../../utils/device';

interface RaceSceneProps {
  raceConfig: RaceConfig;
  carUpgrades: CarUpgrades;
  settings: GameSettings;
  driverName: string;
  storyChapter?: StoryCampaignChapter | null;
  trialChapter?: StoryChapter | null;
  helmetConfig?: HelmetConfig;
  initialLapRecord?: LapRecord | null;
  onSaveLapRecord?: (
    trackId: string,
    carId: string,
    bestLapMs: number,
    bestSectorsMs: [number | null, number | null, number | null],
    sectorTraceMs?: number[]
  ) => void;
  onUpdateCameraMode: (mode: CameraMode) => void;
  onAutoDowngradeQuality?: (quality: GraphicsQuality) => void;
  onRaceComplete: (creditsEarned: number) => void;
  onStoryComplete?: (
    chapterId: string,
    finishPosition: number,
    extra?: {
      ledLap?: boolean;
      scriptedCompleted?: boolean;
      savedJun?: boolean;
      hadesAhead?: boolean;
      photoFinishGapSec?: number | null;
      isStyxPassWin?: boolean;
      penaltyMs?: number;
    }
  ) => StoryResultSummary | null;
  onTrialComplete?: (
    trialId: string,
    finishPosition: number,
    beatGhost?: boolean,
    extra?: {
      beatGhostLap?: boolean;
      playerBestLapMs?: number | null;
      ghostBestLapMs?: number | null;
      pitStopsDone?: number;
      penaltyMs?: number;
    }
  ) => StoryResultSummary | null;
  onMarkCutsceneSeen?: (key: string) => void;
  onLaunchStoryChapter?: (chapterId: string) => void;
  onOpenGarageCar?: (carId: string) => void;
  onExitToMenu: () => void;
}

const CAMERA_ORDER: CameraMode[] = ['Chase', 'Cockpit', 'TV Pod', 'Far Chase'];

interface RacerState {
  id: string;
  name: string;
  carName: string;
  soundProfile: EngineSoundProfile;
  isPlayer: boolean;
  rig: FormulaCarRig;
  pos: THREE.Vector3;
  prevPos: THREE.Vector3;
  heading: number;
  prevHeading: number;
  pitch: number;
  prevPitch: number;
  roll: number;
  prevRoll: number;
  speed: number; // m/s
  sampleIdx: number;
  arcLength: number;
  smoothRoadY: number;
  smoothSplineHeading: number;
  smoothPitch: number;
  smoothBankRoll: number;
  roadNormal: THREE.Vector3;
  prevRoadNormal: THREE.Vector3;
  bodyPitch: number;
  bodyRoll: number;
  bodyBounce: number;
  lap: number;
  completedLaps: number;
  maxCheckpoint: number; // 0..3 quarter checkpoints to prevent reverse crossing
  lapStartMs: number;
  lapTimesMs: number[];
  bestLapMs: number | null;
  sectorStartMs: number;
  currentSector: 1 | 2 | 3;
  penaltyMs: number;
  resetPenaltyMs: number;
  scriptedFinish?: boolean;
  finished: boolean;
  finishTimeMs: number;
  laneOffset: number;
  baseLaneOffset: number;
  aiTargetSpeedFactor: number;
  aiSteer: number;
  brakeHeat: number;
  drsOpenFrac: number;
  dyn: CarDynamicState;
  sprayMeshes?: THREE.Mesh[];
}

const VISUAL_GROUND_CLEARANCE = 0.012;
const _carFwd = new THREE.Vector3();

const RadialMotionBlurShader = {
  uniforms: {
    tDiffuse: { value: null },
    uBlurAmount: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uBlurAmount;
    varying vec2 vUv;
    void main() {
      if (uBlurAmount <= 0.0001) {
        gl_FragColor = texture2D(tDiffuse, vUv);
        return;
      }
      vec2 dir = vUv - vec2(0.5, 0.48);
      float dist = length(dir);
      float mask = smoothstep(0.18, 0.72, dist) * uBlurAmount;
      vec2 stepUv = dir * mask;
      vec4 col = texture2D(tDiffuse, vUv) * 0.36;
      col += texture2D(tDiffuse, vUv - stepUv * 0.35) * 0.24;
      col += texture2D(tDiffuse, vUv - stepUv * 0.70) * 0.18;
      col += texture2D(tDiffuse, vUv - stepUv * 1.05) * 0.13;
      col += texture2D(tDiffuse, vUv - stepUv * 1.40) * 0.09;
      gl_FragColor = col;
    }
  `,
};

class HalfResGodRaysPass extends Pass {
  private halfRT: THREE.WebGLRenderTarget;
  private extractMat: THREE.ShaderMaterial;
  private compositeMat: THREE.ShaderMaterial;
  private extractQuad: FullScreenQuad;
  private compositeQuad: FullScreenQuad;
  public sunUv = new THREE.Vector2(0.5, 0.5);
  public intensity = 0.0;
  public sunColor = new THREE.Color(0xfff0d4);

  constructor(width: number, height: number) {
    super();
    this.halfRT = new THREE.WebGLRenderTarget(
      Math.max(1, Math.round(width * 0.5)),
      Math.max(1, Math.round(height * 0.5)),
      { type: THREE.HalfFloatType }
    );
    this.extractMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        uSunUv: { value: this.sunUv },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        uniform vec2 uSunUv;
        varying vec2 vUv;
        void main() {
          // Check unblocked sky luminance around sun screen position
          vec3 s0 = texture2D(tDiffuse, clamp(uSunUv, 0.005, 0.995)).rgb;
          vec3 s1 = texture2D(tDiffuse, clamp(uSunUv + vec2(0.015, 0.0), 0.005, 0.995)).rgb;
          vec3 s2 = texture2D(tDiffuse, clamp(uSunUv - vec2(0.015, 0.0), 0.005, 0.995)).rgb;
          float sunOpen = smoothstep(0.62, 0.92, max(max(dot(s0, vec3(0.3,0.6,0.1)), dot(s1, vec3(0.3,0.6,0.1))), dot(s2, vec3(0.3,0.6,0.1))));
          if (sunOpen <= 0.001) {
            gl_FragColor = vec4(0.0);
            return;
          }
          vec2 delta = (vUv - uSunUv) * (0.92 / 24.0);
          vec2 uv = vUv;
          float illum = 1.0;
          float accum = 0.0;
          for (int i = 0; i < 24; i++) {
            uv -= delta;
            vec3 c = texture2D(tDiffuse, clamp(uv, 0.002, 0.998)).rgb;
            float luma = dot(c, vec3(0.299, 0.587, 0.114));
            float skyMask = smoothstep(0.72, 0.98, luma);
            accum += skyMask * illum;
            illum *= 0.935;
          }
          float radialFalloff = smoothstep(1.15, 0.0, length(vUv - uSunUv));
          gl_FragColor = vec4(vec3(accum / 24.0) * sunOpen * radialFalloff, 1.0);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });
    this.compositeMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        tRays: { value: this.halfRT.texture },
        uIntensity: { value: 0.0 },
        uSunColor: { value: this.sunColor },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        uniform sampler2D tRays;
        uniform float uIntensity;
        uniform vec3 uSunColor;
        varying vec2 vUv;
        void main() {
          vec4 base = texture2D(tDiffuse, vUv);
          float rays = texture2D(tRays, vUv).r;
          gl_FragColor = vec4(base.rgb + uSunColor * rays * uIntensity, base.a);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });
    this.extractQuad = new FullScreenQuad(this.extractMat);
    this.compositeQuad = new FullScreenQuad(this.compositeMat);
  }

  override setSize(width: number, height: number): void {
    this.halfRT.setSize(
      Math.max(1, Math.round(width * 0.5)),
      Math.max(1, Math.round(height * 0.5))
    );
  }

  override render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget
  ): void {
    if (this.intensity <= 0.001) {
      if (this.needsSwap) {
        this.compositeMat.uniforms.tDiffuse.value = readBuffer.texture;
        this.compositeMat.uniforms.uIntensity.value = 0.0;
        renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
        this.compositeQuad.render(renderer);
      }
      return;
    }

    this.extractMat.uniforms.tDiffuse.value = readBuffer.texture;
    renderer.setRenderTarget(this.halfRT);
    this.extractQuad.render(renderer);

    this.compositeMat.uniforms.tDiffuse.value = readBuffer.texture;
    this.compositeMat.uniforms.uIntensity.value = this.intensity;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.compositeQuad.render(renderer);
  }

  override dispose(): void {
    this.halfRT.dispose();
    this.extractMat.dispose();
    this.compositeMat.dispose();
    this.extractQuad.dispose();
    this.compositeQuad.dispose();
  }
}

const HeatHazeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0.0 },
    uAsphaltHeat: { value: 0.0 },
    uExhaustUv: { value: new THREE.Vector2(0.5, 0.45) },
    uExhaustStrength: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uAsphaltHeat;
    uniform vec2 uExhaustUv;
    uniform float uExhaustStrength;
    varying vec2 vUv;

    void main() {
      // Distant hot asphalt shimmer band near the horizon (keeps foreground/midground braking boards sharp)
      float horizonBand = smoothstep(0.45, 0.54, vUv.y) * smoothstep(0.68, 0.57, vUv.y);
      float w1 = sin(vUv.y * 190.0 - uTime * 11.5 + sin(vUv.x * 45.0 + uTime * 3.2) * 2.0);
      float w2 = cos(vUv.x * 130.0 + uTime * 7.8);
      vec2 asphaltOffset = vec2(w2 * 0.00018, w1 * 0.00032) * horizonBand * uAsphaltHeat;

      // Tight exhaust plume ripple directly behind the tailpipe
      vec2 dEx = (vUv - uExhaustUv) * vec2(1.0, 1.45);
      float exDist = length(dEx);
      float exMask = smoothstep(0.052, 0.006, exDist) * uExhaustStrength;
      float exWave = sin(vUv.y * 260.0 - uTime * 22.0 + vUv.x * 90.0);
      vec2 exhaustOffset = vec2(exWave * 0.0014, abs(exWave) * 0.0018) * exMask;

      vec2 finalUv = clamp(vUv + asphaltOffset + exhaustOffset, 0.001, 0.999);
      gl_FragColor = texture2D(tDiffuse, finalUv);
    }
  `,
};
const _surfUp = new THREE.Vector3();
const _surfFwd = new THREE.Vector3();
const _surfBack = new THREE.Vector3();
const _surfRight = new THREE.Vector3();
const _surfMat = new THREE.Matrix4();

function computeRoadSurfaceY(
  frame: Pick<TrackFrameSample, 'point' | 'binormal' | 'normal'>,
  lateralSigned: number,
  surfaceOffset: number,
  groundOffset: number
): number {
  return (
    frame.point.y +
    lateralSigned * frame.binormal.y +
    surfaceOffset * frame.normal.y +
    groundOffset +
    VISUAL_GROUND_CLEARANCE
  );
}

function applyCarSurfaceOrientation(
  group: THREE.Group,
  heading: number,
  surfaceNormal: THREE.Vector3
): void {
  _surfUp.copy(surfaceNormal).normalize();
  _carFwd.set(Math.sin(heading), 0, Math.cos(heading));
  // Project desired XZ forward onto the actual road plane defined by _surfUp
  _surfFwd.copy(_carFwd).addScaledVector(_surfUp, -_carFwd.dot(_surfUp));
  if (_surfFwd.lengthSq() < 1e-6) {
    _surfFwd.set(0, 0, 1);
  } else {
    _surfFwd.normalize();
  }
  // Car mesh faces -Z locally, so local +Z points along _surfBack (-_surfFwd)
  _surfBack.copy(_surfFwd).negate();
  _surfRight.crossVectors(_surfUp, _surfBack).normalize();
  _surfMat.makeBasis(_surfRight, _surfUp, _surfBack);
  group.quaternion.setFromRotationMatrix(_surfMat);
}

function wrapAngleDiff(target: number, current: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function lerpAngle(a: number, b: number, t: number): number {
  return a + wrapAngleDiff(b, a) * t;
}

export const RaceScene: React.FC<RaceSceneProps> = ({
  raceConfig,
  carUpgrades,
  settings,
  driverName,
  storyChapter = null,
  trialChapter = null,
  helmetConfig,
  initialLapRecord,
  onSaveLapRecord,
  onUpdateCameraMode,
  onAutoDowngradeQuality,
  onRaceComplete,
  onStoryComplete,
  onTrialComplete,
  onMarkCutsceneSeen,
  onLaunchStoryChapter,
  onOpenGarageCar,
  onExitToMenu,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [showTimingDebug, setShowTimingDebug] = useState(false);
  const timingDebugRef = useRef<HTMLDivElement | null>(null);
  const [postCutsceneOpen, setPostCutsceneOpen] = useState(false);
  const [raceKey, setRaceKey] = useState(0);
  const [results, setResults] = useState<RaceResultEntry[] | null>(null);
  const [earnedCredits, setEarnedCredits] = useState<number>(0);
  const [storyResult, setStoryResult] = useState<StoryResultSummary | null>(null);
  const [countdownLights, setCountdownLights] = useState<number>(0); // 1..5 lights, 0 = off/racing, -1 = waiting
  const [goBanner, setGoBanner] = useState(false);
  const [radioToast, setRadioToast] = useState<RadioToastMessage | null>(null);
  const [storyEventUi, setStoryEventUi] = useState<StoryEventUiState>({
    ch4HoldStopActive: false,
    ch4HoldStopProgress: 0,
    ch4RescuedNotice: false,
    ch6StrategyChoiceVisible: false,
    ch6StrategyChosen: null,
    ch6ErsFaultActive: false,
    ch6ErsChargesRemaining: 1,
    ch6StyxPhase: 'none',
    ch6StyxOutsideProgress: 0,
  });

  const driverNameRef = useRef(driverName);
  const storyChapterRef = useRef(storyChapter);
  const trialChapterRef = useRef(trialChapter);
  const onStoryCompleteRef = useRef(onStoryComplete);
  const onTrialCompleteRef = useRef(onTrialComplete);
  const onUpdateCameraModeRef = useRef(onUpdateCameraMode);
  const onAutoDowngradeQualityRef = useRef(onAutoDowngradeQuality);
  const onRaceCompleteRef = useRef(onRaceComplete);

  useEffect(() => {
    driverNameRef.current = driverName;
  }, [driverName]);

  useEffect(() => {
    storyChapterRef.current = storyChapter;
  }, [storyChapter]);

  useEffect(() => {
    trialChapterRef.current = trialChapter;
  }, [trialChapter]);

  useEffect(() => {
    onStoryCompleteRef.current = onStoryComplete;
  }, [onStoryComplete]);

  useEffect(() => {
    onTrialCompleteRef.current = onTrialComplete;
  }, [onTrialComplete]);

  useEffect(() => {
    onUpdateCameraModeRef.current = onUpdateCameraMode;
  }, [onUpdateCameraMode]);

  useEffect(() => {
    onAutoDowngradeQualityRef.current = onAutoDowngradeQuality;
  }, [onAutoDowngradeQuality]);

  useEffect(() => {
    onRaceCompleteRef.current = onRaceComplete;
  }, [onRaceComplete]);

  useMenuGamepadNavigation((isPaused || Boolean(results)) && !postCutsceneOpen);

  const [telemetry, setTelemetry] = useState<RaceTelemetry>({
    speedKmh: 0,
    rpmRatio: 0.15,
    gear: 'N',
    lap: 1,
    totalLaps: raceConfig.laps,
    position: 1,
    totalRacers: 1 + raceConfig.aiCount,
    currentLapMs: 0,
    lastLapMs: null,
    bestLapMs: initialLapRecord?.bestLapMs ?? null,
    deltaMs: null,
    currentSector: 1,
    sectorTimesMs: [null, null, null],
    bestSectorsMs: initialLapRecord?.bestSectorsMs ?? [null, null, null],
    gapAheadMs: null,
    ghostGapSec: null,
    ghostBestLapMs: null,
    ghostActive: false,
    drsAvailable: false,
    drsActive: false,
    cameraMode: settings.cameraMode,
    minimapPoints: [],
    pitDots: [],
    racerDots: [],
    isRealRace: raceConfig.raceCategory === 'Real Race',
    fuelPct: 100,
    tyrePct: 100,
    tyreCompound: raceConfig.startingTyre ?? 'Medium',
    weatherMode: 'Clear',
    rainIntensity: 0,
    trackWetness: 0,
    weatherForecast: null,
    trackTempC: 30,
    isPitting: false,
    pitProgress: 0,
    pitStopsDone: 0,
    activePitId: null,
    canQuickPit: false,
  });

  const pausedRef = useRef(isPaused);
  const cameraModeRef = useRef<CameraMode>(settings.cameraMode);
  const settingsRef = useRef(settings);
  const onSaveLapRecordRef = useRef(onSaveLapRecord);
  onSaveLapRecordRef.current = onSaveLapRecord;
  const initialLapRecordRef = useRef(initialLapRecord);
  initialLapRecordRef.current = initialLapRecord;
  const nextPitTyreRef = useRef<TyreCompound>(raceConfig.startingTyre ?? 'Medium');
  const touchStateRef = useRef<TouchDriveState>({
    throttle: false,
    brake: false,
    steerLeft: false,
    steerRight: false,
    steerAnalog: 0,
    drs: false,
  });
  const quickPitTriggerRef = useRef<(() => void) | null>(null);
  const resetCarTriggerRef = useRef<(() => void) | null>(null);
  const cockpitLookBackRef = useRef(false);
  const dashDataRef = useRef<LiveDashData>({
    speedKmh: 0,
    rpmRatio: 0.2,
    maxRpm: 13200,
    gear: 'N',
    throttle: 0,
    brake: 0,
    ersRatio: 1,
    ersDeploying: false,
    ersRecharging: false,
    drsAvailable: false,
    drsActive: false,
    boostReady: false,
    overtakeActive: false,
    driverName: storyChapter || trialChapter ? NR_CHARACTER_PROFILE.name : driverName,
    position: 1,
    totalRacers: raceConfig.aiCount + 1,
    tyreCompound: raceConfig.startingTyre ?? 'Medium',
    tyrePct: 100,
    fuelPct: 100,
    sector: 1,
    isRealRace: raceConfig.raceCategory === 'Real Race',
  });
  const radioMessageRef = useRef<string | null>(null);
  radioMessageRef.current = radioToast ? `${radioToast.speaker}: ${radioToast.text}` : null;
  const storyHoldStopBtnRef = useRef(false);
  const storyStyxOutsideBtnRef = useRef(false);
  const storyStrategyHandlerRef = useRef<((choice: 'undercut' | 'overcut') => void) | null>(null);
  const storyStyxDeployHandlerRef = useRef<(() => void) | null>(null);

  useEffect(() => {}, [storyChapter?.id, trialChapter?.id]);

  const isTouchDevice = detectPrimaryTouchDevice();
  const showTouchControls =
    settings.touchControls === 'On' || (settings.touchControls === 'Auto' && isTouchDevice);

  useEffect(() => {
    pausedRef.current = isPaused;
  }, [isPaused]);

  useEffect(() => {
    cameraModeRef.current = settings.cameraMode;
  }, [settings.cameraMode]);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const playerCar = getCarById(raceConfig.carId);
    const trackData = getTrackById(raceConfig.trackId);

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const activeCampaign = storyChapterRef.current;
    const activeTrial = trialChapterRef.current;
    const rawWeatherSelection =
      activeCampaign?.weather ?? activeTrial?.weather ?? raceConfig.weather ?? 'Clear';
    const { mode: initialWeatherMode, isDynamic: isDynamicWeather } =
      resolveInitialWeather(rawWeatherSelection);
    const dynWeather = createDynamicWeatherState(initialWeatherMode, isDynamicWeather);
    const initialWeatherPreset = WEATHER_PRESETS[initialWeatherMode];
    const legacyBuildWeather = weatherToLegacyFlag(initialWeatherMode);
    const isWetWeather = legacyBuildWeather === 'wet';
    const timeOfDay = initialWeatherPreset.forceNight
      ? 'Evening'
      : activeCampaign?.timeOfDay ?? activeTrial?.timeOfDay ?? raceConfig.timeOfDay ?? 'Evening';
    const biome = trackData.biome;
    const isAlpine = biome === 'alpine';

    // Match fog colour to each track biome, time of day, and weather sky horizon
    const fogColor = isWetWeather
      ? 0x475569
      : biome === 'night-marina' || (trackData.id === 'lahore-marina' && timeOfDay === 'Evening')
        ? 0x222042
        : isAlpine && timeOfDay === 'Evening'
          ? 0x9c685e
          : biome === 'desert' || timeOfDay === 'Evening'
            ? 0x9f5d52
            : biome === 'parkland'
              ? timeOfDay === 'Morning'
                ? 0x8ea0b5
                : 0x94a3b8
              : isAlpine
                ? timeOfDay === 'Morning'
                  ? 0xc8d9e6
                  : 0xc4dceb
                : biome === 'cliffs'
                  ? timeOfDay === 'Morning'
                    ? 0xb5d6eb
                    : 0xaad2ee
                  : timeOfDay === 'Morning'
                    ? 0xc5ccd1
                    : 0xb5c9d6;

    const fogDensity = isWetWeather
      ? 0.00072
      : biome === 'night-marina'
        ? 0.00048
        : timeOfDay === 'Evening'
          ? 0.00038
          : timeOfDay === 'Morning'
            ? 0.00036
            : biome === 'parkland'
              ? 0.00032
              : biome === 'desert'
                ? 0.00024
                : isAlpine
                  ? 0.00025
                  : 0.00027;

    const qualityPre = settingsRef.current.graphicsQuality;
    configureAtmosphericFogShader(
      qualityPre === 'Low'
        ? { enabled: false }
        : qualityPre === 'Medium'
          ? {
              enabled: true,
              baseY: 0,
              heightFalloff: isWetWeather ? 0.03 : 0.034,
              heightWeight: isWetWeather ? 0.48 : 0.4,
              nearClearM: isWetWeather ? 52 : 76,
              fadeSpanM: 88,
            }
          : {
              enabled: true,
              baseY: 0,
              heightFalloff: isWetWeather ? 0.034 : 0.042,
              heightWeight: isWetWeather ? 0.62 : 0.54,
              nearClearM: isWetWeather ? 48 : 68,
              fadeSpanM: 94,
            }
    );

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(fogColor);
    scene.fog = new THREE.FogExp2(fogColor, fogDensity);

    const isPortrait = width < height;
    const camera = new THREE.PerspectiveCamera(isPortrait ? 74 : 64, width / height, 0.15, 9500);

    const qualityPreset = settingsRef.current.graphicsQuality;
    const isLow = qualityPreset === 'Low';
    const isHigh = qualityPreset === 'High' || qualityPreset === 'Ultra';
    const isUltraMonza = isMonzaUltra(trackData.id, qualityPreset);
    const isTouchPrimary = detectPrimaryTouchDevice();
    const isMobileScreen = width < 768 || isTouchPrimary;

    // Tune Monza Ultra distance haze to match the PolyHaven HDRI horizons per time of day
    if (isUltraMonza) {
      const ultraFogColor = isWetWeather
        ? 0x6c7a89
        : timeOfDay === 'Evening'
          ? 0xd69d78
          : timeOfDay === 'Morning'
            ? 0xd6c7b4
            : 0xb5cce2;
      const ultraFogDensity = isWetWeather
        ? 0.00064
        : timeOfDay === 'Evening'
          ? 0.00036
          : timeOfDay === 'Morning'
            ? 0.00032
            : 0.00025;
      scene.background = new THREE.Color(ultraFogColor);
      scene.fog = new THREE.FogExp2(ultraFogColor, ultraFogDensity);
    }

    const renderer = new THREE.WebGLRenderer({
      antialias: isHigh && !isMobileScreen && !isUltraMonza,
      powerPreference: 'high-performance',
    });
    const maxDpr = isTouchPrimary
      ? 1.35
      : isLow
        ? 1
        : isMobileScreen
          ? 1.35
          : qualityPreset === 'Ultra'
            ? 1.5
            : isHigh
              ? 1.25
              : 1.0;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = isWetWeather
      ? 0.94
      : timeOfDay === 'Evening'
        ? 1.06
        : timeOfDay === 'Morning'
          ? 1.02
          : 1.04;
    if ((!isLow && !isMobileScreen) || isUltraMonza) {
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }
    renderer.info.autoReset = false;

    container.appendChild(renderer.domElement);
    initKtx2Loader(renderer);

    // Time-of-Day Natural Track Lighting: Low-intensity Hemisphere + Single Warm Directional Sun (or CSM on Monza Ultra)
    const hemiSky = isWetWeather
      ? 0x7a8a9e
      : timeOfDay === 'Evening'
        ? 0xffc299
        : timeOfDay === 'Morning'
          ? 0xd4e6fa
          : 0xe8f3ff;
    const hemiGround = isWetWeather ? 0x15181e : timeOfDay === 'Evening' ? 0x1e1b1a : 0x242322;
    const baseHemiIntensity = isWetWeather
      ? 0.5
      : timeOfDay === 'Evening'
        ? 0.36
        : timeOfDay === 'Morning'
          ? 0.42
          : 0.45;
    const hemi = new THREE.HemisphereLight(
      hemiSky,
      hemiGround,
      isUltraMonza ? baseHemiIntensity * 0.72 : isMobileScreen ? baseHemiIntensity + 0.2 : baseHemiIntensity
    );
    scene.add(hemi);

    const sunColor = isWetWeather
      ? 0x9fb0c4
      : timeOfDay === 'Evening'
        ? 0xffb46b
        : timeOfDay === 'Morning'
          ? 0xffe7c4
          : 0xfff5e4;
    const sunIntensity = isWetWeather
      ? 1.1
      : timeOfDay === 'Evening'
        ? 2.45
        : timeOfDay === 'Morning'
          ? 2.2
          : 2.35;
    const sun = new THREE.DirectionalLight(sunColor, sunIntensity);
    if (timeOfDay === 'Evening') {
      sun.position.set(-85, 38, -62);
    } else if (timeOfDay === 'Morning') {
      sun.position.set(78, 42, -55);
    } else {
      sun.position.set(48, 72, 36);
    }
    const sunOffset = sun.position.clone();

    let csm: CSM | null = null;
    let prevCsmFov = camera.fov;
    let shadowFrameCounter = 0;
    const useCsmShadows = (!isLow && !isMobileScreen) || isUltraMonza;
    if (useCsmShadows) {
      const csmCascades = qualityPreset === 'Ultra' ? 4 : isHigh ? 3 : 2;
      const csmSize = qualityPreset === 'Ultra' ? 4096 : isHigh ? 2048 : 1024;
      csm = new CSM({
        maxFar: qualityPreset === 'Ultra' ? 280 : isHigh ? 220 : 150,
        cascades: csmCascades,
        mode: 'practical',
        parent: scene,
        shadowMapSize: csmSize,
        shadowBias: -0.00018,
        lightMargin: 50,
        lightNear: 1,
        lightFar: 380,
        lightDirection: sunOffset.clone().negate().normalize(),
        lightIntensity: isWetWeather ? 1.25 : sunIntensity,
        camera,
      });
      csm.fade = true;
      csm.lights.forEach((l, idx) => {
        l.color.setHex(sunColor);
        l.shadow.normalBias = 0.022;
        l.shadow.autoUpdate = idx === 0;
        l.shadow.needsUpdate = true;
      });
    } else {
      sun.castShadow = false;
      scene.add(sun);
      scene.add(sun.target);
    }

    // Build Circuit (preset-scaled textures, anisotropy capped per device/preset, wet weather, animated crowd & biomes)
    const isRealRace = raceConfig.raceCategory === 'Real Race';
    const carAniso = clampAnisotropy(
      renderer.capabilities.getMaxAnisotropy(),
      isMobileScreen,
      qualityPreset
    );
    const builtTrack = buildCircuitTrack(
      trackData,
      settingsRef.current.showRacingLine,
      renderer.capabilities.getMaxAnisotropy(),
      timeOfDay,
      isRealRace,
      { isMobile: isMobileScreen, quality: qualityPreset, weather: legacyBuildWeather }
    );
    scene.add(builtTrack.group);

    // Volumetric 3D Perlin-Worley clouds (High/Ultra quarter/half res + temporal) or 2D sprites (Low/Med)
    const cloudSystem = createVolumetricCloudSystem(
      qualityPreset,
      builtTrack.skyTexture,
      0,
      0,
      5800,
      settingsRef.current.cloudResolution ?? 'Quarter',
      settingsRef.current.cloudSteps ?? 12
    );
    if (builtTrack.skyDome) builtTrack.skyDome.visible = false;
    scene.add(cloudSystem.skyMesh);
    builtTrack.setCloudShadow(cloudSystem.cloudShadowTexture, cloudSystem.cloudShadowOffset);

    // Per-section track wetness (32 sectors around circuit) + thunderstorm lightning state
    const WET_SECTIONS = 32;
    const sectionWetness = new Float32Array(WET_SECTIONS);
    sectionWetness.fill(initialWeatherPreset.targetWetness);
    let avgWetness = initialWeatherPreset.targetWetness;
    const baseFogColor = new THREE.Color(fogColor);
    const targetWeatherFogColor = new THREE.Color(fogColor);
    const baseSunColor = new THREE.Color(sunColor);
    const targetWeatherSunColor = new THREE.Color(sunColor);
    const baseSunIntensityVal = sunIntensity;
    const baseHemiIntensityVal = hemi.intensity;
    let thunderCooldownSec = 6 + Math.random() * 10;
    let lightningFlash = 0;

    // Sky & Image-Based Lighting: CC0 PolyHaven HDRI sky + IBL for Monza Ultra; fallback PMREM sky for other presets
    let envRT: THREE.WebGLRenderTarget | null = null;
    let ultraComposer: EffectComposer | null = null;
    let gtaoPass: GTAOPass | null = null;
    let bloomPass: UnrealBloomPass | null = null;
    let godRaysPass: HalfResGodRaysPass | null = null;
    let motionBlurPass: ShaderPass | null = null;
    let heatHazePass: ShaderPass | null = null;
    let outputPass: OutputPass | null = null;
    let ultraDisposed = false;
    const isNightScene = biome === 'night-marina' || (trackData.id === 'lahore-marina' && timeOfDay === 'Evening');
    const useHdriLighting = (isHigh || isUltraMonza) && !isMobileScreen;

    if (useHdriLighting) {
      if (isUltraMonza) {
        (window as unknown as Record<string, unknown>).__indusUltraReady = false;
      }
      const pmremFallback = new THREE.PMREMGenerator(renderer);
      pmremFallback.compileEquirectangularShader();
      envRT = pmremFallback.fromEquirectangular(builtTrack.skyTexture);
      scene.environment = envRT.texture;
      scene.environmentIntensity = isWetWeather ? 0.8 : 0.65;
      pmremFallback.dispose();

      const hdriPromise = loadMonzaHdri(timeOfDay)
        .then((hdrTex) => {
          if (ultraDisposed) return;
          const pmrem = new THREE.PMREMGenerator(renderer);
          pmrem.compileEquirectangularShader();
          const nextEnvRT = pmrem.fromEquirectangular(hdrTex);
          pmrem.dispose();
          envRT?.dispose();
          envRT = nextEnvRT;
          scene.environment = nextEnvRT.texture;
          scene.environmentIntensity = isWetWeather
            ? 0.92
            : timeOfDay === 'Evening'
              ? 0.86
              : timeOfDay === 'Morning'
                ? 0.82
                : 0.78;
          if (isUltraMonza) {
            scene.background = hdrTex;
            scene.backgroundBlurriness = isWetWeather ? 0.16 : 0.0;
            scene.backgroundIntensity = isWetWeather
              ? 0.56
              : timeOfDay === 'Evening'
                ? 0.92
                : timeOfDay === 'Morning'
                  ? 0.95
                  : 1.0;
            if (builtTrack.skyDome) builtTrack.skyDome.visible = false;
            if (builtTrack.sunHalo) builtTrack.sunHalo.visible = false;
          }
        })
        .catch(() => {
          // Keep gradient sky fallback if HDRI fetch fails offline
        });

      if (isUltraMonza) {
        void Promise.all([hdriPromise, waitForUltraPbrReady()]).then(() => {
          if (!ultraDisposed) {
            (window as unknown as Record<string, unknown>).__indusUltraReady = true;
          }
        });
      }
    } else if (!isLow && !isMobileScreen) {
      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      pmremGenerator.compileEquirectangularShader();
      envRT = pmremGenerator.fromEquirectangular(builtTrack.skyTexture);
      scene.environment = envRT.texture;
      scene.environmentIntensity = isWetWeather ? 0.68 : 0.62;
      pmremGenerator.dispose();
    }

    // Precompute normalized minimap points
    const xs = builtTrack.samples.map((p) => p.x);
    const zs = builtTrack.samples.map((p) => p.z);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minZ = Math.min(...zs);
    const maxZ = Math.max(...zs);
    const span = Math.max(maxX - minX, maxZ - minZ) || 1;
    const toMapCoord = (x: number, z: number) => ({
      x: ((x - minX) / span) * 0.8 + 0.1 + (1 - (maxX - minX) / span) * 0.4,
      y: ((z - minZ) / span) * 0.8 + 0.1 + (1 - (maxZ - minZ) / span) * 0.4,
    });

    const minimapStride = Math.max(4, Math.floor(builtTrack.samples.length / 260));
    const minimapPoints = builtTrack.samples
      .filter((_, i) => i % minimapStride === 0)
      .map((p) => toMapCoord(p.x, p.z));
    const pitDots = builtTrack.pitStations.map((st) => toMapCoord(st.pos.x, st.pos.z));

    // Spawn Racers on Grid
    const totalSamples = builtTrack.samples.length;
    const sampleSearchRadius = Math.max(
      24,
      Math.round((65 / builtTrack.totalLength) * totalSamples)
    );
    const isExtreme = raceConfig.difficulty === 'Extreme';
    const difficultyBase =
      raceConfig.difficulty === 'Rookie'
        ? 0.8
        : raceConfig.difficulty === 'Pro'
          ? 0.9
          : raceConfig.difficulty === 'Ace'
            ? 0.95
            : 0.99;

    const standardAiPool = FORMULA_CARS.filter(
      (c) =>
        c.id !== playerCar.id &&
        !c.design.isHyperPrototype &&
        !c.design.isHadesPrototype &&
        !c.design.isAuroraSignature
    );
    const hyperBossCar = FORMULA_CARS.find((c) => c.design.isHyperPrototype);
    const hadesBossCar = FORMULA_CARS.find((c) => c.design.isHadesPrototype);
    const isStoryCampaign = Boolean(activeCampaign);
    const isStoryFinale = Boolean(activeTrial && activeTrial.chapterNumber === 10);
    const isHardStoryAi = Boolean(
      activeTrial?.hardAi || activeCampaign?.id === 'out-ch1' || activeCampaign?.id === 'out-ch6'
    );
    const isAggressiveBrakingAi = Boolean(
      activeCampaign?.id === 'out-ch1' || activeCampaign?.id === 'out-ch6'
    );
    const powerMult = activeTrial?.powerMultiplier ?? 1.0;
    const steeringPenaltyMult = activeTrial?.steeringMultiplier ?? 1.0;

    const showVisualGhost = settingsRef.current.showHadesGhost !== false;
    const hasStoryGhost = Boolean(
      !activeCampaign &&
        activeTrial &&
        activeTrial.chapterNumber < 10 &&
        hadesBossCar &&
        (showVisualGhost || activeTrial.requireBeatGhostLap)
    );
    const customHelmetShell = helmetConfig ? getHelmetColors(helmetConfig).shell : undefined;
    const racers: RacerState[] = [];
    const totalRacers = 1 + raceConfig.aiCount;

    // Lightweight rear spray geometry/material for High quality wet races ONLY (0 cost on Low/Medium)
    const sprayGeo =
      isHigh && (settingsRef.current.weatherQuality ?? 'High') !== 'Off' && (isWetWeather || isDynamicWeather)
        ? new THREE.ConeGeometry(0.28, 1.85, 6)
        : null;
    if (sprayGeo) {
      sprayGeo.rotateX(-Math.PI / 2);
    }
    const sprayBaseMat =
      isHigh && (settingsRef.current.weatherQuality ?? 'High') !== 'Off' && (isWetWeather || isDynamicWeather)
        ? new THREE.MeshBasicMaterial({
            color: 0xd8e2ee,
            transparent: true,
            opacity: 0.28,
            depthWrite: false,
          })
        : null;

    const contactShadowGeo = new THREE.PlaneGeometry(2.35, 4.95);
    contactShadowGeo.rotateX(-Math.PI / 2);
    const contactShadowMat = new THREE.MeshBasicMaterial({
      map: getCarContactShadowTexture(),
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });

    const spawnRacer = (
      id: string,
      name: string,
      carDef: typeof playerCar,
      isPlayer: boolean,
      gridIndex: number,
      aiFactor: number
    ) => {
      const rig = buildFormulaCar(carDef, {
        castShadow: useCsmShadows,
        liveryOverride: isPlayer && isStoryCampaign ? NR_CHARACTER_PROFILE.livery : undefined,
        helmetColorOverride: isPlayer
          ? isStoryCampaign
            ? NR_CHARACTER_PROFILE.livery?.helmet
            : customHelmetShell
          : undefined,
        carNumberOverride: isPlayer && (isStoryCampaign || carDef.design.isAuroraSignature) ? 27 : undefined,
        cockpitCraneColor: isPlayer ? activeCampaign?.cockpitCraneColor : undefined,
        quality: qualityPreset,
        anisotropy: carAniso,
        driverLabel: isPlayer
          ? isStoryCampaign || carDef.design.isAuroraSignature
            ? 'NR'
            : driverNameRef.current || 'Racer'
          : undefined,
        tyreCompound: isPlayer ? raceConfig.startingTyre ?? 'Medium' : 'Medium',
        liveWheelDashboard: isPlayer,
      });
      const contactBlob = new THREE.Mesh(contactShadowGeo, contactShadowMat);
      contactBlob.position.y = 0.035;
      rig.group.add(contactBlob);
      scene.add(rig.group);

      // Place grid behind start line with consistent 8m physical spacing matching painted slots
      const gridSpacingSamples = Math.max(
        1,
        Math.round((8.0 / builtTrack.totalLength) * totalSamples)
      );
      const backSamples = (gridIndex + 1) * gridSpacingSamples;
      const sIdx = (totalSamples - backSamples) % totalSamples;
      const samplePos = builtTrack.samples[sIdx];
      const tan = builtTrack.tangents[sIdx];
      const norm = builtTrack.normals[sIdx];
      const right = builtTrack.binormals[sIdx];
      const laneOffset = (gridIndex % 2 === 0 ? -1 : 1) * 3.0;

      const pos = samplePos
        .clone()
        .addScaledVector(right, laneOffset)
        .addScaledVector(norm, builtTrack.surfaceOffset + rig.groundOffset + VISUAL_GROUND_CLEARANCE);
      const heading = Math.atan2(tan.x, tan.z);
      const initialPitch = Math.asin(THREE.MathUtils.clamp(tan.y, -0.35, 0.35));
      const initialBank = builtTrack.bankAngles[sIdx] ?? 0;

      rig.group.position.copy(pos);
      applyCarSurfaceOrientation(rig.group, heading, norm);

      let sprayMeshes: THREE.Mesh[] | undefined;
      if (sprayGeo && sprayBaseMat) {
        const sMat = sprayBaseMat.clone();
        const leftSpray = new THREE.Mesh(sprayGeo, sMat);
        leftSpray.position.set(-0.74, 0.38, -2.55);
        leftSpray.visible = false;
        const rightSpray = new THREE.Mesh(sprayGeo, sMat);
        rightSpray.position.set(0.74, 0.38, -2.55);
        rightSpray.visible = false;
        rig.group.add(leftSpray, rightSpray);
        sprayMeshes = [leftSpray, rightSpray];
      }

      racers.push({
        id,
        name,
        carName: carDef.name,
        soundProfile: carDef.soundProfile,
        isPlayer,
        rig,
        pos,
        prevPos: pos.clone(),
        heading,
        prevHeading: heading,
        pitch: initialPitch,
        prevPitch: initialPitch,
        roll: initialBank,
        prevRoll: initialBank,
        speed: 0,
        sampleIdx: sIdx,
        arcLength: builtTrack.arcLengths[sIdx] ?? 0,
        smoothRoadY: pos.y,
        smoothSplineHeading: heading,
        smoothPitch: initialPitch,
        smoothBankRoll: initialBank,
        roadNormal: norm.clone(),
        prevRoadNormal: norm.clone(),
        bodyPitch: 0,
        bodyRoll: 0,
        bodyBounce: 0,
        lap: 1,
        completedLaps: 0,
        maxCheckpoint: 0,
        lapStartMs: 0,
        lapTimesMs: [],
        bestLapMs: null,
        sectorStartMs: 0,
        currentSector: 1,
        penaltyMs: 0,
        resetPenaltyMs: 0,
        finished: false,
        finishTimeMs: 0,
        laneOffset,
        baseLaneOffset: laneOffset,
        aiTargetSpeedFactor: aiFactor,
        aiSteer: 0,
        brakeHeat: 0,
        drsOpenFrac: 0,
        dyn: createInitialCarDynamicState(heading, raceConfig.startingTyre ?? 'Medium'),
        sprayMeshes,
      });
    };

    // Player grid slot & AI placement: Story Ch1 & Ch6 place #1 Hades P1, #27 NR P2; Ch3/Ch4 NR P3
    const playerGridSlot = isStoryCampaign
      ? activeCampaign?.id === 'out-ch1' || activeCampaign?.id === 'out-ch6'
        ? 1
        : 2
      : activeTrial?.startAtBack
        ? raceConfig.aiCount + 1
        : raceConfig.aiCount;

    for (let i = 0; i < raceConfig.aiCount; i++) {
      const isSolidHadesSlot = Boolean((isStoryCampaign || isStoryFinale) && i === 0);
      const aiCar =
        isSolidHadesSlot && hadesBossCar
          ? hadesBossCar
          : isExtreme && !isStoryCampaign && !activeTrial && i === 0 && hyperBossCar && hyperBossCar.id !== playerCar.id
            ? hyperBossCar
            : standardAiPool[i % standardAiPool.length];
      const aiPace = isStoryCampaign
        ? i === 0
          ? activeCampaign?.id === 'out-ch6'
            ? difficultyBase + 0.035
            : difficultyBase + 0.015
          : difficultyBase - 0.018 - i * 0.016
        : isHardStoryAi
          ? difficultyBase + (i === 0 ? 0.065 : -i * 0.014)
          : difficultyBase + (i === 0 ? 0.04 : -i * 0.025);
      const aiSlot = i < playerGridSlot ? i : i + 1;
      spawnRacer(
        `ai-${i}`,
        isSolidHadesSlot ? 'Hades' : `Driver #${aiCar.number}`,
        aiCar,
        false,
        aiSlot,
        aiPace
      );
    }

    spawnRacer(
      'player',
      isStoryCampaign ? NR_CHARACTER_PROFILE.name : driverNameRef.current || 'Racer',
      playerCar,
      true,
      playerGridSlot,
      1
    );

    // Ch 1-9 Hades Ghost Pace Car (translucent, zero collisions, excluded from racers/classification)
    let ghostState: {
      rig: FormulaCarRig;
      arcS: number;
      prevArcS: number;
      totalMeters: number;
      speed: number;
      paceFactor: number;
      lapStartMs: number;
      bestLapMs: number | null;
      expectedLapMs: number;
      pos: THREE.Vector3;
      prevPos: THREE.Vector3;
      heading: number;
      prevHeading: number;
      normal: THREE.Vector3;
      prevNormal: THREE.Vector3;
    } | null = null;
    if (hasStoryGhost && hadesBossCar && activeTrial) {
      const ghostRig = buildFormulaCar(hadesBossCar, {
        castShadow: false,
        ghost: true,
        ghostTrail: showVisualGhost && !isLow && !isMobileScreen,
      });
      ghostRig.group.visible = showVisualGhost;
      scene.add(ghostRig.group);
      const gFrame0 = builtTrack.sampleAtArcLength(0);
      const gHeading0 = Math.atan2(gFrame0.tangent.x, gFrame0.tangent.z);
      const gPos0 = gFrame0.point
        .clone()
        .addScaledVector(
          gFrame0.normal,
          builtTrack.surfaceOffset + ghostRig.groundOffset + VISUAL_GROUND_CLEARANCE
        );
      ghostRig.group.position.copy(gPos0);
      applyCarSurfaceOrientation(ghostRig.group, gHeading0, gFrame0.normal);
      ghostState = {
        rig: ghostRig,
        arcS: 0,
        prevArcS: 0,
        totalMeters: 0,
        speed: 0,
        paceFactor: activeTrial.ghostPaceFactor,
        lapStartMs: 0,
        bestLapMs: null,
        expectedLapMs: 0,
        pos: gPos0,
        prevPos: gPos0.clone(),
        heading: gHeading0,
        prevHeading: gHeading0,
        normal: gFrame0.normal.clone(),
        prevNormal: gFrame0.normal.clone(),
      };
    }

    // Ch4 Kirin Ring: Spawn static wrecked #2 Jun Sato Erebus car off-line near Turn 9 (~92.2% spline)
    let junWreckPos: THREE.Vector3 | null = null;
    if (activeCampaign?.scriptedEvent === 'ch4-kirin-rescue') {
      const junCarDef =
        FORMULA_CARS.find((c) => c.id === 'karakoram-rs9') ?? standardAiPool[1] ?? playerCar;
      const junRig = buildFormulaCar(junCarDef, {
        castShadow: !isLow && !isMobileScreen,
        driverLabel: 'JUN',
        carNumberOverride: 2,
        quality: qualityPreset,
        anisotropy: carAniso,
      });
      const wFrame = builtTrack.sampleAtArcLength(builtTrack.totalLength * 0.922);
      const wLat = -builtTrack.halfWidth * 0.56;
      const wPos = wFrame.point
        .clone()
        .addScaledVector(wFrame.binormal, wLat)
        .addScaledVector(
          wFrame.normal,
          builtTrack.surfaceOffset + junRig.groundOffset + VISUAL_GROUND_CLEARANCE
        );
      junRig.group.position.copy(wPos);
      applyCarSurfaceOrientation(junRig.group, Math.atan2(wFrame.tangent.x, wFrame.tangent.z) - 0.72, wFrame.normal);
      scene.add(junRig.group);
      junWreckPos = wPos;
    }

    // Wind-angled rain streak curtain + clearing rainbow arc (respects weatherQuality & graphicsQuality)
    const weatherQualitySetting = settingsRef.current.weatherQuality ?? (isLow ? 'Off' : 'High');
    const canShowRainStreaks =
      !isLow && weatherQualitySetting !== 'Off' && (isDynamicWeather || initialWeatherPreset.rainIntensity > 0);
    const rainCount = canShowRainStreaks
      ? weatherQualitySetting === 'Low'
        ? 220
        : isHigh
          ? 820
          : 400
      : 0;
    let rainStreaks: THREE.LineSegments | null = null;
    let rainPositions: Float32Array | null = null;
    let rainMat: THREE.LineBasicMaterial | null = null;
    if (rainCount > 0) {
      rainPositions = new Float32Array(rainCount * 6);
      for (let i = 0; i < rainCount; i++) {
        const rx = (Math.random() - 0.5) * 90;
        const ry = Math.random() * 26;
        const rz = (Math.random() - 0.5) * 90;
        const idx6 = i * 6;
        rainPositions[idx6] = rx;
        rainPositions[idx6 + 1] = ry;
        rainPositions[idx6 + 2] = rz;
        rainPositions[idx6 + 3] = rx - 0.08;
        rainPositions[idx6 + 4] = ry - 0.85;
        rainPositions[idx6 + 5] = rz - 0.05;
      }
      const rainGeo = new THREE.BufferGeometry();
      rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
      rainMat = new THREE.LineBasicMaterial({
        color: 0xcbd5e1,
        transparent: true,
        opacity: Math.min(0.65, initialWeatherPreset.rainIntensity * 0.62),
        depthWrite: false,
      });
      rainStreaks = new THREE.LineSegments(rainGeo, rainMat);
      rainStreaks.frustumCulled = false;
      rainStreaks.visible = dynWeather.rainIntensity > 0.02;
      scene.add(rainStreaks);
    }

    let rainbowMesh: THREE.Mesh | null = null;
    let rainbowMat: THREE.MeshBasicMaterial | null = null;
    if (!isLow) {
      const rbGeo = new THREE.RingGeometry(92, 108, 48, 1, 0, Math.PI);
      const posAttr = rbGeo.attributes.position;
      const colors = new Float32Array(posAttr.count * 3);
      const rbPalette = [
        new THREE.Color(0xff4d4d),
        new THREE.Color(0xffa64d),
        new THREE.Color(0xffe14d),
        new THREE.Color(0x4dff88),
        new THREE.Color(0x4db8ff),
        new THREE.Color(0x884dff),
      ];
      for (let i = 0; i < posAttr.count; i++) {
        const vx = posAttr.getX(i);
        const vy = posAttr.getY(i);
        const rad = Math.hypot(vx, vy);
        const t = THREE.MathUtils.clamp((rad - 92) / 16, 0, 1);
        const cIdx = Math.min(rbPalette.length - 1, Math.floor(t * rbPalette.length));
        const c = rbPalette[cIdx];
        colors[i * 3] = c.r;
        colors[i * 3 + 1] = c.g;
        colors[i * 3 + 2] = c.b;
      }
      rbGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      rainbowMat = new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });
      rainbowMesh = new THREE.Mesh(rbGeo, rainbowMat);
      rainbowMesh.frustumCulled = false;
      rainbowMesh.visible = false;
      scene.add(rainbowMesh);
    }

    const playerState = racers.find((r) => r.isPlayer)!;

    const getRaceProgress = (r: RacerState): number => {
      const adjustedSample =
        r.completedLaps === 0 && r.maxCheckpoint === 0 && r.sampleIdx > totalSamples * 0.75
          ? r.sampleIdx - totalSamples
          : r.sampleIdx;
      return (r.completedLaps + 1) * totalSamples + adjustedSample;
    };

    // Real Race Strategy State (Fuel, Tyre Compound & Wear, Pit Stops)
    let fuelPct = 100;
    let tyrePct = 100;
    let activeTyre: TyreCompound = raceConfig.startingTyre ?? 'Medium';
    nextPitTyreRef.current = activeTyre;
    const compoundsUsedSet = new Set<TyreCompound>([activeTyre]);
    let cliffRadioSent = false;
    let wetInterRadioSent = false;
    let punctureRadioSent = false;
    const syncTyreRingColor = (rig: FormulaCarRig, compound: TyreCompound) => {
      const spec = TYRE_COMPOUNDS[compound];
      rig.tyreCompoundRingMats?.forEach((mat) => {
        mat.color.set(spec.color);
      });
      const nrm = getTyreTreadNormalMap(qualityPreset, carAniso, spec.isWetTread);
      rig.tireMats?.forEach((mat) => {
        mat.normalMap = nrm;
        mat.needsUpdate = true;
      });
      const swTex = getTyreSidewallDecalTexture(spec.color, spec.label, qualityPreset, carAniso);
      rig.sidewallMats?.forEach((mat) => {
        mat.map = swTex;
        mat.needsUpdate = true;
      });
    };
    syncTyreRingColor(playerState.rig, activeTyre);
    let isPitting = false;
    let activePitStation: PitStation | null = null;
    let pitTimer = 0;
    const PIT_DURATION_SEC = 2.6;
    let activePitDurationSec = PIT_DURATION_SEC;
    let slowPitStopActive = false;
    let pitStopsDone = 0;
    let pitCooldown = 0;

    // Burn rates scaled to real-length lap times (3.4–6.5 km) so Real Race requires strategic pit stops
    const estLapSec = Math.max(44, trackData.lengthKm * 15.2);
    const baseFuelBurnPerSec = 100 / Math.max(36, raceConfig.laps * estLapSec * 0.65);
    const baseTyreWearPerSec = 100 / Math.max(36, raceConfig.laps * estLapSec * 0.68);
    const pitQuickSamples = Math.max(12, Math.round((80 / builtTrack.totalLength) * totalSamples));
    const pitExitSteps = Math.max(4, Math.round((34 / builtTrack.totalLength) * totalSamples));

    const findNearestPitStation = (): { station: PitStation; dist: number; sampleDelta: number } => {
      let best = builtTrack.pitStations[0];
      let bestDist = Infinity;
      let bestSampleDelta = Infinity;
      builtTrack.pitStations.forEach((st) => {
        const d = playerState.pos.distanceTo(st.pos);
        const rawDelta = Math.abs(playerState.sampleIdx - st.sampleIdx);
        const wrappedDelta = Math.min(rawDelta, totalSamples - rawDelta);
        if (d < bestDist) {
          bestDist = d;
          best = st;
          bestSampleDelta = wrappedDelta;
        }
      });
      return { station: best, dist: bestDist, sampleDelta: bestSampleDelta };
    };

    const resetRacerToTrackSample = (r: RacerState, sIdx: number, speed = 0) => {
      const sPos = builtTrack.samples[sIdx];
      const sTan = builtTrack.tangents[sIdx];
      const sNorm = builtTrack.normals[sIdx];
      const sHeading = Math.atan2(sTan.x, sTan.z);
      const sPitch = Math.asin(THREE.MathUtils.clamp(sTan.y, -0.35, 0.35));
      const sBank = builtTrack.bankAngles[sIdx] ?? 0;

      r.pos
        .copy(sPos)
        .addScaledVector(sNorm, builtTrack.surfaceOffset + r.rig.groundOffset + VISUAL_GROUND_CLEARANCE);
      r.prevPos.copy(r.pos);
      r.heading = sHeading;
      r.prevHeading = sHeading;
      r.pitch = sPitch;
      r.prevPitch = sPitch;
      r.roll = sBank;
      r.prevRoll = sBank;
      r.sampleIdx = sIdx;
      r.arcLength = builtTrack.arcLengths[sIdx] ?? 0;
      r.smoothRoadY = r.pos.y;
      r.smoothSplineHeading = sHeading;
      r.smoothPitch = sPitch;
      r.smoothBankRoll = sBank;
      r.roadNormal.copy(sNorm);
      r.prevRoadNormal.copy(sNorm);
      r.bodyPitch = 0;
      r.bodyRoll = 0;
      r.bodyBounce = 0;
      r.speed = speed;
      r.dyn.speedMs = speed;
      r.dyn.vLat = 0;
      r.dyn.yaw = sHeading;
      r.dyn.yawRate = 0;
      r.dyn.bodyPitch = 0;
      r.dyn.bodyRoll = 0;
      r.dyn.bodyBounce = 0;
    };

    const startPitStop = (station: PitStation) => {
      if (!isRealRace || isPitting || !raceStarted || playerState.finished) return;
      isPitting = true;
      activePitStation = station;
      pitTimer = 0;
      slowPitStopActive = Math.random() < 0.12;
      activePitDurationSec = slowPitStopActive ? 4.4 : PIT_DURATION_SEC;
      if (slowPitStopActive) {
        showRadioLine('ENGINEER', 'Slow stop — rear wheel gun jam!', `slow-stop-${Math.round(simTimeMs)}`);
      }
      const pFrame = builtTrack.sampleAtArcLength(builtTrack.arcLengths[station.sampleIdx] ?? 0);
      playerState.pos.set(
        station.pos.x,
        station.pos.y + builtTrack.surfaceOffset + playerState.rig.groundOffset + VISUAL_GROUND_CLEARANCE,
        station.pos.z
      );
      playerState.prevPos.copy(playerState.pos);
      playerState.heading = station.heading;
      playerState.prevHeading = station.heading;
      playerState.roadNormal.copy(pFrame.normal);
      playerState.prevRoadNormal.copy(pFrame.normal);
      playerState.bodyPitch = 0;
      playerState.bodyRoll = 0;
      playerState.bodyBounce = 0;
      playerState.smoothRoadY = playerState.pos.y;
      playerState.speed = 0;
      soundEngine.playPitWheelGuns();
    };

    let pendingShiftUp = false;
    let pendingShiftDown = false;
    const keys: Record<string, boolean> = {};
    const onKeyDown = (e: KeyboardEvent) => {
      const code = e.code;
      keys[code] = true;

      if (code === 'Escape' || code === 'KeyP') {
        setIsPaused((prev) => !prev);
      } else if (code === 'F3') {
        e.preventDefault();
        setShowTimingDebug((prev) => !prev);
      } else if (code === 'KeyE' && !pausedRef.current) {
        pendingShiftUp = true;
      } else if (code === 'KeyQ' && !pausedRef.current) {
        pendingShiftDown = true;
      } else if (code === 'KeyC') {
        const idx = CAMERA_ORDER.indexOf(cameraModeRef.current);
        const next = CAMERA_ORDER[(idx + 1) % CAMERA_ORDER.length];
        cameraModeRef.current = next;
        onUpdateCameraModeRef.current(next);
      } else if ((code === 'Digit1' && !isPitting) || code === 'Numpad1') {
        cameraModeRef.current = 'Cockpit';
        onUpdateCameraModeRef.current('Cockpit');
      } else if (code === 'KeyB' && isRealRace && !pausedRef.current) {
        const { station, sampleDelta } = findNearestPitStation();
        if (sampleDelta <= pitQuickSamples && pitCooldown <= 0 && (fuelPct < 94 || tyrePct < 94)) {
          startPitStop(station);
        }
      } else if (isPitting && /^Digit[1-7]$/.test(code)) {
        const cIdx = Number(code.slice(5)) - 1;
        if (ALL_TYRE_COMPOUNDS[cIdx]) {
          nextPitTyreRef.current = ALL_TYRE_COMPOUNDS[cIdx];
        }
      } else if (code === 'Digit1') {
        storyStrategyHandlerRef.current?.('undercut');
      } else if (code === 'Digit2') {
        storyStrategyHandlerRef.current?.('overcut');
      } else if (code === 'Space') {
        storyStyxDeployHandlerRef.current?.();
      } else if (code === 'KeyR' && !pausedRef.current && !isPitting) {
        resetRacerToTrackSample(playerState, playerState.sampleIdx, 0);
        camSnapRequested = true;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keys[e.code] = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const onResize = () => {
      if (!container) return;
      syncAppHeightVar();
      const w = container.clientWidth || window.visualViewport?.width || window.innerWidth;
      const h = container.clientHeight || window.visualViewport?.height || window.innerHeight;
      camera.fov = w < h ? 74 : 64;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr) * dynResScale);
      renderer.setSize(w, h);
      if (ultraComposer) {
        ultraComposer.setPixelRatio(renderer.getPixelRatio());
        ultraComposer.setSize(w, h);
      }
      cloudSystem.setSize(w, h);
      if (csm) {
        csm.updateFrustums();
        prevCsmFov = camera.fov;
      }
      if ((isTouchPrimary || w <= 900) && h > w && !resultsReported) {
        setIsPaused(true);
      }
    };
    window.addEventListener('resize', onResize);
    window.visualViewport?.addEventListener('resize', onResize);
    if ((isTouchPrimary || width <= 900) && height > width) {
      setIsPaused(true);
    }

    // Pause race cleanly on visibilitychange (tab switch) or orientationchange (mobile flip)
    const onVisibilityChange = () => {
      if (document.hidden && !resultsReported) {
        setIsPaused(true);
      }
    };
    const onOrientationPause = () => {
      if (!resultsReported) {
        setIsPaused(true);
      }
      onResize();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('orientationchange', onOrientationPause);
    window.screen?.orientation?.addEventListener?.('change', onOrientationPause);

    quickPitTriggerRef.current = () => {
      if (!isRealRace || pausedRef.current || isPitting) return;
      const { station, sampleDelta } = findNearestPitStation();
      if (sampleDelta <= pitQuickSamples && pitCooldown <= 0 && (fuelPct < 94 || tyrePct < 94)) {
        startPitStop(station);
      }
    };

    resetCarTriggerRef.current = () => {
      if (pausedRef.current || isPitting) return;
      const safeResetIdx = playerState.sampleIdx > 0 ? playerState.sampleIdx - 1 : 0;
      resetRacerToTrackSample(playerState, safeResetIdx, 0);
      camSnapRequested = true;
    };

    // Start Sequence Timer (5 red lights -> GO!)
    let raceStarted = false;
    // Player Sector, Last/Best Lap & Delta Trace state (persisted per track + car)
    const TRACE_BINS = 60;
    const initRec = initialLapRecordRef.current;
    let playerLastLapMs: number | null = null;
    let playerSavedBestLapMs: number | null = initRec?.bestLapMs ?? null;
    let playerBestSectorsMs: [number | null, number | null, number | null] = initRec?.bestSectorsMs
      ? [...initRec.bestSectorsMs]
      : [null, null, null];
    let playerBestTraceMs: number[] | null =
      initRec?.sectorTraceMs && initRec.sectorTraceMs.length === TRACE_BINS
        ? [...initRec.sectorTraceMs]
        : null;
    let playerCurrentSectorsMs: [number | null, number | null, number | null] = [null, null, null];
    let playerLastCompletedSectorsMs: [number | null, number | null, number | null] = [null, null, null];
    let overallBestSectorsMs: [number | null, number | null, number | null] = [null, null, null];
    let playerCurrentSector: 1 | 2 | 3 = 1;
    const playerCurrentTraceMs = new Array<number>(TRACE_BINS).fill(0);
    let playerLastTraceBin = -1;
    let simTimeMs = 0;
    let simStepsTotal = 0;
    let realRaceClockMs = 0;
    let raceClockMs = 0;
    let stepPrevClockMs = 0;
    let stepRaceClockMs = 0;
    let countdownElapsed = 0;
    let lastLitCount = 0;
    let lightsOutTriggered = false;

    setResults(null);
    setStoryResult(null);
    setGoBanner(false);
    setCountdownLights(0);

    soundEngine.stopMenuMusic();
    soundEngine.startEngine(playerCar.soundProfile);
    soundEngine.startCrowd();
    soundEngine.updateCrowd(0.55);

    // Physics constants derived from selected car specs + installed upgrades for AI & ghost scaling
    const effectiveSpecs = getUpgradedCarSpecs(playerCar.specs, carUpgrades);
    const maxSpeedMs = Math.min(370 / 3.6, effectiveSpecs.maxSpeedKmh / 3.6);
    const accelRate = 24 + (effectiveSpecs.acceleration / 100) * 16;
    const brakeRate = 38 + (effectiveSpecs.braking / 100) * 20;

    // Precompute curvature-based corner speed envelope across the circuit so AI and Ghost match realistic F1 lap pace
    const aiCornerSpeeds = new Float32Array(totalSamples);
    const aiChordSpansM = [14, 24, 38, 58];
    for (let i = 0; i < totalSamples; i++) {
      let minR = Infinity;
      for (let s = 0; s < aiChordSpansM.length; s++) {
        const spanM = aiChordSpansM[s];
        const k = Math.max(3, Math.round((spanM / builtTrack.totalLength) * totalSamples));
        const a = (i - Math.floor(k / 2) + totalSamples) % totalSamples;
        const b = (i + Math.ceil(k / 2)) % totalSamples;
        const dot = THREE.MathUtils.clamp(
          builtTrack.tangents[a].dot(builtTrack.tangents[b]),
          -1,
          1
        );
        const ang = Math.acos(dot);
        if (ang > 0.022) {
          const chord = builtTrack.samples[a].distanceTo(builtTrack.samples[b]);
          minR = Math.min(minR, chord / (2 * Math.sin(ang / 2)));
        }
      }
      if (minR >= 900) {
        aiCornerSpeeds[i] = maxSpeedMs;
      } else {
        const vLow = Math.sqrt(1.74 * 9.81 * minR);
        const aeroBoost = 1 + Math.min(1.38, (vLow * vLow) / 3300);
        const vCorner = Math.sqrt(1.74 * 9.81 * aeroBoost * minR);
        aiCornerSpeeds[i] = Math.min(maxSpeedMs, Math.max(12.2, vCorner));
      }
    }
    const aiSampleStepM = builtTrack.totalLength / Math.max(1, totalSamples);
    for (let pass = 0; pass < 2; pass++) {
      for (let i = totalSamples - 1; i >= 0; i--) {
        const vNext = aiCornerSpeeds[(i + 1) % totalSamples];
        const vMaxEntry = Math.sqrt(vNext * vNext + 2 * 32 * aiSampleStepM);
        if (aiCornerSpeeds[i] > vMaxEntry) aiCornerSpeeds[i] = vMaxEntry;
      }
    }
    const aiCornerLookSteps = Math.max(
      4,
      Math.round((10 / Math.max(1, builtTrack.totalLength)) * totalSamples)
    );

    if (ghostState) {
      let simArcS = 0;
      let simSpeed = aiCornerSpeeds[0] * ghostState.paceFactor;
      let simTime = 0;
      const gDt = 1 / 120;
      let iters = 0;
      while (simArcS < builtTrack.totalLength && iters < 36000) {
        const gIdx = Math.min(
          totalSamples - 1,
          Math.floor((simArcS / Math.max(1, builtTrack.totalLength)) * totalSamples)
        );
        const gLookIdx = (gIdx + aiCornerLookSteps) % totalSamples;
        const targetSpeed = Math.min(
          370 / 3.6,
          Math.min(aiCornerSpeeds[gIdx], aiCornerSpeeds[gLookIdx]) * ghostState.paceFactor
        );
        if (simSpeed < targetSpeed) {
          const speedFrac = Math.max(0, simSpeed) / Math.max(1, maxSpeedMs);
          const effAccel = accelRate * Math.max(0.45, 1 - 0.34 * speedFrac * speedFrac);
          simSpeed = Math.min(targetSpeed, simSpeed + effAccel * gDt);
        } else {
          simSpeed = Math.max(targetSpeed, simSpeed - brakeRate * 0.72 * gDt);
        }
        simArcS += Math.max(5, simSpeed) * gDt;
        simTime += gDt;
        iters++;
      }
      ghostState.expectedLapMs = Math.round(simTime * 1000);
      ghostState.bestLapMs = ghostState.expectedLapMs;
    }
    let resultsReported = false;
    let lastGear = 'N';
    let crowdBoostTimer = 0;
    let prevPlayerPosRank = totalRacers;

    const findClosestSample = (pos: THREE.Vector3, hintIdx: number): number => {
      let bestIdx = hintIdx;
      let bestDistSq = Infinity;
      // Meter-scaled tight local window keeps spline tracking locked without cross-branch jumps
      for (let offset = -sampleSearchRadius; offset <= sampleSearchRadius; offset++) {
        const idx = (hintIdx + offset + totalSamples) % totalSamples;
        const s = builtTrack.samples[idx];
        const dx = pos.x - s.x;
        const dz = pos.z - s.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = idx;
        }
      }
      return bestIdx;
    };

    const projectRacerOnSpline = (r: RacerState, hintIdx: number) => {
      const i0 = findClosestSample(r.pos, hintIdx);
      const s0 = builtTrack.samples[i0];
      const tan0 = builtTrack.tangents[i0];
      const dx = r.pos.x - s0.x;
      const dz = r.pos.z - s0.z;
      const proj = dx * tan0.x + dz * tan0.z;

      let arcS = builtTrack.arcLengths[i0] + proj;
      arcS = ((arcS % builtTrack.totalLength) + builtTrack.totalLength) % builtTrack.totalLength;
      const frame = builtTrack.sampleAtArcLength(arcS);
      return { i0, arcS, frame };
    };

    const smoothCamPos = new THREE.Vector3();
    const smoothCamLook = new THREE.Vector3();
    let smoothCamHeading = playerState.heading;
    let smoothLookHeading = playerState.heading;
    let camInitialized = false;
    let camSnapRequested = false;

    // Soft billboard tyre smoke/dust/spray particle system (pooled before shader compile!)
    const smokeSystem = createSoftSmokeSystem(scene, qualityPreset, sunColor);

    // Attach Cascaded Shadow Maps & EffectComposer (Subtle Bloom + Speed Motion Blur + Filmic Output on High/Ultra)
    if (csm) {
      const patchedMaterials = new Set<THREE.Material>();
      scene.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => {
          if (m instanceof THREE.MeshStandardMaterial && !patchedMaterials.has(m)) {
            patchedMaterials.add(m);
            setupCsmMaterialSafely(csm!, m);
          }
        });
      });
    }

    if ((isHigh || isUltraMonza) && !isMobileScreen) {
      const curPr = renderer.getPixelRatio();
      const rt = new THREE.WebGLRenderTarget(
        Math.max(1, Math.round(width * curPr)),
        Math.max(1, Math.round(height * curPr)),
        {
          type: THREE.HalfFloatType,
          samples: renderer.capabilities.isWebGL2 ? (isUltraMonza ? 4 : 2) : 0,
        }
      );
      ultraComposer = new EffectComposer(renderer, rt);
      ultraComposer.setPixelRatio(curPr);
      ultraComposer.setSize(width, height);
      ultraComposer.addPass(new RenderPass(scene, camera));

      if (isUltraMonza && qualityPreset === 'Ultra') {
        gtaoPass = new GTAOPass(scene, camera, width, height);
        gtaoPass.output = GTAOPass.OUTPUT.Default;
        gtaoPass.blendIntensity = 0.42;
        gtaoPass.updateGtaoMaterial({
          radius: 0.42,
          distanceExponent: 1.5,
          thickness: 1.0,
          scale: 1.0,
          samples: 6,
          distanceFallOff: 0.85,
        });
        ultraComposer.addPass(gtaoPass);
      }

      bloomPass = new UnrealBloomPass(
        new THREE.Vector2(width, height),
        isUltraMonza ? 0.16 : 0.14,
        0.38,
        0.9
      );
      const bloomUniforms = bloomPass.highPassUniforms as Record<string, THREE.IUniform | undefined>;
      if (bloomUniforms.smoothWidth) bloomUniforms.smoothWidth.value = 0.06;
      ultraComposer.addPass(bloomPass);

      if (!isNightScene && !isWetWeather) {
        godRaysPass = new HalfResGodRaysPass(
          Math.max(1, Math.round(width * curPr)),
          Math.max(1, Math.round(height * curPr))
        );
        godRaysPass.sunColor.setHex(sunColor);
        ultraComposer.addPass(godRaysPass);
      }

      motionBlurPass = new ShaderPass(RadialMotionBlurShader);
      ultraComposer.addPass(motionBlurPass);

      if (!isWetWeather && !isNightScene && (timeOfDay === 'Morning' || timeOfDay === 'Afternoon')) {
        heatHazePass = new ShaderPass(HeatHazeShader);
        heatHazePass.uniforms.uAsphaltHeat.value =
          biome === 'desert' ? 1.0 : timeOfDay === 'Afternoon' ? 0.85 : 0.45;
        ultraComposer.addPass(heatHazePass);
      }

      outputPass = new OutputPass();
      ultraComposer.addPass(outputPass);
    }

    // Pre-align initial camera, shadows & compile ALL shaders/textures before countdown ends
    {
      const fwdX = Math.sin(playerState.heading);
      const fwdZ = Math.cos(playerState.heading);
      const mode = cameraModeRef.current;
      const dist = mode === 'Far Chase' ? 10.5 : mode === 'TV Pod' ? 3.1 : 6.8;
      const heightOffset = mode === 'Far Chase' ? 3.8 : mode === 'TV Pod' ? 1.55 : 2.35;
      smoothCamPos.set(
        playerState.pos.x - fwdX * dist,
        playerState.pos.y + heightOffset,
        playerState.pos.z - fwdZ * dist
      );
      smoothCamLook.set(
        playerState.pos.x + fwdX * 9,
        playerState.pos.y + 0.75,
        playerState.pos.z + fwdZ * 9
      );
      camera.position.copy(smoothCamPos);
      camera.lookAt(smoothCamLook);
      camera.updateMatrixWorld();
      camInitialized = true;
      if (csm) {
        csm.updateFrustums();
        csm.update();
      } else if (sun.castShadow) {
        sun.position.copy(playerState.pos).add(sunOffset);
        sun.target.position.copy(playerState.pos);
        sun.target.updateMatrixWorld();
      }
      renderer.compile(scene, camera);
      if (motionBlurPass) {
        const speedKmhBlur = Math.abs(playerState.speed) * 3.6;
        const blurT = THREE.MathUtils.clamp((speedKmhBlur - 135) / 215, 0, 1);
        motionBlurPass.uniforms.uBlurAmount.value =
          !pausedRef.current && raceStarted ? blurT * blurT * 0.0085 : 0.0;
      }
      renderer.info.reset();
      if (ultraComposer) {
        ultraComposer.render();
      } else {
        renderer.render(scene, camera);
      }
    }

    const FIXED_DT = 1 / 120;
    const FIXED_DT_MS = FIXED_DT * 1000;
    let physicsAccumulator = 0;
    let animId = 0;
    let effectDisposed = false;
    let lastFrame = performance.now();
    let lastHudSync = 0;
    let goBannerTimeout: number | null = null;
    let radioTimeout: number | null = null;
    const firedRadioKeys = new Set<string>();
    setRadioToast(null);

    const showRadioLine = (speaker: StorySpeaker, text: string, keyId?: string) => {
      if (!text) return;
      if (keyId && firedRadioKeys.has(keyId)) return;
      if (keyId) firedRadioKeys.add(keyId);
      setRadioToast({ speaker, text, key: Date.now() });
      if (radioTimeout !== null) window.clearTimeout(radioTimeout);
      radioTimeout = window.setTimeout(() => {
        setRadioToast(null);
      }, 3400);
    };

    const fireCampaignRadio = (slot: 'start' | 'teoMid' | 'vexMid' | 'finalLap') => {
      const camp = storyChapterRef.current;
      if (!camp?.radioLines) return;
      const speaker: StorySpeaker = slot === 'vexMid' ? 'VEX' : 'TEO';
      const line = camp.radioLines[slot];
      if (line) {
        showRadioLine(speaker, line, slot);
      }
    };

    // Scripted Story Event State (Out of the Underworld Ch1, Ch3, Ch4, Ch6)
    let playerLedAnyLap = false;
    let ch3CrashTriggered = false;
    let ch3CrashTimer = 0;
    let ch4PromptTriggered = false;
    let ch4HoldStopActive = false;
    let ch4HoldStopProgress = 0;
    let ch4RescuedJun = false;
    let ch4RescuedNotice = false;
    let ch6StrategyPromptShown = false;
    let ch6StrategyChosen: 'undercut' | 'overcut' | null = null;
    let ch6ErsFaultTriggered = false;
    let ch6ErsChargesRemaining = 1;
    let ch6ErsActiveBoostTimer = 0;
    let ch6StyxPhase: 'none' | 'outside' | 'deploy' = 'none';
    let ch6StyxTriggered = false;
    let ch6StyxResolved = false;
    let ch6StyxOutsideProgress = 0;
    let ch6StyxDeployWindow = 0;
    let ch6StyxPassWin = false;
    let activeTimeScale = 1.0;

    setStoryEventUi({
      ch4HoldStopActive: false,
      ch4HoldStopProgress: 0,
      ch4RescuedNotice: false,
      ch6StrategyChoiceVisible: false,
      ch6StrategyChosen: null,
      ch6ErsFaultActive: false,
      ch6ErsChargesRemaining: 1,
      ch6StyxPhase: 'none',
      ch6StyxOutsideProgress: 0,
    });

    storyStrategyHandlerRef.current = (choice) => {
      if (!ch6StrategyPromptShown || ch6StrategyChosen !== null) return;
      ch6StrategyChosen = choice;
      if (choice === 'undercut') {
        activeTyre = 'Soft';
        tyrePct = 100;
        syncTyreRingColor(playerState.rig, 'Soft');
        showRadioLine('TEO', 'Box complete, fresh Softs. Push on the out-lap!', 'ch6-strat');
      } else {
        showRadioLine('TEO', 'Stay out, track position is ours. Save the tyres.', 'ch6-strat');
      }
      setStoryEventUi((prev) => ({
        ...prev,
        ch6StrategyChoiceVisible: false,
        ch6StrategyChosen: choice,
      }));
    };

    storyStyxDeployHandlerRef.current = () => {
      if (ch6StyxPhase !== 'deploy') return;
      ch6StyxPhase = 'none';
      ch6StyxResolved = true;
      activeTimeScale = 1.0;
      if (ch6ErsChargesRemaining > 0) {
        ch6ErsChargesRemaining = 0;
        ch6ErsActiveBoostTimer = 3.2;
        ch6StyxPassWin = true;
        soundEngine.playStorySting('photo-finish');
        showRadioLine('NR', 'Now.', 'ch6-styx-deploy');
      }
      setStoryEventUi((prev) => ({
        ...prev,
        ch6StyxPhase: 'none',
        ch6ErsChargesRemaining,
      }));
    };
    const nearStartThreshold = Math.max(
      14,
      Math.round((80 / builtTrack.totalLength) * totalSamples)
    );
    const aiLookAheadSteps = Math.max(
      8,
      Math.round((22 / builtTrack.totalLength) * totalSamples)
    );
    const renderPos = new THREE.Vector3();
    const renderNormal = new THREE.Vector3();

    // Pooled Zero-Allocation Smoke & Bottoming Spark Particle Bursts (never marks the road)
    const fxCount = isLow ? 20 : isHigh ? 56 : 36;
    const fxPositions = new Float32Array(fxCount * 3);
    const fxColors = new Float32Array(fxCount * 3);
    const fxVelocities = new Float32Array(fxCount * 3);
    const fxLife = new Float32Array(fxCount);
    const fxGeo = new THREE.BufferGeometry();
    fxGeo.setAttribute('position', new THREE.BufferAttribute(fxPositions, 3));
    fxGeo.setAttribute('color', new THREE.BufferAttribute(fxColors, 3));
    const fxMat = new THREE.PointsMaterial({
      size: 0.42,
      vertexColors: true,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    const fxPoints = new THREE.Points(fxGeo, fxMat);
    fxPoints.frustumCulled = false;
    scene.add(fxPoints);
    let fxCursor = 0;

    // High-Quality Soft Feathered Exhaust Heat Shimmer Sprite
    let shimmerMesh: THREE.Mesh | null = null;
    if (isHigh) {
      const shCanvas = document.createElement('canvas');
      shCanvas.width = 64;
      shCanvas.height = 128;
      const shCtx = shCanvas.getContext('2d');
      if (shCtx) {
        const g = shCtx.createRadialGradient(32, 48, 2, 32, 64, 52);
        g.addColorStop(0, 'rgba(255, 220, 185, 0.55)');
        g.addColorStop(0.5, 'rgba(255, 255, 255, 0.22)');
        g.addColorStop(1, 'rgba(255, 255, 255, 0)');
        shCtx.fillStyle = g;
        shCtx.fillRect(0, 0, 64, 128);
      }
      const shTex = new THREE.CanvasTexture(shCanvas);
      const shMat = new THREE.MeshBasicMaterial({
        map: shTex,
        transparent: true,
        opacity: 0.14,
        depthWrite: false,
      });
      shimmerMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 1.35), shMat);
      shimmerMesh.rotation.x = -Math.PI / 2;
      shimmerMesh.position.set(0, 0.44, 2.75);
      playerState.rig.bodyPivot.add(shimmerMesh);
    }

    const baseCameraFov = isPortrait ? 74 : 64;
    let activeCamNear = 0.15;

    // Cockpit wing mirror render targets (disabled on Low quality; lower-res in rain for smooth FPS)
    const wetMirrorScale =
      isWetWeather || isDynamicWeather
        ? weatherQualitySetting === 'Low'
          ? 0.5
          : 0.65
        : 1.0;
    const mirrorW = Math.round((isHigh ? 256 : 192) * wetMirrorScale);
    const mirrorH = Math.round((isHigh ? 128 : 96) * wetMirrorScale);
    const mirrorLeftTarget = !isLow
      ? new THREE.WebGLRenderTarget(mirrorW, mirrorH, { depthBuffer: true, stencilBuffer: false })
      : null;
    const mirrorRightTarget = !isLow
      ? new THREE.WebGLRenderTarget(mirrorW, mirrorH, { depthBuffer: true, stencilBuffer: false })
      : null;
    const mirrorLeftMat = mirrorLeftTarget
      ? new THREE.MeshBasicMaterial({ map: mirrorLeftTarget.texture })
      : null;
    const mirrorRightMat = mirrorRightTarget
      ? new THREE.MeshBasicMaterial({ map: mirrorRightTarget.texture })
      : null;
    const mirrorLeftCam = new THREE.PerspectiveCamera(56, mirrorW / mirrorH, 0.25, 320);
    const mirrorRightCam = new THREE.PerspectiveCamera(56, mirrorW / mirrorH, 0.25, 320);

    // Pre-allocated cockpit & mirror math temporaries (zero frame allocations)
    const _cockpitEyeLocal = new THREE.Vector3();
    const _cockpitLookLocal = new THREE.Vector3();
    const _cockpitUpLocal = new THREE.Vector3();
    const _cockpitEyeWorld = new THREE.Vector3();
    const _cockpitLookWorld = new THREE.Vector3();
    const _cockpitUpWorld = new THREE.Vector3();
    const _mirrorPosLocal = new THREE.Vector3();
    const _mirrorLookLocal = new THREE.Vector3();
    const _mirrorPosWorld = new THREE.Vector3();
    const _mirrorLookWorld = new THREE.Vector3();
    const _mirrorUpWorld = new THREE.Vector3();

    let cockpitHeadX = 0;
    let cockpitHeadY = 0;
    let cockpitHeadZ = 0;
    let cockpitHeadRoll = 0;
    let cockpitLookYaw = 0;
    let cockpitPrevSpeed = 0;
    let cockpitPrevSteer = 0;
    let lastMirrorUpdateMs = 0;
    let nextMirrorSide: 0 | 1 = 0;
    let lastWheelDashUpdateMs = 0;
    let lastKnownDeltaMs: number | null = null;
    let lastKnownPlayerPos = 1;
    let touchLookYawOffset = 0;
    let activeTouchLookId: number | null = null;
    let activeTouchLookStartX = 0;

    const onCockpitTouchStart = (e: TouchEvent) => {
      if (cameraModeRef.current !== 'Cockpit' || activeTouchLookId !== null) return;
      const t = e.changedTouches[0];
      if (!t) return;
      // Only middle/upper half of screen drags look-around so bottom steering controls remain unaffected
      if (t.clientY < window.innerHeight * 0.55) {
        activeTouchLookId = t.identifier;
        activeTouchLookStartX = t.clientX;
      }
    };
    const onCockpitTouchMove = (e: TouchEvent) => {
      if (activeTouchLookId === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === activeTouchLookId) {
          const dx = t.clientX - activeTouchLookStartX;
          touchLookYawOffset = THREE.MathUtils.clamp(-dx * 0.006, -0.95, 0.95);
        }
      }
    };
    const onCockpitTouchEnd = (e: TouchEvent) => {
      if (activeTouchLookId === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === activeTouchLookId) {
          activeTouchLookId = null;
          touchLookYawOffset = 0;
        }
      }
    };
    renderer.domElement.addEventListener('touchstart', onCockpitTouchStart, { passive: true });
    renderer.domElement.addEventListener('touchmove', onCockpitTouchMove, { passive: true });
    renderer.domElement.addEventListener('touchend', onCockpitTouchEnd, { passive: true });
    renderer.domElement.addEventListener('touchcancel', onCockpitTouchEnd, { passive: true });
    let lastHapticMs = 0;
    const pulseTouchHaptic = (ms: number) => {
      if (!settingsRef.current.touchHaptics) return;
      const tNow = performance.now();
      if (tNow - lastHapticMs < 140) return;
      lastHapticMs = tNow;
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate(ms);
        }
      } catch {
        // Ignore blocked vibrate
      }
    };

    // Rolling FPS Watchdog: lowers quality if average FPS stays below 40 for 3+ consecutive seconds
    let activeWatchdogQuality: GraphicsQuality = settingsRef.current.graphicsQuality;
    let fpsFrames = 0;
    let fpsWindowSec = 0;
    let lowFpsStreakSec = 0;

    const updateStartLights = (litCount: number) => {
      builtTrack.startLights.forEach((bulb, idx) => {
        const mat = bulb.material as THREE.MeshStandardMaterial;
        if (idx < litCount) {
          mat.color.setHex(0xff1e1e);
          mat.emissive.setHex(0xe10600);
          mat.emissiveIntensity = 3.0;
        } else {
          mat.color.setHex(0x2a0808);
          mat.emissive.setHex(0x000000);
          mat.emissiveIntensity = 0;
        }
      });
    };

    const readGamepad = createRacingGamepadReader();

    const stepPhysics = (
      dt: number,
      throttle: number,
      brake: number,
      steerInput: number,
      drsBoost: number,
      padConnected: boolean
    ) => {
      if (!raceStarted) return;
      simTimeMs += dt * 1000;
      stepDynamicWeather(dynWeather, isDynamicWeather, dt);
      const getSectionIdx = (sampleIdx: number) =>
        Math.min(
          WET_SECTIONS - 1,
          Math.max(0, Math.floor((sampleIdx / Math.max(1, totalSamples)) * WET_SECTIONS))
        );
      const rainRise = dynWeather.rainIntensity * 0.028 * dt;
      const dryFall = Math.max(0, 1 - dynWeather.rainIntensity * 1.4) * 0.008 * dt;
      for (let s = 0; s < WET_SECTIONS; s++) {
        sectionWetness[s] = THREE.MathUtils.clamp(sectionWetness[s] + rainRise - dryFall, 0, 1);
      }
      if (dynWeather.rainIntensity < 0.15) {
        for (let rIdx = 0; rIdx < racers.length; rIdx++) {
          const sec = getSectionIdx(racers[rIdx].sampleIdx);
          sectionWetness[sec] = Math.max(0, sectionWetness[sec] - 0.0045 * dt);
        }
      }

      if (pitCooldown > 0) pitCooldown = Math.max(0, pitCooldown - dt);
      if (crowdBoostTimer > 0) crowdBoostTimer = Math.max(0, crowdBoostTimer - dt);

      // Handle active Pit Stop sequence in Real Race
      if (isPitting && activePitStation) {
        pitTimer += dt;
        fuelPct = Math.min(100, (pitTimer / activePitDurationSec) * 100);
        playerState.speed = 0;
        if (pitTimer >= activePitDurationSec) {
          isPitting = false;
          slowPitStopActive = false;
          fuelPct = 100;
          tyrePct = 100;
          playerState.dyn.wheelWearPct = [100, 100, 100, 100];
          playerState.dyn.wheelFlatSpot = [0, 0, 0, 0];
          playerState.dyn.punctureWheel = null;
          playerState.dyn.tyreCliffActive = false;
          activeTyre = nextPitTyreRef.current;
          compoundsUsedSet.add(activeTyre);
          cliffRadioSent = false;
          wetInterRadioSent = false;
          punctureRadioSent = false;
          syncTyreRingColor(playerState.rig, activeTyre);
          pitStopsDone += 1;
          pitCooldown = 5.5;
          crowdBoostTimer = 1.8;
          // Release smoothly onto track right ahead of this pit station
          const exitIdx = (activePitStation.sampleIdx + pitExitSteps) % totalSamples;
          resetRacerToTrackSample(playerState, exitIdx, 24);
          camSnapRequested = true;
          activePitStation = null;
          soundEngine.playPitComplete();
        }
      } else {
        // Full Pacejka-lite Tyre, Weight Transfer, Aero/DRS/Slipstream & Surface Dynamics
        const compound = TYRE_COMPOUNDS[activeTyre];
        const curProj = projectRacerOnSpline(playerState, playerState.sampleIdx);
        const curFrame = curProj.frame;
        const curDx = playerState.pos.x - curFrame.point.x;
        const curDz = playerState.pos.z - curFrame.point.z;
        const curLat = curDx * curFrame.binormal.x + curDz * curFrame.binormal.z;
        const nearestPit = isRealRace ? findNearestPitStation() : null;
        const insidePitApron = nearestPit !== null && nearestPit.dist < 14.5;

        const rawSurface = builtTrack.classifySurface(playerState.sampleIdx, curLat);
        const surface = insidePitApron ? 'runoff' : rawSurface;
        const playerSectionWetness = sectionWetness[getSectionIdx(playerState.sampleIdx)];
        const puddleFactor =
          playerSectionWetness > 0.22
            ? builtTrack.getPuddleFactor(playerState.pos.x, playerState.pos.z) *
              Math.min(1.25, playerSectionWetness * 1.15)
            : 0;

        // Check slipstream within 15m & spray wake within 24m behind any ahead car
        let hasSlipstream = false;
        let inSprayWake = false;
        const fwdXNow = Math.sin(playerState.heading);
        const fwdZNow = Math.cos(playerState.heading);
        const isRainingNow = dynWeather.rainIntensity > 0.12 || playerSectionWetness > 0.25;
        for (let i = 0; i < racers.length; i++) {
          const other = racers[i];
          if (other.isPlayer) continue;
          const rx = other.pos.x - playerState.pos.x;
          const rz = other.pos.z - playerState.pos.z;
          const along = rx * fwdXNow + rz * fwdZNow;
          const latSep = Math.abs(rx * fwdZNow - rz * fwdXNow);
          if (along > 2.5 && along <= 15.0 && latSep < 3.0) {
            hasSlipstream = true;
          }
          if (isRainingNow && along > 2.5 && along <= 24.0 && latSep < 3.3 && Math.abs(other.speed) > 22) {
            inSprayWake = true;
          }
        }

        const outOfFuel = isRealRace && fuelPct <= 0.1;
        const dyn = playerState.dyn;
        dyn.fuelPct = fuelPct;
        dyn.tyrePct = tyrePct;
        dyn.tyreCompound = activeTyre;

        stepCarDynamics(
          dyn,
          {
            throttle,
            brake,
            steerInput,
            drs: drsBoost > 0,
            gearUpPressed: pendingShiftUp,
            gearDownPressed: pendingShiftDown,
          },
          {
            surface,
            isWet: playerSectionWetness > 0.18 || dynWeather.rainIntensity > 0.12,
            wetness: playerSectionWetness,
            puddleFactor,
            hasSlipstream,
            inSprayWake,
            powerMultiplier: powerMult,
            steeringMultiplier: steeringPenaltyMult,
            gripMultiplier: 1.0,
            applyRealRaceWear: isRealRace,
            speedCapMs: outOfFuel ? 32 : undefined,
          },
          playerCar.specs,
          playerCar.physics,
          carUpgrades,
          {
            handlingPreset: settingsRef.current.handlingPreset ?? 'Normal',
            transmissionMode: settingsRef.current.transmissionMode ?? 'Automatic',
            absEnabled: settingsRef.current.absEnabled !== false,
            brakeBiasPct: settingsRef.current.brakeBias ?? Math.round(playerCar.physics.defaultBrakeBias * 100),
            steeringSensitivity: settingsRef.current.steeringSensitivity ?? 100,
          },
          dt
        );
        pendingShiftUp = false;
        pendingShiftDown = false;

        playerState.heading = dyn.yaw;
        playerState.speed = dyn.speedMs;
        playerState.bodyRoll = dyn.bodyRoll;
        playerState.bodyPitch = dyn.bodyPitch;
        playerState.bodyBounce = dyn.bodyBounce;

        const targetPlayerHeat =
          brake > 0.08 && Math.abs(playerState.speed) > 8
            ? THREE.MathUtils.clamp(brake * (Math.abs(playerState.speed) / 38), 0, 1)
            : 0;
        if (targetPlayerHeat > playerState.brakeHeat) {
          playerState.brakeHeat += (targetPlayerHeat - playerState.brakeHeat) * (1 - Math.exp(-12 * dt));
        } else {
          playerState.brakeHeat *= Math.exp(-2.8 * dt);
        }
        const targetPlayerDrs = drsBoost > 0 && Math.abs(playerState.speed) > 15 ? 1 : 0;
        playerState.drsOpenFrac += (targetPlayerDrs - playerState.drsOpenFrac) * (1 - Math.exp(-14 * dt));

        const wVel = getWorldVelocity(dyn);
        playerState.pos.x += wVel.vx * dt;
        playerState.pos.z += wVel.vz * dt;

        // Sample spline height, heading & banking at continuous arc-length position
        const proj = projectRacerOnSpline(playerState, playerState.sampleIdx);
        const frame = proj.frame;
        const dx = playerState.pos.x - frame.point.x;
        const dz = playerState.pos.z - frame.point.z;
        const lateralSigned = dx * frame.binormal.x + dz * frame.binormal.z;
        const distFromCenter = Math.hypot(dx, dz);

        const splineTanHeading = Math.atan2(frame.tangent.x, frame.tangent.z);
        const splineHeadingAlpha = 1 - Math.exp(-22 * dt);
        playerState.smoothSplineHeading +=
          wrapAngleDiff(splineTanHeading, playerState.smoothSplineHeading) * splineHeadingAlpha;

        const offTrack = (surface === 'gravel' || surface === 'grass') && !insidePitApron;
        if (dyn.kerbIntensity > 0.35 || offTrack) {
          if (padConnected && Math.abs(playerState.speed) > 18) {
            triggerGamepadRumble(65, 0.18, 0.24);
          }
          if (showTouchControls && Math.abs(playerState.speed) > 20) {
            pulseTouchHaptic(12);
          }
        }

        // Non-sticky barrier wall boundary slide
        const barrierSide: 1 | -1 = lateralSigned >= 0 ? 1 : -1;
        const barrierLimit = builtTrack.getBarrierLimit(playerState.sampleIdx, barrierSide);
        const maxLateral =
          barrierLimit !== null ? Math.max(builtTrack.halfWidth + 1.0, barrierLimit - 0.95) : Infinity;
        if (distFromCenter > maxLateral) {
          const pushRatio = maxLateral / distFromCenter;
          playerState.pos.x = frame.point.x + dx * pushRatio;
          playerState.pos.z = frame.point.z + dz * pushRatio;
          dyn.speedMs *= Math.exp(-3.2 * dt);
          dyn.vLat *= Math.exp(-8.0 * dt);
          dyn.yawRate *= Math.exp(-10.0 * dt);
          playerState.speed = dyn.speedMs;
          if (padConnected) {
            triggerGamepadRumble(130, 0.35, 0.65);
          }
          if (showTouchControls) {
            pulseTouchHaptic(22);
          }

          const fwdDot =
            Math.sin(playerState.heading) * frame.tangent.x +
            Math.cos(playerState.heading) * frame.tangent.z;
          const targetWallHeading =
            fwdDot >= 0
              ? playerState.smoothSplineHeading
              : playerState.smoothSplineHeading + Math.PI;
          dyn.yaw += wrapAngleDiff(targetWallHeading, dyn.yaw) * (1 - Math.exp(-14 * dt));
          playerState.heading = dyn.yaw;
        }

        // Exact road surface elevation at car's lateral offset + normalized car groundOffset
        const targetRoadY = computeRoadSurfaceY(
          frame,
          lateralSigned,
          builtTrack.surfaceOffset,
          playerState.rig.groundOffset
        );
        const heightDamp = 1 - Math.exp(-85 * dt);
        playerState.smoothRoadY += (targetRoadY - playerState.smoothRoadY) * heightDamp;
        playerState.pos.y = playerState.smoothRoadY;

        // Align chassis base frame directly to exact road surface normal (all 4 tyres stay grounded)
        const normalDamp = 1 - Math.exp(-42 * dt);
        playerState.roadNormal.lerp(frame.normal, normalDamp).normalize();

        // Real Race fuel burn & tyre degradation
        if (isRealRace && !playerState.finished) {
          const speedNormLocal = Math.min(1, Math.abs(playerState.speed) / maxSpeedMs);
          const fuelMult =
            (0.35 + throttle * 0.85 + drsBoost * 0.35) * (0.4 + speedNormLocal * 0.6);
          fuelPct = Math.max(0, fuelPct - baseFuelBurnPerSec * fuelMult * dt);

          const cornerStress =
            Math.abs(steerInput) * 0.65 + (offTrack ? 1.1 : 0) + brake * 0.45 + dyn.smokeStrength * 0.6;
          const wetTrackNow = playerSectionWetness > 0.24 || dynWeather.rainIntensity > 0.18;
          const mismatchWear = !wetTrackNow && compound.isWetTread ? 2.4 : 1.0;
          const blisterWear = dyn.tyreBlistering ? 1.55 : 1.0;
          const tyreMult = compound.wearMult * mismatchWear * blisterWear * (0.45 + speedNormLocal * 0.65 + cornerStress);
          const latBias = THREE.MathUtils.clamp(dyn.lastAy / 24, -0.25, 0.25);
          for (let w = 0; w < 4; w++) {
            const sideBias = w % 2 === 0 ? 1 - latBias : 1 + latBias;
            const axleBias = w < 2 ? 1 + brake * 0.25 : 1 + throttle * 0.25;
            dyn.wheelWearPct[w] = Math.max(
              0,
              dyn.wheelWearPct[w] - baseTyreWearPerSec * tyreMult * sideBias * axleBias * dt
            );
          }
          tyrePct = Math.min(...dyn.wheelWearPct);

          // Engineer radio pit calls
          if (dyn.punctureWheel !== null && !punctureRadioSent) {
            punctureRadioSent = true;
            showRadioLine('ENGINEER', 'Puncture! Box immediately!', `puncture-${Math.round(simTimeMs)}`);
          } else if (dyn.tyreCliffActive && !cliffRadioSent) {
            cliffRadioSent = true;
            showRadioLine('ENGINEER', 'Tyres past the cliff — box this lap.', `cliff-${Math.round(simTimeMs)}`);
          } else if (wetTrackNow && !compound.isWetTread && !wetInterRadioSent && simTimeMs > 4000) {
            wetInterRadioSent = true;
            showRadioLine('ENGINEER', 'Track is wet — box for Inters or Wets.', `wet-inter-${Math.round(simTimeMs)}`);
          }

          // Auto-enter pit stop if driving slowly directly into ANY of the 7 Pit Box Zones
          if (pitCooldown <= 0 && (fuelPct < 94 || tyrePct < 94) && nearestPit) {
            if (nearestPit.dist < 3.4 && Math.abs(playerState.speed) < 28) {
              startPitStop(nearestPit.station);
            }
          }
        }
      }

      // AI Physics (meter-scaled corner look-ahead + spline height interpolation + Hard Story defense)
      const pFrameNow = isHardStoryAi ? builtTrack.samples[playerState.sampleIdx] : null;
      const pBinormNow = isHardStoryAi ? builtTrack.binormals[playerState.sampleIdx] : null;
      const playerLatNow =
        pFrameNow && pBinormNow
          ? (playerState.pos.x - pFrameNow.x) * pBinormNow.x +
            (playerState.pos.z - pFrameNow.z) * pBinormNow.z
          : 0;
      const playerProgNow = isHardStoryAi ? getRaceProgress(playerState) : 0;
      const defendSampleWindow = Math.max(8, Math.round((26 / builtTrack.totalLength) * totalSamples));

      racers.forEach((r) => {
        if (r.isPlayer) return;

        if (isHardStoryAi) {
          const progDelta = getRaceProgress(r) - playerProgNow;
          const desiredLane =
            progDelta > 1 && progDelta < defendSampleWindow
              ? THREE.MathUtils.clamp(playerLatNow, -2.6, 2.6)
              : r.baseLaneOffset;
          r.laneOffset += (desiredLane - r.laneOffset) * (1 - Math.exp(-3.2 * dt));
        }

        const targetIdx = (r.sampleIdx + aiLookAheadSteps) % totalSamples;
        const targetBase = builtTrack.samples[targetIdx];
        const rightVec = builtTrack.binormals[targetIdx];
        const targetPtX = targetBase.x + rightVec.x * r.laneOffset;
        const targetPtZ = targetBase.z + rightVec.z * r.laneOffset;

        const cornerIdx = (r.sampleIdx + aiCornerLookSteps) % totalSamples;
        const aggressiveAi = isExtreme || isHardStoryAi || (isAggressiveBrakingAi && r.name === 'Hades');
        const aiWetness = sectionWetness[getSectionIdx(r.sampleIdx)];
        const wetAiCorner = 1 - Math.min(0.14, aiWetness * 0.13 + dynWeather.rainIntensity * 0.04);
        const cornerSpeedTarget = Math.min(
          aiCornerSpeeds[r.sampleIdx],
          aiCornerSpeeds[cornerIdx]
        );
        const aiMistakeRate = isExtreme ? 0.002 : raceConfig.difficulty === 'Ace' ? 0.006 : 0.012;
        const aiWetSlip =
          aiWetness > 0.35 && Math.sin(simTimeMs * 0.0013 + r.sampleIdx * 0.21) > 1 - aiWetness * aiMistakeRate
            ? 0.88
            : 1.0;
        const aiTopSpeed = Math.min(
          370 / 3.6,
          cornerSpeedTarget * r.aiTargetSpeedFactor * wetAiCorner * aiWetSlip
        );
        const aiBraking = r.speed > aiTopSpeed + 1.2 && r.speed > 12;
        const aiDynGrip = Math.max(0.74, 1 - aiWetness * 0.18);
        if (r.speed < aiTopSpeed) {
          const aiSpeedFrac = Math.max(0, r.speed) / Math.max(1, maxSpeedMs);
          const effAiAccel =
            accelRate *
            aiDynGrip *
            (aggressiveAi ? 1.04 : 1.0) *
            Math.max(0.45, 1 - 0.34 * aiSpeedFrac * aiSpeedFrac);
          r.speed = Math.min(aiTopSpeed, r.speed + effAiAccel * dt);
        } else {
          r.speed = Math.max(aiTopSpeed, r.speed - brakeRate * 0.72 * aiDynGrip * dt);
        }

        if (aiBraking) {
          const targetHeat = THREE.MathUtils.clamp((r.speed - aiTopSpeed) / 28, 0.25, 1);
          r.brakeHeat += (targetHeat - r.brakeHeat) * (1 - Math.exp(-10 * dt));
        } else {
          r.brakeHeat *= Math.exp(-2.8 * dt);
        }
        const targetAiDrs =
          aiCornerSpeeds[r.sampleIdx] >= maxSpeedMs * 0.96 && r.speed > maxSpeedMs * 0.86 ? 1 : 0;
        r.drsOpenFrac += (targetAiDrs - r.drsOpenFrac) * (1 - Math.exp(-12 * dt));

        const desiredHeading = Math.atan2(targetPtX - r.pos.x, targetPtZ - r.pos.z);
        const angleDiff = wrapAngleDiff(desiredHeading, r.heading);
        const turnLimit = aggressiveAi ? 3.85 : 3.2;
        r.heading +=
          THREE.MathUtils.clamp(angleDiff * (aggressiveAi ? 5.4 : 4.5), -turnLimit, turnLimit) * dt;
        r.aiSteer +=
          (THREE.MathUtils.clamp(angleDiff * 1.8, -1, 1) - r.aiSteer) * (1 - Math.exp(-10 * dt));

        r.pos.x += Math.sin(r.heading) * r.speed * dt;
        r.pos.z += Math.cos(r.heading) * r.speed * dt;

        const aiProj = projectRacerOnSpline(r, r.sampleIdx);
        const aiFrame = aiProj.frame;
        const aiDx = r.pos.x - aiFrame.point.x;
        const aiDz = r.pos.z - aiFrame.point.z;
        const aiDist = Math.hypot(aiDx, aiDz);
        const aiLatRaw = aiDx * aiFrame.binormal.x + aiDz * aiFrame.binormal.z;
        const aiBarrierLimit = builtTrack.getBarrierLimit(r.sampleIdx, aiLatRaw >= 0 ? 1 : -1);
        const aiMaxLat =
          aiBarrierLimit !== null
            ? Math.max(builtTrack.halfWidth + 1.0, aiBarrierLimit - 0.95)
            : Infinity;
        if (aiDist > aiMaxLat) {
          const pushRatio = aiMaxLat / aiDist;
          r.pos.x = aiFrame.point.x + aiDx * pushRatio;
          r.pos.z = aiFrame.point.z + aiDz * pushRatio;
        }
        const aiLat =
          (r.pos.x - aiFrame.point.x) * aiFrame.binormal.x +
          (r.pos.z - aiFrame.point.z) * aiFrame.binormal.z;
        const targetY = computeRoadSurfaceY(
          aiFrame,
          aiLat,
          builtTrack.surfaceOffset,
          r.rig.groundOffset
        );
        r.smoothRoadY += (targetY - r.smoothRoadY) * (1 - Math.exp(-75 * dt));
        r.pos.y = r.smoothRoadY;

        r.roadNormal.lerp(aiFrame.normal, 1 - Math.exp(-38 * dt)).normalize();
        const aiSpeedNorm = Math.min(1, Math.abs(r.speed) / Math.max(1, maxSpeedMs));
        const bodyDamp = 1 - Math.exp(-12 * dt);
        r.bodyRoll += (-r.aiSteer * aiSpeedNorm * 0.026 - r.bodyRoll) * bodyDamp;
        r.bodyPitch += (0 - r.bodyPitch) * bodyDamp;
        r.bodyBounce +=
          ((aiSpeedNorm > 0.04 ? Math.sin(simTimeMs * 0.02 + r.laneOffset) * aiSpeedNorm * 0.002 : 0) -
            r.bodyBounce) *
          bodyDamp;
      });

      // Simple Car-to-Car Separation (ramp gently off grid to avoid start twitch)
      for (let i = 0; i < racers.length; i++) {
        for (let j = i + 1; j < racers.length; j++) {
          const a = racers[i];
          const b = racers[j];
          if (Math.abs(a.speed) < 1.5 && Math.abs(b.speed) < 1.5) continue;
          const dx = b.pos.x - a.pos.x;
          const dz = b.pos.z - a.pos.z;
          const dist = Math.hypot(dx, dz);
          const minSep = 2.45;
          if (dist > 0.001 && dist < minSep) {
            const overlap = (minSep - dist) * 0.5;
            const nx = dx / dist;
            const nz = dz / dist;
            a.pos.x -= nx * overlap;
            a.pos.z -= nz * overlap;
            b.pos.x += nx * overlap;
            b.pos.z += nz * overlap;
            a.speed *= 0.96;
            b.speed *= 0.96;
          }
        }
      }

      // Update Arc-Length, Lap & Checkpoint Progress for All Racers (exact arcS finish crossing interpolation)
      racers.forEach((r) => {
        const prevIdx = r.sampleIdx;
        const prevArcS = r.arcLength;
        const proj = projectRacerOnSpline(r, prevIdx);
        const nextIdx = proj.i0;
        r.sampleIdx = nextIdx;
        r.arcLength = proj.arcS;

        const prevFrac = prevArcS / Math.max(1, builtTrack.totalLength);
        const lapFrac = Math.min(0.999999, Math.max(0, proj.arcS / Math.max(1, builtTrack.totalLength)));
        const quarter = Math.floor(lapFrac * 4);
        if (quarter === 1 && r.maxCheckpoint === 0) r.maxCheckpoint = 1;
        else if (quarter === 2 && r.maxCheckpoint === 1) r.maxCheckpoint = 2;
        else if (quarter === 3 && r.maxCheckpoint === 2) r.maxCheckpoint = 3;

        if (raceStarted && !r.finished) {
          if (r.currentSector === 1 && lapFrac >= 1 / 3 && r.maxCheckpoint >= 1) {
            const sFrac =
              lapFrac > prevFrac ? THREE.MathUtils.clamp((1 / 3 - prevFrac) / (lapFrac - prevFrac), 0, 1) : 1;
            const s1ClockMs = stepPrevClockMs + sFrac * (stepRaceClockMs - stepPrevClockMs);
            const s1 = s1ClockMs - r.sectorStartMs;
            if (overallBestSectorsMs[0] === null || s1 < overallBestSectorsMs[0]) {
              overallBestSectorsMs[0] = s1;
            }
            r.sectorStartMs = s1ClockMs;
            r.currentSector = 2;
            if (r.isPlayer) {
              playerCurrentSectorsMs[0] = s1;
              if (playerBestSectorsMs[0] === null || s1 < playerBestSectorsMs[0]) {
                playerBestSectorsMs[0] = s1;
              }
              playerCurrentSector = 2;
            }
          } else if (r.currentSector === 2 && lapFrac >= 2 / 3 && r.maxCheckpoint >= 2) {
            const sFrac =
              lapFrac > prevFrac ? THREE.MathUtils.clamp((2 / 3 - prevFrac) / (lapFrac - prevFrac), 0, 1) : 1;
            const s2ClockMs = stepPrevClockMs + sFrac * (stepRaceClockMs - stepPrevClockMs);
            const s2 = s2ClockMs - r.sectorStartMs;
            if (overallBestSectorsMs[1] === null || s2 < overallBestSectorsMs[1]) {
              overallBestSectorsMs[1] = s2;
            }
            r.sectorStartMs = s2ClockMs;
            r.currentSector = 3;
            if (r.isPlayer) {
              playerCurrentSectorsMs[1] = s2;
              if (playerBestSectorsMs[1] === null || s2 < playerBestSectorsMs[1]) {
                playerBestSectorsMs[1] = s2;
              }
              playerCurrentSector = 3;
            }
          }
          if (r.isPlayer) {
            const curLapElapsed = stepRaceClockMs - r.lapStartMs;
            const bin = Math.min(TRACE_BINS - 1, Math.floor(lapFrac * TRACE_BINS));
            if (bin > playerLastTraceBin && r.maxCheckpoint >= 0) {
              for (let b = playerLastTraceBin + 1; b <= bin; b++) {
                playerCurrentTraceMs[b] = curLapElapsed;
              }
              playerLastTraceBin = bin;
            }
          }
        }

        // Crossed start/finish line forward: requires all 4 quarter checkpoints (maxCheckpoint === 3)
        if (
          !r.finished &&
          prevArcS > builtTrack.totalLength * 0.85 &&
          proj.arcS < builtTrack.totalLength * 0.15 &&
          r.maxCheckpoint === 3
        ) {
          const distBeforeLine = builtTrack.totalLength - prevArcS;
          const distAfterLine = proj.arcS;
          const crossSpan = distBeforeLine + distAfterLine;
          const crossFrac =
            crossSpan > 1e-4 ? THREE.MathUtils.clamp(distBeforeLine / crossSpan, 0, 1) : 1;
          const crossClockMs = stepPrevClockMs + crossFrac * (stepRaceClockMs - stepPrevClockMs);
          const lapTime = crossClockMs - r.lapStartMs;
          r.lapTimesMs.push(lapTime);
          r.bestLapMs = Math.min(...r.lapTimesMs);

          const s3 = crossClockMs - r.sectorStartMs;
          if (overallBestSectorsMs[2] === null || s3 < overallBestSectorsMs[2]) {
            overallBestSectorsMs[2] = s3;
          }

          if (r.isPlayer) {
            playerCurrentSectorsMs[2] = s3;
            playerLastLapMs = lapTime;
            playerLastCompletedSectorsMs = [...playerCurrentSectorsMs];
            if (playerBestSectorsMs[2] === null || s3 < playerBestSectorsMs[2]) {
              playerBestSectorsMs[2] = s3;
            }
            const completedTrace = [...playerCurrentTraceMs];
            if (playerSavedBestLapMs === null || lapTime < playerSavedBestLapMs) {
              playerSavedBestLapMs = lapTime;
              playerBestTraceMs = completedTrace;
            }
            onSaveLapRecordRef.current?.(
              raceConfig.trackId,
              raceConfig.carId,
              lapTime,
              playerLastCompletedSectorsMs,
              completedTrace
            );
          }
          r.completedLaps += 1;
          r.maxCheckpoint = 0;

          if (r.completedLaps >= raceConfig.laps) {
            r.finished = true;
            r.finishTimeMs = crossClockMs;
          } else {
            r.lap = r.completedLaps + 1;
            r.lapStartMs = crossClockMs;
            r.sectorStartMs = crossClockMs;
            r.currentSector = 1;
            if (r.isPlayer) {
              playerCurrentSectorsMs = [null, null, null];
              playerCurrentSector = 1;
              playerCurrentTraceMs.fill(0);
              playerLastTraceBin = -1;
            }
          }
        }
      });

      // Deterministic clean-line Hades Ghost pace update (Ch 1-9, no collisions)
      if (ghostState) {
        const gIdx = Math.min(
          totalSamples - 1,
          Math.floor((ghostState.arcS / Math.max(1, builtTrack.totalLength)) * totalSamples)
        );
        const gLookIdx = (gIdx + aiCornerLookSteps) % totalSamples;
        const targetGhostSpeed = Math.min(
          370 / 3.6,
          Math.min(aiCornerSpeeds[gIdx], aiCornerSpeeds[gLookIdx]) * ghostState.paceFactor
        );

        if (ghostState.speed < targetGhostSpeed) {
          const gSpeedFrac = Math.max(0, ghostState.speed) / Math.max(1, maxSpeedMs);
          const effGhostAccel = accelRate * Math.max(0.45, 1 - 0.34 * gSpeedFrac * gSpeedFrac);
          ghostState.speed = Math.min(targetGhostSpeed, ghostState.speed + effGhostAccel * dt);
        } else {
          ghostState.speed = Math.max(targetGhostSpeed, ghostState.speed - brakeRate * 0.72 * dt);
        }

        const prevGhostArcS = ghostState.arcS;
        const stepDist = ghostState.speed * dt;
        ghostState.totalMeters += stepDist;
        ghostState.arcS = (ghostState.arcS + stepDist) % builtTrack.totalLength;
        if (prevGhostArcS > builtTrack.totalLength * 0.85 && ghostState.arcS < builtTrack.totalLength * 0.15) {
          const gBefore = builtTrack.totalLength - prevGhostArcS;
          const gFrac = stepDist > 1e-4 ? THREE.MathUtils.clamp(gBefore / stepDist, 0, 1) : 1;
          const gCrossClockMs = stepPrevClockMs + gFrac * (stepRaceClockMs - stepPrevClockMs);
          const gLapMs = Math.round(gCrossClockMs - ghostState.lapStartMs);
          if (gLapMs > 12000 && (ghostState.bestLapMs === null || gLapMs < ghostState.bestLapMs)) {
            ghostState.bestLapMs = gLapMs;
          }
          ghostState.lapStartMs = gCrossClockMs;
        }
        const gFrame = builtTrack.sampleAtArcLength(ghostState.arcS);
        ghostState.heading = Math.atan2(gFrame.tangent.x, gFrame.tangent.z);
        ghostState.normal.copy(gFrame.normal);
        ghostState.pos.set(
          gFrame.point.x,
          computeRoadSurfaceY(gFrame, 0, builtTrack.surfaceOffset, ghostState.rig.groundOffset),
          gFrame.point.z
        );
      }
    };

    let dynResScale = 1.0;
    let dynResWindowSec = 0;
    let dynResSumMs = 0;
    let dynResSamples = 0;
    let dynLowStreakSec = 0;
    let dynHighStreakSec = 0;
    let lastJsTimeMs = 0;
    let smoothedSteer = 0;
    let currentSurfaceForFx: 'asphalt' | 'kerb' | 'runoff' | 'gravel' | 'grass' = 'asphalt';
    const basePixelRatio = Math.min(window.devicePixelRatio || 1, maxDpr);
    const applyDynPixelRatio = (scale: number) => {
      renderer.setPixelRatio(basePixelRatio * scale);
      if (ultraComposer) {
        const curW = container.clientWidth || window.innerWidth;
        const curH = container.clientHeight || window.innerHeight;
        ultraComposer.setPixelRatio(renderer.getPixelRatio());
        ultraComposer.setSize(curW, curH);
      }
    };

    const animate = (now: number) => {
      if (effectDisposed) return;
      const frameStartCpu = performance.now();
      animId = requestAnimationFrame(animate);
      const pad = readGamepad();
      if (pad.pausePressed && !resultsReported) {
        setIsPaused((prev) => !prev);
      }

      if (document.hidden || pausedRef.current) {
        lastFrame = now;
        soundEngine.updateEngine(0.08, 0);
        return;
      }

      const rawDt = Math.max(0, (now - lastFrame) / 1000);
      const frameDt =
        !raceStarted && countdownElapsed === 0 ? Math.min(0.016, rawDt) : Math.min(0.12, rawDt);
      lastFrame = now;

      // Dynamic resolution scaler ("Smooth performance") keeps HUD full-res while hitting target frame rate
      if (raceStarted && rawDt > 0 && rawDt < 0.25) {
        if (settingsRef.current.smoothPerformance !== false) {
          dynResWindowSec += rawDt;
          dynResSumMs += rawDt * 1000;
          dynResSamples += 1;
          if (dynResWindowSec >= 0.6 && dynResSamples > 0) {
            const avgFrameMs = dynResSumMs / dynResSamples;
            const targetBudgetMs = isMobileScreen ? 29.0 : 14.8;
            if (avgFrameMs > targetBudgetMs) {
              dynLowStreakSec += dynResWindowSec;
              dynHighStreakSec = 0;
              if (dynLowStreakSec >= 0.8 && dynResScale > 0.72) {
                dynResScale = Math.max(0.72, +(dynResScale - 0.1).toFixed(2));
                applyDynPixelRatio(dynResScale);
                dynLowStreakSec = 0;
              }
            } else if (avgFrameMs < targetBudgetMs * 0.78 && dynResScale < 1.0) {
              dynHighStreakSec += dynResWindowSec;
              dynLowStreakSec = 0;
              if (dynHighStreakSec >= 3.0) {
                dynResScale = Math.min(1.0, +(dynResScale + 0.05).toFixed(2));
                applyDynPixelRatio(dynResScale);
                dynHighStreakSec = 0;
              }
            } else {
              dynLowStreakSec = 0;
              dynHighStreakSec = 0;
            }
            dynResWindowSec = 0;
            dynResSumMs = 0;
            dynResSamples = 0;
          }
        } else if (dynResScale !== 1.0) {
          dynResScale = 1.0;
          applyDynPixelRatio(1.0);
        }

        if (activeWatchdogQuality !== 'Low') {
          fpsFrames += 1;
          fpsWindowSec += rawDt;
          if (fpsWindowSec >= 1.0) {
            const avgFps = fpsFrames / fpsWindowSec;
            if (avgFps < 34) {
              lowFpsStreakSec += 1;
              if (lowFpsStreakSec >= 3) {
                const nextQuality: GraphicsQuality =
                  activeWatchdogQuality === 'Ultra'
                    ? 'High'
                    : activeWatchdogQuality === 'High'
                      ? 'Medium'
                      : 'Low';
                activeWatchdogQuality = nextQuality;
                lowFpsStreakSec = 0;
                if (nextQuality === 'Low') {
                  renderer.setPixelRatio(1);
                  renderer.shadowMap.enabled = false;
                  sun.castShadow = false;
                  csm?.lights.forEach((l) => {
                    l.castShadow = false;
                  });
                } else if (nextQuality === 'High' && ultraComposer) {
                  const curW = container.clientWidth || window.innerWidth;
                  const curH = container.clientHeight || window.innerHeight;
                  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.15));
                  ultraComposer.setPixelRatio(renderer.getPixelRatio());
                  ultraComposer.setSize(curW, curH);
                }
                onAutoDowngradeQualityRef.current?.(nextQuality);
              }
            } else {
              lowFpsStreakSec = 0;
            }
            fpsFrames = 0;
            fpsWindowSec = 0;
          }
        }
      }

      // Countdown Sequence (uses capped wall-clock step so lights cadence stays crisp even on low-FPS GPUs)
      if (!raceStarted) {
        const countdownDt = countdownElapsed === 0 ? Math.min(0.05, rawDt) : Math.min(0.35, rawDt);
        countdownElapsed += countdownDt;
        if (countdownElapsed >= 0.65) {
          fireCampaignRadio('start');
        }
        const targetLights = Math.min(5, Math.floor(countdownElapsed / 0.65) + 1);
        if (countdownElapsed < 3.55) {
          if (targetLights !== lastLitCount) {
            lastLitCount = targetLights;
            updateStartLights(targetLights);
            setCountdownLights(targetLights);
            soundEngine.playCountdownBeep(false);
          }
        } else if (!lightsOutTriggered) {
          lightsOutTriggered = true;
          raceStarted = true;
          simTimeMs = 0;
          simStepsTotal = 0;
          realRaceClockMs = 0;
          raceClockMs = 0;
          physicsAccumulator = 0;
          stepPrevClockMs = 0;
          stepRaceClockMs = 0;
          racers.forEach((r) => {
            r.lapStartMs = 0;
            r.sectorStartMs = 0;
            r.currentSector = 1;
          });
          if (ghostState) {
            ghostState.lapStartMs = 0;
          }
          updateStartLights(0);
          setCountdownLights(0);
          setGoBanner(true);
          soundEngine.playCountdownBeep(true);
          goBannerTimeout = window.setTimeout(() => setGoBanner(false), 1200);
        }
      }

      // Gamepad & touch discrete triggers during active session
      if (pad.gearUpPressed) pendingShiftUp = true;
      if (pad.gearDownPressed) pendingShiftDown = true;
      if (touchStateRef.current.gearUp) {
        pendingShiftUp = true;
        touchStateRef.current.gearUp = false;
      }
      if (touchStateRef.current.gearDown) {
        pendingShiftDown = true;
        touchStateRef.current.gearDown = false;
      }
      if (pad.cameraPressed) {
        const idx = CAMERA_ORDER.indexOf(cameraModeRef.current);
        const next = CAMERA_ORDER[(idx + 1) % CAMERA_ORDER.length];
        cameraModeRef.current = next;
        onUpdateCameraModeRef.current(next);
      }
      if (pad.pitPressed && isRealRace) {
        const { station, sampleDelta } = findNearestPitStation();
        if (sampleDelta <= pitQuickSamples && pitCooldown <= 0 && (fuelPct < 94 || tyrePct < 94)) {
          startPitStop(station);
        }
      }
      if (isPitting && pad.pitCompound) {
        nextPitTyreRef.current = pad.pitCompound;
      }
      if (pad.resetPressed && !isPitting) {
        resetRacerToTrackSample(playerState, playerState.sampleIdx, 0);
        camSnapRequested = true;
      }

      // Player Controls (Keyboard + Analog Gamepad + Multi-Touch Mobile Controls)
      const touch = touchStateRef.current;
      const kbThrottle = keys['KeyW'] || keys['ArrowUp'] || touch.throttle ? 1 : 0;
      const kbBrake = keys['KeyS'] || keys['ArrowDown'] || touch.brake ? 1 : 0;
      const rawThrottle = Math.max(kbThrottle, pad.throttle);
      const rawBrake = Math.max(kbBrake, pad.brake);

      const throttle = raceStarted && !playerState.finished ? rawThrottle : 0;
      const brake = raceStarted && !playerState.finished ? rawBrake : 0;
      const drsRequested = Boolean(keys['Space']) || pad.drs || touch.drs;
      let drsBoost = 0;
      if (raceStarted && !playerState.finished && playerState.speed > 25) {
        if (ch6ErsFaultTriggered) {
          if (ch6ErsActiveBoostTimer > 0) {
            ch6ErsActiveBoostTimer = Math.max(0, ch6ErsActiveBoostTimer - frameDt);
            drsBoost = 1;
          } else if (drsRequested && ch6ErsChargesRemaining > 0 && ch6StyxPhase === 'none') {
            ch6ErsChargesRemaining = 0;
            ch6ErsActiveBoostTimer = 3.2;
            drsBoost = 1;
            showRadioLine('TEO', 'Battery deploy used early! Nothing left for the final lap.', 'ch6-ers-spent');
          }
        } else if (drsRequested) {
          drsBoost = 1;
        }
      }

      const steerRawKb =
        (keys['KeyA'] || keys['ArrowLeft'] || touch.steerLeft ? 1 : 0) -
        (keys['KeyD'] || keys['ArrowRight'] || touch.steerRight ? 1 : 0);
      const speedRatioTopUi = Math.min(1, Math.abs(playerState.speed) / Math.max(40, maxSpeedMs));
      const sensPct = settingsRef.current.steeringSensitivity ?? 100;
      const steerInputMode =
        Math.abs(pad.steer) > 0.02
          ? 'gamepad'
          : Math.abs(touch.steerAnalog) > 0.02
            ? 'touch-analog'
            : touch.steerLeft || touch.steerRight
              ? 'touch-buttons'
              : 'keyboard';
      const combinedRawSteer = THREE.MathUtils.clamp(
        steerRawKb + pad.steer + touch.steerAnalog,
        -1,
        1
      );
      smoothedSteer = shapeSteeringInput(
        smoothedSteer,
        combinedRawSteer,
        steerInputMode,
        speedRatioTopUi,
        sensPct,
        frameDt
      );

      let effectiveThrottle = throttle;
      let effectiveBrake = brake;
      let effectiveSteer = smoothedSteer;

      // Handle interactive Story Event controls & updates
      if (raceStarted && !playerState.finished && activeCampaign) {
        const currentProgressSamples = getRaceProgress(playerState) - totalSamples;
        const totalRaceSamples = totalSamples * Math.max(1, raceConfig.laps);
        const totalFraction = THREE.MathUtils.clamp(
          currentProgressSamples / Math.max(1, totalRaceSamples),
          0,
          1
        );
        const lapFrac = playerState.sampleIdx / Math.max(1, totalSamples);

        // Ch3 Port Saline Harbour Chicane Crash (~80%)
        if (
          activeCampaign.scriptedEvent === 'ch3-port-saline-crash' &&
          !ch3CrashTriggered &&
          totalFraction >= (activeCampaign.scriptEventFraction ?? 0.8)
        ) {
          ch3CrashTriggered = true;
          ch3CrashTimer = 0;
          soundEngine.playStorySting('crash');
          if (playerState.rig.frontWingGroup) {
            playerState.rig.frontWingGroup.position.set(0.35, -0.06, -0.45);
            playerState.rig.frontWingGroup.rotation.set(0.35, 0.42, -0.28);
          }
          if (pad.connected) triggerGamepadRumble(220, 0.65, 0.85);
          if (showTouchControls) pulseTouchHaptic(40);
          showRadioLine('TEO', 'NR? NR, talk to me.', 'ch3-teo-crash');
        }
        if (ch3CrashTriggered) {
          ch3CrashTimer += frameDt;
          effectiveThrottle = 0;
          effectiveBrake = 1;
          playerState.dyn.speedMs = Math.max(0, playerState.dyn.speedMs - 34 * frameDt);
          playerState.speed = playerState.dyn.speedMs;
          if (ch3CrashTimer > 0.75) {
            showRadioLine('NR', 'I’m okay. I’m okay. The car isn’t.', 'ch3-nr-crash');
          }
          if (ch3CrashTimer >= 1.55) {
            playerState.finished = true;
            playerState.finishTimeMs = raceClockMs;
          }
        }

        // Ch4 Kirin Ring: Yellow Flag Turn 9 + HOLD TO STOP Rescue (~91.1%)
        if (
          activeCampaign.scriptedEvent === 'ch4-kirin-rescue' &&
          !ch4PromptTriggered &&
          totalFraction >= (activeCampaign.scriptEventFraction ?? 41 / 45)
        ) {
          ch4PromptTriggered = true;
          ch4HoldStopActive = true;
          showRadioLine(
            'TEO',
            'Yellow flag, Turn 9. Marshals are coming. Stay out, NR. You’re leading the race.',
            'ch4-yellow-flag'
          );
          if (junWreckPos) {
            const idx3 = fxCursor * 3;
            fxPositions[idx3] = junWreckPos.x;
            fxPositions[idx3 + 1] = junWreckPos.y + 0.5;
            fxPositions[idx3 + 2] = junWreckPos.z;
            fxLife[fxCursor] = 0.8;
            fxCursor = (fxCursor + 1) % fxCount;
          }
        }
        if (ch4HoldStopActive) {
          const isHoldingStop =
            storyHoldStopBtnRef.current ||
            Boolean(keys['Space'] || keys['KeyS'] || keys['ArrowDown']) ||
            pad.brake > 0.25 ||
            touch.brake;
          if (isHoldingStop) {
            ch4HoldStopProgress = Math.min(1, ch4HoldStopProgress + frameDt / 0.95);
            effectiveThrottle = 0;
            effectiveBrake = 1;
            playerState.dyn.speedMs = Math.max(0, playerState.dyn.speedMs - 48 * frameDt);
            playerState.speed = playerState.dyn.speedMs;
          } else {
            ch4HoldStopProgress = Math.max(0, ch4HoldStopProgress - frameDt * 0.4);
          }

          if (ch4HoldStopProgress >= 1 && !ch4RescuedJun) {
            ch4HoldStopActive = false;
            ch4RescuedJun = true;
            ch4RescuedNotice = true;
            soundEngine.playStorySting('rescue');
            showRadioLine('NR', 'Teo. I’m sorry.', 'ch4-nr-sorry');
            // Rejoin track last behind all AI approaching finish line (~140m from chequered flag -> finishes P9)
            const rejoinIdx = Math.max(
              0,
              totalSamples - Math.max(12, Math.round((135 / builtTrack.totalLength) * totalSamples))
            );
            racers.forEach((aiR, aiIdx) => {
              if (!aiR.isPlayer) {
                aiR.completedLaps = raceConfig.laps;
                aiR.lap = raceConfig.laps;
                aiR.finished = true;
                aiR.scriptedFinish = true;
                aiR.finishTimeMs = Math.max(1000, raceClockMs - (racers.length - aiIdx) * 420);
              }
            });
            playerState.completedLaps = Math.max(0, raceConfig.laps - 1);
            playerState.lap = raceConfig.laps;
            playerState.maxCheckpoint = 3;
            resetRacerToTrackSample(playerState, rejoinIdx, 42);
            camSnapRequested = true;
          }
        }

        // Ch6 Valdora Finale: Strategy Prompt (~45%), ERS Fault (~87.3%), The Styx QTE
        if (activeCampaign.scriptedEvent === 'ch6-valdora-finale') {
          if (!ch6StrategyPromptShown && totalFraction >= 0.45) {
            ch6StrategyPromptShown = true;
            setStoryEventUi((prev) => ({ ...prev, ch6StrategyChoiceVisible: true }));
          }
          if (!ch6ErsFaultTriggered && totalFraction >= (activeCampaign.ersFaultFraction ?? 48 / 55)) {
            ch6ErsFaultTriggered = true;
            showRadioLine(
              'TEO',
              'NR, we’ve got an energy recovery fault. You can’t harvest anymore. You’ve got enough battery for one full deploy. One. Use it wisely.',
              'ch6-ers-fault'
            );
          }

          const hadesCar = racers.find((r) => !r.isPlayer && r.name === 'Hades') ?? racers[0];
          const gapToHadesM =
            hadesCar && !hadesCar.isPlayer
              ? ((getRaceProgress(hadesCar) - getRaceProgress(playerState)) / totalSamples) *
                builtTrack.totalLength
              : 999;

          if (
            !ch6StyxTriggered &&
            !ch6StyxResolved &&
            playerState.lap >= raceConfig.laps &&
            lapFrac >= 0.89 &&
            lapFrac <= 0.97 &&
            ch6ErsChargesRemaining > 0 &&
            Math.abs(gapToHadesM) <= 52
          ) {
            ch6StyxTriggered = true;
            ch6StyxPhase = 'outside';
            activeTimeScale = 0.28;
            soundEngine.playStorySting('styx-slowmo');
            showRadioLine('TEO', 'Nobody has passed at the Styx in ten years. Inside is closed. He’s covering it.', 'ch6-styx-teo');
          }

          if (ch6StyxPhase === 'outside') {
            activeTimeScale = 0.28;
            const holdingOutside =
              storyStyxOutsideBtnRef.current ||
              Boolean(keys['KeyD'] || keys['ArrowRight']) ||
              pad.steer < -0.25 ||
              touch.steerRight;
            if (holdingOutside) {
              ch6StyxOutsideProgress = Math.min(1, ch6StyxOutsideProgress + frameDt / 0.65);
              // Gentle outside-line assist without overriding normal physics feel
              effectiveSteer = THREE.MathUtils.clamp(effectiveSteer - 0.35, -1, 1);
            }
            if (ch6StyxOutsideProgress >= 1) {
              ch6StyxPhase = 'deploy';
              ch6StyxDeployWindow = 2.4;
              showRadioLine('VEX', 'Close the door. Close it. Title’s yours.', 'ch6-styx-vex');
            }
          } else if (ch6StyxPhase === 'deploy') {
            activeTimeScale = 0.28;
            ch6StyxDeployWindow -= frameDt;
            if (pad.drs || touch.drs || Boolean(keys['Space'])) {
              storyStyxDeployHandlerRef.current?.();
            } else if (ch6StyxDeployWindow <= 0) {
              ch6StyxPhase = 'none';
              ch6StyxResolved = true;
              activeTimeScale = 1.0;
            }
          }
        }
      }

      const steerInput = effectiveSteer;
      const throttleStep = effectiveThrottle;
      const brakeStep = effectiveBrake;

      // Throttle-reactive dark-fire exhaust glow & plume flare (works on grid rev & full race)
      const exhaustDrive = THREE.MathUtils.clamp(
        (raceStarted ? throttle : rawThrottle * 0.85) + drsBoost * 0.45,
        0,
        1.45
      );
      if (playerState.rig.exhaustGlowMats) {
        const targetIntensity = 1.4 + exhaustDrive * 3.8;
        const glowDamp = 1 - Math.exp(-16 * frameDt);
        playerState.rig.exhaustGlowMats.forEach((mat) => {
          mat.emissiveIntensity = THREE.MathUtils.lerp(
            mat.emissiveIntensity,
            targetIntensity,
            glowDamp
          );
        });
      }
      if (playerState.rig.exhaustPlumeMeshes) {
        const targetScaleZ = 0.35 + exhaustDrive * 1.15;
        const targetScaleXY = 0.78 + exhaustDrive * 0.36;
        const plumeDamp = 1 - Math.exp(-18 * frameDt);
        playerState.rig.exhaustPlumeMeshes.forEach((plume) => {
          plume.scale.z = THREE.MathUtils.lerp(plume.scale.z, targetScaleZ, plumeDamp);
          plume.scale.x = THREE.MathUtils.lerp(plume.scale.x, targetScaleXY, plumeDamp);
          plume.scale.y = THREE.MathUtils.lerp(plume.scale.y, targetScaleXY, plumeDamp);
        });
      }

      if (raceStarted) {
        realRaceClockMs += rawDt * 1000 * activeTimeScale;
        physicsAccumulator += rawDt * activeTimeScale;
        const MAX_STEPS_PER_FRAME = 48;
        const availableSteps = Math.floor(physicsAccumulator / FIXED_DT);
        if (availableSteps > MAX_STEPS_PER_FRAME) {
          console.warn(
            `[Timing] Frame spike required ${availableSteps} physics steps (capped at ${MAX_STEPS_PER_FRAME}).`
          );
        }
        const plannedSteps = Math.min(MAX_STEPS_PER_FRAME, availableSteps);
        for (let stepIdx = 0; stepIdx < plannedSteps; stepIdx++) {
          stepPrevClockMs = simStepsTotal * FIXED_DT_MS;
          simStepsTotal += 1;
          stepRaceClockMs = simStepsTotal * FIXED_DT_MS;
          racers.forEach((r) => {
            r.prevPos.copy(r.pos);
            r.prevHeading = r.heading;
            r.prevPitch = r.pitch;
            r.prevRoll = r.roll;
            r.prevRoadNormal.copy(r.roadNormal);
          });
          if (ghostState) {
            ghostState.prevPos.copy(ghostState.pos);
            ghostState.prevHeading = ghostState.heading;
            ghostState.prevNormal.copy(ghostState.normal);
          }
          stepPhysics(FIXED_DT, throttleStep, brakeStep, steerInput, drsBoost, pad.connected);
          physicsAccumulator -= FIXED_DT;
        }
        if (availableSteps > MAX_STEPS_PER_FRAME) {
          physicsAccumulator = Math.min(physicsAccumulator, FIXED_DT * 2);
        }
        raceClockMs = simStepsTotal * FIXED_DT_MS;
        simTimeMs = raceClockMs;
        stepPrevClockMs = raceClockMs;
        stepRaceClockMs = raceClockMs;

        const alpha = THREE.MathUtils.clamp(physicsAccumulator / FIXED_DT, 0, 1);
        const visualDamp = 1 - Math.exp(-12 * frameDt);

        racers.forEach((r) => {
          renderPos.lerpVectors(r.prevPos, r.pos, alpha);
          const renderHeading = lerpAngle(r.prevHeading, r.heading, alpha);
          renderNormal.lerpVectors(r.prevRoadNormal, r.roadNormal, alpha).normalize();

          r.rig.group.position.copy(renderPos);
          applyCarSurfaceOrientation(r.rig.group, renderHeading, renderNormal);

          // Sprung body motion only on bodyPivot so tyres always stay pinned cleanly on the road
          r.rig.bodyPivot.rotation.set(r.bodyPitch, 0, r.bodyRoll);
          r.rig.bodyPivot.position.y = r.bodyBounce;

          r.rig.wheels.forEach((wheel, wheelIndex) => {
            const tireRadius = r.rig.wheelRadii[wheelIndex] || 0.37;
            const wheelSpin = (r.speed / tireRadius) * frameDt;
            wheel.rotation.x -= wheelSpin;
          });

          const targetSteer = r.isPlayer ? steerInput : r.aiSteer;
          r.rig.frontSteerPivots.forEach((pivot) => {
            pivot.rotation.y = THREE.MathUtils.lerp(pivot.rotation.y, targetSteer * 0.34, visualDamp);
          });
          if (r.rig.wheelTurnPivot) {
            r.rig.wheelTurnPivot.rotation.z = THREE.MathUtils.lerp(
              r.rig.wheelTurnPivot.rotation.z,
              targetSteer * 0.72,
              visualDamp
            );
          }

          r.rig.wheelPivots.forEach((pivot, wIdx) => {
            const baseY =
              typeof pivot.userData.baseWheelY === 'number'
                ? pivot.userData.baseWheelY
                : pivot.position.y;
            if (r.isPlayer && r.dyn.punctureWheel === wIdx) {
              const wobble = Math.sin(simTimeMs * 0.04) * 0.04;
              pivot.scale.set(1.06, 0.86, 1.06);
              pivot.rotation.z = wobble;
              pivot.position.y = baseY - 0.03;
            } else {
              pivot.scale.set(1, 1, 1);
              pivot.rotation.z = 0;
              pivot.position.y = baseY;
            }
          });
          if (r.isPlayer && r.rig.tireMats) {
            const wearRatio = THREE.MathUtils.clamp(tyrePct / 100, 0, 1);
            const shade = 0.62 + wearRatio * 0.38;
            r.rig.tireMats.forEach((tm) => {
              tm.color.setRGB(shade, shade, shade);
              tm.roughness = 0.86 - (1 - wearRatio) * 0.18;
            });
          }

          if (r.rig.brakeGlowMats) {
            const heatIntensity = r.brakeHeat * 4.2;
            for (let b = 0; b < r.rig.brakeGlowMats.length; b++) {
              r.rig.brakeGlowMats[b].emissiveIntensity = heatIntensity;
            }
          }
          if (!r.isPlayer && r.rig.rearLight) {
            const aiRearMat = r.rig.rearLight.material as THREE.MeshStandardMaterial;
            aiRearMat.emissiveIntensity = 0.8 + r.brakeHeat * 3.8;
          }

          if (r.rig.drsFlap) {
            r.rig.drsFlap.rotation.x = r.drsOpenFrac * 0.44;
          }

          if (r.rig.suspensionArms) {
            for (let s = 0; s < r.rig.suspensionArms.length; s++) {
              const sa = r.rig.suspensionArms[s];
              const axleVertDelta =
                r.bodyBounce +
                (sa.isFront ? -r.bodyPitch * 1.45 : r.bodyPitch * 1.35) +
                sa.sideSign * r.bodyRoll * 0.85;
              sa.group.rotation.z = sa.sideSign * THREE.MathUtils.clamp(-axleVertDelta * 1.35, -0.09, 0.09);
            }
          }

          if (r.sprayMeshes) {
            const speedNormSpray = THREE.MathUtils.clamp(
              (Math.abs(r.speed) - 10) / Math.max(1, maxSpeedMs),
              0,
              1
            );
            const curWetSec =
              sectionWetness[
                Math.min(
                  WET_SECTIONS - 1,
                  Math.max(0, Math.floor((r.sampleIdx / Math.max(1, totalSamples)) * WET_SECTIONS))
                )
              ];
            const showSpray =
              speedNormSpray > 0.04 && (curWetSec > 0.14 || dynWeather.rainIntensity > 0.12);
            const sprayMult = r.isPlayer
              ? (TYRE_COMPOUNDS[activeTyre].isWetTread ? 1.35 : 0.78)
              : 1.0;
            const wetSprayBoost = Math.min(1.25, curWetSec * 0.9 + dynWeather.rainIntensity * 0.5);
            r.sprayMeshes.forEach((mesh) => {
              mesh.visible = showSpray;
              if (showSpray) {
                mesh.scale.set(
                  (0.75 + speedNormSpray * 0.6) * sprayMult,
                  (0.75 + speedNormSpray * 0.55) * sprayMult,
                  (0.6 + speedNormSpray * 1.45) * sprayMult * wetSprayBoost
                );
                const mat = mesh.material as THREE.MeshBasicMaterial;
                mat.opacity = Math.min(0.48, (0.08 + speedNormSpray * 0.24) * sprayMult * wetSprayBoost);
              }
            });
          }
        });

        let sumWet = 0;
        for (let s = 0; s < WET_SECTIONS; s++) sumWet += sectionWetness[s];
        avgWetness = sumWet / WET_SECTIONS;

        // Dynamic wet asphalt glossiness, fog, sky, lighting & thunderstorm lightning
        const activePresetNow = WEATHER_PRESETS[dynWeather.currentMode];
        if (builtTrack.asphaltMat) {
          builtTrack.asphaltMat.roughness = THREE.MathUtils.lerp(0.78, 0.24, avgWetness);
          builtTrack.asphaltMat.envMapIntensity = THREE.MathUtils.lerp(0.75, 1.45, avgWetness);
        }
        if (activePresetNow.hasLightning && raceStarted) {
          thunderCooldownSec -= frameDt;
          if (thunderCooldownSec <= 0) {
            lightningFlash = 1.0;
            thunderCooldownSec = 7 + Math.random() * 12;
            soundEngine.playThunder();
          }
        }
        lightningFlash *= Math.exp(-9 * frameDt);
        if (scene.fog instanceof THREE.FogExp2) {
          targetWeatherFogColor.setHex(activePresetNow.fogColorHex);
          if (dynWeather.currentMode === 'Clear') targetWeatherFogColor.copy(baseFogColor);
          scene.fog.color.lerp(targetWeatherFogColor, 1 - Math.exp(-2.5 * frameDt));
          if (scene.background instanceof THREE.Color) {
            scene.background.copy(scene.fog.color);
          }
          const targetDens =
            dynWeather.currentMode === 'Clear'
              ? fogDensity
              : fogDensity * activePresetNow.fogDensityMult;
          scene.fog.density += (targetDens - scene.fog.density) * (1 - Math.exp(-2.5 * frameDt));
        }
        targetWeatherSunColor.setHex(activePresetNow.skyTintHex);
        if (dynWeather.currentMode === 'Clear') targetWeatherSunColor.copy(baseSunColor);
        sun.color.lerp(targetWeatherSunColor, 1 - Math.exp(-2.5 * frameDt));
        sun.intensity =
          baseSunIntensityVal * activePresetNow.sunIntensityMult + lightningFlash * 3.8;
        hemi.intensity =
          baseHemiIntensityVal * activePresetNow.hemiIntensityMult + lightningFlash * 1.4;

        if (rainStreaks && rainPositions && rainMat) {
          const activeRain = dynWeather.rainIntensity > 0.02;
          rainStreaks.visible = activeRain;
          if (activeRain) {
            const px = playerState.pos.x;
            const py = playerState.pos.y;
            const pz = playerState.pos.z;
            const fallStep = (24 + dynWeather.rainIntensity * 14) * frameDt;
            const windTiltX = dynWeather.windSpeed * 0.045;
            const windTiltZ = dynWeather.windSpeed * 0.025;
            const streakLen = 0.65 + dynWeather.rainIntensity * 0.55;
            const activeCount = Math.max(
              80,
              Math.round(rainCount * THREE.MathUtils.clamp(dynWeather.rainIntensity * 1.15, 0.12, 1))
            );
            rainStreaks.geometry.setDrawRange(0, activeCount * 2);
            for (let i = 0; i < activeCount; i++) {
              const idx6 = i * 6;
              let rx = rainPositions[idx6] + windTiltX * fallStep * 0.18;
              let ry = rainPositions[idx6 + 1] - fallStep;
              let rz = rainPositions[idx6 + 2] + windTiltZ * fallStep * 0.18;
              if (ry < 0) {
                ry += 26;
                rx = (Math.random() - 0.5) * 90;
                rz = (Math.random() - 0.5) * 90;
              }
              rainPositions[idx6] = rx;
              rainPositions[idx6 + 1] = ry;
              rainPositions[idx6 + 2] = rz;
              rainPositions[idx6 + 3] = rx - windTiltX * streakLen;
              rainPositions[idx6 + 4] = ry - streakLen;
              rainPositions[idx6 + 5] = rz - windTiltZ * streakLen;
            }
            rainStreaks.position.set(px, py - 1, pz);
            rainMat.opacity = Math.min(0.66, dynWeather.rainIntensity * 0.62);
            (rainStreaks.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
          }
        }

        if (rainbowMesh && rainbowMat) {
          const showRb = dynWeather.rainbowAlpha > 0.02;
          rainbowMesh.visible = showRb;
          if (showRb) {
            rainbowMat.opacity = dynWeather.rainbowAlpha * 0.35;
            rainbowMesh.position.set(
              playerState.pos.x - sunOffset.x * 1.1,
              playerState.pos.y - 6,
              playerState.pos.z - sunOffset.z * 1.1
            );
            rainbowMesh.lookAt(playerState.pos.x, playerState.pos.y + 8, playerState.pos.z);
          }
        }

        if (ghostState) {
          renderPos.lerpVectors(ghostState.prevPos, ghostState.pos, alpha);
          const gHeading = lerpAngle(ghostState.prevHeading, ghostState.heading, alpha);
          renderNormal.lerpVectors(ghostState.prevNormal, ghostState.normal, alpha).normalize();
          ghostState.rig.group.position.copy(renderPos);
          applyCarSurfaceOrientation(ghostState.rig.group, gHeading, renderNormal);
          ghostState.rig.wheels.forEach((wheel, wi) => {
            const tr = ghostState!.rig.wheelRadii[wi] || 0.37;
            wheel.rotation.x -= (ghostState!.speed / tr) * frameDt;
          });
        }

        // Brake light, glowing brake discs (following braking + heat), tyre heat/wear tint, smoke/bottoming burst & exhaust shimmer
        if (playerState.rig.tireMats) {
          const avgTemp =
            (playerState.dyn.wheelTempsC[0] +
              playerState.dyn.wheelTempsC[1] +
              playerState.dyn.wheelTempsC[2] +
              playerState.dyn.wheelTempsC[3]) *
            0.25;
          for (let ti = 0; ti < playerState.rig.tireMats.length; ti++) {
            const tm = playerState.rig.tireMats[ti];
            if (tm instanceof THREE.MeshPhysicalMaterial) {
              updateTyreMaterialState(tm, avgTemp, tyrePct, playerState.dyn.tyreBlistering);
            }
          }
        }
        const rearMat = playerState.rig.rearLight.material as THREE.MeshStandardMaterial;
        rearMat.emissiveIntensity = brake > 0 ? 3.0 : 1.05;
        if (playerState.rig.brakeGlowMats) {
          const combinedHeat = Math.min(
            1,
            Math.max(playerState.dyn.brakeGlow, playerState.brakeHeat * 0.92)
          );
          const glowInt = combinedHeat * 2.6;
          playerState.rig.brakeGlowMats.forEach((bm) => {
            bm.emissive.setRGB(1.0, 0.22 + combinedHeat * 0.26, combinedHeat * 0.06);
            bm.emissiveIntensity = glowInt;
          });
        }

        if (shimmerMesh) {
          const smat = shimmerMesh.material as THREE.MeshBasicMaterial;
          smat.opacity = 0.04 + exhaustDrive * 0.08;
          shimmerMesh.position.y = 0.44 + Math.sin(simTimeMs * 0.05) * 0.025;
        }

        // Pooled contact-patch soft tyre smoke/dust/wet-spray + Aurora golden kerb/brake sparkles
        const pLat =
          (playerState.pos.x - builtTrack.samples[playerState.sampleIdx].x) *
            builtTrack.binormals[playerState.sampleIdx].x +
          (playerState.pos.z - builtTrack.samples[playerState.sampleIdx].z) *
            builtTrack.binormals[playerState.sampleIdx].z;
        currentSurfaceForFx = builtTrack.classifySurface(playerState.sampleIdx, pLat);
        const speedAbs = Math.abs(playerState.speed);
        if (speedAbs > 3.5 && (currentSurfaceForFx === 'gravel' || currentSurfaceForFx === 'runoff')) {
          builtTrack.stampTyreTrack(
            playerState.pos.x,
            playerState.pos.y,
            playerState.pos.z,
            playerState.heading,
            currentSurfaceForFx
          );
        }
        const fwdXFx = Math.sin(playerState.heading);
        const fwdZFx = Math.cos(playerState.heading);
        const rightXFx = Math.cos(playerState.heading);
        const rightZFx = -Math.sin(playerState.heading);
        const vxFx = fwdXFx * playerState.speed;
        const vzFx = fwdZFx * playerState.speed;

        if (raceStarted && speedAbs > 6) {
          if (playerState.dyn.frontSmokeStrength > 0.08) {
            [-1, 1].forEach((sideSign) => {
              smokeSystem.emitTyreParticle({
                wx: playerState.pos.x + rightXFx * sideSign * 0.94 + fwdXFx * 1.62,
                wy: playerState.pos.y,
                wz: playerState.pos.z + rightZFx * sideSign * 0.94 + fwdZFx * 1.62,
                vx: vxFx,
                vz: vzFx,
                sideSign,
                surface: currentSurfaceForFx,
                isWet: avgWetness > 0.2 || dynWeather.rainIntensity > 0.15,
                intensity: playerState.dyn.frontSmokeStrength,
              });
            });
          }
          if (playerState.dyn.rearSmokeStrength > 0.08) {
            [-1, 1].forEach((sideSign) => {
              smokeSystem.emitTyreParticle({
                wx: playerState.pos.x + rightXFx * sideSign * 0.98 - fwdXFx * 1.48,
                wy: playerState.pos.y,
                wz: playerState.pos.z + rightZFx * sideSign * 0.98 - fwdZFx * 1.48,
                vx: vxFx,
                vz: vzFx,
                sideSign,
                surface: currentSurfaceForFx,
                isWet: avgWetness > 0.2 || dynWeather.rainIntensity > 0.15,
                intensity: playerState.dyn.rearSmokeStrength,
              });
            });
          }
        }
        smokeSystem.update(frameDt, simTimeMs / 1000, sunOffset, camera);

        // Aurora floor edge light strip brightens with speed
        if (playerState.rig.floorGlowMats) {
          const glowLvl = 0.85 + Math.min(1, speedAbs / maxSpeedMs) * 2.4;
          playerState.rig.floorGlowMats.forEach((fm) => {
            fm.emissiveIntensity = glowLvl;
          });
        }

        // Pooled mid-air sparks strictly on heavy bottoming or Aurora braking/kerb shimmer (no road marks!)
        const emitBottomSpark =
          settingsRef.current.cosmeticDamageEnabled !== false &&
          playerState.dyn.bottomingSparkStrength > 0.3;
        const emitAuroraGoldSparkle =
          !isLow &&
          Boolean(playerCar.design.isAuroraSignature) &&
          speedAbs > 24 &&
          (playerState.dyn.kerbIntensity > 0.45 || brake > 0.72);

        if (raceStarted && (emitBottomSpark || emitAuroraGoldSparkle)) {
          const idx3 = fxCursor * 3;
          const sideSign = fxCursor % 2 === 0 ? 1 : -1;
          fxPositions[idx3] = playerState.pos.x - fwdXFx * 1.45 - rightXFx * sideSign * 0.85;
          fxPositions[idx3 + 1] = playerState.pos.y + 0.16;
          fxPositions[idx3 + 2] = playerState.pos.z - fwdZFx * 1.45 - rightZFx * sideSign * 0.85;
          fxVelocities[idx3] = ((fxCursor % 7) - 3) * 0.45 - fwdXFx * 2.5;
          fxVelocities[idx3 + 1] = 2.6 + (fxCursor % 4) * 0.4;
          fxVelocities[idx3 + 2] = (((fxCursor + 3) % 7) - 3) * 0.45 - fwdZFx * 2.5;
          fxColors[idx3] = emitAuroraGoldSparkle ? 0.96 : 1.0;
          fxColors[idx3 + 1] = emitAuroraGoldSparkle ? 0.78 : 0.55;
          fxColors[idx3 + 2] = emitAuroraGoldSparkle ? 0.24 : 0.12;
          fxLife[fxCursor] = 0.24;
          fxCursor = (fxCursor + 1) % fxCount;
        }
        for (let i = 0; i < fxCount; i++) {
          const i3 = i * 3;
          if (fxLife[i] > 0) {
            fxLife[i] -= frameDt;
            fxPositions[i3] += fxVelocities[i3] * frameDt;
            fxPositions[i3 + 1] += fxVelocities[i3 + 1] * frameDt;
            fxPositions[i3 + 2] += fxVelocities[i3 + 2] * frameDt;
            fxVelocities[i3 + 1] -= 4.5 * frameDt;
          } else {
            fxPositions[i3 + 1] = -999;
          }
        }
        (fxGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
        (fxGeo.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;

        // If player finished, simulate remaining AI cars at accelerated fixed-step rate until they finish (or DNF)
        if (playerState.finished && !resultsReported) {
          resultsReported = true;
          const MAX_AI_CATCHUP_STEPS = 120 * 150;
          let catchupSteps = 0;
          while (
            catchupSteps < MAX_AI_CATCHUP_STEPS &&
            racers.some((r) => !r.isPlayer && !r.finished)
          ) {
            stepPrevClockMs = simStepsTotal * FIXED_DT_MS;
            simStepsTotal += 1;
            stepRaceClockMs = simStepsTotal * FIXED_DT_MS;
            stepPhysics(FIXED_DT, 0, 0, 0, 0, false);
            catchupSteps += 1;
          }
          raceClockMs = simStepsTotal * FIXED_DT_MS;

          if (isRealRace && raceConfig.mandatoryTwoCompoundRule && compoundsUsedSet.size < 2) {
            playerState.penaltyMs += 10000;
          }
          const rawPlayerFinishMs = playerState.finishTimeMs;
          const hadesRacer = racers.find((r) => !r.isPlayer && r.name === 'Hades');

          let timedEntries = racers.map((r) => {
            const rawMs = r.finished ? r.finishTimeMs : 0;
            const totalTimeMs = r.finished ? rawMs + r.penaltyMs + r.resetPenaltyMs : 0;
            return {
              racer: r,
              rawTimeMs: rawMs,
              totalTimeMs,
              scripted: Boolean(r.scriptedFinish),
            };
          });

          // Explicit Story Ch6 Styx QTE scripted photo finish (+0.004s ahead of Hades)
          if (ch6StyxPassWin && activeCampaign?.scriptedEvent === 'ch6-valdora-finale' && hadesRacer) {
            timedEntries = timedEntries.map((entry) => {
              if (entry.racer.isPlayer) {
                return { ...entry, rawTimeMs: rawPlayerFinishMs, totalTimeMs: rawPlayerFinishMs, scripted: true };
              }
              if (entry.racer === hadesRacer) {
                return {
                  ...entry,
                  rawTimeMs: rawPlayerFinishMs + 4,
                  totalTimeMs: rawPlayerFinishMs + 4,
                  scripted: true,
                };
              }
              const adjusted = entry.racer.finished
                ? Math.max(entry.totalTimeMs, rawPlayerFinishMs + 1200)
                : 0;
              return { ...entry, totalTimeMs: adjusted, scripted: true };
            });
          }

          timedEntries.sort((a, b) => {
            if (a.racer.finished && b.racer.finished) return a.totalTimeMs - b.totalTimeMs;
            if (a.racer.finished) return -1;
            if (b.racer.finished) return 1;
            if (b.racer.completedLaps !== a.racer.completedLaps) {
              return b.racer.completedLaps - a.racer.completedLaps;
            }
            return getRaceProgress(b.racer) - getRaceProgress(a.racer);
          });

          const playerFinishPos = timedEntries.findIndex((entry) => entry.racer.isPlayer) + 1;
          const hadesEntry = timedEntries.find((entry) => entry.racer === hadesRacer);
          const playerTimed = timedEntries.find((entry) => entry.racer.isPlayer);
          const hadesAhead = Boolean(
            hadesEntry &&
              hadesEntry.racer.finished &&
              playerTimed &&
              hadesEntry.totalTimeMs < playerTimed.totalTimeMs
          );
          const photoFinishGapSec =
            hadesEntry && hadesEntry.racer.finished && playerTimed && !hadesAhead
              ? Math.max(0.001, (hadesEntry.totalTimeMs - playerTimed.totalTimeMs) / 1000)
              : null;

          const basePrize =
            playerFinishPos === 1
              ? 55000
              : playerFinishPos === 2
                ? 38000
                : playerFinishPos === 3
                  ? 26000
                  : 15000;
          const diffMult =
            raceConfig.difficulty === 'Extreme'
              ? 2.1
              : raceConfig.difficulty === 'Ace'
                ? 1.6
                : raceConfig.difficulty === 'Pro'
                  ? 1.25
                  : 1.0;
          const prize = Math.round(basePrize * diffMult * (0.7 + raceConfig.laps * 0.1));
          setEarnedCredits(prize);
          onRaceCompleteRef.current(prize);
          if (playerFinishPos <= 3) {
            soundEngine.playVictoryFanfare(playerFinishPos === 1);
          }

          if (storyChapterRef.current && onStoryCompleteRef.current) {
            const outcome = onStoryCompleteRef.current(
              storyChapterRef.current.id,
              playerFinishPos,
              {
                ledLap: playerLedAnyLap,
                scriptedCompleted:
                  storyChapterRef.current.scriptedEvent === 'ch3-port-saline-crash'
                    ? ch3CrashTriggered
                    : storyChapterRef.current.scriptedEvent === 'ch4-kirin-rescue'
                      ? ch4RescuedJun
                      : true,
                savedJun: ch4RescuedJun,
                hadesAhead,
                photoFinishGapSec,
                isStyxPassWin: ch6StyxPassWin,
                penaltyMs: playerState.penaltyMs + playerState.resetPenaltyMs,
              }
            );
            setStoryResult(outcome);
          } else if (trialChapterRef.current && onTrialCompleteRef.current) {
            const playerProgMeters =
              ((getRaceProgress(playerState) - totalSamples) / totalSamples) * builtTrack.totalLength;
            const beatGhost = ghostState ? playerProgMeters >= ghostState.totalMeters : false;
            const finalGhostBestLapMs = ghostState
              ? ghostState.bestLapMs ?? ghostState.expectedLapMs
              : null;
            const finalPlayerBestLapMs = playerState.bestLapMs;
            const beatGhostLap = Boolean(
              finalGhostBestLapMs !== null &&
                finalPlayerBestLapMs !== null &&
                finalPlayerBestLapMs <= finalGhostBestLapMs
            );
            const outcome = onTrialCompleteRef.current(
              trialChapterRef.current.id,
              playerFinishPos,
              beatGhost,
              {
                beatGhostLap,
                playerBestLapMs: finalPlayerBestLapMs,
                ghostBestLapMs: finalGhostBestLapMs,
                pitStopsDone,
                penaltyMs: playerState.penaltyMs + playerState.resetPenaltyMs,
              }
            );
            setStoryResult(outcome);
          }

          const leaderTimeMs =
            timedEntries.find((e) => e.racer.finished)?.totalTimeMs ?? playerState.finishTimeMs;

          setResults(
            timedEntries.map(({ racer: r, rawTimeMs, totalTimeMs, scripted }, idx) => {
              const gapMs = r.finished ? Math.max(0, totalTimeMs - leaderTimeMs) : 0;
              const prevEntry = idx > 0 ? timedEntries[idx - 1] : null;
              const intervalMs =
                r.finished && prevEntry && prevEntry.racer.finished
                  ? Math.max(0, totalTimeMs - prevEntry.totalTimeMs)
                  : 0;
              const bestLapMs =
                r.lapTimesMs.length > 0 ? Math.min(...r.lapTimesMs) : r.bestLapMs;
              return {
                id: r.id,
                name: r.name,
                carName: r.carName,
                isPlayer: r.isPlayer,
                position: idx + 1,
                rawTimeMs,
                totalTimeMs,
                gapMs,
                intervalMs,
                bestLapMs,
                penaltyMs: r.penaltyMs,
                resetPenaltyMs: r.resetPenaltyMs,
                completedLaps: r.completedLaps,
                totalLaps: raceConfig.laps,
                scripted,
                finished: r.finished,
              };
            })
          );
          soundEngine.updateEngine(0.12, 0);
        }
      }

      // Engine, Rival Proximity, Tyre Squeal, Kerb Rumble, Wind & Grandstand Crowd Audio
      const speedNorm = Math.min(1, Math.abs(playerState.speed) / maxSpeedMs);
      const speedKmhNow = Math.abs(playerState.speed) * 3.6;
      const dynGear = playerState.dyn.gear;
      const gearNum =
        playerState.speed < -0.5 || dynGear < 0
          ? 'R'
          : Math.abs(playerState.speed) < 1.5 && throttle === 0
            ? 'N'
            : String(Math.min(8, Math.max(1, dynGear)));
      const rpmRatio =
        gearNum === 'N'
          ? 0.18 + throttle * 0.25
          : playerState.dyn.rpmRatio;

      // Update live wrap-around dash ref at full frame rate (zero React re-renders)
      const drsAvailNow =
        raceStarted &&
        !playerState.finished &&
        playerState.speed > 25 &&
        (!ch6ErsFaultTriggered || ch6ErsChargesRemaining > 0);
      dashDataRef.current.speedKmh = speedKmhNow;
      dashDataRef.current.rpmRatio = rpmRatio;
      dashDataRef.current.maxRpm = playerCar.physics.maxRpm;
      dashDataRef.current.gear = gearNum;
      dashDataRef.current.throttle = throttleStep;
      dashDataRef.current.brake = brakeStep;
      dashDataRef.current.ersRatio =
        drsBoost > 0 ? 0.45 : drsAvailNow ? 1.0 : 0.35;
      dashDataRef.current.ersDeploying = drsBoost > 0;
      dashDataRef.current.ersRecharging = brakeStep > 0.08;
      dashDataRef.current.drsAvailable = drsAvailNow;
      dashDataRef.current.drsActive = drsBoost > 0;
      dashDataRef.current.boostReady = drsAvailNow;
      dashDataRef.current.overtakeActive = drsBoost > 0;

      if (gearNum !== lastGear) {
        const prevG = Number(lastGear);
        const nextG = Number(gearNum);
        if (!Number.isNaN(prevG) && !Number.isNaN(nextG)) {
          soundEngine.playGearShift(nextG > prevG);
        }
        lastGear = gearNum;
      }

      if (!playerState.finished) {
        soundEngine.updateEngine(
          raceStarted ? rpmRatio : 0.2 + rawThrottle * 0.45,
          throttle,
          isPitting
        );
        soundEngine.updateSurfaceAudio(
          speedKmhNow,
          raceStarted ? playerState.dyn.smokeStrength : 0,
          raceStarted ? playerState.dyn.kerbIntensity : 0,
          avgWetness > 0.18 || dynWeather.rainIntensity > 0.12,
          dynWeather.rainIntensity,
          dynWeather.windSpeed,
          avgWetness
        );

        // Closest AI car proximity for Doppler hum + Distance LOD toggle for AI cars
        const lodDistSqThreshold = isLow ? 42 * 42 : 58 * 58;
        let closestRivalDist = Infinity;
        let closestProfile: EngineSoundProfile = 'v6-hybrid';
        racers.forEach((r) => {
          if (r.isPlayer) return;
          const dSq = r.pos.distanceToSquared(camera.position);
          if (useCsmShadows) {
            const nearShadow = dSq < 55 * 55;
            if (r.rig.bodyPivot.castShadow !== nearShadow) {
              r.rig.bodyPivot.traverse((ch) => {
                if (ch instanceof THREE.Mesh) ch.castShadow = nearShadow;
              });
              r.rig.wheelPivots.forEach((wp) => {
                wp.traverse((ch) => {
                  if (ch instanceof THREE.Mesh) ch.castShadow = nearShadow;
                });
              });
            }
          }
          if (r.rig.lodGroup) {
            const useLod = dSq > lodDistSqThreshold;
            if (r.rig.lodGroup.visible !== useLod) {
              r.rig.lodGroup.visible = useLod;
              r.rig.bodyPivot.visible = !useLod;
              r.rig.wheelPivots.forEach((wp) => {
                wp.visible = !useLod;
              });
            }
          }
          const d = r.pos.distanceTo(playerState.pos);
          if (d < closestRivalDist) {
            closestRivalDist = d;
            closestProfile = r.soundProfile;
          }
        });
        const rivalProx = closestRivalDist < 32 ? 1 - closestRivalDist / 32 : 0;
        soundEngine.updateNearbyRival(rivalProx, closestProfile);

        // Grandstand proximity & final-lap crowd roar
        let minStandDist = Infinity;
        for (let s = 0; s < builtTrack.standPositions.length; s++) {
          const d = builtTrack.standPositions[s].distanceTo(playerState.pos);
          if (d < minStandDist) minStandDist = d;
        }
        const nearGrandstand =
          minStandDist < 95 ||
          playerState.sampleIdx < nearStartThreshold ||
          playerState.sampleIdx > totalSamples - nearStartThreshold;
        const standProximityGain = minStandDist < 95 ? (1 - minStandDist / 95) * 0.42 : 0;
        const cheerLevel = playerState.finished
          ? 0.96
          : !raceStarted
            ? 0.65
            : crowdBoostTimer > 0
              ? 0.92
              : Math.min(0.95, 0.26 + standProximityGain + (nearGrandstand ? 0.14 : 0) + (playerState.lap >= raceConfig.laps ? 0.16 : 0) + speedNorm * 0.18);
        soundEngine.updateCrowd(cheerLevel);
        builtTrack.updateEnvironment(
          simTimeMs / 1000,
          playerState.pos,
          cheerLevel,
          playerState.lap,
          raceConfig.laps,
          speedKmhNow,
          false
        );
      } else {
        soundEngine.updateNearbyRival(0, 'v6-hybrid');
        soundEngine.updateSurfaceAudio(
          0,
          0,
          0,
          avgWetness > 0.18 || dynWeather.rainIntensity > 0.12,
          dynWeather.rainIntensity,
          dynWeather.windSpeed,
          avgWetness
        );
        soundEngine.updateCrowd(0.95);
        builtTrack.updateEnvironment(
          simTimeMs / 1000,
          playerState.pos,
          0.95,
          playerState.lap,
          raceConfig.laps,
          0,
          true
        );
      }

      const mode = cameraModeRef.current;

      // Dynamic Speed-Widening Camera FOV (+12 deg external, +5 deg Cockpit around user's 80..120 setting)
      const targetBaseFov =
        mode === 'Cockpit'
          ? THREE.MathUtils.clamp(settingsRef.current.cockpitFov ?? 100, 80, 120)
          : baseCameraFov;
      const desiredFov =
        mode === 'Cockpit'
          ? targetBaseFov + Math.pow(speedNorm, 1.35) * 5
          : targetBaseFov + Math.pow(speedNorm, 1.25) * 12;
      const targetNear = mode === 'Cockpit' ? 0.08 : 0.15;
      let projDirty = false;
      if (Math.abs(targetNear - activeCamNear) > 0.001) {
        camera.near = targetNear;
        activeCamNear = targetNear;
        projDirty = true;
      }
      const fovDiff = desiredFov - camera.fov;
      if (Math.abs(fovDiff) > 0.002) {
        camera.fov += fovDiff * (1 - Math.exp(-10 * frameDt));
        projDirty = true;
      }
      if (projDirty) {
        camera.updateProjectionMatrix();
      }
      const camAlpha = raceStarted ? THREE.MathUtils.clamp(physicsAccumulator / FIXED_DT, 0, 1) : 1;
      const renderSimTimeMs = simTimeMs + (raceStarted ? camAlpha * FIXED_DT * 1000 : 0);
      const shakeEnabled = settingsRef.current.cameraShake !== false;
      const camPlayerPos = renderPos.lerpVectors(playerState.prevPos, playerState.pos, camAlpha);
      const camPlayerHeading = lerpAngle(playerState.prevHeading, playerState.heading, camAlpha);

      // Hide player helmet/head in Cockpit view only (visible in external cams & AI cars)
      if (playerState.rig.helmetGroup) {
        playerState.rig.helmetGroup.visible = mode !== 'Cockpit';
      }

      // Update player steering wheel shift LEDs & 25 Hz OLED telemetry screen
      if (playerState.rig.shiftLedMats && playerState.rig.shiftLedMats.length > 0) {
        const rpmFrac = THREE.MathUtils.clamp(rpmRatio, 0, 1);
        const limiterFlash = rpmFrac >= 0.94 && Math.sin(renderSimTimeMs * 0.075) > 0;
        const leds = playerState.rig.shiftLedMats;
        for (let i = 0; i < leds.length; i++) {
          const threshold = 0.52 + (i / leds.length) * 0.43;
          const lit = limiterFlash || rpmFrac >= threshold;
          leds[i].emissiveIntensity = lit ? (i >= 10 || limiterFlash ? 3.2 : 2.1) : 0.04;
        }
      }
      if (playerState.rig.wheelDashboard) {
        const dashInterval = mode === 'Cockpit' ? 40 : 120;
        if (now - lastWheelDashUpdateMs >= dashInterval) {
          lastWheelDashUpdateMs = now;
          const rpmFrac = THREE.MathUtils.clamp(rpmRatio, 0, 1);
          const gearDisplay = gearNum === 'R' ? -1 : gearNum === 'N' ? 0 : Number(gearNum) || 1;
          const ersRatio =
            drsBoost > 0
              ? 0.45
              : playerState.speed > 25 && (!ch6ErsFaultTriggered || ch6ErsChargesRemaining > 0)
                ? 1.0
                : 0.35;
          const flagState: 'none' | 'yellow' | 'red' | 'green' =
            raceStarted && simTimeMs < 2400
              ? 'green'
              : playerState.dyn.kerbIntensity > 0.6
                ? 'yellow'
                : 'none';
          playerState.rig.wheelDashboard.update({
            gear: gearDisplay,
            speedKmh: Math.round(Math.abs(playerState.speed) * 3.6),
            rpmRatio: rpmFrac,
            lap: playerState.lap,
            totalLaps: raceConfig.laps,
            position: lastKnownPlayerPos,
            totalCars: racers.length,
            deltaMs: lastKnownDeltaMs,
            ersRatio,
            drsAvailable:
              raceStarted &&
              !playerState.finished &&
              playerState.speed > 25 &&
              (!ch6ErsFaultTriggered || ch6ErsChargesRemaining > 0),
            drsActive: drsBoost > 0,
            brakeBias: settingsRef.current.brakeBias ?? 56,
            tyreCompound: activeTyre,
            tyreWearPct: Math.round(tyrePct),
            fuelPct: Math.round(fuelPct),
            pitLimiter: isPitting,
            flagState,
            radioMessage: radioMessageRef.current,
          });
        }
      }

      if (mode === 'Cockpit') {
        playerState.rig.group.updateMatrixWorld(true);
        const bodyMatWorld = playerState.rig.bodyPivot.matrixWorld;
        const eyeSpec = playerCar.design.cockpit?.eyeOffset ?? [0, 0.71, -0.04];
        const headMotionSetting = settingsRef.current.headMotion ?? 'Normal';
        const hmMult = headMotionSetting === 'Off' ? 0 : headMotionSetting === 'Low' ? 0.45 : 1.0;

        // Longitudinal & lateral g-force head movement + steering apex look-ahead
        const longAccel = frameDt > 0.001 ? (playerState.speed - cockpitPrevSpeed) / frameDt : 0;
        cockpitPrevSpeed = playerState.speed;
        const latSteer = THREE.MathUtils.lerp(cockpitPrevSteer, steerInput, 1 - Math.exp(-10 * frameDt));
        cockpitPrevSteer = latSteer;

        const targetHeadZ = THREE.MathUtils.clamp(-longAccel * 0.0012, -0.022, 0.028) * hmMult;
        const targetHeadX = THREE.MathUtils.clamp(-latSteer * speedNorm * 0.024, -0.026, 0.026) * hmMult;
        const targetRoll = THREE.MathUtils.clamp(latSteer * speedNorm * 0.022, -0.024, 0.024) * hmMult;
        const vibAmp =
          shakeEnabled && raceStarted
            ? (0.0008 + speedNorm * speedNorm * 0.0018 + playerState.dyn.kerbIntensity * 0.009) *
              (hmMult > 0 ? hmMult : 0.4)
            : 0;
        const vibX = Math.sin(renderSimTimeMs * 0.085) * vibAmp * 0.55;
        const vibY = Math.cos(renderSimTimeMs * 0.125) * vibAmp;

        const headDamp = 1 - Math.exp(-12 * frameDt);
        cockpitHeadX += (targetHeadX - cockpitHeadX) * headDamp;
        cockpitHeadY += (vibY - cockpitHeadY) * headDamp;
        cockpitHeadZ += (targetHeadZ - cockpitHeadZ) * headDamp;
        cockpitHeadRoll += (targetRoll - cockpitHeadRoll) * headDamp;

        // Look left/right/back + corner apex look-ahead
        const shiftHeld = Boolean(keys['ShiftLeft'] || keys['ShiftRight']);
        const keyLookLeft = Boolean(keys['KeyJ'] || (shiftHeld && (keys['KeyA'] || keys['ArrowLeft'])));
        const keyLookRight = Boolean(keys['KeyL'] || (shiftHeld && (keys['KeyD'] || keys['ArrowRight'])));
        const keyLookBack = Boolean(keys['KeyV'] || cockpitLookBackRef.current || pad.lookBack);
        let targetLookYaw = latSteer * 0.14 * hmMult + touchLookYawOffset;
        if (keyLookBack) {
          targetLookYaw = Math.PI;
        } else if (keyLookLeft) {
          targetLookYaw = 0.85;
        } else if (keyLookRight) {
          targetLookYaw = -0.85;
        } else if (Math.abs(pad.lookX) > 0.02) {
          targetLookYaw = -pad.lookX * 0.88;
        }
        cockpitLookYaw = lerpAngle(cockpitLookYaw, targetLookYaw, 1 - Math.exp(-14 * frameDt));

        _cockpitEyeLocal.set(
          eyeSpec[0] + cockpitHeadX + vibX,
          eyeSpec[1] + cockpitHeadY + vibY,
          eyeSpec[2] + cockpitHeadZ
        );
        const lookDist = 18;
        _cockpitLookLocal.set(
          _cockpitEyeLocal.x - Math.sin(cockpitLookYaw) * lookDist,
          _cockpitEyeLocal.y - 0.80,
          _cockpitEyeLocal.z - Math.cos(cockpitLookYaw) * lookDist
        );
        _cockpitUpLocal.set(Math.sin(cockpitHeadRoll), Math.cos(cockpitHeadRoll), 0).normalize();

        _cockpitEyeWorld.copy(_cockpitEyeLocal).applyMatrix4(bodyMatWorld);
        _cockpitLookWorld.copy(_cockpitLookLocal).applyMatrix4(bodyMatWorld);
        _cockpitUpWorld.copy(_cockpitUpLocal).transformDirection(bodyMatWorld);

        camera.position.copy(_cockpitEyeWorld);
        camera.up.copy(_cockpitUpWorld);
        camera.lookAt(_cockpitLookWorld);

        // Throttled low-res wing mirror render targets (~20 fps alternating left/right, disabled on Low)
        if (!isLow && mirrorLeftTarget && mirrorRightTarget && mirrorLeftMat && mirrorRightMat) {
          if (playerState.rig.mirrorLeftMesh && playerState.rig.mirrorLeftMesh.material !== mirrorLeftMat) {
            playerState.rig.mirrorLeftMesh.material = mirrorLeftMat;
          }
          if (playerState.rig.mirrorRightMesh && playerState.rig.mirrorRightMesh.material !== mirrorRightMat) {
            playerState.rig.mirrorRightMesh.material = mirrorRightMat;
          }
          if (now - lastMirrorUpdateMs >= 26) {
            lastMirrorUpdateMs = now;
            const side = nextMirrorSide === 0 ? -1 : 1;
            const mirrorTarget = nextMirrorSide === 0 ? mirrorLeftTarget : mirrorRightTarget;
            const mirrorCam = nextMirrorSide === 0 ? mirrorLeftCam : mirrorRightCam;
            const mSpec = playerCar.design.cockpit?.mirrorOffset ?? [0.50, 0.62, -0.428];
            _mirrorPosLocal.set(side * (mSpec[0] + 0.04), mSpec[1] + 0.01, mSpec[2] + 0.14);
            _mirrorLookLocal.set(side * (mSpec[0] + 1.8), mSpec[1] - 0.08, mSpec[2] + 12.0);
            _mirrorPosWorld.copy(_mirrorPosLocal).applyMatrix4(bodyMatWorld);
            _mirrorLookWorld.copy(_mirrorLookLocal).applyMatrix4(bodyMatWorld);
            _mirrorUpWorld.set(0, 1, 0).transformDirection(bodyMatWorld);

            mirrorCam.position.copy(_mirrorPosWorld);
            mirrorCam.up.copy(_mirrorUpWorld);
            mirrorCam.lookAt(_mirrorLookWorld);

            const prevTarget = renderer.getRenderTarget();
            renderer.setRenderTarget(mirrorTarget);
            renderer.clear();
            renderer.render(scene, mirrorCam);
            renderer.setRenderTarget(prevTarget);
            nextMirrorSide = nextMirrorSide === 0 ? 1 : 0;
          }
        }
      } else {
        camera.up.set(0, 1, 0);
        const headRate = mode === 'TV Pod' ? 22 : mode === 'Far Chase' ? 8.5 : 10.5;
        const lookRate = mode === 'TV Pod' ? 26 : 15;
        // Subtle corner look-ahead blending spline heading into target look point
        const lookAheadHeading = lerpAngle(camPlayerHeading, playerState.smoothSplineHeading, 0.25);

        if (camSnapRequested || !camInitialized) {
          smoothCamHeading = camPlayerHeading;
          smoothLookHeading = lookAheadHeading;
          camInitialized = true;
          camSnapRequested = false;
        } else {
          smoothCamHeading +=
            wrapAngleDiff(camPlayerHeading, smoothCamHeading) *
            (1 - Math.exp(-headRate * frameDt));
          smoothLookHeading +=
            wrapAngleDiff(lookAheadHeading, smoothLookHeading) *
            (1 - Math.exp(-lookRate * frameDt));
        }

        const fwdX = Math.sin(smoothCamHeading);
        const fwdZ = Math.cos(smoothCamHeading);
        const dist = mode === 'Far Chase' ? 10.5 : mode === 'TV Pod' ? 3.1 : 6.8;
        const heightOffset = mode === 'Far Chase' ? 3.8 : mode === 'TV Pod' ? 1.55 : 2.35;
        const shake =
          shakeEnabled && raceStarted
            ? speedNorm * speedNorm * 0.005 + playerState.dyn.kerbIntensity * 0.016
            : 0;
        smoothCamPos.set(
          camPlayerPos.x - fwdX * dist + Math.sin(renderSimTimeMs * 0.07) * shake,
          camPlayerPos.y + heightOffset + Math.cos(renderSimTimeMs * 0.09) * shake,
          camPlayerPos.z - fwdZ * dist
        );
        smoothCamLook.set(
          camPlayerPos.x + Math.sin(smoothLookHeading) * 9.5,
          camPlayerPos.y + 0.75,
          camPlayerPos.z + Math.cos(smoothLookHeading) * 9.5
        );
        camera.position.copy(smoothCamPos);
        camera.lookAt(smoothCamLook);
      }

      const camOverride = (
        window as unknown as {
          __indusCameraOverride?: { pos: [number, number, number]; look: [number, number, number] } | null;
        }
      ).__indusCameraOverride;
      if (camOverride) {
        camera.position.set(camOverride.pos[0], camOverride.pos[1], camOverride.pos[2]);
        camera.lookAt(camOverride.look[0], camOverride.look[1], camOverride.look[2]);
      }

      builtTrack.updateCulling(camera);
      builtTrack.updateGroundDisplacement(camera.position);
      cloudSystem.update(renderer, {
        timeSec: renderSimTimeMs * 0.001,
        sunDir: sunOffset,
        weather: dynWeather.currentMode,
        rainIntensity: dynWeather.rainIntensity,
        lightningFlash,
        timeOfDay,
        isNight: isNightScene,
        isPaused: pausedRef.current,
        camera,
      });
      builtTrack.setCloudShadow(cloudSystem.cloudShadowTexture, cloudSystem.cloudShadowOffset);

      if (csm) {
        camera.updateMatrixWorld();
        if (Math.abs(camera.fov - prevCsmFov) > 1.2) {
          csm.updateFrustums();
          prevCsmFov = camera.fov;
        }
        csm.update();
        shadowFrameCounter++;
        const csmLights = csm.lights;
        for (let i = 0; i < csmLights.length; i++) {
          csmLights[i].color.copy(sun.color);
          csmLights[i].intensity = sun.intensity;
        }
        if (csmLights.length > 1) {
          const farIdx = 1 + (shadowFrameCounter % (csmLights.length - 1));
          csmLights[farIdx].shadow.needsUpdate = true;
        }
      } else if (sun.castShadow) {
        sun.position.copy(camPlayerPos).add(sunOffset);
        sun.target.position.copy(camPlayerPos);
        sun.target.updateMatrixWorld();
      }
      if (godRaysPass) {
        const sunProj = _carFwd.copy(camera.position).addScaledVector(sunOffset, 40).project(camera);
        const inFront = sunProj.z < 1.0;
        const maxEdge = Math.max(Math.abs(sunProj.x), Math.abs(sunProj.y));
        const edgeFade = inFront
          ? THREE.MathUtils.clamp((1.15 - maxEdge) / 0.75, 0, 1)
          : 0;
        const lowSunBoost = timeOfDay === 'Evening' || timeOfDay === 'Morning' ? 0.26 : 0.16;
        const cloudBreakMult =
          dynWeather.currentMode === 'Cloudy' || dynWeather.currentMode === 'Overcast' ? 1.25 : 1.0;
        const targetRays = lowSunBoost * cloudBreakMult * edgeFade;
        godRaysPass.sunUv.set(sunProj.x * 0.5 + 0.5, sunProj.y * 0.5 + 0.5);
        godRaysPass.intensity += (targetRays - godRaysPass.intensity) * (1 - Math.exp(-5 * frameDt));
      }
      if (motionBlurPass) {
        const speedKmhBlur = Math.abs(playerState.speed) * 3.6;
        const blurT = THREE.MathUtils.clamp((speedKmhBlur - 135) / 215, 0, 1);
        motionBlurPass.uniforms.uBlurAmount.value =
          !pausedRef.current && raceStarted ? blurT * blurT * 0.0085 : 0.0;
      }
      if (heatHazePass) {
        heatHazePass.uniforms.uTime.value = renderSimTimeMs * 0.001;
        const modeNow = cameraModeRef.current;
        if (modeNow === 'Cockpit') {
          heatHazePass.uniforms.uExhaustStrength.value = 0.0;
        } else {
          const exProj = _carFwd
            .set(
              camPlayerPos.x - Math.sin(camPlayerHeading) * 2.15,
              camPlayerPos.y + 0.42,
              camPlayerPos.z - Math.cos(camPlayerHeading) * 2.15
            )
            .project(camera);
          const inView = exProj.z < 1.0 && Math.abs(exProj.x) < 1.1 && Math.abs(exProj.y) < 1.1;
          heatHazePass.uniforms.uExhaustUv.value.set(exProj.x * 0.5 + 0.5, exProj.y * 0.5 + 0.5);
          heatHazePass.uniforms.uExhaustStrength.value =
            inView && !pausedRef.current ? 0.45 + exhaustDrive * 0.55 : 0.0;
        }
      }
      renderer.info.reset();
      if (ultraComposer) {
        ultraComposer.render();
      } else {
        renderer.render(scene, camera);
      }
      lastJsTimeMs = +(performance.now() - frameStartCpu).toFixed(2);

      // Sync HUD ~20 times/sec & expose lightweight perf stats for verification
      if (now - lastHudSync > 65) {
        lastHudSync = now;
        const frameMsNow = +(frameDt * 1000).toFixed(2);
        if (timingDebugRef.current) {
          const fmt = (ms: number) => {
            const s = ms / 1000;
            const m = Math.floor(s / 60);
            const sec = Math.floor(s % 60);
            const mil = Math.floor(ms % 1000);
            return `${m}:${String(sec).padStart(2, '0')}.${String(mil).padStart(3, '0')}`;
          };
          const driftMs = raceClockMs - realRaceClockMs;
          const fpsNow = frameDt > 0.0001 ? Math.round(1 / frameDt) : 0;
          const wt = playerState.dyn.wheelTempsC;
          const texMemMb = (getCachedTextureMemoryBytes() / (1024 * 1024)).toFixed(1);
          timingDebugRef.current.textContent =
            `SIM ${fmt(raceClockMs)} | REAL ${fmt(realRaceClockMs)} | DRIFT ${driftMs >= 0 ? '+' : ''}${driftMs.toFixed(1)}ms | STEPS ${simStepsTotal} (120Hz)` +
            ` | ${fpsNow} FPS (${frameMsNow}ms) | ${renderer.info.render.calls} CALLS | ${Math.round(renderer.info.render.triangles / 1000)}k TRIS | ${renderer.info.memory.textures} TEX | ${texMemMb}MB GPU` +
            ` | ${dynWeather.currentMode} WET ${Math.round(avgWetness * 100)}% RAIN ${Math.round(dynWeather.rainIntensity * 100)}% TRACK ${Math.round(dynWeather.trackTempC)}°C` +
            ` | TYRES FL:${Math.round(wt[0])}° FR:${Math.round(wt[1])}° RL:${Math.round(wt[2])}° RR:${Math.round(wt[3])}°`;
        }
        (window as unknown as Record<string, unknown>).__indusPerfStats = {
          quality: qualityPreset,
          triangles: renderer.info.render.triangles,
          calls: renderer.info.render.calls,
          textures: renderer.info.memory.textures,
          textureMemoryMB: +(getCachedTextureMemoryBytes() / (1024 * 1024)).toFixed(2),
          frameTimeMs: frameMsNow,
          jsTimeMs: lastJsTimeMs,
          renderScale: dynResScale,
          boundGuess: lastJsTimeMs > frameMsNow * 0.65 ? 'CPU-bound' : 'GPU-bound',
        };
        const ranked = [...racers].sort((a, b) => {
          if (a.finished && b.finished) return a.finishTimeMs - b.finishTimeMs;
          if (a.finished) return -1;
          if (b.finished) return 1;
          return getRaceProgress(b) - getRaceProgress(a);
        });
        const playerRankIdx = ranked.findIndex((r) => r.isPlayer);
        const playerPos = playerRankIdx + 1;
        if (raceStarted && playerPos < prevPlayerPosRank) {
          crowdBoostTimer = 2.0; // Crowd cheers on overtake!
        }
        prevPlayerPosRank = playerPos;

        let gapAheadMs: number | null = null;
        if (raceStarted && playerRankIdx > 0) {
          const ahead = ranked[playerRankIdx - 1];
          const progressGap = Math.max(0, getRaceProgress(ahead) - getRaceProgress(playerState));
          const distMeters = (progressGap / totalSamples) * builtTrack.totalLength;
          const refSpeed = Math.max(22, Math.abs(playerState.speed), Math.abs(ahead.speed));
          gapAheadMs = Math.round((distMeters / refSpeed) * 1000);
        }

        let ghostGapSec: number | null = null;
        if (ghostState) {
          const playerMetersFromStart =
            ((getRaceProgress(playerState) - totalSamples) / totalSamples) * builtTrack.totalLength;
          const deltaMeters = ghostState.totalMeters - playerMetersFromStart;
          const refSpeed = Math.max(24, ghostState.speed, Math.abs(playerState.speed));
          ghostGapSec = +(deltaMeters / refSpeed).toFixed(1);
        }

        if (raceStarted && playerPos === 1 && simTimeMs > 1800) {
          playerLedAnyLap = true;
        }
        if (raceStarted && !playerState.finished && storyChapterRef.current) {
          if (playerState.lap >= raceConfig.laps) {
            fireCampaignRadio('finalLap');
          }
          if (simTimeMs > 2800 && Math.abs(playerState.speed) > 10) {
            const rivalCloseDist = racers.some(
              (r) => !r.isPlayer && r.pos.distanceTo(playerState.pos) < 30
            );
            if (rivalCloseDist) {
              fireCampaignRadio('teoMid');
            }
          }
        }

        if (storyChapterRef.current) {
          setStoryEventUi({
            ch4HoldStopActive,
            ch4HoldStopProgress,
            ch4RescuedNotice,
            ch6StrategyChoiceVisible: ch6StrategyPromptShown && ch6StrategyChosen === null,
            ch6StrategyChosen,
            ch6ErsFaultActive: ch6ErsFaultTriggered,
            ch6ErsChargesRemaining,
            ch6StyxPhase,
            ch6StyxOutsideProgress,
          });
        }

        const nearestPitInfo = isRealRace ? findNearestPitStation() : null;
        const nearAnyPit =
          isRealRace &&
          !isPitting &&
          pitCooldown <= 0 &&
          nearestPitInfo !== null &&
          nearestPitInfo.sampleDelta <= pitQuickSamples &&
          (fuelPct < 94 || tyrePct < 94);

        const curLapDisplayMs = raceStarted
          ? Math.max(
              0,
              (playerState.finished ? playerState.finishTimeMs : raceClockMs) -
                playerState.lapStartMs
            )
          : 0;
        const refBestLapMs = playerState.bestLapMs ?? playerSavedBestLapMs;
        let deltaMs: number | null = null;
        if (raceStarted && !playerState.finished && refBestLapMs !== null && curLapDisplayMs > 120) {
          const lapFrac = Math.min(0.9999, Math.max(0, playerState.sampleIdx / totalSamples));
          let refTimeAtFrac = refBestLapMs * lapFrac;
          if (playerBestTraceMs && playerBestTraceMs.length === TRACE_BINS) {
            const exactBin = lapFrac * TRACE_BINS;
            const b0 = Math.min(TRACE_BINS - 1, Math.floor(exactBin));
            const b1 = Math.min(TRACE_BINS - 1, b0 + 1);
            const frac = exactBin - b0;
            const t0 = playerBestTraceMs[b0] || refBestLapMs * (b0 / TRACE_BINS);
            const t1 = b1 > b0 ? (playerBestTraceMs[b1] || refBestLapMs) : refBestLapMs;
            refTimeAtFrac = t0 + (t1 - t0) * frac;
          }
          deltaMs = curLapDisplayMs - refTimeAtFrac;
        }
        const displayedSectors: [number | null, number | null, number | null] =
          playerCurrentSector === 1 && playerLastCompletedSectorsMs[0] !== null && curLapDisplayMs < 3500
            ? playerLastCompletedSectorsMs
            : playerCurrentSectorsMs;

        lastKnownDeltaMs = deltaMs;
        lastKnownPlayerPos = playerPos;

        dashDataRef.current.position = playerPos;
        dashDataRef.current.totalRacers = totalRacers;
        dashDataRef.current.tyreCompound = activeTyre;
        dashDataRef.current.tyrePct = Math.round(tyrePct);
        dashDataRef.current.fuelPct = Math.round(fuelPct);
        dashDataRef.current.sector = playerCurrentSector;

        setTelemetry({
          speedKmh: Math.round(Math.abs(playerState.speed) * 3.6),
          rpmRatio,
          gear: gearNum,
          lap: playerState.lap,
          totalLaps: raceConfig.laps,
          position: playerPos,
          totalRacers,
          currentLapMs: curLapDisplayMs,
          lastLapMs: playerLastLapMs,
          bestLapMs: refBestLapMs,
          deltaMs,
          currentSector: playerCurrentSector,
          sectorTimesMs: displayedSectors,
          bestSectorsMs: playerBestSectorsMs,
          overallBestSectorsMs: [...overallBestSectorsMs],
          gapAheadMs,
          ghostGapSec,
          ghostBestLapMs: ghostState ? ghostState.bestLapMs ?? ghostState.expectedLapMs : null,
          ghostActive: Boolean(ghostState) && (showVisualGhost || Boolean(activeTrial?.requireBeatGhostLap)),
          resetPenaltyMs: 0,
          penaltyMs: 0,
          lapInvalid: false,
          damageLevel: 0,
          gripPenaltyActive: false,
          penaltyToast: null,
          drsAvailable:
            raceStarted &&
            !playerState.finished &&
            playerState.speed > 25 &&
            (!ch6ErsFaultTriggered || ch6ErsChargesRemaining > 0),
          drsActive: drsBoost > 0,
          cameraMode: cameraModeRef.current,
          minimapPoints,
          pitDots,
          racerDots: racers.map((r) => ({
            ...toMapCoord(r.pos.x, r.pos.z),
            isPlayer: r.isPlayer,
          })),
          isRealRace,
          fuelPct: Math.round(fuelPct),
          tyrePct: Math.round(tyrePct),
          tyreCompound: activeTyre,
          wheelTempsC: [...playerState.dyn.wheelTempsC] as [number, number, number, number],
          wheelWearPct: [...playerState.dyn.wheelWearPct] as [number, number, number, number],
          tyreCliffWarning: playerState.dyn.tyreCliffActive,
          tyreBlistering: playerState.dyn.tyreBlistering,
          tyrePunctureWheel: playerState.dyn.punctureWheel,
          slowPitStop: slowPitStopActive,
          weatherMode: dynWeather.currentMode,
          rainIntensity: dynWeather.rainIntensity,
          trackWetness: avgWetness,
          weatherForecast: dynWeather.forecastText,
          trackTempC: Math.round(dynWeather.trackTempC),
          isPitting,
          pitProgress: isPitting ? Math.min(1, pitTimer / activePitDurationSec) : 0,
          pitStopsDone,
          activePitId: isPitting
            ? activePitStation?.id ?? null
            : nearAnyPit
              ? nearestPitInfo!.station.id
              : null,
          canQuickPit: nearAnyPit,
        });
      }
    };

    animId = requestAnimationFrame(animate);

    return () => {
      effectDisposed = true;
      ultraDisposed = true;
      cancelAnimationFrame(animId);
      if (goBannerTimeout !== null) clearTimeout(goBannerTimeout);
      if (radioTimeout !== null) window.clearTimeout(radioTimeout);
      setRadioToast(null);
      quickPitTriggerRef.current = null;
      resetCarTriggerRef.current = null;
      soundEngine.stopEngine();
      soundEngine.stopCrowd();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);
      window.visualViewport?.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('orientationchange', onOrientationPause);
      window.screen?.orientation?.removeEventListener?.('change', onOrientationPause);
      renderer.domElement.removeEventListener('touchstart', onCockpitTouchStart);
      renderer.domElement.removeEventListener('touchmove', onCockpitTouchMove);
      renderer.domElement.removeEventListener('touchend', onCockpitTouchEnd);
      renderer.domElement.removeEventListener('touchcancel', onCockpitTouchEnd);
      mirrorLeftTarget?.dispose();
      mirrorRightTarget?.dispose();
      mirrorLeftMat?.dispose();
      mirrorRightMat?.dispose();
      playerState.rig.wheelDashboard?.dispose();
      smokeSystem.dispose();
      cloudSystem.dispose();
      contactShadowGeo.dispose();
      contactShadowMat.dispose();
      csm?.remove();
      csm?.dispose();
      gtaoPass?.dispose();
      bloomPass?.dispose();
      outputPass?.dispose();
      ultraComposer?.dispose();
      builtTrack.dispose();
      envRT?.dispose();
      scene.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        if (mesh.material) {
          const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          materials.forEach((material) => {
            for (const value of Object.values(material)) {
              if (value instanceof THREE.Texture && !value.userData?.sharedCached) {
                value.dispose();
              }
            }
            if (!material.userData?.sharedCached) {
              material.dispose();
            }
          });
        }
      });
      configureAtmosphericFogShader({ enabled: false });
      renderer.dispose();
      renderer.forceContextLoss();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [raceConfig, carUpgrades, raceKey]);

  const handleRestart = () => {
    setIsPaused(false);
    setResults(null);
    setStoryResult(null);
    setRadioToast(null);
    setEarnedCredits(0);
    setTelemetry((prev) => ({
      ...prev,
      penaltyMs: 0,
      resetPenaltyMs: 0,
      lapInvalid: false,
      damageLevel: 0,
      gripPenaltyActive: false,
      penaltyToast: null,
      currentLapMs: 0,
      deltaMs: null,
    }));
    setRaceKey((k) => k + 1);
  };

  return (
    <div
      style={{ height: 'var(--app-height, 100dvh)' }}
      className="race-canvas-root fixed inset-0 w-full bg-[#090A0C] overflow-hidden select-none"
    >
      <div ref={containerRef} className="race-canvas-root fixed inset-0 w-full h-full" />
      {showTimingDebug && (
        <div
          ref={timingDebugRef}
          className="pointer-events-none fixed top-2 left-1/2 -translate-x-1/2 z-50 px-3 py-1 rounded bg-black/85 border border-cyan-400/50 font-mono-tech text-[11px] text-cyan-300 whitespace-nowrap"
        >
          SIM 0:00.000 | REAL 0:00.000 | DRIFT +0.0ms | STEPS 0 (120Hz)
        </div>
      )}
      <RaceHUD
        telemetry={telemetry}
        showMinimap={settings.showMinimap}
        showTouchControls={showTouchControls}
        touchSteeringMode={settings.touchSteeringMode ?? 'Buttons'}
        touchControlSize={settings.touchControlSize ?? 'M'}
        touchControlOpacity={settings.touchControlOpacity ?? 45}
        touchLeftHanded={Boolean(settings.touchLeftHanded)}
        touchHaptics={settings.touchHaptics ?? true}
        cockpitHud={settings.cockpitHud ?? 'Minimal'}
        dashStyle={settings.dashStyle ?? 'Wrap-around'}
        speedUnit={settings.speedUnit ?? 'kmh'}
        dashDataRef={dashDataRef}
        manualTransmission={settings.transmissionMode === 'Manual'}
        touchStateRef={touchStateRef}
        countdownLights={countdownLights}
        goBanner={goBanner}
        radioToast={radioToast}
        storyEventUi={storyChapter ? storyEventUi : undefined}
        graphicsQuality={settings.graphicsQuality}
        isPaused={isPaused}
        results={results}
        earnedCredits={earnedCredits}
        storyChapter={storyChapter}
        trialChapter={trialChapter}
        storyResult={storyResult}
        helmetConfig={helmetConfig}
        skipStoryDialogue={Boolean(settings.skipStoryDialogue)}
        onMarkCutsceneSeen={onMarkCutsceneSeen}
        onOpenGarageCar={onOpenGarageCar}
        driverName={storyChapter || trialChapter ? NR_CHARACTER_PROFILE.name : driverName}
        trackName={storyChapter ? storyChapter.trackDisplayName : getTrackById(raceConfig.trackId).name}
        raceMeta={`${raceConfig.raceCategory} · ${raceConfig.difficulty} · ${raceConfig.laps}L`}
        onSelectPitTyre={(compound) => {
          nextPitTyreRef.current = compound;
        }}
        onQuickPit={() => quickPitTriggerRef.current?.()}
        onResetCar={() => resetCarTriggerRef.current?.()}
        onPause={() => setIsPaused((prev) => !prev)}
        onResume={() => setIsPaused(false)}
        onRestart={handleRestart}
        onPostCutsceneOpenChange={setPostCutsceneOpen}
        onStoryHoldStopChange={(holding) => {
          storyHoldStopBtnRef.current = holding;
        }}
        onStoryStrategyChoice={(choice) => {
          storyStrategyHandlerRef.current?.(choice);
        }}
        onStoryStyxOutsideChange={(holding) => {
          storyStyxOutsideBtnRef.current = holding;
        }}
        onStoryStyxDeploy={() => {
          storyStyxDeployHandlerRef.current?.();
        }}
        onNextStoryChapter={
          storyResult?.nextChapterId && onLaunchStoryChapter
            ? () => {
                setResults(null);
                setStoryResult(null);
                onLaunchStoryChapter(storyResult.nextChapterId!);
              }
            : undefined
        }
        onExitToMenu={onExitToMenu}
        onCycleCamera={() => {
          const idx = CAMERA_ORDER.indexOf(settings.cameraMode);
          onUpdateCameraMode(CAMERA_ORDER[(idx + 1) % CAMERA_ORDER.length]);
        }}
        onLookBackChange={(active) => {
          cockpitLookBackRef.current = active;
        }}
      />
    </div>
  );
};
