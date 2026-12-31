import { useState } from 'react';
import { MapPin, X } from 'lucide-react';
import { LINE_LIST, NETWORK_DIAGRAM_PATH, OSM_ROUTE_WARNINGS } from '../game/data/routes';
import type { LineId, StationDef } from '../game/systems/types';
import { useHudSelector } from '../game/systems/hudStore';
import { OpenFreeMap } from './OpenFreeMap';

interface MapModalProps {
  activeLineId: LineId;
  onSelectLine: (id: LineId) => void;
  onClose: () => void;
}

export function MapModal({ activeLineId, onSelectLine, onClose }: MapModalProps) {
  const [tab, setTab] = useState<'map' | 'diagram'>('map');
  const activeLine = LINE_LIST.find((line) => line.id === activeLineId) ?? LINE_LIST[0];
  const [selectedStation, setSelectedStation] = useState<StationDef | null>(activeLine.stations[0]);
  const trainProgress = useHudSelector((snapshot) =>
    snapshot.distanceAlongM / Math.max(snapshot.totalLengthM, 1)
  );

  const selectStation = (stationId: string) => {
    for (const line of LINE_LIST) {
      const station = line.stations.find((item) => item.id === stationId);
      if (station) {
        onSelectLine(line.id);
        setSelectedStation(station);
        return;
      }
    }
  };

  return (
    <div
      className="scroll-overlay fixed inset-0 z-40 flex items-center justify-center bg-black/72"
      role="dialog"
      aria-modal="true"
      aria-label="Chattogram Monorail Network Map"
    >
      <div className="w-full max-w-6xl h-[84vh] max-h-[calc(100dvh-2rem)] bg-[#0f1d24] border border-white/15 rounded-xl overflow-hidden flex flex-col shadow-2xl">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
          <div className="flex items-center gap-4 min-w-0">
            <h2 className="font-display font-bold text-lg text-white whitespace-nowrap">
              Chattogram Network Map
            </h2>
            <div className="flex items-center gap-1 bg-white/8 p-1 rounded-lg">
              <button
                type="button"
                onClick={() => setTab('map')}
                aria-pressed={tab === 'map'}
                className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                  tab === 'map' ? 'bg-[#0E7C7B] text-white' : 'text-[#c9dae0] hover:bg-white/10'
                }`}
              >
                Street Map
              </button>
              <button
                type="button"
                onClick={() => setTab('diagram')}
                aria-pressed={tab === 'diagram'}
                className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                  tab === 'diagram' ? 'bg-[#0E7C7B] text-white' : 'text-[#c9dae0] hover:bg-white/10'
                }`}
              >
                Route Diagram
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Network Map"
            className="w-8 h-8 flex items-center justify-center rounded-md hover:bg-white/10 text-[#d8e5e9] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 min-h-0 grid grid-cols-1 grid-rows-[minmax(100px,35%)_minmax(0,1fr)] md:grid-cols-[250px_1fr] md:grid-rows-1">
          <aside className="min-h-0 border-b md:border-b-0 md:border-r border-white/10 p-4 overflow-y-auto modal-scroll flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              {LINE_LIST.map((line) => (
                <button
                  key={line.id}
                  type="button"
                  onClick={() => {
                    onSelectLine(line.id);
                    setSelectedStation(line.stations[0]);
                  }}
                  aria-pressed={line.id === activeLineId}
                  className={`flex items-center justify-between px-3 py-2 rounded-lg text-left text-xs font-semibold cursor-pointer border ${
                    line.id === activeLineId
                      ? 'bg-white/12 border-[#2ad1c9] text-white'
                      : 'bg-white/4 border-white/8 text-[#c9dae0] hover:bg-white/8'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: line.colorHex }} />
                    <span>{line.code} · {line.lengthKm} km</span>
                  </span>
                  <span className="text-[11px] text-[#9eb6bf]">{line.stations.length} stops</span>
                </button>
              ))}
            </div>

            <div className="flex flex-col gap-1">
              <div className="text-xs font-semibold text-[#9eb6bf] mb-1">
                {tab === 'map' ? 'Stations on corridor' : 'Route stations'}
              </div>
              {activeLine.stations.map((station) => (
                <button
                  key={station.id}
                  type="button"
                  onClick={() => {
                    setSelectedStation(station);
                    setTab('map');
                  }}
                  className={`flex flex-col items-start px-3 py-2 rounded-md text-left cursor-pointer transition-colors ${
                    selectedStation?.id === station.id
                      ? 'bg-[#0E7C7B]/30 text-white'
                      : 'hover:bg-white/8 text-[#dce7eb]'
                  }`}
                >
                  <span className="text-xs font-semibold">{station.name}</span>
                  <span className="text-[11px] text-[#9edbd8]">
                    {station.bangla} · {station.km.toFixed(1)} km
                  </span>
                </button>
              ))}
            </div>
            {selectedStation && (
              <div className="mt-auto rounded-lg border border-white/10 bg-black/15 p-3 text-[11px] text-[#a9c0c8]">
                <div className="font-semibold text-white">{selectedStation.name}</div>
                <div className="mt-1">{selectedStation.mapNote}</div>
                {selectedStation.osmMatch && (
                  <div className="mt-1 text-[#9edbd8]">OSM reference: {selectedStation.osmMatch}</div>
                )}
              </div>
            )}
            {OSM_ROUTE_WARNINGS.map((warning) => (
              <div
                key={warning}
                role="note"
                className="rounded-lg border border-amber-300/25 bg-amber-500/10 p-2 text-[10px] leading-relaxed text-amber-100"
              >
                Route alignment note: {warning}
              </div>
            ))}
          </aside>

          <div className="relative w-full h-full min-h-[min(320px,40dvh)] bg-[#0b161b]">
            {tab === 'map' ? (
              <OpenFreeMap
                activeLineId={activeLineId}
                selectedStationId={selectedStation?.id}
                onSelectStation={selectStation}
                trainProgress={trainProgress}
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center p-4 bg-[#e8eff2]">
                <img
                  src={NETWORK_DIAGRAM_PATH}
                  alt="Chattogram Monorail Network Proposed Transit Route Diagram"
                  referrerPolicy="no-referrer"
                  className="max-w-full max-h-full object-contain rounded-lg shadow-md"
                />
              </div>
            )}
            {tab === 'map' && (
              <div className="absolute left-3 top-3 flex items-center gap-1.5 rounded-md bg-[#0f1d24]/90 border border-white/15 px-2.5 py-1.5 text-[11px] font-semibold text-white pointer-events-none">
                <MapPin className="w-3.5 h-3.5 text-[#2ad1c9]" />
                {activeLine.code} · OSM corridor
              </div>
            )}
          </div>
        </div>
        <div className="border-t border-white/10 px-4 py-2 text-[10px] text-[#9eb6bf]">
          © OpenStreetMap contributors · Map data available under the Open Database License.
        </div>
      </div>
    </div>
  );
}
