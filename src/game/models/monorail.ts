import * as THREE from 'three';
import type { TrainLivery } from '../systems/types';
import { mergeStaticGroup } from '../utils/mergeStatic';
import {
  createCabinLedStripTexture,
  createCockpitDashboardTexture,
  createDestinationSignTexture,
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
  cockpitDashCanvas: HTMLCanvasElement;
  cockpitDashCtx: CanvasRenderingContext2D;
  cockpitDashTexture: THREE.CanvasTexture;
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
function buildLoftedNoseGeometry(
  halfW: number,
  yBottom: number,
  yTop: number,
  length: number,
  isFront: boolean
): THREE.BufferGeometry {
  const dir = isFront ? -1 : 1;
  const zSteps = 18;
  const ringSegs = 28;
  const positions: number[] = [];
  const indices: number[] = [];

  const getSuperPoint = (angle: number, w: number, yB: number, yT: number): [number, number] => {
    const cy = (yB + yT) * 0.5;
    const h = (yT - yB) * 0.5;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    // Crisp rounded-rectangle superellipse (exponent 0.58)
    const exp = s > 0 ? 0.68 : 0.45;
    const x = Math.sign(c) * Math.pow(Math.abs(c), 0.55) * w;
    const y = cy + Math.sign(s) * Math.pow(Math.abs(s), exp) * h;
    return [x, y];
  };

  for (let zi = 0; zi <= zSteps; zi++) {
    const u = zi / zSteps; // 0 = bulkhead join, 1 = nose tip
    // Smooth cosine taper for width
    const wScale = Math.max(0.06, Math.cos(u * Math.PI * 0.5) * 0.92 + 0.08 * (1 - u));
    // Aerodynamic raked top profile dropping swiftly forward for panoramic windshield
    const yT = yTop - Math.pow(u, 1.55) * (yTop - (yBottom + 0.42));
    // Slight upward chin curve near tip
    const yB = yBottom + Math.pow(u, 2.2) * 0.34;
    // Slight rounded forward push at mid-height
    const zBase = dir * u * length;

    for (let ri = 0; ri <= ringSegs; ri++) {
      const a = (ri / ringSegs) * Math.PI * 2;
      const [px, py] = getSuperPoint(a, halfW * wScale, yB, yT);
      // Add subtle forward bullet curvature across X so nose reads sleekly from 3/4 angles
      const noseCurve = dir * (1 - Math.pow(Math.abs(px / Math.max(halfW, 0.01)), 2)) * u * 0.32;
      // Rake upper windshield face backward slightly near top
      const rakeOff = -dir * Math.pow(Math.max(0, (py - yBottom) / (yTop - yBottom)), 1.6) * Math.pow(u, 1.2) * 0.62;
      positions.push(px, py, zBase + noseCurve + rakeOff);
    }
  }

  const stride = ringSegs + 1;
  for (let zi = 0; zi < zSteps; zi++) {
    for (let ri = 0; ri < ringSegs; ri++) {
      const a = zi * stride + ri;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      // Verified outward normal winding via right-hand rule:
      // For isFront (dir=-1), (c-a)≈-Z and (b-a)≈+Y at +X side => (d-a)×(b-a) points +X (OUTWARD).
      if (isFront) {
        indices.push(a, d, b, a, c, d);
      } else {
        indices.push(a, b, d, a, d, c);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a flush curved livery ribbon or visor patch tightly conformed to the exact
 * lofted aerodynamic nose surface between uStart..uEnd and angleStart..angleEnd.
 */
function buildNoseBandGeometry(
  halfW: number,
  yBottom: number,
  yTop: number,
  length: number,
  isFront: boolean,
  uStart: number,
  uEnd: number,
  aStart: number,
  aEnd: number,
  scaleOut = 1.012
): THREE.BufferGeometry {
  const dir = isFront ? -1 : 1;
  const uSteps = 12;
  const aSteps = 6;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let ui = 0; ui <= uSteps; ui++) {
    const u = uStart + (ui / uSteps) * (uEnd - uStart);
    const wScale = Math.max(0.06, Math.cos(u * Math.PI * 0.5) * 0.92 + 0.08 * (1 - u));
    const yT = yTop - Math.pow(u, 1.55) * (yTop - (yBottom + 0.42));
    const yB = yBottom + Math.pow(u, 2.2) * 0.34;
    const zBase = dir * u * length;
    const cy = (yB + yT) * 0.5;
    const h = (yT - yB) * 0.5;

    for (let ai = 0; ai <= aSteps; ai++) {
      const a = aStart + (ai / aSteps) * (aEnd - aStart);
      const c = Math.cos(a);
      const s = Math.sin(a);
      const exp = s > 0 ? 0.68 : 0.45;
      const px = Math.sign(c) * Math.pow(Math.abs(c), 0.55) * halfW * wScale * scaleOut;
      const py = cy + Math.sign(s) * Math.pow(Math.abs(s), exp) * h * scaleOut;
      const noseCurve = dir * (1 - Math.pow(Math.abs(px / Math.max(halfW, 0.01)), 2)) * u * 0.32;
      const rakeOff = -dir * Math.pow(Math.max(0, (py - yBottom) / (yTop - yBottom)), 1.6) * Math.pow(u, 1.2) * 0.62;
      positions.push(px, py, zBase + noseCurve + rakeOff + dir * 0.022);
    }
  }

  const stride = aSteps + 1;
  for (let ui = 0; ui < uSteps; ui++) {
    for (let ai = 0; ai < aSteps; ai++) {
      const a = ui * stride + ai;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      if (isFront) {
        indices.push(a, d, b, a, c, d);
      } else {
        indices.push(a, b, d, a, d, c);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a flush curved wrap-around panoramic windshield shell conformed
 * tightly to the raked aerodynamic nose slope.
 */
function buildCurvedWindshieldGeometry(
  halfW: number,
  yBottom: number,
  yTop: number,
  length: number,
  isFront: boolean
): THREE.BufferGeometry {
  const dir = isFront ? -1 : 1;
  const uSteps = 8;
  const aSteps = 16;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let ui = 0; ui <= uSteps; ui++) {
    // Span windshield cleanly across middle-upper raked nose slope (u: 0.24..0.76)
    const u = 0.24 + (ui / uSteps) * 0.52;
    const wScale = Math.max(0.06, Math.cos(u * Math.PI * 0.5) * 0.92 + 0.08 * (1 - u));
    const yT = yTop - Math.pow(u, 1.55) * (yTop - (yBottom + 0.42));
    const yB = yBottom + Math.pow(u, 2.2) * 0.34;
    const zBase = dir * u * length;

    for (let ai = 0; ai <= aSteps; ai++) {
      // Wrap across upper front arc (+0.14π to +0.86π)
      const a = Math.PI * (0.14 + (ai / aSteps) * 0.72);
      const cy = (yB + yT) * 0.5;
      const h = (yT - yB) * 0.5;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const px = Math.sign(c) * Math.pow(Math.abs(c), 0.55) * halfW * wScale * 1.018;
      const py = cy + Math.sign(s) * Math.pow(Math.abs(s), 0.68) * h * 1.012;
      const noseCurve = dir * (1 - Math.pow(Math.abs(px / Math.max(halfW, 0.01)), 2)) * u * 0.32;
      const rakeOff = -dir * Math.pow(Math.max(0, (py - yBottom) / (yTop - yBottom)), 1.6) * Math.pow(u, 1.2) * 0.62;
      positions.push(px, py, zBase + noseCurve + rakeOff + dir * 0.045);
    }
  }

  const stride = aSteps + 1;
  for (let ui = 0; ui < uSteps; ui++) {
    for (let ai = 0; ai < aSteps; ai++) {
      const a = ui * stride + ai;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      if (isFront) {
        indices.push(a, d, b, a, c, d);
      } else {
        indices.push(a, b, d, a, d, c);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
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
    seatMat,
    whiteSeatMat,
    steelPoleMat,
    headlightMat,
    taillightMat,
    floorMat,
    roofInteriorMat,
    ledStripMat,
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

  // Build sleek aerodynamic lofted nose/tail unit
  const buildAerodynamicNose = (isFront: boolean): THREE.Group => {
    const g = new THREE.Group();
    const dir = isFront ? -1 : 1;
    const noseLen = 2.85;

    const hullGeo = buildLoftedNoseGeometry(hw, 0.68, 3.74, noseLen, isFront);
    const visorGeo = buildCurvedWindshieldGeometry(hw, 0.68, 3.74, noseLen, isFront);
    disposables.push(hullGeo, visorGeo);

    const hull = new THREE.Mesh(hullGeo, bodyMat);
    hull.castShadow = true;
    hull.receiveShadow = true;
    g.add(hull);

    // Flush curved dark-tinted panoramic windshield with subtle specular sheen
    const visor = new THREE.Mesh(visorGeo, visorMat);
    g.add(visor);

    // Subtle interior cockpit silhouette visible behind front glass
    const dashSil = new THREE.Mesh(
      new THREE.BoxGeometry(1.85, 0.42, 0.65),
      darkMetalMat
    );
    dashSil.position.set(0, 1.95, dir * 1.15);
    g.add(dashSil);

    // Helper to evaluate the exact lofted nose surface position for flush details
    const sampleNosePoint = (u: number, a: number, push = 1.015): [number, number, number] => {
      const wScale = Math.max(0.06, Math.cos(u * Math.PI * 0.5) * 0.92 + 0.08 * (1 - u));
      const yT = 3.74 - Math.pow(u, 1.55) * (3.74 - (0.68 + 0.42));
      const yB = 0.68 + Math.pow(u, 2.2) * 0.34;
      const cy = (yB + yT) * 0.5;
      const h = (yT - yB) * 0.5;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const exp = s > 0 ? 0.68 : 0.45;
      const px = Math.sign(c) * Math.pow(Math.abs(c), 0.55) * hw * wScale * push;
      const py = cy + Math.sign(s) * Math.pow(Math.abs(s), exp) * h * push;
      const noseCurve = dir * (1 - Math.pow(Math.abs(px / Math.max(hw, 0.01)), 2)) * u * 0.32;
      const rakeOff = -dir * Math.pow(Math.max(0, (py - 0.68) / (3.74 - 0.68)), 1.6) * Math.pow(u, 1.2) * 0.62;
      return [px, py, dir * u * noseLen + noseCurve + rakeOff + dir * 0.02];
    };

    // Flowing curved teal & crimson side livery ribbons conformed flush to nose shell
    const tealRibbonR = buildNoseBandGeometry(hw, 0.68, 3.74, noseLen, isFront, 0.0, 0.86, -0.34 * Math.PI, -0.14 * Math.PI, 1.012);
    const tealRibbonL = buildNoseBandGeometry(hw, 0.68, 3.74, noseLen, isFront, 0.0, 0.86, 1.14 * Math.PI, 1.34 * Math.PI, 1.012);
    const redRibbonR = buildNoseBandGeometry(hw, 0.68, 3.74, noseLen, isFront, 0.0, 0.84, -0.14 * Math.PI, -0.08 * Math.PI, 1.015);
    const redRibbonL = buildNoseBandGeometry(hw, 0.68, 3.74, noseLen, isFront, 0.0, 0.84, 1.08 * Math.PI, 1.14 * Math.PI, 1.015);
    // Sleek wrap-around teal chin band across the prow bottom
    const chinBandGeo = buildNoseBandGeometry(hw, 0.68, 3.74, noseLen, isFront, 0.62, 0.94, 1.22 * Math.PI, 1.78 * Math.PI, 1.016);
    disposables.push(tealRibbonR, tealRibbonL, redRibbonR, redRibbonL, chinBandGeo);

    g.add(new THREE.Mesh(tealRibbonR, primaryMat));
    g.add(new THREE.Mesh(tealRibbonL, primaryMat));
    g.add(new THREE.Mesh(redRibbonR, accentMat));
    g.add(new THREE.Mesh(redRibbonL, accentMat));
    g.add(new THREE.Mesh(chinBandGeo, primaryMat));

    // Sleek swept-back angled LED headlight blades (front) or crimson taillight blades (rear)
    for (const side of [-1, 1]) {
      const aLamp = side === 1 ? -0.18 * Math.PI : 1.18 * Math.PI;
      const [lx, ly, lz] = sampleNosePoint(0.7, aLamp, 0.985);
      const lampHousing = new THREE.Mesh(
        new THREE.BoxGeometry(0.56, 0.115, 0.09),
        darkMetalMat
      );
      lampHousing.position.set(lx, ly + 0.03, lz);
      lampHousing.rotation.y = side * dir * -0.48;
      lampHousing.rotation.z = side * -0.18;
      g.add(lampHousing);

      const lamp = new THREE.Mesh(
        new THREE.BoxGeometry(0.48, 0.058, 0.075),
        isFront ? headlightMat : taillightMat
      );
      lamp.position.set(lx, ly + 0.03, lz + dir * 0.034);
      lamp.rotation.y = side * dir * -0.48;
      lamp.rotation.z = side * -0.18;
      if (isFront) {
        lamp.userData.dynamic = true;
        headlightMeshes.push(lamp);
      }
      g.add(lamp);

      // Lower aerodynamic straddle cowling skirt hugging the concrete guideway beam
      const cowl = new THREE.Mesh(new THREE.BoxGeometry(0.52, 1.2, 2.0), bodyMat);
      cowl.position.set(side * 0.76, 0.18, dir * 0.88);
      g.add(cowl);
    }

    // Glowing LED destination display strip directly above curved windshield (clear of bezel)
    const [, dy, dz] = sampleNosePoint(0.22, Math.PI * 0.5, 1.04);
    const destFrame = new THREE.Mesh(
      new THREE.BoxGeometry(1.52, 0.34, 0.07),
      darkMetalMat
    );
    destFrame.rotation.order = 'YXZ';
    destFrame.position.set(0, dy - 0.12, dz + dir * 0.075);
    destFrame.rotation.y = isFront ? Math.PI : 0;
    destFrame.rotation.x = -0.44;
    g.add(destFrame);

    const destPanel = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.25), destMat);
    destPanel.rotation.order = 'YXZ';
    destPanel.position.set(0, dy - 0.12, dz + dir * 0.118);
    destPanel.rotation.y = isFront ? Math.PI : 0;
    destPanel.rotation.x = -0.44;
    g.add(destPanel);

    // Subtle brushed steel bumper grille fairing tucked cleanly inside lower chin
    const coupler = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.16, 0.18), darkMetalMat);
    coupler.position.set(0, 1.02, dir * (noseLen - 0.22));
    g.add(coupler);

    if (isFront && !isAi) {
      const spot = new THREE.SpotLight(0xfff4d4, 3.8, 115, Math.PI / 6.2, 0.45, 1.3);
      spot.position.set(0, 1.62, -2.85);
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

      // Straddle bogie skirts hugging concrete guideway beam below floor
      const skirt = new THREE.Mesh(skirtGeo, bodyMat);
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
  const bulkheadWindowBackMat = new THREE.MeshBasicMaterial({
    color: 0x10181d,
    side: THREE.FrontSide,
  });
  disposables.push(
    dashMat,
    pillarMat,
    bulkheadMat,
    bulkheadDoorMat,
    bulkheadTrimMat,
    bulkheadHandleMat,
    bulkheadWindowBackMat
  );

  // Subtle curved lower windshield sill (the sharp interactive 3-panel recessed console anchors cleanly over the bottom edge!)
  const dashMain = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.22, 0.46), dashMat);
  dashMain.position.set(0, -0.58, -1.06);
  cockpitGroup.add(dashMain);

  const dashLip = new THREE.Mesh(new THREE.BoxGeometry(2.46, 0.024, 0.06), bulkheadTrimMat);
  dashLip.position.set(0, -0.46, -0.84);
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

  // Hidden/stubbed 3D lever ref kept aligned with input so rig interface remains clean
  const cockpitLever = new THREE.Group();
  cockpitLever.visible = false;
  cockpitLever.userData.dynamic = true;
  cockpitGroup.add(cockpitLever);

  // Swept windshield A-pillars framing the wide panoramic Chattogram skyline view INSIDE frustum
  for (const side of [-1, 1]) {
    const aPillar = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.32, 0.14), pillarMat);
    aPillar.position.set(side * 0.91, 0.18, -1.18);
    aPillar.rotation.z = side * 0.28;
    aPillar.rotation.x = 0.16;
    cockpitGroup.add(aPillar);

    const rubberTrim = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.32, 0.06), bulkheadTrimMat);
    rubberTrim.position.set(side * 0.85, 0.18, -1.17);
    rubberTrim.rotation.z = side * 0.28;
    rubberTrim.rotation.x = 0.16;
    cockpitGroup.add(rubberTrim);
  }

  const roofBar = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.18, 0.42), bulkheadTrimMat);
  roofBar.position.set(0, 0.61, -1.12);
  cockpitGroup.add(roofBar);

  // Solid matte enclosed side walls, floor & ceiling joining A-pillars to rear bulkhead (NO hollow gaps!)
  for (const side of [-1, 1]) {
    const cabWall = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 1.95), bulkheadMat);
    cabWall.position.set(side * 1.18, 0.0, -0.1);
    cabWall.rotation.y = side === 1 ? -Math.PI / 2 : Math.PI / 2;
    cockpitGroup.add(cabWall);
  }
  const cabCeiling = new THREE.Mesh(new THREE.PlaneGeometry(2.45, 2.5), bulkheadMat);
  cabCeiling.position.set(0, 0.72, -0.1);
  cabCeiling.rotation.x = Math.PI / 2;
  cockpitGroup.add(cabCeiling);

  const cabFloor = new THREE.Mesh(new THREE.PlaneGeometry(2.45, 2.5), bulkheadTrimMat);
  cabFloor.position.set(0, -0.92, -0.1);
  cabFloor.rotation.x = -Math.PI / 2;
  cockpitGroup.add(cabFloor);

  // ===== SOLID OPAQUE REAR COCKPIT BULKHEAD PARTITION WALL (faces forward toward driver, zero reflection/mirror!) =====
  const rearZ = 1.04;
  const rearWall = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 2.0), bulkheadMat);
  rearWall.position.set(0, -0.1, rearZ);
  rearWall.rotation.y = Math.PI; // FrontSide faces -Z (straight toward the Captain!)
  cockpitGroup.add(rearWall);

  // Subtle horizontal chair-rail wainscot trim across the matte bulkhead so it reads like real transit paneling
  const wainscot = new THREE.Mesh(new THREE.BoxGeometry(2.44, 0.04, 0.025), bulkheadTrimMat);
  wainscot.position.set(0, -0.34, rearZ - 0.012);
  cockpitGroup.add(wainscot);

  // Gentle overhead matte cabin light so the rear bulkhead door, window & placard stay crisp (no harsh glare)
  const cabLight = new THREE.PointLight(0xfff4e0, 1.35, 3.6, 1.4);
  cabLight.position.set(0, 0.56, 0.18);
  cockpitGroup.add(cabLight);

  // Door recess frame trim around closed interior crew partition door
  const doorW = 0.8;
  const doorH = 1.62;
  const doorCenterY = -0.12;
  const frameTop = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.14, 0.07, 0.06), bulkheadTrimMat);
  frameTop.position.set(0, doorCenterY + doorH * 0.5 + 0.03, rearZ - 0.025);
  cockpitGroup.add(frameTop);

  for (const side of [-1, 1]) {
    const frameStile = new THREE.Mesh(new THREE.BoxGeometry(0.07, doorH + 0.1, 0.06), bulkheadTrimMat);
    frameStile.position.set(side * (doorW * 0.5 + 0.035), doorCenterY, rearZ - 0.025);
    cockpitGroup.add(frameStile);
  }

  // Closed matte interior partition door slab
  const doorSlab = new THREE.Mesh(new THREE.BoxGeometry(doorW, doorH, 0.045), bulkheadDoorMat);
  doorSlab.position.set(0, doorCenterY, rearZ - 0.02);
  cockpitGroup.add(doorSlab);

  // Bottom scuff kickplate on crew door
  const kickPlate = new THREE.Mesh(new THREE.BoxGeometry(doorW - 0.04, 0.24, 0.055), bulkheadTrimMat);
  kickPlate.position.set(0, doorCenterY - doorH * 0.5 + 0.14, rearZ - 0.025);
  cockpitGroup.add(kickPlate);

  // Small framed non-reflective dark tinted viewing window inside door
  const winFrame = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.44, 0.06), bulkheadTrimMat);
  winFrame.position.set(0, 0.18, rearZ - 0.028);
  cockpitGroup.add(winFrame);
  const winPane = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.36), bulkheadWindowBackMat);
  winPane.position.set(0, 0.18, rearZ - 0.06);
  winPane.rotation.y = Math.PI;
  cockpitGroup.add(winPane);

  // Horizontal brushed door grab handle & latch lever
  const doorHandle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.014, 0.014, 0.26, 10),
    bulkheadHandleMat
  );
  doorHandle.position.set(-0.26, -0.14, rearZ - 0.07);
  cockpitGroup.add(doorHandle);
  for (const hy of [-0.04, -0.24]) {
    const bracket = new THREE.Mesh(
      new THREE.BoxGeometry(0.024, 0.024, 0.05),
      bulkheadHandleMat
    );
    bracket.position.set(-0.26, hy, rearZ - 0.045);
    cockpitGroup.add(bracket);
  }

  // Crew Only matte placard texture on upper right bulkhead wall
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
  crewSign.position.set(0.66, 0.22, rearZ - 0.02);
  crewSign.rotation.y = Math.PI;
  cockpitGroup.add(crewSign);
  disposables.push(crewTex, crewMat);

  // Subtle ambient driver-side safety grab rail on left rear wall
  const sideRail = new THREE.Mesh(
    new THREE.CylinderGeometry(0.015, 0.015, 0.65, 8),
    bulkheadHandleMat
  );
  sideRail.position.set(-0.62, -0.05, rearZ - 0.06);
  cockpitGroup.add(sideRail);

  // Animated Windshield Wiper
  const wiperGroup = new THREE.Group();
  wiperGroup.position.set(0.16, -0.34, -1.24);
  wiperGroup.userData.dynamic = true;
  const wiperArm = new THREE.Mesh(
    new THREE.BoxGeometry(0.014, 0.56, 0.014),
    bulkheadTrimMat
  );
  wiperArm.position.y = 0.28;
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
    cockpitDashCanvas,
    cockpitDashCtx,
    cockpitDashTexture,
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
