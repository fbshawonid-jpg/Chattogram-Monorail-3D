import * as THREE from 'three';
import type { TrainLivery } from '../systems/types';
import { mergeStaticGroup } from '../utils/mergeStatic';
import {
  createCabinLedStripTexture,
  createCockpitDashboardTexture,
  createDestinationSignTexture,
  createMonorailNoseTexture,
  drawCockpitDashboard,
  type CockpitDashboardState,
} from '../textures/proceduralTextures';

export const CAR_LENGTH = 12.2;
export const CAR_WIDTH = 3.05;
export const CAR_HEIGHT = 3.15;
export const CAR_SPACING = 13.0;
export const DOOR_OFFSETS_Z = [-3.9, 3.9] as const;
export const DOOR_OPENING_WIDTH = 1.6;
export const FLOOR_TOP_Y = 0.83;
export const SEAT_CENTER_X = CAR_WIDTH / 2 - 0.45; // 1.075m
export const SEAT_INNER_X = SEAT_CENTER_X - 0.28; // 0.795m (inner edge of 0.56m wide bench)
export const SEAT_TOP_Y = 1.31; // bench cushion center 1.24 + half height 0.07
export const AISLE_HALF_WIDTH = 0.78; // clear walking floor strictly |x| < 0.78m

function createCurvedPanelGeometry(
  width: number,
  height: number,
  edgeBow: number,
  segments = 10
): THREE.BufferGeometry {
  const geometry = new THREE.PlaneGeometry(width, height, segments, 1);
  const positions = geometry.getAttribute('position') as THREE.BufferAttribute;
  for (let index = 0; index < positions.count; index += 1) {
    const x = positions.getX(index);
    positions.setZ(index, edgeBow * (x / (width / 2)) ** 2);
  }
  positions.needsUpdate = true;
  geometry.computeVertexNormals();
  return geometry;
}

function createRoundedRectPath(width: number, height: number, radius: number): THREE.Shape {
  const halfWidth = width / 2;
  const halfHeight = height / 2;
  const corner = Math.min(radius, halfWidth, halfHeight);
  const path = new THREE.Shape();
  path.moveTo(-halfWidth + corner, -halfHeight);
  path.lineTo(halfWidth - corner, -halfHeight);
  path.quadraticCurveTo(halfWidth, -halfHeight, halfWidth, -halfHeight + corner);
  path.lineTo(halfWidth, halfHeight - corner);
  path.quadraticCurveTo(halfWidth, halfHeight, halfWidth - corner, halfHeight);
  path.lineTo(-halfWidth + corner, halfHeight);
  path.quadraticCurveTo(-halfWidth, halfHeight, -halfWidth, halfHeight - corner);
  path.lineTo(-halfWidth, -halfHeight + corner);
  path.quadraticCurveTo(-halfWidth, -halfHeight, -halfWidth + corner, -halfHeight);
  return path;
}

function createRoundedPanelGeometry(
  width: number,
  height: number,
  radius: number,
  bow = 0
): THREE.BufferGeometry {
  const geometry = new THREE.ShapeGeometry(createRoundedRectPath(width, height, radius), 12);
  if (bow === 0) return geometry;
  const positions = geometry.getAttribute('position') as THREE.BufferAttribute;
  for (let index = 0; index < positions.count; index += 1) {
    const x = positions.getX(index);
    positions.setZ(index, bow * (x / (width / 2)) ** 2);
  }
  positions.needsUpdate = true;
  geometry.computeVertexNormals();
  return geometry;
}

function createWindshieldSealGeometry(): THREE.BufferGeometry {
  const outer = createRoundedRectPath(2.68, 2.08, 0.2);
  outer.holes.push(createRoundedRectPath(2.43, 1.84, 0.15));
  return new THREE.ShapeGeometry(outer, 12);
}

function createSlantedSideWindowGeometry(side: -1 | 1): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array([
    side * 1.245, 0.02, -1.48,
    side * 1.245, 0.02, 0.72,
    side * 1.12, 1.22, 0.72,
    side * 1.12, 1.22, -1.48,
  ]);
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.computeVertexNormals();
  return geometry;
}

