import React from 'react';
import {
  ArrowRight,
  BookOpen,
  Compass,
  Flag,
  Play,
  Settings,
  Wrench,
} from 'lucide-react';
import {
  CircuitTrack,
  FormulaCar,
  MenuScreen,
  RaceConfig,
  StoryCampaignChapter,
} from '../../types/game';
import { soundEngine } from '../../audio/soundEngine';
import { formatRaceTime } from '../../utils/formatTime';
import { Button, GlassCard, GlassWindow, Pill, useSpatialParallax } from '../ui';
import { TrackPreviewSvg } from './TrackPreviewSvg';

interface HomeMenuProps {
  driverName: string;
  driverLevel?: number;
  selectedCar: FormulaCar;
  selectedTrack: CircuitTrack;
  raceConfig: RaceConfig;
  bestLapMs?: number | null;
  nextStoryNode?: StoryCampaignChapter | null;
  storyClearedCount: number;
  storyTotalCount: number;
  isCompact?: boolean;
  isPortrait?: boolean;
  isTouchDevice?: boolean;
  onNavigate: (screen: MenuScreen) => void;
  onQuickStartRace: () => void;
}

interface SpatialNavItem {
  id: MenuScreen;
  label: string;
  meta: string;
  icon: React.ReactNode;
}

