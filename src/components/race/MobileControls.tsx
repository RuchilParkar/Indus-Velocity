import React, { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Flame, Wrench } from 'lucide-react';
import { soundEngine } from '../../audio/soundEngine';

export interface TouchDriveState {
  throttle: boolean;
  brake: boolean;
  steerLeft: boolean;
  steerRight: boolean;
  drs: boolean;
}

interface MobileControlsProps {
  touchStateRef: React.MutableRefObject<TouchDriveState>;
  canQuickPit: boolean;
  drsActive: boolean;
  onQuickPit: () => void;
}

interface TouchHoldPadProps {
  ariaLabel: string;
  onActiveChange: (active: boolean) => void;
  className: string;
  activeClassName: string;
  children: React.ReactNode;
}

const TouchHoldPad: React.FC<TouchHoldPadProps> = ({
  ariaLabel,
  onActiveChange,
  className,
  activeClassName,
  children,
}) => {
  const activeIdsRef = useRef<Set<number>>(new Set());
  const [pressed, setPressed] = useState(false);

  const handleDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    soundEngine.unlock();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unsupported
    }
    activeIdsRef.current.add(e.pointerId);
    if (!pressed) {
      setPressed(true);
      onActiveChange(true);
    }
  };

  const handleUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    activeIdsRef.current.delete(e.pointerId);
    if (activeIdsRef.current.size === 0) {
      setPressed(false);
      onActiveChange(false);
    }
  };

  return (
    <button
      type="button"
      aria-label={ariaLabel}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={handleDown}
      onPointerUp={handleUp}
      onPointerCancel={handleUp}
      className={`touch-control flex items-center justify-center rounded-xl border transition-colors ${
        pressed ? activeClassName : className
      }`}
    >
      {children}
    </button>
  );
};

export const MobileControls: React.FC<MobileControlsProps> = ({
  touchStateRef,
  canQuickPit,
  drsActive,
  onQuickPit,
}) => {
  return (
    <>
      {/* Left Hand: Left / Right Steering Pads */}
      <div className="pointer-events-auto flex items-end gap-2.5 sm:gap-3">
        <TouchHoldPad
          ariaLabel="Steer left"
          onActiveChange={(active) => {
            touchStateRef.current.steerLeft = active;
          }}
          className="w-16 h-16 sm:w-20 sm:h-20 bg-[#101218]/80 border-white/[0.15] text-[#F4F5F7]"
          activeClassName="bg-[#E10600] border-[#F4F5F7] text-white"
        >
          <ChevronLeft className="w-8 h-8 sm:w-9 sm:h-9" strokeWidth={2} />
        </TouchHoldPad>

        <TouchHoldPad
          ariaLabel="Steer right"
          onActiveChange={(active) => {
            touchStateRef.current.steerRight = active;
          }}
          className="w-16 h-16 sm:w-20 sm:h-20 bg-[#101218]/80 border-white/[0.15] text-[#F4F5F7]"
          activeClassName="bg-[#E10600] border-[#F4F5F7] text-white"
        >
          <ChevronRight className="w-8 h-8 sm:w-9 sm:h-9" strokeWidth={2} />
        </TouchHoldPad>
      </div>

      {/* Right Hand: DRS + Optional Pit Trigger + Brake & Tall Gas Pedal */}
      <div className="pointer-events-auto flex flex-col items-end gap-2">
        <div className="flex items-center gap-2">
          {canQuickPit && (
            <button
              type="button"
              onClick={() => {
                soundEngine.unlock();
                soundEngine.playClick();
                onQuickPit();
              }}
              className="touch-control h-10 px-3.5 rounded-lg bg-[#FACC15] text-[#0A0B0E] font-display text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 border border-white/40"
            >
              <Wrench className="w-3.5 h-3.5" strokeWidth={2} />
              <span>Pit Now</span>
            </button>
          )}

          <TouchHoldPad
            ariaLabel="DRS boost"
            onActiveChange={(active) => {
              touchStateRef.current.drs = active;
            }}
            className={`h-10 px-3.5 font-mono-tech text-xs font-semibold gap-1.5 ${
              drsActive
                ? 'bg-emerald-500/25 border-emerald-400 text-emerald-300'
                : 'bg-[#101218]/80 border-white/[0.15] text-[#A1A7B3]'
            }`}
            activeClassName="bg-emerald-500 border-white text-[#0A0B0E] font-mono-tech text-xs font-bold gap-1.5"
          >
            <Flame className="w-3.5 h-3.5" strokeWidth={2} />
            <span>DRS</span>
          </TouchHoldPad>
        </div>

        <div className="flex items-end gap-2.5 sm:gap-3">
          <TouchHoldPad
            ariaLabel="Brake and reverse"
            onActiveChange={(active) => {
              touchStateRef.current.brake = active;
            }}
            className="w-16 h-16 sm:w-18 sm:h-18 bg-[#101218]/85 border-white/[0.16] text-[#F4F5F7] font-mono-tech text-xs font-semibold"
            activeClassName="bg-amber-500 border-white text-[#0A0B0E] font-mono-tech text-xs font-bold"
          >
            <span>BRAKE</span>
          </TouchHoldPad>

          <TouchHoldPad
            ariaLabel="Throttle"
            onActiveChange={(active) => {
              touchStateRef.current.throttle = active;
            }}
            className="w-18 h-24 sm:w-20 sm:h-28 bg-[#E10600]/85 border-white/25 text-white font-mono-tech text-xs font-bold"
            activeClassName="bg-[#ff1b14] border-white text-white font-mono-tech text-xs font-bold"
          >
            <span>GAS</span>
          </TouchHoldPad>
        </div>
      </div>
    </>
  );
};
