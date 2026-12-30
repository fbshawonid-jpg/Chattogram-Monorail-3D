import type { StopScoreReport } from '../game/systems/types';

interface PauseModalProps {
  onResume: () => void;
  onRestart: () => void;
  onTitle: () => void;
}

export function PauseModal({ onResume, onRestart, onTitle }: PauseModalProps) {
  return (
    <div
      className="scroll-overlay fixed inset-0 z-40 flex items-center justify-center bg-black/68"
      role="dialog"
      aria-modal="true"
      aria-label="Simulation Paused"
    >
      <div className="w-full max-w-sm bg-[#0f1d24] border border-white/15 rounded-xl p-6 flex flex-col gap-4 shadow-2xl text-center">
        <h2 className="font-display font-bold text-2xl text-white">Paused</h2>
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={onResume}
            className="w-full py-2.5 rounded-lg bg-[#0E7C7B] hover:bg-[#119492] text-white font-display font-bold text-sm cursor-pointer"
          >
            Resume
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="w-full py-2.5 rounded-lg bg-white/10 hover:bg-white/16 text-white font-semibold text-sm cursor-pointer"
          >
            Restart Corridor
          </button>
          <button
            type="button"
            onClick={onTitle}
            className="w-full py-2.5 rounded-lg bg-white/5 hover:bg-white/12 text-[#c6d7dd] font-medium text-sm cursor-pointer"
          >
            Return to Home
          </button>
        </div>
      </div>
    </div>
  );
}

interface TripSummaryModalProps {
  report: StopScoreReport;
  bestScore: number;
  onPlayAgain: () => void;
  onTitle: () => void;
}

export function TripSummaryModal({
  report,
  bestScore,
  onPlayAgain,
  onTitle,
}: TripSummaryModalProps) {
  return (
    <div
      className="scroll-overlay fixed inset-0 z-40 flex items-center justify-center bg-black/72"
      role="dialog"
      aria-modal="true"
      aria-label="Corridor Run Complete"
    >
      <div className="w-full max-w-md bg-[#0f1d24] border border-[#2ad1c9]/40 rounded-xl p-6 flex flex-col gap-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold text-[#3ee4dc]">Terminus Reached</div>
            <h2 className="font-display font-bold text-2xl text-white">
              {report.stationName}
            </h2>
            <div className="text-sm text-[#9edbd8]">{report.stationBangla}</div>
          </div>
          <div className="w-14 h-14 rounded-xl bg-[#0E7C7B] flex items-center justify-center font-display font-extrabold text-3xl text-white shadow-lg">
            {report.grade}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2.5 text-center">
          <div className="p-3 rounded-lg bg-white/6 border border-white/10">
            <div className="font-mono-num text-xl font-bold text-white">
              {report.satisfaction}%
            </div>
            <div className="text-[11px] text-[#9eb6bf]">Satisfaction</div>
          </div>
          <div className="p-3 rounded-lg bg-white/6 border border-white/10">
            <div className="font-mono-num text-xl font-bold text-[#3ee4dc]">
              {report.stopOffsetM > 0 ? '+' : ''}
              {report.stopOffsetM.toFixed(1)}m
            </div>
            <div className="text-[11px] text-[#9eb6bf]">Alignment</div>
          </div>
          <div className="p-3 rounded-lg bg-white/6 border border-white/10">
            <div className="font-mono-num text-xl font-bold text-[#fbbf24]">
              +৳{report.creditsEarned}
            </div>
            <div className="text-[11px] text-[#9eb6bf]">+{report.xpEarned} XP</div>
          </div>
        </div>

        <div className="text-xs text-[#b8ced5] flex items-center justify-between border-t border-white/10 pt-3">
          <span>Comfort {report.comfortScore}% · On-Time {report.onTimeScore}%</span>
          <span className="font-mono-num">Best {bestScore}%</span>
        </div>

        {report.badgeUnlocked && (
          <div className="p-2.5 rounded-lg bg-[#fbbf24]/15 border border-[#fbbf24]/40 text-xs text-[#fde68a] font-semibold text-center">
            Commemorative route badge added to your Trading Hub!
          </div>
        )}

        <div className="flex gap-2.5">
          <button
            type="button"
            data-start="true"
            onClick={onPlayAgain}
            className="flex-1 py-2.5 rounded-lg bg-[#0E7C7B] hover:bg-[#119492] text-white font-display font-bold text-sm cursor-pointer"
          >
            Drive Again
          </button>
          <button
            type="button"
            onClick={onTitle}
            className="px-4 py-2.5 rounded-lg bg-white/10 hover:bg-white/16 text-white text-sm font-semibold cursor-pointer"
          >
            Return to Home
          </button>
        </div>
      </div>
    </div>
  );
}
