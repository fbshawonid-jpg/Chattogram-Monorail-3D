import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = path.join(ROOT, 'public', 'data');
const ROUTES_FILE = path.join(ROOT, 'src', 'game', 'data', 'osm-routes.json');
const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';
const SEARCH_RADIUS_M = 250;
const SAMPLE_SPACING_M = 200;
const KEEP_TAGS = [
  'name',
  'building',
  'building:part',
  'building:levels',
  'height',
  'min_height',
  'est_height',
  'highway',
  'oneway',
  'waterway',
  'water',
  'natural',
  'landuse',
  'leisure',
  'surface',
  'bridge',
  'tunnel',
  'layer',
];

function distanceMeters(a, b) {
  const latitudeScale = 111_320;
  const longitudeScale = latitudeScale * Math.cos(((a[1] + b[1]) / 2) * Math.PI / 180);
  return Math.hypot((b[0] - a[0]) * longitudeScale, (b[1] - a[1]) * latitudeScale);
}

function interpolate(a, b, ratio) {
  return [a[0] + (b[0] - a[0]) * ratio, a[1] + (b[1] - a[1]) * ratio];
}

function sampleRoute(points) {
  const samples = [];
  for (let index = 1; index < points.length; index += 1) {
    const start = points[index - 1];
    const end = points[index];
    const segmentLength = distanceMeters(start, end);
    const steps = Math.max(1, Math.ceil(segmentLength / SAMPLE_SPACING_M));
    for (let step = 0; step < steps; step += 1) {
      samples.push(interpolate(start, end, step / steps));
    }
  }
  samples.push(points.at(-1));
  return samples;
}

function buildQuery(routes) {
  const samples = Object.values(routes).flatMap(sampleRoute);
  const clauses = samples
    .map(([longitude, latitude]) =>
      `nwr[~"^(building|highway|waterway|water|natural|landuse|leisure)$"~"."]` +
      `(around:${SEARCH_RADIUS_M},${latitude.toFixed(6)},${longitude.toFixed(6)});`
    )
    .join('\n');

  return `[out:json][timeout:180];\n(\n${clauses}\n);\nout body geom;`;
}

function simplify(points, toleranceMeters = 4) {
  if (points.length <= 2) return points;
  const latitude = points.reduce((sum, point) => sum + point[1], 0) / points.length;
  const xScale = 111_320 * Math.cos(latitude * Math.PI / 180);
  const yScale = 111_320;
  const origin = points[0];
  const projected = points.map(([longitude, lat]) => [
    (longitude - origin[0]) * xScale,
    (lat - origin[1]) * yScale,
  ]);
  const toleranceSquared = toleranceMeters * toleranceMeters;
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];

  while (stack.length) {
    const [first, last] = stack.pop();
    const [ax, ay] = projected[first];
    const [bx, by] = projected[last];
    const dx = bx - ax;
    const dy = by - ay;
    let farthest = -1;
    let maxDistanceSquared = toleranceSquared;

    for (let index = first + 1; index < last; index += 1) {
      const [px, py] = projected[index];
      const ratio = dx === 0 && dy === 0
        ? 0
        : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
      const deltaX = px - (ax + ratio * dx);
      const deltaY = py - (ay + ratio * dy);
      const distanceSquared = deltaX * deltaX + deltaY * deltaY;
      if (distanceSquared > maxDistanceSquared) {
        maxDistanceSquared = distanceSquared;
        farthest = index;
      }
    }

    if (farthest !== -1) {
      keep[farthest] = 1;
      stack.push([first, farthest], [farthest, last]);
    }
  }

  return points.filter((_, index) => keep[index]);
}

function simplifyRing(points) {
  const isClosed =
    points.length > 3 &&
    points[0][0] === points.at(-1)[0] &&
    points[0][1] === points.at(-1)[1];
  const simplified = simplify(isClosed ? points.slice(0, -1) : points);
  if (isClosed && simplified.length >= 3) simplified.push(simplified[0]);
  return simplified;
}

function relationRings(members) {
  const rings = [];
  const remaining = members
    .filter((member) => member.type === 'way' && member.role !== 'inner' && member.geometry?.length)
    .map((member) => member.geometry.map(({ lon, lat }) => [lon, lat]));

  while (remaining.length) {
    const ring = remaining.shift();
    let changed = true;
    while (changed && ring.length > 1 && (ring[0][0] !== ring.at(-1)[0] || ring[0][1] !== ring.at(-1)[1])) {
      changed = false;
      const tail = ring.at(-1);
      const nextIndex = remaining.findIndex((part) =>
        part[0][0] === tail[0] && part[0][1] === tail[1] ||
        part.at(-1)[0] === tail[0] && part.at(-1)[1] === tail[1]
      );
      if (nextIndex === -1) break;
      const [next] = remaining.splice(nextIndex, 1);
      if (next.at(-1)[0] === tail[0] && next.at(-1)[1] === tail[1]) next.reverse();
      ring.push(...next.slice(1));
      changed = true;
    }
    if (ring.length >= 4 && ring[0][0] === ring.at(-1)[0] && ring[0][1] === ring.at(-1)[1]) {
      rings.push(simplifyRing(ring));
    }
  }
  return rings;
}

