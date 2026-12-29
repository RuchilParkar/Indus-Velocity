import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Gamepad2,
  Maximize2,
  Minimize2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { CircuitTrack, FormulaCar, MenuScreen } from '../../types/game';
import { soundEngine } from '../../audio/soundEngine';
import { useConnectedGamepad } from '../../input/gamepad';
import { AnimatedNumber, triggerPosterCameraShake } from '../ui';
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
      className={`relative z-30 flex items-center justify-between gap-2 sm:gap-4 shrink-0 bg-[#0b0c10] border-b border-white/12 ${
        isCompact ? 'px-3 h-14' : 'px-8 lg:px-12 h-16'
      }`}
    >
      {/* Left: Brand + context title */}
      <div className="flex items-center gap-3 sm:gap-4 min-w-0">
        {activeScreen !== 'home' && (
          <button
            type="button"
            data-gamepad-back="true"
            onClick={() => {
              soundEngine.playBack();
              triggerPosterCameraShake(0.6);
              onNavigate('home');
            }}
            onMouseEnter={() => soundEngine.playHover()}
            className="min-h-[44px] min-w-[44px] px-3 bg-[#14161d] hover:bg-[#1e222d] text-[#f2efe9] border border-white/15 font-body font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4 text-[#c4c9d4]" strokeWidth={1.75} />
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
          className="group flex items-center gap-2.5 min-h-[44px] text-left cursor-pointer min-w-0"
        >
          <span
            className="w-2 h-6 shrink-0"
            style={{ backgroundColor: 'var(--mp-hero)' }}
            aria-hidden="true"
          />
          <span
            className={`font-poster font-black tracking-tight uppercase text-[#f2efe9] leading-none truncate group-hover:text-[#ffe600] transition-colors ${
              isCompact ? 'text-2xl' : 'text-3xl'
            }`}
          >
            INDUS <span className="text-[#ffe600]">VELOCITY</span>
          </span>
        </button>

        {!isCompact && (
          <span className="hidden md:inline-flex items-center pl-4 border-l border-white/12 font-body text-sm font-medium text-[#c4c9d4] whitespace-nowrap">
            {SCREEN_LABELS[activeScreen]}
          </span>
        )}
      </div>

      {/* Right: Quiet text navigation & budget/audio utilities */}
      <div className="flex items-center gap-1.5 sm:gap-4 shrink-0">
        {gamepad.connected && (
          <span className="hidden lg:inline-flex items-center gap-1.5 text-sm font-medium text-[#16c765]">
            <Gamepad2 className="w-4 h-4" strokeWidth={1.75} />
            <span>Controller</span>
          </span>
        )}

        {!isCompact && (
          <nav className="hidden xl:flex items-center gap-1" aria-label="Quick entry">
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onNavigate('garage');
              }}
              onMouseEnter={() => soundEngine.playHover()}
              className="min-h-[44px] px-3 text-sm font-medium text-[#c4c9d4] hover:text-[#f2efe9] transition-colors cursor-pointer whitespace-nowrap"
            >
              #{selectedCar.number} {selectedCar.name}
            </button>
            <span className="text-white/20" aria-hidden="true">
              ·
            </span>
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onNavigate('tracks');
              }}
              onMouseEnter={() => soundEngine.playHover()}
              className="min-h-[44px] px-3 text-sm font-medium text-[#c4c9d4] hover:text-[#f2efe9] transition-colors cursor-pointer whitespace-nowrap"
            >
              {selectedTrack.name}
            </button>
          </nav>
        )}

        {/* Team Budget */}
        <div
          className="flex items-center min-h-[44px] px-3 bg-[#14161d] border border-white/15 font-mono-tech text-sm font-bold text-[#ffe600] whitespace-nowrap"
          title="Team budget"
        >
          <AnimatedNumber value={credits} prefix="Rs " />
        </div>

        {/* Driver Callsign */}
        {!isCompact && (
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              onNavigate('settings');
            }}
            onMouseEnter={() => soundEngine.playHover()}
            className="hidden sm:flex items-center gap-2 min-h-[44px] px-3 text-sm font-medium text-[#f2efe9] hover:text-[#ffe600] transition-colors cursor-pointer whitespace-nowrap"
            title="Driver profile and settings"
          >
            <span>{driverName}</span>
            <span className="font-mono-tech text-xs text-[#c4c9d4]">Lv {driverLevel}</span>
          </button>
        )}

        {(isCompact || isTouchDevice) && (canFs || isIosHintEligible) && (
          <button
            type="button"
            data-testid="menu-fullscreen-btn"
            onClick={handleFullscreenClick}
            className="flex items-center justify-center min-w-[44px] min-h-[44px] text-[#c4c9d4] hover:text-[#f2efe9] hover:bg-[#14161d] transition-colors cursor-pointer"
            title={canFs ? (isFs ? 'Exit fullscreen' : 'Fullscreen') : 'Add to Home Screen for fullscreen'}
            aria-label={isFs ? 'Exit fullscreen' : 'Fullscreen'}
          >
            {isFs ? (
              <Minimize2 className="w-4 h-4" strokeWidth={1.75} />
            ) : (
              <Maximize2 className="w-4 h-4" strokeWidth={1.75} />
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
          className="flex items-center justify-center min-w-[44px] min-h-[44px] text-[#c4c9d4] hover:text-[#f2efe9] hover:bg-[#14161d] transition-colors cursor-pointer"
          title={isMuted ? 'Unmute audio' : 'Mute audio'}
          aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
        >
          {isMuted ? (
            <VolumeX className="w-4 h-4 text-[#ff1f1f]" strokeWidth={1.75} />
          ) : (
            <Volume2 className="w-4 h-4" strokeWidth={1.75} />
          )}
        </button>
      </div>

      {showIosHint && isIosHintEligible && (
        <div
          data-testid="ios-fullscreen-hint"
          className="absolute right-4 top-full mt-2 px-3 py-2 bg-[#14161d] text-[#f2efe9] border border-white/20 text-sm z-30"
        >
          Add to Home Screen for fullscreen
        </div>
      )}
    </header>
  );
};
