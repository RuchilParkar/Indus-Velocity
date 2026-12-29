import React from 'react';
import { ArrowUpRight, Play } from 'lucide-react';
import {
  CircuitTrack,
  FormulaCar,
  MenuScreen,
  RaceConfig,
  StoryCampaignChapter,
} from '../../types/game';
import { soundEngine } from '../../audio/soundEngine';
import { formatRaceTime } from '../../utils/formatTime';
import { Button, triggerPosterCameraShake } from '../ui';
import { relativeLuminance } from '../ui/tokens';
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

interface PosterWordItem {
  id: MenuScreen;
  code: string;
  word: string;
  meta: string;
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
  const lapsLabel = `${raceConfig.laps} ${raceConfig.laps === 1 ? 'Lap' : 'Laps'}`;
  const isLightHero = relativeLuminance(selectedCar.livery.primary) > 0.42;
  const heroInk = isLightHero ? '#0b0c10' : '#f2efe9';
  const heroSubInk = isLightHero ? '#1e222d' : '#f2efe9';
  const secondWordColor = isLightHero ? '#0b0c10' : '#ffe600';
  const wordShadow = isLightHero ? '6px 6px 0 #f2efe9' : '6px 6px 0 #0b0c10';

  const menuWords: PosterWordItem[] = [
    {
      id: 'play',
      code: '01',
      word: 'RACE',
      meta: `${lapsLabel} · ${raceConfig.difficulty}`,
    },
    {
      id: 'story',
      code: '02',
      word: 'STORY',
      meta: `${storyClearedCount} of ${storyTotalCount} chapters`,
    },
    {
      id: 'garage',
      code: '03',
      word: 'GARAGE',
      meta: `#${selectedCar.number} ${selectedCar.name}`,
    },
    {
      id: 'tracks',
      code: '04',
      word: 'CIRCUITS',
      meta: '6 Grand Prix tracks',
    },
    {
      id: 'settings',
      code: '05',
      word: 'SETTINGS',
      meta: 'Display & controls',
    },
  ];

  const handleSelectNav = (id: MenuScreen) => {
    soundEngine.playClick();
    triggerPosterCameraShake(0.85);
    onNavigate(id);
  };

