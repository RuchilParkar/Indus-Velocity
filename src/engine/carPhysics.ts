import { TYRE_COMPOUNDS } from '../data/cars';
import {
  CarPhysicsConfig,
  CarSpecs,
  CarUpgrades,
  HandlingPreset,
  TransmissionMode,
  TyreCompound,
} from '../types/game';

export type TrackSurfaceType = 'asphalt' | 'kerb' | 'runoff' | 'gravel' | 'grass';

export interface CarDynamicState {
  speedMs: number; // forward longitudinal velocity (m/s)
  vLat: number; // lateral velocity in car frame (m/s, +right)
  yaw: number; // world heading rad
  yawRate: number; // rad/s
  steerAngle: number; // front wheel angle rad
  gear: number; // 1..8 (or -1 reverse)
  rpm: number;
  rpmRatio: number; // 0..1
  shiftCooldown: number;
  tyreTempC: number;
  wheelTempsC: [number, number, number, number]; // FL, FR, RL, RR surface temp
  wheelCoreTempsC: [number, number, number, number]; // FL, FR, RL, RR core temp
  wheelWearPct: [number, number, number, number]; // FL, FR, RL, RR remaining life
  wheelFlatSpot: [number, number, number, number]; // FL, FR, RL, RR 0..1
  punctureWheel: number | null; // 0..3 or null
  tyreCliffActive: boolean;
  tyreBlistering: boolean;
  fuelPct: number;
  tyrePct: number;
  tyreCompound: TyreCompound;
  lastAx: number;
  lastAy: number;
  bodyPitch: number;
  bodyRoll: number;
  bodyBounce: number;
  slipAngleDeg: number;
  kerbIntensity: number;
  smokeStrength: number;
  rearSmokeStrength: number;
  frontSmokeStrength: number;
  bottomingSparkStrength: number;
  brakeGlow: number;
  absActive: boolean;
  tcActive: boolean;
}

export interface CarDriveControls {
  throttle: number; // 0..1
  brake: number; // 0..1
  steerInput: number; // -1 (left) .. +1 (right)
  drs: boolean;
  gearUpPressed?: boolean;
  gearDownPressed?: boolean;
}

export interface CarEnvironmentState {
  surface: TrackSurfaceType;
  isWet: boolean;
  wetness?: number; // 0..1 continuous section wetness
  puddleFactor: number; // 0..1 localized deep water on wet track
  hasSlipstream: boolean;
  inSprayWake?: boolean;
  powerMultiplier?: number; // e.g. 0.9 for Story Ch6 restricted chassis
  steeringMultiplier?: number; // e.g. 0.8 for Story Ch7 damaged steering
  gripMultiplier?: number; // e.g. 0.78 temporary crash grip loss / car damage
  applyRealRaceWear: boolean;
  speedCapMs?: number;
}

export interface CarAssistTuning {
  handlingPreset: HandlingPreset;
  transmissionMode: TransmissionMode;
  absEnabled: boolean;
  brakeBiasPct: number; // 48..66 (% front)
  steeringSensitivity?: number; // 50..150 (%)
}

export const SURFACE_PROPERTIES: Record<
  TrackSurfaceType,
  { gripMult: number; rollingDragMult: number; rumbleAmp: number }
> = {
  asphalt: { gripMult: 1.0, rollingDragMult: 1.0, rumbleAmp: 0.0 },
  kerb: { gripMult: 0.96, rollingDragMult: 1.08, rumbleAmp: 1.0 },
  runoff: { gripMult: 0.9, rollingDragMult: 1.16, rumbleAmp: 0.15 },
  gravel: { gripMult: 0.56, rollingDragMult: 3.6, rumbleAmp: 0.85 },
  grass: { gripMult: 0.68, rollingDragMult: 2.0, rumbleAmp: 0.5 },
};

const ASSIST_PRESET_TUNING: Record<
  HandlingPreset,
  { tc: number; stability: number; steerAssist: number }
