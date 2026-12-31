import type { LineDef, LineId } from '../systems/types';
import OSM_ROUTES from './osm-routes.json';

const stationMapData = (id: keyof typeof OSM_ROUTES.stations) => {
  const station = OSM_ROUTES.stations[id];
  if (!station) throw new Error(`Missing OSM location for station "${id}"`);
  const [longitude, latitude] = station.position;
  const mapPosition: [number, number] = [longitude, latitude];
  return {
    mapPosition,
    osmMatch: station.osmMatch,
    mapNote: station.mapNote,
  };
};

const mapRoute = (id: LineId): [number, number][] =>
  OSM_ROUTES.routes[id].map(([longitude, latitude]) => {
    const position: [number, number] = [longitude, latitude];
    return position;
  });

export const getOsmRoute = mapRoute;

export const OSM_ROUTE_WARNINGS: string[] = OSM_ROUTES.routeWarnings ?? [];

/**
 * Chattogram Monorail Proposed Network — 3 Elevated Lines
 * Track lengths are scaled gracefully for engaging ~4–6 minute playable runs
 * while displaying authentic proposed corridor distances in km.
 */
export const LINES: Record<LineId, LineDef> = {
  line1: {
    id: 'line1',
    code: 'L1',
    name: 'Line 1 · Teal Corridor',
    colorHex: '#0E7C7B',
    lengthKm: 26.5,
    origin: 'Kalurghat',
    destination: 'Shah Amanat Airport',
    baseFare: 30,
    maxSpeedKmh: 95,
    waypoints: [
      [0, 9.5, 1180],
      [0, 9.5, 860],
      [18, 9.5, 580],
      [34, 9.5, 310],
      [20, 10.2, 40],
      [-28, 12.0, -240],
      [-55, 12.2, -520],
      [-20, 10.5, -800],
      [28, 9.8, -1080],
      [60, 9.5, -1350],
    ],
    stations: [
      {
        id: 'bahaddarhat',
        ...stationMapData('bahaddarhat'),
        name: 'Bahaddarhat',
        bangla: 'বহদ্দারহাট',
        t: 0.04,
        km: 0.0,
        approachSpeedKmh: 50,
        mapQuery: 'Bahaddarhat, Chattogram, Bangladesh',
        landmark: 'Arched junction & busy commercial avenue',
      },
      {
        id: 'chawkbazar',
        ...stationMapData('chawkbazar'),
        name: 'Chawkbazar',
        bangla: 'চকবাজার',
        t: 0.24,
        km: 3.4,
        approachSpeedKmh: 55,
        mapQuery: 'Chawkbazar, Chattogram, Bangladesh',
        landmark: 'Historic market & college boulevard',
      },
      {
        id: 'lalkhan',
        ...stationMapData('lalkhan'),
        name: 'Lalkhan Bazar',
        bangla: 'লালখান বাজার',
        t: 0.44,
        km: 6.8,
        approachSpeedKmh: 50,
        mapQuery: 'Lalkhan Bazar, Chattogram, Bangladesh',
        landmark: 'Hillside overpass & leafy ridges',
      },
      {
        id: 'dewanhat',
        ...stationMapData('dewanhat'),
        name: 'Dewanhat',
        bangla: 'দেওয়ানহাট',
        t: 0.62,
        km: 10.2,
        approachSpeedKmh: 55,
        mapQuery: 'Dewanhat, Chattogram, Bangladesh',
        landmark: 'Twin-tower urban core viaduct',
      },
      {
        id: 'tigerpass',
        ...stationMapData('tigerpass'),
        name: 'Tiger Pass',
        bangla: 'টাইগার পাস',
        t: 0.78,
        km: 14.5,
        approachSpeedKmh: 50,
        riverView: true,
        interchange: ['line2'],
        mapQuery: 'Tiger Pass, Chattogram, Bangladesh',
        landmark: 'Lush hillcrest & Karnaphuli River lookout',
      },
      {
        id: 'airport',
        ...stationMapData('airport'),
        name: 'Shah Amanat Airport',
        bangla: 'শাহ আমানত বিমানবন্দর',
        t: 0.95,
        km: 26.5,
        approachSpeedKmh: 45,
        riverView: true,
        isAirport: true,
        mapQuery: 'Shah Amanat International Airport, Chattogram, Bangladesh',
        landmark: 'Patenga coast & international terminal',
      },
    ],
    mapRoute: mapRoute('line1'),
  },
  line2: {
    id: 'line2',
    code: 'L2',
    name: 'Line 2 · Blue Corridor',
    colorHex: '#1B4965',
    lengthKm: 13.5,
    origin: 'City Gate',
    destination: 'Shaheed Bashiruzzaman Sq.',
    baseFare: 25,
    maxSpeedKmh: 90,
    waypoints: [
      [-10, 9.5, 960],
      [-5, 9.5, 650],
      [25, 10.0, 340],
      [32, 10.5, 40],
      [-10, 11.2, -260],
      [-32, 10.0, -560],
      [-12, 9.5, -860],
      [20, 9.5, -1100],
    ],
    stations: [
      {
        id: 'citygate',
        ...stationMapData('citygate'),
        name: 'City Gate',
        bangla: 'সিটি গেট',
        t: 0.05,
        km: 0.0,
        approachSpeedKmh: 50,
        mapQuery: 'City Gate, Chattogram, Bangladesh',
        landmark: 'Northern highway gateway',
      },
      {
        id: 'akkhan',
        ...stationMapData('akkhan'),
        name: 'A.K. Khan',
        bangla: 'এ.কে. খান',
        t: 0.25,
        km: 2.6,
        approachSpeedKmh: 55,
        mapQuery: 'AK Khan Gate, Chattogram, Bangladesh',
        landmark: 'Major inter-district transit hub',
      },
      {
        id: 'nimtoli',
        ...stationMapData('nimtoli'),
        name: 'Nimtoli',
        bangla: 'নিমতলী',
        t: 0.48,
        km: 6.2,
        approachSpeedKmh: 50,
        mapQuery: 'Nimtoli, Chattogram, Bangladesh',
        landmark: 'Port corridor boulevard',
      },
      {
        id: 'sadarghat',
        ...stationMapData('sadarghat'),
        name: 'Sadarghat',
        bangla: 'সদরঘাট',
        t: 0.68,
        km: 9.1,
        approachSpeedKmh: 45,
        riverView: true,
        mapQuery: 'Sadarghat, Chattogram, Bangladesh',
        landmark: 'Riverfront jetties & cargo ships',
      },
      {
        id: 'firingibazar',
        ...stationMapData('firingibazar'),
        name: 'Firingi Bazar',
        bangla: 'ফিরিঙ্গি বাজার',
        t: 0.84,
        km: 11.4,
        approachSpeedKmh: 45,
        riverView: true,
        interchange: ['line3'],
        mapQuery: 'Firingi Bazar, Chattogram, Bangladesh',
        landmark: 'Line 2 & 3 interchange along Karnaphuli',
      },
      {
        id: 'bashiruzzaman',
        ...stationMapData('bashiruzzaman'),
        name: 'Bashiruzzaman Sq.',
        bangla: 'বশিরুজ্জামান চত্বর',
        t: 0.96,
        km: 13.5,
        approachSpeedKmh: 45,
        riverView: true,
        mapQuery: 'Shaheed Bashiruzzaman Square, Chattogram, Bangladesh',
        landmark: 'Southern heritage terminus plaza',
      },
    ],
    mapRoute: mapRoute('line2'),
  },
  line3: {
    id: 'line3',
    code: 'L3',
    name: 'Line 3 · Orange Corridor',
    colorHex: '#F07C24',
    lengthKm: 14.5,
    origin: 'Oxygen',
    destination: 'Firingi Bazar',
    baseFare: 25,
    maxSpeedKmh: 90,
    waypoints: [
      [0, 9.5, 920],
      [24, 9.5, 620],
      [18, 9.8, 320],
      [-20, 10.6, 20],
      [-35, 10.2, -300],
      [-6, 9.6, -620],
      [26, 9.5, -940],
    ],
    stations: [
      {
        id: 'oxygen',
        ...stationMapData('oxygen'),
        name: 'Oxygen',
        bangla: 'অক্সিজেন',
        t: 0.05,
        km: 0.0,
        approachSpeedKmh: 50,
        mapQuery: 'Oxygen Mor, Chattogram, Bangladesh',
        landmark: 'North-eastern junction terminal',
      },
      {
        id: 'muradpur',
        ...stationMapData('muradpur'),
        name: 'Muradpur',
        bangla: 'মুরাদপুর',
        t: 0.27,
        km: 3.1,
        approachSpeedKmh: 55,
        mapQuery: 'Muradpur, Chattogram, Bangladesh',
        landmark: 'Flyover intersection & residential blocks',
      },
      {
        id: 'panchlaish',
        ...stationMapData('panchlaish'),
        name: 'Panchlaish',
        bangla: 'পাঁচলাইশ',
        t: 0.48,
        km: 6.4,
        approachSpeedKmh: 50,
        mapQuery: 'Panchlaish, Chattogram, Bangladesh',
        landmark: 'Medical & diplomatic tree-lined zone',
      },
      {
        id: 'anderkilla',
        ...stationMapData('anderkilla'),
        name: 'Anderkilla',
        bangla: 'আন্দরকিল্লা',
        t: 0.68,
        km: 10.2,
        approachSpeedKmh: 45,
        mapQuery: 'Anderkilla, Chattogram, Bangladesh',
        landmark: 'Old town publishing district & historic arches',
      },
      {
        id: 'kotwali',
        ...stationMapData('kotwali'),
        name: 'Kotwali',
        bangla: 'কোতোয়ালী',
        t: 0.83,
        km: 12.6,
        approachSpeedKmh: 45,
        mapQuery: 'Kotwali, Chattogram, Bangladesh',
        landmark: 'Civic square near court hills',
      },
      {
        id: 'firingi_l3',
        ...stationMapData('firingibazar'),
        name: 'Firingi Bazar',
        bangla: 'ফিরিঙ্গি বাজার',
        t: 0.96,
        km: 14.5,
        approachSpeedKmh: 45,
        riverView: true,
        interchange: ['line2'],
        mapQuery: 'Firingi Bazar, Chattogram, Bangladesh',
        landmark: 'Interchange terminal by the Karnaphuli',
      },
    ],
    mapRoute: mapRoute('line3'),
  },
};

