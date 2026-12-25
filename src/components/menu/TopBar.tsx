import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Car,
  Coins,
  Gamepad2,
  MapPin,
  Maximize2,
  Minimize2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { CircuitTrack, FormulaCar, MenuScreen } from '../../types/game';
import { soundEngine } from '../../audio/soundEngine';
import { useConnectedGamepad } from '../../input/gamepad';
import { AnimatedNumber, Chip } from '../ui';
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

const SCREEN_TITLES: Record<MenuScreen, string> = {
  home: 'Paddock',
  story: 'Campaign',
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

  const initials = (driverName || 'DR').trim().slice(0, 2).toUpperCase();

  return (
    <header
      className={`relative z-20 flex items-center justify-between gap-2 shrink-0 border-b border-white/[0.08] bg-[linear-gradient(180deg,rgba(8,10,16,0.88)_0%,rgba(8,10,16,0.52)_100%)] backdrop-blur-xl ${
        isCompact ? 'px-2.5 py-1.5' : 'px-4 sm:px-7 md:px-10 py-3'
      }`}
    >
      {/* Subtle bottom glowing accent hairline */}
      <span
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[1px] bg-[linear-gradient(90deg,#ff1e1e_0%,#ff7a1a_22%,rgba(34,211,238,0.28)_60%,transparent_100%)] opacity-80"
        aria-hidden="true"
      />

      <div className="flex items-center gap-2.5 sm:gap-4 min-w-0">
        {activeScreen !== 'home' && (
          <button
            type="button"
            data-gamepad-back="true"
            onClick={() => {
              soundEngine.playClick();
              onNavigate('home');
            }}
            onMouseEnter={() => soundEngine.playHover()}
            className={`flex items-center gap-1.5 px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-xs font-display font-semibold text-[#d2d9e6] hover:text-white transition-all cursor-pointer shrink-0 active:scale-[0.97] ${
              isCompact ? 'min-h-[42px] min-w-[44px]' : 'h-9'
            }`}
          >
            <ArrowLeft className="w-4 h-4" strokeWidth={1.8} />
            <span className="hidden sm:inline">Back</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            soundEngine.playClick();
            onNavigate('home');
          }}
          className="group flex items-center gap-2.5 sm:gap-3 text-left cursor-pointer min-w-0"
        >
          <span className="inline-block w-1.5 h-6 -skew-x-12 rounded-[1px] bg-[linear-gradient(180deg,#ff8b1f_0%,#ff1e1e_100%)] shadow-[0_0_12px_rgba(255,52,20,0.65)] shrink-0" />
          <div className="min-w-0">
            <span
              className={`block font-hero italic font-black tracking-[0.04em] uppercase text-white leading-none truncate group-hover:text-[#ffbe85] transition-colors ${
                isCompact ? 'text-[clamp(0.72rem,2.2vw,1.0rem)]' : 'text-sm sm:text-base'
              }`}
            >
              Indus Velocity
            </span>
            {!isCompact && (
              <span className="block text-[9px] font-display font-semibold tracking-[0.26em] uppercase text-[#7e8aa3] mt-0.5">
                Formula Championship
              </span>
            )}
          </div>
        </button>

        {activeScreen !== 'home' && (
          <Chip tone="accent" dot className="hidden sm:inline-flex">
            {SCREEN_TITLES[activeScreen]}
          </Chip>
        )}
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
        {gamepad.connected && (
          <Chip tone="emerald" icon={<Gamepad2 className="w-3.5 h-3.5" />} className="hidden md:inline-flex">
            Pad Ready
          </Chip>
        )}

        {!isCompact && (
          <>
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onNavigate('garage');
              }}
              onMouseEnter={() => soundEngine.playHover()}
              className="hidden xl:flex items-center gap-2 h-9 px-3 rounded-lg bg-white/[0.045] hover:bg-white/[0.1] border border-white/10 text-xs text-[#c7d0e0] hover:text-white transition-all cursor-pointer"
            >
              <Car className="w-3.5 h-3.5 text-[#ff5b24]" strokeWidth={1.8} />
              <span className="font-display font-semibold">{selectedCar.name}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onNavigate('tracks');
              }}
              onMouseEnter={() => soundEngine.playHover()}
              className="hidden xl:flex items-center gap-2 h-9 px-3 rounded-lg bg-white/[0.045] hover:bg-white/[0.1] border border-white/10 text-xs text-[#c7d0e0] hover:text-white transition-all cursor-pointer"
            >
              <MapPin className="w-3.5 h-3.5 text-[#22d3ee]" strokeWidth={1.8} />
              <span className="font-display font-semibold">{selectedTrack.name}</span>
            </button>
          </>
        )}

        {/* Credits pill with animated gold counter */}
        <div
          className={`flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 rounded-lg bg-[linear-gradient(135deg,rgba(245,185,66,0.14),rgba(16,18,24,0.85))] border border-[#f5b942]/38 shadow-[0_0_16px_rgba(245,185,66,0.12)] ${
            isCompact ? 'h-9' : 'h-9'
          }`}
          title="Team budget for unlocking and upgrading cars"
        >
          <Coins className="w-3.5 sm:w-4 h-3.5 sm:h-4 text-[#f7c857]" strokeWidth={1.8} />
          <AnimatedNumber
            value={credits}
            prefix="Rs "
            className="font-mono-tech text-[11px] sm:text-xs font-bold text-[#ffe29b]"
          />
        </div>

        {/* Driver pill with avatar monogram & level */}
        {!isCompact && (
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              onNavigate('settings');
            }}
            onMouseEnter={() => soundEngine.playHover()}
            className="hidden sm:flex items-center gap-2 h-9 pl-1.5 pr-3 rounded-lg bg-white/[0.05] hover:bg-white/[0.11] border border-white/12 transition-all cursor-pointer"
            title="Driver profile & name"
          >
            <span className="w-6 h-6 rounded-md bg-[linear-gradient(135deg,#ff1e1e_0%,#ff781f_100%)] text-[10px] font-hero font-black text-white flex items-center justify-center shadow-[0_0_10px_rgba(255,58,24,0.45)]">
              {initials}
            </span>
            <span className="font-display text-xs font-bold text-white max-w-[110px] truncate">
              {driverName}
            </span>
            <span className="text-[10px] font-mono-tech font-bold px-1.5 py-0.5 rounded bg-[#22d3ee]/16 text-[#7eeeff] border border-[#22d3ee]/30">
              L{driverLevel}
            </span>
          </button>
        )}

        {(isCompact || isTouchDevice) && (canFs || isIosHintEligible) && (
          <button
            type="button"
            data-testid="menu-fullscreen-btn"
            onClick={handleFullscreenClick}
            className="flex items-center justify-center min-w-[42px] h-[42px] px-2 rounded-lg bg-white/[0.05] hover:bg-white/[0.12] border border-white/12 text-[#cbd5e1] hover:text-white transition-colors cursor-pointer"
            title={canFs ? (isFs ? 'Exit fullscreen' : 'Fullscreen') : 'Add to Home Screen for fullscreen'}
            aria-label={isFs ? 'Exit fullscreen' : 'Fullscreen'}
          >
            {isFs ? <Minimize2 className="w-4 h-4" strokeWidth={1.7} /> : <Maximize2 className="w-4 h-4" strokeWidth={1.7} />}
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            soundEngine.playClick();
            onToggleMute();
          }}
          className={`flex items-center justify-center rounded-lg bg-white/[0.05] hover:bg-white/[0.12] border border-white/12 text-[#cbd5e1] hover:text-white transition-all cursor-pointer ${
            isCompact ? 'w-[42px] h-[42px]' : 'w-9 h-9'
          }`}
          title={isMuted ? 'Unmute audio' : 'Mute audio'}
          aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
        >
          {isMuted ? (
            <VolumeX className="w-4 h-4 text-[#ff4026]" strokeWidth={1.8} />
          ) : (
            <Volume2 className="w-4 h-4" strokeWidth={1.8} />
          )}
        </button>
      </div>

      {showIosHint && isIosHintEligible && (
        <div
          data-testid="ios-fullscreen-hint"
          className="absolute right-3 top-full mt-1.5 px-3 py-1.5 rounded-lg bg-[#141925] border border-white/15 text-[11px] text-[#e5e7eb] shadow-xl z-30"
        >
          Add to Home Screen for fullscreen
        </div>
      )}
    </header>
  );
};
