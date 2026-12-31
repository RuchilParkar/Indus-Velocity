import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GraphicsQuality } from '../types/game';

export type TreeSpecies = 'pine' | 'broadleaf' | 'poplar' | 'bush' | 'dead';

export interface SpatialChunkItem {
  matrix: THREE.Matrix4;
  color?: number;
  emissive?: number;
  seed?: [number, number];
}

export interface SpatialLodChunk {
  center: THREE.Vector3;
  radius: number;
  lod0?: THREE.InstancedMesh;
  lod1?: THREE.InstancedMesh;
  lod2?: THREE.InstancedMesh;
  single?: THREE.InstancedMesh;
  lod0DistSq: number;
  lod1DistSq: number;
  maxDistSq: number;
}

/**
 * Zero-allocation frustum + distance + fog-cutoff culler for spatial InstancedMesh chunks.
 */
export class SpatialInstancedCuller {
  private readonly chunks: SpatialLodChunk[] = [];
  private readonly frustum = new THREE.Frustum();
  private readonly projScreen = new THREE.Matrix4();
  private readonly sphere = new THREE.Sphere();
  private readonly fogFarDist: number;

  constructor(fogFarDist = 920) {
    this.fogFarDist = fogFarDist;
  }

  addChunk(chunk: SpatialLodChunk): void {
    this.chunks.push(chunk);
  }

  update(camera: THREE.Camera): void {
    camera.updateMatrixWorld();
    this.projScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.projScreen);
    const camPos = camera.position;
    const fogSq = this.fogFarDist * this.fogFarDist;

    for (let i = 0; i < this.chunks.length; i++) {
      const c = this.chunks[i];
      const dx = c.center.x - camPos.x;
      const dy = c.center.y - camPos.y;
      const dz = c.center.z - camPos.z;
      const distSq = dx * dx + dy * dy + dz * dz;
      const effMaxSq = Math.min(c.maxDistSq, fogSq);

      if (distSq > effMaxSq) {
        if (c.lod0) c.lod0.visible = false;
        if (c.lod1) c.lod1.visible = false;
        if (c.lod2) c.lod2.visible = false;
        if (c.single) c.single.visible = false;
        continue;
      }

      this.sphere.center.copy(c.center);
      this.sphere.radius = c.radius;
      const inFrustum = this.frustum.intersectsSphere(this.sphere);

      if (!inFrustum) {
        if (c.lod0) c.lod0.visible = false;
        if (c.lod1) c.lod1.visible = false;
        if (c.lod2) c.lod2.visible = false;
        if (c.single) c.single.visible = false;
        continue;
      }

      if (c.single) {
        c.single.visible = true;
      } else {
        const useLod0 = distSq <= c.lod0DistSq;
        const useLod1 = !useLod0 && distSq <= c.lod1DistSq;
        const useLod2 = !useLod0 && !useLod1;
        if (c.lod0) c.lod0.visible = useLod0;
        if (c.lod1) c.lod1.visible = useLod1;
        if (c.lod2) c.lod2.visible = useLod2;
      }
    }
  }
}

