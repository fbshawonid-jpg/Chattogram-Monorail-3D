import * as THREE from 'three';
import { mergeColoredParts } from '../utils/mergeStatic';
import type { LineDef } from '../systems/types';

const SECTION_COUNT = 10;
const ROAD_CODES = {
  residential: 6,
  livingStreet: 7,
  service: 8,
  pedestrian: 16,
  footway: 17,
  path: 18,
  cycleway: 19,
};
const VEHICLE_KINDS = [
  'cng',
  'truck',
  'battery',
  'bicycle',
  'bus',
  'car',
  'motorbike',
] as const;
const OUTFITS = ['lungi', 'panjabi', 'saree', 'salwar', 'school', 'shirt'] as const;
const SHOP_KINDS = ['tea', 'produce', 'fuchka', 'grocery', 'mobile'] as const;
const VEHICLE_CAPACITIES = [16, 6, 12, 12, 7, 16, 14];
const PEDESTRIAN_CAPACITY = 34;
const SHOP_CAPACITY = 28;
const STATIC_PROP_LIMIT = 90;
const MAX_OBJECT_DISTANCE = 230;
const SAFE_PIER_DISTANCE = 4.5;
const CROSSING_CYCLE_SEC = 26;
const CROSSING_GREEN_SEC = 5;

export type StreetVehicleKind = (typeof VEHICLE_KINDS)[number];

export interface StreetRoad {
  points: THREE.Vector2[];
  width: number;
  kind: number;
}

interface StreetPath {
  id: number;
  points: THREE.Vector2[];
  cumulative: number[];
  length: number;
  width: number;
  kind: number;
  section: number;
  closed: boolean;
  crossings: Crossing[];
}

interface VehicleAgent {
  path: StreetPath;
  distance: number;
  direction: 1 | -1;
  speed: number;
  kind: StreetVehicleKind;
  seed: number;
}

interface WalkerAgent {
  path: StreetPath;
  distance: number;
  direction: 1 | -1;
  side: 1 | -1;
  outfit: number;
  speed: number;
  standing: boolean;
  chatting: boolean;
  chatDirection: 1 | -1;
  phase: number;
  crossing?: Crossing;
}

interface Crossing {
  path: StreetPath;
  distance: number;
  point: THREE.Vector2;
  tangent: THREE.Vector2;
  width: number;
  phase: number;
}

interface ShopPlacement {
  position: THREE.Vector2;
  yaw: number;
  kind: number;
  sign: number;
}

interface StreetProp {
  position: THREE.Vector2;
  yaw: number;
  scale: number;
}

interface StreetSection {
  paths: StreetPath[];
  vehiclePaths: StreetPath[];
  vehicles: VehicleAgent[];
  walkers: WalkerAgent[];
  shops: ShopPlacement[];
  poles: StreetProp[];
  bins: StreetProp[];
  busStops: StreetProp[];
  wires: { a: THREE.Vector2; b: THREE.Vector2 }[];
  crossings: Crossing[];
}

interface StreetModel {
  geometry: THREE.BufferGeometry;
  mesh: THREE.InstancedMesh;
}

interface RoadPose {
  point: THREE.Vector2;
  tangent: THREE.Vector2;
}

type Part = {
  geometry: THREE.BufferGeometry;
  color: number;
  position?: THREE.Vector3;
  rotation?: THREE.Euler;
};

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

function makePart(
  geometry: THREE.BufferGeometry,
  color: number,
  x = 0,
  y = 0,
  z = 0,
  rotation?: THREE.Euler
): Part {
  return {
    geometry,
    color,
    position: new THREE.Vector3(x, y, z),
    rotation,
  };
}

function addBox(
  parts: Part[],
  color: number,
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
  length: number,
  rotation?: THREE.Euler
): void {
  parts.push(makePart(new THREE.BoxGeometry(width, height, length), color, x, y, z, rotation));
}

function finishModel(parts: Part[]): THREE.BufferGeometry {
  const matrix = new THREE.Matrix4();
  const partsForMerge = parts.map((part) => {
    matrix.compose(
      part.position ?? new THREE.Vector3(),
      part.rotation
        ? new THREE.Quaternion().setFromEuler(part.rotation)
        : new THREE.Quaternion(),
      new THREE.Vector3(1, 1, 1)
    );
    return { geo: part.geometry, color: part.color, matrix: matrix.clone() };
  });
  const geometry = mergeColoredParts(partsForMerge);
  for (const part of parts) part.geometry.dispose();
  geometry.computeBoundingSphere();
  return geometry;
}

