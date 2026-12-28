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
import { FORMULA_CARS, TYRE_COMPOUNDS, getCarById, getUpgradedCarSpecs } from '../../data/cars';
import { getHelmetColors, NR_CHARACTER_PROFILE } from '../../data/characters';
import { getTrackById } from '../../data/tracks';
import { buildFormulaCar, FormulaCarRig } from '../../engine/carBuilder';
import {
  CarDynamicState,
  createInitialCarDynamicState,
  getWorldVelocity,
  shapeSteeringInput,
  stepCarDynamics,
} from '../../engine/carPhysics';
import { createSoftSmokeSystem } from '../../engine/smokeParticles';
import { clampAnisotropy, getCachedTextureMemoryBytes } from '../../engine/proceduralTextures';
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
  maxCheckpoint: number; // 0..3 quarter checkpoints to prevent reverse crossing
  lapStartMs: number;
  bestLapMs: number | null;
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
    resetPenaltyMs: 0,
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
  const storyHoldStopBtnRef = useRef(false);
  const storyStyxOutsideBtnRef = useRef(false);
  const storyStrategyHandlerRef = useRef<((choice: 'undercut' | 'overcut') => void) | null>(null);
  const storyStyxDeployHandlerRef = useRef<(() => void) | null>(null);
  const pendingRestartPenaltyMsRef = useRef(0);
  const currentPlayerLapRef = useRef(1);

  useEffect(() => {
    pendingRestartPenaltyMsRef.current = 0;
    currentPlayerLapRef.current = 1;
  }, [storyChapter?.id, trialChapter?.id]);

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
    const weatherMode = activeCampaign?.weather ?? activeTrial?.weather ?? 'dry';
    const isWetWeather = weatherMode === 'wet';
    const timeOfDay = activeCampaign?.timeOfDay ?? activeTrial?.timeOfDay ?? raceConfig.timeOfDay ?? 'Evening';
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
    if (isUltraMonza) {
      csm = new CSM({
        maxFar: 220,
        cascades: 3,
        mode: 'practical',
        parent: scene,
        shadowMapSize: 2048,
        shadowBias: -0.00025,
        lightMargin: 60,
        lightNear: 1,
        lightFar: 420,
        lightDirection: sunOffset.clone().negate().normalize(),
        lightIntensity: isWetWeather ? 1.25 : sunIntensity,
        camera,
      });
      csm.fade = true;
      csm.lights.forEach((l) => {
        l.color.setHex(sunColor);
        l.shadow.normalBias = 0.018;
      });
    } else {
      if (!isLow && !isMobileScreen) {
        sun.castShadow = true;
        const shadowSize = isHigh ? 1536 : 1024;
        sun.shadow.mapSize.width = shadowSize;
        sun.shadow.mapSize.height = shadowSize;
        sun.shadow.camera.near = 15;
        sun.shadow.camera.far = 150;
        sun.shadow.bias = -0.00025;
        sun.shadow.normalBias = 0.014;
        const d = isHigh ? 28 : 22;
        sun.shadow.camera.left = -d;
        sun.shadow.camera.right = d;
        sun.shadow.camera.top = d;
        sun.shadow.camera.bottom = -d;
      }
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
      { isMobile: isMobileScreen, quality: qualityPreset, weather: weatherMode }
    );
    scene.add(builtTrack.group);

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
    const weatherGripMult = isWetWeather ? 0.8 : 1.0;
    const powerMult = activeTrial?.powerMultiplier ?? 1.0;
    const steeringPenaltyMult = activeTrial?.steeringMultiplier ?? 1.0;
    const restartPenaltyMsPerHit = (activeTrial?.restartPenaltyAfterLap1Sec ?? 0) * 1000;
    let resetPenaltyMs = pendingRestartPenaltyMsRef.current;
    pendingRestartPenaltyMsRef.current = 0;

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
    const sprayGeo = isHigh && isWetWeather ? new THREE.ConeGeometry(0.28, 1.85, 6) : null;
    if (sprayGeo) {
      sprayGeo.rotateX(-Math.PI / 2);
    }
    const sprayBaseMat =
      isHigh && isWetWeather
        ? new THREE.MeshBasicMaterial({
            color: 0xd8e2ee,
            transparent: true,
            opacity: 0.28,
            depthWrite: false,
          })
        : null;

    const spawnRacer = (
      id: string,
      name: string,
      carDef: typeof playerCar,
      isPlayer: boolean,
      gridIndex: number,
      aiFactor: number
    ) => {
      const rig = buildFormulaCar(carDef, {
        castShadow: isPlayer && !isLow && !isMobileScreen,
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
      });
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
        maxCheckpoint: 0,
        lapStartMs: 0,
        bestLapMs: null,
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

    // Rain particle curtain for Wet mode ONLY on Medium and High (disabled completely on Low preset)
    const rainCount = isWetWeather && !isLow ? (isHigh ? 750 : 380) : 0;
    let rainPoints: THREE.Points | null = null;
    let rainPositions: Float32Array | null = null;
    if (rainCount > 0) {
      rainPositions = new Float32Array(rainCount * 3);
      for (let i = 0; i < rainCount; i++) {
        rainPositions[i * 3] = (Math.random() - 0.5) * 90;
        rainPositions[i * 3 + 1] = Math.random() * 26;
        rainPositions[i * 3 + 2] = (Math.random() - 0.5) * 90;
      }
      const rainGeo = new THREE.BufferGeometry();
      rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
      const rainMat = new THREE.PointsMaterial({
        color: 0xcbd5e1,
        size: isHigh ? 0.2 : 0.17,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      });
      rainPoints = new THREE.Points(rainGeo, rainMat);
      rainPoints.frustumCulled = false;
      scene.add(rainPoints);
    }

    const playerState = racers.find((r) => r.isPlayer)!;

    const getRaceProgress = (r: RacerState): number => {
      const adjustedSample =
        r.lap === 1 && r.maxCheckpoint === 0 && r.sampleIdx > totalSamples * 0.75
          ? r.sampleIdx - totalSamples
          : r.sampleIdx;
      return r.lap * totalSamples + adjustedSample;
    };

    // Real Race Strategy State (Fuel, Tyre Compound & Wear, Pit Stops)
    let fuelPct = 100;
    let tyrePct = 100;
    let activeTyre: TyreCompound = raceConfig.startingTyre ?? 'Medium';
    nextPitTyreRef.current = activeTyre;
    const syncTyreRingColor = (rig: FormulaCarRig, compound: TyreCompound) => {
      const hex = TYRE_COMPOUNDS[compound].color;
      rig.tyreCompoundRingMats?.forEach((mat) => {
        mat.color.set(hex);
      });
    };
    syncTyreRingColor(playerState.rig, activeTyre);
    let isPitting = false;
    let activePitStation: PitStation | null = null;
    let pitTimer = 0;
    const PIT_DURATION_SEC = 3.0;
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

    const applyInRaceResetPenalty = () => {
      if (restartPenaltyMsPerHit > 0 && playerState.lap >= 2 && !playerState.finished) {
        resetPenaltyMs += restartPenaltyMsPerHit;
      }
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
      } else if (code === 'KeyE' && !pausedRef.current) {
        pendingShiftUp = true;
      } else if (code === 'KeyQ' && !pausedRef.current) {
        pendingShiftDown = true;
      } else if (code === 'KeyC') {
        const idx = CAMERA_ORDER.indexOf(cameraModeRef.current);
        const next = CAMERA_ORDER[(idx + 1) % CAMERA_ORDER.length];
        cameraModeRef.current = next;
        onUpdateCameraModeRef.current(next);
      } else if (code === 'KeyB' && isRealRace && !pausedRef.current) {
        const { station, sampleDelta } = findNearestPitStation();
        if (sampleDelta <= pitQuickSamples && pitCooldown <= 0 && (fuelPct < 94 || tyrePct < 94)) {
          startPitStop(station);
        }
      } else if (code === 'Digit1' && isPitting) {
        nextPitTyreRef.current = 'Soft';
      } else if (code === 'Digit2' && isPitting) {
        nextPitTyreRef.current = 'Medium';
      } else if (code === 'Digit3' && isPitting) {
        nextPitTyreRef.current = 'Hard';
      } else if (code === 'Digit1') {
        storyStrategyHandlerRef.current?.('undercut');
      } else if (code === 'Digit2') {
        storyStrategyHandlerRef.current?.('overcut');
      } else if (code === 'Space') {
        storyStyxDeployHandlerRef.current?.();
      } else if (code === 'KeyR' && !pausedRef.current && !isPitting) {
        applyInRaceResetPenalty();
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
      applyInRaceResetPenalty();
      currentLapInvalid = true;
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
    let playerSectorStartMs = 0;
    let playerCurrentSector: 1 | 2 | 3 = 1;
    const playerCurrentTraceMs = new Array<number>(TRACE_BINS).fill(0);
    let playerLastTraceBin = -1;
    let crashPenaltyMs = 0;
    let crashCooldownSec = 0;
    let gripPenaltyTimerSec = 0;
    let carDamageLevel = 0;
    let currentLapInvalid = false;
    let offTrackCutTimerSec = 0;
    let isTouchingWall = false;
    let pendingPenaltyToast: {
      text: string;
      severity: 'light' | 'medium' | 'heavy' | 'cut';
      expiresAt: number;
      key: number;
    } | null = null;
    let simTimeMs = 0;
    let raceClockMs = 0;
    let stepRaceClockMs = 0;

    const triggerPenaltyToast = (
      text: string,
      severity: 'light' | 'medium' | 'heavy' | 'cut'
    ) => {
      pendingPenaltyToast = {
        text,
        severity,
        expiresAt: simTimeMs + 3200,
        key: Date.now() + Math.random(),
      };
    };

    const handleCrashImpact = (impactKmh: number) => {
      if (
        !raceStarted ||
        playerState.finished ||
        isPitting ||
        crashCooldownSec > 0 ||
        impactKmh < 38
      ) {
        return;
      }
      crashCooldownSec = 2.0;
      if (impactKmh < 95) {
        // Light impact: brief speed loss
        playerState.dyn.speedMs *= 0.74;
        playerState.dyn.vLat *= 0.5;
        playerState.speed = playerState.dyn.speedMs;
        smokeSystem.emitCrashBurst({
          wx: playerState.pos.x,
          wy: playerState.pos.y,
          wz: playerState.pos.z,
          vx: Math.sin(playerState.heading) * playerState.speed,
          vz: Math.cos(playerState.heading) * playerState.speed,
          severity: 'light',
        });
        triggerPenaltyToast('LIGHT IMPACT — SPEED LOSS', 'light');
      } else if (impactKmh < 165) {
        // Medium impact: +3s and temporary reduced grip
        crashPenaltyMs += 3000;
        gripPenaltyTimerSec = 6.0;
        playerState.dyn.speedMs *= 0.55;
        playerState.dyn.vLat *= 0.4;
        playerState.speed = playerState.dyn.speedMs;
        smokeSystem.emitCrashBurst({
          wx: playerState.pos.x,
          wy: playerState.pos.y,
          wz: playerState.pos.z,
          vx: Math.sin(playerState.heading) * playerState.speed,
          vz: Math.cos(playerState.heading) * playerState.speed,
          severity: 'medium',
        });
        triggerPenaltyToast('MEDIUM CRASH: +3s PENALTY & REDUCED GRIP', 'medium');
      } else {
        // Heavy impact: +5s, car damage, invalidates lap, and resets safely (never moves forward)
        crashPenaltyMs += 5000;
        carDamageLevel = Math.min(3, carDamageLevel + 1);
        currentLapInvalid = true;
        smokeSystem.emitCrashBurst({
          wx: playerState.pos.x,
          wy: playerState.pos.y,
          wz: playerState.pos.z,
          vx: Math.sin(playerState.heading) * playerState.speed,
          vz: Math.cos(playerState.heading) * playerState.speed,
          severity: 'heavy',
        });
        const safeResetIdx = playerState.sampleIdx > 0 ? playerState.sampleIdx - 1 : 0;
        resetRacerToTrackSample(playerState, safeResetIdx, 12);
        triggerPenaltyToast('HEAVY CRASH: +5s PENALTY, DAMAGE & RESET', 'heavy');
      }
    };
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

    // Attach Cascaded Shadow Maps (Ultra) & EffectComposer (Subtle Bloom + Speed Motion Blur + Filmic Output on High/Ultra)
    if (isUltraMonza && csm) {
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
      if (ultraComposer) {
        ultraComposer.render();
      } else {
        renderer.render(scene, camera);
      }
    }

    const FIXED_DT = 1 / 120;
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
    const desiredCamPos = new THREE.Vector3();
    const desiredLook = new THREE.Vector3();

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

      if (pitCooldown > 0) pitCooldown = Math.max(0, pitCooldown - dt);
      if (crowdBoostTimer > 0) crowdBoostTimer = Math.max(0, crowdBoostTimer - dt);
      if (crashCooldownSec > 0) crashCooldownSec = Math.max(0, crashCooldownSec - dt);
      if (gripPenaltyTimerSec > 0) gripPenaltyTimerSec = Math.max(0, gripPenaltyTimerSec - dt);

      // Handle active Pit Stop sequence in Real Race
      if (isPitting && activePitStation) {
        pitTimer += dt;
        fuelPct = Math.min(100, (pitTimer / PIT_DURATION_SEC) * 100);
        playerState.speed = 0;
        if (pitTimer >= PIT_DURATION_SEC) {
          isPitting = false;
          fuelPct = 100;
          tyrePct = 100;
          carDamageLevel = 0;
          gripPenaltyTimerSec = 0;
          activeTyre = nextPitTyreRef.current;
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
        const puddleFactor = isWetWeather
          ? builtTrack.getPuddleFactor(playerState.pos.x, playerState.pos.z)
          : 0;

        // Check slipstream within 15m behind any ahead car
        let hasSlipstream = false;
        const fwdXNow = Math.sin(playerState.heading);
        const fwdZNow = Math.cos(playerState.heading);
        for (let i = 0; i < racers.length; i++) {
          const other = racers[i];
          if (other.isPlayer) continue;
          const rx = other.pos.x - playerState.pos.x;
          const rz = other.pos.z - playerState.pos.z;
          const along = rx * fwdXNow + rz * fwdZNow;
          if (along > 2.5 && along <= 15.0) {
            const latSep = Math.abs(rx * fwdZNow - rz * fwdXNow);
            if (latSep < 3.0) {
              hasSlipstream = true;
              break;
            }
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
            isWet: isWetWeather,
            puddleFactor,
            hasSlipstream,
            powerMultiplier: powerMult * Math.max(0.82, 1 - carDamageLevel * 0.05),
            steeringMultiplier: steeringPenaltyMult,
            gripMultiplier:
              (gripPenaltyTimerSec > 0 ? 0.78 : 1.0) * Math.max(0.75, 1 - carDamageLevel * 0.07),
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
        if (raceStarted && !playerState.finished && !isPitting) {
          if (offTrack && Math.abs(lateralSigned) > builtTrack.halfWidth + 1.85 && Math.abs(dyn.speedMs) > 12) {
            offTrackCutTimerSec += dt;
            if (offTrackCutTimerSec >= 0.35 && !currentLapInvalid) {
              currentLapInvalid = true;
              triggerPenaltyToast('LAP INVALIDATED — TRACK LIMITS', 'cut');
            }
          } else {
            offTrackCutTimerSec = Math.max(0, offTrackCutTimerSec - dt * 2);
          }
        }
        if (dyn.kerbIntensity > 0.35 || offTrack) {
          if (padConnected && Math.abs(playerState.speed) > 18) {
            triggerGamepadRumble(65, 0.18, 0.24);
          }
          if (showTouchControls && Math.abs(playerState.speed) > 20) {
            pulseTouchHaptic(12);
          }
        }

        // Forgiving non-sticky barrier wall bounce & slide + impact-scaled crash penalty (once per continuous contact)
        const barrierSide: 1 | -1 = lateralSigned >= 0 ? 1 : -1;
        const barrierLimit = builtTrack.getBarrierLimit(playerState.sampleIdx, barrierSide);
        const maxLateral =
          barrierLimit !== null ? Math.max(builtTrack.halfWidth + 1.0, barrierLimit - 0.95) : Infinity;
        if (distFromCenter > maxLateral) {
          const radNormSpeed = Math.abs(
            (wVel.vx * dx + wVel.vz * dz) / Math.max(0.01, distFromCenter)
          );
          const barrierImpactKmh = Math.max(radNormSpeed * 3.6, Math.abs(dyn.speedMs) * 3.6 * 0.55);
          const pushRatio = maxLateral / distFromCenter;
          playerState.pos.x = frame.point.x + dx * pushRatio;
          playerState.pos.z = frame.point.z + dz * pushRatio;
          dyn.speedMs *= Math.exp(-3.2 * dt);
          dyn.vLat *= Math.exp(-8.0 * dt);
          dyn.yawRate *= Math.exp(-10.0 * dt);
          playerState.speed = dyn.speedMs;
          if (!isTouchingWall) {
            isTouchingWall = true;
            handleCrashImpact(barrierImpactKmh);
          }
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
        } else if (distFromCenter < maxLateral - 0.18) {
          isTouchingWall = false;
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
          const tyreMult = compound.wearMult * (0.45 + speedNormLocal * 0.65 + cornerStress);
          tyrePct = Math.max(0, tyrePct - baseTyreWearPerSec * tyreMult * dt);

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
        const wetAiCorner = isWetWeather ? 0.91 : 1.0;
        const cornerSpeedTarget = Math.min(
          aiCornerSpeeds[r.sampleIdx],
          aiCornerSpeeds[cornerIdx]
        );
        const aiTopSpeed = Math.min(
          370 / 3.6,
          cornerSpeedTarget * r.aiTargetSpeedFactor * wetAiCorner
        );
        const aiBraking = r.speed > aiTopSpeed + 1.2 && r.speed > 12;
        if (r.speed < aiTopSpeed) {
          const aiSpeedFrac = Math.max(0, r.speed) / Math.max(1, maxSpeedMs);
          const effAiAccel =
            accelRate *
            (aggressiveAi ? 1.04 : 1.0) *
            Math.max(0.45, 1 - 0.34 * aiSpeedFrac * aiSpeedFrac);
          r.speed = Math.min(aiTopSpeed, r.speed + effAiAccel * dt);
        } else {
          r.speed = Math.max(aiTopSpeed, r.speed - brakeRate * 0.72 * weatherGripMult * dt);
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
            if (a.isPlayer || b.isPlayer) {
              const pRacer = a.isPlayer ? a : b;
              const aiRacer = a.isPlayer ? b : a;
              const toAiX = (aiRacer.pos.x - pRacer.pos.x) / dist;
              const toAiZ = (aiRacer.pos.z - pRacer.pos.z) / dist;
              const pvx = pRacer.speed * Math.sin(pRacer.heading);
              const pvz = pRacer.speed * Math.cos(pRacer.heading);
              const avx = aiRacer.speed * Math.sin(aiRacer.heading);
              const avz = aiRacer.speed * Math.cos(aiRacer.heading);
              const relClosingMs = (pvx - avx) * toAiX + (pvz - avz) * toAiZ;
              const playerClosingMs = pvx * toAiX + pvz * toAiZ;
              const aiClosingMs = -(avx * toAiX + avz * toAiZ);
              if (relClosingMs > 0 && playerClosingMs > aiClosingMs) {
                handleCrashImpact(relClosingMs * 3.6);
              }
            }
            a.speed *= 0.96;
            b.speed *= 0.96;
          }
        }
      }

      // Update Arc-Length, Lap & Checkpoint Progress for All Racers (seamless across start/finish wrap)
      racers.forEach((r) => {
        const prevIdx = r.sampleIdx;
        const proj = projectRacerOnSpline(r, prevIdx);
        const nextIdx = proj.i0;
        r.sampleIdx = nextIdx;
        r.arcLength = proj.arcS;

        const quarter = Math.floor((nextIdx / totalSamples) * 4);
        if (quarter === 1 && r.maxCheckpoint === 0) r.maxCheckpoint = 1;
        else if (quarter === 2 && r.maxCheckpoint === 1) r.maxCheckpoint = 2;
        else if (quarter === 3 && r.maxCheckpoint === 2) r.maxCheckpoint = 3;

        if (r.isPlayer && raceStarted && !r.finished) {
          const lapFrac = Math.min(0.9999, Math.max(0, nextIdx / totalSamples));
          const curLapElapsed = stepRaceClockMs - r.lapStartMs;
          const bin = Math.min(TRACE_BINS - 1, Math.floor(lapFrac * TRACE_BINS));
          if (bin > playerLastTraceBin && r.maxCheckpoint >= 0) {
            for (let b = playerLastTraceBin + 1; b <= bin; b++) {
              playerCurrentTraceMs[b] = curLapElapsed;
            }
            playerLastTraceBin = bin;
          }
          if (playerCurrentSector === 1 && lapFrac >= 1 / 3 && r.maxCheckpoint >= 1) {
            const s1 = stepRaceClockMs - playerSectorStartMs;
            playerCurrentSectorsMs[0] = s1;
            if (playerBestSectorsMs[0] === null || s1 < playerBestSectorsMs[0]) {
              playerBestSectorsMs[0] = s1;
            }
            playerSectorStartMs = stepRaceClockMs;
            playerCurrentSector = 2;
          } else if (playerCurrentSector === 2 && lapFrac >= 2 / 3 && r.maxCheckpoint >= 2) {
            const s2 = stepRaceClockMs - playerSectorStartMs;
            playerCurrentSectorsMs[1] = s2;
            if (playerBestSectorsMs[1] === null || s2 < playerBestSectorsMs[1]) {
              playerBestSectorsMs[1] = s2;
            }
            playerSectorStartMs = stepRaceClockMs;
            playerCurrentSector = 3;
          }
        }

        // Crossed start/finish line forward
        if (prevIdx > totalSamples * 0.85 && nextIdx < totalSamples * 0.15 && r.maxCheckpoint >= 2) {
          const lapTime = stepRaceClockMs - r.lapStartMs;
          if (r.isPlayer) {
            if (!currentLapInvalid && (r.bestLapMs === null || lapTime < r.bestLapMs)) {
              r.bestLapMs = lapTime;
            }
            const s3 = stepRaceClockMs - playerSectorStartMs;
            playerCurrentSectorsMs[2] = s3;
            playerLastLapMs = lapTime;
            playerLastCompletedSectorsMs = [...playerCurrentSectorsMs];
            if (!currentLapInvalid) {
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
            currentLapInvalid = false;
            offTrackCutTimerSec = 0;
            playerCurrentSectorsMs = [null, null, null];
            playerSectorStartMs = stepRaceClockMs;
            playerCurrentSector = 1;
            playerCurrentTraceMs.fill(0);
            playerLastTraceBin = -1;
          } else if (r.bestLapMs === null || lapTime < r.bestLapMs) {
            r.bestLapMs = lapTime;
          }
          r.lapStartMs = stepRaceClockMs;
          r.maxCheckpoint = 0;

          if (r.lap >= raceConfig.laps && !r.finished) {
            r.finished = true;
            r.finishTimeMs = stepRaceClockMs;
          } else if (!r.finished) {
            r.lap += 1;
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
          const gLapMs = Math.round(stepRaceClockMs - ghostState.lapStartMs);
          if (gLapMs > 12000 && (ghostState.bestLapMs === null || gLapMs < ghostState.bestLapMs)) {
            ghostState.bestLapMs = gLapMs;
          }
          ghostState.lapStartMs = stepRaceClockMs;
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
          raceClockMs = 0;
          stepRaceClockMs = 0;
          playerSectorStartMs = 0;
          racers.forEach((r) => {
            r.lapStartMs = 0;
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
        applyInRaceResetPenalty();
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
                aiR.lap = raceConfig.laps + 1;
                aiR.finished = true;
                aiR.finishTimeMs = Math.max(1000, raceClockMs - (racers.length - aiIdx) * 420);
              }
            });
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
      const physDt = frameDt * activeTimeScale;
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
        const clockBeforeMs = raceClockMs;
        const clockDeltaMs = frameDt * 1000;
        const clockAfterMs = clockBeforeMs + clockDeltaMs;
        physicsAccumulator += physDt;
        const estSubSteps = Math.max(1, Math.min(16, Math.floor(physicsAccumulator / FIXED_DT)));
        let subSteps = 0;
        while (physicsAccumulator >= FIXED_DT && subSteps < 16) {
          stepRaceClockMs =
            clockBeforeMs + ((subSteps + 1) / estSubSteps) * clockDeltaMs;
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
          subSteps++;
        }
        raceClockMs = clockAfterMs;
        stepRaceClockMs = clockAfterMs;
        if (subSteps >= 16 && physicsAccumulator > FIXED_DT) {
          physicsAccumulator = FIXED_DT * 0.5;
        }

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

          r.rig.wheelPivots.forEach((pivot) => {
            const baseY =
              typeof pivot.userData.baseWheelY === 'number'
                ? pivot.userData.baseWheelY
                : pivot.position.y;
            pivot.position.y = baseY;
          });

          if (r.rig.brakeGlowMats) {
            const heatIntensity = r.brakeHeat * 3.8;
            for (let b = 0; b < r.rig.brakeGlowMats.length; b++) {
              r.rig.brakeGlowMats[b].emissiveIntensity = heatIntensity;
            }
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
            const showSpray = speedNormSpray > 0.04;
            r.sprayMeshes.forEach((mesh) => {
              mesh.visible = showSpray;
              if (showSpray) {
                mesh.scale.set(0.75 + speedNormSpray * 0.6, 0.75 + speedNormSpray * 0.55, 0.6 + speedNormSpray * 1.45);
                const mat = mesh.material as THREE.MeshBasicMaterial;
                mat.opacity = 0.08 + speedNormSpray * 0.24;
              }
            });
          }
        });

        if (rainPoints && rainPositions) {
          const px = playerState.pos.x;
          const py = playerState.pos.y;
          const pz = playerState.pos.z;
          const fallStep = 28 * frameDt;
          for (let i = 0; i < rainCount; i++) {
            const idx3 = i * 3;
            let ry = rainPositions[idx3 + 1] - fallStep;
            if (ry < 0) ry += 26;
            rainPositions[idx3 + 1] = ry;
          }
          rainPoints.position.set(px, py - 1, pz);
          (rainPoints.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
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

        // Brake light, glowing brake discs (following braking + heat), smoke/bottoming burst & exhaust shimmer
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
                isWet: isWetWeather,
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
                isWet: isWetWeather,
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

        // If player finished, show full race scoreboard with realistic finish times/gaps & award prize Rs
        if (playerState.finished && !resultsReported) {
          resultsReported = true;
          const baseSorted = [...racers].sort((a, b) => {
            if (a.finished && b.finished) return a.finishTimeMs - b.finishTimeMs;
            if (a.finished) return -1;
            if (b.finished) return 1;
            return getRaceProgress(b) - getRaceProgress(a);
          });
          const rawPlayerFinishMs = playerState.finishTimeMs;
          const avgLapMs = Math.max(18000, rawPlayerFinishMs / Math.max(1, raceConfig.laps));
          const playerProg = getRaceProgress(playerState);
          const hadesRacer = racers.find((r) => !r.isPlayer && r.name === 'Hades');

          const totalPenaltyMs = resetPenaltyMs + crashPenaltyMs;
          let timedEntries = baseSorted.map((r) => {
            if (r.finished) {
              const totalTimeMs = r.isPlayer ? r.finishTimeMs + totalPenaltyMs : r.finishTimeMs;
              return { racer: r, totalTimeMs };
            }
            const gapSamples = Math.max(1, playerProg - getRaceProgress(r));
            const paceScale = 1 / Math.max(0.65, r.aiTargetSpeedFactor);
            return {
              racer: r,
              totalTimeMs: Math.round(
                rawPlayerFinishMs + (gapSamples / totalSamples) * avgLapMs * paceScale
              ),
            };
          });

          // If Styx outside-line + Deploy QTE succeeded in Ch6, lock exact +0.004s photo finish ahead of Hades
          if (ch6StyxPassWin && hadesRacer) {
            timedEntries = timedEntries.map((entry) => {
              if (entry.racer.isPlayer) {
                return { racer: entry.racer, totalTimeMs: rawPlayerFinishMs + totalPenaltyMs };
              }
              if (entry.racer === hadesRacer) {
                return { racer: entry.racer, totalTimeMs: rawPlayerFinishMs + 4 };
              }
              return {
                racer: entry.racer,
                totalTimeMs: Math.max(entry.totalTimeMs, rawPlayerFinishMs + 1200),
              };
            });
            timedEntries.sort((a, b) => a.totalTimeMs - b.totalTimeMs);
          } else if (totalPenaltyMs > 0) {
            timedEntries.sort((a, b) => a.totalTimeMs - b.totalTimeMs);
          }

          const playerFinishPos = timedEntries.findIndex((entry) => entry.racer.isPlayer) + 1;
          const hadesEntry = timedEntries.find((entry) => entry.racer === hadesRacer);
          const playerTimed = timedEntries.find((entry) => entry.racer.isPlayer);
          const hadesAhead = Boolean(
            hadesEntry && playerTimed && hadesEntry.totalTimeMs < playerTimed.totalTimeMs
          );
          const photoFinishGapSec =
            hadesEntry && playerTimed && !hadesAhead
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
                penaltyMs: totalPenaltyMs,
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
            const finalPlayerBestLapMs =
              playerState.bestLapMs ?? Math.round(rawPlayerFinishMs / Math.max(1, raceConfig.laps));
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
                penaltyMs: totalPenaltyMs,
              }
            );
            setStoryResult(outcome);
          }

          const leaderTimeMs = timedEntries[0]?.totalTimeMs ?? playerState.finishTimeMs;

          setResults(
            timedEntries.map(({ racer: r, totalTimeMs }, idx) => {
              const gapMs = Math.max(0, totalTimeMs - leaderTimeMs);
              const bestLapMs =
                r.bestLapMs ?? Math.round(totalTimeMs / Math.max(1, raceConfig.laps));
              return {
                id: r.id,
                name: r.name,
                carName: r.carName,
                isPlayer: r.isPlayer,
                position: idx + 1,
                totalTimeMs,
                gapMs,
                bestLapMs,
                penaltyMs: r.isPlayer ? totalPenaltyMs : 0,
                finished: true,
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
          isWetWeather
        );

        // Closest AI car proximity for Doppler hum + Distance LOD toggle for AI cars
        const lodDistSqThreshold = isLow ? 42 * 42 : 58 * 58;
        let closestRivalDist = Infinity;
        let closestProfile: EngineSoundProfile = 'v6-hybrid';
        racers.forEach((r) => {
          if (r.isPlayer) return;
          const dSq = r.pos.distanceToSquared(camera.position);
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
        soundEngine.updateSurfaceAudio(0, 0, 0, isWetWeather);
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

      // Dynamic Speed-Widening Camera FOV (+12 deg at top speed), Corner Look-Ahead & Optional Shake
      const desiredFov = baseCameraFov + Math.pow(speedNorm, 1.25) * 12;
      const fovDiff = desiredFov - camera.fov;
      if (Math.abs(fovDiff) > 0.002) {
        camera.fov += fovDiff * (1 - Math.exp(-10 * frameDt));
        camera.updateProjectionMatrix();
      }
      const camAlpha = raceStarted ? THREE.MathUtils.clamp(physicsAccumulator / FIXED_DT, 0, 1) : 1;
      const renderSimTimeMs = simTimeMs + (raceStarted ? camAlpha * FIXED_DT * 1000 : 0);
      const shakeEnabled = settingsRef.current.cameraShake !== false;
      const camPlayerPos = renderPos.lerpVectors(playerState.prevPos, playerState.pos, camAlpha);
      const camPlayerHeading = lerpAngle(playerState.prevHeading, playerState.heading, camAlpha);
      const mode = cameraModeRef.current;

      if (mode === 'Cockpit') {
        const fwdX = Math.sin(camPlayerHeading);
        const fwdZ = Math.cos(camPlayerHeading);
        const shakeAmt =
          shakeEnabled && raceStarted
            ? speedNorm * speedNorm * 0.004 + playerState.dyn.kerbIntensity * 0.014
            : 0;
        desiredCamPos.set(
          camPlayerPos.x + fwdX * 0.15 + Math.sin(renderSimTimeMs * 0.08) * shakeAmt,
          camPlayerPos.y + 0.92 + Math.cos(renderSimTimeMs * 0.11) * shakeAmt,
          camPlayerPos.z + fwdZ * 0.15
        );
        desiredLook.set(
          camPlayerPos.x + fwdX * 18,
          camPlayerPos.y + 0.72,
          camPlayerPos.z + fwdZ * 18
        );
        camera.position.copy(desiredCamPos);
        camera.lookAt(desiredLook);
      } else {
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

      if (csm) {
        camera.updateMatrixWorld();
        if (Math.abs(camera.fov - prevCsmFov) > 1.2) {
          csm.updateFrustums();
          prevCsmFov = camera.fov;
        }
        csm.update();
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
        const targetRays = (timeOfDay === 'Evening' ? 0.24 : 0.16) * edgeFade;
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

        currentPlayerLapRef.current = playerState.lap;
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
          gapAheadMs,
          ghostGapSec,
          ghostBestLapMs: ghostState ? ghostState.bestLapMs ?? ghostState.expectedLapMs : null,
          ghostActive: Boolean(ghostState) && (showVisualGhost || Boolean(activeTrial?.requireBeatGhostLap)),
          resetPenaltyMs,
          penaltyMs: resetPenaltyMs + crashPenaltyMs,
          lapInvalid: currentLapInvalid,
          damageLevel: carDamageLevel,
          gripPenaltyActive: gripPenaltyTimerSec > 0,
          penaltyToast:
            pendingPenaltyToast && simTimeMs < pendingPenaltyToast.expiresAt
              ? {
                  text: pendingPenaltyToast.text,
                  severity: pendingPenaltyToast.severity,
                  key: pendingPenaltyToast.key,
                }
              : null,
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
          isPitting,
          pitProgress: isPitting ? Math.min(1, pitTimer / PIT_DURATION_SEC) : 0,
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
      smokeSystem.dispose();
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
            material.dispose();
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
    if (
      !results &&
      trialChapter?.restartPenaltyAfterLap1Sec &&
      currentPlayerLapRef.current >= 2
    ) {
      pendingRestartPenaltyMsRef.current += trialChapter.restartPenaltyAfterLap1Sec * 1000;
    } else if (results) {
      pendingRestartPenaltyMsRef.current = 0;
    }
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
      <RaceHUD
        telemetry={telemetry}
        showMinimap={settings.showMinimap}
        showTouchControls={showTouchControls}
        touchSteeringMode={settings.touchSteeringMode ?? 'Buttons'}
        touchControlSize={settings.touchControlSize ?? 'M'}
        touchControlOpacity={settings.touchControlOpacity ?? 45}
        touchLeftHanded={Boolean(settings.touchLeftHanded)}
        touchHaptics={settings.touchHaptics ?? true}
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
      />
    </div>
  );
};
