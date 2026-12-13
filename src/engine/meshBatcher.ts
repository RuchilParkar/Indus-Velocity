import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

function prepareForMerge(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const nonIndexed = geo.index ? geo.toNonIndexed() : geo.clone();
  if (!nonIndexed.getAttribute('normal')) {
    nonIndexed.computeVertexNormals();
  }
  const posAttr = nonIndexed.getAttribute('position');
  if (!nonIndexed.getAttribute('uv') && posAttr) {
    nonIndexed.setAttribute(
      'uv',
      new THREE.BufferAttribute(new Float32Array(posAttr.count * 2), 2)
    );
  }
  for (const attrName of Object.keys(nonIndexed.attributes)) {
    if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
      nonIndexed.deleteAttribute(attrName);
    }
  }
  return nonIndexed;
}

export interface SpatialChunkHandle {
  group: THREE.Group;
  center: THREE.Vector3;
  cullRadiusSq: number;
}

/**
 * Merges static leaf meshes under `root` per unique material (skipping any dynamic subtrees
 * listed in `skipObjects`) so complex multi-part assemblies render in minimal draw calls.
 */
export function mergeStaticChildMeshes(
  root: THREE.Object3D,
  options?: {
    skipObjects?: Set<THREE.Object3D>;
  }
): number {
  const skip = options?.skipObjects ?? new Set<THREE.Object3D>();
  root.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const relMat = new THREE.Matrix4();

  const shouldSkip = (obj: THREE.Object3D): boolean => {
    let cur: THREE.Object3D | null = obj;
    while (cur && cur !== root) {
      if (skip.has(cur)) return true;
      cur = cur.parent;
    }
    return false;
  };

  interface Bucket {
    mat: THREE.Material;
    castShadow: boolean;
    receiveShadow: boolean;
    renderOrder: number;
    geos: THREE.BufferGeometry[];
  }

  const buckets = new Map<string, Bucket>();
  const toRemove: THREE.Mesh[] = [];

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (obj instanceof THREE.InstancedMesh) return;
    if (shouldSkip(obj)) return;
    if (Array.isArray(obj.material)) return;
    const mat = obj.material;
    if (!mat) return;

    const prepared = prepareForMerge(obj.geometry);
    relMat.multiplyMatrices(invRoot, obj.matrixWorld);
    prepared.applyMatrix4(relMat);

    const key = `${mat.uuid}|${obj.castShadow ? 1 : 0}|${obj.receiveShadow ? 1 : 0}|${obj.renderOrder}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        mat,
        castShadow: obj.castShadow,
        receiveShadow: obj.receiveShadow,
        renderOrder: obj.renderOrder,
        geos: [],
      };
      buckets.set(key, bucket);
    }
    bucket.geos.push(prepared);
    toRemove.push(obj);
  });

  if (toRemove.length <= 1) {
    buckets.forEach((b) => b.geos.forEach((g) => g.dispose()));
    return 0;
  }

  toRemove.forEach((m) => {
    m.parent?.remove(m);
    m.geometry.dispose();
  });

  let mergedCount = 0;
  buckets.forEach((b) => {
    if (b.geos.length === 0) return;
    const mergedGeo =
      b.geos.length === 1 ? b.geos[0] : mergeGeometries(b.geos, false);
    if (mergedGeo) {
      if (b.geos.length > 1) b.geos.forEach((g) => g.dispose());
      const mesh = new THREE.Mesh(mergedGeo, b.mat);
      mesh.castShadow = b.castShadow;
      mesh.receiveShadow = b.receiveShadow;
      mesh.renderOrder = b.renderOrder;
      root.add(mesh);
      mergedCount++;
    } else {
      b.geos.forEach((g) => {
        const m = new THREE.Mesh(g, b.mat);
        m.castShadow = b.castShadow;
        m.receiveShadow = b.receiveShadow;
        root.add(m);
      });
    }
  });

  return toRemove.length - mergedCount;
}

export interface SpatialMeshPiece {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  matrix: THREE.Matrix4;
  center: THREE.Vector3;
  castShadow?: boolean;
  receiveShadow?: boolean;
}

/**
 * Groups static world geometry pieces into radial spatial chunks around track center
 * and merges each chunk per material for low draw calls and chunk-level culling.
 */
export function buildSpatialChunkedGroup(
  parent: THREE.Group,
  pieces: SpatialMeshPiece[],
  centerX: number,
  centerZ: number,
  chunkCount = 6,
  maxVisibleRadius = 520
): SpatialChunkHandle[] {
  const handles: SpatialChunkHandle[] = [];
  if (pieces.length === 0) return handles;

  const chunkBins: SpatialMeshPiece[][] = Array.from({ length: chunkCount }, () => []);
  pieces.forEach((piece) => {
    const ang = Math.atan2(piece.center.z - centerZ, piece.center.x - centerX);
    const norm = (ang + Math.PI) / (Math.PI * 2);
    const cIdx = Math.min(chunkCount - 1, Math.max(0, Math.floor(norm * chunkCount)));
    chunkBins[cIdx].push(piece);
  });

  const box = new THREE.Box3();
  const sphere = new THREE.Sphere();

  chunkBins.forEach((bin) => {
    if (bin.length === 0) return;
    const chunkGroup = new THREE.Group();
    const byMat = new Map<
      string,
      { mat: THREE.Material; castShadow: boolean; receiveShadow: boolean; geos: THREE.BufferGeometry[] }
    >();

    box.makeEmpty();
    bin.forEach((p) => {
      const geo = prepareForMerge(p.geometry);
      geo.applyMatrix4(p.matrix);
      geo.computeBoundingBox();
      if (geo.boundingBox) box.union(geo.boundingBox);

      const key = `${p.material.uuid}|${p.castShadow ? 1 : 0}|${p.receiveShadow ? 1 : 0}`;
      let entry = byMat.get(key);
      if (!entry) {
        entry = {
          mat: p.material,
          castShadow: Boolean(p.castShadow),
          receiveShadow: Boolean(p.receiveShadow),
          geos: [],
        };
        byMat.set(key, entry);
      }
      entry.geos.push(geo);
    });

    byMat.forEach((entry) => {
      const merged = entry.geos.length === 1 ? entry.geos[0] : mergeGeometries(entry.geos, false);
      if (merged) {
        if (entry.geos.length > 1) entry.geos.forEach((g) => g.dispose());
        const m = new THREE.Mesh(merged, entry.mat);
        m.castShadow = entry.castShadow;
        m.receiveShadow = entry.receiveShadow;
        chunkGroup.add(m);
      }
    });

    box.getBoundingSphere(sphere);
    const effectiveRadius = sphere.radius + maxVisibleRadius;
    parent.add(chunkGroup);
    handles.push({
      group: chunkGroup,
      center: sphere.center.clone(),
      cullRadiusSq: effectiveRadius * effectiveRadius,
    });
  });

  return handles;
}
