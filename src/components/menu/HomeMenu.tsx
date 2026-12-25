import React from 'react';
import {
  BookOpen,
  ChevronRight,
  Flag,
  Map,
  Play,
  Settings,
  SlidersHorizontal,
  Trophy,
  Wrench,
} from 'lucide-react';
import { CircuitTrack, FormulaCar, MenuScreen, RaceConfig } from '../../types/game';
import { soundEngine } from '../../audio/soundEngine';
import { AnimatedNumber, Button, Chip, Panel, StatBar } from '../ui';

interface HomeMenuProps {
  driverName: string;
  driverLevel?: number;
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
  caption: string;
  icon: React.ReactNode;
  badge?: string;
}

export const HomeMenu: React.FC<HomeMenuProps> = ({
  driverName,
  driverLevel = 1,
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
  const storyPct = Math.round((storyClearedCount / Math.max(1, storyTotalCount)) * 100);
  const initials = (driverName || 'DR').trim().slice(0, 2).toUpperCase();

  const menuItems: MenuEntry[] = [
    {
      id: 'play',
      index: '01',
      label: 'Race Setup',
      caption: 'Custom grid, weather & rules',
      icon: <SlidersHorizontal className="w-4 h-4" strokeWidth={1.8} />,
    },
    {
      id: 'story',
      index: '02',
      label: 'Story Mode',
      caption: 'Out of the Underworld · NR vs Hades',
      icon: <BookOpen className="w-4 h-4" strokeWidth={1.8} />,
      badge: `${storyClearedCount}/${storyTotalCount}`,
    },
    {
      id: 'garage',
      index: '03',
      label: 'Garage',
      caption: 'Cars, upgrades & helmet livery',
      icon: <Wrench className="w-4 h-4" strokeWidth={1.8} />,
    },
    {
      id: 'tracks',
      index: '04',
      label: 'Circuits',
      caption: 'Explore all 6 global tracks',
      icon: <Map className="w-4 h-4" strokeWidth={1.8} />,
    },
    {
      id: 'settings',
      index: '05',
      label: 'Settings',
      caption: 'Graphics, audio, assists & controls',
      icon: <Settings className="w-4 h-4" strokeWidth={1.8} />,
    },
  ];

  // Compact mobile / tablet layout — zero page scroll, 56px min tap targets
  if (isCompact) {
    return (
      <div
        data-testid="home-mobile-layout"
        className="relative z-10 flex-1 min-h-0 flex flex-col justify-between px-3 py-2.5 overflow-hidden"
      >
        {/* Top Hero Brand Strip */}
        <div className="flex items-start justify-between gap-2 shrink-0 iv-anim-left">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 mb-1">
              <Chip tone="accent" dot className="py-0.5 text-[9px]">
                SEASON 2026
              </Chip>
              <Chip tone="cyan" className="py-0.5 text-[9px]">
                L{driverLevel}
              </Chip>
            </div>
            <h1 className="font-hero italic font-black uppercase tracking-[0.04em] iv-hero-title text-[clamp(1.35rem,4.6vw,2.15rem)] leading-[0.95]">
              Indus Velocity
            </h1>
            <div className="text-[clamp(0.68rem,1.9vw,0.78rem)] text-[#b6c0d4] truncate mt-1 font-display font-medium">
              #{selectedCar.number} {selectedCar.name} · {selectedTrack.name} · {raceConfig.laps}L
            </div>
          </div>
        </div>

        {/* Portrait active entry glass card */}
        {isPortrait && (
          <Panel accent="red" className="my-2 p-3.5 shrink-0 iv-anim-rise">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-[linear-gradient(135deg,#ff1e1e,#ff781f)] font-hero font-black text-xs text-white flex items-center justify-center shrink-0 shadow-[0_0_16px_rgba(255,58,24,0.45)]">
                  {initials}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-display font-bold text-white truncate">{driverName}</div>
                  <div className="text-[11px] text-[#98a3b8] truncate">
                    {selectedCar.name} · #{selectedCar.number}
                  </div>
                </div>
              </div>
              <Chip tone="gold" icon={<Trophy className="w-3 h-3" />}>
                {storyPct}%
              </Chip>
            </div>
          </Panel>
        )}

        {/* Primary CTA + Touch Nav Grid */}
        <div
          className={`flex-1 min-h-0 flex ${
            isPortrait ? 'flex-col justify-end gap-2' : 'items-end justify-between gap-2.5'
          }`}
        >
          <nav
            className={`w-full grid ${isPortrait ? 'grid-cols-1 gap-2' : 'grid-cols-3 gap-2'}`}
            aria-label="Main menu"
          >
            <Button
              variant="cta"
              pulse
              data-testid="home-quick-start-btn"
              leftIcon={<Play className="w-4 h-4 fill-current" />}
              onClick={onQuickStartRace}
              className={`min-h-[56px] ${isPortrait ? '' : 'col-span-3 sm:col-span-1'}`}
            >
              Start Race
            </Button>

            {menuItems.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                data-testid={`home-nav-${item.id}`}
                onClick={() => {
                  soundEngine.playClick();
                  onNavigate(item.id);
                }}
                style={{ animationDelay: `${60 + idx * 40}ms` }}
                className="iv-anim-rise iv-underline-sweep flex items-center justify-between min-h-[56px] px-3.5 rounded-xl bg-[linear-gradient(145deg,rgba(18,22,32,0.84),rgba(10,12,19,0.78))] backdrop-blur-md border border-white/12 hover:border-white/25 text-left transition-all cursor-pointer active:scale-[0.98] overflow-hidden"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="text-[#ff6a28] shrink-0">{item.icon}</span>
                  <div className="min-w-0">
                    <span className="block font-display font-bold text-[clamp(0.8rem,2.1vw,0.9rem)] text-white truncate">
                      {item.label}
                    </span>
                    {item.badge && (
                      <span className="block text-[10px] font-mono-tech text-[#7eeeff]">{item.badge}</span>
                    )}
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 shrink-0 text-[#8b96ad]" strokeWidth={1.8} />
              </button>
            ))}
          </nav>
        </div>
      </div>
    );
  }

  // Desktop / Laptop AAA Home Layout
  return (
    <div className="relative z-10 flex-1 min-h-0 flex flex-col justify-between px-8 xl:px-12 py-6 xl:py-8 overflow-hidden">
      {/* Decorative diagonal speed-line streaks */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <span className="iv-streak-bar top-[18%] left-0 w-[38%]" style={{ animationDelay: '0s' }} />
        <span className="iv-streak-bar top-[52%] left-0 w-[28%]" style={{ animationDelay: '2.8s' }} />
        <span className="iv-streak-bar top-[80%] left-0 w-[44%]" style={{ animationDelay: '5.1s' }} />
      </div>

      <div className="relative max-w-[1440px] w-full mx-auto flex-1 flex flex-col lg:flex-row items-stretch lg:items-end justify-between gap-8">
        {/* Left Hero Column: Display Title + Pulsing Start CTA + Menu Stack */}
        <div className="w-full max-w-[440px] flex flex-col justify-center self-center">
          <div className="mb-6 iv-anim-left">
            <div className="flex items-center gap-2 mb-3">
              <Chip tone="accent" dot>
                FORMULA SERIES
              </Chip>
              <Chip tone="cyan">6 CIRCUITS · 11+ CARS</Chip>
            </div>

            <h1 className="font-hero italic font-black uppercase tracking-[0.03em] leading-[0.9] text-[clamp(2.85rem,4.6vw,4.35rem)] iv-hero-title">
              Indus
              <br />
              Velocity
            </h1>

            <p className="mt-3 text-sm text-[#b2bccf] leading-relaxed max-w-sm">
              Cinematic street and Grand Prix racing with live pit strategy, full story campaign, and dynamic physics.
            </p>
          </div>

          {/* Primary Start Race CTA */}
          <div className="mb-4 iv-anim-rise" style={{ animationDelay: '80ms' }}>
            <Button
              variant="cta"
              size="lg"
              pulse
              fullWidth
              data-testid="home-quick-start-btn"
              leftIcon={<Play className="w-5 h-5 fill-current" />}
              rightIcon={<ChevronRight className="w-5 h-5" />}
              onClick={onQuickStartRace}
              className="justify-between text-base uppercase tracking-wider"
            >
              Start Race
            </Button>
          </div>

          {/* Staggered Glass Navigation Items */}
          <nav className="flex flex-col gap-2" aria-label="Main menu">
            {menuItems.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                data-testid={`home-nav-${item.id}`}
                onClick={() => {
                  soundEngine.playClick();
                  onNavigate(item.id);
                }}
                onMouseEnter={() => soundEngine.playHover()}
                style={{ animationDelay: `${140 + idx * 55}ms` }}
                className="iv-anim-left iv-underline-sweep group flex items-center justify-between h-[56px] px-4 rounded-xl bg-[linear-gradient(145deg,rgba(18,22,34,0.82)_0%,rgba(10,13,20,0.68)_100%)] backdrop-blur-md border border-white/10 hover:border-[#ff5a1f]/55 hover:bg-[linear-gradient(145deg,rgba(28,32,48,0.92)_0%,rgba(14,18,28,0.84)_100%)] hover:translate-x-1.5 shadow-[0_8px_22px_rgba(0,0,0,0.34)] text-left transition-all duration-200 cursor-pointer overflow-hidden"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <span className="font-mono-tech text-[11px] font-bold text-[#ff5a1f] w-5 shrink-0">
                    {item.index}
                  </span>
                  <span className="w-8 h-8 rounded-lg bg-white/[0.06] group-hover:bg-[#ff3b1f]/20 border border-white/10 group-hover:border-[#ff5a1f]/45 flex items-center justify-center text-[#dce3f0] group-hover:text-[#ff9c6e] transition-colors shrink-0">
                    {item.icon}
                  </span>
                  <div className="min-w-0">
                    <div className="font-display font-bold text-sm text-white tracking-wide truncate">
                      {item.label}
                    </div>
                    <div className="text-[11px] text-[#8f9ab0] truncate">{item.caption}</div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {item.badge && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-mono-tech font-bold bg-[#22d3ee]/14 text-[#7eeeff] border border-[#22d3ee]/32">
                      {item.badge}
                    </span>
                  )}
                  <ChevronRight
                    className="w-4 h-4 text-[#7f8ba3] group-hover:text-white group-hover:translate-x-0.5 transition-all"
                    strokeWidth={2}
                  />
                </div>
              </button>
            ))}
          </nav>
        </div>

        {/* Right Bottom: Sleek Driver & Active Entry Glass Card */}
        <div className="w-full lg:w-[348px] iv-anim-right" style={{ animationDelay: '220ms' }}>
          <Panel strong accent="red" className="p-4 sm:p-5">
            {/* Driver Profile Row */}
            <div className="flex items-center justify-between gap-3 pb-3.5 mb-3.5 border-b border-white/10">
              <div className="flex items-center gap-3 min-w-0">
                <div className="relative w-11 h-11 rounded-xl bg-[linear-gradient(135deg,#ff1e1e_0%,#ff7e1f_100%)] flex items-center justify-center font-hero font-black text-sm text-white shadow-[0_0_22px_rgba(255,58,24,0.48)] shrink-0">
                  {initials}
                  <span className="absolute -bottom-1 -right-1 px-1 py-0.5 rounded bg-[#080a0f] border border-[#22d3ee]/60 text-[8px] font-mono-tech font-bold text-[#7eeeff] leading-none">
                    L{driverLevel}
                  </span>
                </div>
                <div className="min-w-0">
                  <div className="font-display font-bold text-sm text-white truncate">{driverName}</div>
                  <div className="text-[11px] text-[#8f9bb2] flex items-center gap-1.5">
                    <Trophy className="w-3 h-3 text-[#f5b942]" />
                    <span>Campaign {storyPct}% complete</span>
                  </div>
                </div>
              </div>
              <span className="font-hero italic font-black text-xl text-white/90">
                #{selectedCar.number}
              </span>
            </div>

            {/* Active Car + Circuit Highlights */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-black/35 border border-white/8">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-1.5 h-8 rounded-full shrink-0"
                    style={{ backgroundColor: selectedCar.livery.primary }}
                  />
                  <div className="min-w-0">
                    <div className="text-[10px] uppercase tracking-widest text-[#8894ab]">Active Car</div>
                    <div className="font-display font-bold text-sm text-white truncate">
                      {selectedCar.name}
                    </div>
                  </div>
                </div>
                <span className="font-mono-tech text-[11px] text-[#cbd5e1] shrink-0">
                  {selectedCar.team}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="p-2 rounded-lg bg-white/[0.04] border border-white/8">
                  <div className="text-[9px] uppercase tracking-widest text-[#8490a8]">Circuit</div>
                  <div className="font-display font-bold text-xs text-white truncate mt-0.5">
                    {selectedTrack.name}
                  </div>
                </div>
                <div className="p-2 rounded-lg bg-white/[0.04] border border-white/8">
                  <div className="text-[9px] uppercase tracking-widest text-[#8490a8]">Length</div>
                  <div className="font-mono-tech font-bold text-xs text-[#7eeeff] mt-0.5">
                    <AnimatedNumber
                      value={selectedTrack.lengthKm}
                      suffix=" km"
                      format={(n) => n.toFixed(2)}
                    />
                  </div>
                </div>
                <div className="p-2 rounded-lg bg-white/[0.04] border border-white/8">
                  <div className="text-[9px] uppercase tracking-widest text-[#8490a8]">Distance</div>
                  <div className="font-mono-tech font-bold text-xs text-[#ffaa6b] mt-0.5">
                    {raceConfig.laps} Laps
                  </div>
                </div>
              </div>

              <StatBar
                label="Campaign Progress"
                value={storyClearedCount}
                max={Math.max(1, storyTotalCount)}
                color="gold"
                segments={storyTotalCount}
              />

              <div className="flex items-center justify-between pt-1 text-[11px] text-[#98a3b8]">
                <span className="flex items-center gap-1.5">
                  <Flag className="w-3.5 h-3.5 text-[#ff5a1f]" />
                  {raceConfig.raceCategory}
                </span>
                <span className="font-mono-tech">
                  {raceConfig.timeOfDay} · {raceConfig.startingTyre}
                </span>
              </div>
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
};
