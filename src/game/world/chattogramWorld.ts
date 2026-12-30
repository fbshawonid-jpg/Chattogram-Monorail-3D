import * as THREE from 'three';
import type { LineDef, StationDef } from '../systems/types';
import { mergeColoredParts, mergeStaticGroup } from '../utils/mergeStatic';
import {
  createBuildingFacadeTexture,
  createCanopyPanelTexture,
  createConcourseFasciaTexture,
  createConcreteTexture,
  createLedArrivalBoardTexture,
  createLouverWallTexture,
  createPlatformSignTexture,
  createPlatformTileTexture,
  createRoadAsphaltTexture,
  createStationSignTexture,
  createTerrainGrassTexture,
  createWaterTexture,
  createWayOutSignTexture,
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

export interface StationInstance {
  def: StationDef;
  distanceM: number;
  worldPos: THREE.Vector3;
  group: THREE.Group;
  psdGroup: THREE.Group;
  npcGroup: THREE.Group;
  psdDoors: { left: THREE.Group; right: THREE.Group; closedOffset: number }[];
  inboundPsdDoors: { left: THREE.Group; right: THREE.Group; closedOffset: number }[];
  stopMarker: THREE.Mesh;
}

export interface TrafficVehicle {
  group: THREE.Group;
  t: number;
  speedT: number;
  laneOffsetX: number;
  direction: 1 | -1;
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
}

export interface ChattogramWorld {
  root: THREE.Group;
  curve: THREE.CatmullRomCurve3;
  totalLengthM: number;
  stations: StationInstance[];
  traffic: TrafficVehicle[];
  boats: RiverBoat[];
  buildingMat: THREE.MeshStandardMaterial;
  buildingLitMat: THREE.MeshStandardMaterial;
  streetLightBulbs: THREE.MeshBasicMaterial[];
  rainLines: THREE.LineSegments;
  waterMesh: THREE.Mesh;
  waterTexture: THREE.CanvasTexture;
  cloudsGroup: THREE.Group;
  setDoorProgressForStation: (stationIdx: number, progress: number) => void;
  setInboundDoorProgressForStation: (stationIdx: number, progress: number) => void;
  setStopMarkersVisible: (visible: boolean) => void;
  setNightMode: (isNight: boolean) => void;
  setGraphicsConfig: (cfg: WorldGraphicsConfig) => void;
  updateWorld: (
    dt: number,
    elapsed: number,
    isRaining: boolean,
    rainCenter: THREE.Vector3,
    cameraPos?: THREE.Vector3
  ) => void;
  dispose: () => void;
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

  const points = line.waypoints.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
  const curve = new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.4);
  const totalLengthM = curve.getLength();

  const concreteTex = createConcreteTexture(maxAnisotropy);
  const roadTex = createRoadAsphaltTexture(maxAnisotropy);
  const facadeTex = createBuildingFacadeTexture(false, maxAnisotropy);
  const facadeLitTex = createBuildingFacadeTexture(true, maxAnisotropy);
  const platformTex = createPlatformTileTexture(maxAnisotropy);
  const waterTex = createWaterTexture(maxAnisotropy);
  const grassTex = createTerrainGrassTexture(maxAnisotropy, 34, 34);
  const hillGrassTex = createTerrainGrassTexture(maxAnisotropy, 6, 4);
  const canopyTex = createCanopyPanelTexture(maxAnisotropy);
  disposables.push(concreteTex, roadTex, facadeTex, facadeLitTex, platformTex, waterTex, grassTex, hillGrassTex, canopyTex);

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
  });
  const groundMat = new THREE.MeshLambertMaterial({
    map: grassTex,
    color: 0xd6e2cd,
  });
  const hillMat = new THREE.MeshLambertMaterial({
    map: hillGrassTex,
    color: 0xbcd1ae,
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
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x73818a,
    roughness: 0.24,
    metalness: 0.88,
    envMapIntensity: 1.25,
  });
  const canopyMat = new THREE.MeshStandardMaterial({
    map: canopyTex,
    color: 0xd0d6da,
    roughness: 0.44,
    metalness: 0.45,
    side: THREE.DoubleSide,
    envMapIntensity: 0.85,
  });
  const skylightMat = new THREE.MeshStandardMaterial({
    color: 0xb7e4f2,
    roughness: 0.1,
    metalness: 0.24,
    transparent: true,
    opacity: 0.48,
    side: THREE.DoubleSide,
    depthWrite: false,
    envMapIntensity: 1.15,
  });
  const psdGlassMat = new THREE.MeshStandardMaterial({
    color: 0x89cbe0,
    roughness: 0.08,
    metalness: 0.25,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
    envMapIntensity: 1.15,
  });
  const tactileYellowMat = new THREE.MeshStandardMaterial({
    color: 0xe3a80a,
    roughness: 0.72,
    metalness: 0.05,
  });
  const platformMat = new THREE.MeshStandardMaterial({
    map: platformTex,
    color: 0xf2f2ef,
    roughness: 0.5,
    metalness: 0.08,
    envMapIntensity: 0.75,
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
    canopyMat,
    skylightMat,
    psdGlassMat,
    tactileYellowMat,
    platformMat,
    bulbMat
  );

  // 1. Solid City Ground Plane (strictly y = 0, ending cleanly at carved Karnaphuli embankment x = 118)
  const RIVER_BANK_X = 118;
  const groundWidth = 2718; // spans x in [-2600, +118]
  const groundPlane = new THREE.Mesh(new THREE.PlaneGeometry(groundWidth, 5200), groundMat);
  groundPlane.rotation.x = -Math.PI / 2;
  groundPlane.position.set(RIVER_BANK_X - groundWidth * 0.5, 0, 0);
  groundPlane.receiveShadow = true;
  root.add(groundPlane);

  // Far eastern shoreline bank beyond the river channel (x >= 758) so the horizon stays grounded
  const farBankPlane = new THREE.Mesh(new THREE.PlaneGeometry(1800, 5200), groundMat);
  farBankPlane.rotation.x = -Math.PI / 2;
  farBankPlane.position.set(1658, 0, 0);
  root.add(farBankPlane);

  // Concrete riverfront embankment retaining wall along x = 118
  const embankmentWall = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 1.5, 2800),
    concreteMat
  );
  embankmentWall.position.set(RIVER_BANK_X - 0.8, -0.32, -620);
  root.add(embankmentWall);

  // 2. TWO-WAY DUAL PARALLEL Elevated Straddle-Beam Viaducts & Boulevard Below
  const segCount = 190;
  const _p = new THREE.Vector3();
  const _t = new THREE.Vector3();
  const _right = new THREE.Vector3();
  const _up = new THREE.Vector3(0, 1, 0);

  const beamHalfW = 0.52;
  const beamTop = 0.0;
  const beamBot = -1.65;
  const roadHalfW = 16.5;
  const walkwayWidth = 1.05;
  const walkwayOffset = TRACK_OFFSET + beamHalfW + walkwayWidth * 0.5 + 0.06;

  const beamRepeatLen = Math.max(60, Math.round(totalLengthM / 8));
  const roadRepeatLen = Math.max(60, Math.round(totalLengthM / 18));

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

  // Road ribbon directly below the dual elevated tracks at y = 0.08
  const roadPositions: number[] = [];
  const roadUvs: number[] = [];
  const roadIndices: number[] = [];
  for (let i = 0; i <= segCount; i++) {
    const u = i / segCount;
    curve.getPointAt(u, _p);
    curve.getTangentAt(u, _t).normalize();
    _right.crossVectors(_t, _up).normalize();
    const rlx = _p.x - _right.x * roadHalfW;
    const rlz = _p.z - _right.z * roadHalfW;
    const rrx = _p.x + _right.x * roadHalfW;
    const rrz = _p.z + _right.z * roadHalfW;
    roadPositions.push(rlx, 0.08, rlz, rrx, 0.08, rrz);
    roadUvs.push(0, u * roadRepeatLen, 1, u * roadRepeatLen);
    if (i < segCount) {
      const r = i * 2;
      roadIndices.push(r, r + 1, r + 3, r, r + 3, r + 2);
    }
  }
  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadPositions, 3));
  roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUvs, 2));
  roadGeo.setIndex(roadIndices);
  roadGeo.computeVertexNormals();
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  root.add(roadMesh);
  disposables.push(roadGeo);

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

  const pierCount = Math.max(96, Math.round(totalLengthM / 20));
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

  // 3. Two-Way Arched Steel-Truss Skylight Stations (matching BOTH reference images!)
  const stations: StationInstance[] = [];
  const stationLen = 64;
  const stationZMin = -50;
  const stationZMax = 14;
  const stationZCenter = (stationZMin + stationZMax) * 0.5; // -18
  const platInnerX = 4.45; // Center bay [-4.45, +4.45] holds BOTH tracks (-2.65 & +2.65)!
  const platWidth = 5.8;   // Wide tiled side platforms: [-10.25..-4.45] & [+4.45..+10.25]
  const platOuterX = platInnerX + platWidth; // 10.25
  const deckTopY = 0.72;

  const trussWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xe6ecef,
    roughness: 0.34,
    metalness: 0.48,
    envMapIntensity: 0.95,
  });
  const stainlessMat = new THREE.MeshStandardMaterial({
    color: 0xbac4ca,
    roughness: 0.24,
    metalness: 0.85,
    envMapIntensity: 1.25,
  });
  const psdFrameMat = new THREE.MeshStandardMaterial({
    color: 0x3b444c,
    roughness: 0.3,
    metalness: 0.78,
    envMapIntensity: 1.1,
  });
  const psdTrimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(line.colorHex),
    roughness: 0.36,
    metalness: 0.28,
  });
  const ledStripWhiteMat = new THREE.MeshBasicMaterial({ color: 0xf7fcff });
  const safetyGlassMat = new THREE.MeshStandardMaterial({
    color: 0x8fd6e8,
    transparent: true,
    opacity: 0.36,
    roughness: 0.1,
    metalness: 0.12,
  });
  const liftGlassMat = new THREE.MeshStandardMaterial({
    color: 0x73c5da,
    transparent: true,
    opacity: 0.42,
    roughness: 0.08,
    metalness: 0.2,
    envMapIntensity: 1.15,
  });
  const stairTreadMat = new THREE.MeshStandardMaterial({
    color: 0x39434b,
    roughness: 0.72,
    metalness: 0.28,
  });
  const concourseWallMat = new THREE.MeshStandardMaterial({
    color: 0xefefe9,
    roughness: 0.78,
    metalness: 0.04,
  });
  const louverTex = createLouverWallTexture(maxAnisotropy);
  const louverMat = new THREE.MeshStandardMaterial({
    map: louverTex,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
    roughness: 0.48,
    metalness: 0.45,
  });
  const benchWoodMat = new THREE.MeshStandardMaterial({
    color: 0x5c6870,
    roughness: 0.55,
    metalness: 0.15,
  });
  const binSlotMat = new THREE.MeshStandardMaterial({
    color: 0x1e252a,
    roughness: 0.65,
    metalness: 0.3,
  });
  const liftSignCanvas = document.createElement('canvas');
  liftSignCanvas.width = 256;
  liftSignCanvas.height = 96;
  const lctx = liftSignCanvas.getContext('2d')!;
  lctx.fillStyle = line.colorHex;
  lctx.fillRect(0, 0, 256, 96);
  lctx.strokeStyle = '#ffffff';
  lctx.lineWidth = 4;
  lctx.strokeRect(5, 5, 246, 86);
  lctx.fillStyle = '#ffffff';
  lctx.font = 'bold 34px sans-serif';
  lctx.textAlign = 'center';
  lctx.textBaseline = 'middle';
  lctx.fillText('LIFT · লিফট', 128, 49);
  const liftSignTex = new THREE.CanvasTexture(liftSignCanvas);
  liftSignTex.colorSpace = THREE.SRGBColorSpace;
  const liftSignMat = new THREE.MeshBasicMaterial({ map: liftSignTex });
  const wayOutTex = createWayOutSignTexture(maxAnisotropy);
  const wayOutMat = new THREE.MeshBasicMaterial({ map: wayOutTex });

  disposables.push(
    trussWhiteMat,
    stainlessMat,
    psdFrameMat,
    psdTrimMat,
    ledStripWhiteMat,
    safetyGlassMat,
    liftGlassMat,
    stairTreadMat,
    concourseWallMat,
    louverTex,
    louverMat,
    benchWoodMat,
    binSlotMat,
    liftSignTex,
    liftSignMat,
    wayOutTex,
    wayOutMat
  );

  const walkingNpcs: WalkingPlatformNpc[] = [];

  // Arched elliptical steel-truss canopy parameters (high & spacious over BOTH platforms & BOTH tracks!)
  const archRadius = 11.15;
  const archScaleY = 0.56;
  const archBaseY = 4.35;
  const psdHalfHeight = 1.24; // Waist-high half-height PSD matching reference image 1!
  const psdMidY = deckTopY + psdHalfHeight * 0.5;
  const doorHalfOpen = DOOR_OPENING_WIDTH * 0.5;
  const leafW = doorHalfOpen;

  const sharedArchChordGeo = new THREE.TorusGeometry(archRadius, 0.14, 7, 24, Math.PI);
  const sharedArchTopChordGeo = new THREE.TorusGeometry(archRadius + 0.55, 0.12, 7, 24, Math.PI);
  const sharedUnitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  const sharedStanchionGeo = new THREE.BoxGeometry(0.085, 1.16, 0.085);
  const sharedTreadGeo = new THREE.BoxGeometry(1.92, 0.08, 0.42);
  const sharedLiftSignGeo = new THREE.PlaneGeometry(1.9, 0.72);
  const sharedLiftIndMat = new THREE.MeshBasicMaterial({ color: 0x38f2c2 });
  const sharedStopMarkerGeo = new THREE.BoxGeometry(3.4, 0.14, 3.0);
  const sharedStopMarkerMat = new THREE.MeshBasicMaterial({
    color: 0x26e0cf,
    transparent: true,
    opacity: 0.65,
  });
  // Half-height PSD leaf geometries (waist-high stainless base + clear glass + slim top rail)
  const sharedPsdLeafGlassGeo = new THREE.BoxGeometry(0.05, psdHalfHeight - 0.52, leafW - 0.12);
  const sharedPsdLeafBaseGeo = new THREE.BoxGeometry(0.11, 0.42, leafW);
  const sharedPsdLeafTopGeo = new THREE.BoxGeometry(0.11, 0.09, leafW);
  const sharedPsdLeafStileGeo = new THREE.BoxGeometry(0.1, psdHalfHeight, 0.07);
  const sharedPsdLeafStripeGeo = new THREE.BoxGeometry(0.12, 0.06, leafW - 0.08);
  disposables.push(
    sharedArchChordGeo,
    sharedArchTopChordGeo,
    sharedUnitBoxGeo,
    sharedStanchionGeo,
    sharedTreadGeo,
    sharedLiftSignGeo,
    sharedLiftIndMat,
    sharedStopMarkerGeo,
    sharedStopMarkerMat,
    sharedPsdLeafGlassGeo,
    sharedPsdLeafBaseGeo,
    sharedPsdLeafTopGeo,
    sharedPsdLeafStileGeo,
    sharedPsdLeafStripeGeo
  );

  // World-level InstancedMesh matrix collectors for ALL stations
  const stArchLowMatrices: THREE.Matrix4[] = [];
  const stArchTopMatrices: THREE.Matrix4[] = [];
  const stTrussWebMatrices: THREE.Matrix4[] = [];
  const stLedStripMatrices: THREE.Matrix4[] = [];
  const stColMatrices: THREE.Matrix4[] = [];
  const stCanopyPostMatrices: THREE.Matrix4[] = [];
  const stRailGlassMatrices: THREE.Matrix4[] = [];
  const stRailTopMatrices: THREE.Matrix4[] = [];
  const stRailShoeMatrices: THREE.Matrix4[] = [];
  const stPostMatrices: THREE.Matrix4[] = [];
  const stTreadMatrices: THREE.Matrix4[] = [];
  const stPsdGlassMatrices: THREE.Matrix4[] = [];
  const stPsdStainlessMatrices: THREE.Matrix4[] = [];
  const stPsdFrameMatrices: THREE.Matrix4[] = [];
  const stLouverMatrices: THREE.Matrix4[] = [];
  const stBenchTopMatrices: THREE.Matrix4[] = [];
  const stBenchLegMatrices: THREE.Matrix4[] = [];
  const stBinBodyMatrices: THREE.Matrix4[] = [];
  const stBinLidMatrices: THREE.Matrix4[] = [];
  const waiterEntries: { stationIdx: number; slotInStation: number; matrix: THREE.Matrix4; shirt: number; pants: number; skin: number }[] = [];

  const _mLocal = new THREE.Matrix4();
  const _mStation = new THREE.Matrix4();
  const _mStair = new THREE.Matrix4();
  const _mSeg = new THREE.Matrix4();
  const _tmpDummy = new THREE.Object3D();
  const _tmpQ = new THREE.Quaternion();
  const _tmpE = new THREE.Euler();
  const _tmpPos = new THREE.Vector3();
  const _tmpScale = new THREE.Vector3();
  const _tmpColor = new THREE.Color();
  const pushWorldMatrix = (
    list: THREE.Matrix4[],
    parentM: THREE.Matrix4,
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    rz: number,
    sx = 1,
    sy = 1,
    sz = 1
  ) => {
    _tmpE.set(rx, ry, rz);
    _tmpQ.setFromEuler(_tmpE);
    _tmpPos.set(x, y, z);
    _tmpScale.set(sx, sy, sz);
    _mLocal.compose(_tmpPos, _tmpQ, _tmpScale);
    list.push(new THREE.Matrix4().multiplyMatrices(parentM, _mLocal));
  };

  /** Reusable station builder: produces identical elevated Chattogram architecture for every station */
  const buildStationAssembly = (si: number) => {
    const sDef = line.stations[si];
    const pos = curve.getPointAt(sDef.t);
    const tan = curve.getTangentAt(sDef.t).normalize();
    const yaw = Math.atan2(tan.x, tan.z);

    const g = new THREE.Group();
    g.position.copy(pos);
    g.rotation.y = yaw;
    g.updateMatrix();
    _mStation.copy(g.matrix);

    // 1. TWO full-length wide side platforms flanking BOTH parallel tracks!
    const deckGeo = new THREE.BoxGeometry(platWidth, 0.72, stationLen);
    disposables.push(deckGeo);
    const deck1 = new THREE.Mesh(deckGeo, platformMat); // Platform 1 (Outbound, -X)
    deck1.position.set(-(platInnerX + platWidth * 0.5), 0.36, stationZCenter);
    deck1.receiveShadow = true;
    g.add(deck1);

    const deck2 = new THREE.Mesh(deckGeo, platformMat); // Platform 2 (Inbound, +X)
    deck2.position.set(platInnerX + platWidth * 0.5, 0.36, stationZCenter);
    deck2.receiveShadow = true;
    g.add(deck2);

    // 2. Bright yellow tactile paving strips along BOTH platform edges
    const tactileGeo = new THREE.BoxGeometry(0.55, 0.03, stationLen - 1.2);
    disposables.push(tactileGeo);
    for (const side of [-1, 1] as const) {
      const tac = new THREE.Mesh(tactileGeo, tactileYellowMat);
      tac.position.set(side * (platInnerX + 0.58), deckTopY + 0.015, stationZCenter);
      g.add(tac);
    }

    // 3. Elevated white concrete concourse deck, T-shaped piers over road & end wall signs (Image 3)
    const concourseGeo = new THREE.BoxGeometry(platOuterX * 2 + 0.4, 2.5, stationLen - 4);
    disposables.push(concourseGeo);
    const concourse = new THREE.Mesh(concourseGeo, concourseWallMat);
    concourse.position.set(0, -1.65, stationZCenter);
    g.add(concourse);

    // Crisp white concrete end parapet walls flanking the open beam bay (outside track clearance!)
    const endWallW = platWidth + 0.35;
    const endWallGeo = new THREE.BoxGeometry(endWallW, 2.55, 0.45);
    const utilDoorGeo = new THREE.BoxGeometry(1.6, 1.85, 0.08);
    disposables.push(endWallGeo, utilDoorGeo);
    for (const side of [-1, 1] as const) {
      const endWallF = new THREE.Mesh(endWallGeo, concourseWallMat);
      endWallF.position.set(side * (platInnerX + platWidth * 0.5), -1.6, stationZMax - 1.85);
      g.add(endWallF);
      const endWallB = new THREE.Mesh(endWallGeo, concourseWallMat);
      endWallB.position.set(side * (platInnerX + platWidth * 0.5), -1.6, stationZMin + 1.85);
      g.add(endWallB);
      // Recessed grey utility service door panel on outer platform end wall (Image 2 & 3)
      const uDoor = new THREE.Mesh(utilDoorGeo, psdFrameMat);
      uDoor.position.set(side * (platInnerX + platWidth * 0.58), deckTopY + 0.92, stationZMax - 0.6);
      g.add(uDoor);
    }

    const fasciaTex = createConcourseFasciaTexture(sDef.name, sDef.bangla, maxAnisotropy);
    const fasciaMat = new THREE.MeshBasicMaterial({ map: fasciaTex });
    const fasciaGeo = new THREE.PlaneGeometry(platWidth * 1.15, 1.85);
    const sideFasciaGeo = new THREE.PlaneGeometry(11.6, 2.1);
    disposables.push(fasciaTex, fasciaMat, fasciaGeo, sideFasciaGeo);
    // White end wall signs facing outward on Platform 1 & 2 ends (station's own Bangla + English name!)
    const fasciaFront = new THREE.Mesh(fasciaGeo, fasciaMat);
    fasciaFront.position.set(-(platInnerX + platWidth * 0.5), -1.5, stationZMax - 1.58);
    g.add(fasciaFront);
    const fasciaBack = new THREE.Mesh(fasciaGeo, fasciaMat);
    fasciaBack.position.set(platInnerX + platWidth * 0.5, -1.5, stationZMin + 1.58);
    fasciaBack.rotation.y = Math.PI;
    g.add(fasciaBack);
    const fasciaSide = new THREE.Mesh(sideFasciaGeo, fasciaMat);
    fasciaSide.position.set(-platOuterX - 0.28, -1.5, stationZCenter);
    fasciaSide.rotation.y = -Math.PI / 2;
    g.add(fasciaSide);

    // Grounded T-shaped concrete piers spanning beneath BOTH parallel tracks + side columns
    for (const pz of [-42, -26, -10, 6]) {
      // Central T-pier shaft in road median
      pushWorldMatrix(stColMatrices, _mStation, 0, -pos.y * 0.5 - 1.45, pz, 0, 0, 0, 1.75, Math.max(1, pos.y - 2.9), 1.55);
      // Wide T-pier crosshead cap spanning under both parallel beams
      pushWorldMatrix(stColMatrices, _mStation, 0, -2.9, pz, 0, 0, 0, 19.6, 1.15, 1.7);
      for (const px of [-8.8, 8.8]) {
        pushWorldMatrix(stColMatrices, _mStation, px, -pos.y * 0.5 - 0.7, pz, 0, 0, 0, 1.2, Math.max(1, pos.y - 1.4), 1.2);
      }
    }

    // 4. Exterior roof canopy vertical structural columns flanking BOTH side platforms
    for (const pz of [-48, -36, -24, -12, 0, 12]) {
      for (const sx of [-1, 1]) {
        pushWorldMatrix(
          stCanopyPostMatrices,
          _mStation,
          sx * (platOuterX - 0.25),
          deckTopY + (archBaseY - deckTopY) * 0.5,
          pz,
          0,
          0,
          0,
          0.32,
          archBaseY - deckTopY + 0.35,
          0.32
        );
      }
    }

    // 5. Exposed White/Silver Steel Truss Arches (double chords + diagonal web struts!)
    for (let z = stationZMin + 2; z <= stationZMax - 2; z += 6.6) {
      pushWorldMatrix(stArchLowMatrices, _mStation, 0, archBaseY, z, 0, 0, 0, 1, archScaleY, 1);
      pushWorldMatrix(stArchTopMatrices, _mStation, 0, archBaseY, z, 0, 0, 0, 1, archScaleY, 1);
      // Web struts between lower & upper chords across the vault
      for (let wi = 1; wi <= 9; wi++) {
        const a = Math.PI * (wi / 10);
        const rMid = archRadius + 0.27;
        const wx = Math.cos(a) * rMid;
        const wy = archBaseY + Math.sin(a) * rMid * archScaleY;
        pushWorldMatrix(stTrussWebMatrices, _mStation, wx, wy, z, 0, 0, a - Math.PI * 0.5, 0.12, 0.58, 0.12);
      }
    }

    // Longitudinal roof purlins & skylight frame ribs
    for (const ang of [0.16, 0.3, 0.4, 0.6, 0.7, 0.84]) {
      const a = Math.PI * ang;
      const px = Math.cos(a) * (archRadius + 0.05);
      const py = archBaseY + Math.sin(a) * (archRadius + 0.05) * archScaleY;
      pushWorldMatrix(stTrussWebMatrices, _mStation, px, py, stationZCenter, 0, 0, 0, 0.2, 0.2, stationLen + 0.5);
    }

    // Parallel rows of bright glowing white LED strip lights suspended above BOTH platforms!
    for (const lx of [-7.2, -5.0, 5.0, 7.2]) {
      const ly = archBaseY + Math.sqrt(Math.max(0, archRadius * archRadius - lx * lx)) * archScaleY - 0.65;
      // Thin steel lighting catwalk beam
      pushWorldMatrix(stTrussWebMatrices, _mStation, lx, ly + 0.12, stationZCenter, 0, 0, 0, 0.42, 0.08, stationLen - 4);
      // Bright LED segments
      for (let lz = stationZMin + 4; lz <= stationZMax - 4; lz += 5.2) {
        pushWorldMatrix(stLedStripMatrices, _mStation, lx, ly, lz, 0, 0, 0, 0.18, 0.08, 3.8);
      }
    }

    // 6. UV-mapped Elliptical Barrel-Vault Corrugated Grey Metal Roof + Central Glass Skylight
    const buildEllipticalStrip = (
      startAngle: number,
      endAngle: number,
      mat: THREE.Material
    ): THREE.Mesh => {
      const segs = 12;
      const posArr: number[] = [];
      const uvArr: number[] = [];
      const idxArr: number[] = [];
      const r = archRadius + 0.58;
      const z0 = stationZMin - 0.8;
      const z1 = stationZMax + 0.8;
      for (let s = 0; s <= segs; s++) {
        const frac = s / segs;
        const a = startAngle + (endAngle - startAngle) * frac;
        const x = Math.cos(a) * r;
        const y = archBaseY + Math.sin(a) * r * archScaleY;
        posArr.push(x, y, z0, x, y, z1);
        // Map V along station length so corrugated ribs wrap over the curved arch
        uvArr.push(frac * 1.6, 0, frac * 1.6, 1.0);
        if (s < segs) {
          const i0 = s * 2;
          idxArr.push(i0, i0 + 1, i0 + 3, i0, i0 + 3, i0 + 2);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
      geo.setIndex(idxArr);
      geo.computeVertexNormals();
      disposables.push(geo);
      return new THREE.Mesh(geo, mat);
    };
    g.add(buildEllipticalStrip(Math.PI * 0.02, Math.PI * 0.40, canopyMat));
    g.add(buildEllipticalStrip(Math.PI * 0.40, Math.PI * 0.60, skylightMat)); // Central skylight!
    g.add(buildEllipticalStrip(Math.PI * 0.60, Math.PI * 0.98, canopyMat));

    // Louvred upper metallic side wall band under roof eaves (open air + authentic look, Images 1 & 2!)
    for (const side of [-1, 1] as const) {
      pushWorldMatrix(
        stLouverMatrices,
        _mStation,
        side * (platOuterX - 0.1),
        archBaseY - 0.42,
        stationZCenter,
        0,
        side === -1 ? Math.PI / 2 : -Math.PI / 2,
        0,
        stationLen - 1.2,
        1.25,
        1
      );
    }

    // Horizontal cross-ribs inside the central glass skylight strip
    for (let z = stationZMin + 2; z <= stationZMax - 2; z += 3.3) {
      pushWorldMatrix(
        stTrussWebMatrices,
        _mStation,
        0,
        archBaseY + (archRadius + 0.35) * archScaleY,
        z,
        0,
        0,
        0,
        6.9,
        0.1,
        0.14
      );
    }

    // 7. Full-perimeter waist-high glass & stainless-steel safety railings (BOTH platforms!)
    const railH = 1.12;
    const addGlassRailingSegment = (x0: number, z0: number, x1: number, z1: number) => {
      const dx = x1 - x0;
      const dz = z1 - z0;
      const len = Math.hypot(dx, dz);
      if (len < 0.25) return;
      const cx = (x0 + x1) * 0.5;
      const cz = (z0 + z1) * 0.5;
      const ang = Math.atan2(dx, dz);
      _tmpE.set(0, ang, 0);
      _tmpQ.setFromEuler(_tmpE);
      _tmpPos.set(cx, deckTopY, cz);
      _tmpScale.set(1, 1, 1);
      _mSeg.compose(_tmpPos, _tmpQ, _tmpScale).premultiply(_mStation);
      pushWorldMatrix(stRailGlassMatrices, _mSeg, 0, railH * 0.5 + 0.02, 0, 0, 0, 0, 0.06, railH - 0.16, len - 0.12);
      pushWorldMatrix(stRailTopMatrices, _mSeg, 0, railH, 0, 0, 0, 0, 0.11, 0.08, len);
      pushWorldMatrix(stRailShoeMatrices, _mSeg, 0, 0.05, 0, 0, 0, 0, 0.12, 0.1, len);
      const postCount = Math.max(2, Math.round(len / 3.5) + 1);
      for (let pi = 0; pi < postCount; pi++) {
        const pz = -len * 0.5 + (len * pi) / (postCount - 1);
        pushWorldMatrix(stPostMatrices, _mSeg, 0, railH * 0.5, pz, 0, 0, 0, 1, 1, 1);
      }
    };

    // Platform 1 (-X) outer edge with openings for Staircase (-27..-24.4), Lift (-14.2..-11.8), Footbridge (-3.5..0.5)
    addGlassRailingSegment(-platOuterX, stationZMin + 0.15, -platOuterX, -27.0);
    addGlassRailingSegment(-platOuterX, -24.4, -platOuterX, -14.2);
    addGlassRailingSegment(-platOuterX, -11.8, -platOuterX, -3.5);
    addGlassRailingSegment(-platOuterX, 0.5, -platOuterX, stationZMax - 0.15);
    addGlassRailingSegment(-platOuterX, stationZMax - 0.12, -platInnerX, stationZMax - 0.12);
    addGlassRailingSegment(-platOuterX, stationZMin + 0.12, -platInnerX, stationZMin + 0.12);

    // Platform 2 (+X) outer edge with opening for opposite Staircase (-27..-24.4)
    addGlassRailingSegment(platOuterX, stationZMin + 0.15, platOuterX, -27.0);
    addGlassRailingSegment(platOuterX, -24.4, platOuterX, stationZMax - 0.15);
    addGlassRailingSegment(platInnerX, stationZMax - 0.12, platOuterX, stationZMax - 0.12);
    addGlassRailingSegment(platInnerX, stationZMin + 0.12, platOuterX, stationZMin + 0.12);

    // 8. Covered Diagonal Staircases / Escalators descending from BOTH Platforms to boulevard below!
    const buildCoveredStair = (side: -1 | 1) => {
      const verticalDrop = pos.y + deckTopY;
      const sx = side * (platOuterX + 1.25);
      const stairLanding = new THREE.Mesh(
        new THREE.BoxGeometry(2.5, 0.48, 2.7),
        concreteMat
      );
      stairLanding.position.set(sx, deckTopY - 0.24, -25.7);
      g.add(stairLanding);

      const stairLenHoriz = 12.6;
      const slopeLen = Math.hypot(stairLenHoriz, verticalDrop);
      const slopeAngle = Math.atan2(verticalDrop, stairLenHoriz);
      const stairGroup = new THREE.Group();
      stairGroup.position.set(sx, deckTopY - verticalDrop * 0.5, -27.0 - stairLenHoriz * 0.5);
      stairGroup.rotation.x = -slopeAngle;

      const stairStringer = new THREE.Mesh(
        new THREE.BoxGeometry(2.35, 0.52, slopeLen),
        concreteMat
      );
      stairGroup.add(stairStringer);

      // Sloped corrugated roof canopy covering the escalator/staircase (matching reference image 2!)
      const stairRoof = new THREE.Mesh(
        new THREE.BoxGeometry(2.65, 0.16, slopeLen + 0.6),
        canopyMat
      );
      stairRoof.position.set(0, 2.55, 0);
      stairGroup.add(stairRoof);

      stairGroup.updateMatrix();
      _mStair.multiplyMatrices(_mStation, stairGroup.matrix);
      for (let ti = 0; ti < 18; ti++) {
        const f = ti / 17 - 0.5;
        pushWorldMatrix(stTreadMatrices, _mStair, 0, 0.28, f * (slopeLen - 0.8), 0, 0, 0, 1, 1, 1);
      }

      for (const edge of [-1.1, 1.1]) {
        const sideGlass = new THREE.Mesh(
          new THREE.BoxGeometry(0.08, 1.15, slopeLen),
          safetyGlassMat
        );
        sideGlass.position.set(edge, 0.8, 0);
        stairGroup.add(sideGlass);
        const sideRail = new THREE.Mesh(
          new THREE.BoxGeometry(0.14, 0.1, slopeLen + 0.1),
          stainlessMat
        );
        sideRail.position.set(edge, 1.4, 0);
        stairGroup.add(sideRail);
      }
      g.add(stairGroup);
    };
    buildCoveredStair(-1);
    buildCoveredStair(1);

    // 9. Tall Glass-Sided Elevator (Lift) Tower descending to boulevard sidewalk (Platform 1 side!)
    const liftH = pos.y + 4.0;
    const liftX = -(platOuterX + 1.25);
    const liftZ = -13.0;
    const liftW = 2.45;
    const liftGroup = new THREE.Group();
    liftGroup.position.set(liftX, -pos.y + liftH * 0.5, liftZ);

    const liftGlass = new THREE.Mesh(
      new THREE.BoxGeometry(liftW - 0.16, liftH - 0.5, liftW - 0.16),
      liftGlassMat
    );
    liftGroup.add(liftGlass);

    for (const cx of [-liftW * 0.5, liftW * 0.5]) {
      for (const cz of [-liftW * 0.5, liftW * 0.5]) {
        const col = new THREE.Mesh(
          new THREE.BoxGeometry(0.18, liftH, 0.18),
          stainlessMat
        );
        col.position.set(cx, 0, cz);
        liftGroup.add(col);
      }
    }
    const liftCap = new THREE.Mesh(
      new THREE.BoxGeometry(liftW + 0.35, 0.42, liftW + 0.35),
      trussWhiteMat
    );
    liftCap.position.y = liftH * 0.5 + 0.1;
    liftGroup.add(liftCap);

    const cab = new THREE.Mesh(
      new THREE.BoxGeometry(liftW - 0.52, 2.2, liftW - 0.52),
      psdFrameMat
    );
    cab.position.y = deckTopY + 1.1 - (-pos.y + liftH * 0.5);
    liftGroup.add(cab);

    const signTopLocalY = deckTopY + 2.55 - (-pos.y + liftH * 0.5);
    const signIn = new THREE.Mesh(sharedLiftSignGeo, liftSignMat);
    signIn.position.set(liftW * 0.5 + 0.06, signTopLocalY, 0);
    signIn.rotation.y = Math.PI / 2;
    liftGroup.add(signIn);
    const signOut = new THREE.Mesh(sharedLiftSignGeo, liftSignMat);
    signOut.position.set(-liftW * 0.5 - 0.06, signTopLocalY, 0);
    signOut.rotation.y = -Math.PI / 2;
    liftGroup.add(signOut);
    const indicatorBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.22, 0.55),
      sharedLiftIndMat
    );
    indicatorBox.position.set(liftW * 0.5 + 0.05, signTopLocalY - 0.58, 0);
    liftGroup.add(indicatorBox);
    g.add(liftGroup);

    // 10. External Elevated Pedestrian Footbridge extending across road with truss sides & support pier (Image 3)
    const bridgeLen = 14.5;
    const bridgeX = -(platOuterX + bridgeLen * 0.5);
    const bridgeDeck = new THREE.Mesh(
      new THREE.BoxGeometry(bridgeLen, 0.42, 3.6),
      concreteMat
    );
    bridgeDeck.position.set(bridgeX, deckTopY - 0.21, -1.5);
    g.add(bridgeDeck);
    const bridgeRoof = new THREE.Mesh(
      new THREE.BoxGeometry(bridgeLen + 0.4, 0.16, 4.1),
      canopyMat
    );
    bridgeRoof.position.set(bridgeX, deckTopY + 3.05, -1.5);
    g.add(bridgeRoof);
    for (const bz of [-3.2, 0.2]) {
      const bGlass = new THREE.Mesh(
        new THREE.BoxGeometry(bridgeLen, 1.35, 0.08),
        safetyGlassMat
      );
      bGlass.position.set(bridgeX, deckTopY + 0.72, bz);
      g.add(bGlass);
      // Steel truss top/bottom chords & vertical/diagonal ribs (zero extra draw calls!)
      pushWorldMatrix(stTrussWebMatrices, _mStation, bridgeX, deckTopY + 2.9, bz, 0, 0, 0, bridgeLen, 0.14, 0.14);
      for (let bx = -platOuterX - 1.5; bx >= -platOuterX - bridgeLen + 0.5; bx -= 2.4) {
        pushWorldMatrix(stTrussWebMatrices, _mStation, bx, deckTopY + 1.45, bz, 0, 0, 0, 0.12, 2.9, 0.12);
        pushWorldMatrix(stTrussWebMatrices, _mStation, bx - 1.2, deckTopY + 1.45, bz, 0, 0, 0.72, 0.09, 3.1, 0.09);
      }
    }
    // Far-side concrete support pier grounded cleanly to road sidewalk (y = 0)
    pushWorldMatrix(
      stColMatrices,
      _mStation,
      -(platOuterX + bridgeLen - 1.2),
      -pos.y * 0.5 + deckTopY * 0.5 - 0.2,
      -1.5,
      0,
      0,
      0,
      1.15,
      Math.max(1, pos.y + deckTopY - 0.4),
      1.6
    );

    // 11. Hanging Deep-Teal Bilingual Signage, White "বাহির | WAY OUT" & Amber LED Arrival Boards!
    const nextDestName = line.stations[Math.min(line.stations.length - 1, si + 1)].name;
    const next2DestName = line.stations[Math.min(line.stations.length - 1, si + 2)].name;
    const prevDestName = line.stations[Math.max(0, si - 1)].name;
    const prev2DestName = line.stations[Math.max(0, si - 2)].name;

    const p1SignTex = createPlatformSignTexture(sDef.name, sDef.bangla, 1, line.colorHex, maxAnisotropy);
    const p2SignTex = createPlatformSignTexture(sDef.name, sDef.bangla, 2, line.colorHex, maxAnisotropy);
    const led1Tex = createLedArrivalBoardTexture(1, nextDestName, next2DestName, maxAnisotropy);
    const led2Tex = createLedArrivalBoardTexture(2, prevDestName, prev2DestName, maxAnisotropy);
    const stationSignTex = createStationSignTexture(sDef.name, sDef.bangla, line.colorHex, maxAnisotropy);

    const p1SignMat = new THREE.MeshBasicMaterial({ map: p1SignTex });
    const p2SignMat = new THREE.MeshBasicMaterial({ map: p2SignTex });
    const led1Mat = new THREE.MeshBasicMaterial({ map: led1Tex });
    const led2Mat = new THREE.MeshBasicMaterial({ map: led2Tex });
    const portalSignMat = new THREE.MeshBasicMaterial({ map: stationSignTex });
    disposables.push(p1SignTex, p2SignTex, led1Tex, led2Tex, stationSignTex, p1SignMat, p2SignMat, led1Mat, led2Mat, portalSignMat);

    const hangSignGeo = new THREE.BoxGeometry(3.8, 0.72, 0.12);
    const wayOutGeo = new THREE.BoxGeometry(1.75, 0.58, 0.1);
    const ledBoardGeo = new THREE.BoxGeometry(2.85, 0.86, 0.16);
    disposables.push(hangSignGeo, wayOutGeo, ledBoardGeo);

    for (const sz of [-34, -8]) {
      // Platform 1 (-X) hanging bilingual sign + rods
      const s1 = new THREE.Mesh(hangSignGeo, p1SignMat);
      s1.position.set(-7.15, 4.15, sz);
      g.add(s1);
      // Platform 2 (+X) hanging bilingual sign
      const s2 = new THREE.Mesh(hangSignGeo, p2SignMat);
      s2.position.set(7.15, 4.15, sz);
      g.add(s2);
    }

    // Hanging "বাহির | WAY OUT" signs near staircase & lift openings
    const wo1 = new THREE.Mesh(wayOutGeo, wayOutMat);
    wo1.position.set(-8.6, 3.85, -22.5);
    g.add(wo1);
    const wo2 = new THREE.Mesh(wayOutGeo, wayOutMat);
    wo2.position.set(8.6, 3.85, -22.5);
    g.add(wo2);

    // Suspended Dark Amber LED Arrival Boards over BOTH platforms
    const lb1 = new THREE.Mesh(ledBoardGeo, led1Mat);
    lb1.position.set(-6.45, 3.62, -16.2);
    g.add(lb1);
    const lb2 = new THREE.Mesh(ledBoardGeo, led2Mat);
    lb2.position.set(6.45, 3.62, -16.2);
    g.add(lb2);

    // Overhead entrance portal station name sign (both ends of canopy)
    const portalSignF = new THREE.Mesh(new THREE.BoxGeometry(8.2, 1.5, 0.24), portalSignMat);
    portalSignF.position.set(0, archBaseY + archRadius * archScaleY - 0.8, stationZMax + 0.35);
    g.add(portalSignF);
    const portalSignB = new THREE.Mesh(new THREE.BoxGeometry(8.2, 1.5, 0.24), portalSignMat);
    portalSignB.position.set(0, archBaseY + archRadius * archScaleY - 0.8, stationZMin - 0.35);
    g.add(portalSignB);

    // 12. Half-Height Platform Screen Doors (PSD) inside dedicated distance-culled group!
    const psdGroup = new THREE.Group();
    psdGroup.userData.dynamic = true;
    g.add(psdGroup);

    const buildPsdLeaf = (): THREE.Group => {
      const leaf = new THREE.Group();
      const glass = new THREE.Mesh(sharedPsdLeafGlassGeo, psdGlassMat);
      glass.position.y = deckTopY + 0.42 + (psdHalfHeight - 0.52) * 0.5;
      leaf.add(glass);
      const basePanel = new THREE.Mesh(sharedPsdLeafBaseGeo, stainlessMat);
      basePanel.position.y = deckTopY + 0.21;
      leaf.add(basePanel);
      const topRail = new THREE.Mesh(sharedPsdLeafTopGeo, stainlessMat);
      topRail.position.y = deckTopY + psdHalfHeight - 0.045;
      leaf.add(topRail);
      const stileInner = new THREE.Mesh(sharedPsdLeafStileGeo, psdFrameMat);
      stileInner.position.set(0, psdMidY, leafW * 0.5 - 0.035);
      leaf.add(stileInner);
      const stileOuter = new THREE.Mesh(sharedPsdLeafStileGeo, psdFrameMat);
      stileOuter.position.set(0, psdMidY, -leafW * 0.5 + 0.035);
      leaf.add(stileOuter);
      const stripe = new THREE.Mesh(sharedPsdLeafStripeGeo, psdTrimMat);
      stripe.position.y = deckTopY + 0.72;
      leaf.add(stripe);
      // Merge identical-material pairs inside leaf (6 -> 4 meshes)
      disposables.push(...mergeStaticGroup(leaf));
      return leaf;
    };

    const buildPlatformPsdLine = (
      psdX: number,
      slideOffsetDir: -1 | 1,
      doorListZ: number[]
    ): { left: THREE.Group; right: THREE.Group; closedOffset: number }[] => {
      const doorsArr: { left: THREE.Group; right: THREE.Group; closedOffset: number }[] = [];
      const addFixedHalfPsd = (zStart: number, zEnd: number) => {
        const segLen = zEnd - zStart;
        if (segLen <= 0.12) return;
        const cz = (zStart + zEnd) * 0.5;
        pushWorldMatrix(stPsdStainlessMatrices, _mStation, psdX, deckTopY + 0.24, cz, 0, 0, 0, 0.12, 0.48, segLen);
        pushWorldMatrix(stPsdGlassMatrices, _mStation, psdX, deckTopY + 0.84, cz, 0, 0, 0, 0.06, psdHalfHeight - 0.58, segLen - 0.08);
        pushWorldMatrix(stPsdStainlessMatrices, _mStation, psdX, deckTopY + psdHalfHeight - 0.04, cz, 0, 0, 0, 0.14, 0.08, segLen);
        for (const ez of [zStart + 0.05, zEnd - 0.05]) {
          pushWorldMatrix(stPsdFrameMatrices, _mStation, psdX, psdMidY, ez, 0, 0, 0, 0.14, psdHalfHeight, 0.1);
        }
      };

      let cursorZ = stationZMin + 0.4;
      for (const doorZ of doorListZ) {
        if (doorZ - doorHalfOpen < stationZMin + 0.4 || doorZ + doorHalfOpen > stationZMax - 0.4) continue;
        addFixedHalfPsd(cursorZ, doorZ - doorHalfOpen);

        const dL = buildPsdLeaf();
        dL.position.set(psdX + slideOffsetDir * 0.08, 0, doorZ - leafW * 0.5);
        psdGroup.add(dL);
        const dR = buildPsdLeaf();
        dR.position.set(psdX + slideOffsetDir * 0.08, 0, doorZ + leafW * 0.5);
        psdGroup.add(dR);

        doorsArr.push({ left: dL, right: dR, closedOffset: doorZ });
        cursorZ = doorZ + doorHalfOpen;
      }
      addFixedHalfPsd(cursorZ, stationZMax - 0.4);
      return doorsArr;
    };

    const psdDoors = buildPlatformPsdLine(-(platInnerX + 0.03), -1, PSD_DOOR_Z);
    const inboundPsdDoors = buildPlatformPsdLine(platInnerX + 0.03, 1, INBOUND_PSD_DOOR_Z);

    // Glowing teal Stopping Zone Target Marker aligned strictly on Outbound Track (station x = -TRACK_OFFSET)
    const stopMarker = new THREE.Mesh(sharedStopMarkerGeo, sharedStopMarkerMat);
    stopMarker.position.set(-TRACK_OFFSET, 0.08, 0);
    stopMarker.userData.dynamic = true;
    g.add(stopMarker);

    // 13. Static waiting commuters collected into global InstancedMeshes (6 draw calls for ALL 84!)
    const attireColors = [0x2a6f97, 0xd94848, 0x2d6a4f, 0xe9a13b, 0x6c4c9e, 0xeef3f5];
    const waitingSpotsP1: [number, number][] = [
      [-7.8, -41.0], [-6.9, -31.8], [-8.0, -25.4], [-7.0, -18.8],
      [-7.8, -12.6], [-6.9, -6.5], [-7.6, 0.2], [-6.8, 7.2],
    ];
    let slotInStation = 0;
    waitingSpotsP1.forEach(([wx, wz], n) => {
      _tmpE.set(0, Math.PI / 2, 0);
      _tmpQ.setFromEuler(_tmpE);
      _tmpPos.set(wx, deckTopY, wz);
      _tmpScale.set(1, 1, 1);
      _mLocal.compose(_tmpPos, _tmpQ, _tmpScale);
      waiterEntries.push({
        stationIdx: si,
        slotInStation: slotInStation++,
        matrix: new THREE.Matrix4().multiplyMatrices(_mStation, _mLocal),
        shirt: attireColors[(n + sDef.name.length) % attireColors.length],
        pants: n % 2 === 0 ? 0x24303a : 0x3b352c,
        skin: 0xc68e67,
      });
    });

    const waitingSpotsP2: [number, number][] = [
      [7.6, -38.5], [6.8, -28.0], [7.9, -18.5], [6.9, -9.2], [7.7, 2.5], [6.8, 8.0],
    ];
    waitingSpotsP2.forEach(([wx, wz], n) => {
      _tmpE.set(0, -Math.PI / 2, 0);
      _tmpQ.setFromEuler(_tmpE);
      _tmpPos.set(wx, deckTopY, wz);
      _tmpScale.set(1, 1, 1);
      _mLocal.compose(_tmpPos, _tmpQ, _tmpScale);
      waiterEntries.push({
        stationIdx: si,
        slotInStation: slotInStation++,
        matrix: new THREE.Matrix4().multiplyMatrices(_mStation, _mLocal),
        shirt: attireColors[(n + 3 + sDef.name.length) % attireColors.length],
        pants: n % 2 === 0 ? 0x2c3640 : 0x3b3228,
        skin: 0xc68e67,
      });
    });

    // Walking commuters inside dedicated distance-culled group per station
    const npcGroup = new THREE.Group();
    npcGroup.userData.dynamic = true;
    g.add(npcGroup);

    const walkSpecs: { x: number; baseZ: number; range: number; speed: number; dir: 1 | -1 }[] = [
      { x: -6.4, baseZ: -32.0, range: 6.2, speed: 1.25, dir: 1 },
      { x: -8.3, baseZ: -17.5, range: 5.5, speed: 1.1, dir: -1 },
      { x: -6.3, baseZ: -3.5, range: 5.2, speed: 1.35, dir: 1 },
      { x: 6.4, baseZ: -29.0, range: 6.0, speed: 1.2, dir: 1 },
      { x: 8.2, baseZ: -13.0, range: 5.6, speed: 1.08, dir: -1 },
      { x: 6.5, baseZ: 1.0, range: 4.8, speed: 1.3, dir: -1 },
    ];
    walkSpecs.forEach((ws, wi) => {
      const fig = createCommuterFigure(
        attireColors[(wi * 2 + sDef.name.length + 1) % attireColors.length],
        wi % 2 === 0 ? 0x22303c : 0x3f362c
      );
      fig.root.position.set(ws.x, deckTopY, ws.baseZ);
      fig.root.rotation.y = ws.dir === 1 ? 0 : Math.PI;
      npcGroup.add(fig.root);
      walkingNpcs.push({
        figure: fig,
        stationIdx: si,
        npcIdx: wi,
        x: ws.x,
        baseZ: ws.baseZ,
        range: ws.range,
        speed: ws.speed,
        phase: wi * 1.7 + sDef.name.length * 0.4,
        dir: ws.dir,
      });
    });

    // 13b. Platform benches & cylindrical stainless steel waste bins (Images 1 & 2, clear of boarding gap & camera!)
    for (const side of [-1, 1] as const) {
      for (const bz of [-40.0, -21.0, 2.5]) {
        const bx = side * 8.95;
        pushWorldMatrix(stBenchTopMatrices, _mStation, bx, deckTopY + 0.44, bz, 0, 0, 0, 0.56, 0.08, 2.15);
        pushWorldMatrix(stBenchLegMatrices, _mStation, bx, deckTopY + 0.21, bz - 0.8, 0, 0, 0, 0.48, 0.42, 0.1);
        pushWorldMatrix(stBenchLegMatrices, _mStation, bx, deckTopY + 0.21, bz + 0.8, 0, 0, 0, 0.48, 0.42, 0.1);
      }
      for (const tz of [-35.5, -16.5, 6.2]) {
        const tx = side * 9.05;
        pushWorldMatrix(stBinBodyMatrices, _mStation, tx, deckTopY + 0.42, tz, 0, 0, 0, 1, 1, 1);
        pushWorldMatrix(stBinLidMatrices, _mStation, tx, deckTopY + 0.84, tz, 0, 0, 0, 1, 1, 1);
      }
    }

    // Merge all static structural meshes within THIS station (preserving per-station frustum culling!)
    disposables.push(...mergeStaticGroup(g));

    root.add(g);
    stations.push({
      def: sDef,
      distanceM: sDef.t * totalLengthM,
      worldPos: pos.clone(),
      group: g,
      psdGroup,
      npcGroup,
      psdDoors,
      inboundPsdDoors,
      stopMarker,
    });
  };

  for (let si = 0; si < line.stations.length; si++) {
    buildStationAssembly(si);
  }

  // Round-robin sort waiting commuters so reducing InstancedMesh.count trims evenly from EVERY station!
  waiterEntries.sort((a, b) => a.slotInStation - b.slotInStation || a.stationIdx - b.stationIdx);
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
  for (let i = 0; i < totalWaiters; i++) {
    const e = waiterEntries[i];
    waitShirtInst.setMatrixAt(i, e.matrix);
    waitPantsInst.setMatrixAt(i, e.matrix);
    waitHeadInst.setMatrixAt(i, e.matrix);
    waitHairShoeInst.setMatrixAt(i, e.matrix);
    waitShirtInst.setColorAt(i, _tmpColor.setHex(e.shirt));
    waitPantsInst.setColorAt(i, _tmpColor.setHex(e.pants));
    waitHeadInst.setColorAt(i, _tmpColor.setHex(e.skin));
  }
  if (waitShirtInst.instanceColor) waitShirtInst.instanceColor.needsUpdate = true;
  if (waitPantsInst.instanceColor) waitPantsInst.instanceColor.needsUpdate = true;
  if (waitHeadInst.instanceColor) waitHeadInst.instanceColor.needsUpdate = true;
  waitShirtInst.count = totalWaiters;
  waitPantsInst.count = totalWaiters;
  waitHeadInst.count = totalWaiters;
  waitHairShoeInst.count = totalWaiters;
  waitShirtInst.computeBoundingSphere();
  waitPantsInst.computeBoundingSphere();
  waitHeadInst.computeBoundingSphere();
  waitHairShoeInst.computeBoundingSphere();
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

  // Batch ALL repeated station arches, trusses, LED strips, columns, railings, treads & PSDs into world-level InstancedMeshes!
  const flushMatrices = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    mats: THREE.Matrix4[]
  ) => {
    if (mats.length === 0) return;
    const inst = new THREE.InstancedMesh(geo, mat, mats.length);
    for (let i = 0; i < mats.length; i++) inst.setMatrixAt(i, mats[i]);
    inst.computeBoundingSphere();
    root.add(inst);
  };
  flushMatrices(sharedArchChordGeo, trussWhiteMat, stArchLowMatrices);
  flushMatrices(sharedArchTopChordGeo, trussWhiteMat, stArchTopMatrices);
  flushMatrices(sharedUnitBoxGeo, trussWhiteMat, stTrussWebMatrices);
  flushMatrices(sharedUnitBoxGeo, ledStripWhiteMat, stLedStripMatrices);
  flushMatrices(sharedUnitBoxGeo, concreteMat, stColMatrices);
  flushMatrices(sharedUnitBoxGeo, trussWhiteMat, stCanopyPostMatrices);
  flushMatrices(sharedUnitBoxGeo, safetyGlassMat, stRailGlassMatrices);
  flushMatrices(sharedUnitBoxGeo, stainlessMat, stRailTopMatrices);
  flushMatrices(sharedUnitBoxGeo, psdFrameMat, stRailShoeMatrices);
  flushMatrices(sharedStanchionGeo, stainlessMat, stPostMatrices);
  flushMatrices(sharedTreadGeo, stairTreadMat, stTreadMatrices);
  flushMatrices(sharedUnitBoxGeo, psdGlassMat, stPsdGlassMatrices);
  flushMatrices(sharedUnitBoxGeo, stainlessMat, stPsdStainlessMatrices);
  flushMatrices(sharedUnitBoxGeo, psdFrameMat, stPsdFrameMatrices);

  const louverPlaneGeo = new THREE.PlaneGeometry(1, 1);
  const binBodyGeo = new THREE.CylinderGeometry(0.22, 0.21, 0.84, 12);
  const binLidGeo = new THREE.CylinderGeometry(0.21, 0.22, 0.08, 12);
  disposables.push(louverPlaneGeo, binBodyGeo, binLidGeo);

  const makeManagedInst = (geo: THREE.BufferGeometry, mat: THREE.Material, mats: THREE.Matrix4[]) => {
    const inst = new THREE.InstancedMesh(geo, mat, Math.max(1, mats.length));
    for (let i = 0; i < mats.length; i++) inst.setMatrixAt(i, mats[i]);
    inst.count = mats.length;
    inst.computeBoundingSphere();
    root.add(inst);
    return inst;
  };
  const louverInst = makeManagedInst(louverPlaneGeo, louverMat, stLouverMatrices);
  const benchTopInst = makeManagedInst(sharedUnitBoxGeo, benchWoodMat, stBenchTopMatrices);
  const benchLegInst = makeManagedInst(sharedUnitBoxGeo, stainlessMat, stBenchLegMatrices);
  const binBodyInst = makeManagedInst(binBodyGeo, stainlessMat, stBinBodyMatrices);
  const binLidInst = makeManagedInst(binLidGeo, binSlotMat, stBinLidMatrices);

  // 4. Rolling Green Chattogram Hills & Spatial Exclusion Data (built BEFORE buildings!)
  const hillGeo = new THREE.SphereGeometry(1, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5);
  const hillsData: [number, number, number, number, number][] = [
    [-185, 920, 125, 52, 180],
    [-195, 520, 140, 58, 210],
    [-205, 80, 160, 68, 240],
    [-215, -420, 175, 76, 250],
    [-185, -960, 155, 62, 220],
    [18, -1580, 260, 82, 140],
  ];
  for (const [hx, hz, sx, sy, sz] of hillsData) {
    const hill = new THREE.Mesh(hillGeo, hillMat);
    hill.position.set(hx, -4, hz);
    hill.scale.set(sx, sy, sz);
    root.add(hill);
  }
  disposables.push(hillGeo);

  const getHillElevation = (x: number, z: number): number => {
    let maxY = 0;
    for (const [hx, hz, sx, sy, sz] of hillsData) {
      const nx = (x - hx) / sx;
      const nz = (z - hz) / sz;
      const r2 = nx * nx + nz * nz;
      if (r2 < 1.0) {
        const y = -4 + sy * Math.sqrt(1 - r2);
        if (y > maxY) maxY = y;
      }
    }
    return maxY;
  };

  const isInsideHillExclusion = (x: number, z: number, pad: number): boolean => {
    for (const [hx, hz, sx, sy, sz] of hillsData) {
      void sy;
      const nx = (x - hx) / (sx + pad);
      const nz = (z - hz) / (sz + pad);
      if (nx * nx + nz * nz <= 1.0) return true;
    }
    return false;
  };

  // Precompute station exclusion world positions so buildings never overlap platforms/stairs/lifts
  const stationCenters = line.stations.map((sDef) => curve.getPointAt(sDef.t));

  // Telecom tower landmark atop Batali/Tiger Pass hill
  const towerGroup = new THREE.Group();
  const towerMast = new THREE.Mesh(
    new THREE.CylinderGeometry(0.45, 2.6, 48, 4),
    new THREE.MeshStandardMaterial({ color: 0xc84337, roughness: 0.6 })
  );
  towerMast.position.y = 24;
  towerGroup.add(towerMast);
  const towerElev = getHillElevation(-205, 80);
  towerGroup.position.set(-205, Math.max(46, towerElev - 4), 80);
  root.add(towerGroup);

  // 5. Instanced Chattogram Pastel Apartment Blocks (strictly flat urban ground ONLY!)
  const bldgGeo = new THREE.BoxGeometry(1, 1, 1);
  bldgGeo.translate(0, 0.5, 0);
  const bldgCount = 180;
  const bldgInst = new THREE.InstancedMesh(bldgGeo, buildingLitMat, bldgCount);
  const rooftopGeo = new THREE.BoxGeometry(0.45, 0.14, 0.45);
  const roofInst = new THREE.InstancedMesh(rooftopGeo, beamSideMat, bldgCount);
  const palette = [
    new THREE.Color('#f2e9da'),
    new THREE.Color('#e3d4c3'),
    new THREE.Color('#cde0d5'),
    new THREE.Color('#e8cfc0'),
    new THREE.Color('#d3dfe8'),
    new THREE.Color('#f0eadf'),
  ];
  let placed = 0;
  let attempts = 0;
  while (placed < bldgCount && attempts < 2400) {
    attempts++;
    const u = Math.random();
    curve.getPointAt(u, _p);
    curve.getTangentAt(u, _t).normalize();
    _right.crossVectors(_t, _up).normalize();
    const side = placed % 2 === 0 ? 1 : -1;

    const lateralDist = 30 + Math.random() * 56;
    const bx = _p.x + _right.x * lateralDist * side;
    const bz = _p.z + _right.z * lateralDist * side;

    const w = 10 + Math.random() * 14;
    const d = 10 + Math.random() * 15;
    const footPad = Math.max(w, d) * 0.75 + 16;

    // Strict exclusions: NEVER on hills, elevated terrain (> 0.5m), river channel, or wider dual-platform stations!
    if (isInsideHillExclusion(bx, bz, footPad)) continue;
    if (getHillElevation(bx, bz) > 0.5) continue;
    if (bx + w * 0.5 > RIVER_BANK_X - 10) continue;

    let nearStation = false;
    for (const sc of stationCenters) {
      if (Math.hypot(bx - sc.x, bz - sc.z) < 54) {
        nearStation = true;
        break;
      }
    }
    if (nearStation) continue;

    const h = 11 + Math.random() * 28;
    const yaw = Math.atan2(_t.x, _t.z) + (Math.random() - 0.5) * 0.15;

    dummy.position.set(bx, 0, bz);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(w, h, d);
    dummy.updateMatrix();
    bldgInst.setMatrixAt(placed, dummy.matrix);
    bldgInst.setColorAt(placed, palette[placed % palette.length]);

    dummy.position.set(bx, h + 1.2, bz);
    dummy.scale.set(w * 0.55, 2.4, d * 0.55);
    dummy.updateMatrix();
    roofInst.setMatrixAt(placed, dummy.matrix);

    placed++;
  }
  bldgInst.count = placed;
  roofInst.count = placed;
  bldgInst.receiveShadow = false;
  bldgInst.castShadow = false;
  if (bldgInst.instanceColor) bldgInst.instanceColor.needsUpdate = true;
  bldgInst.computeBoundingSphere();
  roofInst.computeBoundingSphere();
  root.add(bldgInst, roofInst);
  disposables.push(bldgGeo, rooftopGeo);

  // 6. Lush Multi-Cluster Tropical Rain Trees (urban boulevards + lush green hill slopes!)
  const trunkGeo = new THREE.CylinderGeometry(0.24, 0.42, 6.2, 6);
  trunkGeo.translate(0, 3.1, 0);
  const foliageGeo = new THREE.DodecahedronGeometry(3.2, 0);
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x543f2f });
  const leafMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  disposables.push(trunkGeo, foliageGeo, trunkMat, leafMat);

  const treeCount = 300;
  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const crownInst = new THREE.InstancedMesh(foliageGeo, leafMat, treeCount * 3);
  const leafTints = [
    new THREE.Color('#2f6e2d'),
    new THREE.Color('#3f8236'),
    new THREE.Color('#265928'),
    new THREE.Color('#4f943a'),
  ];

  let cIdx = 0;
  let tIdx = 0;
  for (let i = 0; i < treeCount; i++) {
    let tx = 0;
    let tz = 0;
    let baseY = 0;
    if (i < 220) {
      const u = Math.random();
      curve.getPointAt(u, _p);
      curve.getTangentAt(u, _t).normalize();
      _right.crossVectors(_t, _up).normalize();
      const side = i % 2 === 0 ? 1 : -1;
      const dist = 17.5 + Math.random() * 58;
      tx = _p.x + _right.x * dist * side;
      tz = _p.z + _right.z * dist * side;
      if (tx > RIVER_BANK_X - 6) tx = RIVER_BANK_X - 8 - Math.random() * 14;
      baseY = getHillElevation(tx, tz);
    } else {
      // Dedicated hillside greenery atop the Chattogram green hills
      const hill = hillsData[i % hillsData.length];
      const angle = Math.random() * Math.PI * 2;
      const rad = 0.15 + Math.random() * 0.65;
      tx = hill[0] + Math.cos(angle) * hill[2] * rad;
      tz = hill[1] + Math.sin(angle) * hill[4] * rad;
      baseY = Math.max(0, getHillElevation(tx, tz) - 0.5);
    }
    const s = 0.78 + Math.random() * 0.68;

    dummy.position.set(tx, baseY, tz);
    dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(tIdx, dummy.matrix);

    // 3 overlapping organic foliage lobes per rain tree
    const lobes: [number, number, number, number][] = [
      [0, baseY + 6.8 * s, 0, 1.35],
      [-2.1 * s, baseY + 5.7 * s, 1.2 * s, 0.95],
      [2.0 * s, baseY + 5.9 * s, -1.1 * s, 1.0],
    ];
    for (let l = 0; l < lobes.length; l++) {
      const [ox, oy, oz, ls] = lobes[l];
      dummy.position.set(tx + ox, oy, tz + oz);
      dummy.scale.set(s * ls * 1.2, s * ls * 0.68, s * ls * 1.15);
      dummy.updateMatrix();
      crownInst.setMatrixAt(cIdx, dummy.matrix);
      crownInst.setColorAt(cIdx, leafTints[(i + l) % leafTints.length]);
      cIdx++;
    }
    tIdx++;
  }
  trunkInst.count = tIdx;
  crownInst.count = cIdx;
  if (crownInst.instanceColor) crownInst.instanceColor.needsUpdate = true;
  trunkInst.computeBoundingSphere();
  crownInst.computeBoundingSphere();
  root.add(trunkInst, crownInst);

  // 7. Shimmering Karnaphuli River STRICTLY in dedicated carved side channel (x >= 118, y = -0.35!)
  const waterMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(640, 3200),
    new THREE.MeshStandardMaterial({
      map: waterTex,
      color: 0xffffff,
      roughness: 0.2,
      metalness: 0.22,
    })
  );
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.set(RIVER_BANK_X + 320, -0.35, -620); // spans x in [118, 758], NEVER under the track!
  root.add(waterMesh);

  // Cargo ships & river boats cruising cleanly inside the Karnaphuli River channel (1 merged mesh per boat!)
  const boats: RiverBoat[] = [];
  const boatMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });
  const boatHullGeo = new THREE.BoxGeometry(8, 3.2, 28);
  const boatBridgeGeo = new THREE.BoxGeometry(6.2, 4.5, 6.5);
  const boatContGeo = new THREE.BoxGeometry(5.6, 2.8, 12);
  const boatMeshGeoEven = mergeColoredParts([
    { geo: boatHullGeo, color: 0xa3322f, matrix: new THREE.Matrix4().makeTranslation(0, 1.6, 0) },
    { geo: boatBridgeGeo, color: 0xf4f7f8, matrix: new THREE.Matrix4().makeTranslation(0, 5.2, -7) },
    { geo: boatContGeo, color: 0x0e7c7b, matrix: new THREE.Matrix4().makeTranslation(0, 4.1, 4) },
  ]);
  const boatMeshGeoOdd = mergeColoredParts([
    { geo: boatHullGeo, color: 0x1d4e68, matrix: new THREE.Matrix4().makeTranslation(0, 1.6, 0) },
    { geo: boatBridgeGeo, color: 0xf4f7f8, matrix: new THREE.Matrix4().makeTranslation(0, 5.2, -7) },
    { geo: boatContGeo, color: 0x0e7c7b, matrix: new THREE.Matrix4().makeTranslation(0, 4.1, 4) },
  ]);
  boatHullGeo.dispose();
  boatBridgeGeo.dispose();
  boatContGeo.dispose();
  disposables.push(boatMat, boatMeshGeoEven, boatMeshGeoOdd);

  for (let i = 0; i < 4; i++) {
    const bGroup = new THREE.Group();
    bGroup.add(new THREE.Mesh(i % 2 === 0 ? boatMeshGeoEven : boatMeshGeoOdd, boatMat));
    const baseZ = -480 - i * 240;
    bGroup.position.set(185 + i * 52, -0.3, baseZ);
    root.add(bGroup);
    boats.push({ group: bGroup, baseZ, speed: 4.5 + i * 1.4, range: 260 });
  }

  // 8. Shah Amanat Airport Control Tower Landmark near end of Line 1 (merged into 1 mesh!)
  if (line.id === 'line1') {
    const endPt = curve.getPointAt(0.95);
    const aptGroup = new THREE.Group();
    const aptBaseGeo = new THREE.BoxGeometry(36, 9, 64);
    const atcShaftGeo = new THREE.CylinderGeometry(2.8, 4.2, 34, 8);
    const atcCabGeo = new THREE.CylinderGeometry(6.2, 4.2, 5.5, 8);
    const aptMergedGeo = mergeColoredParts([
      { geo: aptBaseGeo, color: 0xe6ecef, matrix: new THREE.Matrix4().makeTranslation(0, 4.5, 0) },
      { geo: atcShaftGeo, color: 0xf4f2ec, matrix: new THREE.Matrix4().makeTranslation(18, 17, -18) },
      { geo: atcCabGeo, color: 0x0e7c7b, matrix: new THREE.Matrix4().makeTranslation(18, 36.5, -18) },
    ]);
    const aptMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45 });
    aptBaseGeo.dispose();
    atcShaftGeo.dispose();
    atcCabGeo.dispose();
    disposables.push(aptMergedGeo, aptMat);
    aptGroup.add(new THREE.Mesh(aptMergedGeo, aptMat));
    aptGroup.position.set(endPt.x - 54, 0, endPt.z);
    root.add(aptGroup);
  }

  // 9. Animated Street Traffic AI — ALL 58 CNGs, Buses & Cars batched into 10 InstancedMeshes (ZERO GC per frame!)
  const traffic: TrafficVehicle[] = [];
  const cngGreenMat = new THREE.MeshLambertMaterial({ color: 0x1e8a4c });
  const cngBlackMat = new THREE.MeshLambertMaterial({ color: 0x1c2124 });
  const busBodyMat = new THREE.MeshLambertMaterial({ color: 0xf4f7f8 });
  const busTrimMat = new THREE.MeshLambertMaterial({ color: 0x206fa0 });
  const carBaseMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const carColors = [
    new THREE.Color(0xd63b3b),
    new THREE.Color(0xf2f4f6),
    new THREE.Color(0x2c4b6e),
    new THREE.Color(0xd8a12d),
    new THREE.Color(0x3b444b),
  ];
  const vehicleGlassMat = new THREE.MeshBasicMaterial({ color: 0x4b7f96 });
  disposables.push(cngGreenMat, cngBlackMat, busBodyMat, busTrimMat, carBaseMat, vehicleGlassMat);

  interface InstTrafficAgent {
    kind: 'cng' | 'bus' | 'car';
    slot: number;
    t: number;
    speedT: number;
    laneOffsetX: number;
    direction: 1 | -1;
  }
  const trafficAgents: InstTrafficAgent[] = [];
  let cngTotal = 0;
  let busTotal = 0;
  let carTotal = 0;
  for (let i = 0; i < 58; i++) {
    const kind = i % 3 === 0 ? 'cng' : i % 6 === 1 ? 'bus' : 'car';
    const slot = kind === 'cng' ? cngTotal++ : kind === 'bus' ? busTotal++ : carTotal++;
    const direction: 1 | -1 = i % 2 === 0 ? 1 : -1;
    const laneIdx = i % 2 === 0 ? 0 : 1;
    const laneOffsetX = direction * (6.2 + (laneIdx === 0 ? 0.6 : 4.6) + Math.random() * 1.1);
    const speedT = (0.008 + Math.random() * 0.008) * direction;
    trafficAgents.push({ kind, slot, t: Math.random(), speedT, laneOffsetX, direction });
  }

  const makeTrafficPart = (w: number, h: number, d: number, oy: number, oz: number, mat: THREE.Material, count: number) => {
    const geo = new THREE.BoxGeometry(w, h, d);
    geo.translate(0, oy, oz);
    disposables.push(geo);
    const inst = new THREE.InstancedMesh(geo, mat, Math.max(1, count));
    inst.frustumCulled = false;
    root.add(inst);
    return inst;
  };
  const cngLowerInst = makeTrafficPart(1.38, 0.68, 2.35, 0.58, 0, cngGreenMat, cngTotal);
  const cngCanopyInst = makeTrafficPart(1.32, 0.62, 1.85, 1.2, 0.14, cngBlackMat, cngTotal);
  const cngGlassInst = makeTrafficPart(1.12, 0.46, 0.12, 1.15, -0.82, vehicleGlassMat, cngTotal);
  const cngRoofInst = makeTrafficPart(1.34, 0.12, 1.88, 1.54, 0.14, cngGreenMat, cngTotal);

  const busBodyInst = makeTrafficPart(2.45, 2.55, 8.2, 1.65, 0, busBodyMat, busTotal);
  const busStripeInst = makeTrafficPart(2.5, 0.62, 8.22, 1.15, 0, busTrimMat, busTotal);
  const busWinInst = makeTrafficPart(2.49, 0.85, 7.2, 2.15, 0, vehicleGlassMat, busTotal);

  const carBaseInst = makeTrafficPart(1.82, 0.66, 4.1, 0.62, 0, carBaseMat, carTotal);
  const carCabinInst = makeTrafficPart(1.56, 0.56, 2.2, 1.2, 0.2, carBaseMat, carTotal);
  const carGlassInst = makeTrafficPart(1.6, 0.42, 1.8, 1.2, 0.2, vehicleGlassMat, carTotal);
  for (let ci = 0; ci < carTotal; ci++) {
    const col = carColors[ci % carColors.length];
    carBaseInst.setColorAt(ci, col);
    carCabinInst.setColorAt(ci, col);
  }
  if (carBaseInst.instanceColor) carBaseInst.instanceColor.needsUpdate = true;
  if (carCabinInst.instanceColor) carCabinInst.instanceColor.needsUpdate = true;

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

  let maxNpcDistSq = 190 * 190;
  let maxPsdDistSq = 210 * 210;
  let maxNpcsPerStation = 6;
  const setGraphicsConfig = (cfg: WorldGraphicsConfig) => {
    cloudInst.count = Math.max(3, Math.min(48, cfg.cloudCount));
    const waiterCount = Math.max(0, Math.min(totalWaiters, Math.round(totalWaiters * cfg.commuterScale)));
    waitShirtInst.count = waiterCount;
    waitPantsInst.count = waiterCount;
    waitHeadInst.count = waiterCount;
    waitHairShoeInst.count = waiterCount;
    // Simplify secondary station props on Low graphics
    const isLow = cfg.commuterScale <= 0.5;
    louverInst.visible = !isLow;
    binBodyInst.visible = !isLow;
    binLidInst.visible = !isLow;
    benchTopInst.count = isLow ? Math.floor(stBenchTopMatrices.length * 0.5) : stBenchTopMatrices.length;
    benchLegInst.count = isLow ? Math.floor(stBenchLegMatrices.length * 0.5) : stBenchLegMatrices.length;
    maxNpcDistSq = cfg.maxNpcDist * cfg.maxNpcDist;
    maxPsdDistSq = cfg.maxPsdDist * cfg.maxPsdDist;
    maxNpcsPerStation = cfg.maxNpcsPerStation;
  };

  const updateWorld = (
    dt: number,
    elapsed: number,
    isRaining: boolean,
    rainCenter: THREE.Vector3,
    cameraPos?: THREE.Vector3
  ) => {
    // Scroll water ripples smoothly
    waterTex.offset.y = (elapsed * 0.025) % 1;

    // Gentle cloud drift
    cloudsGroup.position.x = Math.sin(elapsed * 0.015) * 35;

    // Zero-allocation instanced Traffic AI along spline carriageways
    for (let i = 0; i < trafficAgents.length; i++) {
      const v = trafficAgents[i];
      v.t += v.speedT * dt;
      if (v.t > 1) v.t -= 1;
      if (v.t < 0) v.t += 1;
      curve.getPointAt(v.t, _p);
      curve.getTangentAt(v.t, _t).normalize();
      _right.crossVectors(_t, _up).normalize();

      _tmpDummy.position.set(
        _p.x + _right.x * v.laneOffsetX,
        0.08,
        _p.z + _right.z * v.laneOffsetX
      );
      _tmpDummy.rotation.set(0, Math.atan2(_t.x * v.direction, _t.z * v.direction) + Math.PI, 0);
      _tmpDummy.scale.set(1, 1, 1);
      _tmpDummy.updateMatrix();

      if (v.kind === 'cng') {
        cngLowerInst.setMatrixAt(v.slot, _tmpDummy.matrix);
        cngCanopyInst.setMatrixAt(v.slot, _tmpDummy.matrix);
        cngGlassInst.setMatrixAt(v.slot, _tmpDummy.matrix);
        cngRoofInst.setMatrixAt(v.slot, _tmpDummy.matrix);
      } else if (v.kind === 'bus') {
        busBodyInst.setMatrixAt(v.slot, _tmpDummy.matrix);
        busStripeInst.setMatrixAt(v.slot, _tmpDummy.matrix);
        busWinInst.setMatrixAt(v.slot, _tmpDummy.matrix);
      } else {
        carBaseInst.setMatrixAt(v.slot, _tmpDummy.matrix);
        carCabinInst.setMatrixAt(v.slot, _tmpDummy.matrix);
        carGlassInst.setMatrixAt(v.slot, _tmpDummy.matrix);
      }
    }
    cngLowerInst.instanceMatrix.needsUpdate = true;
    cngCanopyInst.instanceMatrix.needsUpdate = true;
    cngGlassInst.instanceMatrix.needsUpdate = true;
    cngRoofInst.instanceMatrix.needsUpdate = true;
    busBodyInst.instanceMatrix.needsUpdate = true;
    busStripeInst.instanceMatrix.needsUpdate = true;
    busWinInst.instanceMatrix.needsUpdate = true;
    carBaseInst.instanceMatrix.needsUpdate = true;
    carCabinInst.instanceMatrix.needsUpdate = true;
    carGlassInst.instanceMatrix.needsUpdate = true;

    // River ships gliding softly
    for (let i = 0; i < boats.length; i++) {
      const b = boats[i];
      b.group.position.z = b.baseZ + Math.sin(elapsed * 0.04 * b.speed) * b.range;
    }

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
    for (const d of disposables) {
      d.dispose();
    }
  };

  return {
    root,
    curve,
    totalLengthM,
    stations,
    traffic,
    boats,
    buildingMat,
    buildingLitMat,
    streetLightBulbs,
    rainLines,
    waterMesh,
    waterTexture: waterTex,
    cloudsGroup,
    setDoorProgressForStation,
    setInboundDoorProgressForStation,
    setStopMarkersVisible,
    setNightMode,
    setGraphicsConfig,
    updateWorld,
    dispose,
  };
}
