import { useEffect, useState } from 'react';

export interface DeviceModeState {
  /** True only when primary input is coarse touch (not desktop touch-laptops using a mouse). */
  isTouchDevice: boolean;
  /** True when menus should render the native compact mobile UI (touch device or < 900px). */
  isCompactUi: boolean;
  isPortrait: boolean;
  viewportW: number;
  viewportH: number;
}

export function detectPrimaryTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia?.('(pointer: coarse)')?.matches ?? false;
  const fine = window.matchMedia?.('(pointer: fine)')?.matches ?? false;
  const touchCap =
    (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) || 'ontouchstart' in window;
  if (coarse) return true;
  if (touchCap && !fine) return true;
  return false;
}

export function syncAppHeightVar(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const h = window.visualViewport?.height ?? window.innerHeight;
  document.documentElement.style.setProperty('--app-height', `${Math.round(h)}px`);
}

export function tryHideAddressBar(): void {
  if (typeof window === 'undefined' || !detectPrimaryTouchDevice()) return;
  window.setTimeout(() => {
    try {
      window.scrollTo(0, 1);
    } catch {
      // Ignore restricted scroll environments
    }
  }, 60);
}

export function isIosSafariBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return isIos;
}

export function canUseFullscreenApi(): boolean {
  if (typeof document === 'undefined') return false;
  const el = document.documentElement as HTMLElement & {
    webkitRequestFullscreen?: () => Promise<void>;
  };
  return Boolean(
    document.fullscreenEnabled !== false &&
      (typeof el.requestFullscreen === 'function' || typeof el.webkitRequestFullscreen === 'function')
  );
}

export function isDocumentFullscreen(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as Document & { webkitFullscreenElement?: Element | null };
  return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
}

export async function toggleFullscreenSafe(): Promise<boolean> {
  if (typeof document === 'undefined') return false;
  try {
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void>;
    };
    const el = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void>;
    };
    if (doc.fullscreenElement || doc.webkitFullscreenElement) {
      if (typeof doc.exitFullscreen === 'function') await doc.exitFullscreen();
      else if (typeof doc.webkitExitFullscreen === 'function') await doc.webkitExitFullscreen();
      return false;
    }
    if (typeof el.requestFullscreen === 'function') {
      await el.requestFullscreen();
      return true;
    }
    if (typeof el.webkitRequestFullscreen === 'function') {
      await el.webkitRequestFullscreen();
      return true;
    }
  } catch {
    // Ignore blocked fullscreen calls
  }
  return false;
}

export async function requestImmersiveRaceMode(): Promise<void> {
  if (!detectPrimaryTouchDevice()) return;
  try {
    const el = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void>;
    };
    if (!isDocumentFullscreen()) {
      if (typeof el.requestFullscreen === 'function') {
        await el.requestFullscreen();
      } else if (typeof el.webkitRequestFullscreen === 'function') {
        await el.webkitRequestFullscreen();
      }
    }
  } catch {
    // Ignore fullscreen denial
  }
  try {
    const scr = window.screen as Screen & {
      orientation?: { lock?: (mode: string) => Promise<void> };
    };
    await scr.orientation?.lock?.('landscape');
  } catch {
    // Ignore unsupported orientation lock (e.g., iOS Safari or non-fullscreen desktop)
  }
}

function readDeviceState(): DeviceModeState {
  if (typeof window === 'undefined') {
    return {
      isTouchDevice: false,
      isCompactUi: false,
      isPortrait: false,
      viewportW: 1280,
      viewportH: 720,
    };
  }
  const w = Math.round(window.visualViewport?.width ?? window.innerWidth);
  const h = Math.round(window.visualViewport?.height ?? window.innerHeight);
  const isTouchDevice = detectPrimaryTouchDevice();
  return {
    isTouchDevice,
    isCompactUi: isTouchDevice || w < 900,
    isPortrait: h > w,
    viewportW: w,
    viewportH: h,
  };
}

export function useDeviceMode(): DeviceModeState {
  const [state, setState] = useState<DeviceModeState>(() => readDeviceState());

  useEffect(() => {
    const update = () => {
      syncAppHeightVar();
      setState((prev) => {
        const next = readDeviceState();
        if (
          prev.isTouchDevice === next.isTouchDevice &&
          prev.isCompactUi === next.isCompactUi &&
          prev.isPortrait === next.isPortrait &&
          prev.viewportW === next.viewportW &&
          prev.viewportH === next.viewportH
        ) {
          return prev;
        }
        return next;
      });
    };

    update();
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    window.visualViewport?.addEventListener('resize', update);
    const coarseMq = window.matchMedia?.('(pointer: coarse)');
    coarseMq?.addEventListener?.('change', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      window.visualViewport?.removeEventListener('resize', update);
      coarseMq?.removeEventListener?.('change', update);
    };
  }, []);

  return state;
}
