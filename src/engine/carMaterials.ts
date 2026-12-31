import * as THREE from 'three';
import { CarbonFinish, GraphicsQuality, TyreCompound } from '../types/game';
import { TYRE_COMPOUNDS } from '../data/cars';
import {
  getBrakeDiscEmissiveMap,
  getPaintFlakeNormalMap,
  getTyreSidewallDecalTexture,
  getTyreTreadNormalMap,
} from './proceduralTextures';

export interface CarbonPbrSet {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
}

export interface TyrePbrSet {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
  aoMap: THREE.Texture;
}

const SHARED_MATERIAL_CACHE = new Map<string, THREE.Material>();
const CARBON_PBR_CACHE = new Map<string, CarbonPbrSet>();
const TYRE_PBR_CACHE = new Map<string, TyrePbrSet>();

let pbrWorker: Worker | null = null;
let workerJobSeq = 0;
const pendingWorkerJobs = new Map<number, (bitmap: ImageBitmap) => void>();

function getPbrWorker(): Worker | null {
  if (typeof window === 'undefined' || typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') {
    return null;
  }
  if (pbrWorker) return pbrWorker;
  const workerSource = `
    self.onmessage = async (e) => {
      const { id, kind, size, variant } = e.data;
      try {
        const canvas = new OffscreenCanvas(size, size);
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        if (kind === 'carbon-albedo' || kind === 'carbon-rough' || kind === 'carbon-normal') {
          const isForged = variant === 'Forged';
          const isNormal = kind === 'carbon-normal';
          const isRough = kind === 'carbon-rough';
          ctx.fillStyle = isNormal ? '#8080ff' : isRough ? '#555555' : '#12151c';
          ctx.fillRect(0, 0, size, size);
          if (isForged) {
            let s = 1337;
            const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
            const chips = Math.round(size * 1.4);
            for (let i = 0; i < chips; i++) {
              const x = rnd() * size;
              const y = rnd() * size;
              const w = 6 + rnd() * (size * 0.045);
              const h = 4 + rnd() * (size * 0.03);
              const v = Math.floor(18 + rnd() * 34);
              ctx.save();
              ctx.translate(x, y);
              ctx.rotate(rnd() * Math.PI);
              if (isNormal) {
                const nx = Math.floor(110 + rnd() * 36);
                const ny = Math.floor(110 + rnd() * 36);
                ctx.fillStyle = \`rgb(\${nx},\${ny},250)\`;
              } else if (isRough) {
                const r = Math.floor(55 + rnd() * 75);
                ctx.fillStyle = \`rgb(\${r},\${r},\${r})\`;
              } else {
                ctx.fillStyle = \`rgb(\${v},\${v + 2},\${v + 5})\`;
              }
              ctx.fillRect(-w * 0.5, -h * 0.5, w, h);
              ctx.restore();
            }
          } else {
            const cell = Math.max(4, Math.round(size / 64));
            for (let y = 0; y < size; y += cell) {
              const rowIdx = Math.floor(y / cell);
              for (let x = 0; x < size; x += cell) {
                const colIdx = Math.floor(x / cell);
                // 2x2 twill weave pattern
                const twill = ((colIdx + rowIdx) % 4) < 2;
                if (isNormal) {
                  ctx.fillStyle = twill ? 'rgb(148,128,252)' : 'rgb(108,148,252)';
                } else if (isRough) {
                  ctx.fillStyle = twill ? 'rgb(74,74,74)' : 'rgb(118,118,118)';
                } else {
                  ctx.fillStyle = twill ? '#252a34' : '#13161d';
                }
                ctx.fillRect(x, y, cell, cell);
                if (!isNormal && !isRough) {
                  ctx.fillStyle = twill ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.22)';
                  ctx.fillRect(x, y, cell, Math.max(1, Math.floor(cell * 0.25)));
                }
              }
            }
          }
        } else if (kind === 'tyre-ao' || kind === 'tyre-rough') {
          const isAo = kind === 'tyre-ao';
          const grad = ctx.createLinearGradient(0, 0, 0, size);
          if (isAo) {
            grad.addColorStop(0, '#a8a8a8');
            grad.addColorStop(0.2, '#e2e2e2');
            grad.addColorStop(0.5, '#ffffff');
            grad.addColorStop(0.8, '#e2e2e2');
            grad.addColorStop(1, '#a8a8a8');
          } else {
            grad.addColorStop(0, '#b5b5b5');
            grad.addColorStop(0.25, '#d8d8d8');
            grad.addColorStop(0.5, '#c4c4c4');
            grad.addColorStop(0.75, '#d8d8d8');
            grad.addColorStop(1, '#b5b5b5');
          }
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, size, size);
        }
        const bitmap = canvas.transferToImageBitmap();
        self.postMessage({ id, bitmap }, [bitmap]);
      } catch (_err) {
        // Ignore worker failure; immediate fallback texture stays active
      }
    };
  `;
  const blob = new Blob([workerSource], { type: 'application/javascript' });
  const url = URL.createObjectURL(blob);
  pbrWorker = new Worker(url);
  URL.revokeObjectURL(url);
  pbrWorker.onmessage = (e: MessageEvent<{ id: number; bitmap: ImageBitmap }>) => {
    const cb = pendingWorkerJobs.get(e.data.id);
    if (cb) {
      pendingWorkerJobs.delete(e.data.id);
      cb(e.data.bitmap);
    }
  };
  return pbrWorker;
}

