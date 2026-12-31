import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = path.join(ROOT, 'public', 'data');
const SECTION_DIR = path.join(DATA_DIR, 'sections');
const ROUTES_FILE = path.join(ROOT, 'src', 'game', 'data', 'osm-routes.json');
const SECTION_COUNT = 10;
const SECTION_BUFFER_M = 250;
const BUILDING_BUFFER_M = 135;
const MAX_LINE_BYTES = 2_000_000;
const CATEGORY_CODES = { roads: 0, buildings: 1, water: 2, greenspace: 3, hills: 4 };
const ROAD_CODES = [
  'motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified',
  'residential', 'living_street', 'service', 'motorway_link', 'trunk_link',
  'primary_link', 'secondary_link', 'tertiary_link', 'road', 'track',
  'pedestrian', 'footway', 'path', 'cycleway',
];
const GREEN_CODES = [
  'forest', 'grass', 'recreation_ground', 'village_green', 'wood', 'scrub',
  'grassland', 'park', 'nature_reserve',
];

const distanceMeters = (a, b) => {
  const latitudeScale = 111_320;
  const longitudeScale = latitudeScale * Math.cos(((a[1] + b[1]) / 2) * Math.PI / 180);
  return Math.hypot((b[0] - a[0]) * longitudeScale, (b[1] - a[1]) * latitudeScale);
};

const toProjected = ([longitude, latitude], originLatitude) => [
  longitude * 111_320 * Math.cos((originLatitude * Math.PI) / 180),
  latitude * 111_320,
];

function flattenCoordinates(geometry) {
  if (geometry.type === 'Point') return [geometry.coordinates];
  if (geometry.type === 'LineString') return geometry.coordinates;
  if (geometry.type === 'MultiLineString' || geometry.type === 'Polygon') {
    return geometry.coordinates.flat();
  }
  if (geometry.type === 'MultiPolygon') return geometry.coordinates.flat(2);
  return [];
}

function routeWithStationT(lineId, routeConfig) {
  const route = routeConfig.routes[lineId];
  const stationIds = routeConfig.stationOrder[lineId];
  if (!route?.length || !stationIds?.length) {
    throw new Error(`Missing route or station order for ${lineId}.`);
  }

  const stopIndices = [];
  let minimumIndex = 0;
  for (const stationId of stationIds) {
    const position = routeConfig.stations[stationId]?.position;
    if (!position) throw new Error(`Missing OSM coordinate for station "${stationId}".`);
    let nearestIndex = -1;
    let nearestDistance = Infinity;
    for (let index = minimumIndex; index < route.length; index += 1) {
      const distance = distanceMeters(position, route[index]);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestIndex = index;
      }
    }
    if (nearestIndex < 0 || nearestDistance > 700) {
      throw new Error(`${lineId}: station "${stationId}" is not on its route geometry.`);
    }
    stopIndices.push(nearestIndex);
    minimumIndex = nearestIndex;
  }

  const configuredTs = routeConfig.stationTs?.[lineId];
  if (!configuredTs || configuredTs.length !== stationIds.length) {
    throw new Error(`Missing station t coordinates for ${lineId}.`);
  }
  const points = [];
  for (let stop = 1; stop < stopIndices.length; stop += 1) {
    const startIndex = stopIndices[stop - 1];
    const endIndex = stopIndices[stop];
    const segment = route.slice(startIndex, endIndex + 1);
    if (segment.length < 2) continue;
    let segmentLength = 0;
    const cumulative = [0];
    for (let index = 1; index < segment.length; index += 1) {
      segmentLength += distanceMeters(segment[index - 1], segment[index]);
      cumulative.push(segmentLength);
    }
    const tStart = configuredTs[stop - 1];
    const tEnd = configuredTs[stop];
    if (tEnd <= tStart) {
      throw new Error(`${lineId}: station distances must increase along the route.`);
    }
    for (let index = 0; index < segment.length; index += 1) {
      const t = tStart + (tEnd - tStart) * (segmentLength ? cumulative[index] / segmentLength : 0);
      const previous = points.at(-1);
      if (!previous || previous.position[0] !== segment[index][0] ||
          previous.position[1] !== segment[index][1]) {
        points.push({ position: segment[index], t });
      }
    }
  }
  if (points.length < 2) throw new Error(`${lineId}: route has no station-to-station geometry.`);
  return points;
}

