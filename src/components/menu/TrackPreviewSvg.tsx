import React, { useMemo } from 'react';
import * as THREE from 'three';
import { CircuitTrack } from '../../types/game';

interface TrackPreviewSvgProps {
  track: CircuitTrack;
  className?: string;
  showStartMarker?: boolean;
}

export const TrackPreviewSvg: React.FC<TrackPreviewSvgProps> = ({
  track,
  className = '',
  showStartMarker = true,
}) => {
  const { pathD, startPt, sectorPt } = useMemo(() => {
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
    const pad = 18;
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
    const d =
      mapped.map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`).join(' ') +
      ' Z';

    return {
      pathD: d,
      startPt: mapped[0],
      sectorPt: mapped[Math.floor(mapped.length * 0.35)],
    };
  }, [track]);

  return (
    <svg
      viewBox="0 0 320 220"
      className={`w-full h-full ${className}`}
      role="img"
      aria-label={`${track.name} circuit layout`}
    >
      {/* Subtle blueprint grid */}
      <defs>
        <pattern id={`grid-${track.id}`} width="20" height="20" patternUnits="userSpaceOnUse">
          <path
            d="M 20 0 L 0 0 0 20"
            fill="none"
            stroke="rgba(255,255,255,0.04)"
            strokeWidth="1"
          />
        </pattern>
      </defs>
      <rect width="320" height="220" fill={`url(#grid-${track.id})`} />

      {/* Outer asphalt shoulder */}
      <path
        d={pathD}
        fill="none"
        stroke="rgba(255,255,255,0.12)"
        strokeWidth="14"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {/* Main circuit ribbon */}
      <path
        d={pathD}
        fill="none"
        stroke="#272C37"
        strokeWidth="9"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {/* Crisp white centerline */}
      <path
        d={pathD}
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="2.4"
        strokeLinejoin="round"
        strokeLinecap="round"
      />

      {/* Sector 1 highlight */}
      {showStartMarker && (
        <>
          <circle cx={sectorPt.x} cy={sectorPt.y} r="4.5" fill="#9CA3AF" stroke="#090A0C" strokeWidth="1.5" />
          <circle cx={startPt.x} cy={startPt.y} r="6.5" fill="#E10600" stroke="#FFFFFF" strokeWidth="2" />
        </>
      )}
    </svg>
  );
};
