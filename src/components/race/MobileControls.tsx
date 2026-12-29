import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Compass, Flame, Wrench } from 'lucide-react';
import { soundEngine } from '../../audio/soundEngine';
import { CameraMode, TouchControlSize, TouchSteeringMode } from '../../types/game';

export interface TouchDriveState {
  throttle: boolean;
  brake: boolean;
  steerLeft: boolean;
  steerRight: boolean;
  steerAnalog: number; // -1 (right) .. +1 (left)
  drs: boolean;
  gearUp?: boolean;
  gearDown?: boolean;
}

interface MobileControlsProps {
  touchStateRef: React.MutableRefObject<TouchDriveState>;
  steeringMode: TouchSteeringMode;
  controlSize: TouchControlSize;
  controlOpacity: number; // 25..80 (%)
  leftHanded: boolean;
  haptics: boolean;
  canQuickPit: boolean;
  drsAvailable: boolean;
  drsActive: boolean;
  manualTransmission?: boolean;
  cameraMode?: CameraMode;
  onCycleCamera?: () => void;
  onLookBackChange?: (active: boolean) => void;
  onQuickPit: () => void;
}

const SIZE_SCALE: Record<TouchControlSize, number> = {
  S: 0.88,
  M: 1.0,
  L: 1.12,
};

function vibratePulse(enabled: boolean, ms: number) {
  if (!enabled) return;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
    }
  } catch {
    // Ignore vibration blocks
  }
}

interface TouchHoldPadProps {
  ariaLabel: string;
  idleOpacity: number;
  pressedOpacity: number;
  style?: React.CSSProperties;
  onActiveChange: (active: boolean) => void;
  onPressFeedback?: () => void;
  className: string;
  activeClassName: string;
  children: React.ReactNode;
}

const TouchHoldPad: React.FC<TouchHoldPadProps> = ({
  ariaLabel,
  idleOpacity,
  pressedOpacity,
  style,
  onActiveChange,
  onPressFeedback,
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
      onPressFeedback?.();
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
      style={{
        opacity: pressed ? pressedOpacity : idleOpacity,
        ...style,
      }}
      className={`touch-control flex items-center justify-center border transition-[transform,opacity,background-color,border-color,box-shadow] duration-75 ${
        pressed ? activeClassName : className
      }`}
    >
      {children}
    </button>
  );
};

interface SlideSteerPadProps {
  idleOpacity: number;
  pressedOpacity: number;
  sizeScale: number;
  onSteerChange: (val: number) => void;
}

const SlideSteerPad: React.FC<SlideSteerPadProps> = ({
  idleOpacity,
  pressedOpacity,
  sizeScale,
  onSteerChange,
}) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const activePointerId = useRef<number | null>(null);
  const [active, setActive] = useState(false);
  const [knobNorm, setKnobNorm] = useState(0); // -1 left .. +1 right visually

  const updateFromClientX = useCallback(
    (clientX: number) => {
      const el = trackRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const half = Math.max(20, rect.width / 2 - 26);
      const center = rect.left + rect.width / 2;
      const dxNorm = Math.max(-1, Math.min(1, (clientX - center) / half));
      setKnobNorm(dxNorm);
      // Screen right (+dxNorm) steers car right (-1 in RaceScene), left (-dxNorm) steers left (+1)
      onSteerChange(-dxNorm);
    },
    [onSteerChange]
  );

  const handleDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    soundEngine.unlock();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    activePointerId.current = e.pointerId;
    setActive(true);
    updateFromClientX(e.clientX);
  };

  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== e.pointerId) return;
    e.preventDefault();
    updateFromClientX(e.clientX);
  };

  const handleUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== e.pointerId) return;
    e.preventDefault();
    activePointerId.current = null;
    setActive(false);
    setKnobNorm(0);
    onSteerChange(0);
  };

  const trackWidthPx = `clamp(138px, ${Math.round(23 * sizeScale)}vw, ${Math.round(220 * sizeScale)}px)`;
  const trackHeightPx = `clamp(68px, ${Math.round(16 * sizeScale)}vh, ${Math.round(92 * sizeScale)}px)`;

  return (
    <div
      ref={trackRef}
      role="slider"
      aria-label="Slide steering pad"
      aria-valuemin={-1}
      aria-valuemax={1}
      aria-valuenow={Number((-knobNorm).toFixed(2))}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={handleDown}
      onPointerMove={handleMove}
      onPointerUp={handleUp}
      onPointerCancel={handleUp}
      onLostPointerCapture={handleUp}
      style={{
        width: trackWidthPx,
        height: trackHeightPx,
        opacity: active ? pressedOpacity : idleOpacity,
      }}
      className="touch-control relative rounded-full bg-[#101218]/65 border border-white/25 backdrop-blur-md flex items-center justify-between px-3 shadow-[0_10px_28px_rgba(0,0,0,0.4)] transition-opacity"
    >
      <ChevronLeft className="w-5 h-5 text-white/55 shrink-0 pointer-events-none" strokeWidth={2} />
      <div
        className={`w-14 h-14 rounded-full border flex items-center justify-center pointer-events-none transition-transform duration-75 ${
          active
            ? 'bg-[#E10600]/90 border-white text-white shadow-[0_0_20px_rgba(225,6,0,0.5)]'
            : 'bg-white/20 border-white/50 text-white'
        }`}
        style={{
          transform: `translateX(${knobNorm * 42}%) scale(${active ? 1.06 : 1})`,
        }}
      >
        <div className="w-1.5 h-6 rounded-full bg-white/80" />
      </div>
      <ChevronRight className="w-5 h-5 text-white/55 shrink-0 pointer-events-none" strokeWidth={2} />
    </div>
  );
};

