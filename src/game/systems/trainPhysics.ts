export interface TrainPhysicsState {
  /** Position along track in meters (0..totalLengthM) */
  distanceM: number;
  /** Velocity in meters per second */
  speedMps: number;
  /** Longitudinal acceleration in m/s^2 */
  accelMps2: number;
  /** Throttle input 0..1 */
  throttle: number;
  /** Service brake input 0..1 */
  brake: number;
  /** Emergency brake engaged */
  emergencyBrake: boolean;
  /** Accumulated harsh-braking / jerk discomfort penalty (0..100) */
  comfortPenalty: number;
  /** Accumulated seconds spent over the speed limit */
  speedViolationSec: number;
  /** Current body bank angle (radians) induced by curves */
  bankAngleRad: number;
  /** Travel direction: 1 = forward, -1 = reverse */
  direction: 1 | -1;
}

export interface TrainUpgradeModifiers {
  accelMultiplier: number;
  brakeMultiplier: number;
}

export const STOP_PERFECT_TOLERANCE_M = 1.5;
export const STOP_GOOD_TOLERANCE_M = 4.5;
export const STOP_MAX_RANGE_M = 14.0;
export const DOOR_SAFE_SPEED_MPS = 0.2;
export const REVERSE_MAX_SPEED_KMH = 15;

export function createInitialPhysicsState(startDistanceM = 0): TrainPhysicsState {
  return {
    distanceM: startDistanceM,
    speedMps: 0,
    accelMps2: 0,
    throttle: 0,
    brake: 0.4,
    emergencyBrake: false,
    comfortPenalty: 0,
    speedViolationSec: 0,
    bankAngleRad: 0,
    direction: 1,
  };
}

export function kmhToMps(kmh: number): number {
  return kmh / 3.6;
}

export function mpsToKmh(mps: number): number {
  return mps * 3.6;
}

/**
 * Pure physics step for the straddle-beam monorail.
 * Clamps dt internally to <= 0.05s for stability across frame drops.
 * Supports safe reverse (direction === -1) capped at REVERSE_MAX_SPEED_KMH (15 km/h)
 * and clamped strictly to >= minDistanceM (default 0).
 */
export function stepTrainPhysics(
  state: TrainPhysicsState,
  rawDt: number,
  options: {
    totalLengthM: number;
    minDistanceM?: number;
    maxSpeedKmh: number;
    speedLimitKmh: number;
    doorsBlockingMotion: boolean;
    trackCurvature?: number;
    upgrades?: TrainUpgradeModifiers;
  }
): TrainPhysicsState {
  const dt = Math.min(Math.max(rawDt, 0), 0.05);
  const accelMult = options.upgrades?.accelMultiplier ?? 1.0;
  const brakeMult = options.upgrades?.brakeMultiplier ?? 1.0;
  const minDistM = Math.max(0, options.minDistanceM ?? 0);
  const direction: 1 | -1 = state.direction === -1 ? -1 : 1;
  const effectiveMaxKmh =
    direction === -1
      ? Math.min(options.maxSpeedKmh, REVERSE_MAX_SPEED_KMH)
      : options.maxSpeedKmh;
  const maxSpeedMps = kmhToMps(effectiveMaxKmh);
  const limitMps = kmhToMps(options.speedLimitKmh);

  const prevAccel = state.accelMps2;
  let throttle = Math.min(Math.max(state.throttle, 0), 1);
  let brake = Math.min(Math.max(state.brake, 0), 1);

  if (options.doorsBlockingMotion) {
    throttle = 0;
    brake = 1;
  }

  // Crisp electric monorail propulsion curve (gentle torque in reverse)
  const speedRatio = Math.min(state.speedMps / Math.max(maxSpeedMps, 1), 1);
  const baseThrust = direction === -1 ? 1.55 : 2.55;
  const propulsionForce = throttle * baseThrust * accelMult * (1 - 0.42 * speedRatio * speedRatio);

  // Rolling & aerodynamic drag (gently slows train when coasting)
  const drag = 0.045 + 0.00042 * state.speedMps * state.speedMps;

  // Service vs Emergency braking
  let brakingDecel = brake * 2.65 * brakeMult;
  if (state.emergencyBrake) {
    brakingDecel = Math.max(brakingDecel, 4.1 * brakeMult);
  }

  let netAccel = propulsionForce - drag - brakingDecel;
  if (state.speedMps <= 0.001 && netAccel < 0) {
    netAccel = 0;
  }

  let nextSpeed = state.speedMps + netAccel * dt;
  if (nextSpeed < 0) nextSpeed = 0;
  if (nextSpeed > maxSpeedMps) nextSpeed = maxSpeedMps;

  // Stop firmly if doors lock motion and nearly stopped
  if (options.doorsBlockingMotion && nextSpeed < 0.25) {
    nextSpeed = 0;
    netAccel = 0;
  }

  const avgSpeed = (state.speedMps + nextSpeed) * 0.5;
  let nextDist = state.distanceM + direction * avgSpeed * dt;
  if (nextDist >= options.totalLengthM) {
    nextDist = options.totalLengthM;
    nextSpeed = 0;
    netAccel = 0;
  }
  if (nextDist <= minDistM) {
    nextDist = minDistM;
    if (direction === -1) {
      nextSpeed = 0;
      netAccel = 0;
    }
  }

  // Speed limit compliance check (allow 3 km/h buffer)
  let nextViolations = state.speedViolationSec;
  if (nextSpeed > limitMps + kmhToMps(3)) {
    nextViolations += dt;
  }

  // Ride comfort penalty based on jerk (sudden throttle/brake slams)
  const jerk = Math.abs(netAccel - prevAccel) / Math.max(dt, 0.016);
  let nextComfortPenalty = state.comfortPenalty;
  if (state.emergencyBrake && state.speedMps > 2.5) {
    nextComfortPenalty += dt * 14;
  } else if (jerk > 6.5 && state.speedMps > 1.5) {
    nextComfortPenalty += Math.min((jerk - 6.5) * dt * 1.4, 2.5);
  }
  nextComfortPenalty = Math.min(nextComfortPenalty, 100);

  // Strictly upright monorail body — zero banking/roll at all speeds and curves
  return {
    distanceM: nextDist,
    speedMps: nextSpeed,
    accelMps2: netAccel,
    throttle,
    brake,
    emergencyBrake: state.emergencyBrake,
    comfortPenalty: nextComfortPenalty,
    speedViolationSec: nextViolations,
    bankAngleRad: 0,
    direction,
  };
}

