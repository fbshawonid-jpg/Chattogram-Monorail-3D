import * as THREE from 'three';
import type { LineDef } from '../systems/types';
import { mergeColoredParts } from '../utils/mergeStatic';
import { createOsmCityStreamer, type OsmMapFeatures } from './osmCity';
import { roundPolyline } from './roundPolyline';
import { buildStations, type StationInstance } from './station';
import {
  createBuildingFacadeTexture,
  createConcreteTexture,
  createRoadAsphaltTexture,
  createTerrainGrassTexture,
  createWaterTexture,
} from '../textures/proceduralTextures';

import { CAR_SPACING, DOOR_OFFSETS_Z, DOOR_OPENING_WIDTH } from '../models/monorail';

/**
 * Lateral offset (meters) of each track centerline from corridor spline center.
 * Outbound (player): world = +right * TRACK_OFFSET (station local x = -TRACK_OFFSET)
 * Inbound (AI opposite): world = -right * TRACK_OFFSET (station local x = +TRACK_OFFSET)
 * Gap between passing 3.05m-wide monorails = 2 * 2.65 - 3.05 = 2.25m (zero clipping!).
 */
export const TRACK_OFFSET = 2.65;

/**
 * Exact station-local Z positions of all 8 monorail right-side doorways when lead Car 0
 * is stopped at station.local_z = 0 (car local -Z faces forward along station +Z).
 */
export const PSD_DOOR_Z: number[] = [3, 2, 1, 0].flatMap((carIdx) =>
  [...DOOR_OFFSETS_Z].map((dz) => Number((-carIdx * CAR_SPACING - dz).toFixed(2)))
).sort((a, b) => a - b);

/**
 * Exact station-local Z positions of inbound opposing AI train doorways when lead Car 0
 * faces station -Z and stops at station.local_z = -3 * CAR_SPACING (-39m), keeping all
 * 4 cars side-by-side strictly inside the station canopy [-50, +14].
 */
export const INBOUND_PSD_DOOR_Z: number[] = [...PSD_DOOR_Z];

export interface CommuterFigure {
  root: THREE.Group;
  body: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
}

// Shared zero-leak geometry & material caches for simplified commuter figures
interface CommuterSharedCache {
  vertexMat: THREE.MeshLambertMaterial;
  torso: THREE.CylinderGeometry;
  waist: THREE.CylinderGeometry;
  head: THREE.SphereGeometry;
  hair: THREE.SphereGeometry;
  arm: THREE.CapsuleGeometry;
  leg: THREE.CylinderGeometry;
  standingParts: Map<string, { body: THREE.BufferGeometry; arm: THREE.BufferGeometry; leg: THREE.BufferGeometry }>;
}
let _commuterCache: CommuterSharedCache | null = null;
function getCommuterCache(): CommuterSharedCache {
  if (_commuterCache) return _commuterCache;
  _commuterCache = {
    vertexMat: new THREE.MeshLambertMaterial({ vertexColors: true }),
    torso: new THREE.CylinderGeometry(0.18, 0.168, 0.5, 8),
    waist: new THREE.CylinderGeometry(0.16, 0.155, 0.16, 8),
    head: new THREE.SphereGeometry(0.138, 7, 6),
    hair: new THREE.SphereGeometry(0.145, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.56),
    arm: new THREE.CapsuleGeometry(0.052, 0.36, 2, 5),
    leg: new THREE.CylinderGeometry(0.072, 0.056, 0.78, 6),
    standingParts: new Map(),
  };
  return _commuterCache;
}

/**
 * Simplified articulated commuter figure: 5 merged vertex-colored meshes
 * (body, leftArm, rightArm, leftLeg, rightLeg) instead of 13–15 separate meshes,
 * cached per color combination for minimal GPU geometries & draw calls.
 */
export function createCommuterFigure(
  shirtHex: number,
  pantsHex = 0x26313a,
  skinHex = 0xc68e67,
  seated = false
): CommuterFigure {
  const c = getCommuterCache();
  const key = `${shirtHex}|${pantsHex}|${skinHex}|${seated ? 1 : 0}`;
  let cached = c.standingParts.get(key);
  if (!cached) {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    const mk = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
      e.set(rx, ry, rz);
      q.setFromEuler(e);
      p.set(x, y, z);
      s.set(sx, sy, sz);
      return m.clone().compose(p, q, s);
    };

    const neckGeo = new THREE.CylinderGeometry(0.055, 0.068, 0.1, 5);
    const sleeveGeo = new THREE.CapsuleGeometry(0.055, 0.18, 2, 5);
    const forearmGeo = new THREE.CapsuleGeometry(0.043, 0.19, 2, 5);
    const shoeGeo = new THREE.BoxGeometry(0.1, 0.08, 0.2);

    const bodyGeo = mergeColoredParts([
      { geo: c.torso, color: shirtHex, matrix: mk(0, 1.18, 0, 0, 0, 0, 1.15, 1.0, 0.72) },
      { geo: c.waist, color: pantsHex, matrix: mk(0, 0.85, 0, 0, 0, 0, 1.05, 1.0, 0.68) },
      { geo: neckGeo, color: skinHex, matrix: mk(0, 1.47, 0) },
      { geo: c.head, color: skinHex, matrix: mk(0, 1.63, 0, 0, 0, 0, 0.95, 1.06, 0.98) },
      { geo: c.hair, color: 0x1b1a1c, matrix: mk(0, 1.652, -0.012, 0, 0, 0, 0.97, 1.06, 1.0) },
    ]);

    const armGeo = mergeColoredParts([
      { geo: sleeveGeo, color: shirtHex, matrix: mk(0, -0.12, 0) },
      { geo: forearmGeo, color: skinHex, matrix: mk(0, -0.34, 0) },
    ]);

    let legGeo: THREE.BufferGeometry;
    if (seated) {
      const thighGeo = new THREE.CylinderGeometry(0.072, 0.062, 0.42, 6);
      const shinGeo = new THREE.CylinderGeometry(0.06, 0.05, 0.42, 6);
      legGeo = mergeColoredParts([
        { geo: thighGeo, color: pantsHex, matrix: mk(0, 0.04, 0.2, Math.PI / 2, 0, 0) },
        { geo: shinGeo, color: pantsHex, matrix: mk(0, -0.17, 0.39) },
        { geo: shoeGeo, color: 0x181c20, matrix: mk(0, -0.41, 0.44) },
      ]);
      thighGeo.dispose();
      shinGeo.dispose();
    } else {
      legGeo = mergeColoredParts([
        { geo: c.leg, color: pantsHex, matrix: mk(0, -0.38, 0) },
        { geo: shoeGeo, color: 0x181c20, matrix: mk(0, -0.78, 0.045) },
      ]);
    }

    neckGeo.dispose();
    sleeveGeo.dispose();
    forearmGeo.dispose();
    shoeGeo.dispose();

    cached = { body: bodyGeo, arm: armGeo, leg: legGeo };
    c.standingParts.set(key, cached);
  }

  const root = new THREE.Group();
  root.userData.dynamic = true;
  const body = new THREE.Group();
  body.position.y = seated ? -0.78 : 0;
  root.add(body);

  const bodyMesh = new THREE.Mesh(cached.body, c.vertexMat);
  body.add(bodyMesh);

  const leftArm = new THREE.Group();
  leftArm.position.set(-0.215, 1.38, 0);
  leftArm.add(new THREE.Mesh(cached.arm, c.vertexMat));
  if (seated) {
    leftArm.rotation.x = -0.52;
    leftArm.rotation.z = -0.08;
  }
  body.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.215, 1.38, 0);
  rightArm.add(new THREE.Mesh(cached.arm, c.vertexMat));
  if (seated) {
    rightArm.rotation.x = -0.52;
    rightArm.rotation.z = 0.08;
  }
  body.add(rightArm);

  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.098, 0.82, 0);
  leftLeg.add(new THREE.Mesh(cached.leg, c.vertexMat));
  body.add(leftLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.098, 0.82, 0);
  rightLeg.add(new THREE.Mesh(cached.leg, c.vertexMat));
  body.add(rightLeg);

  return { root, body, leftArm, rightArm, leftLeg, rightLeg };
}

