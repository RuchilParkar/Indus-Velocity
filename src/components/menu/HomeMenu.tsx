import React from 'react';
import { BookOpen, ChevronRight, Map, Play, Settings, Wrench } from 'lucide-react';
import { CircuitTrack, FormulaCar, MenuScreen, RaceConfig } from '../../types/game';
import { soundEngine } from '../../audio/soundEngine';

interface HomeMenuProps {
  driverName: string;
  selectedCar: FormulaCar;
  selectedTrack: CircuitTrack;
  raceConfig: RaceConfig;
  storyClearedCount: number;
  storyTotalCount: number;
  isCompact?: boolean;
  isPortrait?: boolean;
  isTouchDevice?: boolean;
  onNavigate: (screen: MenuScreen) => void;
  onQuickStartRace: () => void;
}

interface MenuEntry {
  id: MenuScreen;
  index: string;
  label: string;
  icon: React.ReactNode;
}

export const HomeMenu: React.FC<HomeMenuProps> = ({
  driverName,
  selectedCar,
  selectedTrack,
  raceConfig,
  storyClearedCount,
  storyTotalCount,
  isCompact = false,
  isPortrait = false,
  onNavigate,
  onQuickStartRace,
}) => {
  const menuItems: MenuEntry[] = [
    { id: 'play', index: '01', label: 'Quick & custom race', icon: <Play className="w-4 h-4" strokeWidth={1.5} /> },
    {
      id: 'story',
      index: '02',
      label: `Story mode (${storyClearedCount}/${storyTotalCount})`,
      icon: <BookOpen className="w-4 h-4" strokeWidth={1.5} />,
    },
    { id: 'garage', index: '03', label: 'Garage', icon: <Wrench className="w-4 h-4" strokeWidth={1.5} /> },
    { id: 'tracks', index: '04', label: 'Track selection', icon: <Map className="w-4 h-4" strokeWidth={1.5} /> },
    { id: 'settings', index: '05', label: 'Settings', icon: <Settings className="w-4 h-4" strokeWidth={1.5} /> },
  ];

  if (isCompact) {
    return (
      <div
        data-testid="home-mobile-layout"
        className="relative z-10 flex-1 min-h-0 flex flex-col justify-between px-3 py-2.5 overflow-hidden"
      >
        {/* Top Compact Brand + Active Entry Strip */}
        <div className="flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <h1 className="font-display text-[clamp(1.25rem,3.6vw,1.9rem)] font-bold tracking-tight text-[#F4F5F7] leading-none">
              Indus Velocity
            </h1>
            <div className="text-[clamp(0.68rem,1.8vw,0.78rem)] text-[#A1A7B3] truncate mt-0.5">
              #{selectedCar.number} {selectedCar.name} · {selectedTrack.name} · {raceConfig.laps}L
            </div>
          </div>
          <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#12141A]/90 border border-white/10 text-[11px] font-mono-tech text-[#E5E7EB] shrink-0">
            <span>{driverName}</span>
            <span className="text-[#E10600]">·</span>
            <span>{raceConfig.raceCategory}</span>
          </div>
        </div>

        {isPortrait && (
          <div className="my-2 paddock-panel p-3.5 border-l-2 border-l-[#E10600] shrink-0">
            <div className="flex items-center justify-between text-[11px] text-[#A1A7B3] mb-1.5">
              <span>Active grid entry</span>
              <span className="font-mono-tech text-[#E10600]">#{selectedCar.number}</span>
            </div>
            <div className="text-sm font-semibold text-[#F4F5F7] truncate">{selectedCar.name}</div>
            <div className="text-xs text-[#8E95A3] truncate">
              {selectedTrack.name} · {raceConfig.raceCategory} · {raceConfig.laps}L · {raceConfig.timeOfDay}
            </div>
          </div>
        )}

        {/* Native Mobile 56px Minimum Tap-Target Navigation Grid (No Page Scroll) */}
        <div
          className={`flex-1 min-h-0 flex ${
            isPortrait ? 'flex-col justify-end gap-2.5' : 'items-end justify-between gap-3'
          }`}
        >
          <nav
            className={`w-full grid ${isPortrait ? 'grid-cols-1 gap-2' : 'grid-cols-2 gap-2'}`}
            aria-label="Main menu"
          >
            {menuItems.map((item, idx) => {
              const isPrimary = idx === 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`home-nav-${item.id}`}
                  onClick={() => {
                    soundEngine.playClick();
                    onNavigate(item.id);
                  }}
                  className={`flex items-center justify-between min-h-[56px] px-3.5 rounded-lg border text-left transition-colors cursor-pointer active:scale-[0.98] ${
                    isPrimary
                      ? 'bg-[#E10600] hover:bg-[#C90600] border-[#E10600] text-[#F4F5F7]'
                      : 'bg-[#12141A]/92 hover:bg-[#191C24] border-white/[0.1] text-[#F4F5F7]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="shrink-0">{item.icon}</span>
                    <span className="text-[clamp(0.8rem,2.1vw,0.9rem)] font-semibold truncate">
                      {item.label}
                    </span>
                  </div>
                  <ChevronRight className="w-4 h-4 shrink-0 opacity-80" strokeWidth={1.6} />
                </button>
              );
            })}

            <button
              type="button"
              data-testid="home-quick-start-btn"
              onClick={() => {
                soundEngine.playClick();
                onQuickStartRace();
              }}
              className="flex items-center justify-center gap-2 min-h-[56px] px-4 rounded-lg bg-[#F4F5F7] hover:bg-white text-[#0A0B0E] text-sm font-bold transition-colors cursor-pointer active:scale-[0.98]"
            >
              <Play className="w-4 h-4 fill-current" strokeWidth={1.6} />
              <span>Start race</span>
            </button>
          </nav>
        </div>
      </div>
    );
  }

  return (
    <div className="relative z-10 flex-1 flex flex-col justify-between px-6 md:px-8 py-8 overflow-y-auto custom-scroll">
      <div className="max-w-7xl w-full mx-auto flex-1 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-8">
        {/* Left: Calm Headline + Clean Navigation */}
        <div className="w-full max-w-sm flex flex-col justify-center">
          <div className="mb-6">
            <h1 className="font-display text-4xl md:text-5xl font-semibold tracking-tight text-[#F4F5F7] leading-[1.08]">
              Indus Velocity
            </h1>
            <p className="mt-3 text-sm text-[#A1A7B3] leading-relaxed">
              3D Formula racing across 6 circuits, 9 tunable cars, and Real Race pit strategy.
            </p>
          </div>

          <nav className="flex flex-col gap-2" aria-label="Main menu">
            {menuItems.map((item, idx) => {
              const isPrimary = idx === 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    onNavigate(item.id);
                  }}
                  onMouseEnter={() => soundEngine.playHover()}
                  className={`group flex items-center justify-between h-12 px-4 rounded-md border text-left transition-colors cursor-pointer ${
                    isPrimary
                      ? 'bg-[#E10600] hover:bg-[#C90600] border-[#E10600] text-[#F4F5F7]'
                      : 'bg-[#12141A]/90 hover:bg-[#191C24] border-white/[0.08] hover:border-white/[0.16] text-[#F4F5F7]'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={`font-mono-tech text-xs w-5 ${
                        isPrimary ? 'text-white/80' : 'text-[#8E95A3]'
                      }`}
                    >
                      {item.index}
                    </span>
                    <span className="w-5 flex items-center justify-center">{item.icon}</span>
                    <span className="text-sm font-medium">{item.label}</span>
                  </div>

                  <ChevronRight
                    className={`w-4 h-4 shrink-0 transition-transform group-hover:translate-x-0.5 ${
                      isPrimary ? 'text-white/90' : 'text-[#8E95A3] group-hover:text-[#F4F5F7]'
                    }`}
                    strokeWidth={1.5}
                  />
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom-Right Active Race Entry */}
        <div className="w-full lg:w-80 lg:self-end">
          <div className="paddock-panel p-4 border-l-2 border-l-[#E10600]">
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-white/[0.07]">
              <span className="text-xs font-medium text-[#A1A7B3]">Active entry</span>
              <span className="font-mono-tech text-xs text-[#E10600]">#{selectedCar.number}</span>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between gap-4">
                <span className="text-[#8E95A3]">Driver</span>
                <span className="font-medium text-[#F4F5F7] text-right">{driverName}</span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-[#8E95A3]">Car</span>
                <span className="font-medium text-[#F4F5F7] text-right">{selectedCar.name}</span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-[#8E95A3]">Circuit</span>
                <span className="font-medium text-[#F4F5F7] text-right">{selectedTrack.name}</span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-[#8E95A3]">Session</span>
                <span className="font-mono-tech text-[#A1A7B3]">
                  {raceConfig.raceCategory} · {raceConfig.laps}L · {raceConfig.timeOfDay}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onQuickStartRace();
              }}
              onMouseEnter={() => soundEngine.playHover()}
              className="mt-4 w-full h-9 rounded-md flex items-center justify-center gap-2 bg-[#F4F5F7] hover:bg-white text-[#0A0B0E] text-xs font-semibold transition-colors cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" strokeWidth={1.5} />
              <span>Start race</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
