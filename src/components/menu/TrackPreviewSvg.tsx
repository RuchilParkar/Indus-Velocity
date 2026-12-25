import React, { useMemo } from 'react';
import * as THREE from 'three';
import { CircuitTrack } from '../../types/game';

interface TrackPreviewSvgProps {
  track: CircuitTrack;
  className?: string;
  showStartMarker?: boolean;
  showSectors?: boolean;
}

export const TrackPreviewSvg: React.FC<TrackPreviewSvgProps> = ({
  track,
  className = '',
  showStartMarker = true,
  showSectors = true,
}) => {
  const { fullPathD, s1PathD, s2PathD, s3PathD, startPt, s1Pt, s2Pt } = useMemo(() => {
    const pts = track.waypoints.map((w) => new THREE.Vector3(w.x, 0, w.z));
    const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal', 0.5);
    const sampled = curve.getSpacedPoints(180);

    const xs = sampled.map((p) => p.x);
    const zs = sampled.map((p) => p.z);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minZ = Math.min(...zs);
    const maxZ = Math.max(...zs);

    const width = maxX - minX || 1;
    const height = maxZ - minZ || 1;
    const pad = 22;
    const viewW = 320 - pad * 2;
    const viewH = 220 - pad * 2;
    const scale = Math.min(viewW / width, viewH / height);

    const offsetX = (320 - width * scale) / 2;
    const offsetY = (220 - height * scale) / 2;

    const project = (p: THREE.Vector3) => ({
      x: (p.x - minX) * scale + offsetX,
      y: (p.z - minZ) * scale + offsetY,
    });

    const mapped = sampled.map(project);
    const toD = (slice: Array<{ x: number; y: number }>, close = false) =>
      slice
        .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
        .join(' ') + (close ? ' Z' : '');

    const i1 = Math.floor(mapped.length * 0.34);
    const i2 = Math.floor(mapped.length * 0.67);

    return {
      fullPathD: toD(mapped, true),
      s1PathD: toD(mapped.slice(0, i1 + 1)),
      s2PathD: toD(mapped.slice(i1, i2 + 1)),
      s3PathD: toD([...mapped.slice(i2), mapped[0]]),
      startPt: mapped[0],
      s1Pt: mapped[i1],
      s2Pt: mapped[i2],
    };
  }, [track]);

  const filterId = `glow-${track.id}`;

  return (
    <svg
      viewBox="0 0 320 220"
      className={`w-full h-full ${className}`}
      role="img"
      aria-label={`${track.name} circuit layout`}
    >
      <defs>
        <pattern id={`grid-${track.id}`} width="20" height="20" patternUnits="userSpaceOnUse">
          <path
            d="M 20 0 L 0 0 0 20"
            fill="none"
            stroke="rgba(148,163,184,0.06)"
            strokeWidth="1"
          />
        </pattern>
        <filter id={filterId} x="-25%" y="-25%" width="150%" height="150%">
          <feGaussianBlur stdDeviation="2.6" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      <rect width="320" height="220" fill={`url(#grid-${track.id})`} />

      {/* Outer tarmac halo */}
      <path
        d={fullPathD}
        fill="none"
        stroke="rgba(255,255,255,0.09)"
        strokeWidth="15"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {/* Dark asphalt base */}
      <path
        d={fullPathD}
        fill="none"
        stroke="#101521"
        strokeWidth="10"
        strokeLinejoin="round"
        strokeLinecap="round"
      />

      {/* Sector-coloured glowing ribbon */}
      {showSectors ? (
        <g filter={showStartMarker ? `url(#${filterId})` : undefined}>
          <path
            d={s1PathD}
            fill="none"
            stroke="#22d3ee"
            strokeWidth="3.2"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <path
            d={s2PathD}
            fill="none"
            stroke="#f5b942"
            strokeWidth="3.2"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <path
            d={s3PathD}
            fill="none"
            stroke="#ff3b1f"
            strokeWidth="3.2"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        </g>
      ) : (
        <path
          d={fullPathD}
          fill="none"
          stroke="#e2e8f0"
          strokeWidth="2.8"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      )}

      {/* Animated racing line pulse */}
      {showStartMarker && (
        <path
          d={fullPathD}
          fill="none"
          stroke="#ffffff"
          strokeWidth="1.6"
          strokeDasharray="10 24"
          strokeLinecap="round"
          opacity="0.72"
        >
          <animate
            attributeName="stroke-dashoffset"
            from="34"
            to="0"
            dur="2.4s"
            repeatCount="indefinite"
          />
        </path>
      )}

      {/* Sector nodes & Start/Finish marker */}
      {showStartMarker && (
        <>
          <circle cx={s1Pt.x} cy={s1Pt.y} r="4.5" fill="#22d3ee" stroke="#080a0f" strokeWidth="1.5" />
          <circle cx={s2Pt.x} cy={s2Pt.y} r="4.5" fill="#f5b942" stroke="#080a0f" strokeWidth="1.5" />
          <circle cx={startPt.x} cy={startPt.y} r="8" fill="#ff2b1a" opacity="0.28">
            <animate attributeName="r" values="6;11;6" dur="1.8s" repeatCount="indefinite" />
            <animate attributeName="opacity" values="0.45;0.1;0.45" dur="1.8s" repeatCount="indefinite" />
          </circle>
          <circle cx={startPt.x} cy={startPt.y} r="5.8" fill="#ff2b1a" stroke="#ffffff" strokeWidth="2" />
        </>
      )}
    </svg>
  );
};