export const HomeMenu: React.FC<HomeMenuProps> = ({
  driverName,
  driverLevel = 1,
  selectedCar,
  selectedTrack,
  raceConfig,
  bestLapMs = null,
  nextStoryNode = null,
  storyClearedCount,
  storyTotalCount,
  isCompact = false,
  onNavigate,
  onQuickStartRace,
}) => {
  const parallax = useSpatialParallax(!isCompact);
  const lapsLabel = `${raceConfig.laps} ${raceConfig.laps === 1 ? 'Lap' : 'Laps'}`;

  const navItems: SpatialNavItem[] = [
    {
      id: 'play',
      label: 'Race',
      meta: `${lapsLabel} · ${raceConfig.difficulty}`,
      icon: <Flag className="w-5 h-5" strokeWidth={1.8} />,
    },
    {
      id: 'story',
      label: 'Story',
      meta: `${storyClearedCount} of ${storyTotalCount} chapters`,
      icon: <BookOpen className="w-5 h-5" strokeWidth={1.8} />,
    },
    {
      id: 'garage',
      label: 'Garage',
      meta: `#${selectedCar.number} ${selectedCar.name}`,
      icon: <Wrench className="w-5 h-5" strokeWidth={1.8} />,
    },
    {
      id: 'tracks',
      label: 'Circuits',
      meta: '6 Grand Prix tracks',
      icon: <Compass className="w-5 h-5" strokeWidth={1.8} />,
    },
    {
      id: 'settings',
      label: 'Settings',
      meta: 'Display, theme & controls',
      icon: <Settings className="w-5 h-5" strokeWidth={1.8} />,
    },
  ];

  const handleSelectNav = (id: MenuScreen) => {
    soundEngine.playClick();
    onNavigate(id);
  };

  // =========================================================================
  // MOBILE PORTRAIT & COMPACT SPATIAL HOME (390x844)
  // =========================================================================
  if (isCompact) {
    return (
      <div
        data-testid="home-mobile-layout"
        className="relative z-10 flex-1 min-h-0 flex flex-col justify-between px-3 pb-3 pt-1 gap-3 overflow-y-auto"
      >
        {/* Top Floating Title & Driver Pill */}
        <GlassWindow depth={1} className="px-4 py-3.5 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <Pill tone="accent">Season 2026</Pill>
            <span className="text-xs font-medium text-[var(--sp-ink-muted)] tabular-nums">
              {driverName} · Lv {driverLevel}
            </span>
          </div>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-[var(--sp-ink)]">
            Indus Velocity
          </h1>
          <p className="text-xs text-[var(--sp-ink-muted)] mt-0.5">
            #{selectedCar.number} {selectedCar.name} · {selectedCar.specs.maxSpeedKmh} km/h
          </p>
        </GlassWindow>

        {/* Floating Main Navigation Glass Window */}
        <GlassWindow depth={2} className="p-2.5 shrink-0">
          <nav className="flex flex-col gap-1.5" aria-label="Main menu">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                data-testid={`home-nav-${item.id}`}
                onClick={() => handleSelectNav(item.id)}
                className="spatial-interactive flex items-center justify-between gap-3 min-h-[48px] px-3 py-2 rounded-2xl hover:bg-white/10 text-left cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="spatial-pill w-9 h-9 rounded-full flex items-center justify-center text-[var(--sp-accent)] shrink-0">
                    {item.icon}
                  </span>
                  <div className="min-w-0">
                    <div className="text-base font-semibold text-[var(--sp-ink)] leading-tight">
                      {item.label}
                    </div>
                    <div className="text-xs text-[var(--sp-ink-muted)] truncate">
                      {item.meta}
                    </div>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-[var(--sp-ink-muted)] shrink-0" strokeWidth={1.8} />
              </button>
            ))}
          </nav>
        </GlassWindow>

        {/* Bottom Floating Next Race Card */}
        <GlassWindow depth={3} className="p-3.5 shrink-0">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-12 h-10 rounded-xl bg-black/35 border border-white/10 shrink-0 overflow-hidden p-1">
                <TrackPreviewSvg track={selectedTrack} showStartMarker={false} />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-medium text-[var(--sp-accent)]">Next race</div>
                <div className="text-base font-semibold text-[var(--sp-ink)] truncate">
                  {selectedTrack.name}
                </div>
                <div className="text-xs text-[var(--sp-ink-muted)] tabular-nums">
                  {lapsLabel} · {selectedTrack.lengthKm.toFixed(2)} km
                </div>
              </div>
            </div>
            <Button
              variant="primary"
              size="sm"
              data-testid="home-quick-start-btn"
              leftIcon={<Play className="w-4 h-4 fill-current" />}
              onClick={onQuickStartRace}
              className="shrink-0"
            >
              Start race
            </Button>
          </div>
        </GlassWindow>
      </div>
    );
  }

  // =========================================================================
  // DESKTOP / ULTRAWIDE SPATIAL HOME (1920x1080+)
  // Car centered in softly lit 3D space, floating glass windows left & right
  // =========================================================================
  return (
    <div className="relative z-10 flex-1 min-h-0 flex flex-col justify-between overflow-hidden pointer-events-none">
      {/* Main Spatial Asymmetric Field */}
      <div className="flex-1 min-h-0 w-full max-w-[1840px] mx-auto px-8 xl:px-12 py-6 flex items-center justify-between gap-8">
        {/* LEFT FLOATING GLASS WINDOW: Brand & Navigation */}
        <GlassWindow
          depth={2}
          rounded="lg"
          parallax={parallax}
          className="pointer-events-auto w-[330px] xl:w-[365px] p-5 xl:p-6 shrink-0"
        >
          <div className="mb-5 px-1">
            <div className="flex items-center justify-between gap-2 mb-2">
              <Pill tone="accent">Season 2026</Pill>
              <span className="text-xs font-medium text-[var(--sp-ink-muted)]">
                {selectedCar.team}
              </span>
            </div>
            <h1 className="text-4xl xl:text-[42px] font-semibold tracking-tight leading-tight text-[var(--sp-ink)]">
              Indus Velocity
            </h1>
            <p className="text-sm text-[var(--sp-ink-muted)] mt-1">
              Precision. Speed. Dominance.
            </p>
          </div>

          <nav className="flex flex-col gap-2" aria-label="Main menu">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                data-testid={`home-nav-${item.id}`}
                onClick={() => handleSelectNav(item.id)}
                onMouseEnter={() => soundEngine.playHover()}
                onFocus={() => soundEngine.playHover()}
                className="spatial-interactive group flex items-center justify-between gap-4 min-h-[56px] px-3.5 py-2.5 rounded-full bg-white/[0.04] hover:bg-white/[0.12] border border-transparent text-left cursor-pointer"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <span className="spatial-pill w-10 h-10 rounded-full flex items-center justify-center text-[var(--sp-ink)] group-hover:text-[var(--sp-accent)] transition-colors shrink-0">
                    {item.icon}
                  </span>
                  <div className="min-w-0">
                    <div className="text-base font-semibold text-[var(--sp-ink)] leading-snug">
                      {item.label}
                    </div>
                    <div className="text-xs text-[var(--sp-ink-muted)] truncate tabular-nums">
                      {item.meta}
                    </div>
                  </div>
                </div>
                <ArrowRight
                  className="w-4 h-4 text-[var(--sp-ink-muted)] opacity-60 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all shrink-0"
                  strokeWidth={1.8}
                />
              </button>
            ))}
          </nav>
        </GlassWindow>

        {/* CENTER OPEN SPACE: Live 3D Showroom Car floats cleanly here */}
        <div className="flex-1 min-w-0 h-full flex flex-col justify-end items-center pb-2">
          <GlassCard className="pointer-events-auto px-5 py-2.5 rounded-full flex items-center gap-4 text-xs font-medium text-[var(--sp-ink-muted)] tabular-nums">
            <span className="text-[var(--sp-ink)] font-semibold">
              #{selectedCar.number} {selectedCar.name}
            </span>
            <span aria-hidden="true">·</span>
            <span>{selectedCar.specs.maxSpeedKmh} km/h</span>
            <span aria-hidden="true">·</span>
            <span>{selectedCar.specs.horsepower.toLocaleString()} hp</span>
          </GlassCard>
        </div>

        {/* RIGHT FLOATING GLASS WINDOW: Next Race & Story Card */}
        <div className="pointer-events-auto w-[300px] xl:w-[335px] flex flex-col gap-4 shrink-0">
          {nextStoryNode && (
            <GlassWindow depth={1} parallax={parallax} className="p-4">
              <button
                type="button"
                onClick={() => handleSelectNav('story')}
                onMouseEnter={() => soundEngine.playHover()}
                className="spatial-interactive w-full flex items-center justify-between gap-3 rounded-2xl p-1 text-left cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[var(--sp-accent)]">
                    Next story chapter
                  </div>
                  <div className="text-sm font-semibold text-[var(--sp-ink)] truncate mt-0.5">
                    {nextStoryNode.code} · {nextStoryNode.title}
                  </div>
                </div>
                <span className="spatial-pill w-9 h-9 rounded-full flex items-center justify-center shrink-0">
                  <ArrowRight className="w-4 h-4 text-[var(--sp-ink)]" strokeWidth={1.8} />
                </span>
              </button>
            </GlassWindow>
          )}

          <GlassWindow depth={3} rounded="lg" parallax={parallax} className="p-6 space-y-5">
            <div className="flex items-center justify-between gap-2">
              <Pill tone="accent">Next race</Pill>
              <span className="text-xs font-medium text-[var(--sp-ink-muted)] tabular-nums">
                {lapsLabel} · {raceConfig.difficulty}
              </span>
            </div>

            <div className="h-32 w-full rounded-[20px] bg-black/30 border border-white/10 p-3 flex items-center justify-center overflow-hidden">
              <TrackPreviewSvg track={selectedTrack} showStartMarker />
            </div>

            <div className="space-y-1.5">
              <h2 className="text-2xl font-semibold tracking-tight text-[var(--sp-ink)] leading-snug">
                {selectedTrack.name}
              </h2>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[var(--sp-ink-muted)] tabular-nums">
                <span>{selectedTrack.city}</span>
                <span>·</span>
                <span>{selectedTrack.lengthKm.toFixed(2)} km</span>
                <span>·</span>
                <span>Record {selectedTrack.lapRecord}</span>
                {bestLapMs ? (
                  <>
                    <span>·</span>
                    <span className="text-[var(--sp-accent)] font-semibold">
                      Best {formatRaceTime(bestLapMs)}
                    </span>
                  </>
                ) : null}
              </div>
            </div>

            <Button
              variant="primary"
              size="lg"
              data-testid="home-quick-start-btn"
              leftIcon={<Play className="w-4 h-4 fill-current" />}
              onClick={onQuickStartRace}
              className="w-full"
            >
              Start race
            </Button>
          </GlassWindow>
        </div>
      </div>
    </div>
  );
};
