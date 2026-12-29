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
const SEG_COUNT = 12;

export const WrapAroundDash: React.FC<WrapAroundDashProps> = ({
  dashDataRef,
  dashStyle,
  speedUnit,
  isMobile,
}) => {
  const effectiveStyle: DashStyle = isMobile ? 'Compact' : dashStyle;

  // Direct DOM refs for zero-React-rerender 45-60Hz updates
  const primarySpeedRef = useRef<HTMLDivElement | null>(null);
  const primaryUnitRef = useRef<HTMLDivElement | null>(null);
  const secondarySpeedRef = useRef<HTMLDivElement | null>(null);
  const speedRingRef = useRef<SVGCircleElement | null>(null);
  const rpmArcRef = useRef<SVGPathElement | null>(null);
  const rpmValRef = useRef<HTMLDivElement | null>(null);
  const ersPctRef = useRef<HTMLSpanElement | null>(null);
  const ersFillRef = useRef<HTMLDivElement | null>(null);
  const boostBarRef = useRef<HTMLDivElement | null>(null);
  const overtakeBarRef = useRef<HTMLDivElement | null>(null);
  const drsPillRef = useRef<HTMLDivElement | null>(null);
  const rechargeLabelRef = useRef<HTMLDivElement | null>(null);
  const deployLabelRef = useRef<HTMLDivElement | null>(null);
  const posTextRef = useRef<HTMLDivElement | null>(null);
  const tyreTextRef = useRef<HTMLDivElement | null>(null);
  const fuelTextRef = useRef<HTMLDivElement | null>(null);
  const sectorTextRef = useRef<HTMLDivElement | null>(null);
  const compactGearRef = useRef<HTMLDivElement | null>(null);

  const brakeSegRefs = useRef<Array<HTMLDivElement | null>>([]);
  const throttleSegRefs = useRef<Array<HTMLDivElement | null>>([]);
  const gearNodeRefs = useRef<Record<string, HTMLSpanElement | null>>({});

  useEffect(() => {
    let rafId = 0;
    let lastDraw = 0;
    const speedRingLen = 2 * Math.PI * 52;
    const rpmArcLen = 198;

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      if (now - lastDraw < 20) return; // ~50 Hz smooth DOM update
      lastDraw = now;

      const d = dashDataRef.current;
      const kmh = Math.max(0, Math.round(d.speedKmh));
      const mph = Math.max(0, Math.round(d.speedKmh * 0.621371));
      const mainVal = speedUnit === 'mph' ? mph : kmh;
      const subVal = speedUnit === 'mph' ? `${kmh} KM/H` : `${mph} MPH`;

      if (primarySpeedRef.current) primarySpeedRef.current.textContent = String(mainVal);
      if (primaryUnitRef.current) {
        primaryUnitRef.current.textContent = speedUnit === 'mph' ? 'MPH' : 'KM/H';
      }
      if (secondarySpeedRef.current) secondarySpeedRef.current.textContent = subVal;

      if (speedRingRef.current) {
        const speedFrac = Math.min(1, d.speedKmh / 370);
        speedRingRef.current.style.strokeDashoffset = String(speedRingLen * (1 - speedFrac));
      }

      if (compactGearRef.current) {
        compactGearRef.current.textContent = d.gear;
      }

      // Highlight active gear in row (N, 1..8)
      for (let i = 0; i < GEARS.length; i++) {
        const g = GEARS[i];
        const el = gearNodeRefs.current[g];
        if (!el) continue;
        const active = d.gear === g;
        el.style.color = active ? '#22d3ee' : 'rgba(148,163,184,0.45)';
        el.style.textShadow = active ? '0 0 10px rgba(34,211,238,0.85)' : 'none';
        el.style.transform = active ? 'scale(1.18)' : 'scale(1)';
      }

      // Curved RPM scale & shift-light colors
      const rpm = Math.max(0, Math.min(1, d.rpmRatio));
      if (rpmArcRef.current) {
        rpmArcRef.current.style.strokeDashoffset = String(rpmArcLen * (1 - rpm));
        const flashOn = rpm > 0.94 && Math.sin(now * 0.045) > 0;
        const stroke =
          flashOn
            ? '#38bdf8'
            : rpm > 0.88
              ? '#ef4444'
              : rpm > 0.74
                ? '#facc15'
                : '#22c55e';
        rpmArcRef.current.style.stroke = stroke;
      }
      if (rpmValRef.current) {
        const rpmK = ((rpm * d.maxRpm) / 1000).toFixed(1);
        rpmValRef.current.textContent = `${rpmK}k`;
      }

      // Brake (blue + recharge) & Throttle (green + deploy) 12-segment vertical bars
      const brakeLit = Math.round(Math.max(0, Math.min(1, d.brake)) * SEG_COUNT);
      for (let i = 0; i < SEG_COUNT; i++) {
        const seg = brakeSegRefs.current[i];
        if (!seg) continue;
        const on = i < brakeLit;
        seg.style.backgroundColor = on
          ? i >= SEG_COUNT - 3
            ? '#60a5fa'
            : '#0ea5e9'
          : 'rgba(255,255,255,0.08)';
        seg.style.boxShadow = on ? '0 0 8px rgba(56,189,248,0.65)' : 'none';
      }
      if (rechargeLabelRef.current) {
        rechargeLabelRef.current.style.opacity = d.ersRecharging || d.brake > 0.08 ? '1' : '0.45';
      }

      const thrLit = Math.round(Math.max(0, Math.min(1, d.throttle)) * SEG_COUNT);
      for (let i = 0; i < SEG_COUNT; i++) {
        const seg = throttleSegRefs.current[i];
        if (!seg) continue;
        const on = i < thrLit;
        seg.style.backgroundColor = on
          ? d.ersDeploying
            ? '#4ade80'
            : '#22c55e'
          : 'rgba(255,255,255,0.08)';
        seg.style.boxShadow = on ? '0 0 8px rgba(34,197,94,0.65)' : 'none';
      }
      if (deployLabelRef.current) {
        deployLabelRef.current.style.opacity = d.ersDeploying || d.throttle > 0.7 ? '1' : '0.45';
      }

      // ERS battery & BOOST / OVERTAKE bars
      const ersPct = Math.round(Math.max(0, Math.min(1, d.ersRatio)) * 100);
      if (ersPctRef.current) ersPctRef.current.textContent = `${ersPct}%`;
      if (ersFillRef.current) {
        ersFillRef.current.style.width = `${ersPct}%`;
        ersFillRef.current.style.backgroundColor = ersPct < 20 ? '#f59e0b' : '#22d3ee';
      }
      if (boostBarRef.current) {
        boostBarRef.current.style.opacity = d.boostReady ? '1' : '0.28';
        boostBarRef.current.style.boxShadow = d.boostReady
          ? '0 0 10px rgba(34,211,238,0.75)'
          : 'none';
      }
      if (overtakeBarRef.current) {
        overtakeBarRef.current.style.opacity = d.overtakeActive ? '1' : '0.25';
        overtakeBarRef.current.style.boxShadow = d.overtakeActive
          ? '0 0 10px rgba(34,197,94,0.85)'
          : 'none';
      }

      // Active Aero / DRS pill
      if (drsPillRef.current) {
        if (d.drsActive) {
          drsPillRef.current.textContent = 'ACTIVE AERO // OPEN';
          drsPillRef.current.style.borderColor = 'rgba(34,197,94,0.85)';
          drsPillRef.current.style.color = '#4ade80';
          drsPillRef.current.style.backgroundColor = 'rgba(34,197,94,0.18)';
        } else if (d.drsAvailable) {
          drsPillRef.current.textContent = 'ACTIVE AERO // RDY';
          drsPillRef.current.style.borderColor = 'rgba(34,211,238,0.7)';
          drsPillRef.current.style.color = '#67e8f9';
          drsPillRef.current.style.backgroundColor = 'rgba(34,211,238,0.12)';
        } else {
          drsPillRef.current.textContent = 'ACTIVE AERO // OFF';
          drsPillRef.current.style.borderColor = 'rgba(255,255,255,0.14)';
          drsPillRef.current.style.color = '#64748b';
          drsPillRef.current.style.backgroundColor = 'rgba(15,23,42,0.55)';
        }
      }

      // Far-left telemetry info
      if (posTextRef.current) posTextRef.current.textContent = `P${d.position}/${d.totalRacers}`;
      if (tyreTextRef.current) {
        tyreTextRef.current.textContent = `${d.tyreCompound[0]} · ${d.tyrePct}%`;
      }
      if (fuelTextRef.current) {
        fuelTextRef.current.textContent = d.isRealRace ? `${d.fuelPct}%` : 'RACE';
      }
      if (sectorTextRef.current) sectorTextRef.current.textContent = `SEC ${d.sector}`;
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [dashDataRef, speedUnit]);

  if (effectiveStyle === 'Minimal') {
    return (
      <div
        data-testid="dash-minimal"
        className="pointer-events-none fixed bottom-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-4 px-5 py-2 rounded-full bg-[#090d16]/85 border border-cyan-400/35 shadow-[0_0_24px_rgba(34,211,238,0.16)]"
      >
        <div ref={compactGearRef} className="font-poster text-3xl font-black text-[#22d3ee] leading-none">
          N
        </div>
        <div className="flex items-baseline gap-1.5">
          <div
            ref={primarySpeedRef}
            className="font-mono-tech text-2xl font-bold text-white tabular-nums leading-none"
          >
            0
          </div>
          <div ref={primaryUnitRef} className="font-mono-tech text-[10px] text-cyan-300 uppercase">
            {speedUnit === 'mph' ? 'MPH' : 'KM/H'}
          </div>
        </div>
        <div
          ref={drsPillRef}
          className="px-2 py-0.5 rounded-full border text-[9px] font-mono-tech font-bold uppercase tracking-wider"
        >
          ACTIVE AERO // OFF
        </div>
      </div>
    );
  }

  if (effectiveStyle === 'Compact') {
    return (
      <div
        data-testid={isMobile ? 'mobile-hud-speedo' : 'dash-compact'}
        className="pointer-events-none fixed bottom-2 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2.5 px-3.5 py-2 rounded-2xl bg-[#090d16]/82 border border-cyan-400/35 shadow-[0_0_24px_rgba(34,211,238,0.18)]"
      >
        {/* Mini Brake Bar */}
        <div className="flex flex-col-reverse gap-[2px] h-11 w-1.5">
          {Array.from({ length: SEG_COUNT }).map((_, i) => (
            <div
              key={i}
              ref={(el) => {
                brakeSegRefs.current[i] = el;
              }}
              className="flex-1 rounded-[1px] bg-white/10"
            />
          ))}
        </div>

        {/* Center Ring */}
        <div className="relative w-16 h-16 flex flex-col items-center justify-center">
          <svg viewBox="0 0 120 120" className="absolute inset-0 w-full h-full -rotate-90">
            <circle
              cx="60"
              cy="60"
              r="52"
              fill="none"
              stroke="rgba(34,211,238,0.14)"
              strokeWidth="6"
            />
            <circle
              ref={speedRingRef}
              cx="60"
              cy="60"
              r="52"
              fill="none"
              stroke="#22d3ee"
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={2 * Math.PI * 52}
              strokeDashoffset={2 * Math.PI * 52}
            />
          </svg>
          <div ref={compactGearRef} className="font-poster text-xl font-black text-[#22d3ee] leading-none">
            N
          </div>
          <div
            ref={primarySpeedRef}
            className="font-mono-tech text-base font-bold text-white tabular-nums leading-none mt-0.5"
          >
            0
          </div>
          <div ref={primaryUnitRef} className="font-mono-tech text-[8px] text-cyan-300/80 uppercase">
            {speedUnit === 'mph' ? 'MPH' : 'KM/H'}
          </div>
        </div>

        {/* Mini Throttle Bar */}
        <div className="flex flex-col-reverse gap-[2px] h-11 w-1.5">
          {Array.from({ length: SEG_COUNT }).map((_, i) => (
            <div
              key={i}
              ref={(el) => {
                throttleSegRefs.current[i] = el;
              }}
              className="flex-1 rounded-[1px] bg-white/10"
            />
          ))}
        </div>
      </div>
    );
  }

  // Full Wrap-around AR Cockpit Dash
  return (
    <div
      data-testid="dash-wrap-around"
      style={{ perspective: '950px' }}
      className="pointer-events-none fixed bottom-3 left-1/2 -translate-x-1/2 z-20 w-[min(92vw,860px)]"
    >
      <div
        style={{ transform: 'rotateX(7deg)' }}
        className="relative flex items-end justify-between gap-2.5 px-5 py-3 rounded-[28px] bg-[#070b12]/88 border border-cyan-400/35 shadow-[0_0_40px_rgba(34,211,238,0.16),inset_0_1px_0_rgba(255,255,255,0.08)]"
      >
        {/* Subtle curved AR top rim accent */}
        <div
          className="pointer-events-none absolute inset-x-10 top-0 h-[2px] rounded-full bg-gradient-to-r from-transparent via-cyan-400/75 to-transparent"
          aria-hidden="true"
        />

        {/* FAR LEFT: Driver, Position, Tyre, Fuel, Sector */}
        <div className="flex flex-col justify-between gap-1.5 min-w-[146px] pr-3 border-r border-cyan-400/15">
          <div className="flex items-center justify-between gap-2">
            <span className="font-body text-[11px] font-bold uppercase tracking-wider text-slate-300 truncate max-w-[92px]">
              {dashDataRef.current.driverName}
            </span>
            <span
              ref={posTextRef}
              className="font-mono-tech text-xs font-bold text-[#22d3ee]"
            >
              P1/6
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5 text-[10px] font-mono-tech">
            <div className="bg-white/[0.04] rounded px-1.5 py-1 border border-white/[0.06]">
              <div className="text-[8px] text-slate-400 uppercase">TYRE</div>
              <div ref={tyreTextRef} className="text-amber-300 font-bold">
                M · 100%
              </div>
            </div>
            <div className="bg-white/[0.04] rounded px-1.5 py-1 border border-white/[0.06]">
              <div className="text-[8px] text-slate-400 uppercase">FUEL</div>
              <div ref={fuelTextRef} className="text-emerald-300 font-bold">
                100%
              </div>
            </div>
          </div>
          <div
            ref={sectorTextRef}
            className="text-[10px] font-mono-tech font-bold tracking-widest text-cyan-300/90 uppercase"
          >
            SEC 1
          </div>
        </div>

        {/* LEFT OF CENTRE: BRAKE / RECHARGE Vertical Segmented Bar */}
        <div className="flex flex-col items-center gap-1 px-1.5">
          <div className="text-[9px] font-mono-tech font-bold tracking-wider text-sky-400">
            BRAKE
          </div>
          <div className="flex flex-col-reverse gap-[2.5px] h-20 w-3.5 p-0.5 rounded bg-black/50 border border-sky-400/25">
            {Array.from({ length: SEG_COUNT }).map((_, i) => (
              <div
                key={i}
                ref={(el) => {
                  brakeSegRefs.current[i] = el;
                }}
                className="flex-1 rounded-[1px] bg-white/10 transition-colors duration-75"
              />
            ))}
          </div>
          <div
            ref={rechargeLabelRef}
            className="text-[8px] font-mono-tech font-bold tracking-wider text-sky-300 uppercase"
          >
            RECHARGE
          </div>
        </div>

        {/* CENTRE: Glowing Ring Speedometer + Secondary Unit + BOOST / OVERTAKE + Battery */}
        <div className="flex flex-col items-center justify-center px-2">
          <div className="relative w-32 h-32 flex flex-col items-center justify-center">
            <svg viewBox="0 0 120 120" className="absolute inset-0 w-full h-full -rotate-90">
              <circle
                cx="60"
                cy="60"
                r="52"
                fill="rgba(8,14,26,0.72)"
                stroke="rgba(34,211,238,0.16)"
                strokeWidth="7"
              />
              <circle
                ref={speedRingRef}
                cx="60"
                cy="60"
                r="52"
                fill="none"
                stroke="#22d3ee"
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={2 * Math.PI * 52}
                strokeDashoffset={2 * Math.PI * 52}
                style={{ filter: 'drop-shadow(0 0 6px rgba(34,211,238,0.7))' }}
              />
            </svg>
            <div
              ref={primarySpeedRef}
              className="relative font-mono-tech text-4xl font-black text-white tabular-nums leading-none"
            >
              0
            </div>
            <div
              ref={primaryUnitRef}
              className="relative font-mono-tech text-[10px] font-bold tracking-widest text-cyan-300 mt-0.5"
            >
              {speedUnit === 'mph' ? 'MPH' : 'KM/H'}
            </div>
            <div
              ref={secondarySpeedRef}
              className="relative font-mono-tech text-[10px] text-slate-400 mt-0.5"
            >
              0 MPH
            </div>
          </div>

          {/* BOOST / OVERTAKE + ERS Battery */}
          <div className="flex items-center gap-2 mt-1 w-full justify-center">
            <div
              ref={boostBarRef}
              className="px-2 py-0.5 rounded bg-cyan-500/20 border border-cyan-400/60 text-[8px] font-mono-tech font-bold text-cyan-300 tracking-wider"
            >
              BOOST
            </div>
            <div className="flex items-center gap-1 bg-black/50 border border-white/10 rounded px-1.5 py-0.5">
              <div className="w-7 h-2 rounded-[1px] bg-slate-800 overflow-hidden">
                <div ref={ersFillRef} className="h-full w-full bg-cyan-400" />
              </div>
              <span ref={ersPctRef} className="font-mono-tech text-[9px] font-bold text-cyan-200">
                100%
              </span>
            </div>
            <div
              ref={overtakeBarRef}
              className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/60 text-[8px] font-mono-tech font-bold text-emerald-300 tracking-wider"
            >
              OVERTAKE
            </div>
          </div>
        </div>

        {/* RIGHT OF CENTRE: THROTTLE / DEPLOY Vertical Segmented Bar */}
        <div className="flex flex-col items-center gap-1 px-1.5">
          <div className="text-[9px] font-mono-tech font-bold tracking-wider text-emerald-400">
            THROTTLE
          </div>
          <div className="flex flex-col-reverse gap-[2.5px] h-20 w-3.5 p-0.5 rounded bg-black/50 border border-emerald-400/25">
            {Array.from({ length: SEG_COUNT }).map((_, i) => (
              <div
                key={i}
                ref={(el) => {
                  throttleSegRefs.current[i] = el;
                }}
                className="flex-1 rounded-[1px] bg-white/10 transition-colors duration-75"
              />
            ))}
          </div>
          <div
            ref={deployLabelRef}
            className="text-[8px] font-mono-tech font-bold tracking-wider text-emerald-300 uppercase"
          >
            DEPLOY
          </div>
        </div>

        {/* FAR RIGHT: Curved RPM Arc (x1000) + Gear Row (N, 1..8) + Active Aero / DRS */}
        <div className="flex flex-col items-end justify-between gap-1.5 min-w-[172px] pl-3 border-l border-cyan-400/15">
          <div className="relative w-40 h-14 flex items-end justify-end">
            <svg viewBox="0 0 180 72" className="w-40 h-14 overflow-visible">
              <path
                d="M 12 62 Q 90 6 168 62"
                fill="none"
                stroke="rgba(255,255,255,0.12)"
                strokeWidth="8"
                strokeLinecap="round"
              />
              <path
                ref={rpmArcRef}
                d="M 12 62 Q 90 6 168 62"
                fill="none"
                stroke="#22c55e"
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={198}
                strokeDashoffset={198}
              />
            </svg>
            <div className="absolute inset-x-0 bottom-0 flex items-baseline justify-between px-2">
              <span className="font-mono-tech text-[9px] text-slate-400 uppercase">RPM x1000</span>
              <span ref={rpmValRef} className="font-mono-tech text-sm font-bold text-white">
                0.0k
              </span>
            </div>
          </div>

          {/* Gear Row: N, 1..8 */}
          <div className="flex items-center justify-between w-full px-1.5 py-1 rounded bg-black/45 border border-white/10 font-mono-tech text-xs font-black">
            {GEARS.map((g) => (
              <span
                key={g}
                ref={(el) => {
                  gearNodeRefs.current[g] = el;
                }}
                className="transition-transform duration-75"
              >
                {g}
              </span>
            ))}
          </div>

          {/* ACTIVE AERO / DRS Indicator */}
          <div
            ref={drsPillRef}
            className="w-full text-center px-2 py-1 rounded-full border text-[9px] font-mono-tech font-bold uppercase tracking-wider"
          >
            ACTIVE AERO // OFF
          </div>
        </div>
      </div>
    </div>
  );
};