  // =========================================================================
  // MOBILE PORTRAIT & COMPACT POSTER LAYOUT (390x844)
  // =========================================================================
  if (isCompact) {
    return (
      <div
        data-testid="home-mobile-layout"
        className="relative flex-1 min-h-0 flex flex-col justify-between overflow-hidden bg-[#0b0c10]"
      >
        {/* Top Hero Colour Poster Block */}
        <div
          className="relative shrink-0 px-4 pt-4 pb-6 border-b-[3px] border-[#0b0c10]"
          style={{
            backgroundColor: 'var(--mp-hero)',
            clipPath: 'polygon(0 0, 100% 0, 100% 88%, 0 100%)',
          }}
        >
          <div className="flex items-center justify-between gap-2 text-sm font-medium" style={{ color: heroSubInk }}>
            <span>Precision. Speed. Dominance.</span>
            <span className="font-mono-tech text-xs">
              {driverName} · Lv {driverLevel}
            </span>
          </div>

          <h1 className="mt-2 font-poster font-black uppercase leading-[0.84] tracking-[-0.02em] text-[clamp(2.5rem,11vw,3.8rem)] text-right whitespace-nowrap">
            <span style={{ color: heroInk, textShadow: '4px 4px 0 #0b0c10' }}>
              INDUS{' '}
            </span>
            <span
              style={{
                color: secondWordColor,
                textShadow: isLightHero ? '4px 4px 0 #f2efe9' : '4px 4px 0 #0b0c10',
              }}
            >
              VELOCITY
            </span>
          </h1>
          <div className="mt-1 text-right font-mono-tech text-xs font-bold" style={{ color: heroSubInk }}>
            Season 2026 · #{selectedCar.number} {selectedCar.team}
          </div>
        </div>

        {/* Diagonal yellow seam rule */}
        <div className="h-2 bg-[#ffe600] shrink-0" aria-hidden="true" />

        {/* Clean Unboxed Navigation Rows */}
        <nav className="flex-1 min-h-0 flex flex-col justify-center px-4 divide-y divide-white/10" aria-label="Main menu">
          {menuWords.map((item) => (
            <button
              key={item.id}
              type="button"
              data-testid={`home-nav-${item.id}`}
              onClick={() => handleSelectNav(item.id)}
              className="group flex items-center justify-between gap-3 min-h-[52px] py-2 px-2 -mx-2 text-left hover:bg-[#ffe600] hover:text-[#0b0c10] focus-visible:bg-[#ffe600] focus-visible:text-[#0b0c10] transition-colors cursor-pointer"
            >
              <div className="flex items-baseline gap-3 min-w-0">
                <span className="font-mono-tech text-xs font-bold text-[#ffe600] group-hover:text-[#0b0c10] group-focus-visible:text-[#0b0c10] w-6 shrink-0">
                  {item.code}
                </span>
                <span className="font-poster font-black uppercase text-4xl leading-none tracking-tight text-[#f2efe9] group-hover:text-[#0b0c10] group-focus-visible:text-[#0b0c10]">
                  {item.word}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="font-body text-sm text-[#c4c9d4] group-hover:text-[#0b0c10] group-focus-visible:text-[#0b0c10]">
                  {item.meta}
                </span>
                <ArrowUpRight className="w-4 h-4 text-[#c4c9d4] group-hover:text-[#0b0c10]" strokeWidth={2} />
              </div>
            </button>
          ))}
        </nav>

        {/* Clean Mobile Next Race Strip (full track name readable without truncation) */}
        <div className="bg-[#f2efe9] text-[#0b0c10] border-t-[3px] border-[#0b0c10] px-4 py-3 shrink-0 space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs font-mono-tech font-bold text-[#2a2f3d]">
            <span>NEXT RACE</span>
            <span>
              {lapsLabel} · {selectedTrack.lengthKm.toFixed(2)} km · {selectedTrack.lapRecord}
            </span>
          </div>
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-12 h-10 bg-[#0b0c10] shrink-0 overflow-hidden">
                <TrackPreviewSvg track={selectedTrack} showStartMarker={false} />
              </div>
              <div className="font-poster font-black uppercase text-2xl leading-none text-[#0b0c10]">
                {selectedTrack.name}
              </div>
            </div>
            <Button
              variant="cta"
              size="sm"
              shakeOnSelect
              data-testid="home-quick-start-btn"
              leftIcon={<Play className="w-4 h-4 fill-current" />}
              onClick={onQuickStartRace}
              className="shrink-0"
            >
              Start Race
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // DESKTOP / ULTRAWIDE MOTORSPORT POSTER HOME (1920x1080+)
  // =========================================================================
  return (
    <div className="relative flex-1 min-h-0 flex flex-col justify-between overflow-hidden bg-[#0b0c10]">
      {/* Background Asymmetric Poster Color Split (Left Carbon, Diagonal Yellow Seam, Right Hero Livery Block) */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
        <div
          className="absolute inset-y-0 right-0 w-[62%]"
          style={{
            backgroundColor: 'var(--mp-hero)',
            clipPath: 'polygon(20% 0, 100% 0, 100% 100%, 2% 100%)',
          }}
        />
        <div
          className="hidden lg:block absolute inset-y-0 left-[41%] w-12 xl:w-16 bg-[#ffe600] border-x-[3px] border-[#0b0c10]"
          style={{ transform: 'skewX(-11deg)' }}
        />
      </div>

      {/* Main Content Grid */}
      <div className="relative z-20 flex-1 min-h-0 flex flex-col justify-between mp-anim-rise">
        <div className="flex-1 min-h-0 w-full max-w-[1800px] mx-auto px-8 xl:px-12 py-8 flex items-center justify-between gap-12">
          {/* LEFT ZONE: Huge Stacked Menu Words with Aligned Metadata Column */}
          <nav className="w-full max-w-[600px] flex flex-col gap-2 shrink-0" aria-label="Main menu">
            {menuWords.map((item) => (
              <button
                key={item.id}
                type="button"
                data-testid={`home-nav-${item.id}`}
                onClick={() => handleSelectNav(item.id)}
                onMouseEnter={() => soundEngine.playHover()}
                onFocus={() => soundEngine.playHover()}
                className="mp-sweep group flex items-center justify-between gap-8 min-h-[68px] px-4 py-2 text-left hover:bg-[#ffe600] hover:text-[#0b0c10] focus-visible:bg-[#ffe600] focus-visible:text-[#0b0c10] transition-colors duration-140 cursor-pointer"
              >
                <div className="flex items-baseline gap-5 min-w-0">
                  <span className="font-mono-tech text-sm font-bold text-[#ffe600] group-hover:text-[#0b0c10] group-focus-visible:text-[#0b0c10] w-7 shrink-0">
                    {item.code}
                  </span>
                  <span className="font-poster font-black uppercase text-[clamp(3.6rem,5.4vw,5.25rem)] leading-[0.86] tracking-tight text-[#f2efe9] group-hover:text-[#0b0c10] group-focus-visible:text-[#0b0c10]">
                    {item.word}
                  </span>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <span className="font-body text-base font-medium text-[#c4c9d4] group-hover:text-[#0b0c10] group-focus-visible:text-[#0b0c10] tabular-nums">
                    {item.meta}
                  </span>
                  <ArrowUpRight
                    className="w-5 h-5 text-[#c4c9d4] opacity-0 group-hover:opacity-100 group-hover:text-[#0b0c10] group-focus-visible:opacity-100 group-focus-visible:text-[#0b0c10] transition-opacity"
                    strokeWidth={2.2}
                  />
                </div>
              </button>
            ))}
          </nav>

          {/* RIGHT ZONE: Calm Hero Field framing "INDUS VELOCITY" */}
          <div className="flex-1 min-w-0 h-full flex flex-col justify-between items-end text-right py-2 pr-4 xl:pr-8">
            {/* Top-Right Quiet Campaign & Driver Link */}
            <div className="flex items-center gap-6 text-base font-medium" style={{ color: heroSubInk }}>
              {nextStoryNode && (
                <button
                  type="button"
                  onClick={() => handleSelectNav('story')}
                  onMouseEnter={() => soundEngine.playHover()}
                  className="min-h-[44px] px-2 hover:underline underline-offset-4 cursor-pointer text-right"
                  style={{ color: heroInk }}
                >
                  Next chapter: {nextStoryNode.code} · {nextStoryNode.title}
                </button>
              )}
              <span className="opacity-40" aria-hidden="true">
                |
              </span>
              <span className="font-mono-tech text-sm font-bold" style={{ color: heroInk }}>
                {driverName} · Lv {driverLevel}
              </span>
            </div>

            {/* Center-Right: Clean Hero Title in Open Space */}
            <div className="my-auto max-w-full">
              <p className="font-body text-base font-semibold mb-2" style={{ color: heroSubInk }}>
                Season 2026 · {selectedCar.team}
              </p>

              <h1 className="font-poster font-black uppercase leading-[0.82] tracking-[-0.02em] text-[clamp(4.4rem,7.8vw,9.2rem)] select-none whitespace-nowrap">
                <span style={{ color: heroInk, textShadow: wordShadow }}>
                  INDUS{' '}
                </span>
                <span style={{ color: secondWordColor, textShadow: wordShadow }}>
                  VELOCITY
                </span>
              </h1>

              <p
                className="mt-4 font-body text-lg xl:text-xl font-bold tracking-wide"
                style={{ color: heroInk }}
              >
                Precision. Speed. Dominance.
              </p>
            </div>

            {/* Bottom-Right Quiet Specs Line */}
            <div
              className="flex items-center gap-5 font-mono-tech text-base font-bold"
              style={{ color: heroInk }}
            >
              <span>
                #{selectedCar.number} {selectedCar.name}
              </span>
              <span className="opacity-45" aria-hidden="true">
                ·
              </span>
              <span>{selectedCar.specs.maxSpeedKmh} km/h</span>
              <span className="opacity-45" aria-hidden="true">
                ·
              </span>
              <span>{selectedCar.specs.horsepower.toLocaleString()} hp</span>
            </div>
          </div>
        </div>

        {/* BOTTOM "NEXT RACE" STRIP */}
        <footer className="relative z-30 bg-[#f2efe9] text-[#0b0c10] border-t-[3px] border-[#0b0c10] px-8 xl:px-12 py-3 flex items-center justify-between gap-6 shrink-0">
          <div className="flex items-center gap-5 min-w-0">
            <span className="font-mono-tech text-xs font-bold uppercase tracking-wider px-2.5 py-1 bg-[#0b0c10] text-[#ffe600] shrink-0">
              Next Race
            </span>

            <div className="w-24 h-12 bg-[#0b0c10] shrink-0 overflow-hidden">
              <TrackPreviewSvg track={selectedTrack} showStartMarker={false} />
            </div>

            <div className="min-w-0">
              <div className="font-poster font-black uppercase text-4xl leading-none tracking-tight text-[#0b0c10] truncate">
                {selectedTrack.name}
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono-tech text-sm text-[#2a2f3d] mt-1">
                <span>{selectedTrack.city}</span>
                <span>·</span>
                <span>{selectedTrack.lengthKm.toFixed(2)} km</span>
                <span>·</span>
                <span>{lapsLabel}</span>
                <span>·</span>
                <span>{raceConfig.difficulty}</span>
                <span>·</span>
                <span>Record {selectedTrack.lapRecord}</span>
                {bestLapMs ? (
                  <>
                    <span>·</span>
                    <span className="font-bold text-[#0b0c10]">Best {formatRaceTime(bestLapMs)}</span>
                  </>
                ) : null}
              </div>
            </div>
          </div>

          <Button
            variant="cta"
            size="lg"
            shakeOnSelect
            data-testid="home-quick-start-btn"
            leftIcon={<Play className="w-5 h-5 fill-current" />}
            onClick={onQuickStartRace}
            className="font-poster text-2xl tracking-wider px-8 shrink-0"
          >
            Start Race
          </Button>
        </footer>
      </div>
    </div>
  );
};