function nearestRoutePosition(position, routePoints, originLatitude) {
  const projected = toProjected(position, originLatitude);
  let closest = { distance: Infinity, t: 0 };
  for (let index = 1; index < routePoints.length; index += 1) {
    const first = routePoints[index - 1];
    const second = routePoints[index];
    const a = toProjected(first.position, originLatitude);
    const b = toProjected(second.position, originLatitude);
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const denominator = dx * dx + dy * dy;
    const ratio = denominator
      ? Math.max(0, Math.min(1, ((projected[0] - a[0]) * dx + (projected[1] - a[1]) * dy) / denominator))
      : 0;
    const nearest = [a[0] + dx * ratio, a[1] + dy * ratio];
    const distance = Math.hypot(projected[0] - nearest[0], projected[1] - nearest[1]);
    if (distance < closest.distance) {
      closest = { distance, t: first.t + (second.t - first.t) * ratio };
    }
  }
  return closest;
}

function routeBounds(routePoints, startT, endT, originLatitude) {
  const selected = routePoints.filter(({ t }) => t >= startT && t <= endT);
  const midpoint = (startT + endT) * 0.5;
  const endpoints = [startT, endT].map((t) => {
    let index = 1;
    while (index < routePoints.length && routePoints[index].t < t) index += 1;
    const first = routePoints[Math.max(0, index - 1)];
    const second = routePoints[Math.min(routePoints.length - 1, index)];
    const span = second.t - first.t;
    const ratio = span ? (t - first.t) / span : 0;
    return {
      position: [
        first.position[0] + (second.position[0] - first.position[0]) * ratio,
        first.position[1] + (second.position[1] - first.position[1]) * ratio,
      ],
      t,
    };
  });
  const positions = [...selected.map(({ position }) => position), ...endpoints.map(({ position }) => position)];
  if (!positions.length) {
    const nearest = routePoints.reduce((best, point) =>
      Math.abs(point.t - midpoint) < Math.abs(best.t - midpoint) ? point : best
    );
    positions.push(nearest.position);
  }
  const longitudeBuffer = SECTION_BUFFER_M /
    (111_320 * Math.cos((originLatitude * Math.PI) / 180));
  const latitudeBuffer = SECTION_BUFFER_M / 111_320;
  return {
    minLon: Math.min(...positions.map(([lon]) => lon)) - longitudeBuffer,
    maxLon: Math.max(...positions.map(([lon]) => lon)) + longitudeBuffer,
    minLat: Math.min(...positions.map(([, lat]) => lat)) - latitudeBuffer,
    maxLat: Math.max(...positions.map(([, lat]) => lat)) + latitudeBuffer,
  };
}

function featureBounds(geometry) {
  const points = flattenCoordinates(geometry);
  if (!points.length) return null;
  return {
    minLon: Math.min(...points.map(([lon]) => lon)),
    maxLon: Math.max(...points.map(([lon]) => lon)),
    minLat: Math.min(...points.map(([, lat]) => lat)),
    maxLat: Math.max(...points.map(([, lat]) => lat)),
  };
}

function boundsOverlap(a, b) {
  return a.minLon <= b.maxLon && a.maxLon >= b.minLon &&
    a.minLat <= b.maxLat && a.maxLat >= b.minLat;
}

