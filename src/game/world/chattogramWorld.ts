import * as THREE from 'three';
import type { LineDef, StationDef } from '../systems/types';
import {
  createBuildingFacadeTexture,
  createCanopyPanelTexture,
  createConcreteTexture,
  createPlatformTileTexture,
  createRoadAsphaltTexture,
  createStationSignTexture,
  createTerrainGrassTexture,
  createWaterTexture,
} from '../textures/proceduralTextures';

import { CAR_SPACING, DOOR_OFFSETS_Z, DOOR_OPENING_WIDTH } from '../models/monorail';

/**
 * Exact station-local Z positions of all 8 monorail right-side doorways when lead Car 0
 * is stopped at station.local_z = 0 (car local -Z faces forward along station +Z).
 */
export const PSD_DOOR_Z: number[] = [3, 2, 1, 0].flatMap((carIdx) =>
  [...DOOR_OFFSETS_Z].map((dz) => Number((-carIdx * CAR_SPACING - dz).toFixed(2)))
).sort((a, b) => a - b);

export interface CommuterFigure {
  root: THREE.Group;
  body: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
}

export function createCommuterFigure(
  shirtHex: number,
  pantsHex = 0x26313a,
  skinHex = 0xc68e67,
  seated = false
): CommuterFigure {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const skinMat = new THREE.MeshStandardMaterial({ color: skinHex, roughness: 0.68, metalness: 0.02 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: shirtHex, roughness: 0.78, metalness: 0.04 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: pantsHex, roughness: 0.85, metalness: 0.03 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x1b1a1c, roughness: 0.9 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0x181c20, roughness: 0.65 });

  // When seated === true, root origin sits directly on the seat cushion top (y = SEAT_TOP_Y = 1.31)
  // so torso rests on bench, thighs extend horizontally (+Z), and lower legs/shoes drop to floor (-0.48m).
  const hipOffsetY = seated ? -0.78 : 0;
  body.position.y = hipOffsetY;

  // Smooth rounded architectural commuter torso
  const torso = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.175, 0.34, 6, 12),
    shirtMat
  );
  torso.scale.set(1.16, 1.0, 0.72);
  torso.position.y = 1.15;
  torso.castShadow = true;
  body.add(torso);

  // Tailored hip / waist transition
  const waist = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.165, 0.16, 12),
    pantsMat
  );
  waist.scale.set(1.08, 1.0, 0.74);
  waist.position.y = 0.87;
  body.add(waist);

  // Neck + rounded head + sculpted hair cap
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.068, 0.1, 10), skinMat);
  neck.position.y = 1.47;
  body.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.138, 14, 12), skinMat);
  head.scale.set(0.95, 1.06, 0.98);
  head.position.y = 1.63;
  head.castShadow = true;
  body.add(head);

  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.145, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
    hairMat
  );
  hair.scale.set(0.97, 1.06, 1.0);
  hair.position.set(0, 1.652, -0.012);
  body.add(hair);

  // Hinged rounded arms
  const makeArm = (side: -1 | 1): THREE.Group => {
    const g = new THREE.Group();
    g.position.set(side * 0.245, 1.38, 0);
    const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.18, 4, 8), shirtMat);
    sleeve.position.y = -0.12;
    g.add(sleeve);
    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.044, 0.2, 4, 8), skinMat);
    forearm.position.y = -0.34;
    g.add(forearm);
    if (seated) {
      g.rotation.x = -0.52;
      g.rotation.z = side * 0.08;
    }
    body.add(g);
    return g;
  };
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  // Hinged tapered legs + rounded shoes (bent 90° forward when seated)
  const makeLeg = (side: -1 | 1): THREE.Group => {
    const g = new THREE.Group();
    g.position.set(side * 0.098, 0.82, 0);
    if (seated) {
      // Horizontal thigh forward (+Z) over bench front edge
      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.074, 0.064, 0.42, 10), pantsMat);
      thigh.rotation.x = Math.PI / 2;
      thigh.position.set(0, 0.04, 0.2);
      g.add(thigh);
      // Bent knee dropping vertically down toward cabin floor (y = 0.83 => local -0.48)
      const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.052, 0.42, 10), pantsMat);
      shin.position.set(0, -0.17, 0.39);
      g.add(shin);
      const shoe = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.12, 4, 8), shoeMat);
      shoe.rotation.x = Math.PI / 2;
      shoe.position.set(0, -0.41, 0.44);
      g.add(shoe);
    } else {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.058, 0.72, 10), pantsMat);
      leg.position.y = -0.36;
      leg.castShadow = true;
      g.add(leg);
      const shoe = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.12, 4, 8), shoeMat);
      shoe.rotation.x = Math.PI / 2;
      shoe.position.set(0, -0.76, 0.045);
      g.add(shoe);
    }
    body.add(g);
    return g;
  };
  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);

  return { root, body, leftArm, rightArm, leftLeg, rightLeg };
}

