import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

interface MergeBucket {
  material: THREE.Material;
  castShadow: boolean;
  receiveShadow: boolean;
  geos: THREE.BufferGeometry[];
  sources: THREE.Mesh[];
  hasUv: boolean;
  hasColor: boolean;
}

const _invRoot = new THREE.Matrix4();
const _relMatrix = new THREE.Matrix4();

function hasDynamicAncestor(obj: THREE.Object3D, root: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur && cur !== root) {
    if (cur.userData && cur.userData.dynamic === true) return true;
    cur = cur.parent;
  }
  return false;
}

/**
 * Normalizes a cloned geometry into a non-indexed BufferGeometry containing
 * position, normal, and optionally matching uv / color attributes so
 * mergeGeometries always succeeds without attribute mismatch warnings.
 */
function prepareGeometry(
  rawGeo: THREE.BufferGeometry,
  matrix: THREE.Matrix4,
  keepUv: boolean,
  keepColor: boolean
): THREE.BufferGeometry {
  const geo = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo.clone();
  geo.applyMatrix4(matrix);
  if (!geo.getAttribute('normal')) {
    geo.computeVertexNormals();
  }
  const posAttr = geo.getAttribute('position');
  const vertCount = posAttr.count;

  if (keepUv && !geo.getAttribute('uv')) {
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(vertCount * 2), 2));
  } else if (!keepUv && geo.getAttribute('uv')) {
    geo.deleteAttribute('uv');
  }

  if (keepColor && !geo.getAttribute('color')) {
    const arr = new Float32Array(vertCount * 3);
    arr.fill(1);
    geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  } else if (!keepColor && geo.getAttribute('color')) {
    geo.deleteAttribute('color');
  }

  // Strip any extra uncommon attributes (e.g. tangent, uv1) so schemas match identically
  for (const attrName of Object.keys(geo.attributes)) {
    if (
      attrName !== 'position' &&
      attrName !== 'normal' &&
      attrName !== 'uv' &&
      attrName !== 'color'
    ) {
      geo.deleteAttribute(attrName);
    }
  }
  return geo;
}

/**
 * Merges static THREE.Mesh descendants under `group` grouped by shared material
 * and shadow flags. Preserves exact material references (so livery/night updates
 * continue working) and skips any object with `userData.dynamic = true`,
 * InstancedMesh, Light, LineSegments, or explicitly excluded objects.
 *
 * Returns newly created merged geometries so the caller can push them to its disposables list.
 */