export function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let cachedWindowAtlas: THREE.CanvasTexture | null = null;
export function getSharedBuildingWindowAtlas(): THREE.CanvasTexture {
  if (cachedWindowAtlas) return cachedWindowAtlas;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#d4dae3';
  ctx.fillRect(0, 0, 512, 512);

  // 4x4 grid of facade bays (windows + frames + concrete/glass bands)
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const bx = col * 128;
      const by = row * 128;
      ctx.fillStyle = row % 2 === 0 ? '#cfd6e0' : '#bac3d0';
      ctx.fillRect(bx, by, 128, 128);
      ctx.fillStyle = 'rgba(20, 26, 36, 0.25)';
      ctx.fillRect(bx, by + 118, 128, 10);

      const cols = 4;
      const rows = 4;
      for (let wr = 0; wr < rows; wr++) {
        for (let wc = 0; wc < cols; wc++) {
          const wx = bx + 10 + wc * 28;
          const wy = by + 10 + wr * 28;
          const lit = (row * 7 + col * 5 + wr * 3 + wc) % 5 === 0;
          ctx.fillStyle = lit ? '#fef08a' : '#1e293b';
          ctx.fillRect(wx, wy, 18, 20);
          ctx.fillStyle = 'rgba(255,255,255,0.16)';
          ctx.fillRect(wx + 2, wy + 2, 5, 16);
        }
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.userData.sharedCached = true;
  cachedWindowAtlas = tex;
  return tex;
}

function normalizeUnitGeometry(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const parts = geos.map((g) => {
    const ng = g.index ? g.toNonIndexed() : g.clone();
    if (!ng.getAttribute('normal')) ng.computeVertexNormals();
    if (!ng.getAttribute('uv')) {
      const count = ng.getAttribute('position').count;
      ng.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    return ng;
  });
  const merged = parts.length === 1 ? parts[0] : mergeGeometries(parts, false)!;
  if (parts.length > 1) parts.forEach((p) => p.dispose());
  return merged;
}

/**
 * Generates 12 distinct architectural building shells normalized to 1x1x1 (y: 0..1).
 */
export function createBuildingShellLibrary(): THREE.BufferGeometry[] {
  const shells: THREE.BufferGeometry[] = [];
  const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0) => {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(x, y, z);
    return g;
  };
  const cyl = (rt: number, rb: number, h: number, seg: number, y = 0) => {
    const g = new THREE.CylinderGeometry(rt, rb, h, seg);
    g.translate(0, y, 0);
    return g;
  };

  // 0: Classic flat midrise with rooftop parapet
  shells.push(normalizeUnitGeometry([box(1, 0.94, 1, 0, 0.47, 0), box(0.6, 0.06, 0.6, 0, 0.97, 0)]));
  // 1: Pitched villa
  const roof1 = new THREE.ConeGeometry(0.74, 0.28, 4);
  roof1.rotateY(Math.PI / 4);
  roof1.translate(0, 0.86, 0);
  shells.push(normalizeUnitGeometry([box(1, 0.72, 1, 0, 0.36, 0), roof1]));
  // 2: Stepped twin-setback tower
  shells.push(
    normalizeUnitGeometry([
      box(1, 0.45, 1, 0, 0.225, 0),
      box(0.76, 0.35, 0.76, 0, 0.625, 0),
      box(0.48, 0.2, 0.48, 0, 0.9, 0),
    ])
  );
  // 3: L-shaped setback
  shells.push(
    normalizeUnitGeometry([
      box(1, 0.55, 1, 0, 0.275, 0),
      box(0.55, 0.45, 0.9, -0.2, 0.775, 0),
    ])
  );
  // 4: Chamfered octagon tower
  shells.push(normalizeUnitGeometry([cyl(0.52, 0.56, 0.9, 8, 0.45), cyl(0.32, 0.42, 0.1, 8, 0.95)]));
  // 5: Podium + slender tower
  shells.push(
    normalizeUnitGeometry([
      box(1, 0.22, 1, 0, 0.11, 0),
      box(0.64, 0.78, 0.64, 0, 0.61, 0),
    ])
  );
  // 6: Gable-wing industrial/paddock hall
  const gable6 = new THREE.CylinderGeometry(0.5, 0.5, 1, 3);
  gable6.rotateZ(Math.PI / 2);
  gable6.rotateY(Math.PI / 2);
  gable6.scale(1, 0.35, 1);
  gable6.translate(0, 0.82, 0);
  shells.push(normalizeUnitGeometry([box(1, 0.65, 1, 0, 0.325, 0), gable6]));
  // 7: Terraced apartment block
  shells.push(
    normalizeUnitGeometry([
      box(1, 0.38, 1, 0, 0.19, 0),
      box(0.88, 0.34, 0.88, 0, 0.55, 0),
      box(0.72, 0.28, 0.72, 0, 0.86, 0),
    ])
  );
  // 8: Corner spire tower
  shells.push(
    normalizeUnitGeometry([
      box(0.92, 0.75, 0.92, 0, 0.375, 0),
      box(0.32, 0.25, 0.32, 0.24, 0.875, 0.24),
    ])
  );
  // 9: Domed civic pavilion
  const dome9 = new THREE.SphereGeometry(0.42, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.5);
  dome9.translate(0, 0.64, 0);
  shells.push(normalizeUnitGeometry([box(1, 0.64, 1, 0, 0.32, 0), dome9]));
  // 10: Cantilevered modern slab
  shells.push(
    normalizeUnitGeometry([
      box(0.72, 0.5, 0.72, 0, 0.25, 0),
      box(1, 0.5, 0.86, 0, 0.75, 0),
    ])
  );
  // 11: Twin-crown highrise
  shells.push(
    normalizeUnitGeometry([
      box(0.96, 0.82, 0.96, 0, 0.41, 0),
      box(0.34, 0.18, 0.75, -0.24, 0.91, 0),
      box(0.34, 0.18, 0.75, 0.24, 0.91, 0),
    ])
  );

  return shells;
}

export interface BuildingPlacement {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  yaw: number;
  variant: number; // 0..11
  color: number;
  emissive: number; // 0..1
}

/**
 * Renders building placements as spatially chunked InstancedMeshes across 12 variants
 * with per-instance color, height scale, and custom `aEmissive` window variation.
 */
export function buildInstancedBuildings(
  parent: THREE.Group,
  culler: SpatialInstancedCuller,
  buildings: BuildingPlacement[],
  isEvening: boolean,
  chunkGrid = 3
): { materialCount: number; chunkCount: number; disposables: Array<{ geometry: THREE.BufferGeometry; material: THREE.Material }> } {
  const disposables: Array<{ geometry: THREE.BufferGeometry; material: THREE.Material }> = [];
  if (buildings.length === 0) return { materialCount: 0, chunkCount: 0, disposables };

  const atlas = getSharedBuildingWindowAtlas();
  const mat = new THREE.MeshStandardMaterial({
    map: atlas,
    color: 0xffffff,
    roughness: 0.78,
    metalness: 0.08,
    emissive: new THREE.Color(isEvening ? 0xffd580 : 0x334155),
    emissiveMap: atlas,
    emissiveIntensity: isEvening ? 0.68 : 0.08,
  });

  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aEmissive;\nvarying float vEmissive;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvEmissive = aEmissive;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vEmissive;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vEmissive;');
  };

  const shells = createBuildingShellLibrary();
  shells.forEach((g) => disposables.push({ geometry: g, material: mat }));

  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    if (b.x < minX) minX = b.x;
    if (b.x > maxX) maxX = b.x;
    if (b.z < minZ) minZ = b.z;
    if (b.z > maxZ) maxZ = b.z;
  }
  const spanX = Math.max(1, maxX - minX);
  const spanZ = Math.max(1, maxZ - minZ);

  const buckets = new Map<string, BuildingPlacement[]>();
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    const gx = Math.min(chunkGrid - 1, Math.max(0, Math.floor(((b.x - minX) / spanX) * chunkGrid)));
    const gz = Math.min(chunkGrid - 1, Math.max(0, Math.floor(((b.z - minZ) / spanZ) * chunkGrid)));
    const v = Math.abs(b.variant) % shells.length;
    const key = `${gx}_${gz}_${v}`;
    let list = buckets.get(key);
    if (!list) {
      list = [];
      buckets.set(key, list);
    }
    list.push(b);
  }

  const dummy = new THREE.Object3D();
  const colorObj = new THREE.Color();
  let chunkCount = 0;

  buckets.forEach((list, key) => {
    const vIdx = Number(key.split('_')[2]);
    const geo = shells[vIdx].clone();
    const emAttr = new Float32Array(list.length);
    const inst = new THREE.InstancedMesh(geo, mat, list.length);
    let bMinX = Infinity, bMaxX = -Infinity, bMinZ = Infinity, bMaxZ = -Infinity;
    let maxH = 10;

    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      if (b.x < bMinX) bMinX = b.x;
      if (b.x > bMaxX) bMaxX = b.x;
      if (b.z < bMinZ) bMinZ = b.z;
      if (b.z > bMaxZ) bMaxZ = b.z;
      if (b.h > maxH) maxH = b.h;
      dummy.position.set(b.x, b.y, b.z);
      dummy.rotation.set(0, b.yaw, 0);
      dummy.scale.set(b.w, b.h, b.d);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      inst.setColorAt(i, colorObj.setHex(b.color));
      emAttr[i] = b.emissive;
    }

    geo.setAttribute('aEmissive', new THREE.InstancedBufferAttribute(emAttr, 1));
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    const center = new THREE.Vector3((bMinX + bMaxX) * 0.5, list[0].y + maxH * 0.4, (bMinZ + bMaxZ) * 0.5);
    const radius = Math.hypot((bMaxX - bMinX) * 0.5, (bMaxZ - bMinZ) * 0.5) + 45;
    inst.boundingSphere = new THREE.Sphere(center, radius);
    inst.castShadow = true;
    inst.receiveShadow = true;
    parent.add(inst);
    disposables.push({ geometry: geo, material: mat });
    culler.addChunk({
      center,
      radius,
      single: inst,
      lod0DistSq: 0,
      lod1DistSq: 0,
      maxDistSq: (980 + radius) * (980 + radius),
    });
    chunkCount++;
  });

  return { materialCount: 1, chunkCount, disposables };
}

