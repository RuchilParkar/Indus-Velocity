import { FORMULA_CARS } from '../data/cars';
import {
  ALL_WEATHER_MODES,
  WEATHER_PRESETS,
  createDynamicWeatherState,
  stepDynamicWeather,
} from '../data/weather';
import { createInitialCarDynamicState, stepCarDynamics } from './carPhysics';
import { WeatherMode } from '../types/game';

export interface WeatherStateTestResult {
  weather: WeatherMode;
  passed: boolean;
  steps: number;
  maxStepMs: number;
  minTempC: number;
  maxTempC: number;
  finalWearPct: number;
  reason?: string;
}

export interface WeatherSelfTestReport {
  passed: boolean;
  results: WeatherStateTestResult[];
}

/**
 * Simulates 3 laps (~240 s at 120 Hz) in each of the 9 weather states and fails
 * on NaN/Infinity values, invalid tyre temperatures/wear, or frame-step CPU spikes.
 */
export function runWeatherSelfTest(): WeatherSelfTestReport {
  const car = FORMULA_CARS[0];
  const upgrades = { engine: 1, aero: 1, chassis: 1, brakes: 1 };
  const driverOpts = {
    handlingPreset: 'Normal' as const,
    transmissionMode: 'Automatic' as const,
    absEnabled: true,
    brakeBiasPct: 56,
    steeringSensitivity: 100,
  };
  const dt = 1 / 120;
  const lapSec = 80;
  const totalSteps = Math.round(lapSec * 3 * 120); // 3 laps @ 120 Hz = 28,800 steps per weather state
  const results: WeatherStateTestResult[] = [];

  for (const weather of ALL_WEATHER_MODES) {
    const preset = WEATHER_PRESETS[weather];
    const dynWeather = createDynamicWeatherState(weather, false);
    const dyn = createInitialCarDynamicState(0, 'Medium');
    dyn.tyreCompound =
      preset.targetWetness > 0.65
        ? 'Full Wet'
        : preset.targetWetness > 0.25
          ? 'Intermediate'
          : 'Medium';

    let maxStepMs = 0;
    let minTempC = Infinity;
    let maxTempC = -Infinity;
    let failReason: string | undefined;

    for (let i = 0; i < totalSteps; i++) {
      const t0 = performance.now();
      const phase = (i % 720) / 720;
      const throttle = phase < 0.72 ? 1 : 0;
      const brake = phase >= 0.72 && phase < 0.88 ? 0.85 : 0;
      const steerInput = phase >= 0.78 ? Math.sin(phase * Math.PI * 4) * 0.65 : 0;

      stepDynamicWeather(dynWeather, false, dt);
      stepCarDynamics(
        dyn,
        {
          throttle,
          brake,
          steerInput,
          drs: phase < 0.45 && preset.targetWetness <= 0.18,
          gearUpPressed: false,
          gearDownPressed: false,
        },
        {
          surface: 'asphalt',
          isWet: preset.targetWetness > 0.18 || preset.rainIntensity > 0.12,
          wetness: preset.targetWetness,
          puddleFactor: preset.targetWetness > 0.4 ? 0.25 : 0,
          hasSlipstream: false,
          inSprayWake: preset.rainIntensity > 0.3 && phase < 0.3,
          powerMultiplier: 1,
          steeringMultiplier: 1,
          gripMultiplier: 1,
          applyRealRaceWear: true,
        },
        car.specs,
        car.physics,
        upgrades,
        driverOpts,
        dt
      );
      const elapsedMs = performance.now() - t0;
      if (elapsedMs > maxStepMs) maxStepMs = elapsedMs;

      if (
        !Number.isFinite(dyn.speedMs) ||
        !Number.isFinite(dyn.yaw) ||
        !Number.isFinite(dyn.rpm) ||
        dyn.wheelTempsC.some((t) => !Number.isFinite(t)) ||
        dyn.wheelWearPct.some((w) => !Number.isFinite(w))
      ) {
        failReason = `Non-finite state at step ${i}`;
        break;
      }

      for (let w = 0; w < 4; w++) {
        if (dyn.wheelTempsC[w] < minTempC) minTempC = dyn.wheelTempsC[w];
        if (dyn.wheelTempsC[w] > maxTempC) maxTempC = dyn.wheelTempsC[w];
      }
    }

    if (!failReason && maxStepMs > 16.6) {
      failReason = `Step CPU spike ${maxStepMs.toFixed(2)} ms (> 16.6 ms)`;
    }

    results.push({
      weather,
      passed: !failReason,
      steps: totalSteps,
      maxStepMs: +maxStepMs.toFixed(3),
      minTempC: +minTempC.toFixed(1),
      maxTempC: +maxTempC.toFixed(1),
      finalWearPct: +Math.min(...dyn.wheelWearPct).toFixed(1),
      reason: failReason,
    });
  }

  return {
    passed: results.every((r) => r.passed),
    results,
  };
}
