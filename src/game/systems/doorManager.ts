import { DOOR_SAFE_SPEED_MPS } from './trainPhysics';
import type { DoorState } from './types';

export interface DoorSystemState {
  state: DoorState;
  /** 0 = fully closed, 1 = fully open */
  progress: number;
  lastActionWarning: boolean;
}

export function createInitialDoorState(): DoorSystemState {
  return {
    state: 'closed',
    progress: 0,
    lastActionWarning: false,
  };
}

/**
 * Attempt to toggle synchronized train + Platform Screen Doors (PSD).
 * Enforces safety lock when enabled and the train is moving.
 */
export function toggleDoors(
  current: DoorSystemState,
  speedMps: number,
  safetyLockEnabled: boolean
): DoorSystemState {
  if (safetyLockEnabled && Math.abs(speedMps) > DOOR_SAFE_SPEED_MPS) {
    return {
      ...current,
      lastActionWarning: true,
    };
  }

  if (current.state === 'closed' || current.state === 'closing') {
    return { state: 'opening', progress: current.progress, lastActionWarning: false };
  }
  return { state: 'closing', progress: current.progress, lastActionWarning: false };
}

/** Step door open/close animation (takes ~1.4 seconds each way) */
export function stepDoorState(current: DoorSystemState, rawDt: number): DoorSystemState {
  const dt = Math.min(Math.max(rawDt, 0), 0.05);
  const rate = 1 / 1.35;

  if (current.state === 'opening') {
    const next = Math.min(1, current.progress + rate * dt);
    return {
      state: next >= 1 ? 'open' : 'opening',
      progress: next,
      lastActionWarning: false,
    };
  }
  if (current.state === 'closing') {
    const next = Math.max(0, current.progress - rate * dt);
    return {
      state: next <= 0 ? 'closed' : 'closing',
      progress: next,
      lastActionWarning: false,
    };
  }
  return current;
}

export function areDoorsBlockingMotion(current: DoorSystemState): boolean {
  return current.state !== 'closed' || current.progress > 0.01;
}