export const LINE_LIST: LineDef[] = [LINES.line1, LINES.line2, LINES.line3];

/** Existing route diagram provided with the project */
export const NETWORK_DIAGRAM_PATH =
  '/assets/aistudio/8030A218-43ED-49E4-901F-D8E9461C9B31_fbf0aaec.jpeg';

/** Compute fare between two station indices on a line */
export function calculateFare(lineId: LineId, fromIdx: number, toIdx: number): number {
  const line = LINES[lineId];
  const stops = Math.max(1, Math.abs(toIdx - fromIdx));
  return line.baseFare + (stops - 1) * 10;
}

/** Passenger ticket fare: ৳20 base + ৳10 per stop */
export function calculatePassengerFare(fromIdx: number, toIdx: number): number {
  const stops = Math.abs(toIdx - fromIdx);
  if (stops === 0) return 0;
  return 20 + stops * 10;
}

/** Determine active speed limit (km/h) for a normalized track position t */
export function getSpeedLimitAtT(line: LineDef, t: number): number {
  let limit = line.maxSpeedKmh;
  for (const s of line.stations) {
    const delta = Math.abs(t - s.t);
    if (delta < 0.032) {
      limit = Math.min(limit, s.approachSpeedKmh);
    } else if (delta < 0.055) {
      limit = Math.min(limit, Math.min(line.maxSpeedKmh, s.approachSpeedKmh + 15));
    }
  }
  return limit;
}