export function mergeStaticGroup(
  group: THREE.Object3D,
  exclude?: Set<THREE.Object3D>
): THREE.BufferGeometry[] {
  group.updateMatrixWorld(true);
  _invRoot.copy(group.matrixWorld).invert();

  const buckets = new Map<string, MergeBucket>();
  const matIds = new Map<THREE.Material, number>();
  let nextMatId = 1;

  const collect = (obj: THREE.Object3D) => {
    if (exclude && exclude.has(obj)) return;
    if (obj !== group && obj.userData && obj.userData.dynamic === true) return;
    if (obj instanceof THREE.InstancedMesh) return;
    if (obj instanceof THREE.Light) return;

    if (
      obj instanceof THREE.Mesh &&
      !(obj instanceof THREE.SkinnedMesh) &&
      !Array.isArray(obj.material)
    ) {
      if (!hasDynamicAncestor(obj, group) && obj.geometry && obj.geometry.getAttribute('position')) {
        const mat = obj.material;
        let mid = matIds.get(mat);
        if (mid === undefined) {
          mid = nextMatId++;
          matIds.set(mat, mid);
        }
        const key = `${mid}|${obj.castShadow ? 1 : 0}|${obj.receiveShadow ? 1 : 0}`;
        let bucket = buckets.get(key);
        if (!bucket) {
          bucket = {
            material: mat,
            castShadow: obj.castShadow,
            receiveShadow: obj.receiveShadow,
            geos: [],
            sources: [],
            hasUv: Boolean(obj.geometry.getAttribute('uv')),
            hasColor: Boolean(obj.geometry.getAttribute('color')),
          };
          buckets.set(key, bucket);
        } else {
          if (obj.geometry.getAttribute('uv')) bucket.hasUv = true;
          if (obj.geometry.getAttribute('color')) bucket.hasColor = true;
        }
        bucket.sources.push(obj);
      }
      // Don't recurse into children of a merged static mesh unless it had dynamic kids
      if (obj.children.length === 0) return;
    }

    for (let i = 0; i < obj.children.length; i++) {
      collect(obj.children[i]);
    }
  };

  collect(group);

  const createdGeos: THREE.BufferGeometry[] = [];
  const toRemove: THREE.Mesh[] = [];

  for (const bucket of buckets.values()) {
    if (bucket.sources.length < 2) continue;

    // Only keep UV attribute if the material actually reads a texture map or all have UV
    const matAny = bucket.material as THREE.MeshStandardMaterial;
    const matNeedsUv = Boolean(
      matAny.map ||
        matAny.normalMap ||
        matAny.roughnessMap ||
        matAny.metalnessMap ||
        matAny.emissiveMap ||
        matAny.alphaMap
    );
    const keepUv = bucket.hasUv && matNeedsUv;
    const keepColor = bucket.hasColor;

    const prepared: THREE.BufferGeometry[] = [];
    for (const src of bucket.sources) {
      _relMatrix.multiplyMatrices(_invRoot, src.matrixWorld);
      prepared.push(prepareGeometry(src.geometry, _relMatrix, keepUv, keepColor));
    }

    const merged = mergeGeometries(prepared, false);
    for (const g of prepared) g.dispose();
    if (!merged) continue;

    merged.computeBoundingBox();
    merged.computeBoundingSphere();

    const mergedMesh = new THREE.Mesh(merged, bucket.material);
    mergedMesh.castShadow = bucket.castShadow;
    mergedMesh.receiveShadow = bucket.receiveShadow;
    group.add(mergedMesh);
    createdGeos.push(merged);

    for (const src of bucket.sources) {
      toRemove.push(src);
    }
  }

  for (const src of toRemove) {
    // Reparent any dynamic children safely before removing the empty source mesh
    if (src.children.length > 0 && src.parent) {
      const childrenCopy = [...src.children];
      for (const ch of childrenCopy) {
        src.parent.attach(ch);
      }
    }
    src.parent?.remove(src);
  }

  return createdGeos;
}

/**
 * Merges an array of tinted static BufferGeometries into a single vertex-colored
 * BufferGeometry (useful for multi-part figures, boats, and landmarks sharing one material).
 */
export function mergeColoredParts(
  parts: { geo: THREE.BufferGeometry; color: number; matrix?: THREE.Matrix4 }[]
): THREE.BufferGeometry {
  const tmpColor = new THREE.Color();
  const prepared: THREE.BufferGeometry[] = [];

  for (const part of parts) {
    const g = part.geo.index ? part.geo.toNonIndexed() : part.geo.clone();
    if (part.matrix) g.applyMatrix4(part.matrix);
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    if (g.getAttribute('uv')) g.deleteAttribute('uv');
    const count = g.getAttribute('position').count;
    const cols = new Float32Array(count * 3);
    tmpColor.setHex(part.color);
    for (let i = 0; i < count; i++) {
      cols[i * 3] = tmpColor.r;
      cols[i * 3 + 1] = tmpColor.g;
      cols[i * 3 + 2] = tmpColor.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    for (const attrName of Object.keys(g.attributes)) {
      if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'color') {
        g.deleteAttribute(attrName);
      }
    }
    prepared.push(g);
  }

  const merged = mergeGeometries(prepared, false);
  for (const g of prepared) g.dispose();
  if (!merged) {
    return new THREE.BoxGeometry(0.1, 0.1, 0.1);
  }
  merged.computeBoundingSphere();
  return merged;
}