function getLandscapeTiltDeg(e: DeviceOrientationEvent): number | null {
  const beta = typeof e.beta === 'number' ? e.beta : null;
  const gamma = typeof e.gamma === 'number' ? e.gamma : null;
  if (beta === null && gamma === null) return null;

  const angle =
    typeof window !== 'undefined' && window.screen?.orientation
      ? window.screen.orientation.angle
      : typeof (window as unknown as { orientation?: number }).orientation === 'number'
        ? (window as unknown as { orientation?: number }).orientation!
        : 90;

  if (angle === 90) return beta ?? 0;
  if (angle === -90 || angle === 270) return -(beta ?? 0);
  return gamma ?? 0;
}

export const MobileControls: React.FC<MobileControlsProps> = ({
  touchStateRef,
  steeringMode,
  controlSize,
  controlOpacity,
  leftHanded,
  haptics,
  canQuickPit,
  drsAvailable,
  drsActive,
  manualTransmission = false,
  cameraMode = 'Chase',
  onCycleCamera,
  onLookBackChange,
  onQuickPit,
}) => {
  const idleOpacity = Math.min(0.85, Math.max(0.2, controlOpacity / 100));
  const pressedOpacity = Math.min(0.95, Math.max(0.75, idleOpacity + 0.35));
  const s = SIZE_SCALE[controlSize];

  const [tiltNorm, setTiltNorm] = useState(0); // +1 left .. -1 right
  const zeroTiltRef = useRef<number | null>(null);
  const rawTiltRef = useRef<number>(0);

  // Clear steering inputs cleanly whenever switching modes
  useEffect(() => {
    touchStateRef.current.steerLeft = false;
    touchStateRef.current.steerRight = false;
    touchStateRef.current.steerAnalog = 0;
  }, [steeringMode, touchStateRef]);

  // Listen to DeviceOrientation only in Tilt steering mode
  useEffect(() => {
    if (steeringMode !== 'Tilt') return;

    const handleOrientation = (e: DeviceOrientationEvent) => {
      const deg = getLandscapeTiltDeg(e);
      if (deg === null) return;
      rawTiltRef.current = deg;
      if (zeroTiltRef.current === null) {
        zeroTiltRef.current = deg;
      }
      const rel = deg - zeroTiltRef.current;
      const deadzone = 2.5;
      const maxTilt = 26;
      let val = 0;
      if (Math.abs(rel) > deadzone) {
        const sign = Math.sign(rel);
        val = sign * Math.min(1, (Math.abs(rel) - deadzone) / (maxTilt - deadzone));
      }
      // Tilting left (+rel or negative depending on axis? In landscape angle=90, tipping top left lowers beta -> negative rel!)
      const steer = Math.max(-1, Math.min(1, -val));
      touchStateRef.current.steerAnalog = steer;
      setTiltNorm(steer);
    };

    window.addEventListener('deviceorientation', handleOrientation);
    return () => {
      window.removeEventListener('deviceorientation', handleOrientation);
      touchStateRef.current.steerAnalog = 0;
    };
  }, [steeringMode, touchStateRef]);

  const handleCalibrateTilt = async () => {
    soundEngine.playClick();
    try {
      const devOri = window.DeviceOrientationEvent as unknown as {
        requestPermission?: () => Promise<'granted' | 'denied'>;
      };
      if (typeof devOri?.requestPermission === 'function') {
        await devOri.requestPermission();
      }
    } catch {
      // Ignore permission rejection if unsupported
    }
    zeroTiltRef.current = rawTiltRef.current;
    touchStateRef.current.steerAnalog = 0;
    setTiltNorm(0);
    vibratePulse(haptics, 12);
  };

  // Responsive dimensions clamped strictly so >=56px targets, full visibility at 360px height, and center 50% width stays free
  const arrowDim = `clamp(56px, ${(9.8 * s).toFixed(2)}vw, ${Math.round(110 * s)}px)`;
  const gasWidth = `clamp(62px, ${(10.0 * s).toFixed(2)}vw, ${Math.round(102 * s)}px)`;
  const gasHeight = `clamp(96px, ${(27.5 * s).toFixed(1)}vh, ${Math.round(160 * s)}px)`;
  const brakeWidth = `clamp(56px, ${(8.0 * s).toFixed(2)}vw, ${Math.round(82 * s)}px)`;
  const brakeHeight = `clamp(72px, ${(20.5 * s).toFixed(1)}vh, ${Math.round(110 * s)}px)`;
  const actionRound = `clamp(56px, ${(14.5 * s).toFixed(1)}vh, ${Math.round(72 * s)}px)`;

  const steeringCluster = (
    <div
      data-testid="touch-steering-cluster"
      className="pointer-events-auto flex items-end max-w-[24.5vw] shrink-0"
    >
      {steeringMode === 'Buttons' && (
        <div className="flex items-end gap-2 sm:gap-3">
          <TouchHoldPad
            ariaLabel="Steer left"
            idleOpacity={idleOpacity}
            pressedOpacity={pressedOpacity}
            style={{ width: arrowDim, height: arrowDim }}
            onActiveChange={(active) => {
              touchStateRef.current.steerLeft = active;
            }}
            className="rounded-2xl bg-[#101218]/65 border-white/25 text-[#F4F5F7] backdrop-blur-md shadow-[0_8px_22px_rgba(0,0,0,0.38)]"
            activeClassName="rounded-2xl bg-[#E10600]/85 border-white text-white scale-[0.95] shadow-[0_8px_26px_rgba(225,6,0,0.45)]"
          >
            <ChevronLeft className="w-9 h-9 sm:w-11 sm:h-11" strokeWidth={2.2} />
          </TouchHoldPad>

          <TouchHoldPad
            ariaLabel="Steer right"
            idleOpacity={idleOpacity}
            pressedOpacity={pressedOpacity}
            style={{ width: arrowDim, height: arrowDim }}
            onActiveChange={(active) => {
              touchStateRef.current.steerRight = active;
            }}
            className="rounded-2xl bg-[#101218]/65 border-white/25 text-[#F4F5F7] backdrop-blur-md shadow-[0_8px_22px_rgba(0,0,0,0.38)]"
            activeClassName="rounded-2xl bg-[#E10600]/85 border-white text-white scale-[0.95] shadow-[0_8px_26px_rgba(225,6,0,0.45)]"
          >
            <ChevronRight className="w-9 h-9 sm:w-11 sm:h-11" strokeWidth={2.2} />
          </TouchHoldPad>
        </div>
      )}

      {steeringMode === 'Slide' && (
        <SlideSteerPad
          idleOpacity={idleOpacity}
          pressedOpacity={pressedOpacity}
          sizeScale={s}
          onSteerChange={(v) => {
            touchStateRef.current.steerAnalog = v;
          }}
        />
      )}

      {steeringMode === 'Tilt' && (
        <div
          style={{ opacity: Math.min(0.9, idleOpacity + 0.12) }}
          className="flex flex-col items-start gap-2"
        >
          <div className="w-32 h-3 rounded-full bg-[#101218]/75 border border-white/25 overflow-hidden relative">
            <div
              className="absolute top-0 bottom-0 w-4 rounded-full bg-[#E10600] transition-transform duration-75"
              style={{
                left: 'calc(50% - 8px)',
                transform: `translateX(${-tiltNorm * 56}px)`,
              }}
            />
          </div>
          <button
            type="button"
            onClick={handleCalibrateTilt}
            className="touch-control min-h-[56px] px-4 rounded-2xl bg-[#101218]/75 border border-white/25 text-xs font-medium text-[#F4F5F7] flex items-center gap-2 backdrop-blur-md active:scale-95"
          >
            <Compass className="w-4 h-4 text-[#E10600]" strokeWidth={1.8} />
            <span>Calibrate tilt</span>
          </button>
        </div>
      )}
    </div>
  );

  const brakeButton = (
    <TouchHoldPad
      ariaLabel="Brake and reverse"
      idleOpacity={idleOpacity}
      pressedOpacity={pressedOpacity}
      style={{ width: brakeWidth, height: brakeHeight }}
      onActiveChange={(active) => {
        touchStateRef.current.brake = active;
      }}
      onPressFeedback={() => vibratePulse(haptics, 16)}
      className="rounded-2xl bg-[#101218]/70 border-white/25 text-[#F4F5F7] font-mono-tech text-[11px] font-semibold backdrop-blur-md shadow-[0_10px_26px_rgba(0,0,0,0.4)]"
      activeClassName="rounded-2xl bg-amber-500/90 border-white text-[#0A0B0E] font-mono-tech text-[11px] font-bold scale-[0.95]"
    >
      <span>BRAKE</span>
    </TouchHoldPad>
  );

  const gasButton = (
    <TouchHoldPad
      ariaLabel="Accelerator"
      idleOpacity={idleOpacity}
      pressedOpacity={pressedOpacity}
      style={{ width: gasWidth, height: gasHeight }}
      onActiveChange={(active) => {
        touchStateRef.current.throttle = active;
      }}
      className="rounded-2xl bg-[#E10600]/65 border-white/30 text-white font-mono-tech text-xs font-bold backdrop-blur-md shadow-[0_12px_30px_rgba(225,6,0,0.28)]"
      activeClassName="rounded-2xl bg-[#ff2319] border-white text-white font-mono-tech text-xs font-bold scale-[0.96] shadow-[0_12px_36px_rgba(255,35,25,0.48)]"
    >
      <span>GAS</span>
    </TouchHoldPad>
  );

  const pitButton = canQuickPit ? (
    <button
      type="button"
      aria-label="Enter pit box"
      onClick={() => {
        soundEngine.unlock();
        soundEngine.playClick();
        vibratePulse(haptics, 18);
        onQuickPit();
      }}
      style={{ width: actionRound, height: actionRound }}
      className="touch-control rounded-full bg-[#FACC15]/90 text-[#0A0B0E] font-display text-[11px] font-bold uppercase tracking-wider flex flex-col items-center justify-center gap-0.5 border-2 border-white ring-2 ring-[#FACC15]/80 animate-pulse shadow-[0_0_20px_rgba(250,204,21,0.55)]"
    >
      <Wrench className="w-4 h-4" strokeWidth={2.2} />
      <span>PIT</span>
    </button>
  ) : null;

  const drsButton = (
    <TouchHoldPad
      ariaLabel="DRS boost"
      idleOpacity={drsAvailable || drsActive ? Math.min(0.88, idleOpacity + 0.22) : idleOpacity}
      pressedOpacity={pressedOpacity}
      style={{ width: actionRound, height: actionRound }}
      onActiveChange={(active) => {
        touchStateRef.current.drs = active;
      }}
      onPressFeedback={() => vibratePulse(haptics, 14)}
      className={`rounded-full font-mono-tech text-[11px] font-bold flex-col gap-0.5 backdrop-blur-md ${
        drsActive
          ? 'bg-emerald-500/80 border-emerald-300 text-[#0A0B0E] shadow-[0_0_24px_rgba(16,185,129,0.75)]'
          : drsAvailable
            ? 'bg-emerald-500/35 border-emerald-400 text-emerald-200 shadow-[0_0_18px_rgba(16,185,129,0.45)]'
            : 'bg-[#101218]/65 border-white/20 text-[#9CA3AF]'
      }`}
      activeClassName="rounded-full bg-emerald-400 border-white text-[#0A0B0E] font-mono-tech text-[11px] font-bold flex-col gap-0.5 scale-[0.94] shadow-[0_0_26px_rgba(52,211,153,0.8)]"
    >
      <Flame className="w-4 h-4" strokeWidth={2.2} />
      <span>DRS</span>
    </TouchHoldPad>
  );

  const pedalCluster = (
    <div
      data-testid="touch-pedal-cluster"
      className={`pointer-events-auto flex flex-col max-w-[24.5vw] shrink-0 gap-2 ${
        leftHanded ? 'items-start' : 'items-end'
      }`}
    >
      {/* Contextual PIT, Camera, Look Back, Manual Shift & DRS arc row */}
      <div className="flex items-center gap-1.5">
        {cameraMode === 'Cockpit' && onLookBackChange && (
          <button
            type="button"
            aria-label="Look back"
            onPointerDown={(e) => {
              e.preventDefault();
              vibratePulse(haptics, 10);
              onLookBackChange(true);
            }}
            onPointerUp={() => onLookBackChange(false)}
            onPointerLeave={() => onLookBackChange(false)}
            onPointerCancel={() => onLookBackChange(false)}
            style={{ opacity: Math.min(0.92, idleOpacity + 0.25) }}
            className="h-9 px-2.5 rounded-full bg-[#101218]/80 border border-white/25 text-[#F4F5F7] font-mono-tech text-[10px] font-bold active:scale-95"
          >
            REAR
          </button>
        )}
        {onCycleCamera && (
          <button
            type="button"
            aria-label="Switch camera"
            onClick={() => {
              vibratePulse(haptics, 12);
              onCycleCamera();
            }}
            style={{ opacity: Math.min(0.92, idleOpacity + 0.25) }}
            className={`h-9 px-2.5 rounded-full border font-mono-tech text-[10px] font-bold active:scale-95 ${
              cameraMode === 'Cockpit'
                ? 'bg-[#E10600]/80 border-[#ff5247] text-white'
                : 'bg-[#101218]/75 border-white/25 text-[#F4F5F7]'
            }`}
          >
            {cameraMode === 'Cockpit' ? 'DRV' : 'CAM'}
          </button>
        )}
        {manualTransmission && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Shift down"
              onPointerDown={(e) => {
                e.preventDefault();
                vibratePulse(haptics, 12);
                touchStateRef.current.gearDown = true;
              }}
              style={{ opacity: Math.min(0.9, idleOpacity + 0.25) }}
              className="h-9 px-2.5 rounded-full bg-[#101218]/75 border border-white/25 text-[#F4F5F7] font-mono-tech text-[11px] font-bold active:scale-95"
            >
              G-
            </button>
            <button
              type="button"
              aria-label="Shift up"
              onPointerDown={(e) => {
                e.preventDefault();
                vibratePulse(haptics, 12);
                touchStateRef.current.gearUp = true;
              }}
              style={{ opacity: Math.min(0.9, idleOpacity + 0.25) }}
              className="h-9 px-2.5 rounded-full bg-[#101218]/75 border border-white/25 text-[#F4F5F7] font-mono-tech text-[11px] font-bold active:scale-95"
            >
              G+
            </button>
          </div>
        )}
        {leftHanded ? (
          <>
            {drsButton}
            {pitButton}
          </>
        ) : (
          <>
            {pitButton}
            {drsButton}
          </>
        )}
      </div>

      {/* Bottom pedals row */}
      <div className="flex items-end gap-1.5 sm:gap-2.5">
        {leftHanded ? (
          <>
            {gasButton}
            {brakeButton}
          </>
        ) : (
          <>
            {brakeButton}
            {gasButton}
          </>
        )}
      </div>
    </div>
  );

  return (
    <div
      data-testid="mobile-controls-root"
      className="pointer-events-none flex items-end justify-between w-full px-2 sm:px-4"
    >
      {leftHanded ? (
        <>
          {pedalCluster}
          {steeringCluster}
        </>
      ) : (
        <>
          {steeringCluster}
          {pedalCluster}
        </>
      )}
    </div>
  );
};
