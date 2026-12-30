import { useSyncExternalStore } from 'react';
import type { HudSnapshot } from './types';

export const INITIAL_HUD_SNAPSHOT: HudSnapshot = {
  speedKmh: 0,
  speedLimitKmh: 50,
  throttle: 0,
  brake: 0.35,
  emergencyBrake: false,
  distanceAlongM: 0,
  totalLengthM: 1000,
  currentStationIndex: 0,
  nextStationIndex: 1,
  distanceToNextM: 400,
  atStation: false,
  alignedPerfectly: false,
  stopOffsetM: 0,
  doorState: 'closed',
  doorProgress: 0,
  doorLockedWarning: false,
  headlightsOn: true,
  wipersOn: false,
  cameraMode: 'cockpit',
  tripElapsedSec: 0,
  scheduleTargetSec: 90,
  speedViolations: 0,
  comfortPenalty: 0,
  announcementText: '',
  announcementBangla: '',
  trainingStep: 0,
  passengerBoarded: false,
  passengerTappedIn: false,
  passengerArrived: false,
  tripComplete: false,
  finalReport: null,
  peakActive: true,
  stopsCompleted: 0,
  totalStops: 5,
  passengerCount: 18,
  boardingStatus: 'idle',
  doorCloseCountdownSec: null,
  exitedCount: 0,
  boardedCount: 0,
  reduceSpeedWarning: false,
  passengerStage: 'booking',
  passengerScenario: null,
  passengerArrivalCountdownSec: null,
  passengerBoardCountdownSec: null,
  passengerActiveTicket: null,
  passengerTravelDir: 1,
  reversing: false,
  brakeEngaged: true,
  closeDoorsWarning: false,
};

type Listener = () => void;

class HudStore {
  private snapshot: HudSnapshot = INITIAL_HUD_SNAPSHOT;
  private listeners = new Set<Listener>();

  getSnapshot = (): HudSnapshot => this.snapshot;

  setSnapshot = (next: HudSnapshot): void => {
    this.snapshot = next;
    this.listeners.forEach((l) => l());
  };

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
}

export const hudStore = new HudStore();

/**
 * Subscribe to a small derived slice of the HUD snapshot via useSyncExternalStore.
 * React skips re-rendering any component whose selected value is Object.is equal.
 */
export function useHudSelector<T>(selector: (snap: HudSnapshot) => T): T {
  return useSyncExternalStore(
    hudStore.subscribe,
    () => selector(hudStore.getSnapshot()),
    () => selector(INITIAL_HUD_SNAPSHOT)
  );
}
