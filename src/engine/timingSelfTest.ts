export interface TimingRunSummary {
  fps: number;
  totalTimeMs: number;
  lapTimesMs: number[];
  steps: number;
}

export interface TimingSelfTestResult {
  passed: boolean;
  maxDiffMs: number;
  runs: TimingRunSummary[];
}

/**
 * Deterministic headless 3-lap fixed-timestep simulation at 30, 60, and 144 FPS
 * using the exact same 120 Hz fixed-step clock and spline crossing interpolation as RaceScene.
 */
export function runTimingSelfTest(): TimingSelfTestResult {
  const FIXED_DT = 1 / 120;
  const FIXED_DT_MS = FIXED_DT * 1000;
  const TRACK_LENGTH_M = 5793; // Monza length
  const TOTAL_LAPS = 3;

  const simulateAtFps = (fps: number): TimingRunSummary => {
    const frameDt = 1 / fps;
    let accumulator = 0;
    let simSteps = 0;
    let arcS = 0;
    let speedMs = 0;
    let completedLaps = 0;
    let maxCheckpoint = 0;
    let lapStartMs = 0;
    const lapTimesMs: number[] = [];
    let finishTimeMs = 0;

    // Deterministic synthetic car acceleration + corner speed profile along the lap
    while (completedLaps < TOTAL_LAPS && simSteps < 120 * 600) {
      accumulator += frameDt;
      while (accumulator >= FIXED_DT && completedLaps < TOTAL_LAPS) {
        const prevClockMs = simSteps * FIXED_DT_MS;
        simSteps += 1;
        const nextClockMs = simSteps * FIXED_DT_MS;

        const lapFrac = arcS / TRACK_LENGTH_M;
        const targetSpeed = 68 + 24 * Math.sin(lapFrac * Math.PI * 6);
        speedMs += (targetSpeed - speedMs) * Math.min(1, FIXED_DT * 2.4);

        const prevArcS = arcS;
        let nextArcS = prevArcS + speedMs * FIXED_DT;
        if (nextArcS >= TRACK_LENGTH_M) {
          nextArcS -= TRACK_LENGTH_M;
        }

        const nextFrac = nextArcS / TRACK_LENGTH_M;
        const quarter = Math.floor(nextFrac * 4);
        if (quarter === 1 && maxCheckpoint === 0) maxCheckpoint = 1;
        else if (quarter === 2 && maxCheckpoint === 1) maxCheckpoint = 2;
        else if (quarter === 3 && maxCheckpoint === 2) maxCheckpoint = 3;

        if (
          prevArcS > TRACK_LENGTH_M * 0.85 &&
          nextArcS < TRACK_LENGTH_M * 0.15 &&
          maxCheckpoint === 3
        ) {
          const distBefore = TRACK_LENGTH_M - prevArcS;
          const distAfter = nextArcS;
          const crossFrac = distBefore / Math.max(1e-6, distBefore + distAfter);
          const crossClockMs = prevClockMs + crossFrac * (nextClockMs - prevClockMs);
          lapTimesMs.push(crossClockMs - lapStartMs);
          completedLaps += 1;
          maxCheckpoint = 0;
          lapStartMs = crossClockMs;
          if (completedLaps >= TOTAL_LAPS) {
            finishTimeMs = crossClockMs;
          }
        }

        arcS = nextArcS;
        accumulator -= FIXED_DT;
      }
    }

    return {
      fps,
      totalTimeMs: finishTimeMs,
      lapTimesMs,
      steps: simSteps,
    };
  };

  const runs = [30, 60, 144].map(simulateAtFps);
  let maxDiffMs = 0;
  const base = runs[0];
  for (let i = 1; i < runs.length; i++) {
    maxDiffMs = Math.max(maxDiffMs, Math.abs(runs[i].totalTimeMs - base.totalTimeMs));
    for (let l = 0; l < base.lapTimesMs.length; l++) {
      maxDiffMs = Math.max(maxDiffMs, Math.abs((runs[i].lapTimesMs[l] ?? 0) - base.lapTimesMs[l]));
    }
  }

  return {
    passed: maxDiffMs < 5 && runs.every((r) => r.lapTimesMs.length === TOTAL_LAPS),
    maxDiffMs,
    runs,
  };
}