function createCockpitDisplayGeometry(): THREE.BufferGeometry {
  const sections = [
    { centerX: -0.77, width: 0.72, u0: 16 / 1024, u1: 332 / 1024, yaw: -0.22 },
    { centerX: 0, width: 0.76, u0: 354 / 1024, u1: 670 / 1024, yaw: 0 },
    { centerX: 0.77, width: 0.72, u0: 692 / 1024, u1: 1008 / 1024, yaw: 0.22 },
  ];
  const height = 0.5;
  const topV = 1 - 16 / 300;
  const bottomV = 1 - 284 / 300;
  const vertices: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (const section of sections) {
    const cosYaw = Math.cos(section.yaw);
    const sinYaw = Math.sin(section.yaw);
    const left = -section.width / 2;
    const right = section.width / 2;
    const top = height / 2;
    const bottom = -height / 2;
    const base = vertices.length / 3;
    for (const [localX, localY, u, v] of [
      [left, top, section.u0, topV],
      [right, top, section.u1, topV],
      [left, bottom, section.u0, bottomV],
      [right, bottom, section.u1, bottomV],
    ]) {
      vertices.push(
        section.centerX + localX * cosYaw,
        localY,
        -localX * sinYaw
      );
      uvs.push(u, v);
    }
    indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export interface DoorPairRef {
  left: THREE.Group;
  right: THREE.Group;
  closedZ: number;
}

export interface MonorailRig {
  cars: THREE.Group[];
  carSpacing: number;
  bellows: THREE.Mesh[];
  doorPairsLeft: DoorPairRef[];
  doorPairsRight: DoorPairRef[];
  headlightMeshes: THREE.Mesh[];
  headlightSpots: THREE.SpotLight[];
  wiperGroup: THREE.Group;
  cockpitGroup: THREE.Group;
  car0OuterGroup: THREE.Group;
  cockpitLever: THREE.Group;
  cockpitMapScreen: THREE.Mesh;
  cockpitDashCanvas: HTMLCanvasElement;
  cockpitDashCtx: CanvasRenderingContext2D;
  cockpitDashTexture: THREE.CanvasTexture;
  updateCockpit: (state: CockpitDashboardState) => void;
  bodyMaterials: THREE.MeshPhysicalMaterial[];
  primaryMaterials: THREE.MeshStandardMaterial[];
  accentMaterials: THREE.MeshStandardMaterial[];
  visorMaterials: THREE.MeshPhysicalMaterial[];
  seatMaterials: THREE.MeshStandardMaterial[];
  applyLivery: (livery: TrainLivery) => void;
  setDoorOpen: (progress: number) => void;
  setHeadlights: (on: boolean) => void;
  setCockpitView: (active: boolean) => void;
  dispose: () => void;
}

/**
 * Generates a smooth, lofted aerodynamic straddle-beam monorail nose shell
 * (inspired by Alstom Innovia / Hitachi monorail end-caps) tapering gracefully
 * along Z from a full rounded carriage cross-section to a sleek raked prow.
 */
/**
 * Evaluates a point on the sleek blunt-rounded Chattogram monorail nose shell (Image 1).
 *   s in [-1, 1]: left flank (-1) -> broad front center (0) -> right flank (+1)
 *   t in [0, 1]:  bottom apron (0, y=0.68) -> roof cap (1, y=3.74)
 */
function sampleMonorailNosePoint(
  halfW: number,
  yBottom: number,
  yTop: number,
  length: number,
  isFront: boolean,
  s: number,
  t: number
): [number, number, number] {
  const dir = isFront ? -1 : 1;

  // Centerline profile along height: rounded vertical bumper chin, sleek raked windscreen, smooth roof brow
  let zCenter: number;
  if (t < 0.24) {
    // Broad lower bumper curving smoothly forward to nose apex
    const k = t / 0.24;
    zCenter = length * (0.86 + 0.14 * Math.sin(k * Math.PI * 0.5));
  } else if (t < 0.84) {
    // Sleek panoramic windshield rake sweeping back smoothly
    const k = (t - 0.24) / 0.6;
    zCenter = length * (1.0 - 0.44 * Math.pow(k, 1.15));
  } else {
    // Smoothly rounded upper forehead/roof brow curving back into carriage ceiling
    const k = (t - 0.84) / 0.16;
    zCenter = length * (0.56 - 0.42 * Math.pow(k, 1.65));
  }

  // Slight gentle shoulder taper toward the roof
  const xMax = halfW * (1.0 - 0.13 * Math.pow(Math.max(0, t - 0.35) / 0.65, 1.8));
  const absS = Math.abs(s);
  const px = Math.sign(s) * Math.pow(absS, 0.72) * xMax;
  const py = yBottom + t * (yTop - yBottom);
  const planCurve = Math.pow(Math.max(0, 1.0 - Math.pow(absS, 2.55)), 0.4);
  const pz = dir * zCenter * planCurve;

  return [px, py, pz];
}

/**
 * Generates a single watertight, smooth, UV-mapped sculpted nose shell matching Image 1.
 * UV maps (u, v) = (0.5 + s * 0.5, t) cleanly onto createMonorailNoseTexture — zero z-fighting!
 */
function buildLoftedNoseGeometry(
  halfW: number,
  yBottom: number,
  yTop: number,
  length: number,
  isFront: boolean
): THREE.BufferGeometry {
  const sSteps = 32;
  const tSteps = 22;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let ti = 0; ti <= tSteps; ti++) {
    const t = ti / tSteps;
    for (let si = 0; si <= sSteps; si++) {
      const s = -1 + (si / sSteps) * 2;
      const [px, py, pz] = sampleMonorailNosePoint(halfW, yBottom, yTop, length, isFront, s, t);
      positions.push(px, py, pz);
      uvs.push(0.5 + s * 0.5, t);
    }
  }

  const stride = sSteps + 1;
  for (let ti = 0; ti < tSteps; ti++) {
    for (let si = 0; si < sSteps; si++) {
      const a = ti * stride + si;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      if (isFront) {
        indices.push(a, c, b, b, c, d);
      } else {
        indices.push(a, b, c, b, d, c);
      }
    }
  }

  // Close top roof cap cleanly (t = 1) so no gap shows from overhead/chase angles
  const roofCenterIdx = positions.length / 3;
  positions.push(0, yTop, 0);
  uvs.push(0.5, 0.99);
  const topRow = tSteps * stride;
  for (let si = 0; si < sSteps; si++) {
    const a = topRow + si;
    const b = a + 1;
    if (isFront) {
      indices.push(a, roofCenterIdx, b);
    } else {
      indices.push(a, b, roofCenterIdx);
    }
  }

  // Close bottom apron underside cleanly (t = 0)
  const botCenterIdx = positions.length / 3;
  positions.push(0, yBottom, 0);
  uvs.push(0.5, 0.01);
  for (let si = 0; si < sSteps; si++) {
    const a = si;
    const b = a + 1;
    if (isFront) {
      indices.push(a, b, botCenterIdx);
    } else {
      indices.push(a, botCenterIdx, b);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds the 4-car articulated Chattogram straddle-beam monorail with:
 * - True hollow carriage walls around EVERY physical doorway opening (zero walls behind open doors)
 * - Sleek twin glass-and-metal sliding doors mounted in outer pocket tracks
 * - Lofted aerodynamic curved nose cones on both ends with flush wrap-around windshields
 * - Clearcoat PBR painted body panels, brushed stainless steel handrails, and glowing LED route strips
 */
export function buildMonorailRig(
  initialLivery: TrainLivery,
  routeMeta?: { lineCode: string; destination: string; lineHex: string; stations: { name: string }[] },
  options?: { isAi?: boolean }
): MonorailRig {
  const isAi = Boolean(options?.isAi);
  const hw = CAR_WIDTH / 2;
  const wallT = 0.14;
  const disposables: { dispose: () => void }[] = [];

  // PBR Realistic Transit Materials
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(initialLivery.bodyHex),
    roughness: 0.2,
    metalness: 0.14,
    clearcoat: 0.94,
    clearcoatRoughness: 0.12,
    envMapIntensity: 1.2,
  });

  const primaryMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(initialLivery.primaryHex),
    roughness: 0.24,
    metalness: 0.2,
    clearcoat: 0.88,
    clearcoatRoughness: 0.16,
    envMapIntensity: 1.15,
  });

  const accentMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(initialLivery.accentHex),
    roughness: 0.26,
    metalness: 0.22,
    clearcoat: 0.85,
    clearcoatRoughness: 0.18,
  });

  const visorMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0x0b1c26),
    roughness: 0.04,
    metalness: 0.42,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    transparent: true,
    opacity: 0.82,
    side: THREE.DoubleSide,
    envMapIntensity: 1.8,
  });

  const windowGlassMat = new THREE.MeshStandardMaterial({
    color: 0x163240,
    roughness: 0.08,
    metalness: 0.35,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    envMapIntensity: 1.25,
  });

  const doorGlassMat = new THREE.MeshStandardMaterial({
    color: 0x224658,
    roughness: 0.08,
    metalness: 0.32,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
    envMapIntensity: 1.25,
  });

  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x1d252a,
    roughness: 0.44,
    metalness: 0.72,
  });

  const doorFrameMat = new THREE.MeshStandardMaterial({
    color: 0xdce4e8,
    roughness: 0.28,
    metalness: 0.35,
  });

  const hvacMat = new THREE.MeshStandardMaterial({
    color: 0xc2ccd1,
    roughness: 0.52,
    metalness: 0.42,
  });

  const lowerSkirtMat = new THREE.MeshStandardMaterial({
    color: 0x525d64,
    roughness: 0.48,
    metalness: 0.28,
  });

  const seatMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(initialLivery.seatHex),
    roughness: 0.48,
    metalness: 0.06,
  });

  const whiteSeatMat = new THREE.MeshStandardMaterial({
    color: 0xf0f4f5,
    roughness: 0.45,
    metalness: 0.04,
  });

  const steelPoleMat = new THREE.MeshStandardMaterial({
    color: 0xd8dfe3,
    roughness: 0.16,
    metalness: 0.94,
    envMapIntensity: 1.35,
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfff8e0,
    emissive: 0xffeaa8,
    emissiveIntensity: 2.3,
    roughness: 0.08,
  });

  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0xff4545,
    emissive: 0xd92626,
    emissiveIntensity: 1.9,
    roughness: 0.12,
  });

  const floorMat = new THREE.MeshStandardMaterial({
    color: 0xcad3d7,
    roughness: 0.58,
    metalness: 0.08,
  });

  const roofInteriorMat = new THREE.MeshStandardMaterial({
    color: 0xeaf0f2,
    roughness: 0.62,
    metalness: 0.06,
  });

  const ledStripMat = new THREE.MeshBasicMaterial({ color: 0xedfbf9 });

  let noseTex = createMonorailNoseTexture(
    initialLivery.bodyHex,
    initialLivery.primaryHex,
    initialLivery.accentHex
  );
  const noseHullMat = new THREE.MeshPhysicalMaterial({
    map: noseTex,
    roughness: 0.16,
    metalness: 0.12,
    clearcoat: 0.96,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.35,
  });

  const destTex = createDestinationSignTexture(
    routeMeta?.lineCode ?? 'L1',
    routeMeta?.destination ?? 'AIRPORT'
  );
  const destMat = new THREE.MeshBasicMaterial({ map: destTex });
  disposables.push(
    bodyMat,
    primaryMat,
    accentMat,
    visorMat,
    windowGlassMat,
    doorGlassMat,
    darkMetalMat,
    doorFrameMat,
    hvacMat,
    lowerSkirtMat,
    seatMat,
    whiteSeatMat,
    steelPoleMat,
    headlightMat,
    taillightMat,
    floorMat,
    roofInteriorMat,
    ledStripMat,
    noseTex,
    noseHullMat,
    destTex,
    destMat
  );

  const cars: THREE.Group[] = [];
  const bellows: THREE.Mesh[] = [];
  const doorPairsLeft: DoorPairRef[] = [];
  const doorPairsRight: DoorPairRef[] = [];
  const headlightMeshes: THREE.Mesh[] = [];
  const headlightSpots: THREE.SpotLight[] = [];

  const hvacGeo = new THREE.BoxGeometry(1.75, 0.32, 2.55);
  const skirtGeo = new THREE.BoxGeometry(0.66, 1.32, CAR_LENGTH * 0.94);

  // Hollow light-slate-grey inter-car accordion gangway frame (open walkway through the middle!)
  const bellowOuterShape = new THREE.Shape();
  bellowOuterShape.moveTo(-1.32, -1.25);
  bellowOuterShape.lineTo(1.32, -1.25);
  bellowOuterShape.lineTo(1.32, 1.32);
  bellowOuterShape.lineTo(-1.32, 1.32);
  bellowOuterShape.closePath();

  const bellowHole = new THREE.Path();
  bellowHole.moveTo(-0.78, -1.18);
  bellowHole.lineTo(0.78, -1.18);
  bellowHole.lineTo(0.78, 1.04);
  bellowHole.lineTo(-0.78, 1.04);
  bellowHole.closePath();
  bellowOuterShape.holes.push(bellowHole);

  const bellowGeo = new THREE.ExtrudeGeometry(bellowOuterShape, {
    depth: 1.12,
    bevelEnabled: false,
  });
  bellowGeo.translate(0, 0, -0.56);

  const bellowMat = new THREE.MeshStandardMaterial({
    color: 0x5c6870,
    roughness: 0.72,
    metalness: 0.18,
  });
  disposables.push(hvacGeo, skirtGeo, bellowGeo, bellowMat);

  // Build sleek twin sliding door leaf (metal frame + reflective glass pane)
  const buildDoorLeaf = (): THREE.Group => {
    const g = new THREE.Group();
    const lw = DOOR_OPENING_WIDTH * 0.5;
    const lh = 2.08;
    // Lower solid door skirt
    const bottom = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.88, lw), doorFrameMat);
    bottom.position.set(0, -lh / 2 + 0.44, 0);
    g.add(bottom);
    // Upper header frame
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.22, lw), doorFrameMat);
    top.position.set(0, lh / 2 - 0.11, 0);
    g.add(top);
    // Vertical edge stiles
    for (const s of [-1, 1]) {
      const stile = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.98, 0.1), doorFrameMat);
      stile.position.set(0, 0.38, s * (lw / 2 - 0.05));
      g.add(stile);
    }
    // Teal stripe matching carriage livery across lower door panel
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.22, lw), primaryMat);
    stripe.position.set(0, -0.34, 0);
    g.add(stripe);
    const redStripe = new THREE.Mesh(new THREE.BoxGeometry(0.074, 0.07, lw), accentMat);
    redStripe.position.set(0, -0.18, 0);
    g.add(redStripe);
    // Clear reflective glass center window
    const pane = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.98, lw - 0.2), doorGlassMat);
    pane.position.set(0, 0.38, 0);
    g.add(pane);
    g.userData.dynamic = true;
    const mergedDoorGeos = mergeStaticGroup(g);
    disposables.push(...mergedDoorGeos);
    return g;
  };

  /**
   * Builds one modular solid wall section spanning zStart..zEnd with:
   * - Lower body wall (y = 0.83..1.72) + teal & crimson stripes
   * - Clear panoramic glass window opening (y = 1.72..3.08)
   * - Upper header fascia (y = 3.08..3.72)
   * Completely skips the open doorway gaps at ±3.9 so there is ZERO wall behind open doors!
   */
  const addSegmentedWall = (
    target: THREE.Group,
    side: -1 | 1,
    zStart: number,
    zEnd: number,
    withWindowGlass = true
  ) => {
    const segLen = zEnd - zStart;
    const zMid = (zStart + zEnd) * 0.5;
    const xPos = side * (hw - wallT / 2);

    // Lower solid wall panel
    const lower = new THREE.Mesh(new THREE.BoxGeometry(wallT, 0.96, segLen), bodyMat);
    lower.position.set(xPos, 1.31, zMid);
    lower.castShadow = true;
    lower.receiveShadow = true;
    target.add(lower);

    // Dark rubber bottom trim
    const lowerBand = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.16, segLen),
      darkMetalMat
    );
    lowerBand.position.set(side * (hw + 0.008), 0.9, zMid);
    target.add(lowerBand);

    // Flowing teal green livery stripe
    const tStripe = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.22, segLen),
      primaryMat
    );
    tStripe.position.set(side * (hw + 0.012), 1.54, zMid);
    target.add(tStripe);

    // Thin crimson accent stripe
    const cStripe = new THREE.Mesh(
      new THREE.BoxGeometry(0.045, 0.07, segLen),
      accentMat
    );
    cStripe.position.set(side * (hw + 0.016), 1.7, zMid);
    target.add(cStripe);

    // Sleek window edge mullions (clean rounded framing without intruding thick posts)
    const mullionGeo = new THREE.BoxGeometry(wallT * 0.85, 1.38, 0.08);
    for (const mz of [zStart + 0.04, zEnd - 0.04]) {
      const m = new THREE.Mesh(mullionGeo, darkMetalMat);
      m.position.set(xPos, 2.46, mz);
      target.add(m);
    }

    // Clear reflective tinted window pane inside bay
    if (withWindowGlass && segLen > 0.5) {
      const pane = new THREE.Mesh(
        new THREE.BoxGeometry(0.04, 1.34, segLen - 0.22),
        windowGlassMat
      );
      pane.position.set(xPos, 2.46, zMid);
      target.add(pane);
    }
  };

  // Build sleek blunt-rounded UV-mapped nose/tail unit matching Image 1 (zero z-fighting!)
  const buildAerodynamicNose = (isFront: boolean): THREE.Group => {
    const g = new THREE.Group();
    const dir = isFront ? -1 : 1;
    const noseLen = 2.08;

    const hullGeo = buildLoftedNoseGeometry(hw, 0.68, 3.74, noseLen, isFront);
    disposables.push(hullGeo);

    const hull = new THREE.Mesh(hullGeo, noseHullMat);
    hull.castShadow = true;
    hull.receiveShadow = true;
    g.add(hull);

    // Visible resting exterior diagonal wiper blade flush against the black windscreen glass (Image 1!)
    const [wx, wy, wz] = sampleMonorailNosePoint(hw, 0.68, 3.74, noseLen, isFront, -0.14, 0.56);
    const extWiper = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.92, 0.026), darkMetalMat);
    extWiper.position.set(wx, wy, wz + dir * 0.028);
    extWiper.rotation.x = dir * 0.42;
    extWiper.rotation.z = -0.34;
    g.add(extWiper);

    // Sleek slim slanted LED headlight blades (front) or crimson taillight blades (rear), strictly flush to cheek tangent
    for (const side of [-1, 1] as const) {
      const sLamp = side * 0.42;
      const tLamp = 0.35;
      const [lx, ly, lz] = sampleMonorailNosePoint(hw, 0.68, 3.74, noseLen, isFront, sLamp, tLamp);
      const [lx2, , lz2] = sampleMonorailNosePoint(hw, 0.68, 3.74, noseLen, isFront, sLamp + 0.04, tLamp);
      const tx = lx2 - lx;
      const tz = lz2 - lz;
      const tLen = Math.hypot(tx, tz) || 1;
      const ux = tx / tLen;
      const uz = tz / tLen;
      // Outward horizontal normal facing away from carriage interior
      const nx = isFront ? uz : -uz;
      const nz = isFront ? -ux : ux;
      const yaw = Math.atan2(nx, nz);

      const lampHousing = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, 0.082, 0.055),
        darkMetalMat
      );
      lampHousing.position.set(lx + nx * 0.012, ly, lz + nz * 0.012);
      lampHousing.rotation.order = 'YXZ';
      lampHousing.rotation.y = yaw;
      lampHousing.rotation.z = side * (isFront ? -0.24 : 0.24);
      g.add(lampHousing);

      const lamp = new THREE.Mesh(
        new THREE.BoxGeometry(0.35, 0.042, 0.04),
        isFront ? headlightMat : taillightMat
      );
      lamp.position.set(lx + nx * 0.026, ly, lz + nz * 0.026);
      lamp.rotation.order = 'YXZ';
      lamp.rotation.y = yaw;
      lamp.rotation.z = side * (isFront ? -0.24 : 0.24);
      if (isFront) {
        lamp.userData.dynamic = true;
        headlightMeshes.push(lamp);
      }
      g.add(lamp);

      // Lower grey aerodynamic straddle skirt wrapping cleanly around the concrete guideway beam
      const cowl = new THREE.Mesh(new THREE.BoxGeometry(0.52, 1.24, 1.85), lowerSkirtMat);
      cowl.position.set(side * 0.76, 0.16, dir * 0.78);
      g.add(cowl);
    }

    // Glowing ORANGE LED destination display board inside the upper windshield brow (Image 1!)
    const [, dy, dz] = sampleMonorailNosePoint(hw, 0.68, 3.74, noseLen, isFront, 0, 0.8);
    const destFrame = new THREE.Mesh(
      new THREE.BoxGeometry(1.18, 0.24, 0.06),
      darkMetalMat
    );
    destFrame.rotation.order = 'YXZ';
    destFrame.position.set(0, dy, dz + dir * 0.03);
    destFrame.rotation.y = isFront ? Math.PI : 0;
    destFrame.rotation.x = -0.39;
    g.add(destFrame);

    const destPanel = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.18), destMat);
    destPanel.rotation.order = 'YXZ';
    destPanel.position.set(0, dy, dz + dir * 0.065);
    destPanel.rotation.y = isFront ? Math.PI : 0;
    destPanel.rotation.x = -0.39;
    g.add(destPanel);

    // Protruding steel automatic front coupler nestled cleanly inside painted dark recess (Image 1!)
    const [, , cz] = sampleMonorailNosePoint(hw, 0.68, 3.74, noseLen, isFront, 0, 0.14);
    const couplerHead = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.34), steelPoleMat);
    couplerHead.position.set(0, 0.96, cz + dir * 0.04);
    g.add(couplerHead);
    const couplerBar = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.09, 0.14), hvacMat);
    couplerBar.position.set(0, 0.92, cz + dir * 0.18);
    g.add(couplerBar);

    if (isFront && !isAi) {
      const spot = new THREE.SpotLight(0xfff4d4, 3.8, 115, Math.PI / 6.2, 0.45, 1.3);
      spot.position.set(0, 1.62, -2.25);
      spot.target.position.set(0, -1.6, -48);
      spot.userData.dynamic = true;
      g.add(spot);
      g.add(spot.target);
      headlightSpots.push(spot);
    }

    return g;
  };

  // Shared cabin LED route strip texture
  const ledRouteTex = createCabinLedStripTexture(
    routeMeta?.stations ?? [
      { name: 'Bahaddarhat' },
      { name: 'Chawkbazar' },
      { name: 'Lalkhan' },
      { name: 'Dewanhat' },
      { name: 'Tiger Pass' },
      { name: 'Airport' },
    ],
    routeMeta?.lineHex ?? initialLivery.primaryHex
  );
  const ledRouteMat = new THREE.MeshBasicMaterial({ map: ledRouteTex });
  disposables.push(ledRouteTex, ledRouteMat);

  // Group holding car 0's exterior hull so cockpit camera is completely unobstructed
  const car0OuterGroup = new THREE.Group();

  // Build 4 articulated carriages with TRUE hollow doorway openings
  for (let i = 0; i < 4; i++) {
    const car = new THREE.Group();
    const extTarget: THREE.Group = i === 0 ? car0OuterGroup : car;
    if (i === 0) {
      car.add(car0OuterGroup);
    }

    // 1. Interior Floor Deck & Ceiling (every car is physically hollow inside!)
    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(CAR_WIDTH - 0.12, 0.18, CAR_LENGTH),
      floorMat
    );
    floor.position.set(0, 0.74, 0);
    floor.receiveShadow = true;
    extTarget.add(floor);

    const ceiling = new THREE.Mesh(
      new THREE.BoxGeometry(CAR_WIDTH - 0.16, 0.24, CAR_LENGTH),
      roofInteriorMat
    );
    ceiling.position.set(0, 3.68, 0);
    ceiling.castShadow = true;
    extTarget.add(ceiling);

    // Continuous sleek upper body header lintel above doors & windows (both sides)
    for (const side of [-1, 1] as const) {
      const upperHeader = new THREE.Mesh(
        new THREE.BoxGeometry(wallT + 0.02, 0.64, CAR_LENGTH),
        bodyMat
      );
      upperHeader.position.set(side * (hw - wallT / 2), 3.4, 0);
      upperHeader.castShadow = true;
      extTarget.add(upperHeader);

      // Upper roof teal accent trim
      const rStripe = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.12, CAR_LENGTH - 0.2),
        primaryMat
      );
      rStripe.position.set(side * (hw - 0.14), 3.74, 0);
      extTarget.add(rStripe);

      // Modular wall panels strictly BETWEEN doorway openings (ZERO wall inside [-4.7,-3.1] or [+3.1,+4.7]!)
      addSegmentedWall(extTarget, side, -CAR_LENGTH / 2, -4.7);
      addSegmentedWall(extTarget, side, -3.1, 3.1);
      addSegmentedWall(extTarget, side, 4.7, CAR_LENGTH / 2);

      // Doorway stainless steel threshold plate flush with floor
      for (const dz of DOOR_OFFSETS_Z) {
        const threshold = new THREE.Mesh(
          new THREE.BoxGeometry(wallT + 0.06, 0.04, DOOR_OPENING_WIDTH),
          steelPoleMat
        );
        threshold.position.set(side * (hw - wallT / 2), 0.84, dz);
        extTarget.add(threshold);

        // Sleek brushed door pocket frame headers
        const pocketTrim = new THREE.Mesh(
          new THREE.BoxGeometry(0.06, 0.08, DOOR_OPENING_WIDTH + 0.16),
          darkMetalMat
        );
        pocketTrim.position.set(side * (hw + 0.02), 3.04, dz);
        extTarget.add(pocketTrim);
      }

      // Straddle bogie skirts hugging concrete guideway beam below floor (grey lower skirt matching Image 1!)
      const skirt = new THREE.Mesh(skirtGeo, lowerSkirtMat);
      skirt.position.set(side * 0.78, 0.04, 0);
      skirt.castShadow = true;
      extTarget.add(skirt);
    }

    // 2. Interior furnishings (seats, stainless grab rails, LED strips, glowing route map)
    if (i === 1) {
      // LED ceiling strip lights
      for (const side of [-0.56, 0.56]) {
        const strip = new THREE.Mesh(
          new THREE.BoxGeometry(0.14, 0.04, CAR_LENGTH - 0.9),
          ledStripMat
        );
        strip.position.set(side, 3.55, 0);
        car.add(strip);
      }

      // White & Teal molded longitudinal benches under the giant center panoramic windows
      for (const side of [-1, 1]) {
        for (let s = 0; s < 6; s++) {
          const sz = -2.15 + s * 0.86;
          const isWhite = s === 2 || s === 3;
          const seatBase = new THREE.Mesh(
            new THREE.BoxGeometry(0.56, 0.14, 0.82),
            isWhite ? whiteSeatMat : seatMat
          );
          seatBase.position.set(side * (hw - 0.45), 1.24, sz);
          car.add(seatBase);

          const seatBack = new THREE.Mesh(
            new THREE.BoxGeometry(0.12, 0.66, 0.82),
            isWhite ? whiteSeatMat : seatMat
          );
          seatBack.position.set(side * (hw - 0.21), 1.58, sz);
          car.add(seatBack);
        }

        // Brushed stainless overhead grab rail & triangular hanging straps
        const rail = new THREE.Mesh(
          new THREE.CylinderGeometry(0.025, 0.025, CAR_LENGTH - 1.0, 8),
          steelPoleMat
        );
        rail.rotation.x = Math.PI / 2;
        rail.position.set(side * 0.72, 2.94, 0);
        car.add(rail);

        for (let hz = -4.2; hz <= 4.2; hz += 1.4) {
          const strap = new THREE.Mesh(
            new THREE.TorusGeometry(0.085, 0.015, 6, 3),
            darkMetalMat
          );
          strap.position.set(side * 0.72, 2.74, hz);
          strap.rotation.z = Math.PI / 2;
          car.add(strap);
        }

        // Glowing LED route strip above panoramic window / doors (unobstructed!)
        const ledPanel = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 0.3), ledRouteMat);
        ledPanel.position.set(side * (hw - 0.16), 3.42, 0);
        ledPanel.rotation.y = side === 1 ? -Math.PI / 2 : Math.PI / 2;
        car.add(ledPanel);
      }

      // Vertical center brushed stainless steel stanchion poles
      for (const pz of [-2.4, 0, 2.4]) {
        const pole = new THREE.Mesh(
          new THREE.CylinderGeometry(0.032, 0.032, 2.86, 10),
          steelPoleMat
        );
        pole.position.set(0, 2.24, pz);
        car.add(pole);
      }

      // End bulkheads framing gangway corridor
      for (const ez of [-CAR_LENGTH / 2 + 0.12, CAR_LENGTH / 2 - 0.12]) {
        for (const side of [-1, 1]) {
          const bh = new THREE.Mesh(
            new THREE.BoxGeometry(0.84, 2.84, 0.18),
            roofInteriorMat
          );
          bh.position.set(side * 1.02, 2.24, ez);
          car.add(bh);
        }
      }
    } else {
      // Simplified interior benches on Cars 0, 2, 3 so peeking through open doorways looks realistic!
      for (const side of [-1, 1]) {
        const bench = new THREE.Mesh(
          new THREE.BoxGeometry(0.52, 0.56, 4.6),
          seatMat
        );
        bench.position.set(side * (hw - 0.42), 1.15, 0);
        extTarget.add(bench);
      }
    }

    // 3. Synchronized twin glass-and-metal sliding doors mounted cleanly on outer pocket tracks
    for (const dz of DOOR_OFFSETS_Z) {
      // Left side (-X)
      const ll = buildDoorLeaf();
      ll.position.set(-hw - 0.025, 1.94, dz - DOOR_OPENING_WIDTH * 0.25);
      extTarget.add(ll);

      const lr = buildDoorLeaf();
      lr.position.set(-hw - 0.025, 1.94, dz + DOOR_OPENING_WIDTH * 0.25);
      extTarget.add(lr);
      doorPairsLeft.push({ left: ll, right: lr, closedZ: dz });

      // Right side (+X — platform boarding side!)
      const rl = buildDoorLeaf();
      rl.position.set(hw + 0.025, 1.94, dz - DOOR_OPENING_WIDTH * 0.25);
      extTarget.add(rl);

      const rr = buildDoorLeaf();
      rr.position.set(hw + 0.025, 1.94, dz + DOOR_OPENING_WIDTH * 0.25);
      extTarget.add(rr);
      doorPairsRight.push({ left: rl, right: rr, closedZ: dz });
    }

    // 4. Rooftop HVAC air-conditioning pods
    for (const hz of [-2.8, 2.8]) {
      const hvac = new THREE.Mesh(hvacGeo, hvacMat);
      hvac.position.set(0, 3.94, hz);
      hvac.castShadow = true;
      extTarget.add(hvac);
    }

    // 5. Sleek aerodynamic curved nose cones on Car 0 (front) & Car 3 (rear)
    if (i === 0) {
      const nose = buildAerodynamicNose(true);
      nose.position.set(0, 0, -CAR_LENGTH / 2 + 0.05);
      extTarget.add(nose);
    }
    if (i === 3) {
      const tail = buildAerodynamicNose(false);
      tail.position.set(0, 0, CAR_LENGTH / 2 - 0.05);
      car.add(tail);
    }

    // Merge static geometry per car (skipping dynamic doors, headlights, lights)
    if (i === 0) {
      disposables.push(...mergeStaticGroup(car0OuterGroup));
    } else {
      disposables.push(...mergeStaticGroup(car));
    }

    cars.push(car);

    if (i < 3) {
      const bellow = new THREE.Mesh(bellowGeo, bellowMat);
      bellows.push(bellow);
    }
  }

  // First-Person Cockpit Rig (mounted in Car 0, toggled visible in 'cockpit' camera)
  const cockpitGroup = new THREE.Group();
  const dashMat = new THREE.MeshStandardMaterial({
    color: 0x161f25,
    roughness: 0.84,
    metalness: 0.08,
    envMapIntensity: 0.14,
  });
  const pillarMat = new THREE.MeshStandardMaterial({
    color: 0xd8dfe3,
    roughness: 0.62,
    metalness: 0.08,
    envMapIntensity: 0.25,
  });
  const bulkheadMat = new THREE.MeshStandardMaterial({
    color: 0x3b4a54,
    roughness: 0.9,
    metalness: 0.03,
    envMapIntensity: 0.06,
    side: THREE.FrontSide,
  });
  const bulkheadDoorMat = new THREE.MeshStandardMaterial({
    color: 0x526470,
    roughness: 0.87,
    metalness: 0.04,
    envMapIntensity: 0.08,
    side: THREE.FrontSide,
  });
  const bulkheadTrimMat = new THREE.MeshStandardMaterial({
    color: 0x1b242b,
    roughness: 0.85,
    metalness: 0.06,
    envMapIntensity: 0.1,
    side: THREE.FrontSide,
  });
  const bulkheadHandleMat = new THREE.MeshStandardMaterial({
    color: 0xb2c0c8,
    roughness: 0.52,
    metalness: 0.42,
    envMapIntensity: 0.22,
  });
  const cockpitGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0xaec5cb,
    roughness: 0.12,
    metalness: 0.02,
    transparent: true,
    opacity: 0.045,
    depthWrite: false,
    side: THREE.DoubleSide,
    envMapIntensity: 0.08,
  });
  disposables.push(
    dashMat,
    pillarMat,
    bulkheadMat,
    bulkheadDoorMat,
    bulkheadTrimMat,
    bulkheadHandleMat,
    cockpitGlassMat
  );

  const dashOffsetX = 0;
  const dashMain = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.3, 0.58), dashMat);
  dashMain.position.set(dashOffsetX, -0.73, -1.47);
  cockpitGroup.add(dashMain);

  const consoleFasciaGeo = createCurvedPanelGeometry(2.48, 0.3, 0.12, 12);
  const consoleFascia = new THREE.Mesh(consoleFasciaGeo, dashMat);
  consoleFascia.position.set(0, -0.73, -1.17);
  cockpitGroup.add(consoleFascia);
  disposables.push(consoleFasciaGeo);

  const dashLip = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.035, 0.07), bulkheadTrimMat);
  dashLip.position.set(dashOffsetX, -0.55, -1.28);
  cockpitGroup.add(dashLip);

  // Dynamic canvas texture kept alive for compatibility (hidden cleanly behind HUD console sill)
  const {
    canvas: cockpitDashCanvas,
    ctx: cockpitDashCtx,
    texture: cockpitDashTexture,
  } = isAi
    ? {
        canvas: document.createElement('canvas'),
        ctx: document.createElement('canvas').getContext('2d')!,
        texture: new THREE.CanvasTexture(document.createElement('canvas')),
      }
    : createCockpitDashboardTexture();
  disposables.push(cockpitDashTexture);

  const screenPanels = [
    { centerX: -0.77, width: 0.77, yaw: -0.22 },
    { centerX: 0, width: 0.81, yaw: 0 },
    { centerX: 0.77, width: 0.77, yaw: 0.22 },
  ];
  for (const panel of screenPanels) {
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(panel.width, 0.57, 0.075),
      bulkheadTrimMat
    );
    frame.position.set(panel.centerX, -0.31, -1.62);
    frame.rotation.set(-0.1, panel.yaw, 0);
    cockpitGroup.add(frame);
  }
  const dashScreenMat = new THREE.MeshBasicMaterial({
    map: cockpitDashTexture,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const dashScreen = new THREE.Mesh(createCockpitDisplayGeometry(), dashScreenMat);
  dashScreen.position.set(0, -0.31, -1.56);
  dashScreen.rotation.x = -0.1;
  cockpitGroup.add(dashScreen);
  disposables.push(dashScreenMat, dashScreen.geometry);

  // Physical master controller with a pivot so the handle follows throttle and brake.
  const cockpitLever = new THREE.Group();
  cockpitLever.userData.dynamic = true;
  cockpitLever.position.set(0.78, -0.34, -0.84);
  const leverBase = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.085, 0.06, 12), bulkheadHandleMat);
  leverBase.position.y = -0.025;
  cockpitLever.add(leverBase);
  const leverShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.026, 0.25, 8), bulkheadHandleMat);
  leverShaft.position.y = 0.125;
  cockpitLever.add(leverShaft);
  const leverGrip = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.035, 0.045), accentMat);
  leverGrip.position.y = 0.26;
  cockpitLever.add(leverGrip);
  const leverTop = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.03, 8), accentMat);
  leverTop.position.set(0, 0.29, 0);
  cockpitLever.add(leverTop);
  cockpitGroup.add(cockpitLever);

  const buttonBaseGeo = new THREE.CylinderGeometry(0.045, 0.06, 0.04, 10);
  const buttonCapGeo = new THREE.CylinderGeometry(0.035, 0.038, 0.032, 10);
  const switchButtonMat = new THREE.MeshStandardMaterial({
    color: 0x34505a,
    roughness: 0.32,
    metalness: 0.46,
  });
  disposables.push(buttonBaseGeo, buttonCapGeo, switchButtonMat);
  const buttonXs = [-0.67, -0.43, -0.19, 0.05];
  const indicatorGeo = new THREE.SphereGeometry(0.02, 8, 6);
  const indicatorMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const cockpitIndicatorLights = new THREE.InstancedMesh(
    indicatorGeo,
    indicatorMat,
    buttonXs.length
  );
  const indicatorTransform = new THREE.Object3D();
  buttonXs.forEach((x, index) => {
    indicatorTransform.position.set(x + dashOffsetX, -0.23, -0.86);
    indicatorTransform.updateMatrix();
    cockpitIndicatorLights.setMatrixAt(index, indicatorTransform.matrix);
    cockpitIndicatorLights.setColorAt(index, new THREE.Color(0x526168));
  });
  cockpitIndicatorLights.instanceMatrix.needsUpdate = true;
  cockpitIndicatorLights.userData.dynamic = true;
  cockpitGroup.add(cockpitIndicatorLights);
  disposables.push(indicatorGeo, indicatorMat);
  for (const x of buttonXs) {
    const base = new THREE.Mesh(buttonBaseGeo, bulkheadTrimMat);
    base.position.set(x + dashOffsetX, -0.32, -0.86);
    cockpitGroup.add(base);
    const cap = new THREE.Mesh(buttonCapGeo, switchButtonMat);
    cap.position.set(x + dashOffsetX, -0.275, -0.86);
    cockpitGroup.add(cap);
  }

  // Small radio set, tactile control knobs, and speaker grille.
  const radioBody = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.2, 0.2), dashMat);
  radioBody.position.set(1.12, 0.2, -0.34);
  cockpitGroup.add(radioBody);
  const radioCanvas = document.createElement('canvas');
  radioCanvas.width = 128;
  radioCanvas.height = 64;
  const radioCtx = radioCanvas.getContext('2d')!;
  radioCtx.fillStyle = '#102328';
  radioCtx.fillRect(0, 0, 128, 64);
  radioCtx.fillStyle = '#69e0c7';
  radioCtx.font = 'bold 26px monospace';
  radioCtx.textAlign = 'center';
  radioCtx.textBaseline = 'middle';
  radioCtx.fillText('CH 07', 64, 30);
  radioCtx.fillStyle = '#8db7a8';
  radioCtx.fillRect(15, 49, 98, 3);
  const radioTexture = new THREE.CanvasTexture(radioCanvas);
  radioTexture.colorSpace = THREE.SRGBColorSpace;
  const radioScreenMat = new THREE.MeshBasicMaterial({ map: radioTexture, toneMapped: false });
  const radioScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.075), radioScreenMat);
  radioScreen.position.set(1.025, 0.2, -0.34);
  radioScreen.rotation.y = -Math.PI / 2;
  cockpitGroup.add(radioScreen);
  disposables.push(radioTexture, radioScreenMat);
  for (let i = 0; i < 4; i++) {
    const grille = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.08, 0.01), bulkheadHandleMat);
    grille.position.set(1.015, 0.13 + i * 0.022, -0.47);
    cockpitGroup.add(grille);
  }
  for (const y of [0.27, 0.32]) {
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.03, 8), bulkheadHandleMat);
    knob.rotation.z = Math.PI / 2;
    knob.position.set(1.0, y, -0.21);
    cockpitGroup.add(knob);
  }

  const radioHandset = new THREE.Group();
  radioHandset.position.set(1.015, 0.2, -0.05);
  radioHandset.rotation.z = -0.08;
  const handsetGrip = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.025, 0.16, 3, 6),
    bulkheadHandleMat
  );
  radioHandset.add(handsetGrip);
  for (const y of [-0.095, 0.095]) {
    const handsetCap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.032, 0.035, 8),
      bulkheadTrimMat
    );
    handsetCap.rotation.z = Math.PI / 2;
    handsetCap.position.y = y;
    radioHandset.add(handsetCap);
  }
  cockpitGroup.add(radioHandset);

  const rightButtonPanel = new THREE.Mesh(
    new THREE.BoxGeometry(0.075, 0.42, 0.62),
    bulkheadTrimMat
  );
  rightButtonPanel.position.set(1.12, -0.48, -0.82);
  cockpitGroup.add(rightButtonPanel);
  for (const y of [-0.35, -0.53]) {
    for (const z of [-1.02, -0.82, -0.62]) {
      const button = new THREE.Mesh(
        new THREE.CylinderGeometry(0.035, 0.035, 0.045, 8),
        switchButtonMat
      );
      button.rotation.z = Math.PI / 2;
      button.position.set(1.055, y, z);
      cockpitGroup.add(button);
    }
  }

  // A compact upholstered driver's seat sits behind the camera, visible when looking back.
  const seatCushion = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.16, 0.58), seatMat);
  seatCushion.position.set(0, -0.72, 0.66);
  cockpitGroup.add(seatCushion);
  const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.72, 0.14), seatMat);
  seatBack.position.set(0, -0.34, 0.92);
  seatBack.rotation.x = -0.08;
  cockpitGroup.add(seatBack);
  const seatPedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.14, 0.36, 10),
    bulkheadHandleMat
  );
  seatPedestal.position.set(0, -0.73, 0.71);
  cockpitGroup.add(seatPedestal);

  // Solid enclosure: structural roof, floor, lower walls, front sill, and rear bulkhead.
  const roof = new THREE.Mesh(new THREE.BoxGeometry(2.82, 0.16, 3.42), bulkheadMat);
  roof.position.set(0, 1.43, -0.18);
  cockpitGroup.add(roof);
  const cabFloor = new THREE.Mesh(new THREE.BoxGeometry(2.82, 0.14, 3.42), bulkheadTrimMat);
  cabFloor.position.set(0, -0.98, -0.18);
  cockpitGroup.add(cabFloor);
  for (const side of [-1, 1] as const) {
    const lowerWall = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.96, 3.42),
      bulkheadMat
    );
    lowerWall.position.set(side * 1.31, -0.48, -0.18);
    cockpitGroup.add(lowerWall);
    const sideWindow = new THREE.Mesh(createSlantedSideWindowGeometry(side), cockpitGlassMat);
    cockpitGroup.add(sideWindow);
    disposables.push(sideWindow.geometry);

    const frontPillar = new THREE.Mesh(
      new THREE.BoxGeometry(0.15, 1.98, 0.17),
      pillarMat
    );
    frontPillar.position.set(side * 1.2, 0.36, -1.48);
    frontPillar.rotation.z = side * 0.07;
    cockpitGroup.add(frontPillar);
    const sideRearPillar = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 1.35, 0.16),
      pillarMat
    );
    sideRearPillar.position.set(side * 1.2, 0.65, 0.78);
    cockpitGroup.add(sideRearPillar);
    const sideTopRail = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.14, 2.05),
      bulkheadTrimMat
    );
    sideTopRail.position.set(side * 1.19, 1.29, -0.2);
    cockpitGroup.add(sideTopRail);
    const consoleWing = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.34, 0.64),
      dashMat
    );
    consoleWing.position.set(side * 1.16, -0.72, -1.32);
    cockpitGroup.add(consoleWing);
  }

  const frontSill = new THREE.Mesh(
    new THREE.BoxGeometry(2.68, 0.38, 0.18),
    bulkheadMat
  );
  frontSill.position.set(0, -0.73, -1.84);
  cockpitGroup.add(frontSill);
  const windshieldSeal = new THREE.Mesh(createWindshieldSealGeometry(), bulkheadTrimMat);
  windshieldSeal.position.set(0, 0.39, -1.63);
  cockpitGroup.add(windshieldSeal);
  disposables.push(windshieldSeal.geometry);
  const frontWindowGeo = createRoundedPanelGeometry(2.43, 1.84, 0.15, 0.075);
  const frontWindow = new THREE.Mesh(frontWindowGeo, cockpitGlassMat);
  frontWindow.position.set(0, 0.39, -1.75);
  cockpitGroup.add(frontWindow);
  disposables.push(frontWindowGeo);

  const roofHeader = new THREE.Mesh(
    new THREE.BoxGeometry(2.7, 0.16, 0.2),
    bulkheadMat
  );
  roofHeader.position.set(0, 1.31, -1.76);
  cockpitGroup.add(roofHeader);
  for (const side of [-1, 1]) {
    const frontRubber = new THREE.Mesh(
      new THREE.BoxGeometry(0.035, 1.88, 0.045),
      bulkheadTrimMat
    );
    frontRubber.position.set(side * 1.3, 0.39, -1.63);
    cockpitGroup.add(frontRubber);
  }

  // Full opaque rear wall and inset crew door; no rear glass or see-through seams.
  const rearZ = 1.34;
  const rearWall = new THREE.Mesh(new THREE.BoxGeometry(2.82, 2.42, 0.16), bulkheadMat);
  rearWall.position.set(0, 0.2, rearZ);
  cockpitGroup.add(rearWall);
  const doorW = 0.8;
  const doorH = 1.62;
  const doorCenterY = -0.12;
  const doorSlab = new THREE.Mesh(new THREE.BoxGeometry(doorW, doorH, 0.055), bulkheadDoorMat);
  doorSlab.position.set(0, doorCenterY, rearZ - 0.105);
  cockpitGroup.add(doorSlab);
  const frameTop = new THREE.Mesh(
    new THREE.BoxGeometry(doorW + 0.14, 0.07, 0.07),
    bulkheadTrimMat
  );
  frameTop.position.set(0, doorCenterY + doorH * 0.5 + 0.035, rearZ - 0.15);
  cockpitGroup.add(frameTop);
  for (const side of [-1, 1]) {
    const frameStile = new THREE.Mesh(
      new THREE.BoxGeometry(0.07, doorH + 0.1, 0.07),
      bulkheadTrimMat
    );
    frameStile.position.set(side * (doorW * 0.5 + 0.035), doorCenterY, rearZ - 0.15);
    cockpitGroup.add(frameStile);
  }
  const kickPlate = new THREE.Mesh(
    new THREE.BoxGeometry(doorW - 0.04, 0.24, 0.06),
    bulkheadTrimMat
  );
  kickPlate.position.set(0, doorCenterY - doorH * 0.5 + 0.14, rearZ - 0.155);
  cockpitGroup.add(kickPlate);
  const doorHandle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.014, 0.014, 0.26, 10),
    bulkheadHandleMat
  );
  doorHandle.position.set(-0.26, -0.14, rearZ - 0.19);
  cockpitGroup.add(doorHandle);
  for (const hy of [-0.04, -0.24]) {
    const bracket = new THREE.Mesh(
      new THREE.BoxGeometry(0.024, 0.024, 0.05),
      bulkheadHandleMat
    );
    bracket.position.set(-0.26, hy, rearZ - 0.17);
    cockpitGroup.add(bracket);
  }
  const cabLight = new THREE.PointLight(0xfff4e0, 1.1, 3.6, 1.4);
  cabLight.position.set(0, 0.55, 0.18);
  cockpitGroup.add(cabLight);

  const crewCanvas = document.createElement('canvas');
  crewCanvas.width = 256;
  crewCanvas.height = 64;
  const cc = crewCanvas.getContext('2d')!;
  cc.fillStyle = '#0E7C7B';
  cc.fillRect(0, 0, 256, 64);
  cc.fillStyle = '#f4f7f8';
  cc.font = 'bold 20px sans-serif';
  cc.textAlign = 'center';
  cc.textBaseline = 'middle';
  cc.fillText('CABIN CREW ONLY', 128, 33);
  const crewTex = new THREE.CanvasTexture(crewCanvas);
  crewTex.colorSpace = THREE.SRGBColorSpace;
  const crewMat = new THREE.MeshBasicMaterial({ map: crewTex, side: THREE.FrontSide });
  const crewSign = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.1), crewMat);
  crewSign.position.set(0.66, 0.22, rearZ - 0.17);
  crewSign.rotation.y = Math.PI;
  cockpitGroup.add(crewSign);
  disposables.push(crewTex, crewMat);

  // Animated Windshield Wiper (parked neatly along bottom sill)
  const wiperGroup = new THREE.Group();
  wiperGroup.position.set(0.16, -0.42, -1.82);
  wiperGroup.userData.dynamic = true;
  const wiperArm = new THREE.Mesh(
    new THREE.BoxGeometry(0.014, 0.54, 0.014),
    bulkheadTrimMat
  );
  wiperArm.position.y = 0.27;
  wiperGroup.add(wiperArm);
  cockpitGroup.add(wiperGroup);

  cockpitGroup.userData.dynamic = true;
  cockpitGroup.position.set(0, 2.72, -5.05);
  cockpitGroup.visible = false;
  if (!isAi) {
    disposables.push(...mergeStaticGroup(cockpitGroup));
    cars[0].add(cockpitGroup);
  }

  const applyLivery = (livery: TrainLivery) => {
    bodyMat.color.set(livery.bodyHex);
    primaryMat.color.set(livery.primaryHex);
    accentMat.color.set(livery.accentHex);
    visorMat.color.set(livery.visorHex);
    seatMat.color.set(livery.seatHex);
    const nextTex = createMonorailNoseTexture(
      livery.bodyHex,
      livery.primaryHex,
      livery.accentHex
    );
    noseTex.dispose();
    noseTex = nextTex;
    noseHullMat.map = noseTex;
    noseHullMat.needsUpdate = true;
  };

  // Slide twin doors cleanly completely clear into outer wall pockets!
  const setDoorOpen = (progress: number) => {
    const slide = progress * (DOOR_OPENING_WIDTH * 0.52);
    const halfLeaf = DOOR_OPENING_WIDTH * 0.25;
    for (const d of doorPairsLeft) {
      d.left.position.z = d.closedZ - halfLeaf - slide;
      d.right.position.z = d.closedZ + halfLeaf + slide;
    }
    for (const d of doorPairsRight) {
      d.left.position.z = d.closedZ - halfLeaf - slide;
      d.right.position.z = d.closedZ + halfLeaf + slide;
    }
  };

  const setHeadlights = (on: boolean) => {
    headlightMat.emissiveIntensity = on ? 2.3 : 0.15;
    for (const spot of headlightSpots) {
      spot.visible = on;
    }
  };

  let lastCockpitDrawMs = Number.NEGATIVE_INFINITY;
  const updateCockpit = (state: CockpitDashboardState) => {
    if (isAi) return;
    const now = performance.now();
    if (now - lastCockpitDrawMs < 220) return;
    lastCockpitDrawMs = now;
    drawCockpitDashboard(cockpitDashCtx, state);
    cockpitDashTexture.needsUpdate = true;
    const doorLamp =
      state.doorState === 'open' || state.doorState === 'opening'
        ? 0x38d9ba
        : state.doorState === 'closing'
          ? 0xf6b94b
          : 0x526168;
    const lampColors = [
      doorLamp,
      state.headlightsOn ? 0xffe08a : 0x526168,
      state.wipersOn ? 0x63dce8 : 0x526168,
      state.emergencyBrake ? 0xff514b : 0x526168,
    ];
    lampColors.forEach((color, index) => {
      cockpitIndicatorLights.setColorAt(index, new THREE.Color(color));
    });
    if (cockpitIndicatorLights.instanceColor) {
      cockpitIndicatorLights.instanceColor.needsUpdate = true;
    }
  };

  const setCockpitView = (active: boolean) => {
    car0OuterGroup.visible = !active;
    cockpitGroup.visible = active;
  };

  const dispose = () => {
    for (const d of disposables) {
      d.dispose();
    }
  };

  return {
    cars,
    carSpacing: CAR_SPACING,
    bellows,
    doorPairsLeft,
    doorPairsRight,
    headlightMeshes,
    headlightSpots,
    wiperGroup,
    cockpitGroup,
    car0OuterGroup,
    cockpitLever,
    cockpitMapScreen: dashScreen,
    cockpitDashCanvas,
    cockpitDashCtx,
    cockpitDashTexture,
    updateCockpit,
    bodyMaterials: [bodyMat],
    primaryMaterials: [primaryMat],
    accentMaterials: [accentMat],
    visorMaterials: [visorMat],
    seatMaterials: [seatMat],
    applyLivery,
    setDoorOpen,
    setHeadlights,
    setCockpitView,
    dispose,
  };
}