function createVehicleGeometry(kind: StreetVehicleKind): THREE.BufferGeometry {
  const parts: Part[] = [];
  const wheel = (x: number, y: number, z: number, radius: number, width: number) =>
    makePart(
      new THREE.CylinderGeometry(radius, radius, width, 8),
      0x252729,
      x,
      y,
      z,
      new THREE.Euler(0, 0, Math.PI / 2)
    );

  if (kind === 'cng') {
    addBox(parts, 0x13934e, 0, 0.67, 0, 1.42, 0.76, 2.35);
    addBox(parts, 0x13934e, 0, 1.25, 0.12, 1.28, 0.82, 1.62);
    addBox(parts, 0x101719, 0, 1.72, 0.12, 1.36, 0.12, 1.78);
    addBox(parts, 0x15191b, 0, 0.92, -0.89, 1.34, 0.24, 0.46);
    addBox(parts, 0x8fc5d1, 0, 1.34, -0.72, 0.96, 0.55, 0.06);
    for (const x of [-0.76, 0.76]) {
      parts.push(wheel(x, 0.34, -0.72, 0.34, 0.15), wheel(x, 0.34, 0.72, 0.34, 0.15));
    }
    addBox(parts, 0xffd569, -0.48, 0.77, -1.2, 0.2, 0.13, 0.06);
    addBox(parts, 0xffd569, 0.48, 0.77, -1.2, 0.2, 0.13, 0.06);
  } else if (kind === 'truck') {
    addBox(parts, 0xe4b51d, 0, 0.8, -2.1, 2.2, 1.45, 2.45);
    addBox(parts, 0xb44532, 0, 1.02, 0.65, 2.35, 1.85, 4.9);
    addBox(parts, 0xf0c83b, 0, 0.92, 0.65, 2.43, 0.16, 4.95);
    for (let z = -1.25; z <= 2.55; z += 0.72) {
      addBox(parts, 0xf2a137, 0, 1.96, z, 2.42, 0.18, 0.1);
      addBox(parts, 0x31857c, 0, 1.53, z + 0.34, 2.42, 0.16, 0.1);
    }
    addBox(parts, 0x9bcbd3, 0, 1.35, -3.03, 1.55, 0.68, 0.08);
    for (const x of [-1.0, 1.0]) {
      parts.push(
        wheel(x, 0.42, -2.0, 0.42, 0.2),
        wheel(x, 0.42, 1.95, 0.42, 0.2),
        wheel(x, 0.42, 0.75, 0.42, 0.2)
      );
    }
  } else if (kind === 'battery') {
    addBox(parts, 0x0877c4, 0, 0.52, 0.15, 1.95, 0.55, 2.9);
    addBox(parts, 0x0877c4, 0, 1.5, 0.63, 1.86, 0.12, 2.4);
    addBox(parts, 0x117fc7, -0.78, 1.0, 0.58, 0.1, 1.15, 0.1);
    addBox(parts, 0x117fc7, 0.78, 1.0, 0.58, 0.1, 1.15, 0.1);
    addBox(parts, 0xe5484b, 0, 0.94, 0.15, 1.55, 0.27, 0.68);
    addBox(parts, 0xe5484b, 0, 0.96, 1.0, 1.55, 0.28, 0.56);
    for (const x of [-0.94, 0.94]) {
      parts.push(wheel(x, 0.33, -0.92, 0.32, 0.13), wheel(x, 0.33, 1.1, 0.32, 0.13));
    }
    addBox(parts, 0x1b5ba2, 0, 2.0, 0.6, 2.4, 0.12, 2.65);
    addBox(parts, 0x2586d1, 0, 1.82, 1.45, 2.4, 0.42, 0.16);
  } else if (kind === 'bicycle') {
    for (const z of [-0.82, 0.82]) {
      parts.push(
        makePart(
          new THREE.TorusGeometry(0.43, 0.045, 5, 12),
          0x27292b,
          0,
          0.48,
          z,
          new THREE.Euler(0, Math.PI / 2, 0)
        )
      );
    }
    addBox(parts, 0xb13930, 0, 0.68, 0, 0.08, 0.08, 1.5);
    addBox(parts, 0xb13930, 0, 0.68, 0, 0.08, 0.08, 0.78, new THREE.Euler(0.55, 0, 0));
    addBox(parts, 0xb13930, 0, 0.68, 0, 0.08, 0.08, 0.78, new THREE.Euler(-0.55, 0, 0));
    addBox(parts, 0x292d31, 0, 1.12, -0.1, 0.34, 0.58, 0.28);
    parts.push(makePart(new THREE.SphereGeometry(0.17, 6, 5), 0xc98d60, 0, 1.55, -0.12));
    addBox(parts, 0x31393a, 0, 1.73, -0.12, 0.38, 0.1, 0.32);
    addBox(parts, 0xb13930, -0.19, 0.67, 0.02, 0.05, 0.52, 0.06);
    addBox(parts, 0xb13930, 0.19, 0.67, 0.02, 0.05, 0.52, 0.06);
  } else if (kind === 'bus') {
    addBox(parts, 0x1670aa, 0, 1.55, 0, 2.55, 2.6, 8.4);
    addBox(parts, 0xf0e8d2, 0, 2.82, 0.1, 2.55, 0.22, 8.35);
    addBox(parts, 0x93c8d6, 0, 2.18, 0.04, 2.58, 0.77, 7.55);
    addBox(parts, 0x1670aa, 0, 0.48, 0, 2.62, 0.42, 8.48);
    for (const x of [-1.08, 1.08]) {
      parts.push(wheel(x, 0.43, -2.55, 0.43, 0.2), wheel(x, 0.43, 2.55, 0.43, 0.2));
    }
  } else if (kind === 'car') {
    addBox(parts, 0xd9d5ca, 0, 0.63, 0, 1.82, 0.68, 4.3);
    addBox(parts, 0x8bb8c5, 0, 1.2, 0.12, 1.58, 0.64, 2.15);
    addBox(parts, 0xe1dfd5, 0, 1.58, 0.12, 1.46, 0.13, 1.95);
    for (const x of [-0.97, 0.97]) {
      parts.push(wheel(x, 0.34, -1.27, 0.34, 0.15), wheel(x, 0.34, 1.27, 0.34, 0.15));
    }
    addBox(parts, 0xffe7a3, -0.59, 0.72, -2.13, 0.25, 0.16, 0.08);
    addBox(parts, 0xffe7a3, 0.59, 0.72, -2.13, 0.25, 0.16, 0.08);
  } else {
    parts.push(
      wheel(0, 0.38, -0.7, 0.36, 0.15),
      wheel(0, 0.38, 0.7, 0.36, 0.15)
    );
    addBox(parts, 0xb03d2b, 0, 0.73, 0, 0.42, 0.3, 1.1);
    addBox(parts, 0x23282b, 0, 1.19, 0.05, 0.42, 0.58, 0.35);
    parts.push(makePart(new THREE.SphereGeometry(0.17, 6, 5), 0xc98d60, 0, 1.65, 0.02));
    addBox(parts, 0x263f52, 0, 1.9, 0.02, 0.42, 0.12, 0.36);
  }
  return finishModel(parts);
}

function createPersonGeometry(outfit: number): THREE.BufferGeometry {
  const parts: Part[] = [];
  const shirts = [0xd09a3e, 0xe5e1d4, 0x9d4764, 0x2c8d89, 0xf2eee2, 0x487a9a];
  const pants = [0x46514a, 0x76694e, 0x583c4b, 0x424b60, 0x273d68, 0x303941];
  addBox(parts, shirts[outfit], 0, 1.08, 0, 0.55, outfit === 1 ? 0.9 : 0.68, 0.34);
  addBox(parts, 0xc88d63, 0, 1.67, 0, 0.35, 0.38, 0.35);
  parts.push(makePart(new THREE.SphereGeometry(0.2, 7, 6), 0xc88d63, 0, 1.92, 0));
  addBox(parts, 0x262421, 0, 2.1, 0, 0.37, 0.1, 0.37);
  if (outfit === 2) {
    parts.push(
      makePart(
        new THREE.ConeGeometry(0.49, 1.0, 5),
        shirts[outfit],
        0,
        0.52,
        0.03,
        new THREE.Euler(Math.PI, 0, 0)
      )
    );
    addBox(parts, shirts[outfit], 0, 1.5, 0.19, 0.17, 0.24, 0.08);
  } else if (outfit === 1) {
    addBox(parts, shirts[outfit], 0, 0.62, 0, 0.52, 0.78, 0.36);
  } else if (outfit === 0) {
    addBox(parts, pants[outfit], 0, 0.52, 0, 0.5, 0.55, 0.34);
    addBox(parts, 0xd8c6a0, 0, 0.55, 0.01, 0.52, 0.08, 0.36);
  } else {
    addBox(parts, pants[outfit], -0.15, 0.5, 0.01, 0.22, 0.64, 0.27);
    addBox(parts, pants[outfit], 0.15, 0.5, 0.01, 0.22, 0.64, 0.27);
  }
  addBox(parts, 0x27292a, -0.19, 0.27, 0.08, 0.18, 0.48, 0.18, new THREE.Euler(0, 0, -0.12));
  addBox(parts, 0x27292a, 0.19, 0.27, -0.08, 0.18, 0.48, 0.18, new THREE.Euler(0, 0, 0.12));
  addBox(parts, shirts[outfit], -0.36, 1.08, 0, 0.16, 0.65, 0.2, new THREE.Euler(0, 0, -0.18));
  addBox(parts, shirts[outfit], 0.36, 1.08, 0, 0.16, 0.65, 0.2, new THREE.Euler(0, 0, 0.18));
  return finishModel(parts);
}

