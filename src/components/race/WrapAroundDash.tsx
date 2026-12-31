import React, { useEffect, useRef } from 'react';
import { DashStyle, SpeedUnit, TyreCompound } from '../../types/game';

export interface LiveDashData {
  speedKmh: number;
  rpmRatio: number; // 0..1
  maxRpm: number;
  gear: string; // 'N' | 'R' | '1'..'8'
  throttle: number; // 0..1
  brake: number; // 0..1
  ersRatio: number; // 0..1
  ersDeploying: boolean;
  ersRecharging: boolean;
  drsAvailable: boolean;
  drsActive: boolean;
  boostReady: boolean;
  overtakeActive: boolean;
  driverName: string;
  position: number;
  totalRacers: number;
  tyreCompound: TyreCompound;
  tyrePct: number;
  fuelPct: number;
  sector: 1 | 2 | 3;
  isRealRace: boolean;
}

interface WrapAroundDashProps {
  dashDataRef: React.MutableRefObject<LiveDashData>;
  dashStyle: DashStyle;
  speedUnit: SpeedUnit;
  isMobile: boolean;
}

const GEARS = ['N', '1', '2', '3', '4', '5', '6', '7', '8'] as const;
const PEDAL_SEGS = 10;
const RPM_SEGS = 16;
const ERS_SEGS = 8;

