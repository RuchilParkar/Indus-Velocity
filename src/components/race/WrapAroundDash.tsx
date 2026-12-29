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
    const speedRingLen = 2 * Math.PI * 48;
    const rpmArcLen = 198;

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      if (now - lastDraw < 20) return; // ~50 Hz direct DOM update
      lastDraw = now;

      const d = dashDataRef.current;
      const kmh = Math.max(0, Math.round(d.speedKmh));
      const mph = Math.max(0, Math.round(d.speedKmh * 0.621371));
      const mainVal = speedUnit === 'mph' ? mph : kmh;
      const subVal = speedUnit === 'mph' ? `${kmh} km/h` : `${mph} mph`;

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

      // Active gear in row (N, 1..8)
      for (let i = 0; i < GEARS.length; i++) {
        const g = GEARS[i];
        const el = gearNodeRefs.current[g];
        if (!el) continue;
        const active = d.gear === g;
        el.style.color = active ? '#f4f5f7' : 'rgba(148,163,184,0.38)';
        el.style.backgroundColor = active ? '#e10600' : 'transparent';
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
              ? '#e10600'
              : rpm > 0.74
                ? '#facc15'
                : '#22c55e';
        rpmArcRef.current.style.stroke = stroke;
      }
      if (rpmValRef.current) {
        const rpmK = ((rpm * d.maxRpm) / 1000).toFixed(1);
        rpmValRef.current.textContent = `${rpmK}k`;
      }

      // Brake (blue + recharge) & Throttle (green + deploy) 12-segment bars
      const brakeLit = Math.round(Math.max(0, Math.min(1, d.brake)) * SEG_COUNT);
      for (let i = 0; i < SEG_COUNT; i++) {
        const seg = brakeSegRefs.current[i];
        if (!seg) continue;
        const on = i < brakeLit;
        seg.style.backgroundColor = on ? '#38bdf8' : 'rgba(255,255,255,0.08)';
      }
      if (rechargeLabelRef.current) {
        rechargeLabelRef.current.style.color =
          d.ersRecharging || d.brake > 0.08 ? '#38bdf8' : '#64748b';
      }

      const thrLit = Math.round(Math.max(0, Math.min(1, d.throttle)) * SEG_COUNT);
      for (let i = 0; i < SEG_COUNT; i++) {
        const seg = throttleSegRefs.current[i];
        if (!seg) continue;
        const on = i < thrLit;
        seg.style.backgroundColor = on ? '#22c55e' : 'rgba(255,255,255,0.08)';
      }
      if (deployLabelRef.current) {
        deployLabelRef.current.style.color =
          d.ersDeploying || d.throttle > 0.7 ? '#22c55e' : '#64748b';
      }

      // ERS battery & Boost / Overtake
      const ersPct = Math.round(Math.max(0, Math.min(1, d.ersRatio)) * 100);
      if (ersPctRef.current) ersPctRef.current.textContent = `${ersPct}%`;
      if (ersFillRef.current) {
        ersFillRef.current.style.width = `${ersPct}%`;
        ersFillRef.current.style.backgroundColor = ersPct < 20 ? '#f59e0b' : '#22c55e';
      }
      if (boostBarRef.current) {
        boostBarRef.current.style.opacity = d.boostReady ? '1' : '0.35';
        boostBarRef.current.style.borderColor = d.boostReady
          ? 'rgba(255,255,255,0.28)'
          : 'rgba(255,255,255,0.08)';
      }
      if (overtakeBarRef.current) {
        overtakeBarRef.current.style.opacity = d.overtakeActive ? '1' : '0.35';
        overtakeBarRef.current.style.borderColor = d.overtakeActive
          ? 'rgba(34,197,94,0.65)'
          : 'rgba(255,255,255,0.08)';
      }

      // Active Aero / DRS pill
      if (drsPillRef.current) {
        if (d.drsActive) {
          drsPillRef.current.textContent = 'DRS Open';
          drsPillRef.current.style.borderColor = 'rgba(34,197,94,0.75)';
          drsPillRef.current.style.color = '#4ade80';
          drsPillRef.current.style.backgroundColor = 'rgba(34,197,94,0.14)';
        } else if (d.drsAvailable) {
          drsPillRef.current.textContent = 'DRS Ready';
          drsPillRef.current.style.borderColor = 'rgba(255,255,255,0.25)';
          drsPillRef.current.style.color = '#f4f5f7';
          drsPillRef.current.style.backgroundColor = 'rgba(255,255,255,0.08)';
        } else {
          drsPillRef.current.textContent = 'Active Aero';
          drsPillRef.current.style.borderColor = 'rgba(255,255,255,0.08)';
          drsPillRef.current.style.color = '#64748b';
          drsPillRef.current.style.backgroundColor = 'rgba(255,255,255,0.03)';
        }
      }

      // Far-left telemetry info
      if (posTextRef.current) posTextRef.current.textContent = `P${d.position}/${d.totalRacers}`;
      if (tyreTextRef.current) {
        tyreTextRef.current.textContent = `${d.tyreCompound[0]} · ${d.tyrePct}%`;
      }
      if (fuelTextRef.current) {
        fuelTextRef.current.textContent = d.isRealRace ? `${d.fuelPct}%` : 'Full';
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
        className="pointer-events-none fixed bottom-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-4 px-5 py-2 rounded-lg bg-[#0b0d12]/90 border border-white/10"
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
          className="px-2.5 py-0.5 rounded border text-[10px] font-mono-tech font-semibold"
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
        className="pointer-events-none fixed bottom-2 left-1/2 -translate-x-1/2 z-20 flex items-center gap-3 px-3.5 py-2 rounded-xl bg-[#0b0d12]/90 border border-white/10"
      >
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
              strokeLinecap="round"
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

  // Compact Curved Motorsport Dash (quiet graphite chrome, gently angled left/right wings)
  return (
    <div
      data-testid="dash-wrap-around"
      style={{ perspective: '900px' }}
      className="pointer-events-none fixed bottom-2.5 left-1/2 -translate-x-1/2 z-20 w-[min(86vw,630px)]"
    >
      <div className="relative flex items-center justify-between gap-2.5">
        {/* FAR LEFT WING (slightly bent inward) */}
        <div
          style={{ transform: 'rotateY(12deg) translateY(3px)' }}
          className="flex flex-col justify-between gap-1.5 min-w-[118px] px-3 py-2 rounded-l-[22px] rounded-r-lg bg-[#0b0d12]/88 backdrop-blur-md border border-white/[0.09]"
        >
          <div className="flex items-center justify-between gap-1.5">
            <span className="font-body text-[11px] font-semibold text-[#f4f5f7] truncate max-w-[68px]">
              {dashDataRef.current.driverName}
            </span>
            <span ref={posTextRef} className="font-mono-tech text-[11px] font-bold text-[#e10600]">
              P1/6
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5 text-[10px] font-mono-tech">
            <div>
              <div className="text-[9px] font-body text-[#64748b]">Tyre</div>
              <div ref={tyreTextRef} className="text-[#f4f5f7] font-semibold">
                M · 100%
              </div>
            </div>
            <div>
              <div className="text-[9px] font-body text-[#64748b]">Fuel</div>
              <div ref={fuelTextRef} className="text-[#f4f5f7] font-semibold">
                100%
              </div>
            </div>
          </div>
          <div ref={sectorTextRef} className="text-[10px] font-body font-medium text-[#94a3b8]">
            Sector 1
          </div>
        </div>

        {/* CENTER TELEMETRY CLUSTER (Brake + Speed Ring + Throttle) */}
        <div className="flex items-center gap-3 px-4 py-2 rounded-2xl bg-[#0b0d12]/90 backdrop-blur-md border border-white/[0.09]">
          {/* Brake / Recharge */}
          <div className="flex flex-col items-center gap-0.5">
            <div className="text-[9px] font-body font-medium text-[#94a3b8]">Brake</div>
            <div className="flex flex-col-reverse gap-[1.5px] h-14 w-2.5 p-0.5 rounded bg-black/40 border border-white/[0.07]">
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
            <div ref={rechargeLabelRef} className="text-[8px] font-body font-medium text-[#64748b]">
              Rech
            </div>
          </div>

          {/* Center Speed Ring + Boost/ERS/Overtake */}
          <div className="flex flex-col items-center justify-center">
            <div className="relative w-20 h-20 flex flex-col items-center justify-center">
              <svg viewBox="0 0 120 120" className="absolute inset-0 w-full h-full -rotate-90">
                <circle
                  cx="60"
                  cy="60"
                  r="48"
                  fill="#090b10"
                  stroke="rgba(255,255,255,0.08)"
                  strokeWidth="6"
                />
                <circle
                  ref={speedRingRef}
                  cx="60"
                  cy="60"
                  r="48"
                  fill="none"
                  stroke="#e10600"
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray={2 * Math.PI * 48}
                  strokeDashoffset={2 * Math.PI * 48}
                />
              </svg>
              <div
                ref={primarySpeedRef}
                className="relative font-mono-tech text-2xl font-bold text-[#f4f5f7] tabular-nums leading-none"
              >
                0
              </div>
              <div
                ref={primaryUnitRef}
                className="relative font-mono-tech text-[8px] font-semibold text-[#94a3b8] mt-0.5"
              >
                {speedUnit === 'mph' ? 'MPH' : 'KM/H'}
              </div>
              <div
                ref={secondarySpeedRef}
                className="relative font-mono-tech text-[8px] text-[#64748b]"
              >
                0 mph
              </div>
            </div>

            <div className="flex items-center gap-1.5 mt-1">
              <div
                ref={boostBarRef}
                className="px-1.5 py-0.5 rounded bg-white/[0.04] border border-white/10 text-[9px] font-body font-medium text-[#cbd5e1]"
              >
                Boost
              </div>
              <div className="flex items-center gap-1 bg-black/40 border border-white/[0.08] rounded px-1 py-0.5">
                <div className="w-5 h-1.5 rounded-[1px] bg-slate-800 overflow-hidden">
                  <div ref={ersFillRef} className="h-full w-full bg-[#22c55e]" />
                </div>
                <span ref={ersPctRef} className="font-mono-tech text-[9px] font-semibold text-[#e2e8f0]">
                  100%
                </span>
              </div>
              <div
                ref={overtakeBarRef}
                className="px-1.5 py-0.5 rounded bg-white/[0.04] border border-white/10 text-[9px] font-body font-medium text-[#cbd5e1]"
              >
                Ovt
              </div>
            </div>
          </div>

          {/* Throttle / Deploy */}
          <div className="flex flex-col items-center gap-0.5">
            <div className="text-[9px] font-body font-medium text-[#94a3b8]">Thr</div>
            <div className="flex flex-col-reverse gap-[1.5px] h-14 w-2.5 p-0.5 rounded bg-black/40 border border-white/[0.07]">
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
            <div ref={deployLabelRef} className="text-[8px] font-body font-medium text-[#64748b]">
              Deploy
            </div>
          </div>
        </div>

        {/* FAR RIGHT WING (slightly bent inward): RPM Arc + Gear Row + Active Aero */}
        <div
          style={{ transform: 'rotateY(-12deg) translateY(3px)' }}
          className="flex flex-col items-end justify-between gap-1.5 min-w-[144px] px-3 py-2 rounded-r-[22px] rounded-l-lg bg-[#0b0d12]/88 backdrop-blur-md border border-white/[0.09]"
        >
          <div className="relative w-32 h-11 flex items-end justify-end">
            <svg viewBox="0 0 180 72" className="w-32 h-11 overflow-visible">
              <path
                d="M 12 62 Q 90 6 168 62"
                fill="none"
                stroke="rgba(255,255,255,0.10)"
                strokeWidth="7"
                strokeLinecap="round"
              />
              <path
                ref={rpmArcRef}
                d="M 12 62 Q 90 6 168 62"
                fill="none"
                stroke="#22c55e"
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={198}
                strokeDashoffset={198}
              />
            </svg>
            <div className="absolute inset-x-0 -bottom-0.5 flex items-baseline justify-between px-0.5">
              <span className="font-body text-[9px] text-[#64748b]">RPM</span>
              <span ref={rpmValRef} className="font-mono-tech text-[11px] font-bold text-[#f4f5f7]">
                0.0k
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between w-full px-1 py-0.5 rounded bg-black/40 border border-white/[0.07] font-mono-tech text-[10px] font-bold">
            {GEARS.map((g) => (
              <span
                key={g}
                ref={(el) => {
                  gearNodeRefs.current[g] = el;
                }}
                className="px-1 py-0.5 rounded-[2px] leading-none"
              >
                {g}
              </span>
            ))}
          </div>

          <div
            ref={drsPillRef}
            className="w-full text-center px-2 py-0.5 rounded border text-[9px] font-body font-semibold"
          >
            Active Aero
          </div>
        </div>
      </div>
    </div>
  );
};
