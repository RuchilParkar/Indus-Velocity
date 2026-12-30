import React from 'react';
import { ArrowRight, Flag, Fuel, Map, Play, Sun, Sunrise, Sunset, Wrench } from 'lucide-react';
import { ALL_TYRE_COMPOUNDS, TYRE_COMPOUNDS, getUpgradedCarSpecs } from '../../data/cars';
import { ALL_WEATHER_MODES, WEATHER_PRESETS } from '../../data/weather';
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
  WeatherSelection,
} from '../../types/game';
import { TrackPreviewSvg } from './TrackPreviewSvg';
import { Button, Chip, Panel, StatBar } from '../ui';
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
  onSetWeather?: (weather: WeatherSelection) => void;
  onSetRaceCategory: (category: RaceCategory) => void;
  onSetStartingTyre: (compound: TyreCompound) => void;
  onSetMandatoryTwoCompoundRule?: (enabled: boolean) => void;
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
    desc: 'Pure flat-out racing with no fuel or tyre stops',
    icon: <Flag className="w-4 h-4" strokeWidth={1.8} />,
  },
  {
    id: 'Real Race',
    label: 'Real Race',
    desc: 'Fuel burn, tyre degradation & pit-lane strategy',
    icon: <Fuel className="w-4 h-4" strokeWidth={1.8} />,
  },
];

const DIFFICULTIES: Array<{ id: Difficulty; label: string; pace: string; level: number }> = [
  { id: 'Rookie', label: 'Rookie', pace: '74%', level: 25 },
  { id: 'Pro', label: 'Pro', pace: '86%', level: 50 },
  { id: 'Ace', label: 'Ace', pace: '96%', level: 78 },
  { id: 'Extreme', label: 'Extreme', pace: '104%', level: 100 },
];

