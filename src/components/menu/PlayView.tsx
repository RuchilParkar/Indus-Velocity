import React from 'react';
import { ArrowRight, Flag, Fuel, Map, Play, Sun, Sunrise, Sunset, Wrench } from 'lucide-react';
import { TYRE_COMPOUNDS, getUpgradedCarSpecs } from '../../data/cars';
import {
  CarUpgrades,
  CircuitTrack,
  Difficulty,
  FormulaCar,
  MenuScreen,
  RaceCategory,
  RaceConfig,
  TimeOfDay,
  TyreCompound,
} from '../../types/game';
import { TrackPreviewSvg } from './TrackPreviewSvg';
import { soundEngine } from '../../audio/soundEngine';

interface PlayViewProps {
  selectedCar: FormulaCar;
  carUpgrades: CarUpgrades;
  selectedTrack: CircuitTrack;
  raceConfig: RaceConfig;
  isCompact?: boolean;
  isPortrait?: boolean;
  onSetLaps: (laps: number) => void;
  onSetDifficulty: (difficulty: Difficulty) => void;
  onSetAiCount: (count: number) => void;
  onSetTimeOfDay: (time: TimeOfDay) => void;
  onSetRaceCategory: (category: RaceCategory) => void;
  onSetStartingTyre: (compound: TyreCompound) => void;
  onNavigate: (screen: MenuScreen) => void;
  onStartRace: () => void;
}

const LAP_OPTIONS = [1, 3, 5, 10];

const CATEGORY_OPTIONS: Array<{
  id: RaceCategory;
  label: string;
  desc: string;
  icon: React.ReactNode;
}> = [
  {
    id: 'Grand Prix',
    label: 'Grand Prix',
    desc: 'Standard racing with no fuel or tyre stops',
    icon: <Flag className="w-4 h-4" strokeWidth={1.5} />,
  },
  {
    id: 'Real Race',
    label: 'Real Race',
    desc: 'Fuel burn, tyre wear, and 7 trackside pit stations',
    icon: <Fuel className="w-4 h-4" strokeWidth={1.5} />,
  },
];

const DIFFICULTIES: Array<{ id: Difficulty; label: string; pace: string }> = [
  { id: 'Rookie', label: 'Rookie', pace: '74% pace' },
  { id: 'Pro', label: 'Pro', pace: '86% pace' },
  { id: 'Ace', label: 'Ace', pace: '96% pace' },
  { id: 'Extreme', label: 'Extreme', pace: '104% pace' },
];

const TIME_OPTIONS: Array<{ id: TimeOfDay; label: string; icon: React.ReactNode }> = [
  { id: 'Morning', label: 'Morning', icon: <Sunrise className="w-4 h-4" strokeWidth={1.5} /> },
  { id: 'Afternoon', label: 'Afternoon', icon: <Sun className="w-4 h-4" strokeWidth={1.5} /> },
  { id: 'Evening', label: 'Evening', icon: <Sunset className="w-4 h-4" strokeWidth={1.5} /> },
];