export interface WalkingPlatformNpc {
  figure: CommuterFigure;
  stationIdx: number;
  npcIdx: number;
  x: number;
  baseZ: number;
  range: number;
  speed: number;
  phase: number;
  dir: 1 | -1;
}

export interface RiverBoat {
  group: THREE.Group;
  baseZ: number;
  speed: number;
  range: number;
}

export interface WorldGraphicsConfig {
  cloudCount: number;
  commuterScale: number;
  maxNpcDist: number;
  maxPsdDist: number;
  maxNpcsPerStation: number;
  cityDensity: number;
}

export interface ChattogramWorld {
  root: THREE.Group;
  curve: StationAlignedRouteCurve;
  totalLengthM: number;
  stations: StationInstance[];
  boats: RiverBoat[];
  buildingMat: THREE.MeshStandardMaterial;
  buildingLitMat: THREE.MeshStandardMaterial;
  streetLightBulbs: THREE.MeshBasicMaterial[];
  rainLines: THREE.LineSegments;
  waterTexture: THREE.CanvasTexture;
  cloudsGroup: THREE.Group;
  setDoorProgressForStation: (stationIdx: number, progress: number) => void;
  setInboundDoorProgressForStation: (stationIdx: number, progress: number) => void;
  setStopMarkersVisible: (visible: boolean) => void;
  setNightMode: (isNight: boolean) => void;
  setWetness: (isWet: boolean) => void;
  setCloudiness: (cloudy: boolean) => void;
  setGraphicsConfig: (cfg: WorldGraphicsConfig) => void;
  getMapFeaturesNear: (
    center: THREE.Vector2,
    radiusM: number,
    maxRoads?: number,
    maxBuildings?: number
  ) => OsmMapFeatures;
  updateWorld: (
    dt: number,
    elapsed: number,
    isRaining: boolean,
    rainCenter: THREE.Vector3,
    cameraPos?: THREE.Vector3,
    trackDistanceM?: number
  ) => void;
  dispose: () => void;
}

interface RouteCurveSegment {
  startT: number;
  endT: number;
  curve: RoundedPolylineCurve;
  startGeographicM: number;
  lengthM: number;
}

class RoundedPolylineCurve extends THREE.Curve<THREE.Vector3> {
  private readonly cumulativeLengths: number[];
  private readonly lengthM: number;

  constructor(private readonly points: THREE.Vector3[]) {
    super();
    this.cumulativeLengths = [0];
    for (let index = 1; index < points.length; index += 1) {
      this.cumulativeLengths.push(
        this.cumulativeLengths[index - 1] + points[index - 1].distanceTo(points[index])
      );
    }
    this.lengthM = this.cumulativeLengths.at(-1) ?? 0;
  }

  public override getPoint(t: number, target = new THREE.Vector3()): THREE.Vector3 {
    return this.getPointAt(t, target);
  }

  public override getPointAt(u: number, target = new THREE.Vector3()): THREE.Vector3 {
    const distance = THREE.MathUtils.clamp(u, 0, 1) * this.lengthM;
    let low = 1;
    let high = this.cumulativeLengths.length - 1;
    while (low < high) {
      const middle = Math.floor((low + high) * 0.5);
      if (this.cumulativeLengths[middle] < distance) low = middle + 1;
      else high = middle;
    }
    const start = this.points[low - 1];
    const end = this.points[low];
    const span = this.cumulativeLengths[low] - this.cumulativeLengths[low - 1];
    const ratio = span ? (distance - this.cumulativeLengths[low - 1]) / span : 0;
    return target.copy(start).lerp(end, ratio);
  }

  public override getLength(): number {
    return this.lengthM;
  }
}

export class StationAlignedRouteCurve extends THREE.Curve<THREE.Vector3> {
  public readonly geographicLengthM: number;
  private readonly segments: RouteCurveSegment[];
  private readonly simulationLengthM: number;
  private readonly firstPoint = new THREE.Vector3();
  private readonly secondPoint = new THREE.Vector3();

