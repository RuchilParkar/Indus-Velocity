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
  puddleFactor: number; // 0..1 localized deep water on wet track
  hasSlipstream: boolean;
  powerMultiplier?: number; // e.g. 0.9 for Story Ch6 restricted chassis
  steeringMultiplier?: number; // e.g. 0.8 for Story Ch7 damaged steering
  applyRealRaceWear: boolean;
  speedCapMs?: number;
}

export interface CarAssistTuning {
  handlingPreset: HandlingPreset;
  transmissionMode: TransmissionMode;
  absEnabled: boolean;
  brakeBiasPct: number; // 48..66 (% front)
}

export const SURFACE_PROPERTIES: Record<
  TrackSurfaceType,
  { gripMult: number; rollingDragMult: number; rumbleAmp: number }
> = {
  asphalt: { gripMult: 1.0, rollingDragMult: 1.0, rumbleAmp: 0.0 },
  kerb: { gripMult: 0.9, rollingDragMult: 1.15, rumbleAmp: 1.0 },
  runoff: { gripMult: 0.8, rollingDragMult: 1.28, rumbleAmp: 0.15 },
  gravel: { gripMult: 0.4, rollingDragMult: 6.2, rumbleAmp: 0.85 },
  grass: { gripMult: 0.5, rollingDragMult: 3.1, rumbleAmp: 0.5 },
};

const ASSIST_PRESET_TUNING: Record<
  HandlingPreset,
  { tc: number; stability: number; steerAssist: number }