function geometryFor(element) {
  if (element.type === 'node' && Number.isFinite(element.lon) && Number.isFinite(element.lat)) {
    return { type: 'Point', coordinates: [element.lon, element.lat] };
  }
  if (element.type === 'way' && element.geometry?.length) {
    const points = simplify(element.geometry.map(({ lon, lat }) => [lon, lat]));
    const isClosed =
      points.length > 3 &&
      points[0][0] === points.at(-1)[0] &&
      points[0][1] === points.at(-1)[1];
    return isClosed
      ? { type: 'Polygon', coordinates: [simplifyRing(points)] }
      : { type: 'LineString', coordinates: points };
  }
  if (element.type === 'relation' && element.members?.length) {
    const rings = relationRings(element.members);
    return rings.length ? { type: 'Polygon', coordinates: rings } : null;
  }
  return null;
}

function categoriesFor(tags) {
  const categories = [];
  if (tags.building && tags.building !== 'no') categories.push('buildings');
  if (tags.highway) categories.push('roads');
  if (tags.waterway || tags.water || tags.natural === 'water' || tags.landuse === 'reservoir') {
    categories.push('water');
  }
  if (tags.leisure === 'park' || tags.leisure === 'nature_reserve' ||
      ['forest', 'grass', 'recreation_ground', 'village_green'].includes(tags.landuse) ||
      ['wood', 'scrub', 'grassland'].includes(tags.natural)) {
    categories.push('greenspace');
  }
  if (
    ['hill', 'peak', 'cliff', 'bare_rock'].includes(tags.natural) ||
    /(hill|mountain|pahar|pahad|টিলা|পাহাড়)/i.test(tags.name ?? '')
  ) {
    categories.push('hills');
  }
  return categories;
}

const ROAD_PREFERENCE = {
  motorway: 1.25,
  trunk: 1.12,
  primary: 1,
  secondary: 1.08,
  tertiary: 1.2,
  unclassified: 1.4,
  residential: 1.55,
  living_street: 1.9,
  service: 2.2,
  motorway_link: 1.35,
  trunk_link: 1.2,
  primary_link: 1.1,
  secondary_link: 1.18,
  tertiary_link: 1.3,
};

function createRoadGraph(elements) {
  const graph = new Map();
  const coordinates = new Map();
  for (const way of elements) {
    if (way.type !== 'way' || !way.tags?.highway || !way.nodes || !way.geometry) continue;
    const preference = ROAD_PREFERENCE[way.tags.highway] ?? 1.7;
    for (let index = 1; index < way.nodes.length; index += 1) {
      const from = String(way.nodes[index - 1]);
      const to = String(way.nodes[index]);
      const start = way.geometry[index - 1];
      const end = way.geometry[index];
      if (!start || !end) continue;
      coordinates.set(from, [start.lon, start.lat]);
      coordinates.set(to, [end.lon, end.lat]);
      const distance = distanceMeters([start.lon, start.lat], [end.lon, end.lat]);
      const addEdge = (source, target) => {
        if (!graph.has(source)) graph.set(source, []);
        graph.get(source).push({ node: target, cost: distance * preference });
      };
      addEdge(from, to);
      addEdge(to, from);
    }
  }
  return { graph, coordinates };
}

function nearestRoadNode(target, coordinates) {
  let nearest = null;
  let nearestDistance = Infinity;
  for (const [node, position] of coordinates) {
    const distance = distanceMeters(target, position);
    if (distance < nearestDistance) {
      nearest = node;
      nearestDistance = distance;
    }
  }
  if (nearest === null || nearestDistance > 700) {
    throw new Error(`No OSM road node within 700 m of [${target.join(', ')}].`);
  }
  return nearest;
}

function pushHeap(heap, item) {
  heap.push(item);
  let index = heap.length - 1;
  while (index > 0) {
    const parent = Math.floor((index - 1) / 2);
    if (heap[parent].distance <= item.distance) break;
    heap[index] = heap[parent];
    index = parent;
  }
  heap[index] = item;
}

function popHeap(heap) {
  const first = heap[0];
  const last = heap.pop();
  if (heap.length && last) {
    let index = 0;
    while (true) {
      const left = index * 2 + 1;
      const right = left + 1;
      if (left >= heap.length) break;
      const child = right < heap.length && heap[right].distance < heap[left].distance ? right : left;
      if (heap[child].distance >= last.distance) break;
      heap[index] = heap[child];
      index = child;
    }
    heap[index] = last;
  }
  return first;
}

function findRoadPath(graph, start, end) {
  const distances = new Map([[start, 0]]);
  const previous = new Map();
  const heap = [];
  pushHeap(heap, { node: start, distance: 0 });

  while (heap.length) {
    const current = popHeap(heap);
    if (current.distance !== distances.get(current.node)) continue;
    if (current.node === end) break;
    for (const edge of graph.get(current.node) ?? []) {
      const nextDistance = current.distance + edge.cost;
      if (nextDistance >= (distances.get(edge.node) ?? Infinity)) continue;
      distances.set(edge.node, nextDistance);
      previous.set(edge.node, current.node);
      pushHeap(heap, { node: edge.node, distance: nextDistance });
    }
  }

  if (!distances.has(end)) throw new Error(`OSM road network has no connection between ${start} and ${end}.`);
  const path = [end];
  while (path.at(-1) !== start) {
    const parent = previous.get(path.at(-1));
    if (!parent) throw new Error(`Could not reconstruct OSM road path from ${start} to ${end}.`);
    path.push(parent);
  }
  path.reverse();
  return path;
}

