import { useHudSelector } from '../game/systems/hudStore';
import type { LineId } from '../game/systems/types';
import { OpenFreeMap } from './OpenFreeMap';

export function MapMiniMap({ lineId }: { lineId: LineId }) {
  const progress = useHudSelector((snapshot) =>
    snapshot.distanceAlongM / Math.max(snapshot.totalLengthM, 1)
  );

  return (
    <div className="absolute left-0 top-[calc(100%+5rem)] md:top-[calc(100%+0.375rem)] w-[118px] h-[82px] sm:w-[132px] sm:h-[92px] overflow-hidden rounded-lg border border-white/35 shadow-xl shadow-black/40 pointer-events-none">
      <OpenFreeMap
        activeLineId={lineId}
        trainProgress={progress}
        followTrain
        miniMap
      />
      <div className="absolute left-1.5 top-1.5 rounded bg-[#0f1d24]/90 px-1.5 py-0.5 text-[9px] font-bold text-white pointer-events-none">
        {lineId.toUpperCase()}
      </div>
      <div className="absolute bottom-0 left-0 right-0 bg-[#0f1d24]/85 px-1.5 py-0.5 text-[8px] text-white/90 truncate pointer-events-none">
        © OpenStreetMap contributors
      </div>
    </div>
  );
}
