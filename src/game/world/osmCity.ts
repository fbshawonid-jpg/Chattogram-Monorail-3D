import * as THREE from 'three';
import type { LineDef } from '../systems/types';
import { mergeColoredParts } from '../utils/mergeStatic';
import { createStreetLife, type StreetRoad } from './streetLife';

const SECTION_COUNT = 10;
const CITY_ORIGIN_LON = 91.8;
const CITY_ORIGIN_LAT = 22.35;
const METERS_PER_DEGREE = 111_320;
const BUILDING_CLEARANCE_M = 16;
const STATION_CLEARANCE_M = 54;
const TREE_CLEARANCE_M = 16;
const TREE_LIMIT_PER_SECTION = 64;

type PackedPath = number[];
type PackedFeature = [number, number, number[], PackedPath[]];

interface PackedSection {
  v: 1;
  features: PackedFeature[];
}

interface CityMaterials {
  road: THREE.Material;
  sidewalk: THREE.Material;
  water: THREE.Material;
  green: THREE.Material;
  facade: THREE.MeshStandardMaterial;
  hill: THREE.Material;
}

interface SectionGroup {
  group: THREE.Group;
  roads: StreetRoad[];
  buildingFootprints: THREE.Vector2[][];
  treeMeshes: {
    trunks: THREE.InstancedMesh;
    crowns: THREE.InstancedMesh | null;
    palms: THREE.InstancedMesh | null;
    count: number;
    crownCount: number;
    palmCount: number;
  }[];
  boats: {
    mesh: THREE.Mesh;
    points: THREE.Vector2[];
    cumulativeLengths: number[];
    length: number;
    distance: number;
    speed: number;
  }[];
}

export interface OsmMapFeatures {
  roads: { kind: number; points: [number, number][] }[];
  buildings: [number, number][][];
}

function geoToWorld(longitude: number, latitude: number): THREE.Vector2 {
  return new THREE.Vector2(
    (longitude - CITY_ORIGIN_LON) * METERS_PER_DEGREE *
      Math.cos((CITY_ORIGIN_LAT * Math.PI) / 180),
    -(latitude - CITY_ORIGIN_LAT) * METERS_PER_DEGREE
  );
}

function polylineIntersectsCircle(
  points: THREE.Vector2[],
  center: THREE.Vector2,
  radiusSquared: number
): boolean {
  for (let index = 0; index < points.length; index += 1) {
    const point = points[index];
    if (point.distanceToSquared(center) <= radiusSquared) return true;
    if (index === 0) continue;
    const previous = points[index - 1];
    const dx = point.x - previous.x;
    const dy = point.y - previous.y;
    const lengthSquared = dx * dx + dy * dy;
    const projection = lengthSquared === 0
      ? 0
      : THREE.MathUtils.clamp(
          ((center.x - previous.x) * dx + (center.y - previous.y) * dy) / lengthSquared,
          0,
          1
        );
    const nearX = previous.x + dx * projection;
    const nearY = previous.y + dy * projection;
    const offsetX = center.x - nearX;
    const offsetY = center.y - nearY;
    if (offsetX * offsetX + offsetY * offsetY <= radiusSquared) return true;
  }
  return false;
}

function unpackPath(values: PackedPath): [number, number][] {
  if (values.length < 2 || values.length % 2 !== 0) {
    throw new Error('Malformed packed OSM coordinate path.');
  }
  let x = values[0];
  let y = values[1];
  const points: [number, number][] = [[x / 100_000, y / 100_000]];
  for (let index = 2; index < values.length; index += 2) {
    x += values[index];
    y += values[index + 1];
    points.push([x / 100_000, y / 100_000]);
  }
  return points;
}

function isPackedSection(value: unknown): value is PackedSection {
  if (!value || typeof value !== 'object') return false;
  const section = value as { v?: unknown; features?: unknown };
  return section.v === 1 && Array.isArray(section.features);
}

function pointSegmentDistance(point: THREE.Vector2, a: THREE.Vector2, b: THREE.Vector2): number {
  const delta = new THREE.Vector2().subVectors(b, a);
  const lengthSq = delta.lengthSq();
  const ratio = lengthSq
    ? Math.max(0, Math.min(1, new THREE.Vector2().subVectors(point, a).dot(delta) / lengthSq))
    : 0;
  return point.distanceTo(new THREE.Vector2(a.x + delta.x * ratio, a.y + delta.y * ratio));
}

function distanceToRoute(position: THREE.Vector2, route: THREE.Vector2[]): number {
  let nearest = Infinity;
  for (let index = 1; index < route.length; index += 1) {
    nearest = Math.min(nearest, pointSegmentDistance(position, route[index - 1], route[index]));
  }
  return nearest;
}