> = {
  Beginner: { tc: 0.86, stability: 0.74, steerAssist: 0.34 },
  Normal: { tc: 0.44, stability: 0.36, steerAssist: 0.12 },
  Pro: { tc: 0.0, stability: 0.0, steerAssist: 0.0 },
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
 * Pacejka-lite magic formula curve returning signed normalised lateral force factor [-1..1]
 * with progressive falloff past the peak slip angle (~8-9 deg).
 */
function pacejkaLateralNorm(slipRad: number): number {
  const absA = Math.abs(slipRad);
  if (absA < 1e-5) return 0;
  const B = 7.4;
  const C = 1.44;
  const E = 0.36;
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
  const maxForceN = physics.brakeForceN * (1 + upgrades.brakes * 0.045);

  const absSpeed = Math.abs(state.speedMs);

  // 2. Aerodynamics (Downforce ~ v^2, Drag ~ v^2, DRS & Slipstream)
  const q = 0.5 * 1.225 * state.speedMs * state.speedMs;
  const drsAllowed = controls.drs && state.speedMs > 24;
  const aeroDownN =
    q * physics.downforceCoeff * downforceScale * (drsAllowed ? 0.84 : 1.0);
  const slipstreamDragMult = env.hasSlipstream ? 0.8 : 1.0;
  const drsDragMult = drsAllowed ? 0.78 : 1.0;
  const dragN =
    q * physics.dragCoeff * drsDragMult * slipstreamDragMult * Math.sign(state.speedMs);

  // 3. Surface, Compound, Temperature & Wear Grip
  const surf = SURFACE_PROPERTIES[env.surface];
  const wetAsphaltPenalty =
    env.isWet && (env.surface === 'asphalt' || env.surface === 'kerb' || env.surface === 'runoff')
      ? 0.8 - (env.surface === 'asphalt' ? env.puddleFactor * 0.18 : 0)
      : 1.0;
  const compound = TYRE_COMPOUNDS[state.tyreCompound];
  const wearGrip = env.applyRealRaceWear ? 0.72 + (state.tyrePct / 100) * 0.28 : 1.0;
  // Optimal temperature window 80..108°C
  const tempGrip =
    state.tyreTempC < 78
      ? 0.92 + ((state.tyreTempC - 45) / 33) * 0.08
      : state.tyreTempC <= 108
        ? 1.0
        : Math.max(0.84, 1.0 - (state.tyreTempC - 108) * 0.0085);

  const totalGripCoef =
    physics.baseTyreGrip *
    gripUpgradeScale *
    surf.gripMult *
    wetAsphaltPenalty *
    compound.gripMult *
    wearGrip *
    clamp(tempGrip, 0.84, 1.02);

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
    if (state.speedMs < -0.4 && controls.brake > 0.1 && controls.throttle === 0) {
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
      : (enginePowerW / Math.max(14, state.speedMs + 5)) *
        torqueBand *
        controls.throttle *
        revLimiterCut *
        Math.min(1.45, Math.max(0.7, totalRatio * 0.165));

    const maxRearTraction = fzRear * totalGripCoef * 1.05;
    if (assist.tc > 0 && desiredDriveN > maxRearTraction * 0.95) {
      const cap = maxRearTraction * (1.08 - assist.tc * 0.18);
      fxDrive = Math.min(desiredDriveN, cap);
      state.tcActive = desiredDriveN > cap + 100;
    } else {
      fxDrive = desiredDriveN;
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

  // 6. Slip Angles & Pacejka-Lite Lateral Forces
  // Remember in scene heading coords: +steerInput = LEFT turn (+yaw), so target steering angle rotates heading +steer
  const speedRatioTop = clamp(absSpeed / Math.max(40, specs.maxSpeedKmh / 3.6), 0, 1);
  const maxSteerAngle = (0.34 - 0.16 * speedRatioTop) * steerDamageMult;
  const targetSteer = controls.steerInput * maxSteerAngle;
  const steerRateDamp = 1 - Math.exp(-15 * safeDt);
  state.steerAngle += (targetSteer - state.steerAngle) * steerRateDamp;

  const effSpeed = Math.max(4.5, absSpeed);
  // In car local frame where +heading = yaw LEFT (CCW around +Y -> +yawRate turns forward (+Z) toward +X (left)):
  // vLat (+right, -left): turning left swings nose left -> local right velocity at front is negative (-lf * yawRate)
  const alphaFront =
    Math.atan2(state.vLat + lf * state.yawRate, effSpeed) - state.steerAngle;
  const alphaRear = Math.atan2(state.vLat - lr * state.yawRate, effSpeed);

  // Friction circle load adjustment & throttle/brake slip interactions
  const rearDriveShare =
    fxDrive > 0 ? clamp(fxDrive / Math.max(1, fzRear * totalGripCoef * 1.15), 0, 0.92) : 0;
  const frontBrakeShare =
    frontBrakeDemand > 0
      ? clamp(frontBrakeDemand / Math.max(1, fzFront * totalGripCoef * 1.1), 0, 0.94)
      : 0;
  const rearBrakeShare =
    rearBrakeDemand > 0
      ? clamp(rearBrakeDemand / Math.max(1, fzRear * totalGripCoef * 1.1), 0, 0.94)
      : 0;

  const frontAvail = Math.sqrt(Math.max(0.18, 1 - frontBrakeShare * frontBrakeShare));
  const rearAvail = Math.sqrt(
    Math.max(0.16, 1 - Math.max(rearDriveShare, rearBrakeShare) ** 2 * physics.oversteerTendency * 0.78)
  );

  // Non-linear vertical load sensitivity (Fz^0.94 normalized around 4000N per axle)
  const dfFront = fzFront * totalGripCoef * frontAvail * 0.96;
  const dfRear = fzRear * totalGripCoef * rearAvail * 0.98;

  const fyFront = -dfFront * pacejkaLateralNorm(alphaFront);
  const fyRear = -dfRear * pacejkaLateralNorm(alphaRear);

  // Assist damping & gentle stability counter-control
  const assistYawDamp = -state.yawRate * assist.stability * 4200;
  const steerVelocityAssist =
    absSpeed > 12 ? -Math.atan2(state.vLat, absSpeed) * assist.steerAssist * 3200 : 0;

  // 7. Integrate Linear & Angular Accelerations
  const fxNet = fxDrive - fxBrake - engineBrakeN - dragN - rollingDragN;
  const ax = fxNet / mass;
  const yawInertia = mass * 1.48;
  const yawMoment = fyFront * lf - fyRear * lr + assistYawDamp + steerVelocityAssist;

  state.lastAx = ax;
  state.lastAy = (fyFront + fyRear) / mass;

  state.speedMs += ax * safeDt;
  if (env.speedCapMs && state.speedMs > env.speedCapMs) {
    state.speedMs = env.speedCapMs;
  }
  if (state.speedMs < -18) state.speedMs = -18;

  // Centrifugal term (-yawRate * vLong in car local frame where +yaw is left and +vLat is right -> Wait: check sign cleanly!)
  // Wait: in RaceScene world coords: pos.x += sin(heading)*vLong*dt, pos.z += cos(heading)*vLong*dt!
  // Check right-hand vector of heading: forward=(sin(h), 0, cos(h)); LEFT=(cos(h), 0, -sin(h))? Wait:
  // If heading h=0 -> forward=(0,0,1). Increasing h (positive steerLeft) turns toward +X -> (+X is LEFT in screen view when looking +Z?! Wait: X right, Z forward -> Wait: forward x UP = right! Cross((0,0,1), (0,1,0)) = (-1, 0, 0)!)
  // Therefore +X is LEFT when facing +Z! So +steerInput (left) increases heading -> turns toward +X (LEFT)! And RIGHT vector is (-cos(h), 0, sin(h))!
  // Let's keep sign consistent cleanly: +yawRate turns forward toward +LEFT, so local vLat (+LEFT) rotates opposite (-vLong * yawRate)!
  state.vLat += ((fyFront + fyRear) / mass - state.speedMs * state.yawRate) * safeDt;
  state.vLat *= Math.exp(-3.4 * safeDt);
  if (absSpeed < 1.5) state.vLat *= Math.exp(-12 * safeDt);

  state.yawRate += (yawMoment / yawInertia) * safeDt;
  state.yawRate *= Math.exp(-(2.4 + assist.stability * 4.5) * safeDt);
  if (absSpeed < 1.2) state.yawRate *= Math.exp(-10 * safeDt);
  state.yaw += state.yawRate * safeDt;

  // Slip telemetry & tyre thermal/wear dynamics
  const peakSlip = Math.max(Math.abs(alphaFront), Math.abs(alphaRear));
  state.slipAngleDeg = (peakSlip * 180) / Math.PI;
  const excessSlide = Math.max(0, state.slipAngleDeg - 8.5);

  const heatRate =
    (Math.abs(state.lastAy) * 0.28 + excessSlide * 0.95 + controls.brake * 0.85) *
    (env.isWet ? 0.52 : 1.0);
  const coolingRate = (state.tyreTempC - (env.isWet ? 62 : 76)) * (0.085 + speedRatioTop * 0.06);
  state.tyreTempC = clamp(state.tyreTempC + (heatRate - coolingRate) * safeDt, 45, 130);

  // Zero-mean sprung body roll, dive/squat pitch & suspension micro-bounce
  const damp = 1 - Math.exp(-12 * safeDt);
  const targetPitch = clamp((-state.lastAx / g) * 0.013, -0.022, 0.022);
  const targetRoll = clamp((state.lastAy / g) * 0.018, -0.036, 0.036);
  const kerbBump =
    absSpeed > 4
      ? surf.rumbleAmp * Math.sin(absSpeed * 3.8 + state.yaw * 14) * 0.0045
      : 0;
  state.bodyPitch += (targetPitch - state.bodyPitch) * damp;
  state.bodyRoll += (targetRoll - state.bodyRoll) * damp;
  state.bodyBounce += (kerbBump - state.bodyBounce) * damp;

  state.kerbIntensity = absSpeed > 3 ? surf.rumbleAmp * clamp(absSpeed / 30, 0, 1) : 0;
  state.smokeStrength = clamp(
    (excessSlide > 2 ? (excessSlide - 2) / 14 : 0) + (state.absActive ? 0.25 : 0),
    0,
    1
  );
  state.bottomingSparkStrength =
    speedRatioTop > 0.78 && surf.rumbleAmp > 0.2 ? clamp((speedRatioTop - 0.75) * 3.5, 0, 1) : 0;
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
