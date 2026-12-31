import { useEffect, useRef, useState } from 'react';
import {
  AttributionControl,
  GeoJSONSource,
  LngLatBounds,
  Map as MapLibreMap,
  MapLayerMouseEvent,
  NavigationControl,
  setWorkerUrl,
} from 'maplibre-gl';
import { LINE_LIST, LINES } from '../game/data/routes';
import type { LineId } from '../game/systems/types';
import 'maplibre-gl/dist/maplibre-gl.css';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';

export const OPENFREEMAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty';
setWorkerUrl(maplibreWorkerUrl);

type StationSelectionHandler = (stationId: string) => void;

interface OpenFreeMapProps {
  activeLineId: LineId;
  selectedStationId?: string | null;
  onSelectStation?: (stationId: string) => void;
  trainProgress?: number;
  followTrain?: boolean;
  miniMap?: boolean;
}

function routePosition(lineId: LineId, progress: number): [number, number] {
  const points = LINES[lineId].mapRoute;
  const lengths: number[] = [];
  let totalLength = 0;

  for (let index = 1; index < points.length; index += 1) {
    const [longitude, latitude] = points[index - 1];
    const [nextLongitude, nextLatitude] = points[index];
    const latitudeDelta = (nextLatitude - latitude) * Math.PI / 180;
    const longitudeDelta = (nextLongitude - longitude) * Math.PI / 180;
    const meanLatitude = ((latitude + nextLatitude) / 2) * Math.PI / 180;
    const segmentLength = 6_371_000 * Math.hypot(
      latitudeDelta,
      longitudeDelta * Math.cos(meanLatitude)
    );
    lengths.push(segmentLength);
    totalLength += segmentLength;
  }

  let remaining = Math.max(0, Math.min(1, progress)) * totalLength;
  for (let index = 0; index < lengths.length; index += 1) {
    if (remaining <= lengths[index] || index === lengths.length - 1) {
      const ratio = lengths[index] === 0 ? 0 : remaining / lengths[index];
      return [
        points[index][0] + (points[index + 1][0] - points[index][0]) * ratio,
        points[index][1] + (points[index + 1][1] - points[index][1]) * ratio,
      ];
    }
    remaining -= lengths[index];
  }
  return points[0];
}

function routeFeatureCollection() {
  return {
    type: 'FeatureCollection' as const,
    features: LINE_LIST.map((line) => ({
      type: 'Feature' as const,
      properties: { lineId: line.id },
      geometry: { type: 'LineString' as const, coordinates: line.mapRoute },
    })),
  };
}

function stationFeatureCollection() {
  return {
    type: 'FeatureCollection' as const,
    features: LINE_LIST.flatMap((line) =>
      line.stations.map((station) => ({
        type: 'Feature' as const,
        id: station.id,
        properties: {
          stationId: station.id,
          lineId: line.id,
          name: station.name,
          color: line.colorHex,
        },
        geometry: { type: 'Point' as const, coordinates: station.mapPosition },
      }))
    ),
  };
}

function trainFeatureCollection(lineId: LineId, progress: number) {
  const [longitude, latitude] = routePosition(lineId, progress);
  return {
    type: 'FeatureCollection' as const,
    features: [{
      type: 'Feature' as const,
      properties: {},
      geometry: { type: 'Point' as const, coordinates: [longitude, latitude] },
    }],
  };
}

function lineBounds(lineId: LineId): LngLatBounds {
  const bounds = new LngLatBounds();
  for (const point of LINES[lineId].mapRoute) bounds.extend(point);
  return bounds;
}

function whenStyleLoaded(map: MapLibreMap, update: () => void): () => void {
  let cancelled = false;
  const runUpdate = () => {
    if (cancelled) return;
    if (!map.isStyleLoaded()) {
      map.once('styledata', runUpdate);
      return;
    }
    update();
  };
  runUpdate();
  return () => {
    cancelled = true;
    map.off('styledata', runUpdate);
  };
}