  constructor(line: LineDef, simulationLengthM: number) {
    super();
    this.simulationLengthM = simulationLengthM;
    const cityOriginLongitude = 91.8;
    const cityOriginLatitude = 22.35;
    const longitudeScale = 111_320 * Math.cos((cityOriginLatitude * Math.PI) / 180);
    const routePoints = line.mapRoute.map(([longitude, latitude]) =>
      new THREE.Vector3(
        (longitude - cityOriginLongitude) * longitudeScale,
        9.5,
        -(latitude - cityOriginLatitude) * 111_320
      )
    );
    const stationPoints = line.stations.map(({ mapPosition: [longitude, latitude] }) =>
      new THREE.Vector3(
        (longitude - cityOriginLongitude) * longitudeScale,
        9.5,
        -(latitude - cityOriginLatitude) * 111_320
      )
    );
    const isStationPoint = (point: THREE.Vector3) =>
      stationPoints.some((station) => station.distanceTo(point) < 0.05);
    for (let index = 1; index < routePoints.length - 1;) {
      if (routePoints[index - 1].distanceTo(routePoints[index + 1]) >= 8) {
        index += 1;
        continue;
      }
      if (isStationPoint(routePoints[index])) {
        routePoints.splice(
          isStationPoint(routePoints[index + 1]) ? index - 1 : index + 1,
          1
        );
      } else if (isStationPoint(routePoints[index - 1])) {
        routePoints.splice(index + 1, 1);
      } else {
        routePoints.splice(index, 1);
      }
      index = Math.max(1, index - 1);
    }
    for (let index = 1; index < routePoints.length;) {
      if (routePoints[index - 1].distanceTo(routePoints[index]) >= 1) {
        index += 1;
        continue;
      }
      if (isStationPoint(routePoints[index]) && !isStationPoint(routePoints[index - 1])) {
        routePoints.splice(index - 1, 1);
      } else {
        routePoints.splice(index, 1);
      }
      index = Math.max(1, index - 1);
    }
    for (const stationPoint of stationPoints) {
      while (true) {
        const stationIndex = routePoints.findIndex(
          (point) => point.distanceTo(stationPoint) < 0.05
        );
        if (stationIndex <= 0 || stationIndex >= routePoints.length - 1) break;
        let previousIndex = stationIndex;
        let nextIndex = stationIndex;
        let previousDistance = 0;
        let nextDistance = 0;
        while (previousIndex > 0 && previousDistance < 80) {
          previousDistance += routePoints[previousIndex].distanceTo(routePoints[previousIndex - 1]);
          previousIndex -= 1;
        }
        while (nextIndex < routePoints.length - 1 && nextDistance < 80) {
          nextDistance += routePoints[nextIndex].distanceTo(routePoints[nextIndex + 1]);
          nextIndex += 1;
        }
        if (
          previousDistance < 80 ||
          nextDistance < 80 ||
          routePoints[previousIndex].distanceTo(routePoints[nextIndex]) >= 5
        ) break;
        routePoints.splice(stationIndex + 1, nextIndex - stationIndex);
      }
    }
    if (routePoints.length < 2) throw new Error(`${line.id} is missing OSM route geometry.`);

    const stopIndices: number[] = [];
    let minimumIndex = 0;
    for (let stationIndex = 0; stationIndex < line.stations.length; stationIndex += 1) {
      const station = line.stations[stationIndex];
      let nearestIndex = -1;
      let nearestDistance = Infinity;
      for (let index = minimumIndex; index < routePoints.length; index += 1) {
        const distance = routePoints[index].distanceTo(stationPoints[stationIndex]);
        if (distance < nearestDistance) {
          nearestDistance = distance;
          nearestIndex = index;
        }
      }
      if (nearestIndex < 0 || nearestDistance > 700) {
        throw new Error(`${line.id}: OSM route does not reach station "${station.name}".`);
      }
      stopIndices.push(nearestIndex);
      minimumIndex = nearestIndex;
    }

    const stationTangents = stopIndices.map((stationIndex) => {
      let previousIndex = stationIndex;
      let nextIndex = stationIndex;
      let previousDistance = 0;
      let nextDistance = 0;
      while (previousIndex > 0 && previousDistance < 120) {
        previousDistance += routePoints[previousIndex].distanceTo(routePoints[previousIndex - 1]);
        previousIndex -= 1;
      }
      while (nextIndex < routePoints.length - 1 && nextDistance < 120) {
        nextDistance += routePoints[nextIndex].distanceTo(routePoints[nextIndex + 1]);
        nextIndex += 1;
      }
      const incoming = routePoints[stationIndex].clone().sub(routePoints[previousIndex]);
      const outgoing = routePoints[nextIndex].clone().sub(routePoints[stationIndex]);
      const tangent = incoming.normalize().add(outgoing.normalize());
      if (tangent.lengthSq() < 0.01) {
        tangent.copy(outgoing.lengthSq() > 0.01 ? outgoing : incoming);
      }
      return tangent.normalize();
    });
    const stationTangentLengthM = 180;
    const indexAtPathDistance = (
      startIndex: number,
      endIndex: number,
      direction: 1 | -1,
      distanceM: number
    ) => {
      let index = startIndex;
      let accumulated = 0;
      while (index !== endIndex && accumulated < distanceM) {
        const nextIndex = index + direction;
        accumulated += routePoints[index].distanceTo(routePoints[nextIndex]);
        index = nextIndex;
      }
      return index;
    };

    this.segments = [];
    const firstStation = line.stations[0];
    const firstStart = routePoints[stopIndices[0]];
    const firstDirection = stationTangents[0];
    const extendedStart = firstStart.clone().addScaledVector(
      firstDirection,
      -simulationLengthM * firstStation.t
    );
    this.segments.push({
      startT: 0,
      endT: firstStation.t,
      curve: new RoundedPolylineCurve([extendedStart, firstStart]),
      startGeographicM: 0,
      lengthM: 0,
    });

    for (let stationIndex = 1; stationIndex < line.stations.length; stationIndex += 1) {
      const startIndex = stopIndices[stationIndex - 1];
      const endIndex = stopIndices[stationIndex];
      if (endIndex <= startIndex) {
        throw new Error(`${line.id}: station route order is not increasing.`);
      }
      const startInnerIndex = indexAtPathDistance(
        startIndex,
        endIndex,
        1,
        stationTangentLengthM
      );
      const endInnerIndex = indexAtPathDistance(
        endIndex,
        startIndex,
        -1,
        stationTangentLengthM
      );
      const stationSegmentPoints = [
        routePoints[startIndex],
        routePoints[startIndex].clone().addScaledVector(
          stationTangents[stationIndex - 1],
          stationTangentLengthM
        ),
        ...routePoints.slice(startInnerIndex, endInnerIndex + 1),
        routePoints[endIndex].clone().addScaledVector(
          stationTangents[stationIndex],
          -stationTangentLengthM
        ),
        routePoints[endIndex],
      ];
      this.segments.push({
        startT: line.stations[stationIndex - 1].t,
        endT: line.stations[stationIndex].t,
        curve: new RoundedPolylineCurve(
          roundPolyline(
            stationSegmentPoints
              .map((point) => new THREE.Vector2(point.x, point.z)),
            80,
            4,
            2,
            2
          ).map((point) => new THREE.Vector3(point.x, 9.5, point.y))
        ),
        startGeographicM: 0,
        lengthM: 0,
      });
    }

    const lastStation = line.stations.at(-1)!;
    const lastEnd = routePoints[stopIndices.at(-1)!];
    const lastDirection = stationTangents.at(-1)!;
    const extendedEnd = lastEnd.clone().addScaledVector(
      lastDirection,
      simulationLengthM * (1 - lastStation.t)
    );
    this.segments.push({
      startT: lastStation.t,
      endT: 1,
      curve: new RoundedPolylineCurve([lastEnd, extendedEnd]),
      startGeographicM: 0,
      lengthM: 0,
    });
    let geographicLengthM = 0;
    for (const segment of this.segments) {
      segment.startGeographicM = geographicLengthM;
      segment.lengthM = segment.curve.getLength();
      geographicLengthM += segment.lengthM;
    }
    this.geographicLengthM = geographicLengthM;
  }

  public override getPoint(t: number, target = new THREE.Vector3()): THREE.Vector3 {
    return this.getPointAt(t, target);
  }

  public override getPointAt(u: number, target = new THREE.Vector3()): THREE.Vector3 {
    const progress = THREE.MathUtils.clamp(u, 0, 1);
    const segment = this.segments.find((item) => progress <= item.endT) ??
      this.segments[this.segments.length - 1];
    const span = segment.endT - segment.startT;
    const segmentProgress = span
      ? THREE.MathUtils.clamp((progress - segment.startT) / span, 0, 1)
      : 0;
    return segment.curve.getPointAt(segmentProgress, target);
  }

  public override getTangentAt(u: number, target = new THREE.Vector3()): THREE.Vector3 {
    const delta = 0.0001;
    this.getPointAt(Math.max(0, u - delta), this.firstPoint);
    this.getPointAt(Math.min(1, u + delta), this.secondPoint);
    return target.subVectors(this.secondPoint, this.firstPoint).normalize();
  }

  public override getLength(): number {
    return this.simulationLengthM;
  }

  public getRoutePoints(maxSpacingM = 20): THREE.Vector2[] {
    const points: THREE.Vector2[] = [];
    for (const segment of this.segments) {
      const steps = Math.max(1, Math.ceil(segment.lengthM / maxSpacingM));
      for (let index = 0; index <= steps; index += 1) {
        if (points.length && index === 0) continue;
        const point = segment.curve.getPointAt(index / steps, this.firstPoint);
        points.push(new THREE.Vector2(point.x, point.z));
      }
    }
    return points;
  }

  public getPointAtWorldOffset(
    simulationDistanceM: number,
    worldOffsetM: number,
    target = new THREE.Vector3()
  ): THREE.Vector3 {
    const progress = THREE.MathUtils.clamp(
      simulationDistanceM / this.simulationLengthM,
      0,
      1
    );
    const segment = this.segments.find((item) => progress <= item.endT) ??
      this.segments[this.segments.length - 1];
    const span = segment.endT - segment.startT;
    const segmentProgress = span
      ? THREE.MathUtils.clamp((progress - segment.startT) / span, 0, 1)
      : 0;
    const worldDistanceM =
      segment.startGeographicM + segmentProgress * segment.lengthM + worldOffsetM;
    return this.getPointAtGeographicDistance(worldDistanceM, target);
  }

  public getTangentAtWorldOffset(
    simulationDistanceM: number,
    worldOffsetM: number,
    target = new THREE.Vector3()
  ): THREE.Vector3 {
    const before = this.getPointAtWorldOffset(
      simulationDistanceM,
      worldOffsetM - 0.5,
      this.firstPoint
    );
    const after = this.getPointAtWorldOffset(
      simulationDistanceM,
      worldOffsetM + 0.5,
      this.secondPoint
    );
    return target.subVectors(after, before).normalize();
  }

  private getPointAtGeographicDistance(
    distanceM: number,
    target: THREE.Vector3
  ): THREE.Vector3 {
    const clampedDistance = THREE.MathUtils.clamp(distanceM, 0, this.geographicLengthM);
    const segment = this.segments.find(
      (item) => clampedDistance <= item.startGeographicM + item.lengthM
    ) ?? this.segments[this.segments.length - 1];
    const progress = segment.lengthM
      ? (clampedDistance - segment.startGeographicM) / segment.lengthM
      : 0;
    return segment.curve.getPointAt(progress, target);
  }
}

