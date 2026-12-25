import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  Flag,
  Fuel,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Trophy,
  Wrench,
  XCircle,
} from 'lucide-react';
import { TYRE_COMPOUNDS } from '../../data/cars';
import { getSpeakerVisualMeta, NR_CHARACTER_PROFILE } from '../../data/characters';
import { HelmetBadgeSvg } from '../story/HelmetBadgeSvg';
import { StoryCutsceneModal } from '../story/StoryCutsceneModal';
import { StoryPortrait } from '../story/StoryPortrait';
import {
  CameraMode,
  GraphicsQuality,
  HelmetConfig,
  RaceResultEntry,
  StoryAchievementId,
  StoryCampaignChapter,
  StoryChapter,
  StoryDialogueLine,
  StoryResultSummary,
  StorySpeaker,
  TouchControlSize,
  TouchSteeringMode,
  TyreCompound,
} from '../../types/game';
import { formatRaceTime } from '../../utils/formatTime';
import { useConnectedGamepad } from '../../input/gamepad';
import {
  canUseFullscreenApi,
  isDocumentFullscreen,
  isIosSafariBrowser,
  toggleFullscreenSafe,
} from '../../utils/device';
import { MobileControls, TouchDriveState } from './MobileControls';

const TOUCH_TUTORIAL_KEY = 'indus_velocity_touch_tutorial_v1';

export interface RaceTelemetry {
  speedKmh: number;
  rpmRatio: number;
  gear: string;
  lap: number;
  totalLaps: number;
  position: number;
  totalRacers: number;
  currentLapMs: number;
  lastLapMs: number | null;
  bestLapMs: number | null;
  deltaMs: number | null;
  currentSector: 1 | 2 | 3;
  sectorTimesMs: [number | null, number | null, number | null];
  bestSectorsMs: [number | null, number | null, number | null];
  gapAheadMs: number | null;
  ghostGapSec: number | null;
  ghostBestLapMs: number | null;
  ghostActive: boolean;
  resetPenaltyMs?: number;
  penaltyMs?: number;
  lapInvalid?: boolean;
  damageLevel?: number;
  gripPenaltyActive?: boolean;
  penaltyToast?: { text: string; severity: 'light' | 'medium' | 'heavy' | 'cut'; key: number } | null;
  drsAvailable: boolean;
  drsActive: boolean;
  cameraMode: CameraMode;
  minimapPoints: Array<{ x: number; y: number }>;
  pitDots: Array<{ x: number; y: number }>;
  racerDots: Array<{ x: number; y: number; isPlayer: boolean }>;
  isRealRace: boolean;
  fuelPct: number;
  tyrePct: number;
  tyreCompound: TyreCompound;
  isPitting: boolean;
  pitProgress: number;
  pitStopsDone: number;
  activePitId: number | null;
  canQuickPit: boolean;
}

export interface StoryEventUiState {
  ch4HoldStopActive: boolean;
  ch4HoldStopProgress: number;
  ch4RescuedNotice: boolean;
  ch6StrategyChoiceVisible: boolean;
  ch6StrategyChosen: 'undercut' | 'overcut' | null;
  ch6ErsFaultActive: boolean;
  ch6ErsChargesRemaining: number;
  ch6StyxPhase: 'none' | 'outside' | 'deploy';
  ch6StyxOutsideProgress: number;
}

export interface RadioToastMessage {
  text: string;
  speaker: StorySpeaker;
  key: number;
}

const ACHIEVEMENT_LABELS: Record<StoryAchievementId, string> = {
  'always-come-back': 'Always Come Back',
  'kindness-is-fast': 'Kindness Is Fast',
  'outside-of-the-styx': 'The Outside of the Styx',
};

interface RaceHUDProps {
  telemetry: RaceTelemetry;
  showMinimap: boolean;
  showTouchControls: boolean;
  touchSteeringMode: TouchSteeringMode;
  touchControlSize: TouchControlSize;
  touchControlOpacity: number;
  touchLeftHanded: boolean;
  touchHaptics: boolean;
  manualTransmission?: boolean;
  touchStateRef: React.MutableRefObject<TouchDriveState>;
  countdownLights: number;
  goBanner: boolean;
  radioToast?: RadioToastMessage | null;
  storyEventUi?: StoryEventUiState;
  graphicsQuality?: GraphicsQuality;
  isPaused: boolean;
  results: RaceResultEntry[] | null;
  earnedCredits: number;
  storyChapter?: StoryCampaignChapter | null;
  trialChapter?: StoryChapter | null;
  storyResult?: StoryResultSummary | null;
  helmetConfig?: HelmetConfig;
  skipStoryDialogue?: boolean;
  onMarkCutsceneSeen?: (key: string) => void;
  onOpenGarageCar?: (carId: string) => void;
  driverName: string;
  trackName: string;
  raceMeta: string;
  onSelectPitTyre: (compound: TyreCompound) => void;
  onQuickPit: () => void;
  onResetCar: () => void;
  onPause: () => void;
  onResume: () => void;
  onRestart: () => void;
  onNextStoryChapter?: () => void;
  onStoryHoldStopChange?: (holding: boolean) => void;
  onStoryStrategyChoice?: (choice: 'undercut' | 'overcut') => void;
  onStoryStyxOutsideChange?: (holding: boolean) => void;
  onStoryStyxDeploy?: () => void;
  onPostCutsceneOpenChange?: (open: boolean) => void;
  onExitToMenu: () => void;
  onCycleCamera: () => void;
}

