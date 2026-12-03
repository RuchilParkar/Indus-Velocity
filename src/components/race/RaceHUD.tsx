import React from 'react';
import { ArrowLeft, ArrowRight, Camera, CheckCircle2, Flag, Fuel, Pause, Play, RotateCcw, Trophy, Wrench, XCircle } from 'lucide-react';
import { TYRE_COMPOUNDS } from '../../data/cars';
import { CameraMode, RaceResultEntry, StoryResultSummary, TyreCompound } from '../../types/game';
import { formatRaceTime } from '../../utils/formatTime';
import { useConnectedGamepad } from '../../input/gamepad';

export interface RaceTelemetry {
  speedKmh: number;
  rpmRatio: number;
  gear: string;
  lap: number;
  totalLaps: number;
  position: number;
  totalRacers: number;
  currentLapMs: number;
  bestLapMs: number | null;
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

interface RaceHUDProps {
  telemetry: RaceTelemetry;
  showMinimap: boolean;
  countdownLights: number;
  goBanner: boolean;
  isPaused: boolean;
  results: RaceResultEntry[] | null;
  earnedCredits: number;
  storyResult?: StoryResultSummary | null;
  driverName: string;
  trackName: string;
  raceMeta: string;
  onSelectPitTyre: (compound: TyreCompound) => void;
  onResume: () => void;
  onRestart: () => void;
  onNextStoryChapter?: () => void;
  onExitToMenu: () => void;
  onCycleCamera: () => void;
}

export const RaceHUD: React.FC<RaceHUDProps> = ({
  telemetry,
  showMinimap,
  countdownLights,
  goBanner,
  isPaused,
  results,
  earnedCredits,
  storyResult = null,
  driverName,
  trackName,
  raceMeta,
  onSelectPitTyre,
  onResume,
  onRestart,
  onNextStoryChapter,
  onExitToMenu,
  onCycleCamera,
}) => {
  const gamepad = useConnectedGamepad();
  const rpmSegments = 14;
  const activeSegments = Math.round(telemetry.rpmRatio * rpmSegments);
  const lowFuel = telemetry.isRealRace && telemetry.fuelPct <= 25;
  const wornTyres = telemetry.isRealRace && telemetry.tyrePct <= 30;
  const compoundInfo = TYRE_COMPOUNDS[telemetry.tyreCompound];
  const showPitNotice =
    telemetry.isRealRace && !telemetry.isPitting && (lowFuel || wornTyres || telemetry.canQuickPit);

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-5 md:p-6">
      {/* Top Row: Left Telemetry | Top-Center Pit Messages | Right Controls */}
      <div className="flex items-start justify-between gap-4">
        {/* Top-Left: Position, Lap, Timing, Fuel & Tyres */}
        <div className="flex items-start gap-2.5 flex-wrap">
          <div className="paddock-panel px-3.5 py-2 border-l-2 border-l-[#E10600]">
            <div className="text-[11px] text-[#8E95A3]">Position</div>
            <div className="font-mono-tech text-xl font-semibold leading-tight text-[#F4F5F7]">
              P{telemetry.position}
              <span className="text-xs text-[#6E7685]">/{telemetry.totalRacers}</span>
            </div>
          </div>

          <div className="paddock-panel px-3.5 py-2">
            <div className="text-[11px] text-[#8E95A3]">Lap</div>
            <div className="font-mono-tech text-xl font-semibold leading-tight text-[#F4F5F7]">
              {telemetry.lap}
              <span className="text-xs text-[#6E7685]">/{telemetry.totalLaps}</span>
            </div>
          </div>

          <div className="paddock-panel hidden sm:block px-3.5 py-2">
            <div className="text-[11px] text-[#8E95A3]">Lap time</div>
            <div className="font-mono-tech text-sm font-medium text-[#F4F5F7] leading-tight">
              {formatRaceTime(telemetry.currentLapMs)}
            </div>
            <div className="font-mono-tech text-[11px] text-[#6E7685]">
              Best {formatRaceTime(telemetry.bestLapMs)}
            </div>
          </div>

          {telemetry.isRealRace && (
            <div className="paddock-panel px-3.5 py-2 min-w-[180px]">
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

        {/* Top-Center: Pit Notices & Active Pit Stop Service Bar (keeps road sightline clear) */}
        <div className="hidden md:flex flex-col items-center gap-2 max-w-md">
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

        {/* Top-Right: Circuit, Camera, Menu */}
        <div className="pointer-events-auto flex items-center gap-2 shrink-0">
          <div className="paddock-panel hidden xl:flex items-center gap-2 h-9 px-3 text-xs text-[#A1A7B3]">
            <Flag className="w-3.5 h-3.5 text-[#8E95A3]" strokeWidth={1.5} />
            <span>{trackName}</span>
          </div>

          <button
            type="button"
            onClick={onCycleCamera}
            className="paddock-panel flex items-center gap-2 h-9 px-3 text-xs font-medium text-[#A1A7B3] hover:text-[#F4F5F7] hover:border-white/[0.16] transition-colors cursor-pointer"
            title="Switch camera (C)"
          >
            <Camera className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>{telemetry.cameraMode}</span>
          </button>

          <button
            type="button"
            onClick={onExitToMenu}
            className="paddock-panel flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-[#A1A7B3] hover:text-[#F4F5F7] hover:border-white/[0.16] transition-colors cursor-pointer"
            title="Exit to menu"
          >
            <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span className="hidden sm:inline">Menu</span>
          </button>
        </div>
      </div>

      {/* Mobile Top Pit Notice Fallback */}
      {(telemetry.isPitting || showPitNotice) && (
        <div className="md:hidden self-center">
          <div className="paddock-panel px-3 py-1.5 border-l-2 border-l-[#E10600] text-xs text-[#F4F5F7]">
            {telemetry.isPitting
              ? `Pitting (${Math.round(telemetry.pitProgress * 100)}%)`
              : telemetry.canQuickPit
                ? `Pit 0${telemetry.activePitId ?? 1} open — press B`
                : 'Pit recommended'}
          </div>
        </div>
      )}

      {/* Center: Only Starting Lights / Lights Out */}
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

      {/* Bottom Bar */}
      <div className="flex items-end justify-between gap-4">
        {showMinimap && telemetry.minimapPoints.length > 0 ? (
          <div className="paddock-panel p-3 w-36 h-36">
            <svg viewBox="0 0 1 1" className="w-full h-full overflow-visible">
              <polygon
                points={telemetry.minimapPoints.map((p) => `${p.x},${p.y}`).join(' ')}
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

        <div className="paddock-panel px-4 py-3.5 min-w-[210px] border-r-2 border-r-[#E10600]">
          <div className="flex items-baseline justify-between gap-4">
            <div>
              <div className="font-mono-tech text-3xl font-semibold leading-none text-[#F4F5F7]">
                {telemetry.speedKmh}
              </div>
              <div className="text-[11px] text-[#8E95A3] mt-1">km/h</div>
            </div>

            <div className="text-right">
              <div className="font-mono-tech text-3xl font-semibold leading-none text-[#E10600]">
                {telemetry.gear}
              </div>
              <div className="text-[11px] text-[#8E95A3] mt-1">
                {telemetry.drsActive ? (
                  <span className="text-emerald-400 font-medium">DRS open</span>
                ) : (
                  'Gear'
                )}
              </div>
            </div>
          </div>

          <div className="mt-2.5 flex items-center gap-1">
            {Array.from({ length: rpmSegments }).map((_, idx) => {
              const lit = idx < activeSegments;
              const color =
                idx >= rpmSegments - 3
                  ? 'bg-[#E10600]'
                  : idx >= rpmSegments - 6
                    ? 'bg-amber-400'
                    : 'bg-[#F4F5F7]';
              return (
                <div
                  key={idx}
                  className={`h-1.5 flex-1 rounded-[1px] ${lit ? color : 'bg-[#232732]'}`}
                />
              );
            })}
          </div>
        </div>
      </div>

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

              <button
                type="button"
                onClick={onRestart}
                className="flex items-center justify-center gap-2 h-10 rounded-md bg-[#181B22] hover:bg-[#20242E] border border-white/[0.08] text-[#F4F5F7] text-sm font-medium transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" strokeWidth={1.5} />
                <span>Restart race</span>
              </button>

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

      {/* Race Scoreboard */}
      {results && (() => {
        const playerEntry = results.find((r) => r.isPlayer);
        const winnerEntry = results[0];
        const totalBonus = storyResult?.bonusRsAwarded ?? 0;
        const totalRsEarned = earnedCredits + totalBonus;
        const pos = playerEntry?.position ?? results.length;
        const isWinner = pos === 1;
        const isPodium = pos <= 3;

        return (
          <div className="pointer-events-auto fixed inset-0 z-40 bg-black/85 flex items-center justify-center p-4">
            <div className="paddock-panel w-full max-w-3xl p-6 border-t-2 border-t-[#E10600] max-h-[92vh] flex flex-col">
              {/* Congratulation / Podium Celebration Banner */}
              <div
                className={`mb-4 px-4 py-3.5 rounded-md border flex flex-wrap items-center justify-between gap-3 shrink-0 ${
                  isWinner
                    ? 'bg-[#211A0E] border-[#FACC15]/45'
                    : isPodium
                      ? 'bg-[#17211A] border-emerald-500/35'
                      : 'bg-[#14171E] border-white/[0.08]'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`w-10 h-10 rounded-md flex items-center justify-center shrink-0 ${
                      isWinner
                        ? 'bg-[#FACC15] text-[#0A0B0E]'
                        : isPodium
                          ? 'bg-emerald-500/20 text-emerald-400'
                          : 'bg-[#1C2029] text-[#A1A7B3]'
                    }`}
                  >
                    <Trophy className="w-5 h-5" strokeWidth={1.75} />
                  </div>
                  <div>
                    <div className="font-display text-lg md:text-xl font-semibold text-[#F4F5F7]">
                      {isWinner
                        ? `Congratulations, ${driverName}! Grand Prix Victory`
                        : isPodium
                          ? `Congratulations, ${driverName}! Podium Finish (P${pos})`
                          : `Chequered Flag, ${driverName} — Finished P${pos}`}
                    </div>
                    <div className="text-xs text-[#A1A7B3]">
                      {isWinner
                        ? 'Top step of the podium · Fastest overall race run'
                        : isPodium
                          ? 'Strong race pace to secure championship podium silverware'
                          : 'Official race classification recorded'}
                    </div>
                  </div>
                </div>

                {totalRsEarned > 0 && (
                  <div className="px-3.5 py-2 rounded-md bg-[#12141A] border border-emerald-500/30 text-right shrink-0">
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
              <div className="flex flex-wrap items-start justify-between gap-4 pb-3 border-b border-white/[0.08] shrink-0">
                <div>
                  <h2 className="font-display text-xl md:text-2xl font-semibold text-[#F4F5F7]">
                    {trackName} — Official Scoreboard
                  </h2>
                  <div className="font-mono-tech text-xs text-[#8E95A3] mt-0.5">
                    {raceMeta}
                    {telemetry.isRealRace && ` · ${telemetry.pitStopsDone} pit stops`}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <div className="px-3 py-1.5 rounded-md bg-[#14171E] border border-white/[0.08] text-center">
                    <div className="text-[10px] uppercase tracking-wider text-[#8E95A3]">Result</div>
                    <div className="font-mono-tech text-base font-semibold text-[#F4F5F7]">
                      P{pos}/{results.length}
                    </div>
                  </div>
                </div>
              </div>

              {/* Story Objective Status (if Story Mode) */}
              {storyResult && (
                <div
                  className={`mt-4 px-4 py-3 rounded-md border flex flex-wrap items-center justify-between gap-3 shrink-0 ${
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
                        Chapter {storyResult.chapterNumber}: {storyResult.chapterTitle} —{' '}
                        {storyResult.passed ? 'Objective cleared' : 'Objective missed'}
                      </div>
                      <div className="text-[11px] text-[#A1A7B3]">
                        Target: Finish P{storyResult.targetPosition} or better
                      </div>
                    </div>
                  </div>
                  {storyResult.bonusRsAwarded > 0 && (
                    <span className="font-mono-tech text-xs font-semibold text-emerald-400">
                      +Rs {storyResult.bonusRsAwarded.toLocaleString()} story bonus
                    </span>
                  )}
                </div>
              )}

              {/* Race Winner & Scoreboard Table Header */}
              <div className="mt-4 flex items-center justify-between text-[11px] font-mono-tech text-[#8E95A3] px-3 pb-2 border-b border-white/[0.06] shrink-0">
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
                      <th className="py-2 px-3 w-14">Pos</th>
                      <th className="py-2 px-2">Driver</th>
                      <th className="py-2 px-2 hidden sm:table-cell">Chassis</th>
                      <th className="py-2 px-2 text-right">Best lap</th>
                      <th className="py-2 px-3 text-right">Time / Gap</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05] text-xs">
                    {results.map((entry) => (
                      <tr
                        key={entry.id}
                        className={
                          entry.isPlayer
                            ? 'bg-[#E10600]/15 text-[#F4F5F7]'
                            : 'bg-transparent text-[#D1D5DB]'
                        }
                      >
                        <td className="py-2.5 px-3 font-mono-tech font-semibold">
                          <span
                            className={
                              entry.position === 1
                                ? 'text-[#E10600]'
                                : entry.position <= 3
                                  ? 'text-[#FACC15]'
                                  : 'text-[#A1A7B3]'
                            }
                          >
                            P{entry.position}
                          </span>
                        </td>
                        <td className="py-2.5 px-2">
                          <div className="flex items-center gap-2 font-medium text-[#F4F5F7]">
                            <span>{entry.name}</span>
                            {entry.isPlayer && (
                              <span className="px-1.5 py-0.5 rounded bg-[#E10600] text-[10px] font-semibold text-white">
                                YOU
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-[#8E95A3] sm:hidden">{entry.carName}</div>
                        </td>
                        <td className="py-2.5 px-2 text-[#8E95A3] hidden sm:table-cell">
                          {entry.carName}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono-tech text-[#A1A7B3]">
                          {formatRaceTime(entry.bestLapMs)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-tech">
                          <div className="font-medium text-[#F4F5F7]">
                            {entry.position === 1
                              ? formatRaceTime(entry.totalTimeMs)
                              : `+${(entry.gapMs / 1000).toFixed(3)}s`}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Footer Actions */}
              <div className="mt-5 pt-4 border-t border-white/[0.07] flex flex-wrap gap-3 justify-end shrink-0">
                <button
                  type="button"
                  onClick={onRestart}
                  className="flex items-center gap-2 h-10 px-4 rounded-md bg-[#181B22] hover:bg-[#20242E] border border-white/[0.08] text-[#F4F5F7] text-sm font-medium transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" strokeWidth={1.5} />
                  <span>{storyResult ? 'Retry chapter' : 'Race again'}</span>
                </button>

                {storyResult?.passed && onNextStoryChapter && (
                  <button
                    type="button"
                    onClick={onNextStoryChapter}
                    className="flex items-center gap-2 h-10 px-5 rounded-md bg-[#F4F5F7] hover:bg-white text-[#0A0B0E] text-sm font-semibold transition-colors cursor-pointer"
                  >
                    <span>Next chapter</span>
                    <ArrowRight className="w-4 h-4" strokeWidth={1.5} />
                  </button>
                )}

                <button
                  type="button"
                  data-gamepad-back="true"
                  onClick={onExitToMenu}
                  className="flex items-center gap-2 h-10 px-5 rounded-md bg-[#E10600] hover:bg-[#C90600] text-[#F4F5F7] text-sm font-semibold transition-colors cursor-pointer"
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
