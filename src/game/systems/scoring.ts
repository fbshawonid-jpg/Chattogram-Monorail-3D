import { STOP_GOOD_TOLERANCE_M, STOP_PERFECT_TOLERANCE_M } from './trainPhysics';
import type { StopScoreReport } from './types';

export function computeStopReport(params: {
  stationName: string;
  stationBangla: string;
  stopOffsetM: number;
  elapsedSec: number;
  targetSec: number;
  speedViolationSec: number;
  comfortPenalty: number;
  peakActive: boolean;
  badgeUnlocked?: string | null;
}): StopScoreReport {
  const absOff = Math.abs(params.stopOffsetM);

  // Stopping alignment accuracy (100 for <= 1.5m)
  let alignmentScore = 100;
  if (absOff > STOP_PERFECT_TOLERANCE_M && absOff <= STOP_GOOD_TOLERANCE_M) {
    alignmentScore = Math.round(98 - (absOff - STOP_PERFECT_TOLERANCE_M) * 8);
  } else if (absOff > STOP_GOOD_TOLERANCE_M) {
    alignmentScore = Math.max(30, Math.round(74 - (absOff - STOP_GOOD_TOLERANCE_M) * 5));
  }

  // Schedule on-time score
  const delaySec = Math.max(0, params.elapsedSec - params.targetSec);
  const onTimeScore = Math.max(40, Math.round(100 - delaySec * 1.4));

  // Speed limit compliance
  const speedComplianceScore = Math.max(
    30,
    Math.round(100 - params.speedViolationSec * 4.5)
  );

  // Ride comfort
  const comfortScore = Math.max(30, Math.round(100 - params.comfortPenalty));

  // Overall passenger satisfaction
  const satisfaction = Math.round(
    alignmentScore * 0.35 +
      onTimeScore * 0.2 +
      speedComplianceScore * 0.2 +
      comfortScore * 0.25
  );

  let grade: StopScoreReport['grade'] = 'D';
  if (satisfaction >= 92) grade = 'S';
  else if (satisfaction >= 82) grade = 'A';
  else if (satisfaction >= 70) grade = 'B';
  else if (satisfaction >= 55) grade = 'C';

  const peakMultiplier = params.peakActive ? 1.5 : 1.0;
  const creditsEarned = Math.round((70 + satisfaction * 0.9) * peakMultiplier);
  const xpEarned = Math.round((45 + satisfaction * 0.65) * peakMultiplier);

  return {
    stationName: params.stationName,
    stationBangla: params.stationBangla,
    stopOffsetM: Math.round(params.stopOffsetM * 10) / 10,
    alignmentScore,
    onTimeScore,
    speedComplianceScore,
    comfortScore,
    satisfaction,
    grade,
    creditsEarned,
    xpEarned,
    peakMultiplier,
    badgeUnlocked: params.badgeUnlocked ?? null,
  };
}
