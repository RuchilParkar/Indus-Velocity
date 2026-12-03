import React from 'react';
import { ArrowLeft, Car, Coins, Gamepad2, MapPin, User, Volume2, VolumeX } from 'lucide-react';
import { CircuitTrack, FormulaCar, MenuScreen } from '../../types/game';
import { soundEngine } from '../../audio/soundEngine';
import { useConnectedGamepad } from '../../input/gamepad';

interface TopBarProps {
  activeScreen: MenuScreen;
  driverName: string;
  selectedCar: FormulaCar;
  selectedTrack: CircuitTrack;
  credits: number;
  isMuted: boolean;
  onNavigate: (screen: MenuScreen) => void;
  onToggleMute: () => void;
}

const SCREEN_TITLES: Record<MenuScreen, string> = {
  home: 'Paddock',
  story: 'Story mode',
  play: 'Race setup',
  garage: 'Garage',
  tracks: 'Track selection',
  settings: 'Settings',
};

export const TopBar: React.FC<TopBarProps> = ({
  activeScreen,
  driverName,
  selectedCar,
  selectedTrack,
  credits,
  isMuted,
  onNavigate,
  onToggleMute,
}) => {
  const gamepad = useConnectedGamepad();

  return (
    <header className="relative z-10 flex items-center justify-between gap-2 px-3 sm:px-6 md:px-8 py-2.5 sm:py-4 border-b border-white/[0.07] bg-[#0A0B0E]/85">
      <div className="flex items-center gap-2 sm:gap-4 min-w-0">
        {activeScreen !== 'home' && (
          <button
            type="button"
            data-gamepad-back="true"
            onClick={() => {
              soundEngine.playClick();
              onNavigate('home');
            }}
            onMouseEnter={() => soundEngine.playHover()}
            className="flex items-center gap-1.5 sm:gap-2 h-8 sm:h-9 px-2.5 sm:px-3 rounded-md bg-[#14171E] hover:bg-[#1C2029] border border-white/[0.08] text-xs font-medium text-[#A1A7B3] hover:text-[#F4F5F7] transition-colors cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" strokeWidth={1.5} />
            <span className="hidden xs:inline sm:inline">Back</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            soundEngine.playClick();
            onNavigate('home');
          }}
          className="flex items-center gap-2 sm:gap-3 text-left cursor-pointer min-w-0"
        >
          <span className="inline-block w-0.5 h-5 bg-[#E10600] shrink-0" />
          <span className="font-display text-base sm:text-xl font-semibold tracking-tight text-[#F4F5F7] truncate">
            Indus Velocity
          </span>
          {activeScreen !== 'home' && (
            <span className="hidden sm:inline text-xs text-[#8E95A3] border-l border-white/[0.08] pl-3">
              {SCREEN_TITLES[activeScreen]}
            </span>
          )}
        </button>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {gamepad.connected && (
          <div
            className="hidden md:flex items-center gap-1.5 h-9 px-3 rounded-md bg-[#17211A] border border-emerald-500/30 text-xs font-medium text-emerald-400"
            title={`Connected controller: ${gamepad.name}`}
          >
            <Gamepad2 className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>Controller</span>
          </div>
        )}

        <button
          type="button"
          onClick={() => {
            soundEngine.playClick();
            onNavigate('settings');
          }}
          onMouseEnter={() => soundEngine.playHover()}
          className="hidden sm:flex items-center gap-2 h-9 px-3 rounded-md bg-[#14171E] hover:bg-[#1C2029] border border-white/[0.07] text-xs text-[#A1A7B3] hover:text-[#F4F5F7] transition-colors cursor-pointer"
          title="Driver profile & name"
        >
          <User className="w-3.5 h-3.5 text-[#E10600]" strokeWidth={1.5} />
          <span className="font-medium text-[#F4F5F7]">{driverName}</span>
        </button>

        <div
          className="flex items-center gap-1.5 sm:gap-2 h-8 sm:h-9 px-2.5 sm:px-3 rounded-md bg-[#14171E] border border-white/[0.07]"
          title="Team budget for unlocking and upgrading cars"
        >
          <Coins className="w-3.5 sm:w-4 h-3.5 sm:h-4 text-[#8E95A3]" strokeWidth={1.5} />
          <span className="font-mono-tech text-[11px] sm:text-xs font-medium text-[#F4F5F7]">
            Rs {credits.toLocaleString()}
          </span>
        </div>

        <button
          type="button"
          onClick={() => {
            soundEngine.playClick();
            onNavigate('garage');
          }}
          onMouseEnter={() => soundEngine.playHover()}
          className="hidden lg:flex items-center gap-2 h-9 px-3 rounded-md bg-[#14171E] hover:bg-[#1C2029] border border-white/[0.07] text-xs text-[#A1A7B3] hover:text-[#F4F5F7] transition-colors cursor-pointer"
        >
          <Car className="w-4 h-4 text-[#8E95A3]" strokeWidth={1.5} />
          <span className="font-medium text-[#F4F5F7]">{selectedCar.name}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            soundEngine.playClick();
            onNavigate('tracks');
          }}
          onMouseEnter={() => soundEngine.playHover()}
          className="hidden lg:flex items-center gap-2 h-9 px-3 rounded-md bg-[#14171E] hover:bg-[#1C2029] border border-white/[0.07] text-xs text-[#A1A7B3] hover:text-[#F4F5F7] transition-colors cursor-pointer"
        >
          <MapPin className="w-4 h-4 text-[#8E95A3]" strokeWidth={1.5} />
          <span className="font-medium text-[#F4F5F7]">{selectedTrack.name}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            soundEngine.playClick();
            onToggleMute();
          }}
          className="flex items-center justify-center w-9 h-9 rounded-md bg-[#14171E] hover:bg-[#1C2029] border border-white/[0.07] text-[#A1A7B3] hover:text-[#F4F5F7] transition-colors cursor-pointer"
          title={isMuted ? 'Unmute audio' : 'Mute audio'}
          aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
        >
          {isMuted ? (
            <VolumeX className="w-4 h-4 text-[#E10600]" strokeWidth={1.5} />
          ) : (
            <Volume2 className="w-4 h-4" strokeWidth={1.5} />
          )}
        </button>
      </div>
    </header>
  );
};