function createShopGeometry(kind: number): THREE.BufferGeometry {
  const parts: Part[] = [];
  if (kind === 0) {
    addBox(parts, 0x976c45, 0, 0.55, 0, 2.2, 0.9, 1.45);
    addBox(parts, 0xe0c28b, 0, 1.11, -0.05, 2.35, 0.12, 1.55);
    addBox(parts, 0xc54632, 0, 1.9, 0.02, 2.85, 0.16, 2.1);
    for (const x of [-1.2, 1.2]) addBox(parts, 0x775b43, x, 1.48, 0.02, 0.09, 0.85, 0.1);
    addBox(parts, 0x75563e, 0, 0.32, 1.1, 1.7, 0.12, 0.36);
  } else if (kind === 1 || kind === 2) {
    addBox(parts, 0x986334, 0, 0.47, 0, 1.8, 0.75, 1.45);
    addBox(parts, 0xc79445, 0, 0.88, 0, 1.9, 0.12, 1.55);
    if (kind === 1) {
      addBox(parts, 0x3b813c, -0.44, 1.08, 0.04, 0.42, 0.35, 0.42);
      addBox(parts, 0xe6aa3a, 0.12, 1.06, 0.05, 0.4, 0.32, 0.4);
      addBox(parts, 0xe75e41, 0.57, 1.09, -0.02, 0.36, 0.37, 0.38);
    } else {
      addBox(parts, 0x919a98, -0.47, 1.0, 0.02, 0.38, 0.42, 0.38);
      addBox(parts, 0xc2c4b6, 0.18, 1.0, 0.02, 0.42, 0.42, 0.4);
      addBox(parts, 0x8f4234, 0.7, 1.04, 0.02, 0.28, 0.3, 0.28);
    }
    parts.push(
      makePart(new THREE.CylinderGeometry(0.06, 0.06, 0.78, 7), 0x4b4438, -0.72, 1.53, 0),
      makePart(
        new THREE.ConeGeometry(1.12, 0.34, 8),
        kind === 1 ? 0xe05a37 : 0x318bc4,
        -0.72,
        1.95,
        0
      )
    );
  } else if (kind === 3) {
    addBox(parts, 0xdec8a5, 0, 1.13, 0, 2.7, 2.2, 1.2);
    addBox(parts, 0x435457, 0, 0.77, -0.63, 2.35, 0.9, 0.08);
    for (let y = 0.42; y < 1.08; y += 0.18) {
      addBox(parts, 0x687478, 0, y, -0.69, 2.25, 0.035, 0.05);
    }
    addBox(parts, 0x963d35, 0, 2.33, 0, 2.9, 0.15, 1.35);
    addBox(parts, 0x5e4936, -1.16, 1.18, -0.65, 0.14, 2.1, 0.14);
    addBox(parts, 0x5e4936, 1.16, 1.18, -0.65, 0.14, 2.1, 0.14);
  } else {
    addBox(parts, 0x92a1a1, 0, 1.13, 0, 2.7, 2.2, 1.2);
    addBox(parts, 0x34474d, 0, 0.77, -0.63, 2.35, 0.9, 0.08);
    for (let y = 0.42; y < 1.08; y += 0.18) {
      addBox(parts, 0x788a89, 0, y, -0.69, 2.25, 0.035, 0.05);
    }
    addBox(parts, 0x327895, 0, 2.33, 0, 2.9, 0.15, 1.35);
    for (let x = -0.8; x <= 0.8; x += 0.8) {
      addBox(parts, 0xd1d5cd, x, 1.58, -0.73, 0.47, 0.47, 0.06);
    }
  }
  return finishModel(parts);
}

function createPoleGeometry(): THREE.BufferGeometry {
  const parts: Part[] = [];
  addBox(parts, 0x57534a, 0, 3.5, 0, 0.18, 7, 0.18);
  addBox(parts, 0x665c4c, 0, 6.35, 0, 1.4, 0.12, 0.12);
  addBox(parts, 0x49443b, -0.5, 6.35, 0, 0.1, 0.5, 0.1);
  addBox(parts, 0x49443b, 0.5, 6.35, 0, 0.1, 0.5, 0.1);
  return finishModel(parts);
}

function createBinGeometry(): THREE.BufferGeometry {
  const parts: Part[] = [];
  parts.push(makePart(new THREE.CylinderGeometry(0.23, 0.19, 0.7, 7), 0x53655f, 0, 0.36, 0));
  parts.push(makePart(new THREE.CylinderGeometry(0.25, 0.25, 0.08, 7), 0x393f3b, 0, 0.75, 0));
  return finishModel(parts);
}

function createBusStopGeometry(): THREE.BufferGeometry {
  const parts: Part[] = [];
  addBox(parts, 0x778d8d, 0, 1.25, 0, 2.4, 0.12, 1.2);
  addBox(parts, 0xb55538, 0, 2.25, 0, 2.7, 0.16, 1.5);
  for (const x of [-1.05, 1.05]) addBox(parts, 0x536b6c, x, 1.72, 0, 0.1, 1.0, 0.1);
  addBox(parts, 0x9bc1c2, 0, 1.72, 0.47, 2.0, 0.85, 0.06);
  addBox(parts, 0x7b6248, 0, 0.56, -0.05, 1.8, 0.12, 0.38);
  return finishModel(parts);
}

function createWireGeometry(): THREE.BufferGeometry {
  return new THREE.BoxGeometry(0.045, 0.045, 1);
}

function createSignTextures(): THREE.CanvasTexture[] {
  const labels = ['চা বিরতি', 'তাজা বাজার', 'ঝাল ফুচকা', 'পাড়া মুদি', 'মোবাইল ঘর'];
  return labels.map((label, index) => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Could not create Bangla street-sign canvas.');
    context.fillStyle = ['#9d3e2c', '#356744', '#bd7330', '#355b7b', '#526a75'][index];
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.strokeStyle = '#f3d68c';
    context.lineWidth = 8;
    context.strokeRect(5, 5, canvas.width - 10, canvas.height - 10);
    context.fillStyle = '#fff0ce';
    context.font = 'bold 60px sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(label, canvas.width / 2, canvas.height / 2);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 2;
    return texture;
  });
}

function createInstancedModel(
  root: THREE.Group,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  capacity: number
): StreetModel {
  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  mesh.count = 0;
  mesh.frustumCulled = false;
  root.add(mesh);
  return { geometry, mesh };
}

function makeRoadPath(
  road: StreetRoad,
  section: number,
  id: number,
  closed = false
): StreetPath | null {
  const points: THREE.Vector2[] = [];
  for (const point of road.points) {
    if (!points.length || points.at(-1)!.distanceToSquared(point) > 0.25) {
      points.push(point.clone());
    }
  }
  if (points.length < 2) return null;
  const rawLength = points.reduce(
    (length, point, index) => index ? length + point.distanceTo(points[index - 1]) : length,
    0
  );
  const curve = new THREE.CatmullRomCurve3(
    points.map((point) => new THREE.Vector3(point.x, 0, point.y)),
    closed,
    'centripetal',
    0.5
  );
  const smooth = curve.getPoints(Math.max(8, Math.ceil(rawLength / 5)));
  const sampled = smooth.map((point) => new THREE.Vector2(point.x, point.z));
  const cumulative = [0];
  let length = 0;
  for (let index = 1; index < sampled.length; index += 1) {
    length += sampled[index - 1].distanceTo(sampled[index]);
    cumulative.push(length);
  }
  if (length < 15) return null;
  return {
    id,
    points: sampled,
    cumulative,
    length,
    width: Math.max(2, road.width),
    kind: road.kind,
    section,
    closed,
    crossings: [],
  };
}

function samplePath(path: StreetPath, distance: number): RoadPose {
  const d = Math.max(0, Math.min(path.length, distance));
  let index = 1;
  while (index < path.cumulative.length - 1 && path.cumulative[index] < d) index += 1;
  const start = path.points[index - 1];
  const end = path.points[index];
  const segmentLength = path.cumulative[index] - path.cumulative[index - 1];
  const ratio = segmentLength ? (d - path.cumulative[index - 1]) / segmentLength : 0;
  return {
    point: start.clone().lerp(end, ratio),
    tangent: end.clone().sub(start).normalize(),
  };
}

function pointSegmentDistance(point: THREE.Vector2, a: THREE.Vector2, b: THREE.Vector2): number {
  const delta = b.clone().sub(a);
  const denominator = delta.lengthSq();
  const ratio = denominator
    ? Math.max(0, Math.min(1, point.clone().sub(a).dot(delta) / denominator))
    : 0;
  return point.distanceTo(a.clone().addScaledVector(delta, ratio));
}

function distanceToRoute(point: THREE.Vector2, route: THREE.Vector2[]): number {
  let nearest = Infinity;
  for (let index = 1; index < route.length; index += 1) {
    nearest = Math.min(nearest, pointSegmentDistance(point, route[index - 1], route[index]));
  }
  return nearest;
}