const TIME_OPTIONS: Array<{
  id: TimeOfDay;
  label: string;
  sky: string;
  icon: React.ReactNode;
}> = [
  {
    id: 'Morning',
    label: 'Morning',
    sky: 'linear-gradient(135deg, rgba(56,189,248,0.34), rgba(251,191,36,0.22), rgba(15,23,42,0.85))',
    icon: <Sunrise className="w-4 h-4" strokeWidth={1.8} />,
  },
  {
    id: 'Afternoon',
    label: 'Afternoon',
    sky: 'linear-gradient(135deg, rgba(37,99,235,0.36), rgba(14,165,233,0.26), rgba(15,23,42,0.85))',
    icon: <Sun className="w-4 h-4" strokeWidth={1.8} />,
  },
  {
    id: 'Evening',
    label: 'Evening',
    sky: 'linear-gradient(135deg, rgba(249,115,22,0.38), rgba(139,92,246,0.28), rgba(10,12,24,0.92))',
    icon: <Sunset className="w-4 h-4" strokeWidth={1.8} />,
  },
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
  onSetWeather,
  onSetRaceCategory,
  onSetStartingTyre,
  onSetMandatoryTwoCompoundRule,
  onNavigate,
  onStartRace,
}) => {
  const effectiveSpecs = getUpgradedCarSpecs(selectedCar.specs, carUpgrades);
  const isRealRace = raceConfig.raceCategory === 'Real Race';
  const activeDiff = DIFFICULTIES.find((d) => d.id === raceConfig.difficulty) ?? DIFFICULTIES[1];
  const activeTime = TIME_OPTIONS.find((t) => t.id === raceConfig.timeOfDay) ?? TIME_OPTIONS[1];

  if (isCompact) {
    return (
      <div
        data-testid="play-mobile-layout"
        className="relative z-10 flex-1 min-h-0 flex flex-col px-3 py-2 overflow-hidden gap-2"
      >
        <div className="flex-1 min-h-0 scroll-panel custom-scroll space-y-2.5 pr-0.5">
          <div className={`grid ${isPortrait ? 'grid-cols-1' : 'grid-cols-2'} gap-2`}>
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onNavigate('garage');
              }}
              className="iv-glass-panel px-3 py-2 min-h-[56px] flex items-center justify-between text-left cursor-pointer"
            >
              <div className="min-w-0">
                <div className="text-[10px] text-[#8d99b0] uppercase font-mono-tech">Car</div>
                <div className="font-display text-xs font-bold text-white truncate">{selectedCar.name}</div>
              </div>
              <ArrowRight className="w-4 h-4 text-[#ff5a1f] shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onNavigate('tracks');
              }}
              className="iv-glass-panel px-3 py-2 min-h-[56px] flex items-center justify-between text-left cursor-pointer"
            >
              <div className="min-w-0">
                <div className="text-[10px] text-[#8d99b0] uppercase font-mono-tech">Circuit</div>
                <div className="font-display text-xs font-bold text-white truncate">{selectedTrack.name}</div>
              </div>
              <ArrowRight className="w-4 h-4 text-[#22d3ee] shrink-0" />
            </button>
          </div>

          <Panel strong accent="red" className="p-3.5 space-y-3.5">
            <div>
              <div className="text-[10px] font-display font-bold uppercase tracking-widest text-[#9aa6bc] mb-1.5">
                Category
              </div>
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
                      className={`p-2.5 min-h-[54px] rounded-xl border text-left transition-all cursor-pointer ${
                        active
                          ? 'bg-[#ff3b1f]/18 border-[#ff5a1f] text-white'
                          : 'bg-white/[0.04] border-white/10 text-[#9aa6bc]'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-display text-xs font-bold text-white">{cat.label}</span>
                        <span className={active ? 'text-[#ff7840]' : 'text-[#8490a8]'}>{cat.icon}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {isRealRace && (
              <div className="space-y-2">
                <div className="text-[10px] font-display font-bold uppercase tracking-widest text-[#9aa6bc]">
                  Starting Tyre
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {ALL_TYRE_COMPOUNDS.map((compound) => {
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
                        className={`min-h-[44px] px-2.5 rounded-xl border flex items-center justify-between cursor-pointer ${
                          active
                            ? 'bg-white/[0.1] border-[#ff5a1f] text-white'
                            : 'bg-white/[0.04] border-white/10 text-[#a5b0c4]'
                        }`}
                      >
                        <span className="font-display text-[11px] font-bold">{info.label}</span>
                        <span
                          className="w-5 h-5 rounded-full font-mono-tech text-[9px] font-bold flex items-center justify-center text-[#0A0B0E]"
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
                <div className="text-[10px] font-display font-bold uppercase tracking-widest text-[#9aa6bc] mb-1.5">
                  Time of Day
                </div>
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
                        style={{ backgroundImage: active ? t.sky : undefined }}
                        className={`min-h-[48px] px-2 rounded-xl border flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                          active ? 'border-[#ff7840] text-white' : 'bg-white/[0.04] border-white/10 text-[#9aa6bc]'
                        }`}
                      >
                        <span>{t.icon}</span>
                        <span className="text-[10px] font-display font-bold">{t.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="text-[10px] font-display font-bold uppercase tracking-widest text-[#9aa6bc] mb-1.5">
                  AI Difficulty
                </div>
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
                        className={`min-h-[48px] px-1 rounded-xl border flex flex-col items-center justify-center cursor-pointer ${
                          active
                            ? 'bg-[#ff3b1f]/20 border-[#ff5a1f] text-white'
                            : 'bg-white/[0.04] border-white/10 text-[#9aa6bc]'
                        }`}
                      >
                        <span className="text-[11px] font-display font-bold">{diff.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="text-[10px] font-display font-bold uppercase tracking-widest text-[#9aa6bc] mb-1.5">
                  Laps
                </div>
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
                        className={`min-h-[44px] rounded-lg border font-mono-tech text-xs font-bold cursor-pointer ${
                          active
                            ? 'bg-[#ff3b1f]/22 border-[#ff5a1f] text-white'
                            : 'bg-white/[0.04] border-white/10 text-[#9aa6bc]'
                        }`}
                      >
                        {lapCount}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="text-[10px] font-display font-bold uppercase tracking-widest text-[#9aa6bc] mb-1.5">
                  Grid Cars
                </div>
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
                        className={`min-h-[44px] rounded-lg border font-mono-tech text-xs font-bold cursor-pointer ${
                          active
                            ? 'bg-white border-white text-[#080a0f]'
                            : 'bg-white/[0.04] border-white/10 text-[#9aa6bc]'
                        }`}
                      >
                        {1 + count}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </Panel>
        </div>

        <div className="shrink-0 flex items-center justify-between gap-3 pt-1">
          <span className="text-xs text-[#aab5c9] font-mono-tech truncate">
            P{1 + raceConfig.aiCount} · {raceConfig.laps}L · {raceConfig.timeOfDay}
          </span>
          <Button
            variant="cta"
            pulse
            data-testid="play-start-race-btn"
            leftIcon={<Play className="w-4 h-4 fill-current" />}
            onClick={onStartRace}
            className="min-h-[56px] px-7"
          >
            Start Race
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative z-10 flex-1 overflow-y-auto custom-scroll px-5 sm:px-7 md:px-10 py-5">
      <div className="max-w-[1440px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Race Setup Glass Panel */}
        <Panel strong accent="red" className="lg:col-span-7 p-6 space-y-5 iv-anim-left">
          <div className="flex items-center justify-between pb-3.5 border-b border-white/10">
            <div>
              <div className="text-[10px] font-display font-bold uppercase tracking-[0.2em] text-[#ff7840]">
                Event Configuration
              </div>
              <h2 className="font-hero italic font-black text-2xl text-white mt-0.5">
                Race Setup
              </h2>
            </div>
            <Chip tone="cyan">{selectedTrack.lengthKm * raceConfig.laps >= 1 ? `${(selectedTrack.lengthKm * raceConfig.laps).toFixed(1)} km total` : ''}</Chip>
          </div>

          {/* Race Category */}
          <div>
            <div className="text-[11px] font-display font-bold uppercase tracking-[0.16em] text-[#9aa6bc] mb-2">
              Category
            </div>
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
                    className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
                      active
                        ? 'bg-[linear-gradient(135deg,rgba(255,48,24,0.2),rgba(20,24,35,0.9))] border-[#ff5a1f] shadow-[0_0_20px_rgba(255,58,24,0.18)]'
                        : 'bg-white/[0.035] border-white/10 hover:border-white/24'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-display text-sm font-bold text-white">{cat.label}</span>
                      <span className={active ? 'text-[#ff7840]' : 'text-[#8490a8]'}>{cat.icon}</span>
                    </div>
                    <p className="mt-1 text-xs text-[#9aa6bc]">{cat.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Starting Tyre & Compound Info Card (Grand Prix & Real Race) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px] font-display font-bold uppercase tracking-[0.16em] text-[#9aa6bc]">
                Tyre Compound
              </div>
              {isRealRace && onSetMandatoryTwoCompoundRule && (
                <label className="flex items-center gap-2 text-[11px] text-[#cbd5e1] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(raceConfig.mandatoryTwoCompoundRule)}
                    onChange={(e) => onSetMandatoryTwoCompoundRule(e.target.checked)}
                    className="accent-[#ff5a1f] w-3.5 h-3.5 cursor-pointer"
                  />
                  <span>Mandatory 2-compound rule (+10s if skipped)</span>
                </label>
              )}
            </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {ALL_TYRE_COMPOUNDS.map((compound) => {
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
                      className={`h-11 px-3 rounded-xl border flex items-center justify-between gap-1.5 transition-all cursor-pointer ${
                        active
                          ? 'bg-white/[0.1] border-[#ff5a1f] text-white shadow-[0_0_16px_rgba(255,58,24,0.18)]'
                          : 'bg-white/[0.035] border-white/10 text-[#a5b0c4] hover:border-white/24'
                      }`}
                    >
                      <span className="font-display text-[11px] font-bold truncate">{info.label}</span>
                      <span
                        className="w-5 h-5 rounded-full font-mono-tech text-[9px] font-bold flex items-center justify-center text-[#0A0B0E] shrink-0"
                        style={{ backgroundColor: info.color }}
                      >
                        {info.short}
                      </span>
                    </button>
                  );
                })}
              </div>

              {(() => {
                const activeSpec = TYRE_COMPOUNDS[raceConfig.startingTyre] ?? TYRE_COMPOUNDS.Medium;
                return (
                  <div className="p-3 rounded-xl bg-black/35 border border-white/10 flex flex-wrap items-center justify-between gap-3 text-[11px]">
                    <div className="space-y-0.5 max-w-md">
                      <div className="font-bold text-white flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full inline-block"
                          style={{ backgroundColor: activeSpec.color }}
                        />
                        <span>{activeSpec.label}</span>
                        <span className="font-mono-tech text-[10px] text-[#9aa6bc]">
                          ({activeSpec.isWetTread ? 'Grooved Wet' : 'Slick'})
                        </span>
                      </div>
                      <div className="text-[#9aa6bc]">{activeSpec.desc}</div>
                    </div>
                    <div className="flex items-center gap-4 font-mono-tech text-[10px] text-[#cbd5e1]">
                      <div>
                        <span className="text-[#64748b]">DRY </span>
                        {Math.round(activeSpec.gripMult * 100)}%
                      </div>
                      <div>
                        <span className="text-[#64748b]">WET </span>
                        {Math.round(activeSpec.wetGripMult * 100)}%
                      </div>
                      <div>
                        <span className="text-[#64748b]">OPT </span>
                        {activeSpec.optTempMin}-{activeSpec.optTempMax}°C
                      </div>
                      <div>
                        <span className="text-[#64748b]">CLIFF </span>
                        {activeSpec.cliffPct}%
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>

          {/* Weather Conditions Selector */}
          {onSetWeather && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-display font-bold uppercase tracking-[0.16em] text-[#9aa6bc]">
                  Weather
                </span>
                <span className="font-mono-tech text-[10px] text-[#7eeeff]">
                  {raceConfig.weather ?? 'Clear'}
                </span>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-1.5">
                {([...ALL_WEATHER_MODES, 'Random', 'Dynamic'] as WeatherSelection[]).map((wMode) => {
                  const currentWeather = raceConfig.weather ?? 'Clear';
                  const active = currentWeather === wMode;
                  return (
                    <button
                      key={wMode}
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        onSetWeather(wMode);
                      }}
                      className={`h-9 px-2 rounded-lg border text-[10px] font-display font-bold tracking-wide transition-all cursor-pointer truncate ${
                        active
                          ? 'bg-[#22d3ee]/18 border-[#22d3ee] text-white'
                          : 'bg-white/[0.03] border-white/10 text-[#9aa6bc] hover:border-white/25'
                      }`}
                    >
                      {wMode}
                    </button>
                  );
                })}
              </div>
              {(() => {
                const sel = raceConfig.weather ?? 'Clear';
                if (sel === 'Random' || sel === 'Dynamic') {
                  return (
                    <div className="px-3 py-1.5 rounded-lg bg-[#0d111a]/80 border border-white/10 text-[10px] font-mono-tech text-[#cbd5e1]">
                      {sel === 'Dynamic'
                        ? 'Live evolving weather with rain bands, drying racing line & HUD forecast.'
                        : 'Randomly selects conditions on race start (Clear to Thunderstorm).'}
                    </div>
                  );
                }
                const wp = WEATHER_PRESETS[sel];
                return (
                  <div className="grid grid-cols-3 gap-2 px-3 py-1.5 rounded-lg bg-[#0d111a]/80 border border-white/10 text-[10px] font-mono-tech">
                    <div>
                      <span className="text-[#8e95a3]">RAIN </span>
                      <span className="text-white">{Math.round(wp.rainIntensity * 100)}%</span>
                    </div>
                    <div>
                      <span className="text-[#8e95a3]">TRACK </span>
                      <span className="text-white">{wp.trackTempC}°C</span>
                    </div>
                    <div>
                      <span className="text-[#8e95a3]">TYRE </span>
                      <span className="text-[#7eeeff]">
                        {wp.targetWetness > 0.65
                          ? 'Full Wet'
                          : wp.targetWetness > 0.25
                            ? 'Intermediate'
                            : 'Slick (Medium)'}
                      </span>
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          {/* Time of Day & Weather Preview */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className="text-[11px] font-display font-bold uppercase tracking-[0.16em] text-[#9aa6bc] mb-2">
                Time of Day
              </div>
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
                      style={{ backgroundImage: active ? t.sky : undefined }}
                      className={`h-14 px-2 rounded-xl border flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                        active
                          ? 'border-[#ff8a3d] text-white shadow-[0_8px_20px_rgba(0,0,0,0.35)]'
                          : 'bg-white/[0.035] border-white/10 text-[#9aa6bc] hover:border-white/24'
                      }`}
                    >
                      <span>{t.icon}</span>
                      <span className="text-[11px] font-display font-bold">{t.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="text-[11px] font-display font-bold uppercase tracking-[0.16em] text-[#9aa6bc] mb-2">
                AI Difficulty
              </div>
              <div className="grid grid-cols-4 gap-2">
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
                      className={`h-14 px-1.5 rounded-xl border flex flex-col items-center justify-center transition-all cursor-pointer ${
                        active
                          ? 'bg-[#ff3b1f]/20 border-[#ff5a1f] text-white'
                          : 'bg-white/[0.035] border-white/10 text-[#9aa6bc] hover:border-white/24'
                      }`}
                    >
                      <span className="font-display text-xs font-bold">{diff.label}</span>
                      <span className="font-mono-tech text-[10px] text-[#b4bfd2]">{diff.pace}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <StatBar
            label={`AI Intensity — ${activeDiff.label} (${activeDiff.pace} pace)`}
            value={activeDiff.level}
            color={activeDiff.level >= 90 ? 'accent' : activeDiff.level >= 70 ? 'gold' : 'cyan'}
            segments={16}
          />

          {/* Laps & Starting Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-display font-bold uppercase tracking-[0.16em] text-[#9aa6bc]">
                  Laps
                </span>
                <span className="font-mono-tech text-[11px] text-[#7eeeff]">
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
                      className={`h-10 rounded-xl border font-mono-tech text-xs font-bold transition-all cursor-pointer ${
                        active
                          ? 'bg-[#ff3b1f]/22 border-[#ff5a1f] text-white'
                          : 'bg-white/[0.035] border-white/10 text-[#9aa6bc] hover:border-white/24'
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
                <span className="text-[11px] font-display font-bold uppercase tracking-[0.16em] text-[#9aa6bc]">
                  Grid Size
                </span>
                <span className="font-mono-tech text-[11px] text-[#ffaa6b]">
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
                      className={`h-10 rounded-xl border font-mono-tech text-xs font-bold transition-all cursor-pointer ${
                        active
                          ? 'bg-white border-white text-[#080a0f]'
                          : 'bg-white/[0.035] border-white/10 text-[#9aa6bc] hover:border-white/24'
                      }`}
                    >
                      {1 + count}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Start Race Footer */}
          <div className="pt-4 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <span className="text-xs font-mono-tech text-[#aab5c9]">
              Starting P{1 + raceConfig.aiCount} · {raceConfig.raceCategory} · {activeTime.label}
            </span>
            <Button
              variant="cta"
              size="lg"
              pulse
              leftIcon={<Play className="w-4 h-4 fill-current" />}
              onClick={onStartRace}
              className="px-8"
            >
              Start Race
            </Button>
          </div>
        </Panel>

        {/* Right: Active Vehicle & Circuit Preview */}
        <div className="lg:col-span-5 space-y-4 iv-anim-right">
          <Panel accent="gold" className="p-5">
            <div className="flex items-center justify-between mb-3">
              <span className="text-[11px] font-display font-bold uppercase tracking-[0.16em] text-[#9aa6bc]">
                Selected Car
              </span>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  onNavigate('garage');
                }}
                className="flex items-center gap-1.5 text-xs font-display font-bold text-[#ffaa6b] hover:text-white transition-colors cursor-pointer"
              >
                <Wrench className="w-3.5 h-3.5" />
                <span>Garage</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <h3 className="font-hero italic font-black text-xl text-white">
                  {selectedCar.name}
                </h3>
                <div className="text-xs text-[#8d99b0] mt-0.5">
                  {selectedCar.team} · {selectedCar.chassis}
                </div>
              </div>
              <div
                className="w-11 h-11 rounded-xl flex items-center justify-center font-hero italic font-black text-base border border-white/20 text-white shadow-lg"
                style={{ backgroundColor: selectedCar.livery.primary }}
              >
                {selectedCar.number}
              </div>
            </div>

            <div className="mt-4 pt-3.5 border-t border-white/10 grid grid-cols-3 gap-2.5">
              <div className="p-2.5 rounded-lg bg-white/[0.04] border border-white/8">
                <div className="text-[10px] text-[#7f8ba3] uppercase">Top Speed</div>
                <div className="font-mono-tech text-sm font-bold text-white mt-0.5">
                  {effectiveSpecs.maxSpeedKmh}
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-white/[0.04] border border-white/8">
                <div className="text-[10px] text-[#7f8ba3] uppercase">0–100</div>
                <div className="font-mono-tech text-sm font-bold text-[#7eeeff] mt-0.5">
                  {effectiveSpecs.zeroToHundredSec} s
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-white/[0.04] border border-white/8">
                <div className="text-[10px] text-[#7f8ba3] uppercase">Output</div>
                <div className="font-mono-tech text-sm font-bold text-[#f5b942] mt-0.5">
                  {effectiveSpecs.horsepower} HP
                </div>
              </div>
            </div>
          </Panel>

          <Panel accent="cyan" className="p-5 overflow-hidden">
            <div className="flex items-center justify-between mb-3">
              <span className="text-[11px] font-display font-bold uppercase tracking-[0.16em] text-[#9aa6bc]">
                Selected Circuit
              </span>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  onNavigate('tracks');
                }}
                className="flex items-center gap-1.5 text-xs font-display font-bold text-[#7eeeff] hover:text-white transition-colors cursor-pointer"
              >
                <Map className="w-3.5 h-3.5" />
                <span>Circuits</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div
              className="rounded-xl border border-white/10 p-3 h-36 mb-3"
              style={{ backgroundImage: activeTime.sky }}
            >
              <TrackPreviewSvg track={selectedTrack} />
            </div>

            <div className="flex items-end justify-between gap-3">
              <div>
                <h3 className="font-hero italic font-bold text-lg text-white leading-snug">
                  {selectedTrack.name}
                </h3>
                <div className="text-xs text-[#8d99b0]">
                  {selectedTrack.city}, {selectedTrack.country}
                </div>
              </div>
              <div className="text-right font-mono-tech text-xs">
                <div className="text-[#7eeeff] font-bold">{selectedTrack.lengthKm} km</div>
                <div className="text-[#9aa6bc]">{selectedTrack.corners} corners</div>
              </div>
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
};
