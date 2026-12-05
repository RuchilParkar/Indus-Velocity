import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { FORMULA_CARS, TYRE_COMPOUNDS, getCarById, getUpgradedCarSpecs } from '../../data/cars';
import { getTrackById } from '../../data/tracks';
import { buildFormulaCar, FormulaCarRig } from '../../engine/carBuilder';
import { buildCircuitTrack, PitStation } from '../../engine/trackBuilder';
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
  RaceConfig,
  RaceResultEntry,
  StoryChapter,
  StoryResultSummary,
  TyreCompound,
} from '../../types/game';
import { RaceHUD, RaceTelemetry } from '../race/RaceHUD';
import { TouchDriveState } from '../race/MobileControls';

interface RaceSceneProps {
  raceConfig: RaceConfig;
  carUpgrades: CarUpgrades;
  settings: GameSettings;
  driverName: string;
  storyChapter?: StoryChapter | null;
  onUpdateCameraMode: (mode: CameraMode) => void;
  onRaceComplete: (creditsEarned: number) => void;
  onStoryComplete?: (chapterId: string, finishPosition: number) => StoryResultSummary | null;
  onLaunchStoryChapter?: (chapterId: string) => void;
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
  heading: number;
  speed: number; // m/s
  sampleIdx: number;
  lap: number;
  maxCheckpoint: number; // 0..3 quarter checkpoints to prevent reverse crossing
  lapStartMs: number;
  bestLapMs: number | null;
  finished: boolean;
  finishTimeMs: number;
  laneOffset: number;
  aiTargetSpeedFactor: number;
  aiSteer: number;
}