function makeSeedCanvasTexture(
  fillHex: string,
  srgb: boolean,
  anisotropy: number,
  repeatX = 6,
  repeatY = 6
): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = fillHex;
    ctx.fillRect(0, 0, 64, 64);
    for (let y = 0; y < 64; y += 8) {
      for (let x = 0; x < 64; x += 8) {
        if (((x + y) / 8) % 4 < 2) {
          ctx.fillStyle = 'rgba(255,255,255,0.06)';
          ctx.fillRect(x, y, 8, 8);
        }
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.max(1, anisotropy);
  tex.userData.sharedCached = true;
  return tex;
}

function upgradeTextureInWorker(
  tex: THREE.Texture,
  kind: string,
  size: number,
  variant = 'Twill'
): void {
  const worker = getPbrWorker();
  if (!worker) return;
  const id = ++workerJobSeq;
  pendingWorkerJobs.set(id, (bitmap) => {
    tex.image = bitmap;
    tex.needsUpdate = true;
  });
  worker.postMessage({ id, kind, size, variant });
}

/**
 * Returns shared 2x2 twill (or Forged) carbon fibre PBR maps:
 * 2048px on High/Ultra, 1024px on Low/Medium, generated asynchronously in a Web Worker.
 */
export function getCarbonWeavePbrMaps(
  quality: GraphicsQuality,
  finish: CarbonFinish,
  anisotropy = 4
): CarbonPbrSet {
  const size = quality === 'High' || quality === 'Ultra' ? 2048 : 1024;
  const variantKey = finish === 'Forged' ? 'Forged' : 'Twill';
  const key = `carbon-pbr-${variantKey}-${size}`;
  const existing = CARBON_PBR_CACHE.get(key);
  if (existing) return existing;

  const map = makeSeedCanvasTexture('#161922', true, anisotropy, 6, 6);
  const normalMap = makeSeedCanvasTexture('#8080ff', false, anisotropy, 6, 6);
  const roughnessMap = makeSeedCanvasTexture('#606060', false, anisotropy, 6, 6);

  upgradeTextureInWorker(map, 'carbon-albedo', size, variantKey);
  upgradeTextureInWorker(normalMap, 'carbon-normal', size, variantKey);
  upgradeTextureInWorker(roughnessMap, 'carbon-rough', size, variantKey);

  const set = { map, normalMap, roughnessMap };
  CARBON_PBR_CACHE.set(key, set);
  return set;
}

/**
 * Creates or retrieves a shared MeshPhysicalMaterial for one of the 4 carbon finishes:
 * Gloss, Matte, Forged, or Naked.
 */
export function getSharedCarbonMaterial(
  quality: GraphicsQuality,
  finish: CarbonFinish = 'Gloss',
  anisotropy = 4
): THREE.MeshPhysicalMaterial {
  const key = `mat-carbon-${finish}-${quality}`;
  const cached = SHARED_MATERIAL_CACHE.get(key) as THREE.MeshPhysicalMaterial | undefined;
  if (cached) return cached;

  const maps = getCarbonWeavePbrMaps(quality, finish, anisotropy);
  const mat = new THREE.MeshPhysicalMaterial({
    map: maps.map,
    normalMap: quality === 'Low' ? null : maps.normalMap,
    normalScale: new THREE.Vector2(0.32, 0.32),
    roughnessMap: quality === 'Low' ? null : maps.roughnessMap,
    color: 0xffffff,
    metalness: finish === 'Naked' ? 0.3 : finish === 'Matte' ? 0.18 : 0.24,
    roughness: finish === 'Gloss' ? 0.28 : finish === 'Matte' ? 0.62 : finish === 'Forged' ? 0.34 : 0.48,
    clearcoat: finish === 'Gloss' ? 1.0 : finish === 'Forged' ? 0.85 : finish === 'Matte' ? 0.15 : 0.0,
    clearcoatRoughness: finish === 'Gloss' ? 0.08 : finish === 'Forged' ? 0.14 : 0.45,
    anisotropy: finish === 'Forged' ? 0.2 : finish === 'Naked' ? 0.78 : 0.62,
    anisotropyRotation: 0.35,
    envMapIntensity: finish === 'Gloss' ? 1.2 : finish === 'Naked' ? 0.95 : 0.8,
  });
  mat.userData.sharedCached = true;
  SHARED_MATERIAL_CACHE.set(key, mat);
  return mat;
}

/**
 * Rotates a BufferGeometry's UVs so the carbon weave follows each surface's orientation.
 */
export function rotatePartUvs(geo: THREE.BufferGeometry, angleRad: number): void {
  const uv = geo.getAttribute('uv');
  if (!uv) return;
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i) - 0.5;
    const v = uv.getY(i) - 0.5;
    uv.setXY(i, u * c - v * s + 0.5, u * s + v * c + 0.5);
  }
  uv.needsUpdate = true;
}

