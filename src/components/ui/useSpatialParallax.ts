import { useEffect, useRef, useState } from 'react';

export interface SpatialParallaxState {
  rx: number; // rotateX deg (-4.5 .. 4.5)
  ry: number; // rotateY deg (-4.5 .. 4.5)
  hx: number; // highlight X % (0 .. 100)
  hy: number; // highlight Y % (0 .. 100)
}

const MAX_TILT_DEG = 4.5;

/**
 * Subtle spatial parallax driven by mouse pointer, mobile device orientation,
 * and connected gamepad sticks. Respects `prefers-reduced-motion`.
 */
export function useSpatialParallax(enabled = true): SpatialParallaxState {
  const [tilt, setTilt] = useState<SpatialParallaxState>({ rx: 0, ry: 0, hx: 30, hy: 20 });
  const targetRef = useRef({ nx: 0, ny: 0 });
  const currentRef = useRef({ nx: 0, ny: 0 });

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;
    const reduced =
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    if (reduced) return;

    const onPointerMove = (e: PointerEvent) => {
      const w = window.innerWidth || 1;
      const h = window.innerHeight || 1;
      targetRef.current.nx = Math.max(-1, Math.min(1, (e.clientX / w - 0.5) * 2));
      targetRef.current.ny = Math.max(-1, Math.min(1, (e.clientY / h - 0.5) * 2));
    };

    const onDeviceOrientation = (e: DeviceOrientationEvent) => {
      if (e.gamma == null || e.beta == null) return;
      targetRef.current.nx = Math.max(-1, Math.min(1, e.gamma / 30));
      targetRef.current.ny = Math.max(-1, Math.min(1, (e.beta - 35) / 30));
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('deviceorientation', onDeviceOrientation, { passive: true });

    let rafId = 0;
    let lastUpdate = 0;
    const tick = (now: number) => {
      // Sample gamepad stick lightly if connected
      const pads = navigator.getGamepads?.();
      if (pads) {
        for (let i = 0; i < pads.length; i++) {
          const gp = pads[i];
          if (gp && gp.connected) {
            const ax = gp.axes[2] ?? gp.axes[0] ?? 0;
            const ay = gp.axes[3] ?? gp.axes[1] ?? 0;
            if (Math.abs(ax) > 0.14 || Math.abs(ay) > 0.14) {
              targetRef.current.nx = Math.max(-1, Math.min(1, ax));
              targetRef.current.ny = Math.max(-1, Math.min(1, ay));
            }
            break;
          }
        }
      }

      currentRef.current.nx += (targetRef.current.nx - currentRef.current.nx) * 0.1;
      currentRef.current.ny += (targetRef.current.ny - currentRef.current.ny) * 0.1;

      if (now - lastUpdate > 32) {
        lastUpdate = now;
        const { nx, ny } = currentRef.current;
        setTilt({
          rx: Number((-ny * MAX_TILT_DEG).toFixed(2)),
          ry: Number((nx * MAX_TILT_DEG).toFixed(2)),
          hx: Number((50 + nx * 28).toFixed(1)),
          hy: Number((50 + ny * 28).toFixed(1)),
        });
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('deviceorientation', onDeviceOrientation);
    };
  }, [enabled]);

  return tilt;
}