> = {
  Beginner: { tc: 0.96, stability: 0.92, steerAssist: 0.72 },
  Normal: { tc: 0.82, stability: 0.78, steerAssist: 0.48 },
  Pro: { tc: 0.08, stability: 0.14, steerAssist: 0.0 },
};

export function createInitialCarDynamicState(
  yaw = 0,
  compound: TyreCompound = 'Medium'
): CarDynamicState {
  return {
    speedMs: 0,
    vLat: 0,
    yaw,
    yawRate: 0,
    steerAngle: 0,
    gear: 1,
    rpm: 4300,
    rpmRatio: 0.25,
    shiftCooldown: 0,
    tyreTempC: 84,
    wheelTempsC: [80, 80, 80, 80],
    wheelCoreTempsC: [82, 82, 82, 82],
    wheelWearPct: [100, 100, 100, 100],
    wheelFlatSpot: [0, 0, 0, 0],
    punctureWheel: null,
    tyreCliffActive: false,
    tyreBlistering: false,
    fuelPct: 100,
    tyrePct: 100,
    tyreCompound: compound,
    lastAx: 0,
    lastAy: 0,
    bodyPitch: 0,
    bodyRoll: 0,
    bodyBounce: 0,
    slipAngleDeg: 0,
    kerbIntensity: 0,
    smokeStrength: 0,
    rearSmokeStrength: 0,
    frontSmokeStrength: 0,
    bottomingSparkStrength: 0,
    brakeGlow: 0,
    absActive: false,
    tcActive: false,
  };
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * Applies deadzone, response curve, rate limiting & return-to-center filtering
 * for keyboard, gamepad and touch steering inputs so lock never snaps abruptly.
 */
export function shapeSteeringInput(
  prevSmoothed: number,
  rawInput: number,
  inputMode: 'keyboard' | 'gamepad' | 'touch-buttons' | 'touch-analog',
  speedRatioTop: number,
  sensitivityPct: number,
  dt: number
): number {
  let target = clamp(rawInput, -1, 1);
  if (inputMode === 'gamepad') {
    const abs = Math.abs(target);
    if (abs < 0.05) target = 0;
    else {
      const scaled = (abs - 0.05) / 0.95;
      target = Math.sign(target) * Math.pow(scaled, 1.18);
    }
  }
  const sensScale = clamp(sensitivityPct / 100, 0.5, 1.5);
  target = clamp(target * sensScale, -1, 1);

  const isReturning =
    Math.abs(target) < 0.04 || Math.sign(target) !== Math.sign(prevSmoothed);
  const rampRate =
    inputMode === 'keyboard'
      ? 5.8 - 1.6 * speedRatioTop
      : inputMode === 'touch-buttons'
        ? 6.2 - 1.6 * speedRatioTop
        : 11.5;
  const centerRate = inputMode === 'gamepad' || inputMode === 'touch-analog' ? 15.0 : 14.2;
  const rate = isReturning ? centerRate : rampRate;
  const step = rate * Math.min(0.05, Math.max(0.001, dt));
  const diff = target - prevSmoothed;
  if (Math.abs(diff) <= step) return target;
  return prevSmoothed + Math.sign(diff) * step;
}

/**
 * Pacejka-lite magic formula curve with a wide plateau around peak grip (~12 deg)
 * and progressive, predictable breakaway so limit cornering never snaps abruptly.
 */
function pacejkaLateralNorm(slipRad: number): number {
  const absA = Math.abs(slipRad);
  if (absA < 1e-5) return 0;
  const B = 5.4;
  const C = 1.15;
  const E = -0.35;
  const x = B * absA;
  const y = Math.sin(C * Math.atan(x - E * (x - Math.atan(x))));
  return Math.sign(slipRad) * y;
}

export function stepCarDynamics(
  state: CarDynamicState,
  controls: CarDriveControls,
  env: CarEnvironmentState,
  specs: CarSpecs,
  physics: CarPhysicsConfig,
  upgrades: CarUpgrades,
  tuning: CarAssistTuning,
  dt: number
): void {
  const safeDt = Math.min(0.025, Math.max(0.0005, dt));
  const assist = ASSIST_PRESET_TUNING[tuning.handlingPreset];
  const powerMult = env.powerMultiplier ?? 1.0;
  const steerDamageMult = env.steeringMultiplier ?? 1.0;

  // 1. Mass & Upgraded Parameters
  const dryMass = Math.max(700, specs.weightKg - upgrades.chassis * 5);
  const fuelKg = env.applyRealRaceWear ? (state.fuelPct / 100) * 75 : 35;
  const mass = dryMass + fuelKg;
  const wheelBase = 3.12;
  const lf = 1.62;
  const lr = 1.5;
  const cgHeight = 0.31;
  const g = 9.81;

  const downforceScale = 1 + upgrades.aero * 0.065;
  const gripUpgradeScale = 1 + upgrades.chassis * 0.032 + upgrades.aero * 0.015;
  const enginePowerW =
    physics.peakPowerKw * 1000 * (1 + upgrades.engine * 0.042) * powerMult;
  const wetnessLevel = env.wetness ?? (env.isWet ? 0.75 : 0);
  const maxForceN =
    physics.brakeForceN * 1.32 * (1 + upgrades.brakes * 0.045) * (1 - wetnessLevel * 0.16);

  const absSpeed = Math.abs(state.speedMs);

  // 2. Aerodynamics (Downforce ~ v^2, Drag ~ v^2, DRS, Slipstream & Rain Spray Wake)
  const q = 0.5 * 1.225 * state.speedMs * state.speedMs;
  const drsAllowed = controls.drs && state.speedMs > 24 && !env.isWet;
  const sprayDownforceMult = env.inSprayWake ? 0.88 : 1.0;
  const aeroDownN =
    q * physics.downforceCoeff * 1.58 * downforceScale * (drsAllowed ? 0.84 : 1.0) * sprayDownforceMult;
  const slipstreamDragMult = env.hasSlipstream ? 0.8 : 1.0;
  const drsDragMult = drsAllowed ? 0.78 : 1.0;
  const puddleDragN =
    env.isWet && env.puddleFactor > 0.1 && absSpeed > 18
      ? env.puddleFactor * absSpeed * 14 * Math.sign(state.speedMs)
      : 0;
  const dragN =
    q * physics.dragCoeff * 1.46 * drsDragMult * slipstreamDragMult * Math.sign(state.speedMs) +
    puddleDragN;

  // 3. Surface, Compound, Temperature, Wear Cliff & Puncture Grip
  const surf = SURFACE_PROPERTIES[env.surface];
  const compound = TYRE_COMPOUNDS[state.tyreCompound];
  const isPaved =
    env.surface === 'asphalt' || env.surface === 'kerb' || env.surface === 'runoff';
  const wetGripFactor =
    env.isWet && isPaved
      ? compound.wetGripMult - (env.surface === 'asphalt' ? env.puddleFactor * (compound.isWetTread ? 0.08 : 0.22) : 0)
      : 1.0;

  // Wear with degradation cliff
  const minWheelWear = Math.min(...state.wheelWearPct, state.tyrePct);
  const cliff = compound.cliffPct;
  const wearGrip = env.applyRealRaceWear
    ? minWheelWear >= cliff
      ? 0.84 + ((minWheelWear - cliff) / Math.max(1, 100 - cliff)) * 0.16
      : 0.44 + (Math.max(0, minWheelWear) / Math.max(1, cliff)) * 0.4
    : 1.0;
  state.tyreCliffActive = env.applyRealRaceWear && minWheelWear < cliff;

  // Effective thermal grip from surface & core blend against compound window
  const avgCore =
    (state.wheelCoreTempsC[0] +
      state.wheelCoreTempsC[1] +
      state.wheelCoreTempsC[2] +
      state.wheelCoreTempsC[3]) *
    0.25;
  const effTemp = state.tyreTempC * 0.65 + avgCore * 0.35;
  const tempGrip =
    effTemp < compound.optTempMin
      ? Math.max(0.76, 0.82 + ((effTemp - 40) / Math.max(10, compound.optTempMin - 40)) * 0.18)
      : effTemp <= compound.optTempMax
        ? 1.0
        : Math.max(0.78, 1.0 - (effTemp - compound.optTempMax) * 0.011);
  state.tyreBlistering = effTemp > compound.optTempMax + 6;

  const punctureGripMult = state.punctureWheel !== null ? 0.58 : 1.0;
  const dryCompoundGrip = env.isWet ? 1.0 : compound.gripMult;

  const totalGripCoef =
    physics.baseTyreGrip *
    1.18 *
    gripUpgradeScale *
    (env.gripMultiplier ?? 1.0) *
    surf.gripMult *
    Math.max(0.28, wetGripFactor) *
    dryCompoundGrip *
    wearGrip *
    punctureGripMult *
    clamp(tempGrip, 0.76, 1.04);

  // 4. Gearbox & RPM Torque Curve
  state.shiftCooldown = Math.max(0, state.shiftCooldown - safeDt);
  const wheelRadius = 0.37;
  const numGears = physics.gearRatios.length;

  if (tuning.transmissionMode === 'Manual') {
    if (controls.gearUpPressed && state.shiftCooldown <= 0 && state.gear < numGears) {
      state.gear = state.gear < 1 ? 1 : state.gear + 1;
      state.shiftCooldown = 0.14;
    } else if (controls.gearDownPressed && state.shiftCooldown <= 0 && state.gear > -1) {
      if (state.gear > 1) {
        state.gear -= 1;
        state.shiftCooldown = 0.14;
      } else if (state.speedMs < 2.0) {
        state.gear = -1;
        state.shiftCooldown = 0.14;
      }
    }
  } else {
    if (state.gear < 1 && controls.throttle > 0.05 && controls.brake < 0.15) {
      state.gear = 1;
    } else if (state.speedMs < -0.4 && controls.brake > 0.1 && controls.throttle === 0) {
      state.gear = -1;
    } else if (state.gear < 1 && state.speedMs >= -0.3) {
      state.gear = 1;
    }
  }

  const activeGearIdx = clamp(Math.abs(state.gear) - 1, 0, numGears - 1);
  const totalRatio =
    (state.gear === -1 ? 3.2 : physics.gearRatios[activeGearIdx]) * physics.finalDrive;
  const wheelRpm = (absSpeed / (2 * Math.PI * wheelRadius)) * 60;
  const rawEngineRpm = Math.max(
    physics.idleRpm + controls.throttle * 1800,
    wheelRpm * totalRatio
  );
  state.rpm = clamp(rawEngineRpm, physics.idleRpm, physics.maxRpm * 1.015);
  state.rpmRatio = clamp(
    (state.rpm - physics.idleRpm) / Math.max(1000, physics.maxRpm - physics.idleRpm),
    0,
    1
  );

  if (tuning.transmissionMode === 'Automatic' && state.gear >= 1 && state.shiftCooldown <= 0) {
    if (state.rpmRatio > 0.91 && state.gear < numGears) {
      state.gear += 1;
      state.shiftCooldown = 0.17;
    } else if (state.rpmRatio < 0.48 && state.gear > 1) {
      state.gear -= 1;
      state.shiftCooldown = 0.17;
    }
  }

  // 5. Longitudinal Forces: Drive Torque, Rev Limiter, Engine Brake & Biased Brakes
  const staticFrontN = mass * g * (lr / wheelBase) + aeroDownN * physics.frontAeroBias;
  const staticRearN = mass * g * (lf / wheelBase) + aeroDownN * (1 - physics.frontAeroBias);
  const transferLongN = clamp(
    (mass * state.lastAx * cgHeight) / wheelBase,
    -0.36 * mass * g,
    0.36 * mass * g
  );
  const fzFront = Math.max(400, staticFrontN - transferLongN);
  const fzRear = Math.max(400, staticRearN + transferLongN);

  const outOfFuel = env.applyRealRaceWear && state.fuelPct <= 0.1;
  let fxDrive = 0;
  let fxBrake = 0;
  state.tcActive = false;
  state.absActive = false;

  if (controls.throttle > 0 && state.gear >= 1) {
    const revLimiterCut = state.rpmRatio > 0.985 ? 0.15 : 1.0;
    const torqueBand = 0.72 + 0.36 * Math.sin(clamp((state.rpmRatio - 0.12) / 0.88, 0, 1) * Math.PI);
    const desiredDriveN = outOfFuel
      ? 2400
      : (enginePowerW / Math.max(12, Math.max(0, state.speedMs) + 4)) *
        torqueBand *
        controls.throttle *
        revLimiterCut *
        Math.min(1.35, Math.max(0.96, totalRatio * 0.22));

    // If rolling backward and driver presses forward throttle, apply strong forward arresting force immediately
    const reverseArrestN = state.speedMs < -0.05 ? maxForceN * 0.85 * controls.throttle : 0;
    const maxRearTraction = fzRear * totalGripCoef * 1.05;
    if (assist.tc > 0 && desiredDriveN > maxRearTraction * 0.95) {
      const cap = maxRearTraction * (1.08 - assist.tc * 0.18);
      fxDrive = Math.min(desiredDriveN, cap) + reverseArrestN;
      state.tcActive = desiredDriveN > cap + 100;
    } else {
      fxDrive = desiredDriveN + reverseArrestN;
    }
  }

  const brakeBiasFront = clamp(tuning.brakeBiasPct / 100, 0.48, 0.66);
  let frontBrakeDemand = 0;
  let rearBrakeDemand = 0;
  if (controls.brake > 0) {
    if (state.speedMs > 1.2) {
      const reqBrake = maxForceN * controls.brake;
      frontBrakeDemand = reqBrake * brakeBiasFront;
      rearBrakeDemand = reqBrake * (1 - brakeBiasFront);

      const frontLimit = fzFront * totalGripCoef * 1.05;
      const rearLimit = fzRear * totalGripCoef * 1.05;

      if (tuning.absEnabled) {
        if (frontBrakeDemand > frontLimit * 0.96) {
          frontBrakeDemand = frontLimit * 0.96;
          state.absActive = true;
        }
        if (rearBrakeDemand > rearLimit * 0.96) {
          rearBrakeDemand = rearLimit * 0.96;
          state.absActive = true;
        }
      } else {
        // Without ABS, locking reduces peak braking efficiency and hurts lateral bite
        if (frontBrakeDemand > frontLimit) {
          frontBrakeDemand = frontLimit * 0.84;
        }
        if (rearBrakeDemand > rearLimit) {
          rearBrakeDemand = rearLimit * 0.82;
        }
      }
      fxBrake = frontBrakeDemand + rearBrakeDemand;
    } else {
      // Slow reverse push
      fxDrive = -mass * 12 * controls.brake;
    }
  }

  const engineBrakeN =
    controls.throttle === 0 && state.speedMs > 2 ? 950 * (0.35 + state.rpmRatio * 0.65) : 0;
  const rollingDragN = (280 + 18 * absSpeed) * surf.rollingDragMult * Math.sign(state.speedMs);

  // 6. Speed-Sensitive Steering Lock, Slip Angles & Pacejka-Lite Lateral Forces
  const speedRatioTop = clamp(absSpeed / Math.max(40, specs.maxSpeedKmh / 3.6), 0, 1);
  const sensitivityMult = clamp((tuning.steeringSensitivity ?? 100) / 100, 0.5, 1.5);
  // Crisp low-speed hairpin lock (0.46 rad) tightening smoothly to the optimal grip band at Vmax (0.135 rad)
  const maxSteerAngle =
    (0.46 - 0.325 * Math.pow(speedRatioTop, 0.52)) * steerDamageMult * sensitivityMult;
  const targetSteer = clamp(controls.steerInput, -1, 1) * maxSteerAngle;
  const steerRateDamp = 1 - Math.exp(-20.0 * safeDt);
  state.steerAngle += (targetSteer - state.steerAngle) * steerRateDamp;

  const effSpeed = Math.max(4.5, absSpeed);
  const alphaFront =
    Math.atan2(state.vLat + lf * state.yawRate, effSpeed) - state.steerAngle;
  const alphaRear = Math.atan2(state.vLat - lr * state.yawRate, effSpeed);

  // Balanced combined-slip friction circle so trail-braking and corner-exit throttle stay planted
  const rearDriveShare =
    fxDrive > 0 ? clamp(fxDrive / Math.max(1, fzRear * totalGripCoef * 1.18), 0, 0.9) : 0;
  const frontBrakeShare =
    frontBrakeDemand > 0
      ? clamp(frontBrakeDemand / Math.max(1, fzFront * totalGripCoef * 1.15), 0, 0.9)
      : 0;
  const rearBrakeShare =
    rearBrakeDemand > 0
      ? clamp(rearBrakeDemand / Math.max(1, fzRear * totalGripCoef * 1.15), 0, 0.9)
      : 0;

  const frontLoadLoss = Math.max(0.18, 0.48 - assist.steerAssist * 0.25);
  const rearLoadLoss = Math.max(0.12, (0.42 - assist.tc * 0.26) * physics.oversteerTendency);
  const frontAvail = Math.sqrt(Math.max(0.52, 1 - frontBrakeShare * frontBrakeShare * frontLoadLoss));
  const rearAvail = Math.sqrt(
    Math.max(0.55, 1 - Math.max(rearDriveShare, rearBrakeShare) ** 2 * rearLoadLoss)
  );

  // Front bite enhancement & rear planted stability scaling smoothly across Beginner / Normal / Pro
  const dfFront = fzFront * totalGripCoef * frontAvail * (1.04 + assist.steerAssist * 0.28);
  const dfRear = fzRear * totalGripCoef * rearAvail * (1.03 + assist.stability * 0.12);

  const fyFront = -dfFront * pacejkaLateralNorm(alphaFront);
  const fyRear = -dfRear * pacejkaLateralNorm(alphaRear);

  // Self-aligning torque + counter-steer yaw catch when rear starts to step out
  const rearStepOutRad = Math.max(0, Math.abs(alphaRear) - Math.abs(alphaFront) - 0.025);
  const selfAlignMoment = -Math.atan2(state.vLat, effSpeed) * (880 + assist.stability * 700);
  const counterSteerMoment =
    absSpeed > 8 && rearStepOutRad > 0
      ? Math.sign(alphaRear) * rearStepOutRad * assist.steerAssist * 7800
      : 0;
  // Kinematic reference yaw rate capped safely inside tyre lateral capability so steering bites cleanly without spin-out
  const maxGripYaw = (totalGripCoef * 13.5) / Math.max(7.5, absSpeed);
  const desiredTurnYaw = clamp(
    (absSpeed / wheelBase) * Math.tan(state.steerAngle) * (0.98 + assist.steerAssist * 0.22),
    -maxGripYaw,
    maxGripYaw
  );
  const excessYawRate = state.yawRate - desiredTurnYaw * (0.9 + assist.steerAssist * 0.25);
  const assistYawDamp = -excessYawRate * (420 + assist.stability * 4200);
  const steerVelocityAssist =
    absSpeed > 10 ? -Math.atan2(state.vLat, absSpeed) * assist.steerAssist * 5400 : 0;

  // 7. Integrate Linear & Angular Accelerations
  const fxNet = fxDrive - fxBrake - engineBrakeN - dragN - rollingDragN;
  const ax = fxNet / mass;
  const yawInertia = mass * 1.44;
  const yawMoment =
    fyFront * lf - fyRear * lr + assistYawDamp + steerVelocityAssist + selfAlignMoment + counterSteerMoment;

  state.lastAx = ax;
  state.lastAy = (fyFront + fyRear) / mass;

  state.speedMs += ax * safeDt;
  const maxAllowedSpeedMs = env.speedCapMs ? Math.min(env.speedCapMs, 370 / 3.6) : 370 / 3.6;
  if (state.speedMs > maxAllowedSpeedMs) {
    state.speedMs = maxAllowedSpeedMs;
  }
  if (state.speedMs < -18) state.speedMs = -18;

  state.vLat += ((fyFront + fyRear) / mass - state.speedMs * state.yawRate) * safeDt;
  state.vLat *= Math.exp(-(2.6 + assist.stability * 3.8) * safeDt);
  if (absSpeed < 1.5) state.vLat *= Math.exp(-12 * safeDt);

  state.yawRate += (yawMoment / yawInertia) * safeDt;
  state.yawRate *= Math.exp(-(1.1 + assist.stability * 2.1) * safeDt);
  if (Math.abs(controls.steerInput) < 0.05 && absSpeed > 5) {
    state.yawRate *= Math.exp(-assist.stability * 5.2 * safeDt);
  }
  if (absSpeed < 1.2) state.yawRate *= Math.exp(-10 * safeDt);
  state.yaw += state.yawRate * safeDt;

  // Slip telemetry & per-wheel tyre surface/core thermal, flat-spot & puncture dynamics
  const peakSlip = Math.max(Math.abs(alphaFront), Math.abs(alphaRear));
  state.slipAngleDeg = (peakSlip * 180) / Math.PI;
  const excessSlide = Math.max(0, state.slipAngleDeg - 8.5);

  const dryWetMismatchHeat =
    !env.isWet && compound.isWetTread ? 1.85 : env.isWet ? 0.52 : 1.0;
  const ambientBase = env.isWet ? 48 : 68;
  const cornerLoadBias = clamp(state.lastAy / 22, -0.35, 0.35);

  for (let w = 0; w < 4; w++) {
    const isFrontW = w < 2;
    const isLeftW = w % 2 === 0;
    const sideLoad = 1 + (isLeftW ? -cornerLoadBias : cornerLoadBias);
    const axleHeat = isFrontW
      ? controls.brake * 1.15 + Math.abs(alphaFront) * 18
      : rearDriveShare * 1.1 + Math.abs(alphaRear) * 20;
    const wHeat =
      (Math.abs(state.lastAy) * 0.24 * sideLoad + excessSlide * 0.85 + axleHeat) *
      compound.warmupRate *
      dryWetMismatchHeat;
    const wCool =
      (state.wheelTempsC[w] - ambientBase) *
      (0.075 + speedRatioTop * 0.065) *
      (env.isWet ? 1.25 : 1.0);
    state.wheelTempsC[w] = clamp(state.wheelTempsC[w] + (wHeat - wCool) * safeDt, 35, 138);
    // Core temp lags surface temp smoothly
    state.wheelCoreTempsC[w] +=
      (state.wheelTempsC[w] - state.wheelCoreTempsC[w]) * Math.min(1, 0.45 * safeDt);
  }
  state.tyreTempC =
    (state.wheelTempsC[0] + state.wheelTempsC[1] + state.wheelTempsC[2] + state.wheelTempsC[3]) *
    0.25;

  // Flat-spotting on hard non-ABS front lockup
  if (!tuning.absEnabled && frontBrakeShare > 0.85 && absSpeed > 15) {
    state.wheelFlatSpot[0] = clamp(state.wheelFlatSpot[0] + 0.35 * safeDt, 0, 1);
    state.wheelFlatSpot[1] = clamp(state.wheelFlatSpot[1] + 0.35 * safeDt, 0, 1);
  }

  // Punctures at extreme wear or heavy kerb/lockup abuse
  if (env.applyRealRaceWear && state.punctureWheel === null && absSpeed > 12) {
    const lowWear = Math.min(...state.wheelWearPct);
    if (lowWear < 8 || (surf.rumbleAmp > 0.5 && Math.random() < compound.punctureRisk * safeDt * 2.5)) {
      if (lowWear < 8 ? Math.random() < 0.045 * safeDt : true) {
        const worstIdx = state.wheelWearPct.indexOf(lowWear);
        state.punctureWheel = worstIdx >= 0 ? worstIdx : 0;
      }
    }
  }
  if (state.punctureWheel !== null && state.speedMs > 46) {
    state.speedMs -= (state.speedMs - 46) * Math.min(1, 2.5 * safeDt);
  }

  // Zero-mean sprung body roll, dive/squat pitch & suspension micro-bounce
  const damp = 1 - Math.exp(-12 * safeDt);
  const targetPitch = clamp((-state.lastAx / g) * 0.013, -0.022, 0.022);
  const targetRoll = clamp((state.lastAy / g) * 0.018, -0.036, 0.036);
  const maxFlat = Math.max(...state.wheelFlatSpot);
  const flatVib =
    absSpeed > 6 && maxFlat > 0.05
      ? Math.sin(absSpeed * 5.2 + state.yaw * 20) * maxFlat * 0.004
      : 0;
  const kerbBump =
    absSpeed > 4
      ? surf.rumbleAmp * Math.sin(absSpeed * 3.8 + state.yaw * 14) * 0.0045
      : 0;
  state.bodyPitch += (targetPitch - state.bodyPitch) * damp;
  state.bodyRoll += (targetRoll - state.bodyRoll) * damp;
  state.bodyBounce += (kerbBump + flatVib - state.bodyBounce) * damp;

  state.kerbIntensity = absSpeed > 3 ? surf.rumbleAmp * clamp(absSpeed / 30, 0, 1) : 0;

  // Emit smoke strictly on real slip past grip saturation (never on crisp normal grip cornering)
  const frontSlipDeg = (Math.abs(alphaFront) * 180) / Math.PI;
  const rearSlipDeg = (Math.abs(alphaRear) * 180) / Math.PI;
  const speedScaleSmoke = clamp(absSpeed / 22, 0.25, 1.0);
  const tempSmokeMult = clamp(0.65 + (state.tyreTempC - 75) / 55, 0.65, 1.35);
  const frontLockSmoke = !tuning.absEnabled && frontBrakeShare > 0.85 ? 0.55 : 0;
  const rearSpinSmoke = rearDriveShare > 0.84 && assist.tc < 0.3 ? (rearDriveShare - 0.84) * 3.2 : 0;
  const offRoadDust = (env.surface === 'gravel' || env.surface === 'grass') && absSpeed > 6 ? 0.65 * speedScaleSmoke : 0;

  state.frontSmokeStrength = clamp(
    ((frontSlipDeg > 11.8 ? (frontSlipDeg - 11.8) / 14 : 0) + frontLockSmoke) *
      speedScaleSmoke *
      tempSmokeMult +
      offRoadDust,
    0,
    1
  );
  state.rearSmokeStrength = clamp(
    ((rearSlipDeg > 11.5 ? (rearSlipDeg - 11.5) / 13.5 : 0) + rearSpinSmoke) *
      speedScaleSmoke *
      tempSmokeMult +
      offRoadDust,
    0,
    1
  );
  state.smokeStrength = Math.max(state.frontSmokeStrength, state.rearSmokeStrength);

  state.bottomingSparkStrength =
    speedRatioTop > 0.82 && surf.rumbleAmp > 0.35 ? clamp((speedRatioTop - 0.8) * 3.8, 0, 1) : 0;
  const targetBrakeGlow = controls.brake > 0.25 && absSpeed > 12 ? controls.brake : 0;
  state.brakeGlow += (targetBrakeGlow - state.brakeGlow) * (1 - Math.exp(-(controls.brake > 0 ? 8 : 2.5) * safeDt));
}

export function getWorldVelocity(state: CarDynamicState): { vx: number; vz: number } {
  const sinH = Math.sin(state.yaw);
  const cosH = Math.cos(state.yaw);
  return {
    vx: state.speedMs * sinH + state.vLat * cosH,
    vz: state.speedMs * cosH - state.vLat * sinH,
  };
}
