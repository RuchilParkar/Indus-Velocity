import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Gamepad2,
  Maximize2,
  Minimize2,
  User,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { CircuitTrack, FormulaCar, MenuScreen } from '../../types/game';
import { soundEngine } from '../../audio/soundEngine';
import { useConnectedGamepad } from '../../input/gamepad';
import { AnimatedNumber } from '../ui';
import {
  canUseFullscreenApi,
  isDocumentFullscreen,
  isIosSafariBrowser,
  toggleFullscreenSafe,
} from '../../utils/device';

interface TopBarProps {
  activeScreen: MenuScreen;
  driverName: string;
  driverLevel?: number;
  selectedCar: FormulaCar;
  selectedTrack: CircuitTrack;
  credits: number;
  isMuted: boolean;
  isCompact?: boolean;
  isTouchDevice?: boolean;
  onNavigate: (screen: MenuScreen) => void;
  onToggleMute: () => void;
}

const SCREEN_LABELS: Record<MenuScreen, string> = {
  home: 'Paddock',
  story: 'Story',
  play: 'Race Setup',
  garage: 'Garage',
  tracks: 'Circuits',
  settings: 'Settings',
};

export const TopBar: React.FC<TopBarProps> = ({
  activeScreen,
  driverName,
  driverLevel = 1,
  selectedCar,
  selectedTrack,
  credits,
  isMuted,
  isCompact = false,
  isTouchDevice = false,
  onNavigate,
  onToggleMute,
}) => {
  const gamepad = useConnectedGamepad();
  const [isFs, setIsFs] = useState(() => isDocumentFullscreen());
  const [showIosHint, setShowIosHint] = useState(false);
  const canFs = canUseFullscreenApi();
  const isIosHintEligible = !canFs && isIosSafariBrowser();

  useEffect(() => {
    const syncFs = () => setIsFs(isDocumentFullscreen());
    document.addEventListener('fullscreenchange', syncFs);
    document.addEventListener('webkitfullscreenchange', syncFs);
    return () => {
      document.removeEventListener('fullscreenchange', syncFs);
      document.removeEventListener('webkitfullscreenchange', syncFs);
    };
  }, []);

  const handleFullscreenClick = async () => {
    soundEngine.playClick();
    if (canFs) {
      const next = await toggleFullscreenSafe();
      setIsFs(next);
    } else if (isIosHintEligible) {
      setShowIosHint((v) => !v);
    }
  };

  return (
    <header
      className={`relative z-30 flex items-center justify-between gap-3 shrink-0 pointer-events-none ${
        isCompact ? 'px-3 pt-3 pb-1' : 'px-8 lg:px-10 pt-5 pb-2'
      }`}
    >
      {/* Left Floating Brand & Back Pill */}
      <div className="pointer-events-auto flex items-center gap-2.5 min-w-0">
        {activeScreen !== 'home' && (
          <button
            type="button"
            data-gamepad-back="true"
            onClick={() => {
              soundEngine.playBack();
              onNavigate('home');
            }}
            onMouseEnter={() => soundEngine.playHover()}
            className="spatial-glass spatial-interactive min-h-[44px] min-w-[44px] px-4 rounded-full text-[var(--sp-ink)] font-medium text-sm inline-flex items-center justify-center gap-2 cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4 text-[var(--sp-ink-muted)]" strokeWidth={1.8} />
            <span className="hidden sm:inline">Back</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            soundEngine.playClick();
            onNavigate('home');
          }}
          onMouseEnter={() => soundEngine.playHover()}
          className="spatial-glass spatial-interactive flex items-center gap-3 min-h-[44px] px-4 rounded-full text-left cursor-pointer min-w-0"
        >
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0 shadow-[0_0_12px_var(--sp-accent-glow)]"
            style={{ backgroundColor: 'var(--sp-accent)' }}
            aria-hidden="true"
          />
          <span
            className={`font-semibold tracking-tight text-[var(--sp-ink)] leading-none truncate ${
              isCompact ? 'text-base' : 'text-lg'
            }`}
          >
            Indus Velocity
          </span>
          {!isCompact && activeScreen !== 'home' && (
            <span className="hidden md:inline-flex items-center pl-3 border-l border-white/15 text-sm font-medium text-[var(--sp-ink-muted)] whitespace-nowrap">
              {SCREEN_LABELS[activeScreen]}
            </span>
          )}
        </button>
      </div>

      {/* Right Floating Profile, Budget & Utility Pill */}
      <div className="pointer-events-auto flex items-center gap-2 shrink-0">
        {gamepad.connected && (
          <span className="spatial-pill hidden lg:inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-full text-xs font-medium text-emerald-300">
            <Gamepad2 className="w-4 h-4" strokeWidth={1.8} />
            <span>Controller</span>
          </span>
        )}

        {!isCompact && activeScreen !== 'home' && (
          <nav
            className="spatial-glass hidden xl:flex items-center gap-1 rounded-full px-2 min-h-[44px]"
            aria-label="Quick entry"
          >
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onNavigate('garage');
              }}
              onMouseEnter={() => soundEngine.playHover()}
              className="min-h-[38px] px-3 rounded-full text-xs font-medium text-[var(--sp-ink-muted)] hover:text-[var(--sp-ink)] hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap"
            >
              #{selectedCar.number} {selectedCar.name}
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onNavigate('tracks');
              }}
              onMouseEnter={() => soundEngine.playHover()}
              className="min-h-[38px] px-3 rounded-full text-xs font-medium text-[var(--sp-ink-muted)] hover:text-[var(--sp-ink)] hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap"
            >
              {selectedTrack.name}
            </button>
          </nav>
        )}

        <div className="spatial-glass flex items-center gap-1 rounded-full p-1">
          <div
            className="flex items-center min-h-[36px] px-3.5 rounded-full text-sm font-semibold tabular-nums text-[var(--sp-ink)] whitespace-nowrap"
            title="Team budget"
          >
            <AnimatedNumber value={credits} prefix="Rs " />
          </div>

          {!isCompact && (
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onNavigate('settings');
              }}
              onMouseEnter={() => soundEngine.playHover()}
              className="spatial-interactive flex items-center gap-2 min-h-[36px] px-3 rounded-full bg-white/8 hover:bg-white/15 text-sm font-medium text-[var(--sp-ink)] cursor-pointer whitespace-nowrap"
              title="Driver profile and settings"
            >
              <span className="w-6 h-6 rounded-full bg-[var(--sp-accent)]/20 text-[var(--sp-accent)] flex items-center justify-center">
                <User className="w-3.5 h-3.5" strokeWidth={2} />
              </span>
              <span>{driverName}</span>
              <span className="text-xs text-[var(--sp-ink-muted)] tabular-nums">
                Lv {driverLevel}
              </span>
            </button>
          )}

          {(isCompact || isTouchDevice) && (canFs || isIosHintEligible) && (
            <button
              type="button"
              data-testid="menu-fullscreen-btn"
              onClick={handleFullscreenClick}
              className="spatial-interactive flex items-center justify-center min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] rounded-full text-[var(--sp-ink-muted)] hover:text-[var(--sp-ink)] hover:bg-white/10 cursor-pointer"
              title={canFs ? (isFs ? 'Exit fullscreen' : 'Fullscreen') : 'Add to Home Screen for fullscreen'}
              aria-label={isFs ? 'Exit fullscreen' : 'Fullscreen'}
            >
              {isFs ? (
                <Minimize2 className="w-4 h-4" strokeWidth={1.8} />
              ) : (
                <Maximize2 className="w-4 h-4" strokeWidth={1.8} />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              onToggleMute();
            }}
            onMouseEnter={() => soundEngine.playHover()}
            className="spatial-interactive flex items-center justify-center min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] rounded-full text-[var(--sp-ink-muted)] hover:text-[var(--sp-ink)] hover:bg-white/10 cursor-pointer"
            title={isMuted ? 'Unmute audio' : 'Mute audio'}
            aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
          >
            {isMuted ? (
              <VolumeX className="w-4 h-4 text-rose-400" strokeWidth={1.8} />
            ) : (
              <Volume2 className="w-4 h-4" strokeWidth={1.8} />
            )}
          </button>
        </div>
      </div>

      {showIosHint && isIosHintEligible && (
        <div
          data-testid="ios-fullscreen-hint"
          className="spatial-glass pointer-events-auto absolute right-4 top-full mt-2 px-4 py-2 rounded-full text-[var(--sp-ink)] text-sm z-30"
        >
          Add to Home Screen for fullscreen
        </div>
      )}
    </header>
  );
};