export const RaceHUD: React.FC<RaceHUDProps> = ({
  telemetry,
  showMinimap,
  showTouchControls,
  touchSteeringMode,
  touchControlSize,
  touchControlOpacity,
  touchLeftHanded,
  touchHaptics,
  manualTransmission = false,
  touchStateRef,
  countdownLights,
  goBanner,
  radioToast = null,
  storyEventUi,
  graphicsQuality = 'Medium',
  isPaused,
  results,
  earnedCredits,
  storyChapter = null,
  trialChapter = null,
  storyResult = null,
  helmetConfig,
  skipStoryDialogue = false,
  onMarkCutsceneSeen,
  onOpenGarageCar,
  driverName,
  trackName,
  raceMeta,
  onSelectPitTyre,
  onQuickPit,
  onResetCar,
  onPause,
  onResume,
  onRestart,
  onPostCutsceneOpenChange,
  onNextStoryChapter,
  onStoryHoldStopChange,
  onStoryStrategyChoice,
  onStoryStyxOutsideChange,
  onStoryStyxDeploy,
  onExitToMenu,
  onCycleCamera,
}) => {
  const gamepad = useConnectedGamepad();
  const [isFullscreen, setIsFullscreen] = useState(() => isDocumentFullscreen());
  const canFs = canUseFullscreenApi();
  const showIosFsHint = !canFs && isIosSafariBrowser();
  const [showTutorialHint, setShowTutorialHint] = useState<boolean>(() => {
    if (!showTouchControls) return false;
    try {
      return localStorage.getItem(TOUCH_TUTORIAL_KEY) !== 'seen';
    } catch {
      return false;
    }
  });
  const [postRaceStage, setPostRaceStage] = useState<'scoreboard' | 'result-cutscene' | 'trial-end'>(
    'scoreboard'
  );
  const [postCutsceneDone, setPostCutsceneDone] = useState(false);

  useEffect(() => {
    setPostRaceStage('scoreboard');
    setPostCutsceneDone(false);
  }, [results]);

  useEffect(() => {
    onPostCutsceneOpenChange?.(Boolean(results) && postRaceStage !== 'scoreboard');
  }, [results, postRaceStage, onPostCutsceneOpenChange]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(isDocumentFullscreen());
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
    };
  }, []);

  useEffect(() => {
    if (!showTouchControls || !showTutorialHint) return;
    const timer = window.setTimeout(() => {
      setShowTutorialHint(false);
      try {
        localStorage.setItem(TOUCH_TUTORIAL_KEY, 'seen');
      } catch {
        // Ignore storage errors
      }
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [showTouchControls, showTutorialHint]);

  const dismissTutorial = () => {
    setShowTutorialHint(false);
    try {
      localStorage.setItem(TOUCH_TUTORIAL_KEY, 'seen');
    } catch {
      // Ignore storage errors
    }
  };

  const handleToggleFullscreen = async () => {
    setIsFullscreen(await toggleFullscreenSafe());
  };

  const rpmSegments = 14;
  const activeSegments = Math.round(telemetry.rpmRatio * rpmSegments);
  const lowFuel = telemetry.isRealRace && telemetry.fuelPct <= 25;
  const wornTyres = telemetry.isRealRace && telemetry.tyrePct <= 30;
  const compoundInfo = TYRE_COMPOUNDS[telemetry.tyreCompound];
  const showPitNotice =
    telemetry.isRealRace && !telemetry.isPitting && (lowFuel || wornTyres || telemetry.canQuickPit);

  // SVG tyre wear ring circumference (r = 9 -> 56.55)
  const tyreRingRadius = 9;
  const tyreRingCirc = 2 * Math.PI * tyreRingRadius;
  const tyreRingDash = tyreRingCirc * (1 - telemetry.tyrePct / 100);

  const minimapPolygonPoints = useMemo(
    () => telemetry.minimapPoints.map((p) => `${p.x},${p.y}`).join(' '),
    [telemetry.minimapPoints]
  );

  // SVG speedometer semi-circle RPM arc (r = 40, arc length = pi * 40 ≈ 125.66)
  const rpmArcLen = Math.PI * 40;
  const rpmArcOffset = rpmArcLen * (1 - Math.min(1, Math.max(0, telemetry.rpmRatio)));
  const rpmStrokeColor =
    telemetry.rpmRatio > 0.85 ? '#E10600' : telemetry.rpmRatio > 0.6 ? '#FACC15' : '#F4F5F7';

  return (
    <div
      className={`race-hud pointer-events-none fixed inset-0 z-20 flex flex-col justify-between ${
        showTouchControls ? 'race-hud-touch' : 'p-2 sm:p-4 md:p-6'
      }`}
    >
      <div className="rotate-device-overlay" role="status" aria-live="polite">
        <div className="rotate-device-phone" aria-hidden="true">↻</div>
        <strong>Rotate your device</strong>
        <span>Landscape view gives you the best racing experience.</span>
      </div>

      {showTouchControls ? (
        <>
          {/* MOBILE LANDSCAPE TOP BAR (Slim 3-zone layout) */}
          <div className="relative flex items-start justify-between gap-2 w-full shrink-0 z-20">
            {/* Top-Left: Compact Position/Lap pill + slim Fuel/Tyre pill underneath */}
            <div className="flex flex-col items-start gap-1.5 shrink-0">
              <div
                data-testid="mobile-hud-pos-lap"
                className="bg-[#101218]/60 backdrop-blur-md border border-white/10 border-l-2 border-l-[#E10600] rounded-lg px-2.5 py-1 flex items-center gap-2 text-xs font-mono-tech font-semibold text-[#F4F5F7]"
              >
                <span>
                  P{telemetry.position}
                  <span className="text-[10px] text-[#8E95A3]">/{telemetry.totalRacers}</span>
                </span>
                <span className="text-white/20">·</span>
                <span>
                  L{telemetry.lap}
                  <span className="text-[10px] text-[#8E95A3]">/{telemetry.totalLaps}</span>
                </span>
              </div>

              {telemetry.isRealRace && (
                <div
                  data-testid="mobile-hud-fuel-tyre"
                  className="bg-[#101218]/60 backdrop-blur-md border border-white/10 rounded-lg px-2 py-1 flex items-center gap-2"
                >
                  <div className="flex items-center gap-1.5">
                    <Fuel
                      className={`w-3 h-3 ${lowFuel ? 'text-[#E10600]' : 'text-[#8E95A3]'}`}
                      strokeWidth={1.8}
                    />
                    <div className="w-10 h-1.5 rounded-full bg-[#232732] overflow-hidden">
                      <div
                        className={`h-full ${lowFuel ? 'bg-[#E10600]' : 'bg-[#F4F5F7]'}`}
                        style={{ width: `${telemetry.fuelPct}%` }}
                      />
                    </div>
                  </div>

                  <div className="relative w-6 h-6 flex items-center justify-center shrink-0">
                    <svg viewBox="0 0 24 24" className="w-6 h-6 -rotate-90">
                      <circle
                        cx="12"
                        cy="12"
                        r={tyreRingRadius}
                        fill="none"
                        stroke="rgba(255,255,255,0.12)"
                        strokeWidth="2.4"
                      />
                      <circle
                        cx="12"
                        cy="12"
                        r={tyreRingRadius}
                        fill="none"
                        stroke={wornTyres ? '#E10600' : compoundInfo.color}
                        strokeWidth="2.4"
                        strokeDasharray={tyreRingCirc}
                        strokeDashoffset={tyreRingDash}
                        strokeLinecap="round"
                      />
                    </svg>
                    <span
                      className="absolute text-[9px] font-mono-tech font-bold"
                      style={{ color: compoundInfo.color }}
                    >
                      {compoundInfo.short}
                    </span>
                  </div>
                </div>
              )}

              {telemetry.ghostActive && telemetry.ghostGapSec !== null && (
                <div
                  data-testid="hades-ghost-gap-pill"
                  className="bg-[#101218]/65 backdrop-blur-md border border-[#F97316]/40 rounded-lg px-2 py-0.5 flex flex-col gap-0.5 text-[10px] font-mono-tech font-semibold max-w-[148px]"
                >
                  <div className="flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#F97316] shrink-0" />
                    <span className="text-[#FDBA74]">Hades</span>
                    <span className={telemetry.ghostGapSec <= 0 ? 'text-[#2DD4BF]' : 'text-[#F4F5F7]'}>
                      {telemetry.ghostGapSec > 0
                        ? `+${telemetry.ghostGapSec.toFixed(1)}s`
                        : `${telemetry.ghostGapSec.toFixed(1)}s`}
                    </span>
                  </div>
                  {trialChapter?.requireBeatGhostLap && telemetry.ghostBestLapMs !== null && (
                    <div className="text-[9px] text-[#E5E7EB] leading-tight truncate">
                      Ghost Lap {formatRaceTime(telemetry.ghostBestLapMs)}
                    </div>
                  )}
                </div>
              )}

              {((telemetry.penaltyMs ?? telemetry.resetPenaltyMs ?? 0) > 0 ||
                telemetry.lapInvalid ||
                (telemetry.damageLevel ?? 0) > 0 ||
                telemetry.gripPenaltyActive) && (
                <div className="flex flex-wrap items-center gap-1 mt-0.5">
                  {(telemetry.penaltyMs ?? telemetry.resetPenaltyMs ?? 0) > 0 && (
                    <span className="bg-[#281214]/85 border border-[#E10600]/65 rounded px-1.5 py-0.5 text-[10px] font-mono-tech font-semibold text-[#FCA5A5]">
                      +{((telemetry.penaltyMs ?? telemetry.resetPenaltyMs ?? 0) / 1000).toFixed(0)}s PEN
                    </span>
                  )}
                  {telemetry.lapInvalid && (
                    <span className="bg-amber-500/85 rounded px-1.5 py-0.5 text-[10px] font-mono-tech font-bold text-black">
                      LAP INVALID
                    </span>
                  )}
                  {(telemetry.damageLevel ?? 0) > 0 && (
                    <span className="bg-orange-600/85 rounded px-1.5 py-0.5 text-[10px] font-mono-tech font-semibold text-white">
                      DMG {telemetry.damageLevel}/3
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Top-Centre: Compact Timing + Gap to rival & 1-line Pit Wall Radio Toast */}
            <div className="flex flex-col items-center gap-1 min-w-0 max-w-[54vw] shrink-0">
              <div
                data-testid="mobile-hud-timing"
                className="bg-[#101218]/55 backdrop-blur-md border border-white/10 rounded-lg px-2.5 py-1 text-center shrink-0"
              >
                <div className="flex items-center justify-center gap-1.5 font-mono-tech text-xs font-semibold text-[#F4F5F7] leading-tight">
                  <span>{formatRaceTime(telemetry.currentLapMs)}</span>
                  {telemetry.deltaMs !== null && (
                    <span
                      className={`text-[10px] font-bold ${
                        telemetry.deltaMs <= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {telemetry.deltaMs <= 0 ? '' : '+'}
                      {(telemetry.deltaMs / 1000).toFixed(3)}
                    </span>
                  )}
                </div>
                <div className="font-mono-tech text-[10px] text-[#8E95A3] leading-tight">
                  {telemetry.lastLapMs !== null && (
                    <span className="mr-1.5">Last {formatRaceTime(telemetry.lastLapMs)}</span>
                  )}
                  Best {formatRaceTime(telemetry.bestLapMs)}
                  {telemetry.gapAheadMs !== null && telemetry.gapAheadMs > 0 && (
                    <span className="ml-1.5 text-amber-300">
                      +{(telemetry.gapAheadMs / 1000).toFixed(2)}s
                    </span>
                  )}
                </div>
              </div>

              {telemetry.penaltyToast && !results && !isPaused && (
                <div
                  key={telemetry.penaltyToast.key}
                  className={`backdrop-blur-md border rounded-full px-3 py-0.5 text-[11px] font-mono-tech font-bold shadow-lg ${
                    telemetry.penaltyToast.severity === 'heavy'
                      ? 'bg-[#E10600]/90 border-red-300/40 text-white'
                      : telemetry.penaltyToast.severity === 'medium'
                        ? 'bg-orange-600/90 border-orange-300/40 text-white'
                        : 'bg-amber-500/90 border-amber-200/40 text-black'
                  }`}
                >
                  {telemetry.penaltyToast.text}
                </div>
              )}

              {radioToast && !results && !isPaused && (() => {
                const rm = getSpeakerVisualMeta(radioToast.speaker);
                return (
                  <div
                    key={radioToast.key}
                    data-testid="race-radio-toast"
                    className="bg-[#101218]/88 backdrop-blur-md border border-white/15 border-l-2 rounded-full px-2.5 py-0.5 flex items-center gap-1.5 max-w-full shadow-lg"
                    style={{ borderLeftColor: rm.accent }}
                  >
                    <Radio className="w-3 h-3 shrink-0" style={{ color: rm.accent }} strokeWidth={2} />
                    <span
                      className="font-mono-tech text-[9px] font-bold uppercase shrink-0"
                      style={{ color: rm.accent }}
                    >
                      {rm.label.split(' ')[0]}
                    </span>
                    <span className="text-[11px] text-[#F4F5F7] truncate">{radioToast.text}</span>
                  </div>
                );
              })()}
            </div>

            {/* Top-Right: Strictly 3 small round icon buttons (Camera, Pause, Menu) + compact Minimap below */}
            <div className="relative flex flex-col items-end gap-1.5 shrink-0">
              <div
                data-testid="mobile-hud-top-actions"
                className="pointer-events-auto flex items-center gap-1.5"
              >
                <button
                  type="button"
                  onClick={onCycleCamera}
                  className="touch-control w-9 h-9 rounded-full bg-[#101218]/65 backdrop-blur-md border border-white/15 flex items-center justify-center text-[#D1D5DB] active:scale-95"
                  title={`Camera (${telemetry.cameraMode})`}
                  aria-label="Switch camera"
                >
                  <Camera className="w-4 h-4" strokeWidth={1.7} />
                </button>
                <button
                  type="button"
                  onClick={onPause}
                  className="touch-control w-9 h-9 rounded-full bg-[#101218]/65 backdrop-blur-md border border-white/15 flex items-center justify-center text-[#D1D5DB] active:scale-95"
                  title="Pause race"
                  aria-label="Pause race"
                >
                  <Pause className="w-4 h-4" strokeWidth={1.7} />
                </button>
                <button
                  type="button"
                  onClick={onExitToMenu}
                  className="touch-control w-9 h-9 rounded-full bg-[#101218]/65 backdrop-blur-md border border-white/15 flex items-center justify-center text-[#D1D5DB] active:scale-95"
                  title="Exit to menu"
                  aria-label="Exit to menu"
                >
                  <ArrowLeft className="w-4 h-4" strokeWidth={1.7} />
                </button>
              </div>

              {showMinimap && telemetry.minimapPoints.length > 0 && (
                <div
                  data-testid="mobile-hud-minimap"
                  className="w-[78px] h-[78px] sm:w-[90px] sm:h-[90px] rounded-lg bg-[#101218]/45 backdrop-blur-sm border border-white/10 p-1.5"
                >
                  <svg viewBox="0 0 1 1" className="w-full h-full overflow-visible">
                    <polygon
                      points={minimapPolygonPoints}
                      fill="none"
                      stroke="rgba(255,255,255,0.28)"
                      strokeWidth="0.05"
                      strokeLinejoin="round"
                    />
                    {telemetry.isRealRace &&
                      telemetry.pitDots.map((pDot, idx) => (
                        <rect
                          key={`mpit-${idx}`}
                          x={pDot.x - 0.024}
                          y={pDot.y - 0.024}
                          width="0.048"
                          height="0.048"
                          fill="#FACC15"
                        />
                      ))}
                    {telemetry.racerDots.map((dot, i) => (
                      <circle
                        key={i}
                        cx={dot.x}
                        cy={dot.y}
                        r={dot.isPlayer ? 0.052 : 0.032}
                        fill={dot.isPlayer ? '#E10600' : '#E5E7EB'}
                        stroke="#0A0B0E"
                        strokeWidth="0.012"
                      />
                    ))}
                  </svg>
                </div>
              )}
            </div>
          </div>

          {/* Center: Floating Starting Lights / Lights Out & First-Race Tutorial Hint (does not push bottom controls) */}
          <div className="pointer-events-none fixed inset-x-0 top-[22%] z-10 flex flex-col items-center justify-center gap-2 px-4">
            {countdownLights > 0 && (
              <div className="paddock-panel px-5 py-3 flex flex-col items-center gap-2">
                <div className="text-[11px] font-medium text-[#A1A7B3]">Formation grid</div>
                <div className="flex items-center gap-2.5">
                  {[1, 2, 3, 4, 5].map((idx) => (
                    <div
                      key={idx}
                      className={`w-5 h-5 rounded-full border transition-colors ${
                        idx <= countdownLights
                          ? 'bg-[#E10600] border-red-300'
                          : 'bg-[#1D0B0B] border-white/[0.12]'
                      }`}
                    />
                  ))}
                </div>
              </div>
            )}

            {goBanner && (
              <div className="rounded-md bg-[#E10600] px-6 py-1.5">
                <div className="font-display text-lg font-semibold uppercase tracking-wider text-white">
                  Lights out
                </div>
              </div>
            )}

            {showTutorialHint && !results && !isPaused && (
              <button
                type="button"
                data-testid="touch-tutorial-hint"
                onClick={dismissTutorial}
                className="pointer-events-auto rounded-full bg-[#101218]/85 backdrop-blur-md border border-white/20 px-4 py-1.5 text-[11px] font-medium text-[#F4F5F7] shadow-lg"
              >
                {touchLeftHanded
                  ? 'Left thumb: Gas / Brake · Right thumb: Steer (tap to hide)'
                  : 'Left thumb: Steer · Right thumb: Gas / Brake / DRS (tap to hide)'}
              </button>
            )}
          </div>

          {/* Bottom: Pinned Left & Right Thumb Clusters + Centered Mini Speedometer with RPM Arc */}
          <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex items-end w-full race-touch-bottom">
            <MobileControls
              touchStateRef={touchStateRef}
              steeringMode={touchSteeringMode}
              controlSize={touchControlSize}
              controlOpacity={touchControlOpacity}
              leftHanded={touchLeftHanded}
              haptics={touchHaptics}
              canQuickPit={telemetry.canQuickPit}
              drsAvailable={telemetry.drsAvailable}
              drsActive={telemetry.drsActive}
              manualTransmission={manualTransmission}
              onQuickPit={onQuickPit}
            />

            {/* Small Centered Speedometer with Large Gear & Thin RPM Arc */}
            <div
              data-testid="mobile-hud-speedo"
              className="pointer-events-none absolute left-1/2 -translate-x-1/2 bottom-1 flex flex-col items-center justify-end bg-[#101218]/55 backdrop-blur-md border border-white/10 rounded-xl px-3 pt-1 pb-1.5 min-w-[96px]"
            >
              <svg viewBox="0 0 100 32" className="w-20 h-6 overflow-visible">
                <path
                  d="M 10 46 A 40 40 0 0 1 90 46"
                  fill="none"
                  stroke="rgba(255,255,255,0.14)"
                  strokeWidth="4"
                  strokeLinecap="round"
                  transform="translate(0, -18)"
                />
                <path
                  d="M 10 46 A 40 40 0 0 1 90 46"
                  fill="none"
                  stroke={rpmStrokeColor}
                  strokeWidth="4"
                  strokeLinecap="round"
                  strokeDasharray={rpmArcLen}
                  strokeDashoffset={rpmArcOffset}
                  transform="translate(0, -18)"
                />
              </svg>
              <div className="font-mono-tech text-2xl font-bold leading-none text-[#E10600] -mt-1">
                {telemetry.gear}
              </div>
              <div className="font-mono-tech text-[11px] font-semibold text-[#F4F5F7] mt-0.5 leading-none">
                {telemetry.speedKmh} <span className="text-[9px] text-[#8E95A3]">km/h</span>
              </div>
            </div>
          </div>

          {/* Mobile Pit Compound Selector Bottom Sheet (only while pitting) */}
          {telemetry.isPitting && (
            <div
              data-testid="mobile-pit-sheet"
              style={{ paddingBottom: 'max(14px, env(safe-area-inset-bottom))' }}
              className="pointer-events-auto fixed bottom-0 inset-x-0 z-30 bg-[#101218]/96 backdrop-blur-lg border-t-2 border-t-[#E10600] rounded-t-2xl px-4 pt-3.5 shadow-[0_-12px_36px_rgba(0,0,0,0.65)]"
            >
              <div className="max-w-lg mx-auto space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 font-semibold text-[#F4F5F7]">
                    <Wrench className="w-3.5 h-3.5 text-[#E10600]" strokeWidth={1.8} />
                    Pit 0{telemetry.activePitId ?? 1} · Choose tyre compound
                  </span>
                  <span className="font-mono-tech text-[#A1A7B3]">
                    {Math.round(telemetry.pitProgress * 100)}%
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-[#232732] overflow-hidden">
                  <div
                    className="h-full bg-[#E10600]"
                    style={{ width: `${Math.round(telemetry.pitProgress * 100)}%` }}
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(['Soft', 'Medium', 'Hard'] as TyreCompound[]).map((comp) => {
                    const cInfo = TYRE_COMPOUNDS[comp];
                    const selected = telemetry.tyreCompound === comp;
                    return (
                      <button
                        key={comp}
                        type="button"
                        onClick={() => onSelectPitTyre(comp)}
                        className={`touch-control h-12 rounded-xl border flex items-center justify-center gap-2 text-xs font-semibold ${
                          selected
                            ? 'bg-[#1D202A] border-white text-white'
                            : 'bg-[#14171E] border-white/15 text-[#D1D5DB]'
                        }`}
                      >
                        <span
                          className="w-4 h-4 rounded-full text-[9px] font-mono-tech font-bold text-[#0A0B0E] inline-flex items-center justify-center"
                          style={{ backgroundColor: cInfo.color }}
                        >
                          {cInfo.short}
                        </span>
                        <span>{comp}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </>
      ) : (
        <>
          {/* DESKTOP & GAMEPAD HUD (UNCHANGED) */}
          <div className="flex items-start justify-between gap-2 sm:gap-4">
            {/* Top-Left: Position, Lap, Timing, Fuel & Tyres */}
            <div className="flex items-start gap-1.5 sm:gap-2.5 flex-wrap">
              <div className="paddock-panel px-2.5 sm:px-3.5 py-1.5 sm:py-2 border-l-2 border-l-[#E10600]">
                <div className="text-[10px] sm:text-[11px] text-[#8E95A3]">Position</div>
                <div className="font-mono-tech text-base sm:text-xl font-semibold leading-tight text-[#F4F5F7]">
                  P{telemetry.position}
                  <span className="text-[11px] sm:text-xs text-[#6E7685]">/{telemetry.totalRacers}</span>
                </div>
              </div>

              <div className="paddock-panel px-2.5 sm:px-3.5 py-1.5 sm:py-2">
                <div className="text-[10px] sm:text-[11px] text-[#8E95A3]">Lap</div>
                <div className="font-mono-tech text-base sm:text-xl font-semibold leading-tight text-[#F4F5F7]">
                  {telemetry.lap}
                  <span className="text-[11px] sm:text-xs text-[#6E7685]">/{telemetry.totalLaps}</span>
                </div>
              </div>

              <div className="paddock-panel hidden sm:block px-3.5 py-2 min-w-[205px]">
                <div className="flex items-center justify-between text-[11px] text-[#8E95A3]">
                  <span>Lap time (S{telemetry.currentSector})</span>
                  {telemetry.deltaMs !== null && (
                    <span
                      className={`font-mono-tech font-semibold ${
                        telemetry.deltaMs <= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {telemetry.deltaMs <= 0 ? '' : '+'}
                      {(telemetry.deltaMs / 1000).toFixed(3)}s
                    </span>
                  )}
                </div>
                <div className="font-mono-tech text-sm font-medium text-[#F4F5F7] leading-tight mt-0.5">
                  {formatRaceTime(telemetry.currentLapMs)}
                </div>
                <div className="font-mono-tech text-[11px] text-[#8E95A3] flex items-center justify-between gap-3 mt-0.5">
                  <span>Last {formatRaceTime(telemetry.lastLapMs)}</span>
                  <span className="text-[#CBD5E1]">Best {formatRaceTime(telemetry.bestLapMs)}</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5 mt-1.5 pt-1 border-t border-white/10 font-mono-tech text-[10px]">
                  {[0, 1, 2].map((idx) => {
                    const secMs = telemetry.sectorTimesMs[idx];
                    const bestSecMs = telemetry.bestSectorsMs[idx];
                    const isBest = secMs !== null && bestSecMs !== null && secMs <= bestSecMs + 1;
                    const isActive = telemetry.currentSector === idx + 1 && secMs === null;
                    return (
                      <div
                        key={idx}
                        className={`rounded px-1 py-0.5 text-center ${
                          isBest
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : isActive
                              ? 'bg-white/10 text-[#F4F5F7]'
                              : 'bg-black/25 text-[#8E95A3]'
                        }`}
                      >
                        S{idx + 1} {secMs !== null ? `${(secMs / 1000).toFixed(2)}` : '--.--'}
                      </div>
                    );
                  })}
                </div>
              </div>

              {telemetry.ghostActive && telemetry.ghostGapSec !== null && (
                <div
                  data-testid="hades-ghost-gap-pill"
                  className="paddock-panel px-3 py-1.5 border-l-2 border-l-[#F97316]"
                >
                  <div className="text-[10px] text-[#FDBA74]">Hades ghost</div>
                  <div
                    className={`font-mono-tech text-sm font-semibold leading-tight ${
                      telemetry.ghostGapSec <= 0 ? 'text-[#2DD4BF]' : 'text-[#F4F5F7]'
                    }`}
                  >
                    {telemetry.ghostGapSec > 0
                      ? `+${telemetry.ghostGapSec.toFixed(1)}s`
                      : `${telemetry.ghostGapSec.toFixed(1)}s`}
                  </div>
                  {trialChapter?.requireBeatGhostLap && telemetry.ghostBestLapMs !== null && (
                    <div className="font-mono-tech text-[10px] text-[#A1A7B3] mt-0.5">
                      Ghost Lap {formatRaceTime(telemetry.ghostBestLapMs)}
                    </div>
                  )}
                </div>
              )}

              {((telemetry.penaltyMs ?? telemetry.resetPenaltyMs ?? 0) > 0 ||
                telemetry.lapInvalid ||
                (telemetry.damageLevel ?? 0) > 0 ||
                telemetry.gripPenaltyActive) && (
                <div className="paddock-panel px-3 py-1.5 border-l-2 border-l-[#E10600] space-y-0.5">
                  {(telemetry.penaltyMs ?? telemetry.resetPenaltyMs ?? 0) > 0 && (
                    <div>
                      <div className="text-[10px] text-[#FCA5A5]">Time penalty</div>
                      <div className="font-mono-tech text-sm font-semibold text-[#F4F5F7]">
                        +{((telemetry.penaltyMs ?? telemetry.resetPenaltyMs ?? 0) / 1000).toFixed(1)}s
                      </div>
                    </div>
                  )}
                  {telemetry.lapInvalid && (
                    <div className="text-[10px] font-mono-tech font-bold text-amber-400">
                      LAP INVALID (TRACK LIMITS)
                    </div>
                  )}
                  {telemetry.gripPenaltyActive && (
                    <div className="text-[10px] font-mono-tech text-orange-300">
                      REDUCED GRIP (IMPACT)
                    </div>
                  )}
                  {(telemetry.damageLevel ?? 0) > 0 && (
                    <div className="text-[10px] font-mono-tech text-rose-300">
                      CAR DAMAGE ({telemetry.damageLevel}/3)
                    </div>
                  )}
                </div>
              )}

              {telemetry.isRealRace && (
                <div className="paddock-panel px-2.5 sm:px-3.5 py-1.5 sm:py-2 min-w-[132px] sm:min-w-[180px]">
                  <div className="flex items-center justify-between text-[11px] mb-1">
                    <span className="text-[#8E95A3] flex items-center gap-1">
                      <Fuel className="w-3 h-3" strokeWidth={1.5} />
                      Fuel
                    </span>
                    <span
                      className={`font-mono-tech font-medium ${
                        lowFuel ? 'text-[#E10600]' : 'text-[#F4F5F7]'
                      }`}
                    >
                      {telemetry.fuelPct}%
                    </span>
                  </div>
                  <div className="h-1 rounded-sm bg-[#232732] overflow-hidden mb-2">
                    <div
                      className={`h-full ${lowFuel ? 'bg-[#E10600]' : 'bg-[#F4F5F7]'}`}
                      style={{ width: `${telemetry.fuelPct}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-between text-[11px] mb-1">
                    <span className="text-[#8E95A3] flex items-center gap-1.5">
                      <span
                        className="w-3.5 h-3.5 rounded-full text-[9px] font-mono-tech font-semibold text-[#0A0B0E] inline-flex items-center justify-center"
                        style={{ backgroundColor: compoundInfo.color }}
                      >
                        {compoundInfo.short}
                      </span>
                      {telemetry.tyreCompound}
                    </span>
                    <span
                      className={`font-mono-tech font-medium ${
                        wornTyres ? 'text-[#E10600]' : 'text-[#F4F5F7]'
                      }`}
                    >
                      {telemetry.tyrePct}%
                    </span>
                  </div>
                  <div className="h-1 rounded-sm bg-[#232732] overflow-hidden">
                    <div
                      className={`h-full ${wornTyres ? 'bg-[#E10600]' : 'bg-emerald-400'}`}
                      style={{ width: `${telemetry.tyrePct}%` }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Top-Center: Pit Notices, Radio Toast & Active Pit Stop Service Bar */}
            <div className="flex flex-col items-center gap-2 max-w-md">
              {telemetry.penaltyToast && !results && !isPaused && (
                <div
                  key={telemetry.penaltyToast.key}
                  className={`backdrop-blur-md border rounded-full px-3 py-0.5 text-[11px] font-mono-tech font-bold shadow-lg ${
                    telemetry.penaltyToast.severity === 'heavy'
                      ? 'bg-[#E10600]/90 border-red-300/40 text-white'
                      : telemetry.penaltyToast.severity === 'medium'
                        ? 'bg-orange-600/90 border-orange-300/40 text-white'
                        : 'bg-amber-500/90 border-amber-200/40 text-black'
                  }`}
                >
                  {telemetry.penaltyToast.text}
                </div>
              )}

              {radioToast && !results && !isPaused && (() => {
                const rm = getSpeakerVisualMeta(radioToast.speaker);
                return (
                  <div
                    key={radioToast.key}
                    data-testid="race-radio-toast"
                    className="paddock-panel border-l-2 px-3.5 py-1.5 flex items-center gap-2 max-w-md shadow-lg"
                    style={{ borderLeftColor: rm.accent }}
                  >
                    <Radio className="w-3.5 h-3.5 shrink-0" style={{ color: rm.accent }} strokeWidth={1.8} />
                    <span
                      className="font-mono-tech text-[10px] font-bold uppercase tracking-wider shrink-0"
                      style={{ color: rm.accent }}
                    >
                      {rm.label.split(' ')[0]}
                    </span>
                    <span className="text-xs text-[#F4F5F7] truncate">{radioToast.text}</span>
                  </div>
                );
              })()}

              {telemetry.isPitting && (
                <div className="pointer-events-auto paddock-panel px-4 py-3 border-t-2 border-t-[#E10600] w-80">
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 font-medium text-[#F4F5F7]">
                      <Wrench className="w-3.5 h-3.5 text-[#E10600]" strokeWidth={1.5} />
                      {telemetry.activePitId
                        ? `Pit 0${telemetry.activePitId} · Refuelling & tyres`
                        : 'Refuelling & tyres'}
                    </span>
                    <span className="font-mono-tech text-[#A1A7B3]">
                      {Math.round(telemetry.pitProgress * 100)}%
                    </span>
                  </div>

                  <div className="mt-2 h-1.5 rounded-sm bg-[#232732] overflow-hidden">
                    <div
                      className="h-full bg-[#E10600]"
                      style={{ width: `${Math.round(telemetry.pitProgress * 100)}%` }}
                    />
                  </div>

                  <div className="mt-2.5 grid grid-cols-3 gap-1.5">
                    {(['Soft', 'Medium', 'Hard'] as TyreCompound[]).map((comp, idx) => {
                      const cInfo = TYRE_COMPOUNDS[comp];
                      return (
                        <button
                          key={comp}
                          type="button"
                          onClick={() => onSelectPitTyre(comp)}
                          className="h-7 px-2 rounded bg-[#14171E] hover:bg-[#1E222D] border border-white/[0.1] text-[11px] font-medium text-[#F4F5F7] flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <span
                            className="w-3 h-3 rounded-full text-[8px] font-mono-tech font-semibold text-[#0A0B0E] inline-flex items-center justify-center"
                            style={{ backgroundColor: cInfo.color }}
                          >
                            {cInfo.short}
                          </span>
                          <span>
                            {idx + 1}. {comp}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {showPitNotice && (
                <div className="paddock-panel px-4 py-2 border-l-2 border-l-[#E10600] text-xs text-[#F4F5F7] text-center">
                  {telemetry.fuelPct <= 0
                    ? 'Out of fuel — enter any Pit Box or press B near a pit lane'
                    : telemetry.canQuickPit
                      ? `Pit 0${telemetry.activePitId ?? 1} open — drive into Pit Box or press B`
                      : 'Low fuel or worn tyres — pit at any of the 7 pit stations'}
                </div>
              )}
            </div>

            {/* Top-Right: Circuit, Camera, Pause, Menu */}
            <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2 shrink-0">
              <div className="paddock-panel hidden xl:flex items-center gap-2 h-9 px-3 text-xs text-[#A1A7B3]">
                <Flag className="w-3.5 h-3.5 text-[#8E95A3]" strokeWidth={1.5} />
                <span>{trackName}</span>
              </div>

              <button
                type="button"
                onClick={onCycleCamera}
                className="paddock-panel flex items-center gap-1.5 sm:gap-2 h-9 px-2.5 sm:px-3 text-xs font-medium text-[#A1A7B3] hover:text-[#F4F5F7] hover:border-white/[0.16] transition-colors cursor-pointer"
                title="Switch camera (C)"
              >
                <Camera className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span className="hidden sm:inline">{telemetry.cameraMode}</span>
              </button>

              <button
                type="button"
                onClick={onPause}
                className="paddock-panel flex items-center justify-center w-9 h-9 text-[#A1A7B3] hover:text-[#F4F5F7] hover:border-white/[0.16] transition-colors cursor-pointer"
                title="Pause race (Esc)"
                aria-label="Pause race"
              >
                <Pause className="w-3.5 h-3.5" strokeWidth={1.5} />
              </button>

              <button
                type="button"
                onClick={onExitToMenu}
                className="paddock-panel flex items-center gap-1.5 h-9 px-2.5 sm:px-3 text-xs font-medium text-[#A1A7B3] hover:text-[#F4F5F7] hover:border-white/[0.16] transition-colors cursor-pointer"
                title="Exit to menu"
              >
                <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span className="hidden sm:inline">Menu</span>
              </button>
            </div>
          </div>

          {/* Center: Starting Lights / Lights Out */}
          <div className="flex flex-col items-center justify-center">
            {countdownLights > 0 && (
              <div className="paddock-panel px-6 py-4 flex flex-col items-center gap-3">
                <div className="text-xs font-medium text-[#A1A7B3]">Formation grid</div>
                <div className="flex items-center gap-3">
                  {[1, 2, 3, 4, 5].map((idx) => (
                    <div
                      key={idx}
                      className={`w-6 h-6 rounded-full border transition-colors ${
                        idx <= countdownLights
                          ? 'bg-[#E10600] border-red-300'
                          : 'bg-[#1D0B0B] border-white/[0.12]'
                      }`}
                    />
                  ))}
                </div>
              </div>
            )}

            {goBanner && (
              <div className="rounded-md bg-[#E10600] px-7 py-2">
                <div className="font-display text-xl font-semibold uppercase tracking-wider text-white">
                  Lights out
                </div>
              </div>
            )}
          </div>

          {/* Bottom Bar: Standard Desktop + Gamepad HUD */}
          <div className="flex items-end justify-between gap-4">
            {showMinimap && telemetry.minimapPoints.length > 0 ? (
              <div className="paddock-panel p-3 w-36 h-36">
                <svg viewBox="0 0 1 1" className="w-full h-full overflow-visible">
                  <polygon
                    points={minimapPolygonPoints}
                    fill="none"
                    stroke="rgba(255,255,255,0.24)"
                    strokeWidth="0.045"
                    strokeLinejoin="round"
                  />
                  {telemetry.isRealRace &&
                    telemetry.pitDots.map((pDot, idx) => (
                      <rect
                        key={`pit-${idx}`}
                        x={pDot.x - 0.024}
                        y={pDot.y - 0.024}
                        width="0.048"
                        height="0.048"
                        fill="#FACC15"
                        stroke="#0A0B0E"
                        strokeWidth="0.01"
                      />
                    ))}
                  {telemetry.racerDots.map((dot, i) => (
                    <circle
                      key={i}
                      cx={dot.x}
                      cy={dot.y}
                      r={dot.isPlayer ? 0.045 : 0.03}
                      fill={dot.isPlayer ? '#E10600' : '#E5E7EB'}
                      stroke="#0A0B0E"
                      strokeWidth="0.012"
                    />
                  ))}
                </svg>
              </div>
            ) : (
              <div />
            )}

            <div className="hidden lg:flex items-center gap-3 text-[11px] text-[#8E95A3] bg-[#101218]/85 px-3.5 py-1.5 rounded-md border border-white/[0.07]">
              {gamepad.connected ? (
                <>
                  <span>RT/LT Drive</span>
                  <span>LS Steer</span>
                  <span>B/RB DRS</span>
                  {telemetry.isRealRace && <span>LB Pit</span>}
                  <span>Y Cam</span>
                  <span>Back Reset</span>
                  <span>Start Pause</span>
                </>
              ) : (
                <>
                  <span>W/S Drive</span>
                  <span>A/D Steer</span>
                  <span>Space DRS</span>
                  {telemetry.isRealRace && <span>B Pit</span>}
                  <span>C Cam</span>
                  <span>R Reset</span>
                  <span>Esc Pause</span>
                </>
              )}
            </div>

            <div className="iv-glass-panel-strong px-4.5 py-3.5 min-w-[236px] border-r-2 border-r-[#ff3b1f]">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  {/* Broadcast RPM Arc Gauge */}
                  <div className="relative w-14 h-12 flex items-end justify-center shrink-0">
                    <svg viewBox="0 0 100 56" className="w-14 h-12 overflow-visible">
                      <path
                        d="M 10 48 A 40 40 0 0 1 90 48"
                        fill="none"
                        stroke="rgba(255,255,255,0.12)"
                        strokeWidth="6"
                        strokeLinecap="round"
                      />
                      <path
                        d="M 10 48 A 40 40 0 0 1 90 48"
                        fill="none"
                        stroke={rpmStrokeColor}
                        strokeWidth="6"
                        strokeLinecap="round"
                        strokeDasharray={rpmArcLen}
                        strokeDashoffset={rpmArcOffset}
                      />
                    </svg>
                    <span className="absolute bottom-0 font-hero italic font-black text-2xl leading-none text-[#ff4526]">
                      {telemetry.gear}
                    </span>
                  </div>

                  <div>
                    <div className="font-hero italic font-black text-3xl leading-none text-white tabular-nums">
                      {telemetry.speedKmh}
                    </div>
                    <div className="text-[10px] font-display font-bold uppercase tracking-[0.2em] text-[#8d99b0] mt-1">
                      KM/H
                    </div>
                  </div>
                </div>

                <div className="text-right">
                  {telemetry.drsActive ? (
                    <span className="inline-block px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/60 text-[10px] font-display font-bold text-emerald-300 shadow-[0_0_12px_rgba(52,211,153,0.4)]">
                      DRS
                    </span>
                  ) : telemetry.drsAvailable ? (
                    <span className="inline-block px-2 py-0.5 rounded-full bg-[#22d3ee]/16 border border-[#22d3ee]/50 text-[10px] font-display font-bold text-[#7eeeff]">
                      DRS RDY
                    </span>
                  ) : (
                    <span className="inline-block px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/10 text-[10px] font-mono-tech text-[#7f8ba3]">
                      GEAR
                    </span>
                  )}
                </div>
              </div>

              <div className="mt-2.5 flex items-center gap-1">
                {Array.from({ length: rpmSegments }).map((_, idx) => {
                  const lit = idx < activeSegments;
                  const color =
                    idx >= rpmSegments - 3
                      ? 'bg-[#ff2b1a] shadow-[0_0_6px_rgba(255,43,26,0.75)]'
                      : idx >= rpmSegments - 6
                        ? 'bg-[#f5b942] shadow-[0_0_5px_rgba(245,185,66,0.55)]'
                        : 'bg-[#22d3ee]';
                  return (
                    <div
                      key={idx}
                      className={`h-1.5 flex-1 rounded-[1.5px] transition-colors ${
                        lit ? color : 'bg-white/[0.09]'
                      }`}
                    />
                  );
                })}
              </div>
            </div>
          </div>
        </>
      )}

      {/* Pause Modal */}
      {isPaused && !results && (
        <div className="pointer-events-auto fixed inset-0 z-30 bg-black/75 flex items-center justify-center p-4">
          <div className="paddock-panel w-full max-w-sm p-6 border-t-2 border-t-[#E10600]">
            <div className="flex items-center gap-2 text-xs text-[#A1A7B3]">
              <Pause className="w-4 h-4 text-[#8E95A3]" strokeWidth={1.5} />
              <span>Session paused</span>
            </div>
            <h2 className="font-display text-2xl font-semibold text-[#F4F5F7] mt-1">
              {trackName}
            </h2>
            {trialChapter?.restartPenaltyAfterLap1Sec && telemetry.lap >= 2 && (
              <div className="mt-2.5 px-3 py-2 rounded bg-[#261614] border border-amber-500/40 text-[11px] text-amber-200 leading-snug">
                No free restarts after Lap 1: resetting or restarting adds +
                {trialChapter.restartPenaltyAfterLap1Sec}s to your race time.
              </div>
            )}

            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                data-gamepad-back="true"
                onClick={onResume}
                className="flex items-center justify-center gap-2 h-10 rounded-md bg-[#E10600] hover:bg-[#C90600] text-[#F4F5F7] text-sm font-semibold transition-colors cursor-pointer"
              >
                <Play className="w-4 h-4" strokeWidth={1.5} />
                <span>Resume race</span>
              </button>

              {showTouchControls && (
                <button
                  type="button"
                  onClick={() => {
                    onResetCar();
                    onResume();
                  }}
                  className="flex items-center justify-center gap-2 h-10 rounded-md bg-[#181B22] hover:bg-[#20242E] border border-white/[0.08] text-[#F4F5F7] text-sm font-medium transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" strokeWidth={1.5} />
                  <span>Reset car to track</span>
                </button>
              )}

              <button
                type="button"
                onClick={onRestart}
                className="flex items-center justify-center gap-2 h-10 rounded-md bg-[#181B22] hover:bg-[#20242E] border border-white/[0.08] text-[#F4F5F7] text-sm font-medium transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" strokeWidth={1.5} />
                <span>Restart race</span>
              </button>

              {canFs ? (
                <button
                  type="button"
                  data-testid="pause-fullscreen-btn"
                  onClick={handleToggleFullscreen}
                  className="flex items-center justify-center gap-2 h-11 rounded-md bg-[#181B22] hover:bg-[#20242E] border border-white/[0.08] text-[#F4F5F7] text-sm font-medium transition-colors cursor-pointer"
                >
                  {isFullscreen ? (
                    <Minimize2 className="w-4 h-4" strokeWidth={1.5} />
                  ) : (
                    <Maximize2 className="w-4 h-4" strokeWidth={1.5} />
                  )}
                  <span>{isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}</span>
                </button>
              ) : showIosFsHint ? (
                <div
                  data-testid="pause-ios-fullscreen-hint"
                  className="px-3 py-2 rounded-md bg-[#181B22] border border-white/[0.08] text-[11px] text-[#A1A7B3] text-center"
                >
                  Add to Home Screen for fullscreen
                </div>
              ) : null}

              <button
                type="button"
                onClick={onExitToMenu}
                className="flex items-center justify-center gap-2 h-10 rounded-md bg-transparent hover:bg-white/[0.05] border border-white/[0.08] text-[#A1A7B3] text-sm font-medium transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" strokeWidth={1.5} />
                <span>Return to main menu</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Interactive Story Race Events (Top-Center / Non-blocking over road & pedals) */}
      {storyEventUi && !results && !isPaused && (
        <div className="pointer-events-none fixed inset-x-0 top-[14%] sm:top-[16%] z-25 flex flex-col items-center gap-2 px-3">
          {storyEventUi.ch4HoldStopActive && (
            <div
              data-testid="story-hold-stop-prompt"
              className="pointer-events-auto paddock-panel border-2 border-[#B3261E] bg-[#160D0E]/92 px-4 py-2.5 rounded-xl flex items-center gap-3 shadow-2xl max-w-md"
            >
              <div className="min-w-0">
                <div className="text-[10px] font-mono-tech uppercase tracking-wider text-[#FCA5A5]">
                  Yellow Flag Turn 9 · Jun Sato Crash Ahead
                </div>
                <div className="text-xs sm:text-sm font-bold text-[#F5F2EA]">
                  Hold Stop to rescue Jun safely
                </div>
                <div className="mt-1 h-1.5 w-40 sm:w-48 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-[#C9A227] transition-all duration-75"
                    style={{ width: `${Math.round(storyEventUi.ch4HoldStopProgress * 100)}%` }}
                  />
                </div>
              </div>
              <button
                type="button"
                data-testid="story-hold-stop-btn"
                onPointerDown={() => onStoryHoldStopChange?.(true)}
                onPointerUp={() => onStoryHoldStopChange?.(false)}
                onPointerLeave={() => onStoryHoldStopChange?.(false)}
                onPointerCancel={() => onStoryHoldStopChange?.(false)}
                className="touch-control min-h-[48px] px-4 rounded-lg bg-[#C9A227] hover:bg-[#B8921F] text-[#111216] text-xs font-extrabold uppercase tracking-wider shrink-0 cursor-pointer active:scale-95"
              >
                Hold to Stop
              </button>
            </div>
          )}

          {storyEventUi.ch4RescuedNotice && (
            <div className="px-4 py-1.5 rounded-full bg-[#1C1810]/90 border border-[#C9A227] text-xs font-semibold text-[#F5F2EA]">
              Jun pulled clear of the wreck · Rejoining track P9
            </div>
          )}

          {storyEventUi.ch6StrategyChoiceVisible && (
            <div
              data-testid="story-ch6-strategy-prompt"
              className="pointer-events-auto paddock-panel border border-[#C9A227]/60 bg-[#12151E]/92 px-3.5 py-2 rounded-xl flex items-center gap-2.5 shadow-xl"
            >
              <span className="text-[11px] font-mono-tech uppercase text-[#C9A227] shrink-0">
                Teo Strategy
              </span>
              <button
                type="button"
                data-testid="story-strategy-undercut"
                onClick={() => onStoryStrategyChoice?.('undercut')}
                className="touch-control min-h-[40px] px-3 rounded-lg bg-[#C9A227] text-[#111216] text-xs font-bold cursor-pointer"
              >
                1 · Undercut (Pit)
              </button>
              <button
                type="button"
                data-testid="story-strategy-overcut"
                onClick={() => onStoryStrategyChoice?.('overcut')}
                className="touch-control min-h-[40px] px-3 rounded-lg bg-[#1F2430] border border-white/20 text-[#F5F2EA] text-xs font-bold cursor-pointer"
              >
                2 · Overcut (Stay)
              </button>
            </div>
          )}

          {storyEventUi.ch6ErsFaultActive && storyEventUi.ch6StyxPhase === 'none' && (
            <div
              data-testid="story-ch6-ers-badge"
              className={`px-3 py-1 rounded-full text-[11px] font-mono-tech font-bold border ${
                storyEventUi.ch6ErsChargesRemaining > 0
                  ? 'bg-[#1D170E]/90 border-[#C9A227] text-[#FACC15]'
                  : 'bg-[#1B1012]/90 border-[#B3261E]/60 text-[#FCA5A5]'
              }`}
            >
              {storyEventUi.ch6ErsChargesRemaining > 0
                ? 'ERS FAULT · 1 DEPLOY CHARGE SAVED'
                : 'ERS FAULT · BATTERY DEPLETED'}
            </div>
          )}

          {storyEventUi.ch6StyxPhase !== 'none' && (
            <div
              data-testid="story-styx-qte"
              className="pointer-events-auto paddock-panel border-2 border-[#C9A227] bg-[#14110E]/92 px-4 py-2.5 rounded-xl flex items-center gap-3 shadow-[0_0_32px_rgba(201,162,39,0.35)]"
            >
              <div>
                <div className="text-[10px] font-mono-tech uppercase tracking-wider text-[#C9A227]">
                  The Styx · Slow Motion Pass
                </div>
                <div className="text-xs sm:text-sm font-bold text-[#F5F2EA]">
                  {storyEventUi.ch6StyxPhase === 'outside'
                    ? 'Hold Right / Outside Line!'
                    : 'EXIT OPEN — HIT DEPLOY!'}
                </div>
                {storyEventUi.ch6StyxPhase === 'outside' && (
                  <div className="mt-1 h-1.5 w-36 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-[#C9A227]"
                      style={{ width: `${Math.round(storyEventUi.ch6StyxOutsideProgress * 100)}%` }}
                    />
                  </div>
                )}
              </div>

              {storyEventUi.ch6StyxPhase === 'outside' ? (
                <button
                  type="button"
                  data-testid="story-styx-outside-btn"
                  onPointerDown={() => onStoryStyxOutsideChange?.(true)}
                  onPointerUp={() => onStoryStyxOutsideChange?.(false)}
                  onPointerLeave={() => onStoryStyxOutsideChange?.(false)}
                  onPointerCancel={() => onStoryStyxOutsideChange?.(false)}
                  className="touch-control min-h-[48px] px-4 rounded-lg bg-[#C9A227] text-[#111216] text-xs font-extrabold uppercase cursor-pointer active:scale-95"
                >
                  Hold Outside
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="story-styx-deploy-btn"
                  onClick={() => onStoryStyxDeploy?.()}
                  className="touch-control min-h-[48px] px-5 rounded-lg bg-[#E10600] hover:bg-[#C90600] text-white text-xs font-extrabold uppercase animate-pulse cursor-pointer active:scale-95"
                >
                  Deploy!
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Race Scoreboard + Post-Race Story Cutscenes & Trial Finale Card */}
      {results &&
        (() => {
          const playerEntry = results.find((r) => r.isPlayer);
          const winnerEntry = results[0];
          const totalBonus = storyResult?.bonusRsAwarded ?? 0;
          const totalRsEarned = earnedCredits + totalBonus;
          const pos = playerEntry?.position ?? results.length;
          const isWinner = pos === 1;
          const isPodium = pos <= 3;

          const campaignPostLines: StoryDialogueLine[] = storyChapter && storyResult
            ? (() => {
                if (storyChapter.scriptedEvent === 'ch3-port-saline-crash' || storyChapter.scriptedEvent === 'ch4-kirin-rescue') {
                  return [...(storyChapter.eventLines ?? []), ...(storyChapter.postLines ?? [])];
                }
                if (storyResult.passed) {
                  if (storyChapter.id === 'out-ch1') {
                    return pos === 2
                      ? storyChapter.p2WinLines ?? []
                      : storyChapter.genericWinLines ?? storyChapter.p2WinLines ?? [];
                  }
                  if (storyChapter.id === 'out-ch6') {
                    return storyResult.isStyxPassWin || (typeof storyResult.photoFinishGapSec === 'number' && storyResult.photoFinishGapSec < 0.01)
                      ? storyChapter.p2WinLines ?? []
                      : storyChapter.genericWinLines ?? storyChapter.p2WinLines ?? [];
                  }
                  return storyChapter.p2WinLines ?? [];
                }
                return storyChapter.failLines ?? [];
              })()
            : [];

          const hasResultDialogue = Boolean(
            storyChapter && storyResult && campaignPostLines.length > 0 && !skipStoryDialogue
          );

          if (postRaceStage === 'result-cutscene' && storyChapter && storyResult) {
            const seenKey = `${storyChapter.id}-${storyResult.passed ? 'win' : 'fail'}`;
            const finishCutscene = () => {
              onMarkCutsceneSeen?.(seenKey);
              setPostCutsceneDone(true);
              setPostRaceStage('scoreboard');
            };
            return (
              <StoryCutsceneModal
                title={`${storyChapter.code} · ${storyChapter.title}`}
                subtitle={storyResult.passed ? 'Story Event Complete' : 'Retry Ready'}
                lines={campaignPostLines}
                variant={storyResult.passed ? 'win' : 'fail'}
                helmetConfig={NR_CHARACTER_PROFILE.helmet}
                graphicsQuality={graphicsQuality}
                musicMood={storyChapter.musicMood}
                unlockBanner={
                  storyResult.unlockedCarName
                    ? `Unlocked: ${storyResult.unlockedCarName}`
                    : undefined
                }
                confirmLabel={storyChapter.id === 'out-ch6' && storyResult.passed ? 'Scoreboard & Epilogue' : 'Scoreboard'}
                onComplete={finishCutscene}
                onSkip={finishCutscene}
              />
            );
          }

          if (postRaceStage === 'trial-end') {
            const finishTrialCard = () => {
              setPostCutsceneDone(true);
              setPostRaceStage('scoreboard');
            };
            return (
              <StoryCutsceneModal
                title="Underworld Trials · Complete"
                subtitle="10/10 Hard Challenges Cleared"
                lines={[
                  {
                    speaker: 'TITLE',
                    text: 'NEXT SEASON: THE CHAMPION DEFENDS.',
                    sceneMood: 'black',
                  },
                ]}
                variant="trial-end"
                graphicsQuality={graphicsQuality}
                confirmLabel="Continue"
                onComplete={finishTrialCard}
                onSkip={finishTrialCard}
              />
            );
          }

          return (
            <div className="pointer-events-auto fixed inset-0 z-40 bg-black/85 flex items-center justify-center p-2 sm:p-4">
              <div className="paddock-panel w-full max-w-3xl p-4 sm:p-6 border-t-2 border-t-[#E10600] max-h-[94vh] flex flex-col">
                {/* Congratulation / Podium Celebration Banner */}
                <div
                  className={`mb-3 px-3.5 py-2.5 rounded-md border flex flex-wrap items-center justify-between gap-2 shrink-0 ${
                    isWinner
                      ? 'bg-[#211A0E] border-[#C9A227]/55'
                      : isPodium
                        ? 'bg-[#17211A] border-emerald-500/35'
                        : 'bg-[#14171E] border-white/[0.08]'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    {storyChapter ? (
                      <StoryPortrait
                        speaker="NR"
                        expression={isWinner || storyResult?.passed ? 'tearful-smile' : 'focused'}
                        playerHelmet={NR_CHARACTER_PROFILE.helmet}
                        size="sm"
                      />
                    ) : (
                      <div
                        className={`w-10 h-10 rounded-md flex items-center justify-center shrink-0 ${
                          isWinner
                            ? 'bg-[#C9A227] text-[#0A0B0E]'
                            : isPodium
                              ? 'bg-emerald-500/20 text-emerald-400'
                              : 'bg-[#1C2029] text-[#A1A7B3]'
                        }`}
                      >
                        <Trophy className="w-5 h-5" strokeWidth={1.75} />
                      </div>
                    )}
                    <div>
                      <div className="font-display text-base md:text-xl font-semibold text-[#F4F5F7] flex items-center gap-2">
                        <span>
                          {storyChapter?.id === 'out-ch3'
                            ? 'Port Saline · Harbour Chicane Incident'
                            : storyChapter?.id === 'out-ch4'
                              ? 'Kirin Ring · P9 (Rescued Jun Sato)'
                              : isWinner
                                ? `Congratulations, ${driverName}! Grand Prix Victory`
                                : isPodium
                                  ? `Congratulations, ${driverName}! Podium Finish (P${pos})`
                                  : `Chequered Flag, ${driverName} — Finished P${pos}`}
                        </span>
                        <HelmetBadgeSvg
                          helmet={
                            storyChapter
                              ? NR_CHARACTER_PROFILE.helmet
                              : helmetConfig ?? NR_CHARACTER_PROFILE.helmet
                          }
                          variant={storyChapter ? 'nr' : 'auto'}
                          className="w-6 h-6 shrink-0"
                        />
                      </div>
                      <div className="text-xs text-[#A1A7B3]">
                        {storyResult?.isStyxPassWin
                          ? 'Photo-finish pass at The Styx (+0.004s) · World Champion'
                          : isWinner
                            ? 'Top step of the podium · Fastest overall race run'
                            : isPodium
                              ? 'Strong race pace to secure championship podium silverware'
                              : 'Official race classification recorded'}
                      </div>
                    </div>
                  </div>

                  {totalRsEarned > 0 && (
                    <div className="px-3 py-1.5 rounded-md bg-[#12141A] border border-emerald-500/30 text-right shrink-0">
                      <div className="text-[10px] uppercase tracking-wider text-emerald-300/80">
                        Total payout
                      </div>
                      <div className="font-mono-tech text-sm font-semibold text-emerald-400">
                        +Rs {totalRsEarned.toLocaleString()}
                      </div>
                    </div>
                  )}
                </div>

                {/* Header */}
                <div className="flex flex-wrap items-start justify-between gap-2 pb-2.5 border-b border-white/[0.08] shrink-0">
                  <div>
                    <h2 className="font-display text-lg md:text-2xl font-semibold text-[#F4F5F7]">
                      {storyChapter ? storyChapter.trackDisplayName : trackName} — Official Scoreboard
                    </h2>
                    <div className="font-mono-tech text-xs text-[#8E95A3] mt-0.5">
                      {raceMeta}
                      {telemetry.isRealRace && ` · ${telemetry.pitStopsDone} pit stops`}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="px-3 py-1 rounded-md bg-[#14171E] border border-white/[0.08] text-center">
                      <div className="text-[10px] uppercase tracking-wider text-[#8E95A3]">Result</div>
                      <div className="font-mono-tech text-sm font-semibold text-[#F4F5F7]">
                        P{pos}/{results.length}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Story / Trial Objective Status */}
                {storyResult && (
                  <div
                    className={`mt-3 px-3.5 py-2.5 rounded-md border flex flex-wrap items-center justify-between gap-2 shrink-0 ${
                      storyResult.passed
                        ? 'bg-[#17211A] border-emerald-500/35'
                        : 'bg-[#221214] border-[#E10600]/40'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      {storyResult.passed ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" strokeWidth={1.5} />
                      ) : (
                        <XCircle className="w-4 h-4 text-[#E10600] shrink-0" strokeWidth={1.5} />
                      )}
                      <div>
                        <div className="text-xs font-semibold text-[#F4F5F7]">
                          {storyResult.isTrial ? `Trial ${storyResult.chapterNumber}` : `Chapter ${storyResult.chapterNumber}`}:{' '}
                          {storyResult.chapterTitle} — {storyResult.passed ? 'Objective cleared' : 'Objective missed'}
                        </div>
                        <div className="text-[11px] text-[#A1A7B3]">
                          {storyChapter ? storyChapter.objectiveSummary : `Target: Finish P${storyResult.targetPosition} or better`}
                          {!storyResult.passed && storyResult.failureReason && (
                            <span className="ml-2 text-[#FCA5A5] font-medium">
                              · {storyResult.failureReason}
                            </span>
                          )}
                          {storyResult.bonusObjectiveMet && (
                            <span className="ml-2 text-[#C9A227] font-semibold">· Bonus cleared</span>
                          )}
                          {storyResult.unlockedCarName && (
                            <span className="ml-2 text-[#FDBA74] font-semibold">
                              · Unlocked {storyResult.unlockedCarName}
                            </span>
                          )}
                          {storyResult.newlyUnlockedAchievements && storyResult.newlyUnlockedAchievements.length > 0 && (
                            <span className="ml-2 text-[#C9A227] font-semibold">
                              · Trophy:{' '}
                              {storyResult.newlyUnlockedAchievements
                                .map((id) => ACHIEVEMENT_LABELS[id])
                                .join(', ')}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Race Winner & Scoreboard Table Header */}
                <div className="mt-3 flex items-center justify-between text-[11px] font-mono-tech text-[#8E95A3] px-3 pb-1.5 border-b border-white/[0.06] shrink-0">
                  <span>
                    Winner: <strong className="text-[#F4F5F7] font-medium">{winnerEntry?.name}</strong>
                  </span>
                  <span>{results.length} classified finishers</span>
                </div>

                {/* Tabular Classification */}
                <div className="flex-1 overflow-y-auto custom-scroll mt-1 pr-1">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="text-[10px] font-mono-tech uppercase tracking-wider text-[#6E7685] border-b border-white/[0.06]">
                        <th className="py-1.5 px-3 w-14">Pos</th>
                        <th className="py-1.5 px-2">Driver</th>
                        <th className="py-1.5 px-2 hidden sm:table-cell">Chassis</th>
                        <th className="py-1.5 px-2 text-right">Best lap</th>
                        <th className="py-1.5 px-3 text-right">Time / Gap</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.05] text-xs">
                      {results.map((entry) => (
                        <tr
                          key={entry.id}
                          className={
                            entry.isPlayer
                              ? 'bg-[#C9A227]/15 text-[#F4F5F7]'
                              : 'bg-transparent text-[#D1D5DB]'
                          }
                        >
                          <td className="py-2 px-3 font-mono-tech font-semibold">
                            <span
                              className={
                                entry.position === 1
                                  ? 'text-[#C9A227]'
                                  : entry.position <= 3
                                    ? 'text-[#FACC15]'
                                    : 'text-[#A1A7B3]'
                              }
                            >
                              P{entry.position}
                            </span>
                          </td>
                          <td className="py-2 px-2">
                            <div className="flex items-center gap-2 font-medium text-[#F4F5F7]">
                              <span>{entry.name}</span>
                              {entry.isPlayer && (
                                <span className="px-1.5 py-0.5 rounded bg-[#C9A227] text-[10px] font-bold text-[#111216]">
                                  YOU
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-2 px-2 text-[#8E95A3] hidden sm:table-cell">
                            {entry.carName}
                          </td>
                          <td className="py-2 px-2 text-right font-mono-tech text-[#A1A7B3]">
                            {formatRaceTime(entry.bestLapMs)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono-tech">
                            <div className="font-medium text-[#F4F5F7]">
                              {entry.position === 1
                                ? formatRaceTime(entry.totalTimeMs)
                                : `+${(entry.gapMs / 1000).toFixed(3)}s`}
                            </div>
                            {typeof entry.penaltyMs === 'number' && entry.penaltyMs > 0 && (
                              <div className="text-[10px] text-[#FCA5A5]">
                                incl. +{(entry.penaltyMs / 1000).toFixed(1)}s pen
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Footer Actions */}
                <div className="mt-3 pt-3 border-t border-white/[0.07] flex flex-wrap gap-2.5 justify-end shrink-0">
                  <button
                    type="button"
                    data-testid="scoreboard-retry-btn"
                    onClick={onRestart}
                    className="flex items-center gap-2 h-10 px-4 rounded-md bg-[#181B22] hover:bg-[#20242E] border border-white/[0.08] text-[#F4F5F7] text-xs sm:text-sm font-medium transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" strokeWidth={1.5} />
                    <span>{storyResult ? 'Retry chapter' : 'Race again'}</span>
                  </button>

                  {hasResultDialogue && !postCutsceneDone && (
                    <button
                      type="button"
                      data-testid="story-continue-cutscene"
                      onClick={() => setPostRaceStage('result-cutscene')}
                      className="flex items-center gap-2 h-10 px-5 rounded-md bg-[#C9A227] hover:bg-[#B8921F] text-[#111216] text-xs sm:text-sm font-bold transition-colors cursor-pointer"
                    >
                      <span>Continue story</span>
                      <ArrowRight className="w-4 h-4" strokeWidth={1.8} />
                    </button>
                  )}

                  {trialChapter?.id === 'ch-10-finale' && storyResult?.passed && !postCutsceneDone && (
                    <button
                      type="button"
                      data-testid="trial-finale-card-open"
                      onClick={() => setPostRaceStage('trial-end')}
                      className="flex items-center gap-2 h-10 px-5 rounded-md bg-[#C9A227] text-[#111216] text-xs sm:text-sm font-bold cursor-pointer"
                    >
                      <span>Championship Card</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  )}

                  {storyResult?.unlockedCarId && onOpenGarageCar && (!hasResultDialogue || postCutsceneDone) && (
                    <button
                      type="button"
                      onClick={() => onOpenGarageCar(storyResult.unlockedCarId!)}
                      className="flex items-center gap-2 h-10 px-4 rounded-md bg-[#B3261E] hover:bg-[#991B1B] text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
                    >
                      <span>Inspect {storyResult.unlockedCarName}</span>
                      <ArrowRight className="w-4 h-4" strokeWidth={1.5} />
                    </button>
                  )}

                  {storyResult?.passed && onNextStoryChapter && (!hasResultDialogue || postCutsceneDone) && (
                    <button
                      type="button"
                      data-testid="scoreboard-next-chapter"
                      onClick={onNextStoryChapter}
                      className="flex items-center gap-2 h-10 px-5 rounded-md bg-[#C9A227] hover:bg-[#B8921F] text-[#111216] text-xs sm:text-sm font-bold transition-colors cursor-pointer"
                    >
                      <span>
                        {storyChapter?.id === 'out-ch6' ? 'Continue to Epilogue' : 'Next chapter'}
                      </span>
                      <ArrowRight className="w-4 h-4" strokeWidth={1.8} />
                    </button>
                  )}

                  <button
                    type="button"
                    data-gamepad-back="true"
                    onClick={onExitToMenu}
                    className={`flex items-center gap-2 h-10 px-4 rounded-md text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                      hasResultDialogue && !postCutsceneDone
                        ? 'bg-transparent hover:bg-white/[0.05] border border-white/[0.08] text-[#A1A7B3]'
                        : 'bg-[#E10600] hover:bg-[#C90600] text-[#F4F5F7]'
                    }`}
                  >
                    <ArrowLeft className="w-4 h-4" strokeWidth={1.5} />
                    <span>{storyResult ? 'Back to paddock' : 'Main menu'}</span>
                  </button>
                </div>
              </div>
            </div>
          );
        })()}
    </div>
  );
};