export const RaceScene: React.FC<RaceSceneProps> = ({
  raceConfig,
  carUpgrades,
  settings,
  driverName,
  storyChapter = null,
  onUpdateCameraMode,
  onRaceComplete,
  onStoryComplete,
  onLaunchStoryChapter,
  onExitToMenu,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [raceKey, setRaceKey] = useState(0);
  const [results, setResults] = useState<RaceResultEntry[] | null>(null);
  const [earnedCredits, setEarnedCredits] = useState<number>(0);
  const [storyResult, setStoryResult] = useState<StoryResultSummary | null>(null);
  const [countdownLights, setCountdownLights] = useState<number>(0); // 1..5 lights, 0 = off/racing, -1 = waiting
  const [goBanner, setGoBanner] = useState(false);

  const driverNameRef = useRef(driverName);
  const storyChapterRef = useRef(storyChapter);
  const onStoryCompleteRef = useRef(onStoryComplete);
  const onUpdateCameraModeRef = useRef(onUpdateCameraMode);
  const onRaceCompleteRef = useRef(onRaceComplete);

  useEffect(() => {
    driverNameRef.current = driverName;
  }, [driverName]);

  useEffect(() => {
    storyChapterRef.current = storyChapter;
  }, [storyChapter]);

  useEffect(() => {
    onStoryCompleteRef.current = onStoryComplete;
  }, [onStoryComplete]);

  useEffect(() => {
    onUpdateCameraModeRef.current = onUpdateCameraMode;
  }, [onUpdateCameraMode]);

  useEffect(() => {
    onRaceCompleteRef.current = onRaceComplete;
  }, [onRaceComplete]);

  useMenuGamepadNavigation(isPaused || Boolean(results));

  const [telemetry, setTelemetry] = useState<RaceTelemetry>({
    speedKmh: 0,
    rpmRatio: 0.15,
    gear: 'N',
    lap: 1,
    totalLaps: raceConfig.laps,
    position: 1,
    totalRacers: 1 + raceConfig.aiCount,
    currentLapMs: 0,
    bestLapMs: null,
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
  const nextPitTyreRef = useRef<TyreCompound>(raceConfig.startingTyre ?? 'Medium');
  const touchStateRef = useRef<TouchDriveState>({
    throttle: false,
    brake: false,
    steerLeft: false,
    steerRight: false,
    drs: false,
  });
  const quickPitTriggerRef = useRef<(() => void) | null>(null);
  const resetCarTriggerRef = useRef<(() => void) | null>(null);

  const isTouchDevice =
    typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0);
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

    const timeOfDay = raceConfig.timeOfDay ?? 'Evening';
    const fogColor =
      timeOfDay === 'Evening'
        ? 0x5c3645
        : timeOfDay === 'Morning'
          ? 0x9ab5cc
          : 0x9fc2e0;
    const fogDensity =
      timeOfDay === 'Evening' ? 0.00038 : timeOfDay === 'Morning' ? 0.00044 : 0.00026;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(fogColor);
    scene.fog = new THREE.FogExp2(fogColor, fogDensity);

    const isPortrait = width < height;
    const camera = new THREE.PerspectiveCamera(isPortrait ? 74 : 64, width / height, 0.15, 5500);

    const isLow = settingsRef.current.graphicsQuality === 'Low';
    const isHigh = settingsRef.current.graphicsQuality === 'High';
    const isMobileScreen = width < 768 || navigator.maxTouchPoints > 0;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isLow,
      powerPreference: 'high-performance',
    });
    const maxDpr = isLow ? 1 : isMobileScreen ? (isHigh ? 1.5 : 1.15) : isHigh ? 1.85 : 1.3;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = timeOfDay === 'Evening' ? 1.22 : 1.12;
    if (isHigh) {
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }

    container.appendChild(renderer.domElement);

    // Time-of-Day Track Lighting
    const hemiSky =
      timeOfDay === 'Evening'
        ? 0xffb885
        : timeOfDay === 'Morning'
          ? 0xcfe4ff
          : 0xeaf4ff;
    const hemiGround = timeOfDay === 'Evening' ? 0x261d33 : 0x2a3638;
    const hemi = new THREE.HemisphereLight(hemiSky, hemiGround, timeOfDay === 'Evening' ? 1.1 : 1.0);
    scene.add(hemi);

    const sunColor =
      timeOfDay === 'Evening'
        ? 0xffb35c
        : timeOfDay === 'Morning'
          ? 0xffe8c8
          : 0xffffff;
    const sun = new THREE.DirectionalLight(sunColor, timeOfDay === 'Evening' ? 2.65 : 2.3);
    if (timeOfDay === 'Evening') {
      sun.position.set(-280, 52, -200);
    } else if (timeOfDay === 'Morning') {
      sun.position.set(240, 82, -160);
    } else {
      sun.position.set(120, 220, 90);
    }
    if (isHigh) {
      sun.castShadow = true;
      sun.shadow.mapSize.width = 1024;
      sun.shadow.mapSize.height = 1024;
      sun.shadow.camera.near = 20;
      sun.shadow.camera.far = 550;
      const d = 160;
      sun.shadow.camera.left = -d;
      sun.shadow.camera.right = d;
      sun.shadow.camera.top = d;
      sun.shadow.camera.bottom = -d;
    }
    const sunOffset = sun.position.clone();
    scene.add(sun);
    scene.add(sun.target);

    if (timeOfDay === 'Evening') {
      // Soft twilight indigo sky-bounce fill from opposite horizon
      const twilightRim = new THREE.DirectionalLight(0x8aa8ff, 0.7);
      twilightRim.position.set(220, 120, 240);
      scene.add(twilightRim);
    }

    // Build Circuit (show 3D Pit Box in Real Race mode)
    const isRealRace = raceConfig.raceCategory === 'Real Race';
    const builtTrack = buildCircuitTrack(
      trackData,
      settingsRef.current.showRacingLine,
      renderer.capabilities.getMaxAnisotropy(),
      timeOfDay,
      isRealRace
    );
    scene.add(builtTrack.group);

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

    const minimapPoints = builtTrack.samples
      .filter((_, i) => i % 4 === 0)
      .map((p) => toMapCoord(p.x, p.z));
    const pitDots = builtTrack.pitStations.map((st) => toMapCoord(st.pos.x, st.pos.z));

    // Spawn Racers on Grid
    const totalSamples = builtTrack.samples.length;
    const isExtreme = raceConfig.difficulty === 'Extreme';
    const difficultyBase =
      raceConfig.difficulty === 'Rookie'
        ? 0.74
        : raceConfig.difficulty === 'Pro'
          ? 0.86
          : raceConfig.difficulty === 'Ace'
            ? 0.96
            : 1.04;

    const standardAiPool = FORMULA_CARS.filter(
      (c) => c.id !== playerCar.id && !c.design.isHyperPrototype
    );
    const hyperBossCar = FORMULA_CARS.find((c) => c.design.isHyperPrototype);
    const racers: RacerState[] = [];
    const totalRacers = 1 + raceConfig.aiCount;

    const spawnRacer = (
      id: string,
      name: string,
      carDef: typeof playerCar,
      isPlayer: boolean,
      gridIndex: number,
      aiFactor: number
    ) => {
      const rig = buildFormulaCar(carDef, isHigh);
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
      const right = new THREE.Vector3().crossVectors(tan, new THREE.Vector3(0, 1, 0)).normalize();
      const laneOffset = (gridIndex % 2 === 0 ? -1 : 1) * 3.0;

      const pos = samplePos.clone().addScaledVector(right, laneOffset);
      const heading = Math.atan2(tan.x, tan.z);

      rig.group.position.copy(pos);
      rig.group.rotation.order = 'YXZ';
      rig.group.rotation.y = heading + Math.PI; // Car mesh faces -Z locally
      rig.group.rotation.x = Math.asin(THREE.MathUtils.clamp(tan.y, -0.35, 0.35));

      racers.push({
        id,
        name,
        carName: carDef.name,
        soundProfile: carDef.soundProfile,
        isPlayer,
        rig,
        pos,
        heading,
        speed: 0,
        sampleIdx: sIdx,
        lap: 1,
        maxCheckpoint: 0,
        lapStartMs: 0,
        bestLapMs: null,
        finished: false,
        finishTimeMs: 0,
        laneOffset,
        aiTargetSpeedFactor: aiFactor,
        aiSteer: 0,
      });
    };

    // AI start ahead of player for exciting overtakes
    for (let i = 0; i < raceConfig.aiCount; i++) {
      const aiCar =
        isExtreme && i === 0 && hyperBossCar && hyperBossCar.id !== playerCar.id
          ? hyperBossCar
          : standardAiPool[i % standardAiPool.length];
      const aiPace = difficultyBase + (i === 0 ? 0.04 : -i * 0.025);
      spawnRacer(
        `ai-${i}`,
        `Driver #${aiCar.number}`,
        aiCar,
        false,
        i,
        aiPace
      );
    }

    // Player starts P4 (or back of grid)
    spawnRacer(
      'player',
      driverNameRef.current || 'Racer',
      playerCar,
      true,
      raceConfig.aiCount,
      1
    );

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

    const startPitStop = (station: PitStation) => {
      if (!isRealRace || isPitting || !raceStarted || playerState.finished) return;
      isPitting = true;
      activePitStation = station;
      pitTimer = 0;
      playerState.pos.copy(station.pos);
      playerState.heading = station.heading;
      playerState.speed = 0;
      soundEngine.playPitWheelGuns();
    };

    // Input handling
    const keys: Record<string, boolean> = {};
    const onKeyDown = (e: KeyboardEvent) => {
      const code = e.code;
      keys[code] = true;

      if (code === 'Escape' || code === 'KeyP') {
        setIsPaused((prev) => !prev);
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
      } else if (isPitting && code === 'Digit1') {
        nextPitTyreRef.current = 'Soft';
      } else if (isPitting && code === 'Digit2') {
        nextPitTyreRef.current = 'Medium';
      } else if (isPitting && code === 'Digit3') {
        nextPitTyreRef.current = 'Hard';
      } else if (code === 'KeyR' && !pausedRef.current && !isPitting) {
        // Reset player car cleanly onto nearest track spline point
        const sPos = builtTrack.samples[playerState.sampleIdx];
        const sTan = builtTrack.tangents[playerState.sampleIdx];
        playerState.pos.copy(sPos);
        playerState.heading = Math.atan2(sTan.x, sTan.z);
        playerState.speed = 0;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keys[e.code] = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.fov = w < h ? 74 : 64;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    quickPitTriggerRef.current = () => {
      if (!isRealRace || pausedRef.current || isPitting) return;
      const { station, sampleDelta } = findNearestPitStation();
      if (sampleDelta <= pitQuickSamples && pitCooldown <= 0 && (fuelPct < 94 || tyrePct < 94)) {
        startPitStop(station);
      }
    };

    resetCarTriggerRef.current = () => {
      if (pausedRef.current || isPitting) return;
      const sPos = builtTrack.samples[playerState.sampleIdx];
      const sTan = builtTrack.tangents[playerState.sampleIdx];
      playerState.pos.copy(sPos);
      playerState.heading = Math.atan2(sTan.x, sTan.z);
      playerState.speed = 0;
    };

    // Start Sequence Timer (5 red lights -> GO!)
    let raceStarted = false;
    let raceStartTimestamp = 0;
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

    // Physics constants derived from selected car specs + installed upgrades
    const effectiveSpecs = getUpgradedCarSpecs(playerCar.specs, carUpgrades);
    const maxSpeedMs = (effectiveSpecs.maxSpeedKmh / 3.6) * 0.92;
    const accelRate = 24 + (effectiveSpecs.acceleration / 100) * 16;
    const brakeRate = 38 + (effectiveSpecs.braking / 100) * 20;
    const steerResponsiveness = 1.65 + (effectiveSpecs.handling / 100) * 0.85;
    let resultsReported = false;
    let lastGear = 'N';
    let crowdBoostTimer = 0;
    let prevPlayerPosRank = totalRacers;

    const findClosestSample = (pos: THREE.Vector3, hintIdx: number): number => {
      let bestIdx = hintIdx;
      let bestDistSq = Infinity;
      // Tight local window keeps spline tracking locked on current branch
      for (let offset = -12; offset <= 12; offset++) {
        const idx = (hintIdx + offset + totalSamples) % totalSamples;
        const d = pos.distanceToSquared(builtTrack.samples[idx]);
        if (d < bestDistSq) {
          bestDistSq = d;
          bestIdx = idx;
        }
      }
      return bestIdx;
    };

    const smoothCamPos = new THREE.Vector3();
    const smoothCamLook = new THREE.Vector3();
    let camInitialized = false;

    // Pre-align initial camera & compile GPU shaders before countdown starts to avoid frame-1 hitch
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
      camInitialized = true;
      renderer.compile(scene, camera);
      renderer.render(scene, camera);
    }

    let animId = 0;
    let lastFrame = performance.now();
    let lastHudSync = 0;
    let goBannerTimeout: number | null = null;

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

    const animate = (now: number) => {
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

      const rawDt = (now - lastFrame) / 1000;
      const dt = !raceStarted && countdownElapsed === 0 ? Math.min(0.016, rawDt) : Math.min(0.05, rawDt);
      lastFrame = now;

      // Countdown Sequence
      if (!raceStarted) {
        countdownElapsed += dt;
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
          raceStartTimestamp = now;
          racers.forEach((r) => {
            r.lapStartMs = now;
          });
          updateStartLights(0);
          setCountdownLights(0);
          setGoBanner(true);
          soundEngine.playCountdownBeep(true);
          goBannerTimeout = window.setTimeout(() => setGoBanner(false), 1200);
        }
      }

      // Gamepad discrete triggers during active session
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
        const sPos = builtTrack.samples[playerState.sampleIdx];
        const sTan = builtTrack.tangents[playerState.sampleIdx];
        playerState.pos.copy(sPos);
        playerState.heading = Math.atan2(sTan.x, sTan.z);
        playerState.speed = 0;
      }

      // Player Controls (Keyboard + Analog Gamepad + Multi-Touch Mobile Controls)
      const touch = touchStateRef.current;
      const kbThrottle = keys['KeyW'] || keys['ArrowUp'] || touch.throttle ? 1 : 0;
      const kbBrake = keys['KeyS'] || keys['ArrowDown'] || touch.brake ? 1 : 0;
      const kbSteer =
        (keys['KeyA'] || keys['ArrowLeft'] || touch.steerLeft ? 1 : 0) -
        (keys['KeyD'] || keys['ArrowRight'] || touch.steerRight ? 1 : 0);
      const rawThrottle = Math.max(kbThrottle, pad.throttle);
      const rawBrake = Math.max(kbBrake, pad.brake);

      const throttle = raceStarted && !playerState.finished ? rawThrottle : 0;
      const brake = raceStarted && !playerState.finished ? rawBrake : 0;
      const drsBoost =
        raceStarted &&
        !playerState.finished &&
        (Boolean(keys['Space']) || pad.drs || touch.drs) &&
        playerState.speed > 25
          ? 1
          : 0;

      const steerInput = THREE.MathUtils.clamp(kbSteer + pad.steer, -1, 1);

      if (raceStarted) {
        if (pitCooldown > 0) pitCooldown = Math.max(0, pitCooldown - dt);
        if (crowdBoostTimer > 0) crowdBoostTimer = Math.max(0, crowdBoostTimer - dt);

        // Handle active Pit Stop sequence in Real Race
        if (isPitting && activePitStation) {
          pitTimer += dt;
          fuelPct = Math.min(100, (pitTimer / PIT_DURATION_SEC) * 100);
          playerState.speed = 0;
          if (pitTimer >= PIT_DURATION_SEC) {
            isPitting = false;
            fuelPct = 100;
            tyrePct = 100;
            activeTyre = nextPitTyreRef.current;
            pitStopsDone += 1;
            pitCooldown = 5.5;
            crowdBoostTimer = 1.8;
            // Release smoothly onto track right ahead of this pit station
            const exitIdx = (activePitStation.sampleIdx + pitExitSteps) % totalSamples;
            const exitTan = builtTrack.tangents[exitIdx];
            playerState.pos.copy(activePitStation.exitPos);
            playerState.heading = Math.atan2(exitTan.x, exitTan.z);
            playerState.sampleIdx = exitIdx;
            playerState.speed = 24;
            activePitStation = null;
            soundEngine.playPitComplete();
          }
        } else {
          // Player Physics (scaled by Real Race tyre compound, tyre wear & fuel state)
          const compound = TYRE_COMPOUNDS[activeTyre];
          const tyreGripScale = isRealRace
            ? compound.gripMult * (0.72 + (tyrePct / 100) * 0.28)
            : 1.0;
          const tyreAccelScale = isRealRace
            ? compound.accelMult * (0.8 + (tyrePct / 100) * 0.2)
            : 1.0;
          const outOfFuel = isRealRace && fuelPct <= 0.1;

          const effectiveMax = outOfFuel
            ? 32
            : maxSpeedMs * (drsBoost ? 1.07 : 1.0);

          if (throttle > 0) {
            const speedRatio = Math.max(0, playerState.speed / effectiveMax);
            const accelCurve = 1.05 - speedRatio * 0.62;
            playerState.speed += accelRate * tyreAccelScale * accelCurve * throttle * dt;
          } else if (brake > 0) {
            if (playerState.speed > 1) {
              playerState.speed -= brakeRate * (0.78 + tyreGripScale * 0.22) * brake * dt;
            } else {
              playerState.speed = Math.max(-18, playerState.speed - 14 * brake * dt);
            }
          } else {
            playerState.speed *= Math.max(0, 1 - 0.55 * dt);
          }

          playerState.speed = Math.min(effectiveMax, playerState.speed);

          // Realistic Steering & High-Speed Corner Grip (trail-braking sharpens bite; flat-out induces understeer & scrub)
          const absSteer = Math.abs(steerInput);
          const speedRatioLocal = Math.min(1, Math.abs(playerState.speed) / Math.max(1, effectiveMax));
          const speedFactor = Math.min(1, Math.abs(playerState.speed) / 14);
          const highSpeedStability = 1 - Math.min(0.56, speedRatioLocal * 0.56);
          const frontEndBite =
            brake > 0 ? 1.2 : throttle > 0.75 && speedRatioLocal > 0.62 ? 0.74 : 1.0;
          const dirSign = playerState.speed >= -0.1 ? 1 : -1;
          playerState.heading +=
            steerInput *
            steerResponsiveness *
            tyreGripScale *
            speedFactor *
            highSpeedStability *
            frontEndBite *
            dirSign *
            dt;

          if (absSteer > 0.35 && speedRatioLocal > 0.55) {
            playerState.speed *= Math.max(0, 1 - absSteer * speedRatioLocal * 0.16 * dt);
          }

          // Move player FIRST, then enforce strict barrier wall containment
          playerState.pos.x += Math.sin(playerState.heading) * playerState.speed * dt;
          playerState.pos.z += Math.cos(playerState.heading) * playerState.speed * dt;

          const closestIdx = findClosestSample(playerState.pos, playerState.sampleIdx);
          const trackSample = builtTrack.samples[closestIdx];
          const nextTrackSample = builtTrack.samples[(closestIdx + 1) % totalSamples];
          const trackTan = builtTrack.tangents[closestIdx];
          const dx = playerState.pos.x - trackSample.x;
          const dz = playerState.pos.z - trackSample.z;
          const distFromCenter = Math.hypot(dx, dz);

          const nearestPit = isRealRace ? findNearestPitStation() : null;
          const insidePitApron = nearestPit !== null && nearestPit.dist < 14.5;

          // Realistic Off-Track Gravel / Turf Slowdown (disabled inside Pit Lane Apron)
          const offTrack = distFromCenter > builtTrack.halfWidth + 0.85 && !insidePitApron;
          if (offTrack) {
            playerState.speed *= Math.max(0, 1 - 2.35 * dt);
            if (pad.connected && Math.abs(playerState.speed) > 18) {
              triggerGamepadRumble(65, 0.18, 0.24);
            }
          }

          // Hard safety barrier wall clamp with realistic speed scrub
          const maxLateral = builtTrack.halfWidth + 2.8;
          if (distFromCenter > maxLateral) {
            const pushRatio = maxLateral / distFromCenter;
            playerState.pos.x = trackSample.x + dx * pushRatio;
            playerState.pos.z = trackSample.z + dz * pushRatio;
            playerState.speed *= 0.72;
            if (pad.connected) {
              triggerGamepadRumble(130, 0.35, 0.65);
            }

            const tanHeading = Math.atan2(trackTan.x, trackTan.z);
            const fwdDot = Math.sin(playerState.heading) * trackTan.x + Math.cos(playerState.heading) * trackTan.z;
            const targetWallHeading = fwdDot >= 0 ? tanHeading : tanHeading + Math.PI;
            let diff = targetWallHeading - playerState.heading;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            playerState.heading += diff * 0.4;
          }

          // Smooth longitudinal track elevation interpolation (keeps tires dead-flush with tarmac)
          const segLen = Math.hypot(nextTrackSample.x - trackSample.x, nextTrackSample.z - trackSample.z) || 1;
          const segProj = THREE.MathUtils.clamp((dx * trackTan.x + dz * trackTan.z) / segLen, -0.5, 1.0);
          const prevTrackSample = builtTrack.samples[(closestIdx - 1 + totalSamples) % totalSamples];
          const exactTrackY =
            segProj >= 0
              ? THREE.MathUtils.lerp(trackSample.y, nextTrackSample.y, segProj)
              : THREE.MathUtils.lerp(trackSample.y, prevTrackSample.y, -segProj);
          playerState.pos.y = THREE.MathUtils.lerp(playerState.pos.y, exactTrackY, Math.min(1, dt * 24));

          // Real Race fuel burn & tyre degradation
          if (isRealRace && !playerState.finished) {
            const speedNormLocal = Math.min(1, Math.abs(playerState.speed) / maxSpeedMs);
            const fuelMult = (0.35 + throttle * 0.85 + drsBoost * 0.35) * (0.4 + speedNormLocal * 0.6);
            fuelPct = Math.max(0, fuelPct - baseFuelBurnPerSec * fuelMult * dt);

            const cornerStress = Math.abs(steerInput) * 0.65 + (offTrack ? 1.1 : 0) + brake * 0.45;
            const tyreMult = compound.wearMult * (0.45 + speedNormLocal * 0.65 + cornerStress);
            tyrePct = Math.max(0, tyrePct - baseTyreWearPerSec * tyreMult * dt);

            // Auto-enter pit stop if driving into ANY of the 7 Pit Box Zones
            if (pitCooldown <= 0 && (fuelPct < 94 || tyrePct < 94) && nearestPit) {
              if (nearestPit.dist < 5.8 && Math.abs(playerState.speed) < 55) {
                startPitStop(nearestPit.station);
              }
            }
          }
        }

        // Update front wheel steering angle visually
        playerState.rig.frontSteerPivots.forEach((p) => {
          p.rotation.y = THREE.MathUtils.lerp(p.rotation.y, steerInput * 0.34, dt * 12);
        });

        // Brake light intensity
        const rearMat = playerState.rig.rearLight.material as THREE.MeshStandardMaterial;
        rearMat.emissiveIntensity = brake > 0 ? 3.5 : 1.1;

        // AI Physics (meter-scaled corner look-ahead so braking points match 3.4–6.5 km layouts)
        const aiLookAheadSteps = Math.max(6, Math.round((36 / builtTrack.totalLength) * totalSamples));
        const aiFarSteps = Math.max(14, Math.round((95 / builtTrack.totalLength) * totalSamples));
        racers.forEach((r) => {
          if (r.isPlayer) return;

          const targetIdx = (r.sampleIdx + aiLookAheadSteps) % totalSamples;
          const targetBase = builtTrack.samples[targetIdx];
          const targetTan = builtTrack.tangents[targetIdx];
          const rightVec = new THREE.Vector3()
            .crossVectors(targetTan, new THREE.Vector3(0, 1, 0))
            .normalize();
          const targetPt = targetBase.clone().addScaledVector(rightVec, r.laneOffset);

          // Corner speed moderation based on curvature ahead
          const farIdx = (r.sampleIdx + aiFarSteps) % totalSamples;
          const curTan = builtTrack.tangents[r.sampleIdx];
          const farTan = builtTrack.tangents[farIdx];
          const cornerSharpness = 1 - Math.max(0, curTan.dot(farTan)); // 0 straight, ~1 hairpin
          const cornerMultiplier = Math.max(
            isExtreme ? 0.56 : 0.46,
            1 - cornerSharpness * (isExtreme ? 0.92 : 1.15)
          );

          const aiTopSpeed = maxSpeedMs * r.aiTargetSpeedFactor * cornerMultiplier;
          if (r.speed < aiTopSpeed) {
            r.speed += accelRate * (isExtreme ? 0.98 : 0.85) * dt;
          } else {
            r.speed -= brakeRate * 0.65 * dt;
          }

          const desiredHeading = Math.atan2(targetPt.x - r.pos.x, targetPt.z - r.pos.z);
          let angleDiff = desiredHeading - r.heading;
          while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
          while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
          const turnLimit = isExtreme ? 3.8 : 3.2;
          r.heading += THREE.MathUtils.clamp(angleDiff * (isExtreme ? 5.2 : 4.5), -turnLimit, turnLimit) * dt;
          r.aiSteer = THREE.MathUtils.lerp(r.aiSteer, THREE.MathUtils.clamp(angleDiff * 1.8, -1, 1), dt * 8);

          r.pos.x += Math.sin(r.heading) * r.speed * dt;
          r.pos.z += Math.cos(r.heading) * r.speed * dt;
          r.pos.y = THREE.MathUtils.lerp(r.pos.y, builtTrack.samples[r.sampleIdx].y, Math.min(1, dt * 18));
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

        // Update Lap & Checkpoint Progress for All Racers
        racers.forEach((r) => {
          const prevIdx = r.sampleIdx;
          const nextIdx = findClosestSample(r.pos, prevIdx);
          r.sampleIdx = nextIdx;

          const quarter = Math.floor((nextIdx / totalSamples) * 4);
          if (quarter === 1 && r.maxCheckpoint === 0) r.maxCheckpoint = 1;
          else if (quarter === 2 && r.maxCheckpoint === 1) r.maxCheckpoint = 2;
          else if (quarter === 3 && r.maxCheckpoint === 2) r.maxCheckpoint = 3;

          // Crossed start/finish line forward
          if (prevIdx > totalSamples * 0.85 && nextIdx < totalSamples * 0.15 && r.maxCheckpoint >= 2) {
            const lapTime = now - r.lapStartMs;
            if (r.bestLapMs === null || lapTime < r.bestLapMs) {
              r.bestLapMs = lapTime;
            }
            r.lapStartMs = now;
            r.maxCheckpoint = 0;

            if (r.lap >= raceConfig.laps && !r.finished) {
              r.finished = true;
              r.finishTimeMs = now - raceStartTimestamp;
            } else if (!r.finished) {
              r.lap += 1;
            }
          }

          // Sync 3D Mesh, Slope Pitch & Spin Wheels
          r.rig.group.position.copy(r.pos);
          r.rig.group.rotation.order = 'YXZ';
          r.rig.group.rotation.y = r.heading + Math.PI;
          const tan = builtTrack.tangents[r.sampleIdx];
          const carDirDot = Math.sin(r.heading) * tan.x + Math.cos(r.heading) * tan.z;
          const targetPitch = Math.asin(THREE.MathUtils.clamp(tan.y * carDirDot, -0.35, 0.35));
          r.rig.group.rotation.x = THREE.MathUtils.lerp(r.rig.group.rotation.x, targetPitch, dt * 10);
          if (r.isPlayer) {
            const targetRoll = -steerInput * Math.min(0.045, (Math.abs(r.speed) / maxSpeedMs) * 0.045);
            r.rig.group.rotation.z = THREE.MathUtils.lerp(r.rig.group.rotation.z, targetRoll, dt * 8);
          }

          r.rig.wheels.forEach((wheel, wheelIndex) => {
            const tireRadius = r.rig.wheelRadii[wheelIndex] || 0.37;
            const wheelSpin = (r.speed / tireRadius) * dt;
            wheel.rotation.x -= wheelSpin;
          });

          const targetSteer = r.isPlayer ? steerInput : r.aiSteer;
          r.rig.frontSteerPivots.forEach((pivot) => {
            pivot.rotation.y = THREE.MathUtils.lerp(pivot.rotation.y, targetSteer * 0.34, dt * 12);
          });

          r.rig.wheelPivots.forEach((pivot) => {
            const baseY = typeof pivot.userData.baseWheelY === 'number' ? pivot.userData.baseWheelY : pivot.position.y;
            const suspensionTravel = r.isPlayer
              ? THREE.MathUtils.clamp(Math.abs(r.speed) / Math.max(1, maxSpeedMs) * 0.012 + Math.abs(targetSteer) * 0.006, 0, 0.018)
              : THREE.MathUtils.clamp(Math.abs(r.speed) / Math.max(1, maxSpeedMs) * 0.008, 0, 0.012);
            pivot.position.y = THREE.MathUtils.lerp(pivot.position.y, baseY - suspensionTravel, dt * 10);
          });
        });

        // If player finished, show full race scoreboard with realistic finish times/gaps & award prize Rs
        if (playerState.finished && !resultsReported) {
          resultsReported = true;
          const sorted = [...racers].sort((a, b) => {
            if (a.finished && b.finished) return a.finishTimeMs - b.finishTimeMs;
            if (a.finished) return -1;
            if (b.finished) return 1;
            return getRaceProgress(b) - getRaceProgress(a);
          });
          const playerFinishPos = sorted.findIndex((r) => r.isPlayer) + 1;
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
            const outcome = onStoryCompleteRef.current(storyChapterRef.current.id, playerFinishPos);
            setStoryResult(outcome);
          }

          const avgLapMs = Math.max(18000, playerState.finishTimeMs / Math.max(1, raceConfig.laps));
          const playerProg = getRaceProgress(playerState);
          const provisionalTimes = sorted.map((r) => {
            if (r.finished) return r.finishTimeMs;
            const gapSamples = Math.max(1, playerProg - getRaceProgress(r));
            const paceScale = 1 / Math.max(0.65, r.aiTargetSpeedFactor);
            return Math.round(
              playerState.finishTimeMs + (gapSamples / totalSamples) * avgLapMs * paceScale
            );
          });
          const leaderTimeMs = provisionalTimes[0] ?? playerState.finishTimeMs;

          setResults(
            sorted.map((r, idx) => {
              const totalTimeMs = provisionalTimes[idx];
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
                finished: true,
              };
            })
          );
          soundEngine.updateEngine(0.12, 0);
        }
      }

      // Engine, Rival Proximity & Crowd Audio Telemetry
      const speedNorm = Math.min(1, Math.abs(playerState.speed) / maxSpeedMs);
      const gearNum =
        playerState.speed < -0.5
          ? 'R'
          : playerState.speed < 1.5 && throttle === 0
            ? 'N'
            : String(Math.min(8, Math.max(1, Math.floor(speedNorm * 7.9) + 1)));
      const rpmRatio =
        gearNum === 'N'
          ? 0.18 + throttle * 0.25
          : ((speedNorm * 8) % 1) * 0.65 + 0.32;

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

        // Closest AI car proximity for Doppler hum
        let closestRivalDist = Infinity;
        let closestProfile: EngineSoundProfile = 'v6-hybrid';
        racers.forEach((r) => {
          if (r.isPlayer) return;
          const d = r.pos.distanceTo(playerState.pos);
          if (d < closestRivalDist) {
            closestRivalDist = d;
            closestProfile = r.soundProfile;
          }
        });
        const rivalProx = closestRivalDist < 32 ? 1 - closestRivalDist / 32 : 0;
        soundEngine.updateNearbyRival(rivalProx, closestProfile);

        // Crowd roar swells near grandstands, on start, overtakes, and finish
        const nearStartGrandstand =
          playerState.sampleIdx < 16 || playerState.sampleIdx > totalSamples - 12;
        const cheerLevel = playerState.finished
          ? 0.95
          : !raceStarted
            ? 0.65
            : crowdBoostTimer > 0
              ? 0.9
              : nearStartGrandstand
                ? 0.72
                : 0.3 + speedNorm * 0.22;
        soundEngine.updateCrowd(cheerLevel);
      } else {
        soundEngine.updateNearbyRival(0, 'v6-hybrid');
        soundEngine.updateCrowd(0.95);
      }

      // Camera Update
      const fwdX = Math.sin(playerState.heading);
      const fwdZ = Math.cos(playerState.heading);
      const mode = cameraModeRef.current;

      const desiredCamPos = new THREE.Vector3();
      const desiredLook = new THREE.Vector3();

      if (mode === 'Cockpit') {
        desiredCamPos.set(
          playerState.pos.x + fwdX * 0.15,
          playerState.pos.y + 0.92,
          playerState.pos.z + fwdZ * 0.15
        );
        desiredLook.set(
          playerState.pos.x + fwdX * 18,
          playerState.pos.y + 0.72,
          playerState.pos.z + fwdZ * 18
        );
        camera.position.copy(desiredCamPos);
        camera.lookAt(desiredLook);
      } else {
        const dist = mode === 'Far Chase' ? 10.5 : mode === 'TV Pod' ? 3.1 : 6.8;
        const heightOffset = mode === 'Far Chase' ? 3.8 : mode === 'TV Pod' ? 1.55 : 2.35;
        desiredCamPos.set(
          playerState.pos.x - fwdX * dist,
          playerState.pos.y + heightOffset,
          playerState.pos.z - fwdZ * dist
        );
        desiredLook.set(
          playerState.pos.x + fwdX * 9,
          playerState.pos.y + 0.75,
          playerState.pos.z + fwdZ * 9
        );

        if (!camInitialized) {
          smoothCamPos.copy(desiredCamPos);
          smoothCamLook.copy(desiredLook);
          camInitialized = true;
        } else {
          const lerpSpeed = mode === 'TV Pod' ? 22 : 10;
          smoothCamPos.lerp(desiredCamPos, Math.min(1, dt * lerpSpeed));
          smoothCamLook.lerp(desiredLook, Math.min(1, dt * 14));
        }
        camera.position.copy(smoothCamPos);
        camera.lookAt(smoothCamLook);
      }

      if (isHigh) {
        sun.position.copy(playerState.pos).add(sunOffset);
        sun.target.position.copy(playerState.pos);
      }
      renderer.render(scene, camera);

      // Sync HUD ~20 times/sec
      if (now - lastHudSync > 50) {
        lastHudSync = now;
        const ranked = [...racers].sort((a, b) => {
          if (a.finished && b.finished) return a.finishTimeMs - b.finishTimeMs;
          if (a.finished) return -1;
          if (b.finished) return 1;
          return getRaceProgress(b) - getRaceProgress(a);
        });
        const playerPos = ranked.findIndex((r) => r.isPlayer) + 1;
        if (raceStarted && playerPos < prevPlayerPosRank) {
          crowdBoostTimer = 2.0; // Crowd cheers on overtake!
        }
        prevPlayerPosRank = playerPos;

        const nearestPitInfo = isRealRace ? findNearestPitStation() : null;
        const nearAnyPit =
          isRealRace &&
          !isPitting &&
          pitCooldown <= 0 &&
          nearestPitInfo !== null &&
          nearestPitInfo.sampleDelta <= pitQuickSamples &&
          (fuelPct < 94 || tyrePct < 94);

        setTelemetry({
          speedKmh: Math.round(Math.abs(playerState.speed) * 3.6),
          rpmRatio,
          gear: gearNum,
          lap: playerState.lap,
          totalLaps: raceConfig.laps,
          position: playerPos,
          totalRacers,
          currentLapMs: raceStarted ? now - playerState.lapStartMs : 0,
          bestLapMs: playerState.bestLapMs,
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
      cancelAnimationFrame(animId);
      if (goBannerTimeout !== null) clearTimeout(goBannerTimeout);
      quickPitTriggerRef.current = null;
      resetCarTriggerRef.current = null;
      soundEngine.stopEngine();
      soundEngine.stopCrowd();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);
      builtTrack.dispose();
      scene.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        if (mesh.material) {
          const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          materials.forEach((material) => {
            for (const value of Object.values(material)) {
              if (value instanceof THREE.Texture) value.dispose();
            }
            material.dispose();
          });
        }
      });
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [raceConfig, carUpgrades, raceKey]);

  const handleRestart = () => {
    setIsPaused(false);
    setResults(null);
    setStoryResult(null);
    setEarnedCredits(0);
    setRaceKey((k) => k + 1);
  };

  return (
    <div className="relative w-full h-full bg-[#090A0C] overflow-hidden select-none">
      <div ref={containerRef} className="w-full h-full" />
      <RaceHUD
        telemetry={telemetry}
        showMinimap={settings.showMinimap}
        showTouchControls={showTouchControls}
        touchStateRef={touchStateRef}
        countdownLights={countdownLights}
        goBanner={goBanner}
        isPaused={isPaused}
        results={results}
        earnedCredits={earnedCredits}
        storyResult={storyResult}
        driverName={driverName}
        trackName={getTrackById(raceConfig.trackId).name}
        raceMeta={`${raceConfig.raceCategory} · ${raceConfig.difficulty} · ${raceConfig.laps}L`}
        onSelectPitTyre={(compound) => {
          nextPitTyreRef.current = compound;
        }}
        onQuickPit={() => quickPitTriggerRef.current?.()}
        onResetCar={() => resetCarTriggerRef.current?.()}
        onPause={() => setIsPaused((prev) => !prev)}
        onResume={() => setIsPaused(false)}
        onRestart={handleRestart}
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