export function createRouteSectionLookup(line: LineDef): (point: THREE.Vector2) => number {
  const route = line.mapRoute.map(([longitude, latitude]) =>
    new THREE.Vector2(
      (longitude - 91.8) * 111_320 * Math.cos((22.35 * Math.PI) / 180),
      -(latitude - 22.35) * 111_320
    )
  );
  const stationIndices: number[] = [];
  let minimumIndex = 0;
  for (const station of line.stations) {
    const position = new THREE.Vector2(
      (station.mapPosition[0] - 91.8) * 111_320 * Math.cos((22.35 * Math.PI) / 180),
      -(station.mapPosition[1] - 22.35) * 111_320
    );
    let nearestIndex = minimumIndex;
    let nearestDistance = Infinity;
    for (let index = minimumIndex; index < route.length; index += 1) {
      const distance = route[index].distanceTo(position);
      if (distance < nearestDistance) {
        nearestIndex = index;
        nearestDistance = distance;
      }
    }
    stationIndices.push(nearestIndex);
    minimumIndex = nearestIndex;
  }

  const progress = new Array<number>(route.length);
  for (let stationIndex = 1; stationIndex < stationIndices.length; stationIndex += 1) {
    const start = stationIndices[stationIndex - 1];
    const end = stationIndices[stationIndex];
    let segmentLength = 0;
    const cumulative = [0];
    for (let index = start + 1; index <= end; index += 1) {
      segmentLength += route[index - 1].distanceTo(route[index]);
      cumulative.push(segmentLength);
    }
    const tStart = line.stations[stationIndex - 1].t;
    const tEnd = line.stations[stationIndex].t;
    for (let index = start; index <= end; index += 1) {
      const distance = cumulative[index - start];
      progress[index] = tStart + (tEnd - tStart) * (segmentLength ? distance / segmentLength : 0);
    }
  }
  const firstIndex = stationIndices[0] ?? 0;
  const lastIndex = stationIndices.at(-1) ?? route.length - 1;
  for (let index = 0; index < firstIndex; index += 1) {
    progress[index] = line.stations[0]?.t ?? 0;
  }
  for (let index = lastIndex + 1; index < route.length; index += 1) {
    progress[index] = line.stations.at(-1)?.t ?? 1;
  }
  for (let index = 0; index < progress.length; index += 1) {
    if (!Number.isFinite(progress[index])) progress[index] = line.stations[0]?.t ?? 0;
  }

  return (point) => {
    let bestDistance = Infinity;
    let bestProgress = progress[0] ?? 0;
    for (let index = 1; index < route.length; index += 1) {
      const start = route[index - 1];
      const delta = route[index].clone().sub(start);
      const denominator = delta.lengthSq();
      const ratio = denominator
        ? Math.max(0, Math.min(1, point.clone().sub(start).dot(delta) / denominator))
        : 0;
      const distance = point.distanceTo(start.clone().addScaledVector(delta, ratio));
      if (distance < bestDistance) {
        bestDistance = distance;
        bestProgress = progress[index - 1] +
          (progress[index] - progress[index - 1]) * ratio;
      }
    }
    return Math.min(
      SECTION_COUNT - 1,
      Math.max(0, Math.floor(bestProgress * SECTION_COUNT))
    );
  };
}

function pointInPolygon(point: THREE.Vector2, polygon: THREE.Vector2[]): boolean {
  let inside = false;
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index++) {
    const a = polygon[index];
    const b = polygon[previous];
    if (
      (a.y > point.y) !== (b.y > point.y) &&
      point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x
    ) {
      inside = !inside;
    }
  }
  return inside;
}

function pointNearBuildings(point: THREE.Vector2, radius: number, buildings: THREE.Vector2[][]): boolean {
  for (const polygon of buildings) {
    if (pointInPolygon(point, polygon)) return true;
    for (let index = 1; index < polygon.length; index += 1) {
      if (pointSegmentDistance(point, polygon[index - 1], polygon[index]) < radius) return true;
    }
  }
  return false;
}

function deterministicUnit(seed: number): number {
  const value = Math.sin(seed * 12.9898 + 78.233) * 43_758.5453;
  return value - Math.floor(value);
}

export function advanceTrafficDistance(distance: number, delta: number, length: number): number {
  if (!(length > 0)) return 0;
  return ((distance + delta) % length + length) % length;
}

export function getLeftLanePosition(
  center: THREE.Vector2,
  tangent: THREE.Vector2,
  roadWidth: number,
  direction: 1 | -1
): THREE.Vector2 {
  const offset = Math.max(1.2, Math.min(roadWidth * 0.28, roadWidth * 0.5 - 0.85));
  return center.clone().add(
    new THREE.Vector2(tangent.y, -tangent.x).multiplyScalar(offset * direction)
  );
}

export function isTrafficMoveClear(
  target: THREE.Vector2,
  blockers: THREE.Vector2[],
  minimumGap: number
): boolean {
  return blockers.every((blocker) => target.distanceTo(blocker) >= minimumGap);
}

function sectionCrossings(paths: StreetPath[], route: THREE.Vector2[]): Crossing[] {
  const ends: { path: StreetPath; distance: number; point: THREE.Vector2; tangent: THREE.Vector2 }[] = [];
  for (const path of paths) {
    if (path.kind > ROAD_CODES.service || path.width < 3.8 || path.length < 35) continue;
    const start = samplePath(path, 0);
    const finish = samplePath(path, path.length);
    ends.push({ path, distance: 0, point: start.point, tangent: start.tangent });
    ends.push({ path, distance: path.length, point: finish.point, tangent: finish.tangent });
  }
  const cells = new Map<string, number[]>();
  const cellSize = 4;
  ends.forEach(({ point }, index) => {
    const cellX = Math.floor(point.x / cellSize);
    const cellY = Math.floor(point.y / cellSize);
    const key = `${cellX}:${cellY}`;
    const bucket = cells.get(key) ?? [];
    bucket.push(index);
    cells.set(key, bucket);
  });
  const crossings: Crossing[] = [];
  const claimed = new Set<string>();
  for (let i = 0; i < ends.length; i += 1) {
    const candidate = ends[i];
    const cellX = Math.floor(candidate.point.x / cellSize);
    const cellY = Math.floor(candidate.point.y / cellSize);
    const nearbyIndices: number[] = [];
    for (let x = cellX - 1; x <= cellX + 1; x += 1) {
      for (let y = cellY - 1; y <= cellY + 1; y += 1) {
        nearbyIndices.push(...(cells.get(`${x}:${y}`) ?? []));
      }
    }
    const neighbors = nearbyIndices
      .filter((index) => index !== i)
      .map((index) => ends[index])
      .filter((end) => end.path !== candidate.path && end.point.distanceTo(candidate.point) < 3.8);
    if (!neighbors.length) continue;
    const key = `${Math.round(candidate.point.x / 6)}:${Math.round(candidate.point.y / 6)}`;
    if (claimed.has(key)) continue;
    if (crossings.some((crossing) => crossing.point.distanceTo(candidate.point) < 5)) continue;
    claimed.add(key);
    const path = [candidate, ...neighbors]
      .filter(({ path: road }) => road.kind <= ROAD_CODES.service && road.width >= 3.8)
      .sort((a, b) => a.path.width - b.path.width)[0];
    if (!path) continue;
    const insideDistance = path.distance === 0 ? 8 : path.path.length - 8;
    const pose = samplePath(path.path, insideDistance);
    if (distanceToRoute(pose.point, route) < SAFE_PIER_DISTANCE + 2) continue;
    const crossing: Crossing = {
      path: path.path,
      distance: insideDistance,
      point: pose.point,
      tangent: pose.tangent,
      width: Math.min(10, path.path.width),
      phase: deterministicUnit(i + Math.floor(candidate.point.x * 31)) * CROSSING_CYCLE_SEC,
    };
    path.path.crossings.push(crossing);
    crossings.push(crossing);
  }
  return crossings;
}

