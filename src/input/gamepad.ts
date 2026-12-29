import { useEffect, useState } from 'react';
import { TyreCompound } from '../types/game';
import { soundEngine } from '../audio/soundEngine';

export interface RacingGamepadState {
  connected: boolean;
  name: string;
  throttle: number;
  brake: number;
  steer: number;
  drs: boolean;
  gearUpPressed: boolean;
  gearDownPressed: boolean;
  pausePressed: boolean;
  cameraPressed: boolean;
  resetPressed: boolean;
  pitPressed: boolean;
  pitCompound: TyreCompound | null;
  lookX: number;
  lookBack: boolean;
}

export interface ConnectedGamepadInfo {
  connected: boolean;
  name: string;
}

export function findActiveGamepad(): Gamepad | null {
  if (typeof navigator === 'undefined' || !navigator.getGamepads) return null;
  let pads: (Gamepad | null)[];
  try {
    pads = navigator.getGamepads();
  } catch {
    return null;
  }
  let fallback: Gamepad | null = null;
  for (let i = 0; i < pads.length; i++) {
    const pad = pads[i];
    if (pad && pad.connected) {
      if (pad.mapping === 'standard') return pad;
      if (!fallback) fallback = pad;
    }
  }
  return fallback;
}

function formatGamepadName(rawId: string): string {
  const cleaned = rawId.replace(/\s*\(.*?\)\s*/g, '').trim();
  if (!cleaned) return 'Controller';
  return cleaned.length > 26 ? `${cleaned.slice(0, 24)}…` : cleaned;
}

function applyStickCurve(raw: number, deadzone = 0.13): number {
  const abs = Math.abs(raw);
  if (abs <= deadzone) return 0;
  const normalized = Math.min(1, (abs - deadzone) / (1 - deadzone));
  return Math.sign(raw) * Math.pow(normalized, 1.25);
}

/**
 * Creates a frame-by-frame gamepad reader with rising-edge tracking for discrete actions.
 */
export function createRacingGamepadReader() {
  let prevButtons: boolean[] = [];
  let initialized = false;

  return function readRacingGamepad(): RacingGamepadState {
    const gp = findActiveGamepad();
    if (!gp) {
      prevButtons = [];
      initialized = false;
      return {
        connected: false,
        name: '',
        throttle: 0,
        brake: 0,
        steer: 0,
        drs: false,
        gearUpPressed: false,
        gearDownPressed: false,
        pausePressed: false,
        cameraPressed: false,
        resetPressed: false,
        pitPressed: false,
        pitCompound: null,
        lookX: 0,
        lookBack: false,
      };
    }

    const pressed = (idx: number): boolean => Boolean(gp.buttons[idx]?.pressed);
    const value = (idx: number): number => gp.buttons[idx]?.value ?? 0;
    const justPressed = (idx: number): boolean => initialized && pressed(idx) && !prevButtons[idx];

    const analogThrottle = value(7) > 0.05 ? value(7) : 0;
    const analogBrake = value(6) > 0.05 ? value(6) : 0;
    const throttle = Math.max(analogThrottle, pressed(0) ? 1 : 0);
    const brake = Math.max(analogBrake, pressed(2) ? 1 : 0);

    const stickSteer = -applyStickCurve(gp.axes[0] ?? 0);
    const dpadSteer = (pressed(14) ? 1 : 0) - (pressed(15) ? 1 : 0);
    const steer = Math.max(-1, Math.min(1, stickSteer + dpadSteer));

    let pitCompound: TyreCompound | null = null;
    if (justPressed(14)) pitCompound = 'Soft';
    else if (justPressed(12) || justPressed(13)) pitCompound = 'Medium';
    else if (justPressed(15)) pitCompound = 'Hard';

    const state: RacingGamepadState = {
      connected: true,
      name: formatGamepadName(gp.id),
      throttle,
      brake,
      steer,
      drs: pressed(1) || pressed(5),
      gearUpPressed: justPressed(12),
      gearDownPressed: justPressed(13),
      pausePressed: justPressed(9),
      cameraPressed: justPressed(3),
      resetPressed: justPressed(8),
      pitPressed: justPressed(4),
      pitCompound,
      lookX: applyStickCurve(gp.axes[2] ?? 0, 0.16),
      lookBack: pressed(11) || (gp.axes[3] ?? 0) > 0.65,
    };

    prevButtons = gp.buttons.map((b) => Boolean(b?.pressed));
    initialized = true;
    return state;
  };
}

let lastRumbleTime = 0;

/**
 * Triggers dual-rumble feedback when supported by the connected controller.
 */
export function triggerGamepadRumble(durationMs = 110, weakMagnitude = 0.25, strongMagnitude = 0.4): void {
  const now = performance.now();
  if (now - lastRumbleTime < 140) return;
  const gp = findActiveGamepad() as
    | (Gamepad & {
        vibrationActuator?: {
          playEffect?: (
            type: string,
            params: {
              startDelay: number;
              duration: number;
              weakMagnitude: number;
              strongMagnitude: number;
            }
          ) => Promise<unknown>;
        };
      })
    | null;
  if (!gp?.vibrationActuator?.playEffect) return;
  lastRumbleTime = now;
  try {
    void gp.vibrationActuator.playEffect('dual-rumble', {
      startDelay: 0,
      duration: durationMs,
      weakMagnitude,
      strongMagnitude,
    });
  } catch {
    // Ignore unsupported vibration API errors
  }
}

