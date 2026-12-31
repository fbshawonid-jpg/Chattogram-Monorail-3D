import * as THREE from 'three';
import type { LineDef, StationDef } from '../systems/types';
import { DOOR_OPENING_WIDTH } from '../models/monorail';
import { mergeStaticGroup } from '../utils/mergeStatic';
import {
  createLedArrivalBoardTexture,
  createPlatformSignTexture,
  createPlatformTileTexture,
  createStationSignTexture,
  createWayOutSignTexture,
} from '../textures/proceduralTextures';
import type { StationAlignedRouteCurve } from './chattogramWorld';

export interface StationScreenDoorPair {
  left: THREE.Group;
  right: THREE.Group;
  closedOffset: number;
}

export interface StationInstance {
  def: StationDef;
  distanceM: number;
  worldPos: THREE.Vector3;
  group: THREE.Group;
  psdGroup: THREE.Group;
  npcGroup: THREE.Group;
  psdDoors: StationScreenDoorPair[];
  inboundPsdDoors: StationScreenDoorPair[];
  stopMarker: THREE.Mesh;
}

export interface StationAssembly {
  stations: StationInstance[];
  setLowQuality: (low: boolean) => void;
  dispose: () => void;
}

interface StationBuildOptions {
  line: LineDef;
  curve: StationAlignedRouteCurve;
  totalLengthM: number;
  root: THREE.Group;
  trackOffset: number;
  outboundDoorZ: number[];
  inboundDoorZ: number[];
  concreteMaterial: THREE.Material;
  maxAnisotropy: number;
}

const STATION_Z_MIN = -50;
const STATION_Z_MAX = 14;
const STATION_LENGTH = STATION_Z_MAX - STATION_Z_MIN;
const PLATFORM_INNER_X = 4.45;
const PLATFORM_WIDTH = 5.8;
const PLATFORM_OUTER_X = PLATFORM_INNER_X + PLATFORM_WIDTH;
const PLATFORM_TOP_Y = 0.72;
const ACCESS_BRIDGE_Z = -8;
const ROOF_RADIUS_X = 13.4;
const ROOF_EAVE_Y = 5.2;
const ROOF_RISE = 6.5;
const SKYLIGHT_HALF_WIDTH = 1.5;

function createCorrugatedRoofTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#818b90';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (let x = 0; x < canvas.width; x += 8) {
    const highlight = x % 16 === 0;
    ctx.fillStyle = highlight ? 'rgba(220,226,227,0.32)' : 'rgba(35,45,50,0.28)';
    ctx.fillRect(x, 0, highlight ? 2 : 3, canvas.height);
  }
  for (let y = 12; y < canvas.height; y += 43) {
    ctx.fillStyle = 'rgba(42,49,52,0.07)';
    ctx.fillRect(0, y, canvas.width, 1);
  }
  for (let i = 0; i < 900; i += 1) {
    const x = Math.random() * canvas.width;
    const y = Math.random() * canvas.height;
    ctx.fillStyle = `rgba(238,240,237,${Math.random() * 0.08})`;
    ctx.fillRect(x, y, 1 + Math.random() * 5, 1);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = maxAnisotropy;
  return texture;
}