function clipSegment(start, end, bounds) {
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  let low = 0;
  let high = 1;
  for (const [p, q] of [
    [-dx, start[0] - bounds.minLon],
    [dx, bounds.maxLon - start[0]],
    [-dy, start[1] - bounds.minLat],
    [dy, bounds.maxLat - start[1]],
  ]) {
    if (p === 0) {
      if (q < 0) return null;
      continue;
    }
    const ratio = q / p;
    if (p < 0) low = Math.max(low, ratio);
    else high = Math.min(high, ratio);
    if (low > high) return null;
  }
  return [
    [start[0] + dx * low, start[1] + dy * low],
    [start[0] + dx * high, start[1] + dy * high],
  ];
}

function clipLine(points, bounds) {
  const parts = [];
  let current = [];
  for (let index = 1; index < points.length; index += 1) {
    const clipped = clipSegment(points[index - 1], points[index], bounds);
    if (!clipped) {
      if (current.length > 1) parts.push(current);
      current = [];
      continue;
    }
    const [start, end] = clipped;
    const last = current.at(-1);
    if (!last || last[0] !== start[0] || last[1] !== start[1]) {
      if (current.length > 1) parts.push(current);
      current = [start];
    }
    current.push(end);
  }
  if (current.length > 1) parts.push(current);
  return parts;
}

function clipRing(points, bounds) {
  let result = points.slice(0, -1);
  const edges = [
    { inside: ([x]) => x >= bounds.minLon, intersect: (a, b) => interpolateAtX(a, b, bounds.minLon) },
    { inside: ([x]) => x <= bounds.maxLon, intersect: (a, b) => interpolateAtX(a, b, bounds.maxLon) },
    { inside: ([, y]) => y >= bounds.minLat, intersect: (a, b) => interpolateAtY(a, b, bounds.minLat) },
    { inside: ([, y]) => y <= bounds.maxLat, intersect: (a, b) => interpolateAtY(a, b, bounds.maxLat) },
  ];
  for (const edge of edges) {
    if (!result.length) break;
    const input = result;
    result = [];
    let previous = input.at(-1);
    for (const current of input) {
      const previousInside = edge.inside(previous);
      const currentInside = edge.inside(current);
      if (currentInside) {
        if (!previousInside) result.push(edge.intersect(previous, current));
        result.push(current);
      } else if (previousInside) {
        result.push(edge.intersect(previous, current));
      }
      previous = current;
    }
  }
  if (result.length < 3) return [];
  result.push(result[0]);
  return result;
}

function interpolateAtX(a, b, x) {
  const ratio = (x - a[0]) / (b[0] - a[0] || 1);
  return [x, a[1] + (b[1] - a[1]) * ratio];
}

function interpolateAtY(a, b, y) {
  const ratio = (y - a[1]) / (b[1] - a[1] || 1);
  return [a[0] + (b[0] - a[0]) * ratio, y];
}

function clipGeometry(geometry, bounds) {
  if (geometry.type === 'Point') {
    const [lon, lat] = geometry.coordinates;
    return lon >= bounds.minLon && lon <= bounds.maxLon &&
      lat >= bounds.minLat && lat <= bounds.maxLat
      ? [[geometry.coordinates]]
      : [];
  }
  if (geometry.type === 'LineString') {
    return clipLine(geometry.coordinates, bounds);
  }
  if (geometry.type === 'Polygon') {
    return geometry.coordinates.map((ring) => clipRing(ring, bounds)).filter((ring) => ring.length);
  }
  if (geometry.type === 'MultiLineString') {
    return geometry.coordinates.flatMap((line) => clipLine(line, bounds));
  }
  if (geometry.type === 'MultiPolygon') {
    return geometry.coordinates.flatMap((polygon) =>
      polygon.map((ring) => clipRing(ring, bounds)).filter((ring) => ring.length)
    );
  }
  return [];
}