export interface WalkingPlatformNpc {
  figure: CommuterFigure;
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
  group: THREE.Group;
  psdDoors: { left: THREE.Group; right: THREE.Group; closedOffset: number }[];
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
  setStopMarkersVisible: (visible: boolean) => void;
  setNightMode: (isNight: boolean) => void;
  updateWorld: (dt: number, elapsed: number, isRaining: boolean, rainCenter: THREE.Vector3) => void;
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
  });
  const groundMat = new THREE.MeshStandardMaterial({
    map: grassTex,
    color: 0xd6e2cd,
    roughness: 0.97,
    metalness: 0.0,
    envMapIntensity: 0.28,
  });
  const hillMat = new THREE.MeshStandardMaterial({
    map: hillGrassTex,
    color: 0xbcd1ae,
    roughness: 0.96,
    metalness: 0.0,
    envMapIntensity: 0.28,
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
  const canopyMat = new THREE.MeshPhysicalMaterial({
    map: canopyTex,
    color: 0xeef3f5,
    roughness: 0.3,
    metalness: 0.38,
    clearcoat: 0.55,
    clearcoatRoughness: 0.3,
    side: THREE.DoubleSide,
    envMapIntensity: 1.05,
  });
  const skylightMat = new THREE.MeshPhysicalMaterial({
    color: 0xb7e4f2,
    roughness: 0.06,
    metalness: 0.22,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    transparent: true,
    opacity: 0.48,
    side: THREE.DoubleSide,
    depthWrite: false,
    envMapIntensity: 1.45,
  });
  const psdGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x89cbe0,
    roughness: 0.05,
    metalness: 0.24,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
    envMapIntensity: 1.45,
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

  // 1. Expansive Ground Plane (lush tropical green fading into horizon fog)
  const groundPlane = new THREE.Mesh(new THREE.PlaneGeometry(5200, 5200), groundMat);
  groundPlane.rotation.x = -Math.PI / 2;
  groundPlane.position.y = -0.05;
  groundPlane.receiveShadow = true;
  root.add(groundPlane);

  // 2. Elevated Straddle-Beam Viaduct & Road Ribbon Below
  const segCount = 190;
  const _p = new THREE.Vector3();
  const _t = new THREE.Vector3();
  const _right = new THREE.Vector3();
  const _up = new THREE.Vector3(0, 1, 0);

  // Build continuous straddle concrete guideway beam segments + road deck below
  const beamPositions: number[] = [];
  const beamUvs: number[] = [];
  const beamIndices: number[] = [];

  const roadPositions: number[] = [];
  const roadUvs: number[] = [];
  const roadIndices: number[] = [];

  const beamHalfW = 0.56;
  const beamTop = 0.0;
  const beamBot = -1.65;
  const roadHalfW = 14.5;

  // Real-meter UV repeats so concrete beam joints pass every 4m and road dashes feel crisp at speed
  const beamRepeatLen = Math.max(60, Math.round(totalLengthM / 8));
  const roadRepeatLen = Math.max(60, Math.round(totalLengthM / 18));

  for (let i = 0; i <= segCount; i++) {
    const u = i / segCount;
    curve.getPointAt(u, _p);
    curve.getTangentAt(u, _t).normalize();
    _right.crossVectors(_t, _up).normalize();

    // Viaduct beam cross-section vertices (4 top/side points per station)
    const lx = _p.x - _right.x * beamHalfW;
    const lz = _p.z - _right.z * beamHalfW;
    const rx = _p.x + _right.x * beamHalfW;
    const rz = _p.z + _right.z * beamHalfW;

    beamPositions.push(
      lx, _p.y + beamTop, lz,
      rx, _p.y + beamTop, rz,
      rx, _p.y + beamBot, rz,
      lx, _p.y + beamBot, lz
    );
    beamUvs.push(
      0, u * beamRepeatLen,
      1, u * beamRepeatLen,
      1, u * beamRepeatLen,
      0, u * beamRepeatLen
    );

    // Road ribbon directly below the elevated track at y = 0.02
    const rlx = _p.x - _right.x * roadHalfW;
    const rlz = _p.z - _right.z * roadHalfW;
    const rrx = _p.x + _right.x * roadHalfW;
    const rrz = _p.z + _right.z * roadHalfW;
    roadPositions.push(rlx, 0.04, rlz, rrx, 0.04, rrz);
    roadUvs.push(0, u * roadRepeatLen, 1, u * roadRepeatLen);

    if (i < segCount) {
      const b = i * 4;
      // Top face
      beamIndices.push(b, b + 1, b + 5, b, b + 5, b + 4);
      // Right face
      beamIndices.push(b + 1, b + 2, b + 6, b + 1, b + 6, b + 5);
      // Bottom face
      beamIndices.push(b + 2, b + 3, b + 7, b + 2, b + 7, b + 6);
      // Left face
      beamIndices.push(b + 3, b, b + 4, b + 3, b + 4, b + 7);

      const r = i * 2;
      roadIndices.push(r, r + 1, r + 3, r, r + 3, r + 2);
    }
  }

  const beamGeo = new THREE.BufferGeometry();
  beamGeo.setAttribute('position', new THREE.Float32BufferAttribute(beamPositions, 3));
  beamGeo.setAttribute('uv', new THREE.Float32BufferAttribute(beamUvs, 2));
  beamGeo.setIndex(beamIndices);
  beamGeo.computeVertexNormals();
  const beamMesh = new THREE.Mesh(beamGeo, concreteMat);
  beamMesh.receiveShadow = true;
  beamMesh.castShadow = true;
  root.add(beamMesh);
  disposables.push(beamGeo);

  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadPositions, 3));
  roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUvs, 2));
  roadGeo.setIndex(roadIndices);
  roadGeo.computeVertexNormals();
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  root.add(roadMesh);
  disposables.push(roadGeo);

  // Sculpted concrete Y-shaped viaduct piers & median streetlamps
  const pierStemGeo = new THREE.BoxGeometry(1.75, 1, 1.55);
  const pierCapGeo = new THREE.BoxGeometry(2.85, 1.05, 1.85);
  const lampPoleGeo = new THREE.CylinderGeometry(0.08, 0.12, 6.2, 6);
  const lampArmGeo = new THREE.BoxGeometry(3.2, 0.1, 0.12);
  const lampHeadGeo = new THREE.BoxGeometry(0.55, 0.14, 0.28);
  disposables.push(pierStemGeo, pierCapGeo, lampPoleGeo, lampArmGeo, lampHeadGeo);

  const pierCount = Math.max(96, Math.round(totalLengthM / 20));
  const dummy = new THREE.Object3D();
  const pierInst = new THREE.InstancedMesh(pierStemGeo, concreteMat, pierCount);
  const capInst = new THREE.InstancedMesh(pierCapGeo, beamSideMat, pierCount);
  const lampInst = new THREE.InstancedMesh(lampPoleGeo, steelMat, pierCount);
  const lampArmInst = new THREE.InstancedMesh(lampArmGeo, steelMat, pierCount);
  const bulbInst = new THREE.InstancedMesh(lampHeadGeo, bulbMat, pierCount * 2);

  let bulbIdx = 0;
  for (let i = 0; i < pierCount; i++) {
    const u = (i + 0.5) / pierCount;
    curve.getPointAt(u, _p);
    curve.getTangentAt(u, _t).normalize();
    const angleY = Math.atan2(_t.x, _t.z);
    const stemH = Math.max(4, _p.y - 1.9);

    dummy.position.set(_p.x, stemH / 2, _p.z);
    dummy.rotation.set(0, angleY, 0);
    dummy.scale.set(1, stemH, 1);
    dummy.updateMatrix();
    pierInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(_p.x, _p.y - 1.85, _p.z);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    capInst.setMatrixAt(i, dummy.matrix);

    // Streetlamp along boulevard edge (every ~20m alternating sides for strong peripheral speed)
    _right.crossVectors(_t, _up).normalize();
    const side = i % 2 === 0 ? 1 : -1;
    const lx = _p.x + _right.x * (13.4 * side);
    const lz = _p.z + _right.z * (13.4 * side);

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
  pierInst.castShadow = true;
  pierInst.receiveShadow = true;
  pierInst.computeBoundingSphere();
  capInst.computeBoundingSphere();
  lampInst.computeBoundingSphere();
  lampArmInst.computeBoundingSphere();
  bulbInst.computeBoundingSphere();
  root.add(pierInst, capInst, lampInst, lampArmInst, bulbInst);

  // High-frequency trackside speed marker posts every ~16m right along the guideway edge
  const markerCount = Math.max(120, Math.round(totalLengthM / 16));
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
    curve.getTangentAt(u, _t).normalize();
    _right.crossVectors(_t, _up).normalize();
    const angleY = Math.atan2(_t.x, _t.z);

    for (const side of [-1, 1]) {
      const mx = _p.x + _right.x * 2.25 * side;
      const mz = _p.z + _right.z * 2.25 * side;
      dummy.position.set(mx, _p.y + 0.55, mz);
      dummy.rotation.set(0, angleY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      markerPostInst.setMatrixAt(mIdx, dummy.matrix);

      dummy.position.set(mx, _p.y + 1.15, mz);
      dummy.updateMatrix();
      markerCapInst.setMatrixAt(mIdx, dummy.matrix);
      mIdx++;
    }
  }
  markerPostInst.computeBoundingSphere();
  markerCapInst.computeBoundingSphere();
  root.add(markerPostInst, markerCapInst);

  // 3. Arched Skylight Elevated Stations (aligned so all 4 cars & 8 PSDs match millimetrically!)
  const stations: StationInstance[] = [];
  const stationLen = 60;
  const stationZMin = -48;
  const stationZMax = 12;
  const stationZCenter = (stationZMin + stationZMax) * 0.5; // -18
  const platWidth = 6.2;

  const psdFrameMat = new THREE.MeshStandardMaterial({
    color: 0x20292f,
    roughness: 0.32,
    metalness: 0.78,
    envMapIntensity: 1.15,
  });
  const psdTrimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(line.colorHex),
    roughness: 0.36,
    metalness: 0.3,
  });
  const psdHeaderMat = new THREE.MeshStandardMaterial({
    color: 0x162229,
    roughness: 0.4,
    metalness: 0.6,
  });
  const safetyGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x8fd6e8,
    transparent: true,
    opacity: 0.34,
    roughness: 0.08,
    metalness: 0.05,
    reflectivity: 0.8,
  });
  const liftGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x6ec3d8,
    transparent: true,
    opacity: 0.4,
    roughness: 0.06,
    metalness: 0.12,
    envMapIntensity: 1.3,
  });
  const stairTreadMat = new THREE.MeshStandardMaterial({
    color: 0x3b4852,
    roughness: 0.72,
    metalness: 0.25,
  });
  // Crisp LIFT / লিফট indicator signboard texture shared across all stations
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
  disposables.push(
    psdFrameMat,
    psdTrimMat,
    psdHeaderMat,
    safetyGlassMat,
    liftGlassMat,
    stairTreadMat,
    liftSignTex,
    liftSignMat
  );

  const walkingNpcs: WalkingPlatformNpc[] = [];

  for (const sDef of line.stations) {
    const pos = curve.getPointAt(sDef.t);
    const tan = curve.getTangentAt(sDef.t).normalize();
    const yaw = Math.atan2(tan.x, tan.z);

    const g = new THREE.Group();
    g.position.copy(pos);
    g.rotation.y = yaw;

    // Main boarding platform concrete deck on station -X side (faces train right side +X)
    // Surface top sits cleanly at y = 0.71..0.72, slightly below monorail floor top (0.83)
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(platWidth, 0.72, stationLen),
      platformMat
    );
    deck.position.set(-(platWidth / 2 + 1.72), 0.36, stationZCenter);
    deck.receiveShadow = true;
    deck.castShadow = true;
    g.add(deck);

    // Opposite narrow maintenance/emergency walkway (+X)
    const deckR = new THREE.Mesh(
      new THREE.BoxGeometry(4.2, 0.72, stationLen),
      platformMat
    );
    deckR.position.set(3.82, 0.36, stationZCenter);
    deckR.receiveShadow = true;
    g.add(deckR);

    // Under-station structural girder & pillars grounded to street
    const girder = new THREE.Mesh(
      new THREE.BoxGeometry(14.6, 1.4, stationLen - 2),
      beamSideMat
    );
    girder.position.set(-0.8, -0.75, stationZCenter);
    g.add(girder);

    for (const pz of [-40, -18, 4]) {
      for (const px of [-5.8, 4.2]) {
        const stCol = new THREE.Mesh(
          new THREE.BoxGeometry(1.3, pos.y + 0.5, 1.3),
          concreteMat
        );
        stCol.position.set(px, -pos.y / 2 - 0.5, pz);
        g.add(stCol);
      }
    }

    // Yellow tactile safety strip along platform edge
    const tactile = new THREE.Mesh(
      new THREE.BoxGeometry(0.55, 0.03, stationLen - 1.5),
      tactileYellowMat
    );
    tactile.position.set(-2.36, 0.735, stationZCenter);
    g.add(tactile);

    // Arched Steel Canopy Roof Ribs & Skylight spanning full 4-car station length
    const archRadius = 8.4;
    const archCenterX = -0.85;
    const archBaseY = 0.72;
    for (let z = stationZMin + 2; z <= stationZMax - 2; z += 7.5) {
      const arch = new THREE.Mesh(
        new THREE.TorusGeometry(archRadius, 0.24, 10, 30, Math.PI),
        steelMat
      );
      arch.position.set(archCenterX, archBaseY, z);
      g.add(arch);
    }

    // Barrel-vault roof shells along Z centered at stationZCenter
    const buildVaultStrip = (
      startAngle: number,
      endAngle: number,
      mat: THREE.Material
    ): THREE.Mesh => {
      const segs = 14;
      const posArr: number[] = [];
      const idxArr: number[] = [];
      const r = archRadius + 0.14;
      const z0 = stationZMin - 0.5;
      const z1 = stationZMax + 0.5;
      for (let s = 0; s <= segs; s++) {
        const a = startAngle + (endAngle - startAngle) * (s / segs);
        const x = archCenterX + Math.cos(a) * r;
        const y = archBaseY + Math.sin(a) * r;
        posArr.push(x, y, z0, x, y, z1);
        if (s < segs) {
          const i0 = s * 2;
          idxArr.push(i0, i0 + 1, i0 + 3, i0, i0 + 3, i0 + 2);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
      geo.setIndex(idxArr);
      geo.computeVertexNormals();
      disposables.push(geo);
      return new THREE.Mesh(geo, mat);
    };

    g.add(buildVaultStrip(Math.PI * 0.04, Math.PI * 0.37, canopyMat));
    g.add(buildVaultStrip(Math.PI * 0.37, Math.PI * 0.63, skylightMat));
    g.add(buildVaultStrip(Math.PI * 0.63, Math.PI * 0.96, canopyMat));

    // Full-perimeter waist-high glass & stainless-steel safety railings along ALL open platform edges
    const railH = 1.12;
    const deckTopY = 0.72;
    const addGlassRailingSegment = (
      x0: number,
      z0: number,
      x1: number,
      z1: number
    ) => {
      const dx = x1 - x0;
      const dz = z1 - z0;
      const len = Math.hypot(dx, dz);
      if (len < 0.25) return;
      const cx = (x0 + x1) * 0.5;
      const cz = (z0 + z1) * 0.5;
      const ang = Math.atan2(dx, dz);

      const segGroup = new THREE.Group();
      segGroup.position.set(cx, deckTopY, cz);
      segGroup.rotation.y = ang;

      // Tempered glass panel
      const glassPanel = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, railH - 0.16, len - 0.12),
        safetyGlassMat
      );
      glassPanel.position.y = railH * 0.5 + 0.02;
      segGroup.add(glassPanel);

      // Brushed steel top handrail & bottom shoe channel
      const handrail = new THREE.Mesh(
        new THREE.BoxGeometry(0.11, 0.08, len),
        steelMat
      );
      handrail.position.y = railH;
      segGroup.add(handrail);

      const baseShoe = new THREE.Mesh(
        new THREE.BoxGeometry(0.12, 0.1, len),
        psdFrameMat
      );
      baseShoe.position.y = 0.05;
      segGroup.add(baseShoe);

      // Vertical stanchion posts every ~3.5m
      const postCount = Math.max(2, Math.round(len / 3.5) + 1);
      for (let pi = 0; pi < postCount; pi++) {
        const pz = -len * 0.5 + (len * pi) / (postCount - 1);
        const post = new THREE.Mesh(
          new THREE.BoxGeometry(0.085, railH + 0.04, 0.085),
          steelMat
        );
        post.position.set(0, railH * 0.5, pz);
        segGroup.add(post);
      }

      g.add(segGroup);
    };

    // Outer left edge (-X) with clean openings for Staircase (-26.6..-24.2) and Elevator (-14.2..-12.0)
    addGlassRailingSegment(-7.8, stationZMin + 0.15, -7.8, -26.6);
    addGlassRailingSegment(-7.8, -24.2, -7.8, -14.2);
    addGlassRailingSegment(-7.8, -12.0, -7.8, stationZMax - 0.15);
    // Front & rear ends of the main boarding platform
    addGlassRailingSegment(-7.8, stationZMax - 0.12, -1.86, stationZMax - 0.12);
    addGlassRailingSegment(-7.8, stationZMin + 0.12, -1.86, stationZMin + 0.12);
    // Opposite maintenance/emergency deck (+X) outer edge & both ends
    addGlassRailingSegment(5.84, stationZMin + 0.15, 5.84, stationZMax - 0.15);
    addGlassRailingSegment(1.78, stationZMax - 0.12, 5.84, stationZMax - 0.12);
    addGlassRailingSegment(1.78, stationZMin + 0.12, 5.84, stationZMin + 0.12);

    // Staircase / Escalator Ramp descending from elevated concourse down to street level
    const verticalDrop = pos.y + deckTopY;
    const stairLanding = new THREE.Mesh(
      new THREE.BoxGeometry(2.3, 0.48, 2.6),
      concreteMat
    );
    stairLanding.position.set(-8.95, deckTopY - 0.24, -25.4);
    g.add(stairLanding);
    addGlassRailingSegment(-10.05, -26.7, -10.05, -24.1);
    addGlassRailingSegment(-10.05, -24.1, -7.85, -24.1);

    const stairLenHoriz = 12.2;
    const slopeLen = Math.hypot(stairLenHoriz, verticalDrop);
    const slopeAngle = Math.atan2(verticalDrop, stairLenHoriz);
    const stairGroup = new THREE.Group();
    stairGroup.position.set(-8.95, deckTopY - verticalDrop * 0.5, -26.7 - stairLenHoriz * 0.5);
    stairGroup.rotation.x = -slopeAngle;

    const stairStringer = new THREE.Mesh(
      new THREE.BoxGeometry(2.15, 0.5, slopeLen),
      concreteMat
    );
    stairGroup.add(stairStringer);

    const treadCount = 18;
    for (let ti = 0; ti < treadCount; ti++) {
      const f = (ti / (treadCount - 1)) - 0.5;
      const tread = new THREE.Mesh(
        new THREE.BoxGeometry(1.92, 0.08, 0.42),
        stairTreadMat
      );
      tread.position.set(0, 0.28, f * (slopeLen - 0.8));
      stairGroup.add(tread);
    }

    for (const sx of [-1.02, 1.02]) {
      const sideGlass = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.96, slopeLen),
        safetyGlassMat
      );
      sideGlass.position.set(sx, 0.72, 0);
      stairGroup.add(sideGlass);
      const sideRail = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 0.1, slopeLen + 0.1),
        psdTrimMat
      );
      sideRail.position.set(sx, 1.22, 0);
      stairGroup.add(sideRail);
    }
    g.add(stairGroup);

    // Glass-sided Elevator / Lift Shaft with brushed steel frame, glowing indicator & LIFT sign
    const liftH = pos.y + 3.95;
    const liftX = -8.98;
    const liftZ = -13.1;
    const liftW = 2.3;
    const liftGroup = new THREE.Group();
    liftGroup.position.set(liftX, -pos.y + liftH * 0.5, liftZ);

    // Translucent glass enclosure walls
    const liftGlass = new THREE.Mesh(
      new THREE.BoxGeometry(liftW - 0.16, liftH - 0.5, liftW - 0.16),
      liftGlassMat
    );
    liftGroup.add(liftGlass);

    // Corner steel structural columns
    for (const cx of [-liftW * 0.5, liftW * 0.5]) {
      for (const cz of [-liftW * 0.5, liftW * 0.5]) {
        const col = new THREE.Mesh(
          new THREE.BoxGeometry(0.18, liftH, 0.18),
          steelMat
        );
        col.position.set(cx, 0, cz);
        liftGroup.add(col);
      }
    }
    // Teal roof cap & illuminated indicator box
    const liftCap = new THREE.Mesh(
      new THREE.BoxGeometry(liftW + 0.35, 0.42, liftW + 0.35),
      psdTrimMat
    );
    liftCap.position.y = liftH * 0.5 + 0.1;
    liftGroup.add(liftCap);

    // Lift cab suspended slightly near deck height inside the glass shaft
    const cab = new THREE.Mesh(
      new THREE.BoxGeometry(liftW - 0.5, 2.2, liftW - 0.5),
      psdFrameMat
    );
    cab.position.y = (deckTopY + 1.1) - (-pos.y + liftH * 0.5);
    liftGroup.add(cab);

    // Crisp LIFT / লিফট signboards facing platform (+X), street (-X), and approach (-Z) clearly below canopy cap
    const signTopLocalY = (deckTopY + 2.55) - (-pos.y + liftH * 0.5);
    const signIn = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.72), liftSignMat);
    signIn.position.set(liftW * 0.5 + 0.06, signTopLocalY, 0);
    signIn.rotation.y = Math.PI / 2;
    liftGroup.add(signIn);

    const signOut = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.72), liftSignMat);
    signOut.position.set(-liftW * 0.5 - 0.06, signTopLocalY, 0);
    signOut.rotation.y = -Math.PI / 2;
    liftGroup.add(signOut);

    const signApproach = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.72), liftSignMat);
    signApproach.position.set(0, signTopLocalY, -liftW * 0.5 - 0.06);
    signApproach.rotation.y = Math.PI;
    liftGroup.add(signApproach);

    // Illuminated floor indicator strip
    const indicatorBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.22, 0.55),
      new THREE.MeshBasicMaterial({ color: 0x38f2c2 })
    );
    indicatorBox.position.set(liftW * 0.5 + 0.05, signTopLocalY - 0.58, 0);
    liftGroup.add(indicatorBox);

    g.add(liftGroup);

    // Bilingual Teal Station Signboards (English & Bangla)
    const signTex = createStationSignTexture(sDef.name, sDef.bangla, line.colorHex, maxAnisotropy);
    disposables.push(signTex);
    const signMat = new THREE.MeshBasicMaterial({ map: signTex });
    disposables.push(signMat);

    for (const sz of [-34, -18, -2]) {
      const signBoard = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.35, 4.6), signMat);
      signBoard.position.set(-6.9, 4.55, sz);
      g.add(signBoard);
    }
    const portalSign = new THREE.Mesh(new THREE.BoxGeometry(6.8, 1.65, 0.25), signMat);
    portalSign.position.set(-0.85, 7.2, stationZMax + 0.2);
    g.add(portalSign);
    const portalSignBack = new THREE.Mesh(new THREE.BoxGeometry(6.8, 1.65, 0.25), signMat);
    portalSignBack.position.set(-0.85, 7.2, stationZMin - 0.2);
    g.add(portalSignBack);

    // Platform Screen Doors (PSDs) EXACTLY aligned to all 8 doorways of Cars 0–3!
    const psdDoors: { left: THREE.Group; right: THREE.Group; closedOffset: number }[] = [];
    const psdX = -1.82;
    const psdBottomY = 0.72;
    const psdHeight = 2.38;
    const psdMidY = psdBottomY + psdHeight * 0.5;
    const doorHalfOpen = DOOR_OPENING_WIDTH * 0.5; // 0.80m
    const leafW = doorHalfOpen; // 0.80m wide each

    // Continuous slim top header lintel rail running above all PSD panels
    const headerRail = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.2, stationLen - 0.8),
      psdHeaderMat
    );
    headerRail.position.set(psdX, psdBottomY + psdHeight + 0.1, stationZCenter);
    g.add(headerRail);

    const headerAccent = new THREE.Mesh(
      new THREE.BoxGeometry(0.2, 0.08, stationLen - 0.8),
      psdTrimMat
    );
    headerAccent.position.set(psdX, psdBottomY + psdHeight + 0.04, stationZCenter);
    g.add(headerAccent);

    // Helper: add a fixed PSD glass wall section strictly outside doorway openings
    const addFixedPsd = (zStart: number, zEnd: number) => {
      const segLen = zEnd - zStart;
      if (segLen <= 0.12) return;
      const cz = (zStart + zEnd) * 0.5;
      const panel = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, psdHeight - 0.12, segLen - 0.08),
        psdGlassMat
      );
      panel.position.set(psdX, psdMidY, cz);
      g.add(panel);

      // Vertical frame mullions at both ends
      for (const ez of [zStart + 0.06, zEnd - 0.06]) {
        const mullion = new THREE.Mesh(
          new THREE.BoxGeometry(0.14, psdHeight, 0.1),
          psdFrameMat
        );
        mullion.position.set(psdX, psdMidY, ez);
        g.add(mullion);
      }

      // Low metallic kickplate at bottom of fixed glass
      const kick = new THREE.Mesh(
        new THREE.BoxGeometry(0.12, 0.18, segLen),
        psdFrameMat
      );
      kick.position.set(psdX, psdBottomY + 0.09, cz);
      g.add(kick);
    };

    const buildPsdLeaf = (): THREE.Group => {
      const leaf = new THREE.Group();
      const glass = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, psdHeight - 0.24, leafW - 0.08),
        psdGlassMat
      );
      glass.position.y = psdMidY + 0.04;
      leaf.add(glass);
      // Outer metallic stiles & bottom kickplate
      const railBot = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.16, leafW), psdFrameMat);
      railBot.position.y = psdBottomY + 0.08;
      leaf.add(railBot);
      const railTop = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.1, leafW), psdFrameMat);
      railTop.position.y = psdBottomY + psdHeight - 0.06;
      leaf.add(railTop);
      const stileInner = new THREE.Mesh(new THREE.BoxGeometry(0.09, psdHeight - 0.1, 0.06), psdFrameMat);
      stileInner.position.set(0, psdMidY, leafW * 0.5 - 0.03);
      leaf.add(stileInner);
      const stileOuter = new THREE.Mesh(new THREE.BoxGeometry(0.09, psdHeight - 0.1, 0.06), psdFrameMat);
      stileOuter.position.set(0, psdMidY, -leafW * 0.5 + 0.03);
      leaf.add(stileOuter);
      // High-visibility safety stripe across waist height
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, leafW - 0.06), psdTrimMat);
      stripe.position.y = psdBottomY + 1.05;
      leaf.add(stripe);
      return leaf;
    };

    let cursorZ = stationZMin + 0.5;
    for (const doorZ of PSD_DOOR_Z) {
      addFixedPsd(cursorZ, doorZ - doorHalfOpen);

      // Twin sliding PSD leaves set slightly platform-side (-0.08m) so they slide cleanly behind fixed glass!
      const dL = buildPsdLeaf();
      dL.position.set(psdX - 0.08, 0, doorZ - leafW * 0.5);
      g.add(dL);

      const dR = buildPsdLeaf();
      dR.position.set(psdX - 0.08, 0, doorZ + leafW * 0.5);
      g.add(dR);

      psdDoors.push({ left: dL, right: dR, closedOffset: doorZ });
      cursorZ = doorZ + doorHalfOpen;
    }
    addFixedPsd(cursorZ, stationZMax - 0.5);

    // Glowing teal Stopping Zone Target Marker aligned at station z = 0 (Car 0 front target)
    const stopMarker = new THREE.Mesh(
      new THREE.BoxGeometry(3.8, 0.14, 3.0),
      new THREE.MeshBasicMaterial({
        color: 0x26e0cf,
        transparent: true,
        opacity: 0.65,
      })
    );
    stopMarker.position.set(0, 0.08, 0);
    g.add(stopMarker);

    // Ambient waiting Bangladeshi NPC commuters along platform (outside doorway clearance paths)
    const attireColors = [0x2a6f97, 0xd94848, 0x2d6a4f, 0xe9a13b, 0x6c4c9e, 0xeef3f5];
    const waitingSpots: [number, number][] = [
      [-5.6, -40.5],
      [-4.9, -31.8],
      [-5.8, -25.8],
      [-4.7, -18.8],
      [-5.6, -12.8],
      [-4.9, -6.5],
      [-5.5, 0.2],
      [-4.6, 7.2],
    ];
    for (let n = 0; n < waitingSpots.length; n++) {
      const [wx, wz] = waitingSpots[n];
      const fig = createCommuterFigure(
        attireColors[(n + sDef.name.length) % attireColors.length],
        n % 2 === 0 ? 0x24303a : 0x3b352c
      );
      fig.root.position.set(wx, 0.72, wz);
      fig.root.rotation.y = Math.PI / 2; // Facing the train doors
      g.add(fig.root);
    }

    // Multiple animated station NPCs walking smoothly back & forth along every platform
    const walkSpecs: { x: number; baseZ: number; range: number; speed: number; dir: 1 | -1 }[] = [
      { x: -4.25, baseZ: -32.0, range: 6.2, speed: 1.25, dir: 1 },
      { x: -5.35, baseZ: -17.5, range: 5.5, speed: 1.1, dir: -1 },
      { x: -4.15, baseZ: -3.5, range: 5.2, speed: 1.35, dir: 1 },
      { x: -5.65, baseZ: -26.0, range: 4.5, speed: 1.05, dir: -1 },
    ];
    walkSpecs.forEach((ws, wi) => {
      const fig = createCommuterFigure(
        attireColors[(wi * 2 + sDef.name.length + 1) % attireColors.length],
        wi % 2 === 0 ? 0x22303c : 0x3f362c
      );
      fig.root.position.set(ws.x, 0.72, ws.baseZ);
      fig.root.rotation.y = ws.dir === 1 ? 0 : Math.PI;
      g.add(fig.root);
      walkingNpcs.push({
        figure: fig,
        x: ws.x,
        baseZ: ws.baseZ,
        range: ws.range,
        speed: ws.speed,
        phase: wi * 1.7 + sDef.name.length * 0.4,
        dir: ws.dir,
      });
    });

    root.add(g);
    stations.push({
      def: sDef,
      distanceM: sDef.t * totalLengthM,
      group: g,
      psdDoors,
      stopMarker,
    });
  }

  // 4. Instanced Chattogram Pastel Apartment Blocks (offset nicely outside the boulevard)
  const bldgGeo = new THREE.BoxGeometry(1, 1, 1);
  bldgGeo.translate(0, 0.5, 0);
  const bldgCount = 210;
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
  while (placed < bldgCount && attempts < 1600) {
    attempts++;
    const u = Math.random();
    curve.getPointAt(u, _p);
    curve.getTangentAt(u, _t).normalize();
    _right.crossVectors(_t, _up).normalize();
    const side = placed % 2 === 0 ? 1 : -1;
    // Keep wide open view over Karnaphuli River on +X side in southern corridor
    if (side === 1 && u > 0.72) continue;

    const lateralDist = 26 + Math.random() * 68;
    const bx = _p.x + _right.x * lateralDist * side;
    const bz = _p.z + _right.z * lateralDist * side;

    const w = 10 + Math.random() * 14;
    const d = 10 + Math.random() * 15;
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
  bldgInst.receiveShadow = true;
  bldgInst.castShadow = true;
  if (bldgInst.instanceColor) bldgInst.instanceColor.needsUpdate = true;
  bldgInst.computeBoundingSphere();
  roofInst.computeBoundingSphere();
  root.add(bldgInst, roofInst);
  disposables.push(bldgGeo, rooftopGeo);

  // 5. Lush Multi-Cluster Tropical Rain Trees & Median Shrubs (InstancedMesh)
  const trunkGeo = new THREE.CylinderGeometry(0.24, 0.42, 6.2, 7);
  trunkGeo.translate(0, 3.1, 0);
  const foliageGeo = new THREE.DodecahedronGeometry(3.2, 1);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x543f2f, roughness: 0.95 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88 });
  disposables.push(trunkGeo, foliageGeo, trunkMat, leafMat);

  const treeCount = 260;
  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const crownInst = new THREE.InstancedMesh(foliageGeo, leafMat, treeCount * 3);
  const leafTints = [
    new THREE.Color('#2f6e2d'),
    new THREE.Color('#3f8236'),
    new THREE.Color('#265928'),
    new THREE.Color('#4f943a'),
  ];

  let cIdx = 0;
  for (let i = 0; i < treeCount; i++) {
    const u = Math.random();
    curve.getPointAt(u, _p);
    curve.getTangentAt(u, _t).normalize();
    _right.crossVectors(_t, _up).normalize();
    const side = i % 2 === 0 ? 1 : -1;
    const dist = 16.8 + Math.random() * 58;
    const tx = _p.x + _right.x * dist * side;
    const tz = _p.z + _right.z * dist * side;
    const s = 0.78 + Math.random() * 0.65;

    dummy.position.set(tx, 0, tz);
    dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);

    // 3 overlapping organic foliage lobes per rain tree
    const lobes: [number, number, number, number][] = [
      [0, 6.8 * s, 0, 1.35],
      [-2.1 * s, 5.7 * s, 1.2 * s, 0.95],
      [2.0 * s, 5.9 * s, -1.1 * s, 1.0],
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
  }
  crownInst.count = cIdx;
  if (crownInst.instanceColor) crownInst.instanceColor.needsUpdate = true;
  trunkInst.computeBoundingSphere();
  crownInst.computeBoundingSphere();
  root.add(trunkInst, crownInst);

  // 6. Rolling Green Chattogram Hills & Telecom Towers (closer skyline matching reference #5!)
  const hillGeo = new THREE.SphereGeometry(1, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5);
  const hillsData: [number, number, number, number, number][] = [
    [-165, 920, 130, 52, 190],
    [-175, 520, 145, 58, 220],
    [-185, 80, 165, 68, 250],
    [-195, -420, 185, 76, 260],
    [195, 760, 150, 54, 210],
    [220, 340, 165, 58, 240],
    [18, -1580, 260, 82, 140],
  ];
  for (const [hx, hz, sx, sy, sz] of hillsData) {
    const hill = new THREE.Mesh(hillGeo, hillMat);
    hill.position.set(hx, -4, hz);
    hill.scale.set(sx, sy, sz);
    root.add(hill);
  }
  disposables.push(hillGeo);

  // Telecom tower landmark atop Batali/Tiger Pass hill
  const towerGroup = new THREE.Group();
  const towerMast = new THREE.Mesh(
    new THREE.CylinderGeometry(0.45, 2.6, 48, 4),
    new THREE.MeshStandardMaterial({ color: 0xc84337, roughness: 0.6 })
  );
  towerMast.position.y = 24;
  towerGroup.add(towerMast);
  towerGroup.position.set(-195, 48, -110);
  root.add(towerGroup);

  // 7. Shimmering Karnaphuli River & Bay of Bengal Vista (east/south corridor)
  const waterMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(680, 2600),
    new THREE.MeshPhysicalMaterial({
      map: waterTex,
      color: 0xffffff,
      roughness: 0.14,
      metalness: 0.2,
      clearcoat: 0.8,
    })
  );
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.set(365, 0.35, -720);
  root.add(waterMesh);

  // Cargo ships & river boats cruising the Karnaphuli (matching reference #3!)
  const boats: RiverBoat[] = [];
  for (let i = 0; i < 4; i++) {
    const bGroup = new THREE.Group();
    const hull = new THREE.Mesh(
      new THREE.BoxGeometry(8, 3.2, 28),
      new THREE.MeshStandardMaterial({
        color: i % 2 === 0 ? 0xa3322f : 0x1d4e68,
        roughness: 0.55,
      })
    );
    hull.position.y = 1.6;
    bGroup.add(hull);

    const bridge = new THREE.Mesh(
      new THREE.BoxGeometry(6.2, 4.5, 6.5),
      new THREE.MeshStandardMaterial({ color: 0xf4f7f8, roughness: 0.45 })
    );
    bridge.position.set(0, 5.2, -7);
    bGroup.add(bridge);

    const container = new THREE.Mesh(
      new THREE.BoxGeometry(5.6, 2.8, 12),
      new THREE.MeshStandardMaterial({ color: 0x0e7c7b, roughness: 0.6 })
    );
    container.position.set(0, 4.1, 4);
    bGroup.add(container);

    const baseZ = -480 - i * 240;
    bGroup.position.set(170 + i * 42, 0.4, baseZ);
    root.add(bGroup);
    boats.push({ group: bGroup, baseZ, speed: 4.5 + i * 1.4, range: 260 });
  }

  // 8. Shah Amanat Airport Control Tower Landmark near end of Line 1
  if (line.id === 'line1') {
    const endPt = curve.getPointAt(0.95);
    const aptGroup = new THREE.Group();
    const aptBase = new THREE.Mesh(
      new THREE.BoxGeometry(36, 9, 64),
      new THREE.MeshStandardMaterial({ color: 0xe6ecef, roughness: 0.45 })
    );
    aptBase.position.y = 4.5;
    aptGroup.add(aptBase);

    const atcShaft = new THREE.Mesh(
      new THREE.CylinderGeometry(2.8, 4.2, 34, 8),
      concreteMat
    );
    atcShaft.position.set(18, 17, -18);
    aptGroup.add(atcShaft);

    const atcCab = new THREE.Mesh(
      new THREE.CylinderGeometry(6.2, 4.2, 5.5, 8),
      new THREE.MeshStandardMaterial({ color: 0x0e7c7b, roughness: 0.2, metalness: 0.5 })
    );
    atcCab.position.set(18, 36.5, -18);
    aptGroup.add(atcCab);

    aptGroup.position.set(endPt.x - 54, 0, endPt.z);
    root.add(aptGroup);
  }

  // 9. Animated Street Traffic AI below viaduct (CNG Auto-Rickshaws, Buses, Cars!)
  const traffic: TrafficVehicle[] = [];
  const cngGreenMat = new THREE.MeshStandardMaterial({ color: 0x1e8a4c, roughness: 0.42 });
  const cngBlackMat = new THREE.MeshStandardMaterial({ color: 0x1c2124, roughness: 0.6 });
  const busBodyMat = new THREE.MeshStandardMaterial({ color: 0xf4f7f8, roughness: 0.4 });
  const busTrimMat = new THREE.MeshStandardMaterial({ color: 0x206fa0, roughness: 0.45 });
  const carColors = [0xd63b3b, 0xf2f4f6, 0x2c4b6e, 0xd8a12d, 0x3b444b];
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x181b1e, roughness: 0.9 });
  disposables.push(cngGreenMat, cngBlackMat, busBodyMat, busTrimMat, tireMat);

  for (let i = 0; i < 58; i++) {
    const g = new THREE.Group();
    const kind = i % 3 === 0 ? 'cng' : i % 6 === 1 ? 'bus' : 'car';

    if (kind === 'cng') {
      // Iconic Bangladeshi green CNG auto-rickshaw (composite 4-part)
      const lower = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.68, 2.35), cngGreenMat);
      lower.position.y = 0.58;
      g.add(lower);
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.62, 1.85), cngBlackMat);
      canopy.position.set(0, 1.2, 0.14);
      g.add(canopy);
      const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.46, 0.12), psdGlassMat);
      windshield.position.set(0, 1.15, -0.82);
      g.add(windshield);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.12, 1.88), cngGreenMat);
      roof.position.set(0, 1.54, 0.14);
      g.add(roof);
    } else if (kind === 'bus') {
      // Chattogram City Bus
      const hull = new THREE.Mesh(new THREE.BoxGeometry(2.45, 2.55, 8.2), busBodyMat);
      hull.position.y = 1.65;
      g.add(hull);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.62, 8.22), busTrimMat);
      stripe.position.y = 1.15;
      g.add(stripe);
      const win = new THREE.Mesh(new THREE.BoxGeometry(2.49, 0.85, 7.2), psdGlassMat);
      win.position.y = 2.15;
      g.add(win);
    } else {
      // Sedan / hatchback
      const cMat = new THREE.MeshStandardMaterial({
        color: carColors[i % carColors.length],
        roughness: 0.35,
        metalness: 0.35,
      });
      disposables.push(cMat);
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.66, 4.1), cMat);
      base.position.y = 0.62;
      g.add(base);
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.56, 2.2), cMat);
      cabin.position.set(0, 1.2, 0.2);
      g.add(cabin);
      const glass = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.42, 1.8), psdGlassMat);
      glass.position.set(0, 1.2, 0.2);
      g.add(glass);
    }

    const direction: 1 | -1 = i % 2 === 0 ? 1 : -1;
    const laneIdx = i % 2 === 0 ? 0 : 1;
    const laneOffsetX = direction * (4.6 + (laneIdx === 0 ? 0.5 : 4.2) + Math.random() * 1.1);
    const speedT = (0.008 + Math.random() * 0.008) * direction;

    root.add(g);
    traffic.push({
      group: g,
      t: Math.random(),
      speedT,
      laneOffsetX,
      direction,
    });
  }

  // 10. Stylized Afternoon Clouds floating over the skyline
  const cloudsGroup = new THREE.Group();
  const cloudMat = new THREE.MeshBasicMaterial({
    color: 0xfffaf0,
    transparent: true,
    opacity: 0.85,
  });
  disposables.push(cloudMat);
  for (let i = 0; i < 16; i++) {
    const cg = new THREE.Group();
    for (let b = 0; b < 3; b++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(18 + b * 5, 8, 6), cloudMat);
      puff.position.set((b - 1) * 20, b === 1 ? 6 : 0, (Math.random() - 0.5) * 10);
      puff.scale.set(1.4, 0.48, 0.85);
      cg.add(puff);
    }
    cg.position.set((Math.random() - 0.5) * 1400, 145 + Math.random() * 55, (Math.random() - 0.5) * 2200);
    cloudsGroup.add(cg);
  }
  root.add(cloudsGroup);

  // 11. Monsoon Rain Particle Streak Field (toggled in Rain weather)
  const rainCount = 480;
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

  const setStopMarkersVisible = (visible: boolean) => {
    for (const st of stations) {
      st.stopMarker.visible = visible;
    }
  };

  const setNightMode = (isNight: boolean) => {
    buildingLitMat.emissiveIntensity = isNight ? 0.92 : 0.0;
    bulbMat.color.setHex(isNight ? 0xffe9a8 : 0xeef2f3);
  };

  const updateWorld = (
    dt: number,
    elapsed: number,
    isRaining: boolean,
    rainCenter: THREE.Vector3
  ) => {
    // Scroll water ripples smoothly
    waterTex.offset.y = (elapsed * 0.025) % 1;

    // Gentle cloud drift
    cloudsGroup.position.x = Math.sin(elapsed * 0.015) * 35;

    // Traffic AI along spline carriageways
    for (const v of traffic) {
      v.t += v.speedT * dt;
      if (v.t > 1) v.t -= 1;
      if (v.t < 0) v.t += 1;
      curve.getPointAt(v.t, _p);
      curve.getTangentAt(v.t, _t).normalize();
      _right.crossVectors(_t, _up).normalize();
      v.group.position.set(
        _p.x + _right.x * v.laneOffsetX,
        0.05,
        _p.z + _right.z * v.laneOffsetX
      );
      const headingYaw = Math.atan2(_t.x * v.direction, _t.z * v.direction) + Math.PI;
      v.group.rotation.y = headingYaw;
    }

    // River ships gliding softly
    for (const b of boats) {
      b.group.position.z = b.baseZ + Math.sin(elapsed * 0.04 * b.speed) * b.range;
    }

    // Animated station NPCs walking back & forth along platforms
    for (const npc of walkingNpcs) {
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
    setStopMarkersVisible,
    setNightMode,
    updateWorld,
    dispose,
  };
}