function createRoofSurface(
  startX: number,
  endX: number,
  startZ: number,
  endZ: number,
  raisedRidge: boolean
): THREE.BufferGeometry {
  const acrossSegments = 32;
  const lengthSegments = 8;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const roofY = (x: number) => {
    const profile = ROOF_EAVE_Y +
      ROOF_RISE * Math.sqrt(Math.max(0, 1 - (x / ROOF_RADIUS_X) ** 2));
    return raisedRidge
      ? profile + 0.85 * (1 - Math.abs(x) / SKYLIGHT_HALF_WIDTH)
      : profile;
  };

  for (let xIndex = 0; xIndex <= acrossSegments; xIndex += 1) {
    const xRatio = xIndex / acrossSegments;
    const x = THREE.MathUtils.lerp(startX, endX, xRatio);
    for (let zIndex = 0; zIndex <= lengthSegments; zIndex += 1) {
      const zRatio = zIndex / lengthSegments;
      const z = THREE.MathUtils.lerp(startZ, endZ, zRatio);
      positions.push(x, roofY(x), z);
      uvs.push(xRatio * 8, zRatio * 8);
      if (xIndex < acrossSegments && zIndex < lengthSegments) {
        const row = lengthSegments + 1;
        const a = xIndex * row + zIndex;
        const b = a + row;
        indices.push(a, a + 1, b + 1, a, b + 1, b);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function buildStations(options: StationBuildOptions): StationAssembly {
  const {
    line,
    curve,
    totalLengthM,
    root,
    trackOffset,
    outboundDoorZ,
    inboundDoorZ,
    concreteMaterial,
    maxAnisotropy,
  } = options;
  const resources: { dispose: () => void }[] = [];
  const geometries = new Set<THREE.BufferGeometry>();
  const registerGeometry = <T extends THREE.BufferGeometry>(geometry: T): T => {
    if (!geometries.has(geometry)) {
      geometries.add(geometry);
      resources.push(geometry);
    }
    return geometry;
  };

  const roofTexture = createCorrugatedRoofTexture(maxAnisotropy);
  const platformTexture = createPlatformTileTexture(maxAnisotropy);
  const roofMaterial = new THREE.MeshStandardMaterial({
    map: roofTexture,
    color: 0xc3c9cb,
    roughness: 0.52,
    metalness: 0.62,
    side: THREE.DoubleSide,
  });
  const skylightMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xb5d5dc,
    roughness: 0.17,
    metalness: 0.08,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    side: THREE.DoubleSide,
    envMapIntensity: 0.3,
  });
  const platformMaterial = new THREE.MeshStandardMaterial({
    map: platformTexture,
    color: 0xf0f1ef,
    roughness: 0.72,
    metalness: 0.02,
  });
  const whiteStructureMaterial = new THREE.MeshStandardMaterial({
    color: 0xe4e7e5,
    roughness: 0.76,
    metalness: 0.06,
  });
  const trussMaterial = new THREE.MeshStandardMaterial({
    color: 0xe8ecea,
    roughness: 0.38,
    metalness: 0.44,
  });
  const stainlessMaterial = new THREE.MeshStandardMaterial({
    color: 0x8f9ba0,
    roughness: 0.32,
    metalness: 0.72,
  });
  const railGlassMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xa6d0d7,
    roughness: 0.16,
    metalness: 0.04,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const screenDoorGlassMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x93c9d4,
    roughness: 0.18,
    metalness: 0.04,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const screenDoorTrimMaterial = new THREE.MeshStandardMaterial({
    color: 0x445159,
    roughness: 0.34,
    metalness: 0.65,
  });
  const tactileMaterial = new THREE.MeshStandardMaterial({
    color: 0xe0ac24,
    roughness: 0.86,
    metalness: 0.01,
  });
  const darkTreadMaterial = new THREE.MeshStandardMaterial({
    color: 0x343d42,
    roughness: 0.76,
    metalness: 0.16,
  });
  const benchMaterial = new THREE.MeshStandardMaterial({
    color: 0x526067,
    roughness: 0.62,
    metalness: 0.18,
  });
  const lowDetailMaterial = new THREE.MeshStandardMaterial({
    color: 0x859197,
    roughness: 0.66,
    metalness: 0.24,
  });
  const materials: THREE.Material[] = [
    roofMaterial,
    skylightMaterial,
    platformMaterial,
    whiteStructureMaterial,
    trussMaterial,
    stainlessMaterial,
    railGlassMaterial,
    screenDoorGlassMaterial,
    screenDoorTrimMaterial,
    tactileMaterial,
    darkTreadMaterial,
    benchMaterial,
    lowDetailMaterial,
  ];
  resources.push(roofTexture, platformTexture, ...materials);

  const unitBoxGeometry = registerGeometry(new THREE.BoxGeometry(1, 1, 1));
  const beamGeometry = registerGeometry(new THREE.CylinderGeometry(0.09, 0.09, 1, 8));
  const doorLeafWidth = DOOR_OPENING_WIDTH * 0.5;
  const doorLeafGlassGeometry = registerGeometry(
    new THREE.BoxGeometry(0.055, 0.84, doorLeafWidth - 0.12)
  );
  const doorLeafBaseGeometry = registerGeometry(
    new THREE.BoxGeometry(0.12, 0.34, doorLeafWidth)
  );
  const doorLeafRailGeometry = registerGeometry(
    new THREE.BoxGeometry(0.12, 0.07, doorLeafWidth)
  );
  const stopMarkerGeometry = registerGeometry(new THREE.BoxGeometry(3.3, 0.12, 2.8));
  const stations: StationInstance[] = [];
  const detailGroups: THREE.Group[] = [];
  const makeBox = (
    parent: THREE.Object3D,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(unitBoxGeometry, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(width, height, depth);
    parent.add(mesh);
    return mesh;
  };
  const makeBeam = (
    parent: THREE.Object3D,
    material: THREE.Material,
    start: THREE.Vector3,
    end: THREE.Vector3,
    radius: number
  ): void => {
    const direction = new THREE.Vector3().subVectors(end, start);
    const mesh = new THREE.Mesh(beamGeometry, material);
    mesh.position.copy(start).add(end).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.clone().normalize());
    mesh.scale.set(radius / 0.09, direction.length(), radius / 0.09);
    parent.add(mesh);
  };
  const roofProfile = (x: number): number =>
    ROOF_EAVE_Y +
    ROOF_RISE * Math.sqrt(Math.max(0, 1 - (x / ROOF_RADIUS_X) ** 2));

  const addPlatformRailing = (
    parent: THREE.Group,
    side: -1 | 1,
    zStart: number,
    zEnd: number
  ): void => {
    const length = zEnd - zStart;
    if (length < 0.5) return;
    const x = side * (PLATFORM_OUTER_X - 0.12);
    makeBox(parent, railGlassMaterial, x, PLATFORM_TOP_Y + 0.57, (zStart + zEnd) * 0.5, 0.06, 1.02, length);
    makeBox(parent, stainlessMaterial, x, PLATFORM_TOP_Y + 1.12, (zStart + zEnd) * 0.5, 0.11, 0.08, length);
    for (let z = zStart + 0.3; z < zEnd; z += 3.4) {
      makeBox(parent, stainlessMaterial, x, PLATFORM_TOP_Y + 0.56, z, 0.08, 1.12, 0.08);
    }
  };

  const addScreenDoorLine = (
    group: THREE.Group,
    psdGroup: THREE.Group,
    side: -1 | 1,
    doorPositions: number[]
  ): StationScreenDoorPair[] => {
    const pairs: StationScreenDoorPair[] = [];
    const psdX = side * (PLATFORM_INNER_X + 0.03);
    const halfDoor = DOOR_OPENING_WIDTH * 0.5;
    let cursor = STATION_Z_MIN + 0.4;
    const addFixedScreen = (z0: number, z1: number) => {
      const length = z1 - z0;
      if (length < 0.12) return;
      const centerZ = (z0 + z1) * 0.5;
      makeBox(group, screenDoorTrimMaterial, psdX, PLATFORM_TOP_Y + 0.18, centerZ, 0.11, 0.36, length);
      makeBox(group, screenDoorGlassMaterial, psdX, PLATFORM_TOP_Y + 0.78, centerZ, 0.055, 0.82, length - 0.05);
      makeBox(group, stainlessMaterial, psdX, PLATFORM_TOP_Y + 1.22, centerZ, 0.12, 0.08, length);
      for (const z of [z0 + 0.05, z1 - 0.05]) {
        makeBox(group, screenDoorTrimMaterial, psdX, PLATFORM_TOP_Y + 0.62, z, 0.12, 1.24, 0.08);
      }
    };

    for (const doorZ of doorPositions) {
      if (
        doorZ - halfDoor < STATION_Z_MIN + 0.4 ||
        doorZ + halfDoor > STATION_Z_MAX - 0.4
      ) continue;
      addFixedScreen(cursor, doorZ - halfDoor);
      const left = new THREE.Group();
      const right = new THREE.Group();
      for (const leaf of [left, right]) {
        const glass = new THREE.Mesh(doorLeafGlassGeometry, screenDoorGlassMaterial);
        glass.position.y = PLATFORM_TOP_Y + 0.79;
        leaf.add(glass);
        const base = new THREE.Mesh(doorLeafBaseGeometry, stainlessMaterial);
        base.position.y = PLATFORM_TOP_Y + 0.19;
        leaf.add(base);
        const topRail = new THREE.Mesh(doorLeafRailGeometry, stainlessMaterial);
        topRail.position.y = PLATFORM_TOP_Y + 1.2;
        leaf.add(topRail);
        const innerStile = new THREE.Mesh(
          new THREE.BoxGeometry(0.08, 1.2, 0.07),
          screenDoorTrimMaterial
        );
        registerGeometry(innerStile.geometry);
        innerStile.position.z = -doorLeafWidth * 0.5 + 0.035;
        leaf.add(innerStile);
        const outerStile = new THREE.Mesh(
          new THREE.BoxGeometry(0.08, 1.2, 0.07),
          screenDoorTrimMaterial
        );
        registerGeometry(outerStile.geometry);
        outerStile.position.z = doorLeafWidth * 0.5 - 0.035;
        leaf.add(outerStile);
        mergeStaticGroup(leaf).forEach((geometry) => resources.push(geometry));
        psdGroup.add(leaf);
      }
      left.position.set(psdX, 0, doorZ - doorLeafWidth * 0.5);
      right.position.set(psdX, 0, doorZ + doorLeafWidth * 0.5);
      pairs.push({ left, right, closedOffset: doorZ });
      cursor = doorZ + halfDoor;
    }
    addFixedScreen(cursor, STATION_Z_MAX - 0.4);
    return pairs;
  };

  const addCoveredAccess = (
    group: THREE.Group,
    side: -1 | 1,
    platformY: number,
    groundHeight: number,
    bridgeEndX: number,
    bridgeZ: number
  ): void => {
    const bridgeLength = 18.2;
    const bridgeStartX = side * (PLATFORM_OUTER_X - 0.4);
    const bridgeCenterX = side * (Math.abs(bridgeStartX) + bridgeLength * 0.5);
    makeBox(group, concreteMaterial, bridgeCenterX, platformY - 0.22, bridgeZ, bridgeLength, 0.44, 4.1);
    makeBox(group, roofMaterial, bridgeCenterX, platformY + 3.18, bridgeZ, bridgeLength + 0.4, 0.16, 4.9);
    for (const edgeZ of [bridgeZ - 1.95, bridgeZ + 1.95]) {
      makeBox(group, railGlassMaterial, bridgeCenterX, platformY + 1.05, edgeZ, bridgeLength, 1.45, 0.07);
      makeBeam(
        group,
        trussMaterial,
        new THREE.Vector3(bridgeStartX, platformY + 2.9, edgeZ),
        new THREE.Vector3(side * (Math.abs(bridgeStartX) + bridgeLength), platformY + 2.9, edgeZ),
        0.1
      );
      for (let offset = 0; offset <= bridgeLength; offset += 2.5) {
        const x = side * (Math.abs(bridgeStartX) + offset);
        makeBeam(
          group,
          trussMaterial,
          new THREE.Vector3(x, platformY + 0.72, edgeZ),
          new THREE.Vector3(x, platformY + 2.9, edgeZ),
          0.075
        );
        const nextX = side * (Math.abs(bridgeStartX) + Math.min(offset + 2.5, bridgeLength));
        if (offset < bridgeLength) {
          makeBeam(
            group,
            trussMaterial,
            new THREE.Vector3(x, platformY + 2.8, edgeZ),
            new THREE.Vector3(nextX, platformY + 0.82, edgeZ),
            0.055
          );
        }
      }
      makeBox(group, stainlessMaterial, bridgeCenterX, platformY + 1.8, edgeZ, bridgeLength, 0.08, 0.09);
    }

    const stairDrop = groundHeight + platformY;
    const stairRun = 13.8;
    const stairLength = Math.hypot(stairDrop, stairRun);
    const stairAngle = Math.atan2(stairDrop, stairRun);
    const stair = new THREE.Group();
    const stairX = side * bridgeEndX;
    stair.position.set(stairX, platformY - stairDrop * 0.5, bridgeZ - stairRun * 0.5);
    stair.rotation.x = -stairAngle;
    group.add(stair);
    makeBox(stair, concreteMaterial, 0, 0, 0, 3.55, 0.5, stairLength);
    makeBox(stair, roofMaterial, 0, 2.55, 0, 4.1, 0.16, stairLength + 0.7);
    const regularStepCount = 26;
    for (let step = 0; step < regularStepCount; step += 1) {
      const z = -stairLength * 0.5 + 0.35 +
        (stairLength - 0.7) * (step / (regularStepCount - 1));
      makeBox(stair, darkTreadMaterial, -0.78, 0.32, z, 1.16, 0.08, 0.42);
      makeBox(stair, darkTreadMaterial, 0.62, 0.42, z, 0.82, 0.075, 0.4);
    }
    makeBox(stair, darkTreadMaterial, 0.62, 0.38, 0, 0.86, 0.14, stairLength - 0.5);
    for (const edgeX of [-1.75, 1.75]) {
      makeBox(stair, railGlassMaterial, edgeX, 0.93, 0, 0.07, 1.15, stairLength);
      makeBox(stair, stainlessMaterial, edgeX, 1.55, 0, 0.12, 0.1, stairLength + 0.1);
    }
    for (const railX of [-0.15, 1.15]) {
      makeBox(stair, stainlessMaterial, railX, 1.18, 0, 0.07, 0.085, stairLength - 0.4);
    }

    const supportHeight = groundHeight + platformY;
    for (const supportZ of [bridgeZ - 2.8, bridgeZ + 2.8]) {
      makeBox(
        group,
        whiteStructureMaterial,
        bridgeCenterX,
        (platformY - groundHeight) * 0.5,
        supportZ,
        0.7,
        supportHeight,
        0.7
      );
    }
  };

  const addLiftTower = (
    group: THREE.Group,
    side: -1 | 1,
    height: number,
    signTexture: THREE.Texture
  ): void => {
    const liftWidth = 2.8;
    const liftX = side * (PLATFORM_OUTER_X + 18.2 + 1.3);
    const liftZ = ACCESS_BRIDGE_Z;
    const liftGroup = new THREE.Group();
    liftGroup.position.set(liftX, PLATFORM_TOP_Y - height * 0.5, liftZ);
    group.add(liftGroup);
    const centerY = height * 0.5;

    for (const xSide of [-1, 1] as const) {
      for (const zSide of [-1, 1] as const) {
        makeBox(
          liftGroup,
          stainlessMaterial,
          xSide * (liftWidth * 0.5),
          centerY,
          zSide * (liftWidth * 0.5),
          0.18,
          height,
          0.18
        );
      }
    }
    for (const sideZ of [-1, 1] as const) {
      makeBox(
        liftGroup,
        railGlassMaterial,
        0,
        centerY,
        sideZ * (liftWidth * 0.5),
        liftWidth - 0.18,
        height - 0.3,
        0.055
      );
    }
    const accessSideX: -1 | 1 = side > 0 ? -1 : 1;
    for (const sideX of [-1, 1] as const) {
      if (sideX === accessSideX) {
        for (const panelZ of [-1, 1] as const) {
          makeBox(
            liftGroup,
            railGlassMaterial,
            sideX * (liftWidth * 0.5),
            centerY,
            panelZ * 1.02,
            0.055,
            height - 0.3,
            0.76
          );
        }
      } else {
        makeBox(
          liftGroup,
          railGlassMaterial,
          sideX * (liftWidth * 0.5),
          centerY,
          0,
          0.055,
          height - 0.3,
          liftWidth - 0.18
        );
      }
    }
    makeBox(
      liftGroup,
      whiteStructureMaterial,
      0,
      height - 0.13,
      0,
      liftWidth + 0.34,
      0.26,
      liftWidth + 0.34
    );
    const signMaterial = new THREE.MeshBasicMaterial({
      map: signTexture,
      side: THREE.DoubleSide,
    });
    resources.push(signMaterial);
    const signGeometry = registerGeometry(new THREE.PlaneGeometry(3.8, 1.2));
    const entrySign = new THREE.Mesh(signGeometry, signMaterial);
    entrySign.position.set(
      liftX + side * (liftWidth * 0.5 + 0.07),
      -height + 2.7,
      liftZ
    );
    entrySign.rotation.y = side * Math.PI / 2;
    group.add(entrySign);
  };

  const buildStation = (stationIndex: number): StationInstance => {
    const definition = line.stations[stationIndex];
    const position = curve.getPointAt(definition.t);
    const tangent = curve.getTangentAt(definition.t).normalize();
    const group = new THREE.Group();
    group.position.copy(position);
    group.rotation.y = Math.atan2(tangent.x, tangent.z);
    group.updateMatrix();
    root.add(group);

    const roofMetalLeft = registerGeometry(
      createRoofSurface(-ROOF_RADIUS_X, -SKYLIGHT_HALF_WIDTH, STATION_Z_MIN - 2, STATION_Z_MAX + 2, false)
    );
    const roofGlass = registerGeometry(
      createRoofSurface(-SKYLIGHT_HALF_WIDTH, SKYLIGHT_HALF_WIDTH, STATION_Z_MIN - 2, STATION_Z_MAX + 2, true)
    );
    const roofMetalRight = registerGeometry(
      createRoofSurface(SKYLIGHT_HALF_WIDTH, ROOF_RADIUS_X, STATION_Z_MIN - 2, STATION_Z_MAX + 2, false)
    );
    group.add(
      new THREE.Mesh(roofMetalLeft, roofMaterial),
      new THREE.Mesh(roofGlass, skylightMaterial),
      new THREE.Mesh(roofMetalRight, roofMaterial)
    );

    const trussRadius = 0.12;
    const archSections = 24;
    for (const z of [STATION_Z_MIN - 1, -29, -8, STATION_Z_MAX + 1]) {
      const topChord: THREE.Vector3[] = [];
      const lowerChord: THREE.Vector3[] = [];
      for (let index = 0; index <= archSections; index += 1) {
        const x = -ROOF_RADIUS_X + (2 * ROOF_RADIUS_X * index) / archSections;
        const y = roofProfile(x) - 0.18;
        topChord.push(new THREE.Vector3(x, y, z));
        lowerChord.push(new THREE.Vector3(x, y - 0.86, z));
      }
      for (let index = 0; index < archSections; index += 1) {
        makeBeam(group, trussMaterial, topChord[index], topChord[index + 1], trussRadius);
        makeBeam(group, trussMaterial, lowerChord[index], lowerChord[index + 1], trussRadius * 0.82);
        if (index % 2 === 0) {
          makeBeam(group, trussMaterial, topChord[index], lowerChord[index + 1], trussRadius * 0.55);
        } else {
          makeBeam(group, trussMaterial, lowerChord[index], topChord[index + 1], trussRadius * 0.55);
        }
        if (index % 4 === 0) {
          makeBeam(group, trussMaterial, topChord[index], lowerChord[index], trussRadius * 0.48);
        }
      }
    }

    for (const side of [-1, 1] as const) {
      const x = side * 11.45;
      for (let z = STATION_Z_MIN + 7; z < STATION_Z_MAX; z += 16) {
        makeBox(
          group,
          whiteStructureMaterial,
          x,
          (PLATFORM_TOP_Y + ROOF_EAVE_Y) * 0.5,
          z,
          0.42,
          ROOF_EAVE_Y - PLATFORM_TOP_Y,
          0.48
        );
        makeBeam(
          group,
          trussMaterial,
          new THREE.Vector3(x, ROOF_EAVE_Y - 0.2, z),
          new THREE.Vector3(side * 13.0, roofProfile(side * 13.0) - 0.3, z),
          0.11
        );
      }
      for (let slat = 0; slat < 5; slat += 1) {
        makeBox(
          group,
          stainlessMaterial,
          side * 12.8,
          3.45 + slat * 0.34,
          (STATION_Z_MIN + STATION_Z_MAX) * 0.5,
          0.12,
          0.09,
          STATION_LENGTH - 4
        );
      }
    }

    const platformGeometry = registerGeometry(
      new THREE.BoxGeometry(PLATFORM_WIDTH, 0.72, STATION_LENGTH)
    );
    for (const side of [-1, 1] as const) {
      const platform = new THREE.Mesh(
        platformGeometry,
        platformMaterial
      );
      platform.position.set(
        side * (PLATFORM_INNER_X + PLATFORM_WIDTH * 0.5),
        0.36,
        (STATION_Z_MIN + STATION_Z_MAX) * 0.5
      );
      platform.receiveShadow = true;
      group.add(platform);
      makeBox(
        group,
        tactileMaterial,
        side * (PLATFORM_INNER_X + 0.58),
        PLATFORM_TOP_Y + 0.02,
        (STATION_Z_MIN + STATION_Z_MAX) * 0.5,
        0.55,
        0.035,
        STATION_LENGTH - 1.2
      );

      const slabX = side * 8.05;
      makeBox(group, concreteMaterial, slabX, -0.47, -18, 8.5, 0.94, STATION_LENGTH - 4);
      makeBox(group, whiteStructureMaterial, side * 12.25, -0.13, -33.0, 0.48, 1.52, 30);
      makeBox(group, whiteStructureMaterial, side * 12.25, -0.13, 2.0, 0.48, 1.52, 20);
      addPlatformRailing(group, side, STATION_Z_MIN + 1, ACCESS_BRIDGE_Z - 3);
      addPlatformRailing(group, side, ACCESS_BRIDGE_Z + 3, STATION_Z_MAX - 1);
      for (const z of [STATION_Z_MIN + 1, STATION_Z_MAX - 1]) {
        makeBox(
          group,
          stainlessMaterial,
          side * (PLATFORM_INNER_X + PLATFORM_WIDTH * 0.5),
          PLATFORM_TOP_Y + 0.55,
          z,
          PLATFORM_WIDTH - 0.12,
          1.02,
          0.06
        );
      }
    }

    for (let z = STATION_Z_MIN + 1.5; z < STATION_Z_MAX; z += 2.4) {
      for (const side of [-1, 1] as const) {
        makeBox(group, whiteStructureMaterial, side * 8.05, -0.98, z, 8.35, 0.12, 0.18);
      }
    }

    for (const z of [-42, -26, -10, 6]) {
      makeBox(group, concreteMaterial, 0, -2.65, z, 29.2, 1.5, 2.0);
      const shaftHeight = Math.max(1, position.y - 3.4);
      makeBox(
        group,
        concreteMaterial,
        0,
        -3.4 - shaftHeight * 0.5,
        z,
        2.5,
        shaftHeight,
        2.1
      );
      for (const side of [-1, 1] as const) {
        makeBox(group, concreteMaterial, side * 7.8, -1.45, z, 1.45, 2.4, 1.55);
      }
    }
    for (const side of [-1, 1] as const) {
      addCoveredAccess(
        group,
        side,
        PLATFORM_TOP_Y,
        position.y,
        28.5,
        ACCESS_BRIDGE_Z
      );
    }

    const lowDetailGroup = new THREE.Group();
    lowDetailGroup.userData.dynamic = true;
    group.add(lowDetailGroup);
    detailGroups.push(lowDetailGroup);

    const stationSignTexture = createStationSignTexture(
      definition.name,
      definition.bangla,
      '#0E7C7B',
      maxAnisotropy
    );
    resources.push(stationSignTexture);
    const liftHeight = position.y + PLATFORM_TOP_Y;
    for (const side of [-1, 1] as const) {
      addLiftTower(group, side, liftHeight, stationSignTexture);
    }
    const stationSignMaterial = new THREE.MeshBasicMaterial({
      map: stationSignTexture,
      side: THREE.DoubleSide,
    });
    resources.push(stationSignMaterial);
    const stationSignGeometry = registerGeometry(new THREE.PlaneGeometry(5.2, 1.45));
    const entranceSign = new THREE.Mesh(stationSignGeometry, stationSignMaterial);
    entranceSign.position.set(-12.55, 0.55, -18);
    entranceSign.rotation.y = -Math.PI / 2;
    lowDetailGroup.add(entranceSign);

    const p1SignTexture = createPlatformSignTexture(
      definition.name,
      definition.bangla,
      1,
      '#0E7C7B',
      maxAnisotropy
    );
    const p2SignTexture = createPlatformSignTexture(
      definition.name,
      definition.bangla,
      2,
      '#0E7C7B',
      maxAnisotropy
    );
    const nextStation = line.stations[Math.min(line.stations.length - 1, stationIndex + 1)];
    const nextAfter = line.stations[Math.min(line.stations.length - 1, stationIndex + 2)];
    const previousStation = line.stations[Math.max(0, stationIndex - 1)];
    const previousBefore = line.stations[Math.max(0, stationIndex - 2)];
    const arrival1Texture = createLedArrivalBoardTexture(
      1,
      nextStation.name,
      nextAfter.name,
      maxAnisotropy
    );
    const arrival2Texture = createLedArrivalBoardTexture(
      2,
      previousStation.name,
      previousBefore.name,
      maxAnisotropy
    );
    const wayOutTexture = createWayOutSignTexture(maxAnisotropy);
    resources.push(p1SignTexture, p2SignTexture, arrival1Texture, arrival2Texture, wayOutTexture);
    const addTexturedBox = (
      texture: THREE.Texture,
      x: number,
      y: number,
      z: number,
      width: number,
      height: number,
      materialColor = 0xffffff
    ) => {
      const material = new THREE.MeshBasicMaterial({ map: texture, color: materialColor });
      resources.push(material);
      const geo = registerGeometry(new THREE.BoxGeometry(width, height, 0.13));
      lowDetailGroup.add(new THREE.Mesh(geo, material)).position.set(x, y, z);
    };
    addTexturedBox(p1SignTexture, -7.2, 4.28, -33, 4.2, 0.88);
    addTexturedBox(p2SignTexture, 7.2, 4.28, -33, 4.2, 0.88);
    addTexturedBox(arrival1Texture, -6.4, 3.5, -16, 3.1, 0.92);
    addTexturedBox(arrival2Texture, 6.4, 3.5, -16, 3.1, 0.92);
    addTexturedBox(wayOutTexture, -8.4, 3.45, -23, 1.9, 0.66);
    addTexturedBox(wayOutTexture, 8.4, 3.45, -23, 1.9, 0.66);

    for (const side of [-1, 1] as const) {
      for (const z of [-40, -24, 2]) {
        makeBox(lowDetailGroup, benchMaterial, side * 8.8, PLATFORM_TOP_Y + 0.42, z, 2.05, 0.12, 0.55);
        for (const legZ of [z - 0.72, z + 0.72]) {
          makeBox(lowDetailGroup, stainlessMaterial, side * 8.8, PLATFORM_TOP_Y + 0.2, legZ, 0.45, 0.4, 0.12);
        }
      }
    }

    const psdGroup = new THREE.Group();
    psdGroup.userData.dynamic = true;
    group.add(psdGroup);
    const psdDoors = addScreenDoorLine(group, psdGroup, -1, outboundDoorZ);
    const inboundPsdDoors = addScreenDoorLine(group, psdGroup, 1, inboundDoorZ);

    const markerMaterial = new THREE.MeshBasicMaterial({
      color: 0x26d7c2,
      transparent: true,
      opacity: 0.52,
    });
    resources.push(markerMaterial);
    const stopMarker = new THREE.Mesh(stopMarkerGeometry, markerMaterial);
    stopMarker.position.set(-trackOffset, 0.08, 0);
    stopMarker.userData.dynamic = true;
    group.add(stopMarker);

    const npcGroup = new THREE.Group();
    npcGroup.userData.dynamic = true;
    group.add(npcGroup);

    mergeStaticGroup(group).forEach((geometry) => resources.push(geometry));
    mergeStaticGroup(lowDetailGroup).forEach((geometry) => resources.push(geometry));
    return {
      def: definition,
      distanceM: definition.t * totalLengthM,
      worldPos: position.clone(),
      group,
      psdGroup,
      npcGroup,
      psdDoors,
      inboundPsdDoors,
      stopMarker,
    };
  };

  for (let index = 0; index < line.stations.length; index += 1) {
    stations.push(buildStation(index));
  }

  const setLowQuality = (low: boolean) => {
    for (const detailGroup of detailGroups) {
      detailGroup.visible = !low;
    }
  };
  return {
    stations,
    setLowQuality,
    dispose: () => {
      for (const resource of resources) resource.dispose();
    },
  };
}
