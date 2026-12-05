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
      onLostPointerCapture={handleUp}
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
      {/* Left thumb zone: steering */}
      <div className="pointer-events-auto flex items-end gap-2 sm:gap-3">
        <TouchHoldPad
          ariaLabel="Steer left"
          onActiveChange={(active) => {
            touchStateRef.current.steerLeft = active;
          }}
          className="w-[clamp(58px,10vw,82px)] h-[clamp(58px,10vw,82px)] rounded-full bg-[#101218]/75 border-white/[0.20] text-[#F4F5F7] shadow-[0_8px_24px_rgba(0,0,0,0.35)] backdrop-blur-sm"
          activeClassName="w-[clamp(58px,10vw,82px)] h-[clamp(58px,10vw,82px)] rounded-full bg-[#E10600]/95 border-white text-white shadow-[0_8px_28px_rgba(225,6,0,0.45)] scale-[0.94]"
        >
          <ChevronLeft className="w-9 h-9 sm:w-10 sm:h-10" strokeWidth={2.2} />
        </TouchHoldPad>

        <TouchHoldPad
          ariaLabel="Steer right"
          onActiveChange={(active) => {
            touchStateRef.current.steerRight = active;
          }}
          className="w-[clamp(58px,10vw,82px)] h-[clamp(58px,10vw,82px)] rounded-full bg-[#101218]/75 border-white/[0.20] text-[#F4F5F7] shadow-[0_8px_24px_rgba(0,0,0,0.35)] backdrop-blur-sm"
          activeClassName="w-[clamp(58px,10vw,82px)] h-[clamp(58px,10vw,82px)] rounded-full bg-[#E10600]/95 border-white text-white shadow-[0_8px_28px_rgba(225,6,0,0.45)] scale-[0.94]"
        >
          <ChevronRight className="w-9 h-9 sm:w-10 sm:h-10" strokeWidth={2.2} />
        </TouchHoldPad>
      </div>

      {/* Right thumb zone: pit/DRS, brake and accelerator */}
      <div className="pointer-events-auto flex flex-col items-end gap-1.5 sm:gap-2">
        <div className="flex items-center gap-2">
          {canQuickPit && (
            <button
              type="button"
              onClick={() => {
                soundEngine.unlock();
                soundEngine.playClick();
                onQuickPit();
              }}
              className="touch-control h-[clamp(38px,6vh,46px)] px-3 rounded-full bg-[#FACC15]/95 text-[#0A0B0E] font-display text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5 border border-white/50 shadow-lg"
            >
              <Wrench className="w-4 h-4" strokeWidth={2} />
              <span>PIT</span>
            </button>
          )}

          <TouchHoldPad
            ariaLabel="Nitro and DRS boost"
            onActiveChange={(active) => {
              touchStateRef.current.drs = active;
            }}
            className={`h-[clamp(38px,6vh,46px)] px-3 rounded-full font-mono-tech text-[11px] font-semibold gap-1.5 backdrop-blur-sm ${
              drsActive
                ? 'bg-emerald-500/25 border-emerald-400 text-emerald-300'
                : 'bg-[#101218]/75 border-white/[0.20] text-[#A1A7B3]'
            }`}
            activeClassName="h-[clamp(38px,6vh,46px)] px-3 rounded-full bg-emerald-500 border-white text-[#0A0B0E] font-mono-tech text-[11px] font-bold gap-1.5 scale-[0.96]"
          >
            <Flame className="w-4 h-4" strokeWidth={2} />
            <span>NITRO</span>
          </TouchHoldPad>
        </div>

        <div className="flex items-end gap-2 sm:gap-3">
          <TouchHoldPad
            ariaLabel="Brake and reverse"
            onActiveChange={(active) => {
              touchStateRef.current.brake = active;
            }}
            className="w-[clamp(62px,11vw,88px)] h-[clamp(62px,12vh,92px)] rounded-[28px] bg-[#101218]/82 border-white/[0.20] text-[#F4F5F7] font-mono-tech text-[10px] font-semibold shadow-[0_10px_28px_rgba(0,0,0,0.38)] backdrop-blur-sm"
            activeClassName="w-[clamp(62px,11vw,88px)] h-[clamp(62px,12vh,92px)] rounded-[28px] bg-amber-500/95 border-white text-[#0A0B0E] font-mono-tech text-[10px] font-bold scale-[0.96]"
          >
            <span>BRAKE</span>
          </TouchHoldPad>

          <TouchHoldPad
            ariaLabel="Accelerator"
            onActiveChange={(active) => {
              touchStateRef.current.throttle = active;
            }}
            className="w-[clamp(70px,12vw,96px)] h-[clamp(92px,18vh,132px)] rounded-[34px] bg-[#E10600]/86 border-white/30 text-white font-mono-tech text-[11px] font-bold shadow-[0_12px_32px_rgba(225,6,0,0.28)] backdrop-blur-sm"
            activeClassName="w-[clamp(70px,12vw,96px)] h-[clamp(92px,18vh,132px)] rounded-[34px] bg-[#ff2118]/95 border-white text-white font-mono-tech text-[11px] font-bold scale-[0.96] shadow-[0_12px_38px_rgba(255,33,24,0.48)]"
          >
            <span>THROTTLE</span>
          </TouchHoldPad>
        </div>
      </div>
    </>
  );
};