function distanceToStations(position: THREE.Vector2, stations: THREE.Vector2[]): number {
  let nearest = Infinity;
  for (const station of stations) nearest = Math.min(nearest, position.distanceTo(station));
  return nearest;
}

function measurePolyline(points: THREE.Vector2[]): { cumulative: number[]; length: number } {
  const cumulative = [0];
  let length = 0;
  for (let index = 1; index < points.length; index += 1) {
    length += points[index - 1].distanceTo(points[index]);
    cumulative.push(length);
  }
  return { cumulative, length };
}

function samplePolyline(
  points: THREE.Vector2[],
  cumulative: number[],
  distance: number
): { point: THREE.Vector2; direction: THREE.Vector2 } {
  let index = 1;
  while (index < cumulative.length - 1 && cumulative[index] < distance) index += 1;
  const start = points[index - 1];
  const end = points[index];
  const segmentLength = cumulative[index] - cumulative[index - 1];
  const ratio = segmentLength ? (distance - cumulative[index - 1]) / segmentLength : 0;
  return {
    point: start.clone().lerp(end, ratio),
    direction: end.clone().sub(start).normalize(),
  };
}

function appendTriangle(
  positions: number[],
  a: THREE.Vector3,
  b: THREE.Vector3,
  c: THREE.Vector3
): void {
  positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
}

function appendUpwardTriangle(
  positions: number[],
  a: THREE.Vector3,
  b: THREE.Vector3,
  c: THREE.Vector3
): void {
  const normalY = (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z);
  if (normalY < 0) appendTriangle(positions, a, c, b);
  else appendTriangle(positions, a, b, c);
}

function geometryFromPositions(positions: number[]): THREE.BufferGeometry | null {
  if (!positions.length) return null;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

function polygonArea(points: THREE.Vector2[]): number {
  let area = 0;
  for (let index = 0; index < points.length; index += 1) {
    const next = points[(index + 1) % points.length];
    area += points[index].x * next.y - next.x * points[index].y;
  }
  return Math.abs(area) * 0.5;
}

function pointInPolygon(point: THREE.Vector2, polygon: THREE.Vector2[]): boolean {
  let inside = false;
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index++) {
    const a = polygon[index];
    const b = polygon[previous];
    const crosses = (a.y > point.y) !== (b.y > point.y) &&
      point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x;
    if (crosses) inside = !inside;
  }
  return inside;
}

function deterministicUnit(seed: number): number {
  const value = Math.sin(seed * 12.9898 + 78.233) * 43_758.5453;
  return value - Math.floor(value);
}

function addPolygon(
  positions: number[],
  points: THREE.Vector2[],
  y: number,
  centerHeight = 0
): void {
  const contour = points.length > 1 &&
    points[0].distanceToSquared(points[points.length - 1]) < 0.01
    ? points.slice(0, -1)
    : points;
  if (contour.length < 3) return;
  if (centerHeight > 0) {
    const center = contour.reduce(
      (sum, point) => sum.add(point),
      new THREE.Vector2()
    ).multiplyScalar(1 / contour.length);
    const peak = new THREE.Vector3(center.x, y + centerHeight, center.y);
    for (let index = 0; index < contour.length; index += 1) {
      const next = contour[(index + 1) % contour.length];
      appendTriangle(
        positions,
        peak,
        new THREE.Vector3(contour[index].x, y, contour[index].y),
        new THREE.Vector3(next.x, y, next.y)
      );
    }
    return;
  }
  const triangles = THREE.ShapeUtils.triangulateShape(contour, []);
  for (const [a, b, c] of triangles) {
    appendUpwardTriangle(
      positions,
      new THREE.Vector3(contour[a].x, y, contour[a].y),
      new THREE.Vector3(contour[b].x, y, contour[b].y),
      new THREE.Vector3(contour[c].x, y, contour[c].y)
    );
  }
}