/** Validate how accurately the train stopped relative to the station marker */
export function evaluateStopAlignment(
  trainDistanceM: number,
  stationDistanceM: number
): {
  offsetM: number;
  inStationZone: boolean;
  isPerfect: boolean;
  label: string;
} {
  const offsetM = trainDistanceM - stationDistanceM;
  const absOff = Math.abs(offsetM);
  if (absOff <= STOP_PERFECT_TOLERANCE_M) {
    return { offsetM, inStationZone: true, isPerfect: true, label: 'Perfect Stop' };
  }
  if (absOff <= STOP_GOOD_TOLERANCE_M) {
    return { offsetM, inStationZone: true, isPerfect: false, label: 'Good Stop' };
  }
  if (absOff <= STOP_MAX_RANGE_M) {
    return {
      offsetM,
      inStationZone: true,
      isPerfect: false,
      label: offsetM < 0 ? 'Stopped Short' : 'Overshot Marker',
    };
  }
  return {
    offsetM,
    inStationZone: false,
    isPerfect: false,
    label: offsetM < 0 ? 'Approaching' : 'Past Station',
  };
}

/** Estimate stopping distance in meters at current speed under comfortable braking */
export function estimateBrakingDistanceM(speedMps: number, comfortableDecel = 1.4): number {
  if (speedMps <= 0.1) return 0;
  return (speedMps * speedMps) / (2 * comfortableDecel);
}

/**
 * Pure Auto-Pilot controller (used in Passenger Mode or when Auto-Pilot assist is ON).
 * Smoothly accelerates toward cruise limit and brakes to stop accurately inside ±0.5m.
 */
export function computeAutoPilotControls(
  distanceM: number,
  speedMps: number,
  targetStationM: number,
  speedLimitKmh: number
): { throttle: number; brake: number } {
  const distRemaining = targetStationM - distanceM;
  if (distRemaining <= 0.45 && speedMps < 1.2) {
    return { throttle: 0, brake: 1.0 };
  }
  if (distRemaining <= 0) {
    return { throttle: 0, brake: 1.0 };
  }

  // Conservative braking curve leaves ample headroom for smooth final creep stop
  const targetDecel = 0.78;
  const safeApproachSpeed = Math.sqrt(2 * targetDecel * Math.max(distRemaining - 0.3, 0));
  const limitMps = kmhToMps(Math.max(18, speedLimitKmh - 4));
  const desiredSpeed = Math.min(limitMps, safeApproachSpeed);

  const error = desiredSpeed - speedMps;
  if (error > 1.2) {
    return { throttle: Math.min(0.85, 0.25 + error * 0.14), brake: 0 };
  }
  if (error > 0.15) {
    return { throttle: 0.2, brake: 0 };
  }
  if (error < -0.15) {
    return {
      throttle: 0,
      brake: Math.min(0.95, 0.25 + Math.abs(error) * 0.35),
    };
  }
  return { throttle: 0, brake: 0.18 };
}