export function OpenFreeMap({
  activeLineId,
  selectedStationId,
  onSelectStation,
  trainProgress,
  followTrain = false,
  miniMap = false,
}: OpenFreeMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const onSelectStationRef = useRef<StationSelectionHandler | undefined>(onSelectStation);
  const [loaded, setLoaded] = useState(false);
  const lastTrainUpdateRef = useRef(0);
  const activeLine = LINES[activeLineId];
  onSelectStationRef.current = onSelectStation;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const map = new MapLibreMap({
      container,
      style: OPENFREEMAP_STYLE,
      center: activeLine.mapRoute[0],
      zoom: miniMap ? 12.3 : 11.4,
      attributionControl: false,
      interactive: !miniMap,
      dragRotate: false,
      pitchWithRotate: false,
      minZoom: miniMap ? 9 : 8,
    });
    mapRef.current = map;
    if (!miniMap) {
      map.addControl(new AttributionControl({
        compact: true,
        customAttribution: '© OpenStreetMap contributors',
      }), 'bottom-right');
      map.addControl(new NavigationControl({ showCompass: false }), 'top-right');
    }

    const handleLoad = () => {
      map.addSource('routes', { type: 'geojson', data: routeFeatureCollection() });
      map.addSource('stations', { type: 'geojson', data: stationFeatureCollection() });
      map.addSource('train', { type: 'geojson', data: trainFeatureCollection(activeLineId, 0) });

      map.addLayer({
        id: 'route-casing',
        type: 'line',
        source: 'routes',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#f4f7f8',
          'line-width': ['case', ['==', ['get', 'lineId'], activeLineId], 8, 4],
          'line-opacity': ['case', ['==', ['get', 'lineId'], activeLineId], 0.88, 0.4],
        },
      });
      map.addLayer({
        id: 'route-lines',
        type: 'line',
        source: 'routes',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': [
            'match',
            ['get', 'lineId'],
            'line1', LINES.line1.colorHex,
            'line2', LINES.line2.colorHex,
            'line3', LINES.line3.colorHex,
            '#0E7C7B',
          ],
          'line-width': ['case', ['==', ['get', 'lineId'], activeLineId], 5, 2.5],
          'line-opacity': ['case', ['==', ['get', 'lineId'], activeLineId], 1, 0.6],
        },
      });
      map.addLayer({
        id: 'station-circles',
        type: 'circle',
        source: 'stations',
        paint: {
          'circle-radius': ['case', ['==', ['get', 'lineId'], activeLineId], 5.5, 3.5],
          'circle-color': ['get', 'color'],
          'circle-stroke-width': 1.5,
          'circle-stroke-color': '#ffffff',
        },
      });
      map.addLayer({
        id: 'selected-station',
        type: 'circle',
        source: 'stations',
        filter: ['==', ['get', 'stationId'], selectedStationId ?? ''],
        paint: {
          'circle-radius': 10,
          'circle-color': 'rgba(255,255,255,0)',
          'circle-stroke-width': 2,
          'circle-stroke-color': '#ffffff',
        },
      });
      map.addLayer({
        id: 'station-labels',
        type: 'symbol',
        source: 'stations',
        layout: {
          'text-field': ['get', 'name'],
          'text-font': ['Noto Sans Regular'],
          'text-size': miniMap ? 9 : 11,
          'text-offset': [0, 1.15],
          'text-anchor': 'top',
          'text-allow-overlap': false,
        },
        paint: {
          'text-color': '#ffffff',
          'text-halo-color': '#24343b',
          'text-halo-width': 1.5,
        },
      });
      map.addLayer({
        id: 'train-marker',
        type: 'circle',
        source: 'train',
        paint: {
          'circle-radius': miniMap ? 7 : 8,
          'circle-color': '#ffcf45',
          'circle-stroke-color': '#18252a',
          'circle-stroke-width': 2.5,
        },
      });

      if (onSelectStationRef.current) {
        map.on('click', 'station-circles', (event: MapLayerMouseEvent) => {
          const stationId = event.features?.[0]?.properties?.stationId;
          if (typeof stationId === 'string') onSelectStationRef.current?.(stationId);
        });
        map.on('mouseenter', 'station-circles', () => { map.getCanvas().style.cursor = 'pointer'; });
        map.on('mouseleave', 'station-circles', () => { map.getCanvas().style.cursor = ''; });
      }
      if (miniMap) {
        map.fitBounds(lineBounds(activeLineId), { padding: 14, maxZoom: 12.5, duration: 0 });
      } else {
        map.fitBounds(lineBounds(activeLineId), { padding: 40, maxZoom: 12, duration: 0 });
      }
      setLoaded(true);
    };
    map.on('load', handleLoad);

    const resizeObserver = new ResizeObserver(() => map.resize());
    resizeObserver.observe(container);
    return () => {
      resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, [miniMap]);

  useEffect(() => {
    onSelectStationRef.current = onSelectStation;
  }, [onSelectStation]);

  useEffect(() => {
    const map = mapRef.current;
    if (!loaded || !map) return;
    return whenStyleLoaded(map, () => {
      map.setFilter('selected-station', ['==', ['get', 'stationId'], selectedStationId ?? '']);
    });
  }, [loaded, selectedStationId]);

  useEffect(() => {
    const map = mapRef.current;
    if (!loaded || !map) return;
    return whenStyleLoaded(map, () => {
      map.setPaintProperty('route-casing', 'line-width', [
        'case', ['==', ['get', 'lineId'], activeLineId], 8, 4,
      ]);
      map.setPaintProperty('route-casing', 'line-opacity', [
        'case', ['==', ['get', 'lineId'], activeLineId], 0.88, 0.4,
      ]);
      map.setPaintProperty('route-lines', 'line-width', [
        'case', ['==', ['get', 'lineId'], activeLineId], 5, 2.5,
      ]);
      map.setPaintProperty('route-lines', 'line-opacity', [
        'case', ['==', ['get', 'lineId'], activeLineId], 1, 0.6,
      ]);
      map.setPaintProperty('station-circles', 'circle-radius', [
        'case', ['==', ['get', 'lineId'], activeLineId], 5.5, 3.5,
      ]);
      map.fitBounds(lineBounds(activeLineId), {
        padding: miniMap ? 14 : 40,
        maxZoom: miniMap ? 12.5 : 12,
        duration: 350,
      });
    });
  }, [activeLineId, loaded, miniMap]);

  useEffect(() => {
    const map = mapRef.current;
    if (!loaded || !map || !selectedStationId) return;
    const station = activeLine.stations.find((item) => item.id === selectedStationId);
    if (station) map.easeTo({ center: station.mapPosition, zoom: Math.max(map.getZoom(), 13), duration: 350 });
  }, [activeLine, loaded, selectedStationId]);

  useEffect(() => {
    const map = mapRef.current;
    if (!loaded || !map || trainProgress === undefined) return;
    const now = performance.now();
    if (now - lastTrainUpdateRef.current < 90) return;
    lastTrainUpdateRef.current = now;
    const trainSource = map.getSource('train') as GeoJSONSource | undefined;
    trainSource?.setData(trainFeatureCollection(activeLineId, trainProgress));
    if (followTrain) {
      map.easeTo({ center: routePosition(activeLineId, trainProgress), duration: 120 });
    }
  }, [activeLineId, followTrain, loaded, trainProgress]);

  return <div ref={containerRef} className="w-full h-full" aria-label="OpenStreetMap of Chattogram" />;
}