function encodedPath(points) {
  if (!points.length) return [];
  const firstX = Math.round(points[0][0] * 100_000);
  const firstY = Math.round(points[0][1] * 100_000);
  const encoded = [firstX, firstY];
  let previousX = firstX;
  let previousY = firstY;
  for (let index = 1; index < points.length; index += 1) {
    const x = Math.round(points[index][0] * 100_000);
    const y = Math.round(points[index][1] * 100_000);
    encoded.push(x - previousX, y - previousY);
    previousX = x;
    previousY = y;
  }
  return encoded;
}

function roadWidth(highway) {
  if (['motorway', 'trunk'].includes(highway)) return 120;
  if (['primary', 'secondary'].includes(highway)) return 90;
  if (['tertiary', 'unclassified'].includes(highway)) return 70;
  if (['residential', 'living_street'].includes(highway)) return 55;
  if (highway === 'service') return 40;
  if (['footway', 'pedestrian', 'path', 'cycleway'].includes(highway)) return 22;
  return 48;
}

function packedFields(category, properties, id) {
  if (category === 'roads') {
    const roadCode = ROAD_CODES.indexOf(properties.highway);
    return [roadCode < 0 ? ROAD_CODES.length : roadCode, roadWidth(properties.highway)];
  }
  if (category === 'buildings') {
    const heightText = String(properties.height ?? properties['est_height'] ?? '').match(/^\s*(\d+(?:\.\d+)?)/);
    const levelText = String(properties['building:levels'] ?? '').match(/^\s*(\d+(?:\.\d+)?)/);
    const height = heightText ? Math.min(240, Number(heightText[1])) : 0;
    const levels = levelText ? Math.min(80, Number(levelText[1])) : 0;
    return [Math.round(height * 10), Math.round(levels * 10), hashId(id) % 6];
  }
  if (category === 'greenspace') {
    const type = properties.leisure ?? properties.landuse ?? properties.natural ?? '';
    const typeCode = GREEN_CODES.indexOf(type);
    return [typeCode < 0 ? GREEN_CODES.length : typeCode];
  }
  if (category === 'hills') {
    return [String(properties.name ?? '').toLowerCase().includes('hill') ? 1 : 0];
  }
  if (category === 'water') {
    const widthM = properties.waterway === 'river'
      ? 260
      : properties.waterway === 'canal' || properties.waterway === 'riverbank'
        ? 42
        : properties.waterway === 'stream'
          ? 8
          : 18;
    return [Math.round(widthM * 10)];
  }
  return [];
}