export interface TreePlacement {
  x: number;
  y: number;
  z: number;
  scale: number;
  yaw: number;
  species: TreeSpecies;
  tint: number;
}

export function getTargetTreeCountForQuality(quality: GraphicsQuality): number {
  if (quality === 'Low') return 400;
  if (quality === 'Medium') return 1000;
  if (quality === 'High') return 2000;
  return 3500;
}

function createTreeSpeciesGeometries(species: TreeSpecies): {
  lod0: THREE.BufferGeometry;
  lod1: THREE.BufferGeometry;
} {
  const trunk0 = new THREE.CylinderGeometry(0.24, 0.44, 4.0, 5);
  trunk0.translate(0, 2.0, 0);

  if (species === 'pine') {
    const c1 = new THREE.ConeGeometry(2.5, 4.2, 6);
    c1.translate(0, 4.6, 0);
    const c2 = new THREE.ConeGeometry(1.9, 3.8, 6);
    c2.translate(0, 6.8, 0);
    const c3 = new THREE.ConeGeometry(1.2, 3.0, 6);
    c3.translate(0, 8.7, 0);
    const lod0 = normalizeUnitGeometry([trunk0, c1, c2, c3]);
    const simple = new THREE.ConeGeometry(2.4, 8.5, 5);
    simple.translate(0, 5.2, 0);
    return { lod0, lod1: normalizeUnitGeometry([simple]) };
  }
  if (species === 'poplar') {
    const c1 = new THREE.ConeGeometry(1.45, 9.6, 6);
    c1.translate(0, 6.4, 0);
    const lod0 = normalizeUnitGeometry([trunk0, c1]);
    const simple = new THREE.ConeGeometry(1.4, 9.6, 5);
    simple.translate(0, 6.0, 0);
    return { lod0, lod1: normalizeUnitGeometry([simple]) };
  }
  if (species === 'bush') {
    const b1 = new THREE.IcosahedronGeometry(1.5, 1);
    b1.scale(1.15, 0.72, 1.05);
    b1.translate(0, 0.9, 0);
    const b2 = new THREE.IcosahedronGeometry(1.0, 0);
    b2.translate(0.7, 0.7, 0.4);
    const lod0 = normalizeUnitGeometry([b1, b2]);
    const simple = new THREE.IcosahedronGeometry(1.45, 0);
    simple.scale(1.1, 0.75, 1.1);
    simple.translate(0, 0.85, 0);
    return { lod0, lod1: normalizeUnitGeometry([simple]) };
  }
  if (species === 'dead') {
    const t = new THREE.CylinderGeometry(0.18, 0.4, 5.5, 5);
    t.translate(0, 2.75, 0);
    const b1 = new THREE.CylinderGeometry(0.08, 0.16, 2.4, 4);
    b1.rotateZ(0.65);
    b1.translate(0.8, 4.3, 0);
    const b2 = new THREE.CylinderGeometry(0.08, 0.15, 2.2, 4);
    b2.rotateZ(-0.7);
    b2.translate(-0.7, 3.8, 0.2);
    const lod0 = normalizeUnitGeometry([t, b1, b2]);
    return { lod0, lod1: normalizeUnitGeometry([t.clone()]) };
  }
  // broadleaf
  const c1 = new THREE.IcosahedronGeometry(2.8, 1);
  c1.scale(1.12, 0.88, 1.05);
  c1.translate(0, 5.4, 0);
  const c2 = new THREE.IcosahedronGeometry(1.9, 0);
  c2.translate(1.2, 4.6, 0.7);
  const lod0 = normalizeUnitGeometry([trunk0, c1, c2]);
  const simple = new THREE.IcosahedronGeometry(2.9, 0);
  simple.translate(0, 5.1, 0);
  return { lod0, lod1: normalizeUnitGeometry([simple]) };
}