export const PlayView: React.FC<PlayViewProps> = ({
  selectedCar,
  carUpgrades,
  selectedTrack,
  raceConfig,
  isCompact = false,
  isPortrait = false,
  onSetLaps,
  onSetDifficulty,
  onSetAiCount,
  onSetTimeOfDay,
  onSetRaceCategory,
  onSetStartingTyre,
  onNavigate,
  onStartRace,
}) => {
  const effectiveSpecs = getUpgradedCarSpecs(selectedCar.specs, carUpgrades);
  const isRealRace = raceConfig.raceCategory === 'Real Race';

  if (isCompact) {
    return (
      <div
        data-testid="play-mobile-layout"
        className="relative z-10 flex-1 min-h-0 flex flex-col px-3 py-2 overflow-hidden gap-2"
      >
        <div className="flex-1 min-h-0 scroll-panel custom-scroll space-y-2.5 pr-0.5">
          {/* Quick Active Car & Track Switcher Row */}
          <div className={`grid ${isPortrait ? 'grid-cols-1' : 'grid-cols-2'} gap-2`}>
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onNavigate('garage');
              }}
              className="paddock-panel px-3 py-2 min-h-[56px] flex items-center justify-between text-left cursor-pointer"
            >
              <div className="min-w-0">
                <div className="text-[10px] text-[#8E95A3] uppercase font-mono-tech">Car</div>
                <div className="text-xs font-semibold text-[#F4F5F7] truncate">{selectedCar.name}</div>
              </div>
              <ArrowRight className="w-4 h-4 text-[#8E95A3] shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onNavigate('tracks');
              }}
              className="paddock-panel px-3 py-2 min-h-[56px] flex items-center justify-between text-left cursor-pointer"
            >
              <div className="min-w-0">
                <div className="text-[10px] text-[#8E95A3] uppercase font-mono-tech">Circuit</div>
                <div className="text-xs font-semibold text-[#F4F5F7] truncate">{selectedTrack.name}</div>
              </div>
              <ArrowRight className="w-4 h-4 text-[#8E95A3] shrink-0" />
            </button>
          </div>

          <div className="paddock-panel p-3.5 space-y-3.5">
            <div>
              <div className="text-[11px] font-medium text-[#A1A7B3] mb-1.5">Category</div>
              <div className="grid grid-cols-2 gap-2">
                {CATEGORY_OPTIONS.map((cat) => {
                  const active = raceConfig.raceCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        onSetRaceCategory(cat.id);
                      }}
                      className={`p-2.5 min-h-[56px] rounded-md border text-left transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#1D202A] border-[#E10600] text-[#F4F5F7]'
                          : 'bg-[#14171E] border-white/[0.07] text-[#A1A7B3]'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[#F4F5F7]">{cat.label}</span>
                        <span className={active ? 'text-[#E10600]' : 'text-[#8E95A3]'}>{cat.icon}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {isRealRace && (
              <div>
                <div className="text-[11px] font-medium text-[#A1A7B3] mb-1.5">Starting tyre</div>
                <div className="grid grid-cols-3 gap-2">
                  {(['Soft', 'Medium', 'Hard'] as TyreCompound[]).map((compound) => {
                    const info = TYRE_COMPOUNDS[compound];
                    const active = raceConfig.startingTyre === compound;
                    return (
                      <button
                        key={compound}
                        type="button"
                        onClick={() => {
                          soundEngine.playClick();
                          onSetStartingTyre(compound);
                        }}
                        className={`min-h-[48px] px-2.5 rounded-md border flex items-center justify-between cursor-pointer ${
                          active ? 'bg-[#1D202A] border-[#E10600] text-[#F4F5F7]' : 'bg-[#14171E] border-white/[0.07] text-[#A1A7B3]'
                        }`}
                      >
                        <span className="text-xs font-semibold text-[#F4F5F7]">{info.label}</span>
                        <span
                          className="w-4 h-4 rounded-full font-mono-tech text-[10px] font-semibold flex items-center justify-center text-[#0A0B0E]"
                          style={{ backgroundColor: info.color }}
                        >
                          {info.short}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="text-[11px] font-medium text-[#A1A7B3] mb-1.5">Time of day</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {TIME_OPTIONS.map((t) => {
                    const active = raceConfig.timeOfDay === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          soundEngine.playClick();
                          onSetTimeOfDay(t.id);
                        }}
                        className={`min-h-[48px] px-2 rounded-md border flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                          active ? 'bg-[#1D202A] border-[#E10600] text-[#F4F5F7]' : 'bg-[#14171E] border-white/[0.07] text-[#A1A7B3]'
                        }`}
                      >
                        <span className={active ? 'text-[#E10600]' : 'text-[#8E95A3]'}>{t.icon}</span>
                        <span className="text-[11px] font-medium">{t.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="text-[11px] font-medium text-[#A1A7B3] mb-1.5">AI difficulty</div>
                <div className="grid grid-cols-4 gap-1.5">
                  {DIFFICULTIES.map((diff) => {
                    const active = raceConfig.difficulty === diff.id;
                    return (
                      <button
                        key={diff.id}
                        type="button"
                        onClick={() => {
                          soundEngine.playClick();
                          onSetDifficulty(diff.id);
                        }}
                        className={`min-h-[48px] px-1.5 rounded-md border flex flex-col items-center justify-center cursor-pointer ${
                          active ? 'bg-[#1D202A] border-[#E10600] text-[#F4F5F7]' : 'bg-[#14171E] border-white/[0.07] text-[#A1A7B3]'
                        }`}
                      >
                        <span className="text-[11px] font-semibold">{diff.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="text-[11px] font-medium text-[#A1A7B3] mb-1.5">Laps</div>
                <div className="grid grid-cols-4 gap-1.5">
                  {LAP_OPTIONS.map((lapCount) => {
                    const active = raceConfig.laps === lapCount;
                    return (
                      <button
                        key={lapCount}
                        type="button"
                        onClick={() => {
                          soundEngine.playClick();
                          onSetLaps(lapCount);
                        }}
                        className={`min-h-[44px] rounded-md border font-mono-tech text-xs font-medium cursor-pointer ${
                          active ? 'bg-[#1D202A] border-[#E10600] text-[#F4F5F7]' : 'bg-[#14171E] border-white/[0.07] text-[#A1A7B3]'
                        }`}
                      >
                        {lapCount}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="text-[11px] font-medium text-[#A1A7B3] mb-1.5">Grid cars</div>
                <div className="grid grid-cols-4 gap-1.5">
                  {[1, 3, 5, 7].map((count) => {
                    const active = raceConfig.aiCount === count;
                    return (
                      <button
                        key={count}
                        type="button"
                        onClick={() => {
                          soundEngine.playClick();
                          onSetAiCount(count);
                        }}
                        className={`min-h-[44px] rounded-md border font-mono-tech text-xs font-medium cursor-pointer ${
                          active ? 'bg-[#F4F5F7] border-[#F4F5F7] text-[#0A0B0E]' : 'bg-[#14171E] border-white/[0.07] text-[#A1A7B3]'
                        }`}
                      >
                        {1 + count}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Sticky Docked Start Race Action */}
        <div className="shrink-0 flex items-center justify-between gap-3 pt-1">
          <span className="text-xs text-[#A1A7B3] font-mono-tech truncate">
            P{1 + raceConfig.aiCount} · {raceConfig.laps}L · {raceConfig.timeOfDay}
          </span>
          <button
            type="button"
            data-testid="play-start-race-btn"
            onClick={() => {
              soundEngine.playClick();
              onStartRace();
            }}
            className="flex items-center justify-center gap-2 min-h-[56px] px-6 rounded-lg bg-[#E10600] hover:bg-[#C90600] text-[#F4F5F7] text-sm font-bold cursor-pointer shrink-0 active:scale-[0.98]"
          >
            <Play className="w-4 h-4 fill-current" strokeWidth={1.6} />
            <span>Start race</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative z-10 flex-1 overflow-y-auto custom-scroll px-6 md:px-8 py-6">
      <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Compact Race Configuration */}
        <div className="lg:col-span-7 paddock-panel p-6 space-y-5">
          <div className="pb-3 border-b border-white/[0.07]">
            <h2 className="font-display text-2xl font-semibold text-[#F4F5F7]">
              Race configuration
            </h2>
          </div>

          {/* Race Category */}
          <div>
            <div className="text-xs font-medium text-[#A1A7B3] mb-2">Category</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {CATEGORY_OPTIONS.map((cat) => {
                const active = raceConfig.raceCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      onSetRaceCategory(cat.id);
                    }}
                    className={`p-3.5 rounded-md border text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#1D202A] border-[#E10600] text-[#F4F5F7]'
                        : 'bg-[#14171E] border-white/[0.07] text-[#A1A7B3] hover:border-white/[0.16]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-[#F4F5F7]">{cat.label}</span>
                      <span className={active ? 'text-[#E10600]' : 'text-[#8E95A3]'}>{cat.icon}</span>
                    </div>
                    <p className="mt-1 text-xs text-[#8E95A3]">{cat.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Starting Tyre (Real Race) */}
          {isRealRace && (
            <div>
              <div className="text-xs font-medium text-[#A1A7B3] mb-2">Starting tyre</div>
              <div className="grid grid-cols-3 gap-3">
                {(['Soft', 'Medium', 'Hard'] as TyreCompound[]).map((compound) => {
                  const info = TYRE_COMPOUNDS[compound];
                  const active = raceConfig.startingTyre === compound;
                  return (
                    <button
                      key={compound}
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        onSetStartingTyre(compound);
                      }}
                      className={`h-10 px-3 rounded-md border flex items-center justify-between transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#1D202A] border-[#E10600] text-[#F4F5F7]'
                          : 'bg-[#14171E] border-white/[0.07] text-[#A1A7B3] hover:border-white/[0.16]'
                      }`}
                    >
                      <span className="text-xs font-semibold text-[#F4F5F7]">{info.label}</span>
                      <span
                        className="w-4 h-4 rounded-full font-mono-tech text-[10px] font-semibold flex items-center justify-center text-[#0A0B0E]"
                        style={{ backgroundColor: info.color }}
                      >
                        {info.short}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Time of Day & Difficulty */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className="text-xs font-medium text-[#A1A7B3] mb-2">Time of day</div>
              <div className="grid grid-cols-3 gap-2">
                {TIME_OPTIONS.map((t) => {
                  const active = raceConfig.timeOfDay === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        onSetTimeOfDay(t.id);
                      }}
                      className={`h-11 px-2 rounded-md border flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#1D202A] border-[#E10600] text-[#F4F5F7]'
                          : 'bg-[#14171E] border-white/[0.07] text-[#A1A7B3] hover:border-white/[0.16]'
                      }`}
                    >
                      <span className={active ? 'text-[#E10600]' : 'text-[#8E95A3]'}>{t.icon}</span>
                      <span className="text-[11px] font-medium">{t.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="text-xs font-medium text-[#A1A7B3] mb-2">AI difficulty</div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {DIFFICULTIES.map((diff) => {
                  const active = raceConfig.difficulty === diff.id;
                  return (
                    <button
                      key={diff.id}
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        onSetDifficulty(diff.id);
                      }}
                      className={`h-11 px-2 rounded-md border flex flex-col items-center justify-center transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#1D202A] border-[#E10600] text-[#F4F5F7]'
                          : 'bg-[#14171E] border-white/[0.07] text-[#A1A7B3] hover:border-white/[0.16]'
                      }`}
                    >
                      <span
                        className={`text-xs font-semibold ${
                          diff.id === 'Extreme' && active ? 'text-[#E10600]' : 'text-[#F4F5F7]'
                        }`}
                      >
                        {diff.label}
                      </span>
                      <span className="font-mono-tech text-[10px] text-[#8E95A3]">{diff.pace}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Laps & Starting Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-medium text-[#A1A7B3]">Laps</span>
                <span className="font-mono-tech text-[11px] text-[#8E95A3]">
                  {(selectedTrack.lengthKm * raceConfig.laps).toFixed(1)} km
                </span>
              </div>
              <div className="grid grid-cols-4 gap-2">
                {LAP_OPTIONS.map((lapCount) => {
                  const active = raceConfig.laps === lapCount;
                  return (
                    <button
                      key={lapCount}
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        onSetLaps(lapCount);
                      }}
                      className={`h-9 rounded-md border font-mono-tech text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#1D202A] border-[#E10600] text-[#F4F5F7]'
                          : 'bg-[#14171E] border-white/[0.07] text-[#A1A7B3] hover:border-white/[0.16]'
                      }`}
                    >
                      {lapCount}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-medium text-[#A1A7B3]">Grid size</span>
                <span className="font-mono-tech text-[11px] text-[#8E95A3]">
                  {1 + raceConfig.aiCount} cars
                </span>
              </div>
              <div className="grid grid-cols-4 gap-2">
                {[1, 3, 5, 7].map((count) => {
                  const active = raceConfig.aiCount === count;
                  return (
                    <button
                      key={count}
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        onSetAiCount(count);
                      }}
                      className={`h-9 rounded-md border font-mono-tech text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#F4F5F7] border-[#F4F5F7] text-[#0A0B0E]'
                          : 'bg-[#14171E] border-white/[0.07] text-[#A1A7B3] hover:border-white/[0.16]'
                      }`}
                    >
                      {1 + count}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Start Race */}
          <div className="pt-4 border-t border-white/[0.07] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <span className="text-xs text-[#8E95A3]">
              Starting P{1 + raceConfig.aiCount} · {raceConfig.raceCategory}
            </span>
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onStartRace();
              }}
              onMouseEnter={() => soundEngine.playHover()}
              className="flex items-center justify-center gap-2 h-10 px-6 rounded-md bg-[#E10600] hover:bg-[#C90600] text-[#F4F5F7] text-sm font-semibold transition-colors cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" strokeWidth={1.5} />
              <span>Start race</span>
            </button>
          </div>
        </div>

        {/* Right: Active Vehicle & Circuit */}
        <div className="lg:col-span-5 space-y-4">
          <div className="paddock-panel p-5">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-medium text-[#A1A7B3]">Selected car</span>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  onNavigate('garage');
                }}
                className="flex items-center gap-1.5 text-xs font-medium text-[#A1A7B3] hover:text-[#F4F5F7] transition-colors cursor-pointer"
              >
                <Wrench className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span>Garage</span>
                <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.5} />
              </button>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <h3 className="font-display text-xl font-semibold text-[#F4F5F7]">
                  {selectedCar.name}
                </h3>
                <div className="text-xs text-[#8E95A3] mt-0.5">
                  {selectedCar.team} · {selectedCar.chassis}
                </div>
              </div>
              <div
                className="w-9 h-9 rounded-md flex items-center justify-center font-mono-tech text-sm font-semibold border border-white/[0.12] text-white"
                style={{ backgroundColor: selectedCar.livery.primary }}
              >
                {selectedCar.number}
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-white/[0.07] grid grid-cols-3 gap-3">
              <div>
                <div className="text-[11px] text-[#8E95A3]">Top speed</div>
                <div className="font-mono-tech text-sm font-medium text-[#F4F5F7] mt-0.5">
                  {effectiveSpecs.maxSpeedKmh} km/h
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#8E95A3]">0–100 km/h</div>
                <div className="font-mono-tech text-sm font-medium text-[#F4F5F7] mt-0.5">
                  {effectiveSpecs.zeroToHundredSec} s
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#8E95A3]">Output</div>
                <div className="font-mono-tech text-sm font-medium text-[#F4F5F7] mt-0.5">
                  {effectiveSpecs.horsepower} HP
                </div>
              </div>
            </div>
          </div>

          <div className="paddock-panel p-5">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-medium text-[#A1A7B3]">Selected circuit</span>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  onNavigate('tracks');
                }}
                className="flex items-center gap-1.5 text-xs font-medium text-[#A1A7B3] hover:text-[#F4F5F7] transition-colors cursor-pointer"
              >
                <Map className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span>Circuits</span>
                <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.5} />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
              <div className="bg-[#0B0D11] border border-white/[0.06] rounded-md p-2 h-32">
                <TrackPreviewSvg track={selectedTrack} />
              </div>

              <div className="space-y-2">
                <h3 className="font-display text-lg font-semibold text-[#F4F5F7] leading-snug">
                  {selectedTrack.name}
                </h3>
                <div className="text-xs text-[#8E95A3]">
                  {selectedTrack.city}, {selectedTrack.country}
                </div>
                <div className="pt-2 space-y-1 text-xs font-mono-tech">
                  <div className="flex justify-between">
                    <span className="text-[#8E95A3]">Length</span>
                    <span className="text-[#F4F5F7]">{selectedTrack.lengthKm} km</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#8E95A3]">Corners</span>
                    <span className="text-[#F4F5F7]">{selectedTrack.corners}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#8E95A3]">Record</span>
                    <span className="text-[#F4F5F7]">{selectedTrack.lapRecord}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
