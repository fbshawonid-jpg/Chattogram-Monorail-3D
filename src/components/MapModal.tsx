import { useCallback, useEffect, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
  InfoWindow,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { MapPin, X } from 'lucide-react';
import { LINE_LIST, NETWORK_DIAGRAM_PATH } from '../game/data/routes';
import type { LineId, StationDef } from '../game/systems/types';

interface MapModalProps {
  activeLineId: LineId;
  onSelectLine: (id: LineId) => void;
  onClose: () => void;
}

interface ResolvedPlacePin {
  stationId: string;
  name: string;
  bangla: string;
  lineColor: string;
  landmark: string;
  address: string;
  lat: number;
  lng: number;
}

const DEFAULT_CHATTOGRAM_CENTER = { lat: 22.3569, lng: 91.7832 };

function StationMapInner({
  selectedStation,
  lineColor,
  onPinResolved,
  resolvedPin,
  onCloseInfo,
}: {
  selectedStation: StationDef | null;
  lineColor: string;
  onPinResolved: (pin: ResolvedPlacePin) => void;
  resolvedPin: ResolvedPlacePin | null;
  onCloseInfo: () => void;
}) {
  const map = useMap();
  const placesLib = useMapsLibrary('places');
  const [statusMsg, setStatusMsg] = useState<string>('');
  const lastQueriedRef = useRef<string>('');
  const cacheRef = useRef<Record<string, ResolvedPlacePin>>({});
  const onPinResolvedRef = useRef(onPinResolved);
  onPinResolvedRef.current = onPinResolved;

  const selectedId = selectedStation?.id ?? '';
  const selectedQuery = selectedStation?.mapQuery ?? '';
  const selectedName = selectedStation?.name ?? '';
  const selectedBangla = selectedStation?.bangla ?? '';
  const selectedLandmark = selectedStation?.landmark ?? '';

  useEffect(() => {
    if (!placesLib || !selectedId || !selectedQuery) return;

    const cached = cacheRef.current[selectedId];
    if (cached) {
      onPinResolvedRef.current(cached);
      map?.panTo({ lat: cached.lat, lng: cached.lng });
      map?.setZoom(14);
      setStatusMsg('');
      return;
    }

    if (lastQueriedRef.current === selectedId) return;
    lastQueriedRef.current = selectedId;

    let cancelled = false;
    setStatusMsg(`Locating ${selectedName}...`);

    (async () => {
      try {
        const { places } = await placesLib.Place.searchByText({
          textQuery: selectedQuery,
          fields: ['displayName', 'formattedAddress', 'location'],
          maxResultCount: 1,
        });
        if (cancelled) return;
        const first = places?.[0];
        if (!first?.location) {
          setStatusMsg(`No map result found for ${selectedName}.`);
          return;
        }
        const pin: ResolvedPlacePin = {
          stationId: selectedId,
          name: selectedName,
          bangla: selectedBangla,
          lineColor,
          landmark: selectedLandmark,
          address: first.formattedAddress || first.displayName || selectedName,
          lat: first.location.lat(),
          lng: first.location.lng(),
        };
        cacheRef.current[selectedId] = pin;
        onPinResolvedRef.current(pin);
        setStatusMsg('');
        map?.panTo({ lat: pin.lat, lng: pin.lng });
        map?.setZoom(14);
      } catch (err) {
        if (cancelled) return;
        const msg = String(err);
        if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('OVER_QUERY_LIMIT')) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setStatusMsg('Unable to look up station details right now.');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [placesLib, map, selectedId, selectedQuery, selectedName, selectedBangla, selectedLandmark, lineColor]);

  return (
    <>
      {resolvedPin && (
        <>
          <AdvancedMarker
            position={{ lat: resolvedPin.lat, lng: resolvedPin.lng }}
            title={`${resolvedPin.name} (${resolvedPin.bangla})`}
          >
            <div
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-md border-2 border-white shadow-lg text-white text-xs font-bold"
              style={{ backgroundColor: resolvedPin.lineColor }}
            >
              <MapPin className="w-3.5 h-3.5 shrink-0" />
              <span>{resolvedPin.name}</span>
            </div>
          </AdvancedMarker>
          <InfoWindow
            position={{ lat: resolvedPin.lat, lng: resolvedPin.lng }}
            onCloseClick={onCloseInfo}
          >
            <div className="text-[#0f1f26] p-1 max-w-[220px]">
              <div className="font-bold text-sm">{resolvedPin.name}</div>
              <div className="text-xs text-[#0E7C7B] font-semibold">{resolvedPin.bangla}</div>
              <div className="text-xs text-slate-600 mt-1">{resolvedPin.landmark}</div>
              <div className="text-[11px] text-slate-500 mt-1">{resolvedPin.address}</div>
            </div>
          </InfoWindow>
        </>
      )}
      {statusMsg && (
        <div className="absolute bottom-3 left-3 bg-[#0f1d24]/92 text-white text-xs px-3 py-1.5 rounded-md border border-white/15">
          {statusMsg}
        </div>
      )}
    </>
  );
}

export function MapModal({ activeLineId, onSelectLine, onClose }: MapModalProps) {
  const [tab, setTab] = useState<'schematic' | 'google'>('schematic');
  const [selectedStation, setSelectedStation] = useState<StationDef | null>(null);
  const [resolvedPin, setResolvedPin] = useState<ResolvedPlacePin | null>(null);

  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
  const activeLine = LINE_LIST.find((l) => l.id === activeLineId) ?? LINE_LIST[0];

  const handlePinResolved = useCallback((pin: ResolvedPlacePin) => {
    setResolvedPin(pin);
  }, []);

  return (
    <div
      className="scroll-overlay fixed inset-0 z-40 flex items-center justify-center bg-black/72"
      role="dialog"
      aria-modal="true"
      aria-label="Chattogram Monorail Network Map"
    >
      <div className="w-full max-w-5xl h-[82vh] max-h-[calc(100dvh-2rem)] bg-[#0f1d24] border border-white/15 rounded-xl overflow-hidden flex flex-col shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
          <div className="flex items-center gap-4">
            <h2 className="font-display font-bold text-lg text-white">
              Chattogram Network Map
            </h2>
            <div className="flex items-center gap-1 bg-white/8 p-1 rounded-lg">
              <button
                type="button"
                onClick={() => setTab('schematic')}
                className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                  tab === 'schematic'
                    ? 'bg-[#0E7C7B] text-white'
                    : 'text-[#c9dae0] hover:bg-white/10'
                }`}
              >
                Route Diagram
              </button>
              <button
                type="button"
                onClick={() => setTab('google')}
                className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                  tab === 'google'
                    ? 'bg-[#0E7C7B] text-white'
                    : 'text-[#c9dae0] hover:bg-white/10'
                }`}
              >
                Live Google Map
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

        {/* Content Body */}
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[260px_1fr]">
          {/* Sidebar: Lines & Stations */}
          <div className="border-b md:border-b-0 md:border-r border-white/10 p-4 overflow-y-auto modal-scroll flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              {LINE_LIST.map((line) => (
                <button
                  key={line.id}
                  type="button"
                  onClick={() => {
                    onSelectLine(line.id);
                    setSelectedStation(line.stations[0]);
                  }}
                  className={`flex items-center justify-between px-3 py-2 rounded-lg text-left text-xs font-semibold cursor-pointer border ${
                    line.id === activeLineId
                      ? 'bg-white/12 border-[#2ad1c9] text-white'
                      : 'bg-white/4 border-white/8 text-[#c9dae0] hover:bg-white/8'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-sm"
                      style={{ backgroundColor: line.colorHex }}
                    />
                    <span>{line.code} · {line.lengthKm} km</span>
                  </span>
                  <span className="text-[11px] text-[#9eb6bf]">{line.stations.length} stops</span>
                </button>
              ))}
            </div>

            <div className="flex flex-col gap-1">
              <div className="text-xs font-semibold text-[#9eb6bf] mb-1">
                {tab === 'google' ? 'Click station to locate on map' : 'Stations on corridor'}
              </div>
              {activeLine.stations.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setSelectedStation(s);
                    setTab('google');
                  }}
                  className={`flex flex-col items-start px-3 py-2 rounded-md text-left cursor-pointer transition-colors ${
                    selectedStation?.id === s.id
                      ? 'bg-[#0E7C7B]/30 text-white'
                      : 'hover:bg-white/8 text-[#dce7eb]'
                  }`}
                >
                  <span className="text-xs font-semibold">{s.name}</span>
                  <span className="text-[11px] text-[#9edbd8]">
                    {s.bangla} · {s.km.toFixed(1)} km
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Main Map View */}
          <div className="relative w-full h-full min-h-[min(320px,40dvh)] bg-[#0b161b]">
            {tab === 'schematic' ? (
              <div className="w-full h-full flex items-center justify-center p-4 bg-[#e8eff2]">
                <img
                  src={NETWORK_DIAGRAM_PATH}
                  alt="Chattogram Monorail Network Proposed Transit Route Diagram"
                  referrerPolicy="no-referrer"
                  className="max-w-full max-h-full object-contain rounded-lg shadow-md"
                />
              </div>
            ) : apiKey ? (
              <APIProvider apiKey={apiKey} language="en" region="BD">
                <div className="w-full h-full relative">
                  <GoogleMap
                    style={{ width: '100%', height: '100%' }}
                    defaultCenter={DEFAULT_CHATTOGRAM_CENTER}
                    defaultZoom={12}
                    mapId="DEMO_MAP_ID"
                    gestureHandling="greedy"
                    internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                  >
                    <StationMapInner
                      selectedStation={selectedStation}
                      lineColor={activeLine.colorHex}
                      onPinResolved={handlePinResolved}
                      resolvedPin={resolvedPin}
                      onCloseInfo={() => setResolvedPin(null)}
                    />
                  </GoogleMap>
                </div>
              </APIProvider>
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center gap-2 text-[#c8dae0]">
                <MapPin className="w-8 h-8 text-[#2ad1c9]" />
                <div className="font-display font-bold text-base text-white">
                  Google Maps key not configured
                </div>
                <p className="text-xs max-w-sm text-[#9bb3bc]">
                  Enable Google Maps Platform to inspect real Chattogram station locations interactively.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