export function getSharedTitaniumSuspensionMaterial(quality: GraphicsQuality): THREE.MeshPhysicalMaterial {
  const key = `mat-titanium-${quality}`;
  const cached = SHARED_MATERIAL_CACHE.get(key) as THREE.MeshPhysicalMaterial | undefined;
  if (cached) return cached;
  const mat = new THREE.MeshPhysicalMaterial({
    color: 0x8e96a2,
    metalness: 0.88,
    roughness: 0.26,
    anisotropy: quality === 'Low' ? 0 : 0.72,
    anisotropyRotation: 0,
    envMapIntensity: 1.25,
  });
  mat.userData.sharedCached = true;
  SHARED_MATERIAL_CACHE.set(key, mat);
  return mat;
}

export function getSharedAnodisedNutMaterial(sideSign: number): THREE.MeshPhysicalMaterial {
  const key = `mat-nut-${sideSign < 0 ? 'L' : 'R'}`;
  const cached = SHARED_MATERIAL_CACHE.get(key) as THREE.MeshPhysicalMaterial | undefined;
  if (cached) return cached;
  const mat = new THREE.MeshPhysicalMaterial({
    color: sideSign < 0 ? 0xe10600 : 0x2563eb,
    metalness: 0.86,
    roughness: 0.22,
    clearcoat: 0.75,
    clearcoatRoughness: 0.12,
    envMapIntensity: 1.35,
  });
  mat.userData.sharedCached = true;
  SHARED_MATERIAL_CACHE.set(key, mat);
  return mat;
}

export function getSharedVisorGlassMaterial(quality: GraphicsQuality): THREE.MeshPhysicalMaterial {
  const key = `mat-visor-${quality}`;
  const cached = SHARED_MATERIAL_CACHE.get(key) as THREE.MeshPhysicalMaterial | undefined;
  if (cached) return cached;
  const mat = new THREE.MeshPhysicalMaterial({
    color: 0x0e1726,
    metalness: quality === 'Low' ? 0.85 : 0.15,
    roughness: 0.06,
    transmission: quality === 'Low' ? 0 : 0.45,
    ior: 1.52,
    thickness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.6,
  });
  mat.userData.sharedCached = true;
  SHARED_MATERIAL_CACHE.set(key, mat);
  return mat;
}