function createDrivingRoutes(
  paths: StreetPath[],
  section: number,
  route: THREE.Vector2[]
): StreetPath[] {
  const eligible = paths.filter((path) =>
    path.kind <= ROAD_CODES.service &&
    path.width >= 4 &&
    path.length >= 55 &&
    path.points.every((point) =>
      distanceToRoute(point, route) >= SAFE_PIER_DISTANCE + laneOffset(path.width) + 0.5
    )
  );
  const endpoints = eligible.flatMap((path) => [
    { path, atStart: true, point: path.points[0] },
    { path, atStart: false, point: path.points.at(-1)! },
  ]);
  const linksAt = (point: THREE.Vector2, excluded: StreetPath) =>
    endpoints.filter((end) =>
      end.path !== excluded && end.point.distanceTo(point) < 4.2
    );
  const loops: StreetPath[] = [];
  const usedLoops = new Set<string>();
  let routeId = section * 1000;

  for (const start of eligible) {
    if (start.length < 95) continue;
    for (const startDirection of [1, -1] as const) {
      const startAtStart = startDirection === 1;
      const segments: { path: StreetPath; direction: 1 | -1 }[] = [];
      const visited = new Set<string>();
      let current = start;
      let direction = startDirection;
      let closed = false;

      for (let step = 0; step < 8; step += 1) {
        const edgeKey = `${current.id}:${direction}`;
        if (visited.has(edgeKey)) break;
        visited.add(edgeKey);
        segments.push({ path: current, direction });
        const exit = direction === 1 ? current.points.at(-1)! : current.points[0];
        const links = linksAt(exit, current);
        const closesAtStart = links.some((link) =>
          link.path === start && link.atStart === startAtStart
        );
        if (closesAtStart && segments.length >= 2) {
          closed = true;
          break;
        }
        const candidates = links.filter((link) =>
          !visited.has(`${link.path.id}:${link.atStart ? 1 : -1}`)
        );
        if (!candidates.length) break;

        const currentPose = samplePath(current, direction === 1 ? current.length : 0);
        const heading = currentPose.tangent.multiplyScalar(direction);
        candidates.sort((a, b) => {
          const directionA = a.atStart ? 1 : -1;
          const directionB = b.atStart ? 1 : -1;
          const tangentA = samplePath(a.path, a.atStart ? 0 : a.path.length).tangent
            .multiplyScalar(directionA);
          const tangentB = samplePath(b.path, b.atStart ? 0 : b.path.length).tangent
            .multiplyScalar(directionB);
          return tangentB.dot(heading) - tangentA.dot(heading);
        });
        const next = candidates[0];
        current = next.path;
        direction = next.atStart ? 1 : -1;
      }

      if (!closed) continue;
      const signature = segments.map(({ path }) => path.id).sort((a, b) => a - b).join(':');
      if (usedLoops.has(signature)) continue;
      usedLoops.add(signature);

      const points: THREE.Vector2[] = [];
      let routeWidth = Infinity;
      let componentLength = 0;
      for (const segment of segments) {
        routeWidth = Math.min(routeWidth, segment.path.width);
        componentLength += segment.path.length;
        const part = segment.direction === 1
          ? segment.path.points
          : [...segment.path.points].reverse();
        if (points.length && points.at(-1)!.distanceTo(part[0]) < 4.2) {
          points[points.length - 1] = points.at(-1)!.clone().add(part[0]).multiplyScalar(0.5);
          points.push(...part.slice(1));
        } else {
          points.push(...part);
        }
      }
      if (points.length < 5 || points.at(-1)!.distanceTo(points[0]) > 4.5) continue;
      points.pop();
      const routePath = makeRoadPath(
        { points, width: routeWidth, kind: ROAD_CODES.residential },
        section,
        routeId++,
        true
      );
      if (!routePath) continue;
      if (!routePath.points.every((point) =>
        distanceToRoute(point, route) >= SAFE_PIER_DISTANCE + laneOffset(routePath.width) + 0.5
      )) continue;

      const lengthScale = routePath.length / componentLength;
      let segmentStart = 0;
      for (const segment of segments) {
        for (const crossing of segment.path.crossings) {
          const localDistance = segment.direction === 1
            ? crossing.distance
            : segment.path.length - crossing.distance;
          routePath.crossings.push({
            ...crossing,
            path: routePath,
            distance: (segmentStart + localDistance) * lengthScale,
          });
        }
        segmentStart += segment.path.length;
      }
      loops.push(routePath);
    }
  }

  if (loops.length) return loops;

  for (const path of eligible.slice(0, 12)) {
    const points = [...path.points, ...path.points.slice(1, -1).reverse()];
    const routePath = makeRoadPath(
      { points, width: path.width, kind: path.kind },
      section,
      routeId++,
      true
    );
    if (!routePath) continue;
    if (!routePath.points.every((point) =>
      distanceToRoute(point, route) >= SAFE_PIER_DISTANCE + laneOffset(routePath.width) + 0.5
    )) continue;
    for (const crossing of path.crossings) {
      routePath.crossings.push(
        { ...crossing, path: routePath, distance: crossing.distance },
        {
          ...crossing,
          path: routePath,
          distance: routePath.length - crossing.distance,
        }
      );
    }
    loops.push(routePath);
  }
  return loops;
}

function laneOffset(width: number): number {
  return Math.max(1.2, Math.min(width * 0.28, width * 0.5 - 0.85));
}

function getVehiclePose(agent: VehicleAgent, distance = agent.distance): RoadPose & { yaw: number } {
  const pose = samplePath(agent.path, distance);
  const lane = getLeftLanePosition(pose.point, pose.tangent, agent.path.width, agent.direction);
  const headingX = pose.tangent.x * agent.direction;
  const headingZ = pose.tangent.y * agent.direction;
  return { point: lane, tangent: pose.tangent, yaw: Math.atan2(headingX, headingZ) + Math.PI };
}

function vehicleFootprint(kind: StreetVehicleKind): number {
  if (kind === 'truck' || kind === 'bus') return 8.4;
  if (kind === 'cng' || kind === 'car') return 4.4;
  if (kind === 'battery') return 3.0;
  if (kind === 'bicycle') return 1.9;
  return 2.6;
}

function vehicleSpeed(kind: StreetVehicleKind, seed: number): number {
  const random = deterministicUnit(seed + 97);
  if (kind === 'truck' || kind === 'bus') return 5 + random * 1.8;
  if (kind === 'bicycle') return 2.2 + random * 1.2;
  if (kind === 'motorbike') return 4.5 + random * 2;
  return 3.2 + random * 2;
}

function safeOffsetPose(
  pose: RoadPose,
  side: 1 | -1,
  distance: number
): { point: THREE.Vector2; yaw: number } {
  const point = pose.point.clone().add(
    new THREE.Vector2(pose.tangent.y, -pose.tangent.x).multiplyScalar(side * distance)
  );
  return {
    point,
    yaw: Math.atan2(pose.tangent.x, pose.tangent.y) + side * Math.PI * 0.5,
  };
}