function routeOnRoads(routeConfig, elements) {
  const { graph, coordinates } = createRoadGraph(elements);
  const routes = {};
  const routeWarnings = [];
  for (const [lineId, stationIds] of Object.entries(routeConfig.stationOrder)) {
    const stops = stationIds.map((stationId) => {
      const station = routeConfig.stations[stationId];
      if (!station) throw new Error(`Missing OSM coordinate for station "${stationId}".`);
      return { position: station.position, node: nearestRoadNode(station.position, coordinates) };
    });
    const path = [];
    for (let index = 1; index < stops.length; index += 1) {
      let segmentNodes;
      try {
        segmentNodes = findRoadPath(graph, stops[index - 1].node, stops[index].node);
      } catch (error) {
        const from = stationIds[index - 1];
        const to = stationIds[index];
        const seed = routeConfig.routes[lineId];
        const startIndex = seed.findIndex(
          ([longitude, latitude]) =>
            longitude === stops[index - 1].position[0] && latitude === stops[index - 1].position[1]
        );
        const endIndex = seed.findIndex(
          ([longitude, latitude]) =>
            longitude === stops[index].position[0] && latitude === stops[index].position[1]
        );
        if (startIndex === -1 || endIndex <= startIndex) throw error;
        routeWarnings.push(`${lineId}: ${from} to ${to} could not be snapped to connected OSM roads.`);
        const fallback = seed.slice(startIndex, endIndex + 1);
        if (path.length) fallback.shift();
        path.push(...fallback);
        continue;
      }
      const segment = [
        stops[index - 1].position,
        ...segmentNodes.map((node) => coordinates.get(node)),
        stops[index].position,
      ];
      if (path.length) segment.shift();
      path.push(...segment);
    }
    routes[lineId] = path;
  }
  return { routes, routeWarnings };
}

async function fetchOsm(query) {
  const response = await fetch(OVERPASS_URL, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded; charset=UTF-8',
      'user-agent': 'ChattogramMonorail3D/1.0 (OpenStreetMap corridor data)',
    },
    body: new URLSearchParams({ data: query }),
    signal: AbortSignal.timeout(210_000),
  });
  if (!response.ok) {
    throw new Error(`Overpass API returned HTTP ${response.status}: ${await response.text()}`);
  }
  const result = await response.json();
  if (!Array.isArray(result.elements)) throw new Error('Overpass response did not contain an elements array.');
  return result.elements;
}

async function main() {
  const routeConfig = JSON.parse(await readFile(ROUTES_FILE, 'utf8'));
  const query = buildQuery(routeConfig.routes);
  console.log('Fetching OSM corridor features in one Overpass request…');
  const elements = await fetchOsm(query);
  const collections = {
    roads: [],
    buildings: [],
    water: [],
    greenspace: [],
    hills: [],
  };
  const seen = new Set();

  for (const element of elements) {
    const key = `${element.type}/${element.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const tags = Object.fromEntries(
      KEEP_TAGS.filter((tag) => element.tags?.[tag] !== undefined)
        .map((tag) => [tag, element.tags[tag]])
    );
    const categories = categoriesFor(tags);
    if (!categories.length) continue;
    const geometry = geometryFor(element);
    if (!geometry) continue;
    const feature = {
      type: 'Feature',
      id: key,
      properties: tags,
      geometry,
    };
    for (const category of categories) collections[category].push(feature);
  }

  await mkdir(DATA_DIR, { recursive: true });
  for (const [name, features] of Object.entries(collections)) {
    const output = {
      type: 'FeatureCollection',
      attribution: '© OpenStreetMap contributors',
      features,
    };
    const outputPath = path.join(DATA_DIR, `${name}.json`);
    await writeFile(outputPath, JSON.stringify(output));
    console.log(`${path.relative(ROOT, outputPath)}: ${features.length} features`);
  }
  const { routes: roadRoutes, routeWarnings } = routeOnRoads(routeConfig, elements);
  routeConfig.routes = roadRoutes;
  routeConfig.routeWarnings = routeWarnings;
  await writeFile(ROUTES_FILE, `${JSON.stringify(routeConfig, null, 2)}\n`);
  const routesOutput = {
    attribution: '© OpenStreetMap contributors',
    routes: roadRoutes,
    warnings: routeWarnings,
  };
  await writeFile(path.join(DATA_DIR, 'routes.json'), JSON.stringify(routesOutput));
  for (const warning of routeWarnings) console.warn(`Route geometry note: ${warning}`);
  console.log(`Processed ${elements.length} unique OSM elements.`);
}

main().catch((error) => {
  console.error(`OSM data fetch failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