export const WrapAroundDash: React.FC<WrapAroundDashProps> = ({
  dashDataRef,
  dashStyle,
  speedUnit,
  isMobile,
}) => {
  const effectiveStyle: DashStyle = isMobile ? 'Compact' : dashStyle;

  const primarySpeedRef = useRef<HTMLDivElement | null>(null);
  const primaryUnitRef = useRef<HTMLDivElement | null>(null);
  const speedRingRef = useRef<SVGCircleElement | null>(null);
  const rpmValRef = useRef<HTMLDivElement | null>(null);
  const ersPctRef = useRef<HTMLSpanElement | null>(null);
  const drsPillRef = useRef<HTMLDivElement | null>(null);
  const posTextRef = useRef<HTMLSpanElement | null>(null);
  const tyreCircleRef = useRef<HTMLSpanElement | null>(null);
  const fuelTextRef = useRef<HTMLDivElement | null>(null);
  const sectorTextRef = useRef<HTMLDivElement | null>(null);
  const compactGearRef = useRef<HTMLDivElement | null>(null);

  const brakeSegRefs = useRef<Array<HTMLDivElement | null>>([]);
  const throttleSegRefs = useRef<Array<HTMLDivElement | null>>([]);
  const rpmSegRefs = useRef<Array<HTMLDivElement | null>>([]);
  const ersSegRefs = useRef<Array<HTMLDivElement | null>>([]);
  const gearNodeRefs = useRef<Record<string, HTMLSpanElement | null>>({});

  useEffect(() => {
    let rafId = 0;
    let lastDraw = 0;
    const speedRingLen = 2 * Math.PI * 48;

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      if (now - lastDraw < 20) return; // ~50 Hz direct DOM update
      lastDraw = now;

      const d = dashDataRef.current;
      const kmh = Math.max(0, Math.round(d.speedKmh));
      const mph = Math.max(0, Math.round(d.speedKmh * 0.621371));
      const mainVal = speedUnit === 'mph' ? mph : kmh;

      if (primarySpeedRef.current) primarySpeedRef.current.textContent = String(mainVal);
      if (primaryUnitRef.current) {
        primaryUnitRef.current.textContent = speedUnit === 'mph' ? 'MPH' : 'KM/H';
      }

      if (speedRingRef.current) {
        const speedFrac = Math.min(1, d.speedKmh / 370);
        speedRingRef.current.style.strokeDashoffset = String(speedRingLen * (1 - speedFrac));
      }

      if (compactGearRef.current) {
        compactGearRef.current.textContent = d.gear;
      }

      // Active gear in row (N, 1..8)
      for (let i = 0; i < GEARS.length; i++) {
        const g = GEARS[i];
        const el = gearNodeRefs.current[g];
        if (!el) continue;
        const active = d.gear === g;
        el.style.color = active ? '#07121b' : 'rgba(148,163,184,0.55)';
        el.style.backgroundColor = active ? '#38bdf8' : 'transparent';
      }

      // Horizontal segmented RPM bar
      const rpm = Math.max(0, Math.min(1, d.rpmRatio));
      const rpmLit = Math.round(rpm * RPM_SEGS);
      const flashOn = rpm > 0.94 && Math.sin(now * 0.045) > 0;
      for (let i = 0; i < RPM_SEGS; i++) {
        const seg = rpmSegRefs.current[i];
        if (!seg) continue;
        const on = i < rpmLit;
        if (!on) {
          seg.style.backgroundColor = 'rgba(255,255,255,0.08)';
        } else if (flashOn && i >= RPM_SEGS - 4) {
          seg.style.backgroundColor = '#38bdf8';
        } else if (i >= RPM_SEGS - 4) {
          seg.style.backgroundColor = '#ef4444';
        } else if (i >= RPM_SEGS - 8) {
          seg.style.backgroundColor = '#f59e0b';
        } else {
          seg.style.backgroundColor = '#38bdf8';
        }
      }
      if (rpmValRef.current) {
        const rpmK = ((rpm * d.maxRpm) / 1000).toFixed(1);
        rpmValRef.current.textContent = `${rpmK}k`;
      }

      // Brake & Throttle vertical segmented bars
      const brakeLit = Math.round(Math.max(0, Math.min(1, d.brake)) * PEDAL_SEGS);
      for (let i = 0; i < PEDAL_SEGS; i++) {
        const seg = brakeSegRefs.current[i];
        if (!seg) continue;
        seg.style.backgroundColor = i < brakeLit ? '#38bdf8' : 'rgba(255,255,255,0.08)';
      }

      const thrLit = Math.round(Math.max(0, Math.min(1, d.throttle)) * PEDAL_SEGS);
      for (let i = 0; i < PEDAL_SEGS; i++) {
        const seg = throttleSegRefs.current[i];
        if (!seg) continue;
        seg.style.backgroundColor = i < thrLit ? '#34d399' : 'rgba(255,255,255,0.08)';
      }

      // ERS segmented bar & %
      const ersPct = Math.round(Math.max(0, Math.min(1, d.ersRatio)) * 100);
      const ersLit = Math.round((ersPct / 100) * ERS_SEGS);
      if (ersPctRef.current) ersPctRef.current.textContent = `${ersPct}%`;
      for (let i = 0; i < ERS_SEGS; i++) {
        const seg = ersSegRefs.current[i];
        if (!seg) continue;
        seg.style.backgroundColor = i < ersLit ? '#38bdf8' : 'rgba(255,255,255,0.10)';
      }

      // Active Aero / DRS pill
      if (drsPillRef.current) {
        if (d.drsActive) {
          drsPillRef.current.textContent = 'Active Aero · OPEN';
          drsPillRef.current.style.borderColor = 'rgba(34,197,94,0.8)';
          drsPillRef.current.style.color = '#4ade80';
          drsPillRef.current.style.backgroundColor = 'rgba(34,197,94,0.15)';
        } else if (d.drsAvailable) {
          drsPillRef.current.textContent = 'Active Aero · READY';
          drsPillRef.current.style.borderColor = 'rgba(56,189,248,0.65)';
          drsPillRef.current.style.color = '#e0f2fe';
          drsPillRef.current.style.backgroundColor = 'rgba(56,189,248,0.16)';
        } else {
          drsPillRef.current.textContent = 'Active Aero';
          drsPillRef.current.style.borderColor = 'rgba(255,255,255,0.10)';
          drsPillRef.current.style.color = '#94a3b8';
          drsPillRef.current.style.backgroundColor = 'rgba(255,255,255,0.03)';
        }
      }

      // Left wing info
      if (posTextRef.current) posTextRef.current.textContent = `P${d.position}/${d.totalRacers}`;
      if (tyreCircleRef.current) {
        tyreCircleRef.current.textContent = d.tyreCompound[0];
        tyreCircleRef.current.style.borderColor =
          d.tyreCompound === 'Soft'
            ? '#e10600'
            : d.tyreCompound === 'Hard'
              ? '#e2e8f0'
              : '#facc15';
      }
      if (fuelTextRef.current) {
        fuelTextRef.current.textContent = d.isRealRace ? `${d.fuelPct}%` : '100%';
      }
      if (sectorTextRef.current) sectorTextRef.current.textContent = `Sector ${d.sector}`;
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [dashDataRef, speedUnit]);

  if (effectiveStyle === 'Minimal') {
    return (
      <div
        data-testid="dash-minimal"
        style={{ clipPath: 'polygon(12px 0, 100% 0, calc(100% - 12px) 100%, 0 100%)' }}
        className="pointer-events-none fixed bottom-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-4 px-6 py-2 bg-[#0b0d12]/92 border-b-2 border-[#e10600]"
      >
        <div ref={compactGearRef} className="font-poster text-3xl font-black text-[#e10600] leading-none">
          N
        </div>
        <div className="flex items-baseline gap-1.5">
          <div
            ref={primarySpeedRef}
            className="font-mono-tech text-2xl font-bold text-[#f4f5f7] tabular-nums leading-none"
          >
            0
          </div>
          <div ref={primaryUnitRef} className="font-mono-tech text-[10px] text-[#94a3b8]">
            {speedUnit === 'mph' ? 'MPH' : 'KM/H'}
          </div>
        </div>
        <div
          ref={drsPillRef}
          className="px-2.5 py-0.5 border text-[10px] font-mono-tech font-semibold"
        >
          Active Aero
        </div>
      </div>
    );
  }

  if (effectiveStyle === 'Compact') {
    return (
      <div
        data-testid={isMobile ? 'mobile-hud-speedo' : 'dash-compact'}
        style={{ clipPath: 'polygon(14px 0, calc(100% - 14px) 0, 100% 100%, 0 100%)' }}
        className="pointer-events-none fixed bottom-2 left-1/2 -translate-x-1/2 z-20 flex items-center gap-3 px-4 py-2 bg-[#0b0d12]/92 border-t border-white/10 border-b-2 border-b-[#e10600]"
      >
        <div className="flex flex-col-reverse gap-[2px] h-11 w-1.5">
          {Array.from({ length: PEDAL_SEGS }).map((_, i) => (
            <div
              key={i}
              ref={(el) => {
                brakeSegRefs.current[i] = el;
              }}
              className="flex-1 bg-white/10"
            />
          ))}
        </div>

        <div className="relative w-16 h-16 flex flex-col items-center justify-center">
          <svg viewBox="0 0 120 120" className="absolute inset-0 w-full h-full -rotate-90">
            <circle cx="60" cy="60" r="48" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="6" />
            <circle
              ref={speedRingRef}
              cx="60"
              cy="60"
              r="48"
              fill="none"
              stroke="#e10600"
              strokeWidth="6"
              strokeDasharray={2 * Math.PI * 48}
              strokeDashoffset={2 * Math.PI * 48}
            />
          </svg>
          <div ref={compactGearRef} className="font-poster text-xl font-black text-[#e10600] leading-none">
            N
          </div>
          <div
            ref={primarySpeedRef}
            className="font-mono-tech text-base font-bold text-[#f4f5f7] tabular-nums leading-none mt-0.5"
          >
            0
          </div>
          <div ref={primaryUnitRef} className="font-mono-tech text-[8px] text-[#94a3b8]">
            {speedUnit === 'mph' ? 'MPH' : 'KM/H'}
          </div>
        </div>

        <div className="flex flex-col-reverse gap-[2px] h-11 w-1.5">
          {Array.from({ length: PEDAL_SEGS }).map((_, i) => (
            <div
              key={i}
              ref={(el) => {
                throttleSegRefs.current[i] = el;
              }}
              className="flex-1 bg-white/10"
            />
          ))}
        </div>
      </div>
    );
  }

  // Spatial Rounded Floating Cockpit Dash (zero backdrop-blur for 60fps)
  return (
    <div
      data-testid="dash-wrap-around"
      className="pointer-events-none fixed bottom-3 left-1/2 -translate-x-1/2 z-20 flex items-end justify-center gap-2.5 w-[min(94vw,56vw)] min-w-[660px]"
    >
      {/* LEFT FLOATING GLASS WIDGET: Driver, Pos, Tyre Circle, Fuel, Sector */}
      <div className="relative flex-1 flex flex-col justify-between gap-1 px-4 py-2.5 rounded-[22px] bg-[#0c1018]/78 border border-white/15 border-t-white/25 shadow-[0_12px_32px_rgba(0,0,0,0.45)]">
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs font-semibold text-[#f5f7fb] truncate max-w-[110px]">
            {dashDataRef.current.driverName}
          </span>
          <span ref={posTextRef} className="text-xs font-semibold tabular-nums text-[#38bdf8]">
            P1/6
          </span>
        </div>

        <div className="flex items-center justify-between gap-3 text-[11px] tabular-nums border-t border-white/[0.08] pt-1">
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] text-[#94a3b8]">Tyre</span>
            <span
              ref={tyreCircleRef}
              className="w-4 h-4 rounded-full border-2 border-[#facc15] inline-flex items-center justify-center text-[9px] font-bold text-[#f5f7fb]"
            >
              M
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] text-[#94a3b8]">Fuel</span>
            <span ref={fuelTextRef} className="text-xs font-semibold text-[#f5f7fb]">
              100%
            </span>
          </div>
        </div>

        <div
          ref={sectorTextRef}
          className="text-[10px] font-medium text-[#94a3b8] border-t border-white/[0.08] pt-0.5"
        >
          Sector 1
        </div>
      </div>

      {/* CENTER ROUNDED SPEED + ERS PILL */}
      <div className="flex flex-col items-center gap-1 shrink-0">
        <div className="relative w-28 h-[68px] rounded-[24px] bg-[#0c1018]/82 border border-white/20 border-t-white/30 shadow-[0_12px_32px_rgba(0,0,0,0.5)] flex flex-col items-center justify-center">
          <div
            ref={primarySpeedRef}
            className="text-3xl font-semibold text-white tabular-nums leading-none"
          >
            0
          </div>
          <div
            ref={primaryUnitRef}
            className="text-[10px] font-medium tracking-wide text-[#94a3b8] mt-0.5"
          >
            {speedUnit === 'mph' ? 'mph' : 'km/h'}
          </div>
        </div>

        {/* ERS Segmented Pill */}
        <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#0c1018]/78 border border-white/15">
          <span className="text-[9px] font-semibold text-[#94a3b8]">ERS</span>
          <div className="flex items-center gap-[2px]">
            {Array.from({ length: ERS_SEGS }).map((_, i) => (
              <div
                key={i}
                ref={(el) => {
                  ersSegRefs.current[i] = el;
                }}
                className="w-2 h-1.5 rounded-full bg-white/10"
              />
            ))}
          </div>
          <span ref={ersPctRef} className="text-[10px] font-semibold tabular-nums text-[#f5f7fb]">
            100%
          </span>
        </div>
      </div>

      {/* BRAKE & THROTTLE VERTICAL BARS */}
      <div className="flex items-end gap-2.5 px-3.5 py-2 rounded-[22px] bg-[#0c1018]/78 border border-white/15 border-t-white/25 shadow-[0_12px_32px_rgba(0,0,0,0.45)] shrink-0">
        <div className="flex flex-col items-center gap-1">
          <span className="text-[9px] font-medium text-[#94a3b8]">
            Brake
          </span>
          <div className="flex flex-col-reverse gap-[2px] h-11 w-3.5">
            {Array.from({ length: PEDAL_SEGS }).map((_, i) => (
              <div
                key={i}
                ref={(el) => {
                  brakeSegRefs.current[i] = el;
                }}
                className="flex-1 rounded-full bg-white/10"
              />
            ))}
          </div>
        </div>

        <div className="flex flex-col items-center gap-1">
          <span className="text-[9px] font-medium text-[#94a3b8]">
            Throttle
          </span>
          <div className="flex flex-col-reverse gap-[2px] h-11 w-3.5">
            {Array.from({ length: PEDAL_SEGS }).map((_, i) => (
              <div
                key={i}
                ref={(el) => {
                  throttleSegRefs.current[i] = el;
                }}
                className="flex-1 rounded-full bg-white/10"
              />
            ))}
          </div>
        </div>
      </div>

      {/* RIGHT FLOATING WIDGET: RPM Segmented Bar + Gear Row + Active Aero */}
      <div className="flex-1 flex flex-col justify-between gap-1.5 px-4 py-2.5 rounded-[22px] bg-[#0c1018]/78 border border-white/15 border-t-white/25 shadow-[0_12px_32px_rgba(0,0,0,0.45)]">
        <div className="flex items-baseline justify-between">
          <span className="text-[10px] font-medium text-[#94a3b8]">
            RPM
          </span>
          <span ref={rpmValRef} className="text-xs font-semibold tabular-nums text-[#f5f7fb]">
            0.0k
          </span>
        </div>

        {/* Horizontal Segmented RPM Bar */}
        <div className="flex items-center gap-[2px] h-2">
          {Array.from({ length: RPM_SEGS }).map((_, i) => (
            <div
              key={i}
              ref={(el) => {
                rpmSegRefs.current[i] = el;
              }}
              className="flex-1 h-full rounded-full bg-white/10"
            />
          ))}
        </div>

        {/* Gear Row: N, 1..8 */}
        <div className="flex items-center justify-between text-xs font-semibold tabular-nums">
          {GEARS.map((g) => (
            <span
              key={g}
              ref={(el) => {
                gearNodeRefs.current[g] = el;
              }}
              className="px-1.5 py-0.5 rounded-full leading-none"
            >
              {g}
            </span>
          ))}
        </div>

        {/* Active Aero */}
        <div
          ref={drsPillRef}
          className="w-full text-center px-2 py-0.5 rounded-full border text-[10px] font-medium"
        >
          Active Aero
        </div>
      </div>
    </div>
  );
};