export function getSharedTyrePbrMaps(
  compound: TyreCompound,
  quality: GraphicsQuality,
  anisotropy = 4,
  rubberAlbedo: THREE.Texture
): TyrePbrSet {
  const spec = TYRE_COMPOUNDS[compound] ?? TYRE_COMPOUNDS.Medium;
  const size = quality === 'High' || quality === 'Ultra' ? 1024 : 512;
  const key = `tyre-pbr-${spec.isWetTread ? 'wet' : 'slick'}-${size}`;
  const cached = TYRE_PBR_CACHE.get(key);
  if (cached) return cached;

  const normalMap = getTyreTreadNormalMap(quality, anisotropy, spec.isWetTread);
  const aoMap = makeSeedCanvasTexture('#d8d8d8', false, anisotropy, 1, 1);
  const roughnessMap = makeSeedCanvasTexture('#c8c8c8', false, anisotropy, 1, 1);
  upgradeTextureInWorker(aoMap, 'tyre-ao', size);
  upgradeTextureInWorker(roughnessMap, 'tyre-rough', size);

  const set = { map: rubberAlbedo, normalMap, roughnessMap, aoMap };
  TYRE_PBR_CACHE.set(key, set);
  return set;
}

export function createTyreMaterial(
  compound: TyreCompound,
  quality: GraphicsQuality,
  anisotropy: number,
  rubberAlbedo: THREE.Texture
): THREE.MeshPhysicalMaterial {
  const maps = getSharedTyrePbrMaps(compound, quality, anisotropy, rubberAlbedo);
  const mat = new THREE.MeshPhysicalMaterial({
    map: maps.map,
    normalMap: maps.normalMap,
    normalScale: new THREE.Vector2(0.5, 0.5),
    roughnessMap: quality === 'Low' ? null : maps.roughnessMap,
    aoMap: quality === 'Low' ? null : maps.aoMap,
    aoMapIntensity: 0.72,
    color: 0xffffff,
    metalness: 0.04,
    roughness: 0.85,
    sheen: quality === 'Low' ? 0 : 0.35,
    sheenRoughness: 0.65,
    sheenColor: new THREE.Color(0x3a414d),
  });
  return mat;
}

/**
 * Updates tyre rubber material for wear marbles/graining and temperature tint without allocating.
 */
export function updateTyreMaterialState(
  mat: THREE.MeshPhysicalMaterial,
  tempC: number,
  wearPct: number,
  isBlistering: boolean
): void {
  const wearFrac = Math.max(0, Math.min(1, (100 - wearPct) / 100));
  mat.roughness = 0.85 - wearFrac * 0.14 + (isBlistering ? 0.08 : 0);
  const heatFrac = Math.max(0, Math.min(1, (tempC - 95) / 45));
  mat.color.setRGB(
    1.0,
    1.0 - heatFrac * 0.18 - wearFrac * 0.08,
    1.0 - heatFrac * 0.28 - wearFrac * 0.1
  );
}

export function getSharedPaintFlakeMap(quality: GraphicsQuality, anisotropy = 4): THREE.Texture | null {
  return quality === 'Low' ? null : getPaintFlakeNormalMap(quality, anisotropy);
}

export function getSharedBrakeEmissiveMap(quality: GraphicsQuality, anisotropy = 4): THREE.Texture | null {
  return quality === 'Low' ? null : getBrakeDiscEmissiveMap(quality, anisotropy);
}

export function getSharedSidewallTexture(
  compound: TyreCompound,
  quality: GraphicsQuality,
  anisotropy = 4
): THREE.Texture {
  const spec = TYRE_COMPOUNDS[compound] ?? TYRE_COMPOUNDS.Medium;
  return getTyreSidewallDecalTexture(spec.color, spec.label, quality, anisotropy);
}