/**
 * React hook exposing live controller connection state.
 */
export function useConnectedGamepad(): ConnectedGamepadInfo {
  const [info, setInfo] = useState<ConnectedGamepadInfo>(() => {
    const gp = findActiveGamepad();
    return gp ? { connected: true, name: formatGamepadName(gp.id) } : { connected: false, name: '' };
  });

  useEffect(() => {
    const sync = () => {
      const gp = findActiveGamepad();
      setInfo(gp ? { connected: true, name: formatGamepadName(gp.id) } : { connected: false, name: '' });
    };
    window.addEventListener('gamepadconnected', sync);
    window.addEventListener('gamepaddisconnected', sync);
    return () => {
      window.removeEventListener('gamepadconnected', sync);
      window.removeEventListener('gamepaddisconnected', sync);
    };
  }, []);

  return info;
}

type Direction = 'up' | 'down' | 'left' | 'right';

function getFocusableElements(): HTMLElement[] {
  const nodes = Array.from(
    document.querySelectorAll<HTMLElement>(
      'button:not(:disabled), input:not(:disabled), [tabindex]:not([tabindex="-1"])'
    )
  );
  return nodes.filter((el) => {
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    const style = window.getComputedStyle(el);
    return style.visibility !== 'hidden' && style.display !== 'none';
  });
}

function moveSpatialFocus(dir: Direction) {
  const candidates = getFocusableElements();
  if (candidates.length === 0) return;

  const active = document.activeElement as HTMLElement | null;
  if (!active || !candidates.includes(active)) {
    candidates[0].focus();
    candidates[0].scrollIntoView({ block: 'nearest' });
    soundEngine.playHover();
    return;
  }

  // Handle slider adjustment when focused on a range input
  if (active instanceof HTMLInputElement && active.type === 'range' && (dir === 'left' || dir === 'right')) {
    const currentVal = Number(active.value);
    const min = Number(active.min || 0);
    const max = Number(active.max || 100);
    const nextVal = Math.max(min, Math.min(max, currentVal + (dir === 'right' ? 5 : -5)));
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
    if (setter) {
      setter.call(active, String(nextVal));
      active.dispatchEvent(new Event('input', { bubbles: true }));
    }
    return;
  }

  const aRect = active.getBoundingClientRect();
  const ax = aRect.left + aRect.width / 2;
  const ay = aRect.top + aRect.height / 2;

  let bestEl: HTMLElement | null = null;
  let bestScore = Infinity;

  for (const el of candidates) {
    if (el === active) continue;
    const rect = el.getBoundingClientRect();
    const bx = rect.left + rect.width / 2;
    const by = rect.top + rect.height / 2;
    const dx = bx - ax;
    const dy = by - ay;

    const valid =
      (dir === 'up' && dy < -8) ||
      (dir === 'down' && dy > 8) ||
      (dir === 'left' && dx < -8) ||
      (dir === 'right' && dx > 8);
    if (!valid) continue;

    const primary = dir === 'up' || dir === 'down' ? Math.abs(dy) : Math.abs(dx);
    const secondary = dir === 'up' || dir === 'down' ? Math.abs(dx) : Math.abs(dy);
    const score = primary + secondary * 2.1;
    if (score < bestScore) {
      bestScore = score;
      bestEl = el;
    }
  }

  if (bestEl) {
    bestEl.focus();
    bestEl.scrollIntoView({ block: 'nearest' });
    soundEngine.playHover();
  }
}

/**
 * Enables D-pad / Left-Stick spatial navigation and A/B actions across menus and modals.
 */
export function useMenuGamepadNavigation(active: boolean) {
  useEffect(() => {
    if (!active) return;

    let prevA = false;
    let prevB = false;
    let lastNavAt = 0;

    const tick = () => {
      const gp = findActiveGamepad();
      if (!gp) {
        prevA = false;
        prevB = false;
        return;
      }

      const pressed = (idx: number) => Boolean(gp.buttons[idx]?.pressed);
      const axX = gp.axes[0] ?? 0;
      const axY = gp.axes[1] ?? 0;
      const now = performance.now();

      let dir: Direction | null = null;
      if (pressed(12) || axY < -0.6) dir = 'up';
      else if (pressed(13) || axY > 0.6) dir = 'down';
      else if (pressed(14) || axX < -0.6) dir = 'left';
      else if (pressed(15) || axX > 0.6) dir = 'right';

      if (dir && now - lastNavAt >= 185) {
        lastNavAt = now;
        soundEngine.unlock();
        moveSpatialFocus(dir);
      }

      const aNow = pressed(0);
      if (aNow && !prevA) {
        soundEngine.unlock();
        const focused = document.activeElement as HTMLElement | null;
        const candidates = getFocusableElements();
        if (focused && candidates.includes(focused)) {
          focused.click();
        } else if (candidates.length > 0) {
          candidates[0].focus();
        }
      }
      prevA = aNow;

      const bNow = pressed(1);
      if (bNow && !prevB) {
        const backBtn = document.querySelector<HTMLElement>('[data-gamepad-back="true"]');
        if (backBtn && !backBtn.hasAttribute('disabled')) {
          backBtn.click();
        }
      }
      prevB = bNow;
    };

    const id = window.setInterval(tick, 50);
    return () => window.clearInterval(id);
  }, [active]);
}