export function createStreetLife(
  root: THREE.Group,
  route: THREE.Vector2[],
  stations: THREE.Vector2[],
  line: LineDef
): {
  registerSection: (index: number, roads: StreetRoad[], buildings: THREE.Vector2[][]) => void;
  releaseSection: (index: number) => void;
  setDensity: (density: number) => void;
  update: (dt: number, center: THREE.Vector3, activeSection: number) => void;
  dispose: () => void;
} {
  const sections = new Map<number, StreetSection>();
  const vehicleMaterial = new THREE.MeshLambertMaterial({ vertexColors: true });
  const personMaterial = new THREE.MeshLambertMaterial({ vertexColors: true });
  const shopMaterial = new THREE.MeshLambertMaterial({ vertexColors: true });
  const propMaterial = new THREE.MeshLambertMaterial({ vertexColors: true });
  const zebraMaterial = new THREE.MeshLambertMaterial({ color: 0xf2eee0 });
  const signTextures = createSignTextures();
  const signMaterial = signTextures.map((map) =>
    new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide })
  );
  const signGeometry = new THREE.PlaneGeometry(2.6, 0.65);
  const routeSectionAt = createRouteSectionLookup(line);

  const vehicleModels = VEHICLE_KINDS.map((kind, index) =>
    createInstancedModel(root, createVehicleGeometry(kind), vehicleMaterial, VEHICLE_CAPACITIES[index])
  );
  const personModels = OUTFITS.map((_, index) =>
    createInstancedModel(root, createPersonGeometry(index), personMaterial, PEDESTRIAN_CAPACITY)
  );
  const shopModels = SHOP_KINDS.map((_, index) =>
    createInstancedModel(root, createShopGeometry(index), shopMaterial, SHOP_CAPACITY)
  );
  const poleModel = createInstancedModel(root, createPoleGeometry(), propMaterial, STATIC_PROP_LIMIT);
  const binModel = createInstancedModel(root, createBinGeometry(), propMaterial, STATIC_PROP_LIMIT);
  const busStopModel = createInstancedModel(root, createBusStopGeometry(), propMaterial, 16);
  const wireModel = createInstancedModel(root, createWireGeometry(), propMaterial, STATIC_PROP_LIMIT * 2);
  const zebraModel = createInstancedModel(root, new THREE.BoxGeometry(1, 0.04, 0.38), zebraMaterial, 240);
  const signModels = signMaterial.map((material) =>
    createInstancedModel(root, signGeometry, material, SHOP_CAPACITY)
  );
  let density = 1;
  let elapsed = 0;

  const isClear = (point: THREE.Vector2, buildings: THREE.Vector2[][], radius: number) =>
    distanceToRoute(point, route) >= SAFE_PIER_DISTANCE + radius &&
    stations.every((station) => station.distanceTo(point) >= 42 + radius) &&
    !pointNearBuildings(point, radius, buildings);

  const registerSection = (index: number, roads: StreetRoad[], buildings: THREE.Vector2[][]) => {
    const paths = roads
      .map((road, roadIndex) => makeRoadPath(road, index, roadIndex))
      .filter((path): path is StreetPath => Boolean(path))
      .filter((path) =>
        routeSectionAt(path.points[Math.floor(path.points.length / 2)]) === index
      );
    const section: StreetSection = {
      paths,
      vehiclePaths: [],
      vehicles: [],
      walkers: [],
      shops: [],
      poles: [],
      bins: [],
      busStops: [],
      wires: [],
      crossings: [],
    };

    for (let roadIndex = 0; roadIndex < paths.length; roadIndex += 1) {
      const path = paths[roadIndex];
      const seed = index * 10_000 + roadIndex * 67;
      const drivable = path.kind <= ROAD_CODES.service && path.width >= 4;
      const footPath = path.kind >= ROAD_CODES.pedestrian;
      if ((drivable || footPath) && path.length >= 45) {
        const pedestrianCount = Math.min(5, Math.max(2, Math.floor(path.length / 48)));
        for (let item = 0; item < pedestrianCount; item += 1) {
          const distance = path.length * ((item + 0.4) / pedestrianCount);
          const pose = samplePath(path, distance);
          const side: 1 | -1 = item % 2 ? 1 : -1;
          const sidewalkOffset = footPath ? 0 : path.width * 0.5 + 1.35;
          const position = safeOffsetPose(pose, side, sidewalkOffset).point;
          if (!isClear(position, buildings, 0.75)) continue;
          const standing = deterministicUnit(seed + 300 + item) < 0.25;
          const chatting = standing && deterministicUnit(seed + item) > 0.5;
          section.walkers.push({
            path,
            distance,
            direction: item % 2 ? 1 : -1,
            side,
            outfit: Math.floor(deterministicUnit(seed + 500 + item) * OUTFITS.length),
            speed: 0.55 + deterministicUnit(seed + 700 + item) * 0.35,
            standing,
            chatting,
            chatDirection: -1,
            phase: deterministicUnit(seed + 900 + item) * Math.PI * 2,
          });
          if (chatting) {
            section.walkers.push({
              path,
              distance: Math.min(path.length, distance + 1.1),
              direction: 1,
              side,
              outfit: Math.floor(deterministicUnit(seed + 1100 + item) * OUTFITS.length),
              speed: 0,
              standing: true,
              chatting: true,
              chatDirection: 1,
              phase: deterministicUnit(seed + 1300 + item) * Math.PI * 2,
            });
          }
        }
      }

      if (!drivable || path.length < 90) continue;
      const interval = 76 + deterministicUnit(seed + 20) * 30;
      let propIndex = 0;
      for (let distance = interval * 0.5; distance < path.length - 8; distance += interval) {
        const pose = samplePath(path, distance);
        const side: 1 | -1 = propIndex % 2 ? 1 : -1;
        const offset = path.width * 0.5 + 1.7;
        const placement = safeOffsetPose(pose, side, offset);
        if (!isClear(placement.point, buildings, 1.1)) {
          propIndex += 1;
          continue;
        }
        section.poles.push({
          position: placement.point,
          yaw: placement.yaw,
          scale: 0.85 + deterministicUnit(seed + propIndex) * 0.3,
        });
        if (propIndex % 2 === 0) {
          const binPose = safeOffsetPose(pose, (side * -1) as 1 | -1, offset);
          if (isClear(binPose.point, buildings, 0.6)) {
            section.bins.push({ position: binPose.point, yaw: binPose.yaw, scale: 1 });
          }
        }
        if (propIndex > 0) {
          const previous = safeOffsetPose(samplePath(path, distance - interval), side, offset).point;
          if (previous.distanceTo(placement.point) < 150) {
            section.wires.push({ a: previous, b: placement.point });
          }
        }
        if (propIndex % 2 === 1 && deterministicUnit(seed + propIndex * 3) > 0.3) {
          const shopKind = Math.floor(deterministicUnit(seed + propIndex * 5) * SHOP_KINDS.length);
          const shopOffset = path.width * 0.5 + 2.2;
          const shop = safeOffsetPose(pose, side, shopOffset);
          if (isClear(shop.point, buildings, 0.8)) {
            section.shops.push({ position: shop.point, yaw: shop.yaw, kind: shopKind, sign: shopKind });
          }
        }
        if (path.length > 260 && propIndex % 6 === 3 && isClear(placement.point, buildings, 1.6)) {
          section.busStops.push({ position: placement.point, yaw: placement.yaw, scale: 1 });
        }
        propIndex += 1;
      }
    }

    section.crossings = sectionCrossings(paths, route);
    section.vehiclePaths = createDrivingRoutes(paths, index, route);
    for (let routeIndex = 0; routeIndex < section.vehiclePaths.length; routeIndex += 1) {
      const path = section.vehiclePaths[routeIndex];
      const seed = index * 10_000 + routeIndex * 67;
      const count = Math.min(5, Math.max(1, Math.floor(path.length / 85)));
      for (let item = 0; item < count; item += 1) {
        const agentSeed = seed + item * 19;
        const kindRoll = deterministicUnit(agentSeed);
        const kind: StreetVehicleKind = kindRoll < 0.25 ? 'cng'
          : kindRoll < 0.34 ? 'truck'
            : kindRoll < 0.5 ? 'battery'
              : kindRoll < 0.62 ? 'bicycle'
                : kindRoll < 0.72 ? 'bus'
                  : kindRoll < 0.87 ? 'car' : 'motorbike';
        if ((kind === 'truck' || kind === 'bus') && path.width < 6.5) continue;
        const direction: 1 | -1 = (item + (agentSeed % 2)) % 2 ? 1 : -1;
        section.vehicles.push({
          path,
          distance: path.length * ((item + 0.35 + deterministicUnit(agentSeed + 1) * 0.3) / count),
          direction,
          speed: vehicleSpeed(kind, agentSeed),
          kind,
          seed: agentSeed,
        });
      }
    }
    for (const crossing of section.crossings) {
      section.walkers.push({
        path: crossing.path,
        distance: crossing.distance,
        direction: 1,
        side: 1,
        outfit: Math.floor(deterministicUnit(crossing.phase * 41) * OUTFITS.length),
        speed: 0,
        standing: false,
        chatting: false,
        chatDirection: 1,
        phase: crossing.phase,
        crossing,
      });
    }
    sections.set(index, section);
  };

  const releaseSection = (index: number) => {
    sections.delete(index);
  };

  const setDensity = (value: number) => {
    density = Math.max(0.12, Math.min(1, value));
  };

  const applyMatrix = (
    mesh: THREE.InstancedMesh,
    slot: number,
    x: number,
    y: number,
    z: number,
    yaw: number,
    scale = 1,
    scaleY = scale
  ) => {
    _dummy.position.set(x, y, z);
    _dummy.rotation.set(0, yaw, 0);
    _dummy.scale.set(scale, scaleY, scale);
    _dummy.updateMatrix();
    mesh.setMatrixAt(slot, _dummy.matrix);
  };

  const update = (dt: number, center: THREE.Vector3, activeSection: number) => {
    const step = Math.min(0.05, Math.max(0, dt));
    elapsed += step;
    const active = [activeSection - 1, activeSection, activeSection + 1]
      .map((index) => sections.get(index))
      .filter((section): section is StreetSection => Boolean(section));
    const center2 = new THREE.Vector2(center.x, center.z);
    const distanceSq = (point: THREE.Vector2) => point.distanceToSquared(center2);
    const farDistanceSq = MAX_OBJECT_DISTANCE * MAX_OBJECT_DISTANCE;

    const allVehicles = active.flatMap((section) => section.vehicles)
      .filter((agent) => agent.path.width >= (agent.kind === 'bus' || agent.kind === 'truck' ? 6.5 : 3.5))
      .map((agent) => ({ agent, pose: getVehiclePose(agent) }))
      .filter(({ pose }) => distanceSq(pose.point) < farDistanceSq);
    allVehicles.sort((a, b) => distanceSq(a.pose.point) - distanceSq(b.pose.point));

    const vehicleBudgets = VEHICLE_CAPACITIES.map((capacity) => Math.floor(capacity * density));
    const chosenByKind = VEHICLE_KINDS.map(() => [] as typeof allVehicles);
    for (const candidate of allVehicles) {
      const kindIndex = VEHICLE_KINDS.indexOf(candidate.agent.kind);
      if (chosenByKind[kindIndex].length < vehicleBudgets[kindIndex]) {
        chosenByKind[kindIndex].push(candidate);
      }
    }
    const chosenVehicles = chosenByKind.flat();
    const proposed = chosenVehicles.map(({ agent }) => {
      const crossingActive = agent.path.crossings.some((crossing) => {
        const phase = (elapsed + crossing.phase) % CROSSING_CYCLE_SEC;
        if (phase >= CROSSING_GREEN_SEC) return false;
        const toCrossing = agent.direction > 0
          ? advanceTrafficDistance(crossing.distance - agent.distance, 0, agent.path.length)
          : advanceTrafficDistance(agent.distance - crossing.distance, 0, agent.path.length);
        return toCrossing < Math.max(10, agent.speed * 1.25);
      });
      const nextDistance = crossingActive
        ? agent.distance
        : advanceTrafficDistance(agent.distance, agent.speed * step * agent.direction, agent.path.length);
      return { agent, distance: nextDistance, pose: getVehiclePose(agent, nextDistance) };
    });
    const accepted: { point: THREE.Vector2; agent: VehicleAgent }[] = [];
    for (let index = 0; index < proposed.length; index += 1) {
      const vehicle = proposed[index];
      const blockers = [
        ...accepted,
        ...proposed.slice(index + 1).map((other) => ({
          point: other.pose.point,
          agent: other.agent,
        })),
      ];
      const hasGap = blockers.every(({ point, agent }) => {
        const minimumGap =
          (vehicleFootprint(vehicle.agent.kind) + vehicleFootprint(agent.kind)) * 0.5 + 1.25;
        return vehicle.pose.point.distanceTo(point) >= minimumGap;
      });
      if (!hasGap) {
        vehicle.distance = vehicle.agent.distance;
        vehicle.pose = getVehiclePose(vehicle.agent);
      } else {
        vehicle.agent.distance = vehicle.distance;
      }
      accepted.push({ point: vehicle.pose.point, agent: vehicle.agent });
    }

    for (let kindIndex = 0; kindIndex < vehicleModels.length; kindIndex += 1) {
      const mesh = vehicleModels[kindIndex].mesh;
      const candidates = chosenByKind[kindIndex];
      let slot = 0;
      for (const vehicle of proposed.filter((item) => VEHICLE_KINDS.indexOf(item.agent.kind) === kindIndex)) {
        if (distanceToRoute(vehicle.pose.point, route) < SAFE_PIER_DISTANCE) continue;
        applyMatrix(mesh, slot, vehicle.pose.point.x, 0.02, vehicle.pose.point.y, vehicle.pose.yaw);
        if (vehicle.agent.kind === 'car') {
          const colors = [0xf2ece0, 0xb7483d, 0x37627c, 0xb9a958, 0x596266];
          mesh.setColorAt(slot, _color.setHex(colors[vehicle.agent.seed % colors.length]));
        }
        slot += 1;
      }
      mesh.count = slot;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }

    const walkers = active.flatMap((section) => section.walkers).map((walker) => {
      let position: THREE.Vector2;
      let yaw: number;
      if (walker.crossing) {
        const crossing = walker.crossing;
        const totalPhase = elapsed + crossing.phase;
        const cycle = totalPhase % CROSSING_CYCLE_SEC;
        const cycleIndex = Math.floor(totalPhase / CROSSING_CYCLE_SEC);
        const progress = cycle < CROSSING_GREEN_SEC
          ? cycle / CROSSING_GREEN_SEC
          : 1;
        const across = new THREE.Vector2(crossing.tangent.y, -crossing.tangent.x);
        const start = crossing.point.clone().addScaledVector(across, -(crossing.width * 0.5 + 1.2));
        const end = crossing.point.clone().addScaledVector(across, crossing.width * 0.5 + 1.2);
        position = cycleIndex % 2 ? end.lerp(start, progress) : start.lerp(end, progress);
        const travelDirection = cycleIndex % 2 ? -1 : 1;
        yaw = Math.atan2(across.x * travelDirection, across.y * travelDirection);
      } else {
        if (!walker.standing) {
          walker.distance += walker.speed * step * walker.direction;
          if (walker.distance < 0 || walker.distance > walker.path.length) {
            walker.distance = Math.max(0, Math.min(walker.path.length, walker.distance));
            walker.direction = (walker.direction * -1) as 1 | -1;
          }
        }
        const pose = samplePath(walker.path, walker.distance);
        const offset = walker.path.kind >= ROAD_CODES.pedestrian
          ? 0
          : walker.path.width * 0.5 + 1.35;
        const sidePose = safeOffsetPose(pose, walker.side, offset);
        position = sidePose.point;
        yaw = walker.standing
          ? walker.chatting
            ? Math.atan2(
                pose.tangent.x * walker.chatDirection,
                pose.tangent.y * walker.chatDirection
              )
            : sidePose.yaw + Math.sin(elapsed * 1.4 + walker.phase) * 0.14
          : Math.atan2(
              pose.tangent.x * walker.direction,
              pose.tangent.y * walker.direction
            );
      }
      return { walker, position, yaw };
    }).filter(({ position }) =>
      distanceSq(position) < (MAX_OBJECT_DISTANCE * 0.68) ** 2 &&
      distanceToRoute(position, route) >= SAFE_PIER_DISTANCE
    ).sort((a, b) => distanceSq(a.position) - distanceSq(b.position))
      .slice(0, Math.floor(PEDESTRIAN_CAPACITY * density));
    const peopleByOutfit = OUTFITS.map(() => [] as typeof walkers);
    for (const person of walkers) peopleByOutfit[person.walker.outfit].push(person);
    for (let outfit = 0; outfit < personModels.length; outfit += 1) {
      const mesh = personModels[outfit].mesh;
      peopleByOutfit[outfit].forEach(({ walker, position, yaw }, slot) => {
        const bob = walker.standing ? Math.sin(elapsed * 2 + walker.phase) * 0.025 : Math.abs(Math.sin(elapsed * 7 + walker.phase)) * 0.055;
        applyMatrix(mesh, slot, position.x, bob, position.y, yaw, 1, 1 + bob * 0.35);
      });
      mesh.count = peopleByOutfit[outfit].length;
      mesh.instanceMatrix.needsUpdate = true;
    }

    const shops = active.flatMap((section) => section.shops)
      .filter((shop) => distanceSq(shop.position) < (MAX_OBJECT_DISTANCE * 0.72) ** 2)
      .sort((a, b) => distanceSq(a.position) - distanceSq(b.position))
      .slice(0, Math.floor(SHOP_CAPACITY * density));
    const shopsByKind = SHOP_KINDS.map(() => [] as ShopPlacement[]);
    for (const shop of shops) shopsByKind[shop.kind].push(shop);
    for (let kind = 0; kind < shopModels.length; kind += 1) {
      const mesh = shopModels[kind].mesh;
      shopsByKind[kind].forEach((shop, slot) =>
        applyMatrix(mesh, slot, shop.position.x, 0, shop.position.y, shop.yaw)
      );
      mesh.count = shopsByKind[kind].length;
      mesh.instanceMatrix.needsUpdate = true;
    }
    for (let sign = 0; sign < signModels.length; sign += 1) {
      const mesh = signModels[sign].mesh;
      const matching = shops.filter((shop) => shop.sign === sign);
      matching.forEach((shop, slot) => {
        _dummy.position.set(
          shop.position.x - Math.sin(shop.yaw) * 0.9,
          shop.kind >= 3 ? 2.72 : 2.35,
          shop.position.y - Math.cos(shop.yaw) * 0.9
        );
        _dummy.rotation.set(0, shop.yaw + Math.PI, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        mesh.setMatrixAt(slot, _dummy.matrix);
      });
      mesh.count = matching.length;
      mesh.instanceMatrix.needsUpdate = true;
    }

    const poles = active.flatMap((section) => section.poles)
      .filter((prop) => distanceSq(prop.position) < (MAX_OBJECT_DISTANCE * 0.82) ** 2)
      .sort((a, b) => distanceSq(a.position) - distanceSq(b.position))
      .slice(0, Math.floor(STATIC_PROP_LIMIT * density));
    poles.forEach((prop, slot) =>
      applyMatrix(poleModel.mesh, slot, prop.position.x, 0, prop.position.y, prop.yaw, prop.scale)
    );
    poleModel.mesh.count = poles.length;
    poleModel.mesh.instanceMatrix.needsUpdate = true;

    const bins = active.flatMap((section) => section.bins)
      .filter((prop) => distanceSq(prop.position) < (MAX_OBJECT_DISTANCE * 0.7) ** 2)
      .sort((a, b) => distanceSq(a.position) - distanceSq(b.position))
      .slice(0, Math.floor(STATIC_PROP_LIMIT * 0.45 * density));
    bins.forEach((prop, slot) =>
      applyMatrix(binModel.mesh, slot, prop.position.x, 0, prop.position.y, prop.yaw, prop.scale)
    );
    binModel.mesh.count = bins.length;
    binModel.mesh.instanceMatrix.needsUpdate = true;

    const busStops = active.flatMap((section) => section.busStops)
      .filter((prop) => distanceSq(prop.position) < (MAX_OBJECT_DISTANCE * 0.82) ** 2)
      .sort((a, b) => distanceSq(a.position) - distanceSq(b.position))
      .slice(0, Math.floor(12 * density));
    busStops.forEach((prop, slot) =>
      applyMatrix(busStopModel.mesh, slot, prop.position.x, 0, prop.position.y, prop.yaw)
    );
    busStopModel.mesh.count = busStops.length;
    busStopModel.mesh.instanceMatrix.needsUpdate = true;

    const wires = active.flatMap((section) => section.wires);
    const shownWires = wires.filter(({ a, b }) =>
      distanceSq(a.clone().add(b).multiplyScalar(0.5)) < (MAX_OBJECT_DISTANCE * 0.8) ** 2
    ).slice(0, Math.floor(STATIC_PROP_LIMIT * 1.5 * density));
    shownWires.forEach(({ a, b }, slot) => {
      const delta = b.clone().sub(a);
      _dummy.position.set((a.x + b.x) * 0.5, 6.2, (a.y + b.y) * 0.5);
      _dummy.rotation.set(0, Math.atan2(delta.x, delta.y), 0);
      _dummy.scale.set(1, 1, delta.length());
      _dummy.updateMatrix();
      wireModel.mesh.setMatrixAt(slot, _dummy.matrix);
    });
    wireModel.mesh.count = shownWires.length;
    wireModel.mesh.instanceMatrix.needsUpdate = true;

    const crossings = active.flatMap((section) => section.crossings)
      .filter((crossing) => distanceSq(crossing.point) < (MAX_OBJECT_DISTANCE * 0.82) ** 2)
      .slice(0, Math.floor(40 * density));
    let stripeSlot = 0;
    for (const crossing of crossings) {
      const yaw = Math.atan2(crossing.tangent.x, crossing.tangent.y);
      for (let stripe = -2; stripe <= 2; stripe += 1) {
        if (stripeSlot >= zebraModel.mesh.instanceMatrix.count) break;
        const along = new THREE.Vector2(crossing.tangent.x, crossing.tangent.y)
          .multiplyScalar(stripe * 0.76);
        _dummy.position.set(
          crossing.point.x + along.x,
          0.075,
          crossing.point.y + along.y
        );
        _dummy.rotation.set(0, yaw, 0);
        _dummy.scale.set(crossing.width * 0.82, 1, 1);
        _dummy.updateMatrix();
        zebraModel.mesh.setMatrixAt(stripeSlot++, _dummy.matrix);
      }
    }
    zebraModel.mesh.count = stripeSlot;
    zebraModel.mesh.instanceMatrix.needsUpdate = true;
  };

  const dispose = () => {
    sections.clear();
    for (const model of [
      ...vehicleModels,
      ...personModels,
      ...shopModels,
      poleModel,
      binModel,
      busStopModel,
      wireModel,
      zebraModel,
      ...signModels,
    ]) {
      root.remove(model.mesh);
      model.geometry.dispose();
      model.mesh.dispose();
    }
    for (const texture of signTextures) texture.dispose();
    for (const material of [vehicleMaterial, personMaterial, shopMaterial, propMaterial, zebraMaterial, ...signMaterial]) {
      material.dispose();
    }
  };

  return { registerSection, releaseSection, setDensity, update, dispose };
}