function createCrossedBillboardGeo(): THREE.BufferGeometry {
  const p1 = new THREE.PlaneGeometry(5.6, 8.2);
  p1.translate(0, 4.1, 0);
  const p2 = new THREE.PlaneGeometry(5.6, 8.2);
  p2.rotateY(Math.PI / 2);
  p2.translate(0, 4.1, 0);
  return normalizeUnitGeometry([p1, p2]);
}

/**
 * Renders 400..3,500+ trees across 5 species with 3 LODs (full, simple, crossed-quad billboard),
 * spatial grid chunks, frustum/distance/fog culling, and GPU vertex-shader wind sway.
 */
export function buildInstancedTrees(
  parent: THREE.Group,
  culler: SpatialInstancedCuller,
  trees: TreePlacement[],
  billboardTex: THREE.Texture,
  windUniform: { value: number },
  chunkGrid = 4
): { materialCount: number; disposables: Array<{ geometry: THREE.BufferGeometry; material: THREE.Material }> } {
  const disposables: Array<{ geometry: THREE.BufferGeometry; material: THREE.Material }> = [];
  if (trees.length === 0) return { materialCount: 0, disposables };

  const foliageMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.88,
    flatShading: true,
  });
  foliageMat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWindTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec3 treeWorldPos = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        float swayMask = clamp((position.y - 1.2) * 0.16, 0.0, 1.0);
        float sway = sin(uWindTime * 1.65 + treeWorldPos.x * 0.07 + treeWorldPos.z * 0.05) * 0.24 * swayMask;
        transformed.x += sway;
        transformed.z += cos(uWindTime * 1.3 + treeWorldPos.z * 0.06) * 0.14 * swayMask;`
      );
  };

  const billboardMat = new THREE.MeshBasicMaterial({
    map: billboardTex,
    alphaTest: 0.44,
    transparent: false,
    side: THREE.DoubleSide,
  });

  const billGeo = createCrossedBillboardGeo();
  disposables.push({ geometry: billGeo, material: billboardMat });

  const speciesList: TreeSpecies[] = ['pine', 'broadleaf', 'poplar', 'bush', 'dead'];
  const speciesGeos = new Map<TreeSpecies, { lod0: THREE.BufferGeometry; lod1: THREE.BufferGeometry }>();
  speciesList.forEach((sp) => {
    const g = createTreeSpeciesGeometries(sp);
    speciesGeos.set(sp, g);
    disposables.push({ geometry: g.lod0, material: foliageMat }, { geometry: g.lod1, material: foliageMat });
  });

  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < trees.length; i++) {
    const t = trees[i];
    if (t.x < minX) minX = t.x;
    if (t.x > maxX) maxX = t.x;
    if (t.z < minZ) minZ = t.z;
    if (t.z > maxZ) maxZ = t.z;
  }
  const spanX = Math.max(1, maxX - minX);
  const spanZ = Math.max(1, maxZ - minZ);

  const buckets = new Map<string, TreePlacement[]>();
  for (let i = 0; i < trees.length; i++) {
    const t = trees[i];
    const gx = Math.min(chunkGrid - 1, Math.max(0, Math.floor(((t.x - minX) / spanX) * chunkGrid)));
    const gz = Math.min(chunkGrid - 1, Math.max(0, Math.floor(((t.z - minZ) / spanZ) * chunkGrid)));
    const key = `${gx}_${gz}_${t.species}`;
    let list = buckets.get(key);
    if (!list) {
      list = [];
      buckets.set(key, list);
    }
    list.push(t);
  }

  const dummy = new THREE.Object3D();
  const colorObj = new THREE.Color();

  buckets.forEach((list, key) => {
    const sp = key.split('_')[2] as TreeSpecies;
    const geos = speciesGeos.get(sp)!;
    const lod0 = new THREE.InstancedMesh(geos.lod0, foliageMat, list.length);
    const lod1 = new THREE.InstancedMesh(geos.lod1, foliageMat, list.length);
    const lod2 = new THREE.InstancedMesh(billGeo, billboardMat, list.length);

    let bMinX = Infinity, bMaxX = -Infinity, bMinZ = Infinity, bMaxZ = -Infinity;
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      if (t.x < bMinX) bMinX = t.x;
      if (t.x > bMaxX) bMaxX = t.x;
      if (t.z < bMinZ) bMinZ = t.z;
      if (t.z > bMaxZ) bMaxZ = t.z;
      dummy.position.set(t.x, t.y, t.z);
      dummy.rotation.set(0, t.yaw, 0);
      dummy.scale.setScalar(t.scale);
      dummy.updateMatrix();
      lod0.setMatrixAt(i, dummy.matrix);
      lod1.setMatrixAt(i, dummy.matrix);
      lod2.setMatrixAt(i, dummy.matrix);

      colorObj.setHex(t.tint);
      lod0.setColorAt(i, colorObj);
      lod1.setColorAt(i, colorObj);
      lod2.setColorAt(i, colorObj);
    }

    [lod0, lod1, lod2].forEach((m) => {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    });

    const center = new THREE.Vector3((bMinX + bMaxX) * 0.5, list[0].y + 5, (bMinZ + bMaxZ) * 0.5);
    const radius = Math.hypot((bMaxX - bMinX) * 0.5, (bMaxZ - bMinZ) * 0.5) + 32;
    lod0.boundingSphere = new THREE.Sphere(center, radius);
    lod1.boundingSphere = lod0.boundingSphere;
    lod2.boundingSphere = lod0.boundingSphere;
    lod0.castShadow = true;
    lod1.castShadow = false;
    lod2.castShadow = false;
    lod1.visible = false;
    lod2.visible = false;
    parent.add(lod0, lod1, lod2);

    culler.addChunk({
      center,
      radius,
      lod0,
      lod1,
      lod2,
      lod0DistSq: (175 + radius) * (175 + radius),
      lod1DistSq: (380 + radius) * (380 + radius),
      maxDistSq: (900 + radius) * (900 + radius),
    });
  });

  return { materialCount: 2, disposables };
}