function addRoad(
  positions: number[],
  uvs: number[],
  points: THREE.Vector2[],
  width: number,
  y = 0.035
): void {
  const radius = width * 0.5;
  for (let index = 1; index < points.length; index += 1) {
    const start = points[index - 1];
    const end = points[index];
    const direction = new THREE.Vector2().subVectors(end, start);
    const length = direction.length();
    if (length < 0.5) continue;
    const side = new THREE.Vector2(-direction.y / length, direction.x / length).multiplyScalar(radius);
    const a = new THREE.Vector3(start.x + side.x, y, start.y + side.y);
    const b = new THREE.Vector3(start.x - side.x, y, start.y - side.y);
    const c = new THREE.Vector3(end.x - side.x, y, end.y - side.y);
    const d = new THREE.Vector3(end.x + side.x, y, end.y + side.y);
    appendUpwardTriangle(positions, a, d, c);
    appendUpwardTriangle(positions, a, c, b);
    uvs.push(0, 0, 0, length / 12, 1, length / 12, 0, 0, 1, length / 12, 1, 0);
  }

  for (const point of points) {
    const center = new THREE.Vector3(point.x, y, point.y);
    for (let step = 0; step < 10; step += 1) {
      const angleA = -((step / 10) * Math.PI * 2);
      const angleB = -(((step + 1) / 10) * Math.PI * 2);
      const a = new THREE.Vector3(
        point.x + Math.cos(angleA) * radius,
        y,
        point.y + Math.sin(angleA) * radius
      );
      const b = new THREE.Vector3(
        point.x + Math.cos(angleB) * radius,
        y,
        point.y + Math.sin(angleB) * radius
      );
      appendTriangle(positions, center, a, b);
      uvs.push(
        point.x / 12, point.y / 12,
        a.x / 12, a.z / 12,
        b.x / 12, b.z / 12
      );
    }
  }

}

  function addSidewalk(
    positions: number[],
    points: THREE.Vector2[],
    roadWidth: number,
    y = 0.055
  ): void {
    const sidewalkWidth = 1.25;
    const edgeOffset = roadWidth * 0.5 + sidewalkWidth * 0.5 + 0.25;
    for (let index = 1; index < points.length; index += 1) {
      const start = points[index - 1];
      const end = points[index];
      const direction = end.clone().sub(start);
      const length = direction.length();
      if (length < 1) continue;
      const side = new THREE.Vector2(-direction.y / length, direction.x / length);
      for (const sign of [-1, 1]) {
        const innerA = start.clone().addScaledVector(side, edgeOffset * sign);
        const innerB = end.clone().addScaledVector(side, edgeOffset * sign);
        const outerA = innerA.clone().addScaledVector(side, sidewalkWidth * 0.5 * sign);
        const outerB = innerB.clone().addScaledVector(side, sidewalkWidth * 0.5 * sign);
        const a = new THREE.Vector3(innerA.x, y, innerA.y);
        const b = new THREE.Vector3(outerA.x, y, outerA.y);
        const c = new THREE.Vector3(outerB.x, y, outerB.y);
        const d = new THREE.Vector3(innerB.x, y, innerB.y);
        appendUpwardTriangle(positions, a, b, c);
        appendUpwardTriangle(positions, a, c, d);
      }
    }
  }

function addBuilding(
  sidePositions: number[],
  sideUvs: number[],
  sideColors: number[],
  roofPositions: number[],
  rings: THREE.Vector2[][],
  height: number,
  color: THREE.Color
): void {
  const contour = rings[0];
  if (!contour || contour.length < 4) return;
  const outline = contour[0].distanceToSquared(contour[contour.length - 1]) < 0.01
    ? contour.slice(0, -1)
    : contour;
  if (outline.length < 3 || polygonArea(outline) < 12) return;
  const roofTriangles = THREE.ShapeUtils.triangulateShape(outline, []);
  for (const [a, b, c] of roofTriangles) {
    appendUpwardTriangle(
      roofPositions,
      new THREE.Vector3(outline[a].x, height, outline[a].y),
      new THREE.Vector3(outline[b].x, height, outline[b].y),
      new THREE.Vector3(outline[c].x, height, outline[c].y)
    );
  }
  for (let index = 0; index < outline.length; index += 1) {
    const first = outline[index];
    const second = outline[(index + 1) % outline.length];
    const edgeLength = first.distanceTo(second);
    if (edgeLength < 0.25) continue;
    const baseA = new THREE.Vector3(first.x, 0, first.y);
    const baseB = new THREE.Vector3(second.x, 0, second.y);
    const topA = new THREE.Vector3(first.x, height, first.y);
    const topB = new THREE.Vector3(second.x, height, second.y);
    appendTriangle(sidePositions, baseA, baseB, topB);
    appendTriangle(sidePositions, baseA, topB, topA);
    const repeatX = edgeLength / 7;
    const repeatY = height / 3.2;
    sideUvs.push(0, 0, repeatX, 0, repeatX, repeatY, 0, 0, repeatX, repeatY, 0, repeatY);
    for (let vertex = 0; vertex < 6; vertex += 1) {
      sideColors.push(color.r, color.g, color.b);
    }
  }
}

function createPalmGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const frondCount = 9;
  const distances = [0, 0.9, 1.8, 2.7];
  const heights = [0, 0.38, 0.15, -0.65];
  const widths = [0.06, 0.17, 0.12, 0.01];
  for (let frond = 0; frond < frondCount; frond += 1) {
    const angle = (frond / frondCount) * Math.PI * 2;
    const dx = Math.sin(angle);
    const dz = Math.cos(angle);
    const sideX = dz;
    const sideZ = -dx;
    const baseVertex = positions.length / 3;
    for (let index = 0; index < distances.length; index += 1) {
      const centerX = dx * distances[index];
      const centerZ = dz * distances[index];
      const halfWidth = widths[index];
      positions.push(
        centerX - sideX * halfWidth, heights[index], centerZ - sideZ * halfWidth,
        centerX + sideX * halfWidth, heights[index], centerZ + sideZ * halfWidth
      );
      if (index === 0) continue;
      const previous = baseVertex + (index - 1) * 2;
      const current = baseVertex + index * 2;
      indices.push(previous, current, previous + 1, current, current + 1, previous + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function addTrees(
  group: THREE.Group,
  rings: THREE.Vector2[][],
  route: THREE.Vector2[],
  stations: THREE.Vector2[],
  sectionIndex: number,
  featureIndex: number,
  lowQuality: boolean,
  remainingTreeSlots: number,
  trunkGeometry: THREE.BufferGeometry,
  crownGeometry: THREE.BufferGeometry,
  palmGeometry: THREE.BufferGeometry,
  trunkMaterial: THREE.Material,
  crownMaterial: THREE.Material,
  palmMaterial: THREE.Material
): {
  trunks: THREE.InstancedMesh | null;
  crowns: THREE.InstancedMesh | null;
  palms: THREE.InstancedMesh | null;
  count: number;
  crownCount: number;
  palmCount: number;
} {
  const contour = rings[0];
  if (!contour || contour.length < 4) {
    return { trunks: null, crowns: null, palms: null, count: 0, crownCount: 0, palmCount: 0 };
  }
  const outline = contour[0].distanceToSquared(contour[contour.length - 1]) < 0.01
    ? contour.slice(0, -1)
    : contour;
  if (outline.length < 3) {
    return { trunks: null, crowns: null, palms: null, count: 0, crownCount: 0, palmCount: 0 };
  }
  const minX = Math.min(...outline.map((point) => point.x));
  const maxX = Math.max(...outline.map((point) => point.x));
  const minZ = Math.min(...outline.map((point) => point.y));
  const maxZ = Math.max(...outline.map((point) => point.y));
  const area = polygonArea(outline);
  const targetCount = Math.min(TREE_LIMIT_PER_SECTION, remainingTreeSlots, Math.floor(area / 320));
  if (targetCount < 1) {
    return { trunks: null, crowns: null, palms: null, count: 0, crownCount: 0, palmCount: 0 };
  }

  const candidates: {
    x: number;
    z: number;
    scale: number;
    tint: THREE.Color;
    palm: boolean;
  }[] = [];
  for (let attempt = 0; attempt < targetCount * 8 && candidates.length < targetCount; attempt += 1) {
    const seed = sectionIndex * 10_000 + featureIndex * 97 + attempt;
    const point = new THREE.Vector2(
      minX + deterministicUnit(seed) * (maxX - minX),
      minZ + deterministicUnit(seed + 1) * (maxZ - minZ)
    );
    if (!pointInPolygon(point, outline)) continue;
    if (distanceToRoute(point, route) < TREE_CLEARANCE_M) continue;
    if (distanceToStations(point, stations) < STATION_CLEARANCE_M) continue;
    candidates.push({
      x: point.x,
      z: point.y,
      scale: 0.8 + deterministicUnit(seed + 2) * 0.65,
      tint: new THREE.Color(['#2f6e2d', '#3f8236', '#265928', '#4f943a'][attempt % 4]),
      palm: deterministicUnit(seed + 3) < 0.22,
    });
  }
  if (!candidates.length) {
    return { trunks: null, crowns: null, palms: null, count: 0, crownCount: 0, palmCount: 0 };
  }

  const trunks = new THREE.InstancedMesh(trunkGeometry, trunkMaterial, candidates.length);
  const treeCandidates = candidates.filter((tree) => !tree.palm);
  const palmCandidates = candidates.filter((tree) => tree.palm);
  const crowns = treeCandidates.length
    ? new THREE.InstancedMesh(crownGeometry, crownMaterial, treeCandidates.length)
    : null;
  const palms = palmCandidates.length
    ? new THREE.InstancedMesh(palmGeometry, palmMaterial, palmCandidates.length)
    : null;
  const dummy = new THREE.Object3D();
  let crownIndex = 0;
  let palmIndex = 0;
  for (let index = 0; index < candidates.length; index += 1) {
    const tree = candidates[index];
    const trunkHeight = (tree.palm ? 5.8 : 4.5) * tree.scale;
    dummy.position.set(tree.x, trunkHeight * 0.5, tree.z);
    dummy.scale.set(tree.scale, trunkHeight, tree.scale);
    dummy.rotation.set(0, deterministicUnit(sectionIndex * 1000 + featureIndex * 71 + index) * Math.PI, 0);
    dummy.updateMatrix();
    trunks.setMatrixAt(index, dummy.matrix);
    if (tree.palm && palms) {
      dummy.position.set(tree.x, trunkHeight + 0.1, tree.z);
      dummy.scale.set(tree.scale, tree.scale, tree.scale);
      dummy.updateMatrix();
      palms.setMatrixAt(palmIndex, dummy.matrix);
      palms.setColorAt(palmIndex, tree.tint);
      palmIndex += 1;
    } else if (crowns) {
      dummy.position.set(tree.x, trunkHeight + 2.3 * tree.scale, tree.z);
      dummy.scale.set(tree.scale * 1.45, tree.scale * 1.2, tree.scale * 1.45);
      dummy.updateMatrix();
      crowns.setMatrixAt(crownIndex, dummy.matrix);
      crowns.setColorAt(crownIndex, tree.tint);
      crownIndex += 1;
    }
  }
  trunks.count = lowQuality ? Math.max(1, Math.floor(candidates.length * 0.28)) : candidates.length;
  if (crowns) crowns.count = lowQuality ? Math.floor(treeCandidates.length * 0.28) : treeCandidates.length;
  if (palms) palms.count = lowQuality ? Math.floor(palmCandidates.length * 0.28) : palmCandidates.length;
  trunks.computeBoundingSphere();
  crowns?.computeBoundingSphere();
  palms?.computeBoundingSphere();
  group.add(trunks);
  if (crowns) group.add(crowns);
  if (palms) group.add(palms);
  return {
    trunks,
    crowns,
    palms,
    count: candidates.length,
    crownCount: treeCandidates.length,
    palmCount: palmCandidates.length,
  };
}

function buildSection(
  payload: PackedSection,
  sectionIndex: number,
  lowQuality: boolean,
  materials: CityMaterials,
  route: THREE.Vector2[],
  stations: THREE.Vector2[],
  treeAssets: {
    trunkGeometry: THREE.BufferGeometry;
    crownGeometry: THREE.BufferGeometry;
    palmGeometry: THREE.BufferGeometry;
    trunkMaterial: THREE.Material;
    crownMaterial: THREE.Material;
    palmMaterial: THREE.Material;
  },
  boatGeometry: THREE.BufferGeometry,
  boatMaterial: THREE.Material
): SectionGroup {
  const group = new THREE.Group();
  const buildingPositions: number[] = [];
  const buildingUvs: number[] = [];
  const buildingColors: number[] = [];
  const roofPositions: number[] = [];
  const roadPositions: number[] = [];
  const roadUvs: number[] = [];
  const sidewalkPositions: number[] = [];
  const waterPositions: number[] = [];
  const waterUvs: number[] = [];
  const greenPositions: number[] = [];
  const hillPositions: number[] = [];
  const treeMeshes: SectionGroup['treeMeshes'] = [];
  const boats: SectionGroup['boats'] = [];
  const roads: StreetRoad[] = [];
  const buildingFootprints: THREE.Vector2[][] = [];
  let treeCount = 0;
  let buildingCount = 0;
  const palette = [
    '#e8d8c3', '#d4e0d4', '#e6c8b6', '#d2dce6', '#eee5d4', '#d8c9ad',
  ].map((hex) => new THREE.Color(hex));

  for (let featureIndex = 0; featureIndex < payload.features.length; featureIndex += 1) {
    const [category, kind, fields, encodedParts] = payload.features[featureIndex];
    if (!Array.isArray(encodedParts)) {
      throw new Error(`Malformed packed OSM feature in section ${sectionIndex}.`);
    }
    const rings = encodedParts.map((path) =>
      unpackPath(path).map(([longitude, latitude]) => geoToWorld(longitude, latitude))
    );
    if (category === 0 && kind === 1) {
      const roadKind = fields[0] ?? 0;
      const width = Math.max(2, (fields[1] ?? 50) / 10);
      for (const ring of rings) {
        roads.push({ points: ring, width, kind: roadKind });
        if (lowQuality && roadKind >= 15) continue;
        addRoad(roadPositions, roadUvs, ring, width);
        if (roadKind >= 2 && roadKind <= 14) {
          addSidewalk(sidewalkPositions, ring, width);
        }
      }
    } else if (category === 1 && kind === 0) {
      const ring = rings[0];
      if (!ring || ring.length < 4) continue;
      const footprint = ring[0].distanceToSquared(ring[ring.length - 1]) < 0.01
        ? ring.slice(0, -1)
        : ring;
      if (footprint.length < 3) continue;
      buildingFootprints.push(footprint);
      const footprintCenter = footprint.reduce(
        (sum, point) => sum.add(point),
        new THREE.Vector2()
      ).multiplyScalar(1 / footprint.length);
      const footprintRadius = Math.max(
        ...footprint.map((point) => point.distanceTo(footprintCenter))
      );
      if (
        distanceToRoute(footprintCenter, route) < BUILDING_CLEARANCE_M + footprintRadius ||
        distanceToStations(footprintCenter, stations) < STATION_CLEARANCE_M + footprintRadius
      ) continue;
      if (lowQuality && (buildingCount >= 450 || polygonArea(footprint) < 55)) continue;
      const specifiedHeight = (fields[0] ?? 0) / 10;
      const levels = (fields[1] ?? 0) / 10;
      const unknownFloors = 3 + ((fields[2] ?? featureIndex) % 3);
      const height = specifiedHeight > 0
        ? specifiedHeight
        : (levels > 0 ? levels : unknownFloors) * 3.2;
      addBuilding(
        buildingPositions,
        buildingUvs,
        buildingColors,
        roofPositions,
        rings,
        Math.max(3.2, Math.min(240, height)),
        palette[(fields[2] ?? featureIndex) % palette.length]
      );
      buildingCount += 1;
    } else if (category === 2) {
      if (kind === 1) {
        for (const ring of rings) {
          addRoad(waterPositions, waterUvs, ring, Math.max(6, (fields[0] ?? 180) / 10), -0.35);
          const lineLengths = measurePolyline(ring);
          if ((fields[0] ?? 0) >= 2000 && lineLengths.length > 60 && boats.length < 2) {
            const mesh = new THREE.Mesh(boatGeometry, boatMaterial);
            group.add(mesh);
            boats.push({
              mesh,
              points: ring,
              cumulativeLengths: lineLengths.cumulative,
              length: lineLengths.length,
              distance: lineLengths.length * (0.25 + boats.length * 0.35),
              speed: 4.5 + boats.length * 1.4,
            });
          }
        }
      } else if (kind === 0) {
        for (const ring of rings) addPolygon(waterPositions, ring, -0.35);
      }
    } else if (category === 3 && kind === 0) {
      for (const ring of rings) addPolygon(greenPositions, ring, 0.015);
      const treeAssetsForFeature = addTrees(
        group,
        rings,
        route,
        stations,
        sectionIndex,
        featureIndex,
        lowQuality,
        TREE_LIMIT_PER_SECTION - treeCount,
        treeAssets.trunkGeometry,
        treeAssets.crownGeometry,
        treeAssets.palmGeometry,
        treeAssets.trunkMaterial,
        treeAssets.crownMaterial,
        treeAssets.palmMaterial
      );
      if (treeAssetsForFeature.trunks) {
        treeMeshes.push({
          trunks: treeAssetsForFeature.trunks,
          crowns: treeAssetsForFeature.crowns,
          palms: treeAssetsForFeature.palms,
          count: treeAssetsForFeature.count,
          crownCount: treeAssetsForFeature.crownCount,
          palmCount: treeAssetsForFeature.palmCount,
        });
        treeCount += treeAssetsForFeature.count;
      }
    } else if (category === 4 && kind === 0) {
      for (const ring of rings) {
        const outline = ring.length > 1 &&
          ring[0].distanceToSquared(ring[ring.length - 1]) < 0.01
          ? ring.slice(0, -1)
          : ring;
        if (outline.length < 3) continue;
        const center = outline.reduce(
          (sum, point) => sum.add(point),
          new THREE.Vector2()
        ).multiplyScalar(1 / outline.length);
        const radius = Math.max(...outline.map((point) => point.distanceTo(center)));
        if (
          distanceToRoute(center, route) < BUILDING_CLEARANCE_M + radius ||
          distanceToStations(center, stations) < STATION_CLEARANCE_M + radius
        ) continue;
        const area = polygonArea(ring);
        const height = Math.max(12, Math.min(64, Math.sqrt(area) * 0.16));
        addPolygon(hillPositions, ring, 0, height);
      }
    }
  }

  const addMesh = (
    positions: number[],
    material: THREE.Material,
    yOffset = 0,
    uvs?: number[],
    colors?: number[]
  ) => {
    const geometry = geometryFromPositions(positions);
    if (!geometry) return;
    if (uvs?.length === geometry.getAttribute('position').count * 2) {
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    } else if ((material as THREE.MeshStandardMaterial).map) {
      const position = geometry.getAttribute('position');
      const generatedUvs = new Float32Array(position.count * 2);
      for (let index = 0; index < position.count; index += 1) {
        generatedUvs[index * 2] = position.getX(index) / 32;
        generatedUvs[index * 2 + 1] = position.getZ(index) / 32;
      }
      geometry.setAttribute('uv', new THREE.BufferAttribute(generatedUvs, 2));
    }
    if (colors?.length) geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    if (yOffset) geometry.translate(0, yOffset, 0);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    group.add(mesh);
  };

  addMesh(roadPositions, materials.road, 0, roadUvs);
  addMesh(sidewalkPositions, materials.sidewalk);
  addMesh(waterPositions, materials.water, 0, waterUvs);
  addMesh(greenPositions, materials.green);
  addMesh(hillPositions, materials.hill);
  addMesh(buildingPositions, materials.facade, 0, buildingUvs, buildingColors);
  const roofMaterial = new THREE.MeshStandardMaterial({ color: 0xbab2a7, roughness: 0.88 });
  const roofGeometry = geometryFromPositions(roofPositions);
  if (roofGeometry) {
    group.add(new THREE.Mesh(roofGeometry, roofMaterial));
    group.userData.roofMaterial = roofMaterial;
  } else {
    roofMaterial.dispose();
  }
  return { group, roads, buildingFootprints, treeMeshes, boats };
}

export function createOsmCityStreamer(
  line: LineDef,
  totalLengthM: number,
  root: THREE.Group,
  materials: CityMaterials,
  routePoints?: THREE.Vector2[]
): {
  requestAt: (distanceM: number) => void;
  setLowQuality: (low: boolean) => void;
  setDensity: (density: number) => void;
  getMapFeaturesNear: (
    center: THREE.Vector2,
    radiusM: number,
    maxRoads?: number,
    maxBuildings?: number
  ) => OsmMapFeatures;
  update: (dt: number, center: THREE.Vector3) => void;
  dispose: () => void;
} {
  const route = routePoints ??
    line.mapRoute.map(([longitude, latitude]) => geoToWorld(longitude, latitude));
  const stations = line.stations.map(({ mapPosition }) => geoToWorld(mapPosition[0], mapPosition[1]));
  const streetLife = createStreetLife(root, route, stations, line);
  const loaded = new Map<number, SectionGroup>();
  const pending = new Map<number, AbortController>();
  const trunkGeometry = new THREE.CylinderGeometry(0.16, 0.28, 1, 5);
  const crownGeometry = new THREE.SphereGeometry(1.55, 10, 8);
  const palmGeometry = createPalmGeometry();
  const trunkMaterial = new THREE.MeshStandardMaterial({ color: 0x604831, roughness: 0.92 });
  const crownMaterial = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const palmMaterial = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  const boatParts = [
    { geo: new THREE.BoxGeometry(8, 3.2, 28), color: 0xa3322f, matrix: new THREE.Matrix4().makeTranslation(0, 1.6, 0) },
    { geo: new THREE.BoxGeometry(6.2, 4.5, 6.5), color: 0xf4f7f8, matrix: new THREE.Matrix4().makeTranslation(0, 5.2, -7) },
    { geo: new THREE.BoxGeometry(5.6, 2.8, 12), color: 0x0e7c7b, matrix: new THREE.Matrix4().makeTranslation(0, 4.1, 4) },
  ];
  const boatGeometry = mergeColoredParts(boatParts);
  for (const part of boatParts) part.geo.dispose();
  const boatMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });
  let activeSection = -1;
  let lowQuality = false;
  let density = 1;
  let disposed = false;

  const releaseSection = (index: number) => {
    const section = loaded.get(index);
    if (!section) return;
    root.remove(section.group);
    streetLife.releaseSection(index);
    section.group.traverse((object) => {
      if (
        object instanceof THREE.Mesh &&
        object.geometry &&
        object.geometry !== trunkGeometry &&
        object.geometry !== crownGeometry &&
        object.geometry !== palmGeometry &&
        object.geometry !== boatGeometry
      ) {
        object.geometry.dispose();
      }
    });
    const roofMaterial = section.group.userData.roofMaterial as THREE.Material | undefined;
    roofMaterial?.dispose();
    loaded.delete(index);
  };

  const loadSection = async (index: number, controller: AbortController) => {
    const url = `${import.meta.env.BASE_URL}data/sections/${line.id}/${index}.json`;
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status} loading ${url}.`);
    const payload: unknown = await response.json();
    if (!isPackedSection(payload)) throw new Error(`Invalid OSM section payload at ${url}.`);
    if (disposed || controller.signal.aborted || !pending.has(index)) return;
    const section = buildSection(
      payload,
      index,
      lowQuality,
      materials,
      route,
      stations,
      {
        trunkGeometry,
        crownGeometry,
        palmGeometry,
        trunkMaterial,
        crownMaterial,
        palmMaterial,
      },
      boatGeometry,
      boatMaterial
    );
    if (disposed || controller.signal.aborted || !pending.has(index)) {
      section.group.traverse((object) => {
        if (
          object instanceof THREE.Mesh &&
          object.geometry &&
          object.geometry !== trunkGeometry &&
          object.geometry !== crownGeometry &&
          object.geometry !== palmGeometry &&
          object.geometry !== boatGeometry
        ) {
          object.geometry.dispose();
        }
      });
      (section.group.userData.roofMaterial as THREE.Material | undefined)?.dispose();
      return;
    }
    loaded.set(index, section);
    pending.delete(index);
    root.add(section.group);
    streetLife.registerSection(index, section.roads, section.buildingFootprints);
  };

  const requestAt = (distanceM: number) => {
    if (disposed) return;
    const progress = Math.max(0, Math.min(0.999_999, distanceM / totalLengthM));
    const nextSection = Math.floor(progress * SECTION_COUNT);
    if (nextSection === activeSection) return;
    activeSection = nextSection;
    const desired = new Set(
      [nextSection - 1, nextSection, nextSection + 1]
        .filter((index) => index >= 0 && index < SECTION_COUNT)
    );
    for (const index of loaded.keys()) {
      if (!desired.has(index)) releaseSection(index);
    }
    for (const [index, controller] of pending) {
      if (!desired.has(index)) {
        controller.abort();
        pending.delete(index);
      }
    }
    for (const index of desired) {
      if (loaded.has(index) || pending.has(index)) continue;
      const controller = new AbortController();
      pending.set(index, controller);
      void loadSection(index, controller).catch((error: unknown) => {
        if (controller.signal.aborted || disposed) return;
        pending.delete(index);
        console.error(
          `Could not load OSM scenery for ${line.id} section ${index}:`,
          error
        );
      });
    }
  };

  const setLowQuality = (low: boolean) => {
    if (lowQuality === low) return;
    lowQuality = low;
    for (const section of loaded.values()) {
      for (const tree of section.treeMeshes) {
        tree.trunks.count = low ? Math.max(1, Math.floor(tree.count * 0.28)) : tree.count;
        if (tree.crowns) {
          tree.crowns.count = low
            ? Math.max(tree.crownCount ? 1 : 0, Math.floor(tree.crownCount * 0.28))
            : tree.crownCount;
        }
        if (tree.palms) {
          tree.palms.count = low
            ? Math.max(tree.palmCount ? 1 : 0, Math.floor(tree.palmCount * 0.28))
            : tree.palmCount;
        }
      }
    }
  };

  const setDensity = (value: number) => {
    density = Math.max(0.12, Math.min(1, value));
    streetLife.setDensity(density);
  };

  const getMapFeaturesNear = (
    center: THREE.Vector2,
    radiusM: number,
    maxRoads = 220,
    maxBuildings = 180
  ): OsmMapFeatures => {
    const radiusSquared = radiusM * radiusM;
    const mapRoads: OsmMapFeatures['roads'] = [];
    const mapBuildings: OsmMapFeatures['buildings'] = [];
    for (const section of loaded.values()) {
      for (const road of section.roads) {
        if (mapRoads.length >= maxRoads) break;
        if (!polylineIntersectsCircle(road.points, center, radiusSquared)) continue;
        mapRoads.push({
          kind: road.kind,
          points: road.points.map(({ x, y }) => [x, y]),
        });
      }
      for (const footprint of section.buildingFootprints) {
        if (mapBuildings.length >= maxBuildings || footprint.length < 3) break;
        let centerX = 0;
        let centerY = 0;
        for (const point of footprint) {
          centerX += point.x;
          centerY += point.y;
        }
        centerX /= footprint.length;
        centerY /= footprint.length;
        const offsetX = centerX - center.x;
        const offsetY = centerY - center.y;
        if (offsetX * offsetX + offsetY * offsetY > radiusSquared) continue;
        mapBuildings.push(footprint.map(({ x, y }) => [x, y]));
      }
      if (mapRoads.length >= maxRoads && mapBuildings.length >= maxBuildings) break;
    }
    return { roads: mapRoads, buildings: mapBuildings };
  };

  const update = (dt: number, center: THREE.Vector3) => {
    streetLife.update(dt, center, activeSection);
    for (const section of loaded.values()) {
      for (const boat of section.boats) {
        boat.distance = (boat.distance + boat.speed * dt) % boat.length;
        const pose = samplePolyline(boat.points, boat.cumulativeLengths, boat.distance);
        boat.mesh.position.set(pose.point.x, -0.35, pose.point.y);
        boat.mesh.rotation.y = Math.atan2(pose.direction.x, pose.direction.y) + Math.PI;
      }
    }
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    for (const controller of pending.values()) controller.abort();
    pending.clear();
    streetLife.dispose();
    for (const index of loaded.keys()) releaseSection(index);
    trunkGeometry.dispose();
    crownGeometry.dispose();
    palmGeometry.dispose();
    trunkMaterial.dispose();
    crownMaterial.dispose();
    palmMaterial.dispose();
    boatGeometry.dispose();
    boatMaterial.dispose();
  };

  requestAt(0);
  return { requestAt, setLowQuality, setDensity, getMapFeaturesNear, update, dispose };
}