/**
 * Generates the vibrant Chattogram elevated corridor world:
 * - Extruded concrete straddle-beam viaduct & fluted Y-shaped piers
 * - Divided 6-lane boulevard below with black/white curbs & double-arm lamps
 * - Arched skylight stations with bilingual signage & animated PSDs
 * - Instanced pastel apartment towers, lush rain trees, coconut palms
 * - Rolling green hills with telecom towers & Karnaphuli River with cargo ships
 * - Animated CNG auto-rickshaws, city buses, and cars
 */
export function buildChattogramWorld(
  line: LineDef,
  maxAnisotropy = 4
): ChattogramWorld {
  const root = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];

  const legacyPoints = line.waypoints.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
  const legacyCurve = new THREE.CatmullRomCurve3(legacyPoints, false, 'catmullrom', 0.4);
  const totalLengthM = legacyCurve.getLength();
  const curve = new StationAlignedRouteCurve(line, totalLengthM);

  const concreteTex = createConcreteTexture(maxAnisotropy);
  const roadTex = createRoadAsphaltTexture(maxAnisotropy);
  const facadeTex = createBuildingFacadeTexture(false, maxAnisotropy);
  const facadeLitTex = createBuildingFacadeTexture(true, maxAnisotropy);
  const waterTex = createWaterTexture(maxAnisotropy);
  const grassTex = createTerrainGrassTexture(maxAnisotropy, 34, 34);
  const hillGrassTex = createTerrainGrassTexture(maxAnisotropy, 6, 4);
  disposables.push(concreteTex, roadTex, facadeTex, facadeLitTex, waterTex, grassTex, hillGrassTex);

  const concreteMat = new THREE.MeshStandardMaterial({
    map: concreteTex,
    color: 0xf4f2ec,
    roughness: 0.86,
    metalness: 0.04,
    envMapIntensity: 0.55,
  });
  const beamSideMat = new THREE.MeshStandardMaterial({
    color: 0xb7b1a4,
    roughness: 0.8,
    metalness: 0.08,
    envMapIntensity: 0.55,
  });
  const conductorRailMat = new THREE.MeshStandardMaterial({
    color: 0x353e44,
    roughness: 0.36,
    metalness: 0.78,
    envMapIntensity: 1.0,
  });
  const roadMat = new THREE.MeshStandardMaterial({
    map: roadTex,
    color: 0xe6e8e9,
    roughness: 0.9,
    metalness: 0.06,
    envMapIntensity: 0.45,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    side: THREE.DoubleSide,
  });
  const groundMat = new THREE.MeshStandardMaterial({
    map: grassTex,
    color: 0xe4e2d4,
    roughness: 0.98,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const hillMat = new THREE.MeshStandardMaterial({
    map: hillGrassTex,
    color: 0xd5d7c2,
    roughness: 0.98,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const sidewalkMat = new THREE.MeshStandardMaterial({
    color: 0xc2bdb2,
    roughness: 0.9,
    envMapIntensity: 0.4,
  });
  const buildingMat = new THREE.MeshStandardMaterial({
    map: facadeTex,
    color: 0xf5f4f0,
    roughness: 0.76,
    metalness: 0.08,
    envMapIntensity: 0.65,
  });
  const buildingLitMat = new THREE.MeshStandardMaterial({
    map: facadeLitTex,
    emissive: 0xffd27a,
    emissiveMap: facadeLitTex,
    emissiveIntensity: 0.0,
    color: 0xf5f3ee,
    roughness: 0.74,
    metalness: 0.1,
    envMapIntensity: 0.7,
    side: THREE.DoubleSide,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x73818a,
    roughness: 0.24,
    metalness: 0.88,
    envMapIntensity: 1.25,
  });
  const streetLightBulbs: THREE.MeshBasicMaterial[] = [];
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfff3cc });
  streetLightBulbs.push(bulbMat);

  disposables.push(
    concreteMat,
    beamSideMat,
    conductorRailMat,
    roadMat,
    groundMat,
    hillMat,
    sidewalkMat,
    buildingMat,
    buildingLitMat,
    steelMat,
    bulbMat
  );

  // 1. Base terrain spans the complete OSM route corridor; mapped water sits above it.
  const cityLonScale = 111_320 * Math.cos((22.35 * Math.PI) / 180);
  const cityPoints = line.mapRoute.map(([longitude, latitude]) => ({
    x: (longitude - 91.8) * cityLonScale,
    z: -(latitude - 22.35) * 111_320,
  }));
  const minCityX = Math.min(...cityPoints.map(({ x }) => x));
  const maxCityX = Math.max(...cityPoints.map(({ x }) => x));
  const minCityZ = Math.min(...cityPoints.map(({ z }) => z));
  const maxCityZ = Math.max(...cityPoints.map(({ z }) => z));
  const groundWidth = maxCityX - minCityX + 900;
  const groundDepth = maxCityZ - minCityZ + 900;
  const groundPlane = new THREE.Mesh(new THREE.PlaneGeometry(groundWidth, groundDepth), groundMat);
  disposables.push(groundPlane.geometry);
  groundPlane.rotation.x = -Math.PI / 2;
  groundPlane.position.set((minCityX + maxCityX) * 0.5, -1, (minCityZ + maxCityZ) * 0.5);
  groundPlane.receiveShadow = true;
  root.add(groundPlane);

  // 2. TWO-WAY DUAL PARALLEL Elevated Straddle-Beam Viaducts & Boulevard Below
  const segCount = Math.max(190, Math.ceil(curve.geographicLengthM / 5));
  const _p = new THREE.Vector3();
  const _t = new THREE.Vector3();
  const _right = new THREE.Vector3();
  const _up = new THREE.Vector3(0, 1, 0);

  const beamHalfW = 0.52;
  const beamTop = 0.0;
  const beamBot = -1.65;
  const walkwayWidth = 1.05;
  const walkwayOffset = TRACK_OFFSET + beamHalfW + walkwayWidth * 0.5 + 0.06;

  const beamRepeatLen = Math.max(60, Math.round(totalLengthM / 8));

  const buildParallelBeamGeometry = (offsetRight: number): THREE.BufferGeometry => {
    const pos: number[] = [];
    const uvs: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= segCount; i++) {
      const u = i / segCount;
      curve.getPointAt(u, _p);
      curve.getTangentAt(u, _t).normalize();
      _right.crossVectors(_t, _up).normalize();

      const cx = _p.x + _right.x * offsetRight;
      const cz = _p.z + _right.z * offsetRight;
      const lx = cx - _right.x * beamHalfW;
      const lz = cz - _right.z * beamHalfW;
      const rx = cx + _right.x * beamHalfW;
      const rz = cz + _right.z * beamHalfW;

      pos.push(
        lx, _p.y + beamTop, lz,
        rx, _p.y + beamTop, rz,
        rx, _p.y + beamBot, rz,
        lx, _p.y + beamBot, lz
      );
      uvs.push(
        0, u * beamRepeatLen,
        1, u * beamRepeatLen,
        1, u * beamRepeatLen,
        0, u * beamRepeatLen
      );

      if (i < segCount) {
        const b = i * 4;
        idx.push(b, b + 1, b + 5, b, b + 5, b + 4);
        idx.push(b + 1, b + 2, b + 6, b + 1, b + 6, b + 5);
        idx.push(b + 2, b + 3, b + 7, b + 2, b + 7, b + 6);
        idx.push(b + 3, b, b + 4, b + 3, b + 4, b + 7);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    disposables.push(geo);
    return geo;
  };

  // Outbound Beam (+right * TRACK_OFFSET -> station local x = -2.65)
  const outBeamMesh = new THREE.Mesh(buildParallelBeamGeometry(TRACK_OFFSET), concreteMat);
  outBeamMesh.receiveShadow = true;
  outBeamMesh.castShadow = true;
  root.add(outBeamMesh);

  // Inbound Beam (-right * TRACK_OFFSET -> station local x = +2.65)
  const inBeamMesh = new THREE.Mesh(buildParallelBeamGeometry(-TRACK_OFFSET), concreteMat);
  inBeamMesh.receiveShadow = true;
  inBeamMesh.castShadow = true;
  root.add(inBeamMesh);

  // Subtle side steel power/guide rails along both outer cheeks of the twin beams
  const railStripGeo = new THREE.BufferGeometry();
  const rPos: number[] = [];
  const rIdx: number[] = [];
  let rVert = 0;
  for (const trackOff of [TRACK_OFFSET, -TRACK_OFFSET]) {
    for (const side of [-1, 1]) {
      const baseV = rVert;
      const lateral = trackOff + side * (beamHalfW + 0.04);
      for (let i = 0; i <= segCount; i++) {
        const u = i / segCount;
        curve.getPointAt(u, _p);
        curve.getTangentAt(u, _t).normalize();
        _right.crossVectors(_t, _up).normalize();
        const x = _p.x + _right.x * lateral;
        const z = _p.z + _right.z * lateral;
        rPos.push(x, _p.y - 0.55, z, x, _p.y - 0.72, z);
        rVert += 2;
        if (i < segCount) {
          const b = baseV + i * 2;
          rIdx.push(b, b + 1, b + 3, b, b + 3, b + 2);
        }
      }
    }
  }
  railStripGeo.setAttribute('position', new THREE.Float32BufferAttribute(rPos, 3));
  railStripGeo.setIndex(rIdx);
  railStripGeo.computeVertexNormals();
  const railStripMat = new THREE.MeshStandardMaterial({
    color: 0x3b444b,
    roughness: 0.4,
    metalness: 0.75,
    side: THREE.DoubleSide,
  });
  const railStripMesh = new THREE.Mesh(railStripGeo, railStripMat);
  root.add(railStripMesh);
  disposables.push(railStripGeo, railStripMat);

  // Heavy Shared Concrete T-Pillars supporting BOTH parallel beams + median streetlamps
  const pierStemGeo = new THREE.BoxGeometry(2.15, 1, 1.85);
  const pierCapGeo = new THREE.BoxGeometry(7.2, 1.15, 2.05);
  const lampPoleGeo = new THREE.CylinderGeometry(0.08, 0.12, 6.2, 6);
  const lampArmGeo = new THREE.BoxGeometry(3.2, 0.1, 0.12);
  const lampHeadGeo = new THREE.BoxGeometry(0.55, 0.14, 0.28);
  const walkwayBracketGeo = new THREE.BoxGeometry(0.22, 1.72, 1.4);
  disposables.push(
    pierStemGeo,
    pierCapGeo,
    lampPoleGeo,
    lampArmGeo,
    lampHeadGeo,
    walkwayBracketGeo
  );

  const pierCount = Math.max(96, Math.round(curve.geographicLengthM / 25));
  const dummy = new THREE.Object3D();
  const pierInst = new THREE.InstancedMesh(pierStemGeo, concreteMat, pierCount);
  const capInst = new THREE.InstancedMesh(pierCapGeo, beamSideMat, pierCount);
  const lampInst = new THREE.InstancedMesh(lampPoleGeo, steelMat, pierCount);
  const lampArmInst = new THREE.InstancedMesh(lampArmGeo, steelMat, pierCount);
  const bulbInst = new THREE.InstancedMesh(lampHeadGeo, bulbMat, pierCount * 2);
  const walkwayBracketInst = new THREE.InstancedMesh(walkwayBracketGeo, steelMat, pierCount * 2);

  let bulbIdx = 0;
  for (let i = 0; i < pierCount; i++) {
    const u = (i + 0.5) / pierCount;
    curve.getPointAt(u, _p);
    curve.getTangentAt(u, _t).normalize();
    const angleY = Math.atan2(_t.x, _t.z);
    const stemH = Math.max(4, _p.y - 2.15);

    dummy.position.set(_p.x, stemH / 2, _p.z);
    dummy.rotation.set(0, angleY, 0);
    dummy.scale.set(1, stemH, 1);
    dummy.updateMatrix();
    pierInst.setMatrixAt(i, dummy.matrix);

    // Wide T-cap crosshead bridging BOTH parallel straddle beams
    dummy.position.set(_p.x, _p.y - 2.15, _p.z);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    capInst.setMatrixAt(i, dummy.matrix);

    _right.crossVectors(_t, _up).normalize();
    for (const side of [-1, 1]) {
      dummy.position.set(
        _p.x + _right.x * side * 3.48,
        _p.y - 0.78,
        _p.z + _right.z * side * 3.48
      );
      dummy.rotation.set(0, angleY, 0);
      dummy.updateMatrix();
      walkwayBracketInst.setMatrixAt(i * 2 + (side === 1 ? 0 : 1), dummy.matrix);
    }

    // Streetlamp along boulevard edge
    const side = i % 2 === 0 ? 1 : -1;
    const lx = _p.x + _right.x * (15.4 * side);
    const lz = _p.z + _right.z * (15.4 * side);

    dummy.position.set(lx, 3.1, lz);
    dummy.rotation.set(0, angleY, 0);
    dummy.updateMatrix();
    lampInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(lx - _right.x * (1.2 * side), 6.1, lz - _right.z * (1.2 * side));
    dummy.updateMatrix();
    lampArmInst.setMatrixAt(i, dummy.matrix);

    for (const bs of [-1, 1]) {
      dummy.position.set(
        lx - _right.x * (2.3 * side + bs * 0.01),
        6.0,
        lz - _right.z * (2.3 * side + bs * 0.01)
      );
      dummy.updateMatrix();
      bulbInst.setMatrixAt(bulbIdx++, dummy.matrix);
    }
  }
  pierInst.castShadow = false;
  pierInst.receiveShadow = true;
  pierInst.computeBoundingSphere();
  capInst.computeBoundingSphere();
  lampInst.computeBoundingSphere();
  lampArmInst.computeBoundingSphere();
  bulbInst.computeBoundingSphere();
  walkwayBracketInst.computeBoundingSphere();
  root.add(pierInst, capInst, lampInst, lampArmInst, bulbInst, walkwayBracketInst);

  const buildCorridorBoxGeometry = (
    lateralOffsets: readonly number[],
    centerY: number,
    width: number,
    height: number
  ): THREE.BufferGeometry => {
    const positions: number[] = [];
    const indices: number[] = [];
    for (const lateralOffset of lateralOffsets) {
      const firstVertex = positions.length / 3;
      for (let i = 0; i <= segCount; i++) {
        const u = i / segCount;
        curve.getPointAt(u, _p);
        curve.getTangentAt(u, _t).normalize();
        _right.crossVectors(_t, _up).normalize();

        const lateralA = lateralOffset - width * 0.5;
        const lateralB = lateralOffset + width * 0.5;
        const bottomY = _p.y + centerY - height * 0.5;
        const topY = _p.y + centerY + height * 0.5;
        positions.push(
          _p.x + _right.x * lateralA, bottomY, _p.z + _right.z * lateralA,
          _p.x + _right.x * lateralB, bottomY, _p.z + _right.z * lateralB,
          _p.x + _right.x * lateralB, topY, _p.z + _right.z * lateralB,
          _p.x + _right.x * lateralA, topY, _p.z + _right.z * lateralA
        );
      }

      for (let i = 0; i < segCount; i++) {
        const a = firstVertex + i * 4;
        const next = a + 4;
        for (let edge = 0; edge < 4; edge++) {
          const edgeNext = (edge + 1) % 4;
          const v0 = a + edge;
          const v1 = a + edgeNext;
          const v2 = next + edgeNext;
          const v3 = next + edge;
          indices.push(v0, v2, v1, v0, v3, v2);
        }
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    disposables.push(geometry);
    return geometry;
  };

  const walkwayOffsets = [-walkwayOffset, walkwayOffset];
  const walkwayDeckGeo = buildCorridorBoxGeometry(walkwayOffsets, 0.02, walkwayWidth, 0.12);
  const walkwayMat = new THREE.MeshStandardMaterial({
    color: 0xc2bdb2,
    roughness: 0.82,
    metalness: 0.04,
  });
  const walkwayDeck = new THREE.Mesh(walkwayDeckGeo, walkwayMat);
  walkwayDeck.receiveShadow = true;
  root.add(walkwayDeck);

  const railOffsets = walkwayOffsets.map((side) =>
    side + Math.sign(side) * (walkwayWidth * 0.5 - 0.055)
  );
  const lowerRailGeo = buildCorridorBoxGeometry(railOffsets, 0.63, 0.1, 0.09);
  const upperRailGeo = buildCorridorBoxGeometry(railOffsets, 1.08, 0.1, 0.09);
  const walkwayRailMat = new THREE.MeshStandardMaterial({
    color: 0x73818a,
    roughness: 0.28,
    metalness: 0.82,
  });
  const walkwayRails = new THREE.Group();
  const lowerRail = new THREE.Mesh(lowerRailGeo, walkwayRailMat);
  const upperRail = new THREE.Mesh(upperRailGeo, walkwayRailMat);
  lowerRail.castShadow = true;
  upperRail.castShadow = true;
  walkwayRails.add(lowerRail, upperRail);
  root.add(walkwayRails);
  disposables.push(walkwayMat, walkwayRailMat);

  const walkwayPostGeo = new THREE.BoxGeometry(0.1, 1.1, 0.1);
  const walkwayPostCount = Math.ceil(totalLengthM / 3.5);
  const walkwayPostInst = new THREE.InstancedMesh(
    walkwayPostGeo,
    walkwayRailMat,
    walkwayPostCount * 2
  );
  for (let i = 0; i < walkwayPostCount; i++) {
    const u = (i + 0.5) / walkwayPostCount;
    curve.getPointAt(u, _p);
    curve.getTangentAt(u, _t).normalize();
    _right.crossVectors(_t, _up).normalize();
    const angleY = Math.atan2(_t.x, _t.z);

    for (let sideIndex = 0; sideIndex < walkwayOffsets.length; sideIndex++) {
      const side = Math.sign(walkwayOffsets[sideIndex]);
      const lateral = walkwayOffset + walkwayWidth * 0.5 - 0.055;
      dummy.position.set(
        _p.x + _right.x * side * lateral,
        _p.y + 0.63,
        _p.z + _right.z * side * lateral
      );
      dummy.rotation.set(0, angleY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      walkwayPostInst.setMatrixAt(i * 2 + sideIndex, dummy.matrix);
    }
  }
  walkwayPostInst.castShadow = true;
  walkwayPostInst.computeBoundingSphere();
  root.add(walkwayPostInst);
  disposables.push(walkwayPostGeo);

  // Trackside speed marker posts outside both tracks (skip inside station canopies!)
  const stationPositions = line.stations.map((sDef) => curve.getPointAt(sDef.t));
  const markerCount = Math.max(120, Math.round(totalLengthM / 18));
  const markerPostGeo = new THREE.BoxGeometry(0.14, 1.45, 0.14);
  const markerCapGeo = new THREE.BoxGeometry(0.18, 0.42, 0.22);
  const markerPostMat = new THREE.MeshStandardMaterial({ color: 0xe6ecef, roughness: 0.5 });
  const markerCapMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(line.colorHex),
    roughness: 0.35,
    metalness: 0.2,
  });
  disposables.push(markerPostGeo, markerCapGeo, markerPostMat, markerCapMat);

  const markerPostInst = new THREE.InstancedMesh(markerPostGeo, markerPostMat, markerCount * 2);
  const markerCapInst = new THREE.InstancedMesh(markerCapGeo, markerCapMat, markerCount * 2);
  let mIdx = 0;
  for (let i = 0; i < markerCount; i++) {
    const u = (i + 0.5) / markerCount;
    curve.getPointAt(u, _p);
    let insideStation = false;
    for (const sc of stationPositions) {
      if (Math.hypot(_p.x - sc.x, _p.z - sc.z) < 42) {
        insideStation = true;
        break;
      }
    }
    if (insideStation) continue;
    curve.getTangentAt(u, _t).normalize();
    _right.crossVectors(_t, _up).normalize();
    const angleY = Math.atan2(_t.x, _t.z);

    for (const side of [-1, 1]) {
      const mx = _p.x + _right.x * walkwayOffset * side;
      const mz = _p.z + _right.z * walkwayOffset * side;
      dummy.position.set(mx, _p.y + 0.08 + 0.725, mz);
      dummy.rotation.set(0, angleY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      markerPostInst.setMatrixAt(mIdx, dummy.matrix);

      dummy.position.set(mx, _p.y + 0.08 + 1.45 + 0.21, mz);
      dummy.updateMatrix();
      markerCapInst.setMatrixAt(mIdx, dummy.matrix);
      mIdx++;
    }
  }
  markerPostInst.count = mIdx;
  markerCapInst.count = mIdx;
  markerPostInst.computeBoundingSphere();
  markerCapInst.computeBoundingSphere();
  root.add(markerPostInst, markerCapInst);

  // 3. Replacement station architecture. Gameplay positions and door offsets stay unchanged.
  const stationAssembly = buildStations({
    line,
    curve,
    totalLengthM,
    root,
    trackOffset: TRACK_OFFSET,
    outboundDoorZ: PSD_DOOR_Z,
    inboundDoorZ: INBOUND_PSD_DOOR_Z,
    concreteMaterial: concreteMat,
    maxAnisotropy,
  });
  const stations = stationAssembly.stations;
  const walkingNpcs: WalkingPlatformNpc[] = [];
  const waiterEntries: {
    stationIdx: number;
    matrix: THREE.Matrix4;
    shirt: number;
    pants: number;
    skin: number;
  }[] = [];
  const attireColors = [0x2a6f97, 0xd94848, 0x2d6a4f, 0xe9a13b, 0x6c4c9e, 0xeef3f5];
  const waitingSpotsP1: [number, number][] = [
    [-7.8, -41.0], [-6.9, -31.8], [-8.0, -25.4], [-7.0, -18.8],
    [-7.8, -12.6], [-6.9, -6.5], [-7.6, 0.2], [-6.8, 7.2],
  ];
  const waitingSpotsP2: [number, number][] = [
    [7.6, -38.5], [6.8, -28.0], [7.9, -18.5], [6.9, -9.2], [7.7, 2.5], [6.8, 8.0],
  ];
  const walkSpecs: { x: number; baseZ: number; range: number; speed: number; dir: 1 | -1 }[] = [
    { x: -6.4, baseZ: -32.0, range: 6.2, speed: 1.25, dir: 1 },
    { x: -8.3, baseZ: -17.5, range: 5.5, speed: 1.1, dir: -1 },
    { x: -6.3, baseZ: -3.5, range: 5.2, speed: 1.35, dir: 1 },
    { x: 6.4, baseZ: -29.0, range: 6.0, speed: 1.2, dir: 1 },
    { x: 8.2, baseZ: -13.0, range: 5.6, speed: 1.08, dir: -1 },
    { x: 6.5, baseZ: 1.0, range: 4.8, speed: 1.3, dir: -1 },
  ];

  stations.forEach((station, stationIdx) => {
    station.group.updateMatrixWorld(true);
    const stationMatrix = station.group.matrixWorld;
    const stationWaitSpots = [waitingSpotsP1, waitingSpotsP2];
    stationWaitSpots.forEach((spots, sideIndex) => {
      spots.forEach(([x, z], index) => {
        const rotation = new THREE.Quaternion().setFromEuler(
          new THREE.Euler(0, sideIndex === 0 ? Math.PI / 2 : -Math.PI / 2, 0)
        );
        const local = new THREE.Matrix4().compose(
          new THREE.Vector3(x, 0.72, z),
          rotation,
          new THREE.Vector3(1, 1, 1)
        );
        const shirtIndex = (index + sideIndex * 3 + station.def.name.length) % attireColors.length;
        waiterEntries.push({
          stationIdx,
          matrix: new THREE.Matrix4().multiplyMatrices(stationMatrix, local),
          shirt: attireColors[shirtIndex],
          pants: index % 2 === 0 ? 0x24303a : 0x3b352c,
          skin: 0xc68e67,
        });
      });
    });

    walkSpecs.forEach((spec, npcIdx) => {
      const figure = createCommuterFigure(
        attireColors[(npcIdx * 2 + station.def.name.length + 1) % attireColors.length],
        npcIdx % 2 === 0 ? 0x22303c : 0x3f362c
      );
      figure.root.position.set(spec.x, 0.72, spec.baseZ);
      figure.root.rotation.y = spec.dir === 1 ? 0 : Math.PI;
      station.npcGroup.add(figure.root);
      walkingNpcs.push({
        figure,
        stationIdx,
        npcIdx,
        x: spec.x,
        baseZ: spec.baseZ,
        range: spec.range,
        speed: spec.speed,
        phase: npcIdx * 1.7 + station.def.name.length * 0.4,
        dir: spec.dir,
      });
    });
  });

  const totalWaiters = waiterEntries.length;
  const waiterMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const waiterHairMat = new THREE.MeshLambertMaterial({ color: 0x1b1a1c });
  const wTorsoGeo = new THREE.CylinderGeometry(0.18, 0.168, 0.5, 8);
  wTorsoGeo.scale(1.15, 1.0, 0.72);
  wTorsoGeo.translate(0, 1.18, 0);
  const wArmGeo = new THREE.CapsuleGeometry(0.052, 0.36, 2, 5);
  const wArmL = wArmGeo.clone();
  wArmL.translate(-0.215, 1.14, 0);
  const wArmR = wArmGeo.clone();
  wArmR.translate(0.215, 1.14, 0);
  const wShirtGeo = mergeColoredParts([
    { geo: wTorsoGeo, color: 0xffffff },
    { geo: wArmL, color: 0xffffff },
    { geo: wArmR, color: 0xffffff },
  ]);
  const wWaistGeo = new THREE.CylinderGeometry(0.16, 0.155, 0.16, 8);
  wWaistGeo.scale(1.05, 1.0, 0.68);
  wWaistGeo.translate(0, 0.85, 0);
  const wLegBase = new THREE.CylinderGeometry(0.072, 0.056, 0.78, 6);
  const wLegL = wLegBase.clone();
  wLegL.translate(-0.098, 0.41, 0);
  const wLegR = wLegBase.clone();
  wLegR.translate(0.098, 0.41, 0);
  const wPantsGeo = mergeColoredParts([
    { geo: wWaistGeo, color: 0xffffff },
    { geo: wLegL, color: 0xffffff },
    { geo: wLegR, color: 0xffffff },
  ]);
  const wHeadGeo = new THREE.SphereGeometry(0.138, 7, 6);
  wHeadGeo.scale(0.95, 1.06, 0.98);
  wHeadGeo.translate(0, 1.63, 0);
  const wHairGeo = new THREE.SphereGeometry(0.145, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.56);
  wHairGeo.scale(0.97, 1.06, 1.0);
  wHairGeo.translate(0, 1.652, -0.012);
  const wShoeBox = new THREE.BoxGeometry(0.1, 0.08, 0.2);
  const wShoeL = wShoeBox.clone();
  wShoeL.translate(-0.098, 0.04, 0.045);
  const wShoeR = wShoeBox.clone();
  wShoeR.translate(0.098, 0.04, 0.045);
  const wHairShoeGeo = mergeColoredParts([
    { geo: wHairGeo, color: 0xffffff },
    { geo: wShoeL, color: 0xffffff },
    { geo: wShoeR, color: 0xffffff },
  ]);
  const waitShirtInst = new THREE.InstancedMesh(wShirtGeo, waiterMat, Math.max(1, totalWaiters));
  const waitPantsInst = new THREE.InstancedMesh(wPantsGeo, waiterMat, Math.max(1, totalWaiters));
  const waitHeadInst = new THREE.InstancedMesh(wHeadGeo, waiterMat, Math.max(1, totalWaiters));
  const waitHairShoeInst = new THREE.InstancedMesh(wHairShoeGeo, waiterHairMat, Math.max(1, totalWaiters));
  const _waitColor = new THREE.Color();
  waiterEntries.forEach((entry, index) => {
    waitShirtInst.setMatrixAt(index, entry.matrix);
    waitPantsInst.setMatrixAt(index, entry.matrix);
    waitHeadInst.setMatrixAt(index, entry.matrix);
    waitHairShoeInst.setMatrixAt(index, entry.matrix);
    waitShirtInst.setColorAt(index, _waitColor.setHex(entry.shirt));
    waitPantsInst.setColorAt(index, _waitColor.setHex(entry.pants));
    waitHeadInst.setColorAt(index, _waitColor.setHex(entry.skin));
  });
  for (const inst of [waitShirtInst, waitPantsInst, waitHeadInst, waitHairShoeInst]) {
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.count = totalWaiters;
    inst.computeBoundingSphere();
  }
  root.add(waitShirtInst, waitPantsInst, waitHeadInst, waitHairShoeInst);
  wTorsoGeo.dispose();
  wArmGeo.dispose();
  wArmL.dispose();
  wArmR.dispose();
  wWaistGeo.dispose();
  wLegBase.dispose();
  wLegL.dispose();
  wLegR.dispose();
  wHairGeo.dispose();
  wShoeBox.dispose();
  wShoeL.dispose();
  wShoeR.dispose();
  disposables.push(waiterMat, waiterHairMat, wShirtGeo, wPantsGeo, wHeadGeo, wHairShoeGeo);

  const boats: RiverBoat[] = [];
  buildingLitMat.vertexColors = true;
  const waterMat = new THREE.MeshStandardMaterial({
    map: waterTex,
    color: 0xffffff,
    roughness: 0.2,
    metalness: 0.22,
    side: THREE.DoubleSide,
  });
  disposables.push(waterMat);
  const osmCityRoot = new THREE.Group();
  root.add(osmCityRoot);
  const osmCity = createOsmCityStreamer(line, totalLengthM, osmCityRoot, {
    road: roadMat,
    sidewalk: sidewalkMat,
    water: waterMat,
    green: groundMat,
    facade: buildingLitMat,
    hill: hillMat,
  }, curve.getRoutePoints());

  // 10. Stylized Afternoon Clouds — ALL 48 puffs in 1 single InstancedMesh!
  const cloudsGroup = new THREE.Group();
  const cloudMat = new THREE.MeshBasicMaterial({
    color: 0xfffaf0,
    transparent: true,
    opacity: 0.85,
  });
  const cloudGeo = new THREE.SphereGeometry(22, 8, 6);
  disposables.push(cloudMat, cloudGeo);
  const cloudInst = new THREE.InstancedMesh(cloudGeo, cloudMat, 16 * 3);
  const _tmpDummy = new THREE.Object3D();
  let configuredCloudCount = 48;
  let cloudyWeather = false;
  let clIdx = 0;
  for (let i = 0; i < 16; i++) {
    const cx = (Math.random() - 0.5) * 1400;
    const cy = 145 + Math.random() * 55;
    const cz = (Math.random() - 0.5) * 2200;
    for (let b = 0; b < 3; b++) {
      const sc = (18 + b * 5) / 22;
      _tmpDummy.position.set(cx + (b - 1) * 20, cy + (b === 1 ? 6 : 0), cz + (Math.random() - 0.5) * 10);
      _tmpDummy.rotation.set(0, 0, 0);
      _tmpDummy.scale.set(1.4 * sc, 0.48 * sc, 0.85 * sc);
      _tmpDummy.updateMatrix();
      cloudInst.setMatrixAt(clIdx++, _tmpDummy.matrix);
    }
  }
  cloudInst.computeBoundingSphere();
  cloudsGroup.add(cloudInst);
  root.add(cloudsGroup);

  // 11. Monsoon Rain Particle Streak Field (toggled in Rain weather)
  const rainCount = 420;
  const rainPositions = new Float32Array(rainCount * 6);
  for (let i = 0; i < rainCount; i++) {
    const rx = (Math.random() - 0.5) * 70;
    const ry = Math.random() * 40;
    const rz = (Math.random() - 0.5) * 70;
    rainPositions[i * 6] = rx;
    rainPositions[i * 6 + 1] = ry;
    rainPositions[i * 6 + 2] = rz;
    rainPositions[i * 6 + 3] = rx - 0.25;
    rainPositions[i * 6 + 4] = ry - 2.4;
    rainPositions[i * 6 + 5] = rz;
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
  const rainMat = new THREE.LineBasicMaterial({
    color: 0xd0ebf5,
    transparent: true,
    opacity: 0.55,
  });
  const rainLines = new THREE.LineSegments(rainGeo, rainMat);
  rainLines.visible = false;
  root.add(rainLines);
  disposables.push(rainGeo, rainMat);

  const setDoorProgressForStation = (stationIdx: number, progress: number) => {
    const st = stations[stationIdx];
    if (!st) return;
    const halfLeaf = DOOR_OPENING_WIDTH * 0.25;
    const slide = progress * (DOOR_OPENING_WIDTH * 0.52);
    for (const d of st.psdDoors) {
      d.left.position.z = d.closedOffset - halfLeaf - slide;
      d.right.position.z = d.closedOffset + halfLeaf + slide;
    }
  };

  const setInboundDoorProgressForStation = (stationIdx: number, progress: number) => {
    const st = stations[stationIdx];
    if (!st) return;
    const halfLeaf = DOOR_OPENING_WIDTH * 0.25;
    const slide = progress * (DOOR_OPENING_WIDTH * 0.52);
    for (const d of st.inboundPsdDoors) {
      d.left.position.z = d.closedOffset - halfLeaf - slide;
      d.right.position.z = d.closedOffset + halfLeaf + slide;
    }
  };

  const setStopMarkersVisible = (visible: boolean) => {
    for (const st of stations) {
      st.stopMarker.visible = visible;
    }
  };

  const setNightMode = (isNight: boolean) => {
    buildingLitMat.emissiveIntensity = isNight ? 0.92 : 0.0;
    bulbMat.color.setHex(isNight ? 0xffe9a8 : 0xeef2f3);
  };

  let lowGraphics = false;
  let wetWeather = false;
  const setWetness = (isWet: boolean) => {
    wetWeather = isWet;
    roadMat.roughness = isWet ? (lowGraphics ? 0.72 : 0.38) : 0.9;
    roadMat.metalness = isWet ? (lowGraphics ? 0.08 : 0.12) : 0.06;
    roadMat.envMapIntensity = isWet ? (lowGraphics ? 0.55 : 1.05) : 0.45;
  };

  const setCloudiness = (cloudy: boolean) => {
    cloudyWeather = cloudy;
    cloudMat.opacity = cloudy ? 0.62 : 0.82;
    cloudInst.count = Math.max(
      3,
      Math.min(48, Math.round(configuredCloudCount * (cloudy ? 1 : 0.72)))
    );
  };

  let maxNpcDistSq = 190 * 190;
  let maxPsdDistSq = 210 * 210;
  let maxNpcsPerStation = 6;
  const setGraphicsConfig = (cfg: WorldGraphicsConfig) => {
    configuredCloudCount = Math.max(3, Math.min(48, cfg.cloudCount));
    cloudInst.count = Math.max(
      3,
      Math.min(48, Math.round(configuredCloudCount * (cloudyWeather ? 1 : 0.72)))
    );
    const waiterCount = Math.max(0, Math.min(totalWaiters, Math.round(totalWaiters * cfg.commuterScale)));
    waitShirtInst.count = waiterCount;
    waitPantsInst.count = waiterCount;
    waitHeadInst.count = waiterCount;
    waitHairShoeInst.count = waiterCount;
    // Simplify secondary station props on Low graphics
    const isLow = cfg.commuterScale <= 0.5;
    lowGraphics = isLow;
    setWetness(wetWeather);
    rainGeo.setDrawRange(0, (isLow ? Math.floor(rainCount * 0.32) : rainCount) * 2);
    osmCity.setLowQuality(isLow);
    osmCity.setDensity(cfg.cityDensity);
    stationAssembly.setLowQuality(isLow);
    maxNpcDistSq = cfg.maxNpcDist * cfg.maxNpcDist;
    maxPsdDistSq = cfg.maxPsdDist * cfg.maxPsdDist;
    maxNpcsPerStation = cfg.maxNpcsPerStation;
  };

  const updateWorld = (
    dt: number,
    elapsed: number,
    isRaining: boolean,
    rainCenter: THREE.Vector3,
    cameraPos?: THREE.Vector3,
    trackDistanceM = 0
  ) => {
    osmCity.requestAt(trackDistanceM);
    osmCity.update(dt, rainCenter);
    // Scroll water ripples smoothly
    waterTex.offset.y = (elapsed * 0.025) % 1;

    // Gentle cloud drift
    cloudsGroup.position.x = Math.sin(elapsed * 0.015) * 35;

    // Distance-cull moving PSD doors & walking NPCs far from camera
    const refPos = cameraPos ?? rainCenter;
    for (let si = 0; si < stations.length; si++) {
      const st = stations[si];
      const dx = st.worldPos.x - refPos.x;
      const dz = st.worldPos.z - refPos.z;
      const distSq = dx * dx + dz * dz;
      st.psdGroup.visible = distSq <= maxPsdDistSq;
      st.npcGroup.visible = distSq <= maxNpcDistSq;
    }

    // Animate walking NPCs ONLY for visible nearby stations & within graphics budget
    for (let i = 0; i < walkingNpcs.length; i++) {
      const npc = walkingNpcs[i];
      const st = stations[npc.stationIdx];
      const show = st.npcGroup.visible && npc.npcIdx < maxNpcsPerStation;
      npc.figure.root.visible = show;
      if (!show) continue;

      let z = npc.figure.root.position.z + npc.dir * npc.speed * dt;
      if (z > npc.baseZ + npc.range) {
        z = npc.baseZ + npc.range;
        npc.dir = -1;
      } else if (z < npc.baseZ - npc.range) {
        z = npc.baseZ - npc.range;
        npc.dir = 1;
      }
      npc.figure.root.position.z = z;
      npc.figure.root.rotation.y = npc.dir === 1 ? 0 : Math.PI;
      npc.phase += dt * 6.8;
      const swing = Math.sin(npc.phase) * 0.36;
      npc.figure.leftLeg.rotation.x = swing;
      npc.figure.rightLeg.rotation.x = -swing;
      npc.figure.leftArm.rotation.x = -swing * 0.65;
      npc.figure.rightArm.rotation.x = swing * 0.65;
      npc.figure.body.position.y = Math.abs(Math.sin(npc.phase)) * 0.035;
    }

    // Monsoon rain streaks around active train position
    rainLines.visible = isRaining;
    if (isRaining) {
      rainLines.position.set(rainCenter.x, 0, rainCenter.z);
      const attr = rainGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < rainCount; i++) {
        let yTop = attr.getY(i * 2) - 42 * dt;
        if (yTop < 0) yTop += 38;
        attr.setY(i * 2, yTop);
        attr.setY(i * 2 + 1, yTop - 2.4);
      }
      attr.needsUpdate = true;
    }
  };

  const dispose = () => {
    osmCity.dispose();
    stationAssembly.dispose();
    for (const d of disposables) {
      d.dispose();
    }
  };

  return {
    root,
    curve,
    totalLengthM,
    stations,
    boats,
    buildingMat,
    buildingLitMat,
    streetLightBulbs,
    rainLines,
    waterTexture: waterTex,
    cloudsGroup,
    setDoorProgressForStation,
    setInboundDoorProgressForStation,
    setStopMarkersVisible,
    setNightMode,
    setWetness,
    setCloudiness,
    setGraphicsConfig,
    getMapFeaturesNear: osmCity.getMapFeaturesNear,
    updateWorld,
    dispose,
  };
}