function hashId(id) {
  let hash = 2166136261;
  for (const char of String(id)) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function encodedGeometry(geometryParts) {
  return geometryParts.map((part) => encodedPath(part));
}

function geometryCode(type) {
  if (type === 'Point') return 2;
  if (type === 'LineString' || type === 'MultiLineString') return 1;
  return 0;
}

function featureCategory(features, category) {
  return features[category] ?? [];
}

export async function packOsmSections(collections, routeConfig) {
  const manifest = {
    version: 1,
    attribution: '© OpenStreetMap contributors',
    sectionCount: SECTION_COUNT,
    lines: {},
  };
  let allBytes = 0;

  await rm(SECTION_DIR, { recursive: true, force: true });
  await mkdir(SECTION_DIR, { recursive: true });
  for (const [lineId, route] of Object.entries(routeConfig.routes)) {
    const routePoints = routeWithStationT(lineId, routeConfig);
    const originLatitude = route[0][1];
    const sections = Array.from({ length: SECTION_COUNT }, (_, index) => ({
      bounds: routeBounds(
        routePoints,
        index / SECTION_COUNT,
        (index + 1) / SECTION_COUNT,
        originLatitude
      ),
      features: [],
    }));

    for (const category of Object.keys(CATEGORY_CODES)) {
      for (const feature of featureCategory(collections, category)) {
        const geometry = feature.geometry;
        const points = flattenCoordinates(geometry);
        if (points.length < 1) continue;
        const candidate = points.reduce((best, point) => {
          const nearest = nearestRoutePosition(point, routePoints, originLatitude);
          return nearest.distance < best.distance ? nearest : best;
        }, { distance: Infinity, t: 0 });
        const featureBox = featureBounds(geometry);
        if (!featureBox) continue;

        if (category === 'buildings') {
          if (candidate.distance > BUILDING_BUFFER_M) continue;
          const sectionIndex = Math.min(
            SECTION_COUNT - 1,
            Math.max(0, Math.floor(candidate.t * SECTION_COUNT))
          );
          const clipped = clipGeometry(geometry, sections[sectionIndex].bounds);
          if (!clipped.length) continue;
          sections[sectionIndex].features.push([
            CATEGORY_CODES[category],
            geometryCode(geometry.type),
            packedFields(category, feature.properties ?? {}, feature.id),
            encodedGeometry(clipped),
          ]);
          continue;
        }

        if (candidate.distance > SECTION_BUFFER_M + 80) continue;
        for (let sectionIndex = 0; sectionIndex < sections.length; sectionIndex += 1) {
          const section = sections[sectionIndex];
          if (!boundsOverlap(featureBox, section.bounds)) continue;
          const clipped = clipGeometry(geometry, section.bounds);
          if (!clipped.length) continue;
          section.features.push([
            CATEGORY_CODES[category],
            geometryCode(geometry.type),
            packedFields(category, feature.properties ?? {}, feature.id),
            encodedGeometry(clipped),
          ]);
        }
      }
    }

    const lineDir = path.join(SECTION_DIR, lineId);
    await mkdir(lineDir, { recursive: true });
    const sectionManifest = [];
    let lineBytes = 0;
    for (let index = 0; index < sections.length; index += 1) {
      const records = sections[index].features;
      const output = JSON.stringify({ v: 1, features: records });
      const bytes = Buffer.byteLength(output);
      lineBytes += bytes;
      const outputPath = path.join(lineDir, `${index}.json`);
      await writeFile(outputPath, output);
      sectionManifest.push({ id: index, bytes });
      console.log(`${path.relative(ROOT, outputPath)}: ${records.length} features, ${bytes} bytes`);
    }
    manifest.lines[lineId] = { bytes: lineBytes, sections: sectionManifest };
    allBytes += lineBytes;
    if (lineBytes > MAX_LINE_BYTES) {
      throw new Error(`${lineId} OSM sections total ${lineBytes} bytes; limit is ${MAX_LINE_BYTES}.`);
    }
  }

  const manifestText = JSON.stringify(manifest);
  if (allBytes + Buffer.byteLength(manifestText) > MAX_LINE_BYTES * Object.keys(manifest.lines).length) {
    throw new Error('Combined OSM data and manifest exceed the configured per-line budget.');
  }
  await writeFile(path.join(DATA_DIR, 'manifest.json'), manifestText);
  console.log(`OSM section data: ${allBytes} bytes across all lines; each line is below ${MAX_LINE_BYTES} bytes.`);
  return manifest;
}

async function main() {
  const routeConfig = JSON.parse(await readFile(ROUTES_FILE, 'utf8'));
  const collections = {};
  for (const category of Object.keys(CATEGORY_CODES)) {
    const sourcePath = path.join(DATA_DIR, `${category}.json`);
    try {
      const collection = JSON.parse(await readFile(sourcePath, 'utf8'));
      collections[category] = collection.features;
    } catch (error) {
      throw new Error(`Cannot read OSM source layer "${category}" from ${sourcePath}.`, { cause: error });
    }
  }
  await packOsmSections(collections, routeConfig);
  for (const category of Object.keys(CATEGORY_CODES)) {
    await rm(path.join(DATA_DIR, `${category}.json`), { force: true });
  }
  await rm(path.join(DATA_DIR, 'routes.json'), { force: true });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`OSM section packing failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  });
}
