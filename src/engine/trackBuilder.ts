import * as THREE from 'three';
import { CircuitTrack, GraphicsQuality, LegacyWeatherFlag, TimeOfDay, TrackBiome } from '../types/game';
import { TrackSurfaceType } from './carPhysics';
import {
  clampAnisotropy,
  getBarrierTexture,
  getGradientSkyTexture,
  getGrassDetailTexture,
  getLampEmissiveMap,
  getStartLightEmissiveMap,
  getSurfaceHeightMap,
} from './proceduralTextures';
import { buildTrackEnvironment, TrackEnvironmentController } from './trackEnvironment';
import { mergeStaticChildMeshes } from './meshBatcher';
import {
  buildMonzaPedestrianBridges,
  buildMonzaPitAndStartComplex,
  MonzaComplexResult,
} from './monzaComplex';
import {
  applyParallaxOcclusionShader,
  applyUltraAntiTileShader,
  bindUltraPbrKtx2,
  createUltraMonzaRacingLineTexture,
  getUltraPbrSet,
  isMonzaUltra,
  loadHeightKtx2,
} from './ultraAssets';

export interface PitStation {
  id: number;
  sampleIdx: number;
  pos: THREE.Vector3;
  exitPos: THREE.Vector3;
  heading: number;
}

export interface TrackFrameSample {
  point: THREE.Vector3;
  tangent: THREE.Vector3;
  normal: THREE.Vector3;
  binormal: THREE.Vector3;
  bankAngle: number;
  arcLength: number;
}

export const ROAD_SURFACE_OFFSET = 0.03;

export interface BuiltTrack {
  group: THREE.Group;
  curve: THREE.CatmullRomCurve3;
  samples: THREE.Vector3[];
  tangents: THREE.Vector3[];
  normals: THREE.Vector3[];
  binormals: THREE.Vector3[];
  bankAngles: number[];
  arcLengths: number[];
  totalLength: number;
  halfWidth: number;
  surfaceOffset: number;
  startLights: THREE.Mesh[];
  pitStations: PitStation[];
  skyTexture: THREE.Texture;
  skyDome?: THREE.Mesh;
  sunHalo?: THREE.Sprite;
  asphaltMat: THREE.MeshStandardMaterial;
  standPositions: THREE.Vector3[];
  classifySurface: (sIdx: number, lateralSigned: number) => TrackSurfaceType;
  getBarrierLimit: (sIdx: number, side: 1 | -1) => number | null;
  getPuddleFactor: (worldX: number, worldZ: number) => number;
  updateEnvironment: (
    elapsedSec: number,
    playerPos: THREE.Vector3,
    excitement: number,
    lap: number,
    totalLaps: number,
    speedKmh: number,
    raceFinished?: boolean
  ) => void;
  updateCulling: (camera: THREE.Camera) => void;
  updateGroundDisplacement: (cameraPos: THREE.Vector3) => void;
  setCloudShadow: (tex: THREE.Texture, offset: THREE.Vector2) => void;
  stampTyreTrack: (wx: number, wy: number, wz: number, yaw: number, surface: TrackSurfaceType) => void;
  sampleAtArcLength: (s: number) => TrackFrameSample;
  dispose: () => void;
}

function seededNoise(i: number): number {
  const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function hash2i(x: number, y: number, mask: number, seed: number): number {
  let h = Math.imul((x & mask) + 374761393, 668265263) ^ Math.imul((y & mask) + 1274126177, 2246822519) ^ seed;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function makeWrappedNoiseGrid(gridSize: number, seed: number): Float32Array {
  const arr = new Float32Array(gridSize * gridSize);
  for (let i = 0; i < arr.length; i++) {
    arr[i] = seededNoise(i * 17 + seed);
  }
  return arr;
}

function sampleWrappedBilinear(grid: Float32Array, gridSize: number, u: number, v: number): number {
  const gx = u * gridSize;
  const gy = v * gridSize;
  const x0 = Math.floor(gx) % gridSize;
  const y0 = Math.floor(gy) % gridSize;
  const x1 = (x0 + 1) % gridSize;
  const y1 = (y0 + 1) % gridSize;
  const fx = gx - Math.floor(gx);
  const fy = gy - Math.floor(gy);
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = grid[y0 * gridSize + x0];
  const b = grid[y0 * gridSize + x1];
  const c = grid[y1 * gridSize + x0];
  const d = grid[y1 * gridSize + x1];
  return (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy;
}

function configureSurfaceTexture(
  tex: THREE.CanvasTexture,
  anisotropy: number,
  colorSpace: THREE.ColorSpace = THREE.SRGBColorSpace
): THREE.CanvasTexture {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = colorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = anisotropy;
  return tex;
}

interface AsphaltMaps {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

function createAsphaltMaps(anisotropy: number, size = 1024): AsphaltMaps {
  const SIZE = size;
  const MASK = SIZE - 1;

  const mapCanvas = document.createElement('canvas');
  mapCanvas.width = SIZE;
  mapCanvas.height = SIZE;
  const mapCtx = mapCanvas.getContext('2d');

  const normCanvas = document.createElement('canvas');
  normCanvas.width = SIZE;
  normCanvas.height = SIZE;
  const normCtx = normCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = SIZE;
  roughCanvas.height = SIZE;
  const roughCtx = roughCanvas.getContext('2d');

  if (
    mapCtx &&
    normCtx &&
    roughCtx &&
    typeof mapCtx.createImageData === 'function'
  ) {
    const height = new Float32Array(SIZE * SIZE);
    const tintWarm = new Float32Array(SIZE * SIZE);
    const coarseGrid = makeWrappedNoiseGrid(16, 101);
    const medGrid = makeWrappedNoiseGrid(64, 307);
    const warmGrid = makeWrappedNoiseGrid(16, 521);

    for (let y = 0; y < SIZE; y++) {
      const v = y / SIZE;
      for (let x = 0; x < SIZE; x++) {
        const u = x / SIZE;
        const idx = y * SIZE + x;
        const blotch =
          (sampleWrappedBilinear(coarseGrid, 16, u, v) - 0.5) * 0.24 +
          (sampleWrappedBilinear(medGrid, 64, u, v) - 0.5) * 0.14;
        const sand = (hash2i(x, y, MASK, 19) - 0.5) * 0.22;
        height[idx] = blotch + sand;
        tintWarm[idx] = (sampleWrappedBilinear(warmGrid, 16, u, v) - 0.5) * 2.0;
      }
    }

    // Stamp tiny 1-3 px aggregate stones & bitumen micro-pores scaled proportionally to texture resolution
    const grainTint = new Float32Array(SIZE * SIZE);
    const STONE_COUNT = Math.round(155000 * ((SIZE * SIZE) / (1024 * 1024)));
    for (let i = 0; i < STONE_COUNT; i++) {
      const sx = (hash2i(i, i * 3, 0x7fffffff, 73) * SIZE) | 0;
      const sy = (hash2i(i * 5, i, 0x7fffffff, 139) * SIZE) | 0;
      const roll = hash2i(i * 7, i * 11, 0x7fffffff, 211);
      const sizeX = roll > 0.72 ? 3 : roll > 0.28 ? 2 : 1;
      const sizeY = roll > 0.8 ? 3 : roll > 0.34 ? 2 : 1;
      const isPore = roll < 0.22;
      const deltaH = isPore
        ? -(0.18 + (roll / 0.22) * 0.2)
        : 0.16 + ((roll - 0.22) / 0.78) * 0.36;
      const toneShift = isPore
        ? -(5 + (i % 7))
        : 4 + ((roll - 0.22) * 22);

      for (let dy = 0; dy < sizeY; dy++) {
        const py = (sy + dy) & MASK;
        for (let dx = 0; dx < sizeX; dx++) {
          const px = (sx + dx) & MASK;
          const pIdx = py * SIZE + px;
          height[pIdx] += deltaH;
          grainTint[pIdx] += toneShift;
        }
      }
    }

    const mapImg = mapCtx.createImageData(SIZE, SIZE);
    const normImg = normCtx.createImageData(SIZE, SIZE);
    const roughImg = roughCtx.createImageData(SIZE, SIZE);
    const mData = mapImg.data;
    const nData = normImg.data;
    const rData = roughImg.data;
    const normalSlopeStrength = SIZE <= 512 ? 1.9 : 2.6;

    for (let y = 0; y < SIZE; y++) {
      const yPrev = (y - 1) & MASK;
      const yNext = (y + 1) & MASK;
      for (let x = 0; x < SIZE; x++) {
        const xPrev = (x - 1) & MASK;
        const xNext = (x + 1) & MASK;
        const idx = y * SIZE + x;
        const p = idx * 4;

        const h = height[idx];
        const w = tintWarm[idx];
        const gt = grainTint[idx];

        // Dark warm grey aggregate base (#2e2e30 .. #39383a average, fine stone flecks)
        const baseLuma = 50 + h * 19 + gt * 0.65;
        mData[p] = Math.min(255, Math.max(0, Math.round(baseLuma + w * 2.8)));
        mData[p + 1] = Math.min(255, Math.max(0, Math.round(baseLuma - 0.5 + w * 0.6)));
        mData[p + 2] = Math.min(255, Math.max(0, Math.round(baseLuma + 1.2 - w * 2.8)));
        mData[p + 3] = 255;

        // Tangent-space normal map (linear) derived from wrapped stone height gradients
        const dx = (height[y * SIZE + xNext] - height[y * SIZE + xPrev]) * normalSlopeStrength;
        const dy = (height[yNext * SIZE + x] - height[yPrev * SIZE + x]) * normalSlopeStrength;
        const invLen = 1 / Math.sqrt(dx * dx + dy * dy + 1);
        nData[p] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
        nData[p + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
        nData[p + 2] = Math.round((invLen * 0.5 + 0.5) * 255);
        nData[p + 3] = 255;

        // Subtle linear roughness variation (0.83..1.0): exposed tops slightly smoother, pores matte
        const roughNorm = Math.min(1.0, Math.max(0.83, 0.94 - h * 0.14 - gt * 0.002));
        const rByte = Math.round(roughNorm * 255);
        rData[p] = rByte;
        rData[p + 1] = rByte;
        rData[p + 2] = rByte;
        rData[p + 3] = 255;
      }
    }

    mapCtx.putImageData(mapImg, 0, 0);
    normCtx.putImageData(normImg, 0, 0);
    roughCtx.putImageData(roughImg, 0, 0);
  } else if (mapCtx && normCtx && roughCtx) {
    mapCtx.fillStyle = '#323133';
    mapCtx.fillRect(0, 0, SIZE, SIZE);
    normCtx.fillStyle = '#8080ff';
    normCtx.fillRect(0, 0, SIZE, SIZE);
    roughCtx.fillStyle = '#ececec';
    roughCtx.fillRect(0, 0, SIZE, SIZE);
  }

  return {
    map: configureSurfaceTexture(new THREE.CanvasTexture(mapCanvas), anisotropy, THREE.SRGBColorSpace),
    normalMap: configureSurfaceTexture(new THREE.CanvasTexture(normCanvas), anisotropy, THREE.NoColorSpace),
    roughnessMap: configureSurfaceTexture(new THREE.CanvasTexture(roughCanvas), anisotropy, THREE.NoColorSpace),
  };
}

function createAsphaltMacroTexture(anisotropy: number): THREE.CanvasTexture {
  const SIZE = 512;
  const MASK = SIZE - 1;
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d');

  if (ctx && typeof ctx.createImageData === 'function') {
    const img = ctx.createImageData(SIZE, SIZE);
    const d = img.data;
    const coarsePatch = makeWrappedNoiseGrid(10, 811);
    const medPatch = makeWrappedNoiseGrid(20, 919);

    for (let y = 0; y < SIZE; y++) {
      const v = y / SIZE;
      // Gentle meandering coordinates for 2 rare faint longitudinal tar seams (period 512 in Y)
      const seamX1 = 0.36 + 0.018 * Math.sin(v * Math.PI * 2 * 2 + 0.7) + 0.007 * Math.cos(v * Math.PI * 2 * 5);
      const seamX2 = 0.67 + 0.015 * Math.sin(v * Math.PI * 2 * 3 + 2.1);

      for (let x = 0; x < SIZE; x++) {
        const u = x / SIZE;
        const p = (y * SIZE + x) * 4;

        // Large-scale 50m patch variation around 1.0 (128 = 1.0x when scaled x2 in shader)
        const patch =
          (sampleWrappedBilinear(coarsePatch, 10, u, v) - 0.5) * 26 +
          (sampleWrappedBilinear(medPatch, 20, u, v) - 0.5) * 14;

        // Dual tyre grooves + smooth racing-line wear band centered smoothly with Gaussian falloff
        const dLeft = (u - 0.31) / 0.14;
        const dRight = (u - 0.69) / 0.14;
        const dCenter = (u - 0.5) / 0.24;
        const grooveWear =
          Math.exp(-dLeft * dLeft) * 0.75 +
          Math.exp(-dRight * dRight) * 0.75 +
          Math.exp(-dCenter * dCenter) * 0.42;

        // Soft outer-edge dusty marbles zone (0..0.14 & 0.86..1.0) fading gently to edge
        const edgeDist = Math.min(u, 1 - u);
        const marblesBand = edgeDist < 0.15 ? Math.sin((edgeDist / 0.15) * Math.PI) : 0;
        const outerSoftBlend = edgeDist < 0.045 ? (1 - edgeDist / 0.045) : 0;
        const grit = marblesBand > 0.05 ? (hash2i(x, y, MASK, 607) - 0.45) * 18 * marblesBand : 0;

        // Rare faint tar crack-seal seams (soft hairline, low contrast)
        const distSeam1 = Math.abs(u - seamX1) * SIZE;
        const distSeam2 = Math.abs(u - seamX2) * SIZE;
        const tarLine =
          Math.max(0, 1 - distSeam1 / 1.8) * 13 +
          Math.max(0, 1 - distSeam2 / 1.6) * 11;

        // One rare subtle weathered resurfacing patch around v = 0.58..0.70, u = 0.22..0.44
        const pu = Math.max(0, 1 - Math.abs(u - 0.33) / 0.11);
        const pv = Math.max(0, 1 - Math.abs(v - 0.64) / 0.06);
        const repairPatch = Math.min(1, pu * 2.5) * Math.min(1, pv * 2.5) * -9;

        const val = 128 + patch - grooveWear * 15 + marblesBand * 11 - outerSoftBlend * 8 + grit - tarLine + repairPatch;
        const byteVal = Math.min(255, Math.max(60, Math.round(val)));

        d[p] = byteVal;
        d[p + 1] = byteVal;
        d[p + 2] = Math.max(58, byteVal - Math.round(marblesBand * 2));
        // Roughness channel in alpha: racing line slightly smoother (~214), marbles/shoulders high (~250)
        const roughBias = 242 - grooveWear * 28 + marblesBand * 10;
        d[p + 3] = Math.min(255, Math.max(198, Math.round(roughBias)));
      }
    }
    ctx.putImageData(img, 0, 0);
  } else if (ctx) {
    ctx.fillStyle = 'rgba(128,128,128,0.95)';
    ctx.fillRect(0, 0, SIZE, SIZE);
  }

  return configureSurfaceTexture(new THREE.CanvasTexture(canvas), anisotropy, THREE.NoColorSpace);
}

function createEdgeLineTexture(anisotropy: number): THREE.CanvasTexture {
  const W = 128;
  const H = 256;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  if (ctx && typeof ctx.createImageData === 'function') {
    const img = ctx.createImageData(W, H);
    const d = img.data;
    const paintWearGrid = makeWrappedNoiseGrid(16, 409);

    for (let y = 0; y < H; y++) {
      const v = y / H;
      for (let x = 0; x < W; x++) {
        const u = x / W;
        const p = (y * W + x) * 4;
        const wearNoise =
          sampleWrappedBilinear(paintWearGrid, 16, u, v) * 0.6 +
          hash2i(x, y, 255, 701) * 0.4;

        // Slightly warm faded off-white traffic paint with darker asphalt flecks showing through wear
        const scuff = wearNoise > 0.72 ? (wearNoise - 0.72) * 1.4 : 0;
        const base = 212 - wearNoise * 26 - scuff * 85;
        d[p] = Math.max(45, Math.round(base + 3));
        d[p + 1] = Math.max(45, Math.round(base + 1));
        d[p + 2] = Math.max(45, Math.round(base - 6));

        // Soft feathered edge alpha so track boundary paint blends organically onto stone asphalt
        const edgeDist = Math.min(u, 1 - u);
        const edgeAlpha = edgeDist < 0.16 ? Math.sin((edgeDist / 0.16) * (Math.PI / 2)) : 1;
        const alpha = edgeAlpha * Math.max(0.55, 0.94 - scuff * 0.55);
        d[p + 3] = Math.round(alpha * 255);
      }
    }
    ctx.putImageData(img, 0, 0);
  } else if (ctx) {
    ctx.fillStyle = '#d4d1c9';
    ctx.fillRect(0, 0, W, H);
  }

  return configureSurfaceTexture(new THREE.CanvasTexture(canvas), anisotropy, THREE.SRGBColorSpace);
}

function createKerbTexture(colorA: string, colorB: string, anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = colorA;
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = colorB;
    ctx.fillRect(0, 128, 128, 128);

    ctx.fillStyle = 'rgba(0, 0, 0, 0.1)';
    for (let i = 0; i < 240; i++) {
      ctx.fillRect(seededNoise(i * 2 + 11) * 126, seededNoise(i * 2 + 12) * 254, 2, 2);
    }
    ctx.fillRect(0, 126, 128, 2);
    ctx.fillRect(0, 254, 128, 2);
  }
  return configureSurfaceTexture(new THREE.CanvasTexture(canvas), anisotropy, THREE.SRGBColorSpace);
}

function createRunoffTexture(biome: TrackBiome, anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const isStreet = biome === 'night-marina';
    const isDesert = biome === 'desert';
    ctx.fillStyle = isStreet ? '#262932' : isDesert ? '#4c3c2a' : '#303332';
    ctx.fillRect(0, 0, 256, 256);

    for (let i = 0; i < 4200; i++) {
      const x = seededNoise(i * 3 + 31) * 254;
      const y = seededNoise(i * 3 + 32) * 254;
      if (isStreet) {
        const v = 32 + Math.floor(seededNoise(i * 3 + 33) * 18);
        ctx.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
      } else if (isDesert) {
        const v = 64 + Math.floor(seededNoise(i * 3 + 33) * 22);
        ctx.fillStyle = `rgb(${v + 12},${v},${v - 16})`;
      } else {
        const v = 42 + Math.floor(seededNoise(i * 3 + 33) * 20);
        ctx.fillStyle = `rgb(${v},${v + 3},${v})`;
      }
      ctx.fillRect(x, y, 2, 2);
    }
  }
  return configureSurfaceTexture(new THREE.CanvasTexture(canvas), anisotropy, THREE.SRGBColorSpace);
}

function createSolarHaloTexture(timeOfDay: TimeOfDay): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 8, 128, 128, 126);
    if (timeOfDay === 'Evening') {
      grad.addColorStop(0, 'rgba(255, 250, 220, 1)');
      grad.addColorStop(0.18, 'rgba(255, 205, 110, 0.92)');
      grad.addColorStop(0.45, 'rgba(255, 125, 65, 0.42)');
      grad.addColorStop(1, 'rgba(255, 100, 50, 0)');
    } else if (timeOfDay === 'Morning') {
      grad.addColorStop(0, 'rgba(255, 250, 235, 0.98)');
      grad.addColorStop(0.22, 'rgba(255, 225, 180, 0.55)');
      grad.addColorStop(1, 'rgba(255, 225, 180, 0)');
    } else {
      grad.addColorStop(0, 'rgba(255, 255, 250, 0.95)');
      grad.addColorStop(0.25, 'rgba(235, 245, 255, 0.35)');
      grad.addColorStop(1, 'rgba(235, 245, 255, 0)');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }
  return new THREE.CanvasTexture(canvas);
}

function createBrakingSignTexture(distance: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = '#e10600';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 118, 118);
    ctx.fillStyle = '#090a0c';
    ctx.font = 'bold 54px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(distance, 64, 66);
  }
  return new THREE.CanvasTexture(canvas);
}

function createBannerTexture(text: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#111318';
    ctx.fillRect(0, 0, 512, 96);
    ctx.fillStyle = '#e10600';
    ctx.fillRect(0, 0, 512, 12);
    ctx.fillRect(0, 84, 512, 12);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 42px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 256, 50);
  }
  return new THREE.CanvasTexture(canvas);
}

function weldSeamNormals(geo: THREE.BufferGeometry, rowVerts: number, rowCount: number) {
  const normalAttr = geo.getAttribute('normal') as THREE.BufferAttribute;
  const n0 = new THREE.Vector3();
  const n1 = new THREE.Vector3();
  for (let k = 0; k < rowVerts; k++) {
    const i0 = k;
    const i1 = rowCount * rowVerts + k;
    n0.fromBufferAttribute(normalAttr, i0);
    n1.fromBufferAttribute(normalAttr, i1);
    n0.add(n1).normalize();
    normalAttr.setXYZ(i0, n0.x, n0.y, n0.z);
    normalAttr.setXYZ(i1, n0.x, n0.y, n0.z);
  }
  normalAttr.needsUpdate = true;
}

function createRibbonGeometry(
  samples: THREE.Vector3[],
  normals: THREE.Vector3[],
  binormals: THREE.Vector3[],
  arcLengths: number[],
  totalLength: number,
  innerOffset: number,
  outerOffset: number,
  innerY: number,
  outerY: number,
  uvRepeatY: number,
  groundClampY?: number | ((x: number, z: number) => number),
  uRepeatX = 1,
  macroRepeatY = 0,
  edgeVertexColors?: [THREE.Color, THREE.Color]
): THREE.BufferGeometry {
  const count = samples.length;
  const shareStartFinish = uvRepeatY <= 0;
  const rowCount = shareStartFinish ? count : count + 1;
  const positions = new Float32Array(rowCount * 2 * 3);
  const uvs = new Float32Array(rowCount * 2 * 2);
  const macroUvs = macroRepeatY > 0 ? new Float32Array(rowCount * 2 * 2) : null;
  const colors = edgeVertexColors ? new Float32Array(rowCount * 2 * 3) : null;
  const indices: number[] = [];
  const flipWinding = outerOffset < innerOffset;
  const pInner = new THREE.Vector3();
  const pOuter = new THREE.Vector3();

  for (let i = 0; i < rowCount; i++) {
    const idx = i % count;
    const p = samples[idx];
    const n = normals[idx];
    const b = binormals[idx];

    pInner.copy(p).addScaledVector(b, innerOffset).addScaledVector(n, innerY);
    pOuter.copy(p).addScaledVector(b, outerOffset);
    if (groundClampY !== undefined) {
      pOuter.y = typeof groundClampY === 'function' ? groundClampY(pOuter.x, pOuter.z) : groundClampY;
    } else {
      pOuter.addScaledVector(n, outerY);
    }

    const pBase = i * 6;
    positions[pBase] = pInner.x;
    positions[pBase + 1] = pInner.y;
    positions[pBase + 2] = pInner.z;
    positions[pBase + 3] = pOuter.x;
    positions[pBase + 4] = pOuter.y;
    positions[pBase + 5] = pOuter.z;

    const s = i === count ? totalLength : arcLengths[idx];
    const v = uvRepeatY > 0 ? (s / totalLength) * uvRepeatY : 0;
    const uBase = i * 4;
    uvs[uBase] = 0;
    uvs[uBase + 1] = v;
    uvs[uBase + 2] = uRepeatX;
    uvs[uBase + 3] = v;

    if (macroUvs) {
      const mv = (s / totalLength) * macroRepeatY;
      macroUvs[uBase] = 0;
      macroUvs[uBase + 1] = mv;
      macroUvs[uBase + 2] = 1;
      macroUvs[uBase + 3] = mv;
    }

    if (colors && edgeVertexColors) {
      const [cIn, cOut] = edgeVertexColors;
      colors[pBase] = cIn.r;
      colors[pBase + 1] = cIn.g;
      colors[pBase + 2] = cIn.b;
      colors[pBase + 3] = cOut.r;
      colors[pBase + 4] = cOut.g;
      colors[pBase + 5] = cOut.b;
    }
  }

  for (let i = 0; i < count; i++) {
    const nextRow = shareStartFinish ? (i + 1) % count : i + 1;
    const a = i * 2;
    const b = a + 1;
    const c = nextRow * 2;
    const d = c + 1;
    // Ensure triangle normal ALWAYS aligns with +normal regardless of left/right offset direction
    if (flipWinding) {
      indices.push(a, c, b);
      indices.push(b, c, d);
    } else {
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  if (macroUvs) {
    geo.setAttribute('aMacroUv', new THREE.BufferAttribute(macroUvs, 2));
  }
  if (colors) {
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  geo.setIndex(indices);
  geo.computeVertexNormals();
  if (!shareStartFinish) {
    weldSeamNormals(geo, 2, count);
  }
  return geo;
}

function createSegmentedWallGeometry(
  samples: THREE.Vector3[],
  normals: THREE.Vector3[],
  binormals: THREE.Vector3[],
  arcLengths: number[],
  totalLength: number,
  activeMask: Uint8Array,
  sideSign: 1 | -1,
  innerOffsets: Float32Array,
  thickness: number,
  yBottom: number,
  yTop: number,
  uvRepeatY: number
): THREE.BufferGeometry {
  const count = samples.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const pA0 = new THREE.Vector3();
  const pA1 = new THREE.Vector3();
  const pB1 = new THREE.Vector3();
  const pB0 = new THREE.Vector3();
  const qA0 = new THREE.Vector3();
  const qA1 = new THREE.Vector3();
  const qB1 = new THREE.Vector3();
  const qB0 = new THREE.Vector3();

  const pushPt = (v: THREE.Vector3, u: number, vCoord: number) => {
    positions.push(v.x, v.y, v.z);
    uvs.push(u, vCoord);
  };

  for (let i = 0; i < count; i++) {
    const next = (i + 1) % count;
    if (!activeMask[i] || !activeMask[next]) continue;

    const p0 = samples[i];
    const n0 = normals[i];
    const b0 = binormals[i];
    const p1 = samples[next];
    const n1 = normals[next];
    const b1 = binormals[next];

    const in0 = sideSign * innerOffsets[i];
    const out0 = sideSign * (innerOffsets[i] + thickness);
    const in1 = sideSign * innerOffsets[next];
    const out1 = sideSign * (innerOffsets[next] + thickness);

    const min0 = Math.min(in0, out0);
    const max0 = Math.max(in0, out0);
    const min1 = Math.min(in1, out1);
    const max1 = Math.max(in1, out1);

    pA0.copy(p0).addScaledVector(b0, min0).addScaledVector(n0, yBottom);
    pA1.copy(p0).addScaledVector(b0, min0).addScaledVector(n0, yTop);
    pB1.copy(p0).addScaledVector(b0, max0).addScaledVector(n0, yTop);
    pB0.copy(p0).addScaledVector(b0, max0).addScaledVector(n0, yBottom);

    qA0.copy(p1).addScaledVector(b1, min1).addScaledVector(n1, yBottom);
    qA1.copy(p1).addScaledVector(b1, min1).addScaledVector(n1, yTop);
    qB1.copy(p1).addScaledVector(b1, max1).addScaledVector(n1, yTop);
    qB0.copy(p1).addScaledVector(b1, max1).addScaledVector(n1, yBottom);

    const u0 = (arcLengths[i] / totalLength) * uvRepeatY;
    const s1 = next === 0 ? totalLength : arcLengths[next];
    const u1 = (s1 / totalLength) * uvRepeatY;

    const baseIdx = positions.length / 3;
    pushPt(pA0, u0, 0);
    pushPt(pA1, u0, 1);
    pushPt(pB1, u0, 1);
    pushPt(pB0, u0, 0);
    pushPt(qA0, u1, 0);
    pushPt(qA1, u1, 1);
    pushPt(qB1, u1, 1);
    pushPt(qB0, u1, 0);

    for (let k = 0; k < 3; k++) {
      const a = baseIdx + k;
      const bVert = baseIdx + k + 1;
      const c = baseIdx + 4 + k;
      const d = baseIdx + 4 + k + 1;
      indices.push(a, bVert, c);
      indices.push(bVert, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export interface TrackBuildOptions {
  isMobile?: boolean;
  quality?: GraphicsQuality;
  weather?: LegacyWeatherFlag;
}

export function buildCircuitTrack(
  track: CircuitTrack,
  showRacingLine: boolean,
  maxAnisotropy = 16,
  timeOfDay: TimeOfDay = 'Evening',
  showPitBox = false,
  options?: TrackBuildOptions
): BuiltTrack {
  const group = new THREE.Group();
  const isMobile = Boolean(options?.isMobile);
  const quality: GraphicsQuality = options?.quality ?? (isMobile ? 'Low' : 'Medium');
  const weather: LegacyWeatherFlag = options?.weather ?? 'dry';
  const ultraMonza = isMonzaUltra(track.id, quality);
  const anisotropy = clampAnisotropy(maxAnisotropy, isMobile, quality);

  // Scale raw 2D closed centripetal Catmull-Rom spline strictly to real-world length (lengthKm * 1000 m)
  const rawPts = track.waypoints.map((wp) => new THREE.Vector3(wp.x, 0, wp.z));
  const rawCurve = new THREE.CatmullRomCurve3(rawPts, true, 'centripetal', 0.5);
  rawCurve.arcLengthDivisions = 2400;
  const rawLength = rawCurve.getLength() || 1;
  const targetMeters = track.lengthKm * 1000;
  const xzScale = targetMeters / rawLength;
  const yScale = 1.6;

  const points = track.waypoints.map(
    (wp) => new THREE.Vector3(wp.x * xzScale, (wp.y ?? 0) * yScale, wp.z * xzScale)
  );
  const curve = new THREE.CatmullRomCurve3(points, true, 'centripetal', 0.5);
  curve.arcLengthDivisions = Math.max(2800, Math.round(track.lengthKm * 700));
  const curveLength = curve.getLength();

  // Resample uniformly by arc length (~1 sample every 1.75 m) for crisp corners
  const sampleCount = Math.max(1200, Math.round(curveLength / 1.75));
  const spacedPoints = curve.getSpacedPoints(sampleCount);
  const samples: THREE.Vector3[] = spacedPoints.slice(0, sampleCount);

  // Taper start/finish elevation smoothly (C2 cosine blend) then circularly low-pass filter Y
  const flatHalfSpan = Math.max(18, Math.round((85 / curveLength) * sampleCount));
  for (let i = 0; i < sampleCount; i++) {
    const distFromStart = Math.min(i, sampleCount - i);
    if (distFromStart < flatHalfSpan) {
      const weight = 0.5 - 0.5 * Math.cos((distFromStart / flatHalfSpan) * Math.PI);
      samples[i].y *= weight;
    }
  }
  for (let pass = 0; pass < 12; pass++) {
    const prevY = samples.map((s) => s.y);
    for (let i = 0; i < sampleCount; i++) {
      const yPrev = prevY[(i - 1 + sampleCount) % sampleCount];
      const yCur = prevY[i];
      const yNext = prevY[(i + 1) % sampleCount];
      samples[i].y = yPrev * 0.25 + yCur * 0.5 + yNext * 0.25;
    }
  }

  // Exact cumulative arc lengths along smoothed closed loop
  const arcLengths: number[] = new Array(sampleCount + 1);
  arcLengths[0] = 0;
  for (let i = 1; i <= sampleCount; i++) {
    const prev = samples[i - 1];
    const next = samples[i % sampleCount];
    arcLengths[i] = arcLengths[i - 1] + prev.distanceTo(next);
  }
  const totalLength = arcLengths[sampleCount] || curveLength;

  // Unit tangents across central differences
  const tangents: THREE.Vector3[] = new Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    const pPrev = samples[(i - 1 + sampleCount) % sampleCount];
    const pNext = samples[(i + 1) % sampleCount];
    tangents[i] = new THREE.Vector3().subVectors(pNext, pPrev).normalize();
  }

  // Parallel transport frames around closed loop with global twist distribution so end === start
  const worldUp = new THREE.Vector3(0, 1, 0);
  const transportedNormals: THREE.Vector3[] = new Array(sampleCount + 1);
  const n0 = worldUp.clone().addScaledVector(tangents[0], -worldUp.dot(tangents[0]));
  if (n0.lengthSq() < 1e-6) n0.set(0, 1, 0);
  transportedNormals[0] = n0.normalize();

  const stepQuat = new THREE.Quaternion();
  for (let i = 0; i < sampleCount; i++) {
    const tCurr = tangents[i];
    const tNext = tangents[(i + 1) % sampleCount];
    stepQuat.setFromUnitVectors(tCurr, tNext);
    const nextN = transportedNormals[i].clone().applyQuaternion(stepQuat);
    nextN.addScaledVector(tNext, -nextN.dot(tNext)).normalize();
    transportedNormals[i + 1] = nextN;
  }

  const twistCross = new THREE.Vector3().crossVectors(
    transportedNormals[0],
    transportedNormals[sampleCount]
  );
  const twistAngle = Math.atan2(
    twistCross.dot(tangents[0]),
    THREE.MathUtils.clamp(transportedNormals[0].dot(transportedNormals[sampleCount]), -1, 1)
  );
  const twistQuat = new THREE.Quaternion();
  for (let i = 0; i < sampleCount; i++) {
    twistQuat.setFromAxisAngle(tangents[i], -twistAngle * (i / sampleCount));
    transportedNormals[i].applyQuaternion(twistQuat).normalize();
  }

  // Compute & circularly smooth gentle curvature-based banking (clamped to ~3 deg, flat across grid)
  const bankAngles: number[] = new Array(sampleCount).fill(0);
  const curvSpan = Math.max(4, Math.round((16 / totalLength) * sampleCount));
  const MAX_BANK_RAD = 0.052;
  for (let i = 0; i < sampleCount; i++) {
    const distFromStart = Math.min(i, sampleCount - i);
    const gridTaper =
      distFromStart < flatHalfSpan
        ? 0.5 - 0.5 * Math.cos((distFromStart / flatHalfSpan) * Math.PI)
        : 1;
    const tPrev = tangents[(i - curvSpan + sampleCount) % sampleCount];
    const tNext = tangents[(i + curvSpan) % sampleCount];
    const signedTurn = tPrev.x * tNext.z - tPrev.z * tNext.x;
    bankAngles[i] = THREE.MathUtils.clamp(-signedTurn * 0.14 * gridTaper, -MAX_BANK_RAD, MAX_BANK_RAD);
  }
  for (let pass = 0; pass < 10; pass++) {
    const prevB = bankAngles.slice();
    for (let i = 0; i < sampleCount; i++) {
      bankAngles[i] =
        prevB[(i - 1 + sampleCount) % sampleCount] * 0.25 +
        prevB[i] * 0.5 +
        prevB[(i + 1) % sampleCount] * 0.25;
    }
  }

  // Final orthonormal surface frames: (tangent, normal, binormal [right])
  const normals: THREE.Vector3[] = new Array(sampleCount);
  const binormals: THREE.Vector3[] = new Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    const t = tangents[i];
    const baseN = transportedNormals[i];
    const baseRight = new THREE.Vector3().crossVectors(t, baseN).normalize();
    const phi = bankAngles[i];
    const cosPhi = Math.cos(phi);
    const sinPhi = Math.sin(phi);
    normals[i] = baseN.clone().multiplyScalar(cosPhi).addScaledVector(baseRight, -sinPhi).normalize();
    binormals[i] = baseRight.clone().multiplyScalar(cosPhi).addScaledVector(baseN, sinPhi).normalize();
  }

  let minSampleY = Infinity;
  samples.forEach((p) => {
    if (p.y < minSampleY) minSampleY = p.y;
  });
  const groundY = Math.min(-0.35, minSampleY - 0.55);

  const sampleAtArcLength = (s: number): TrackFrameSample => {
    let wrapped = s % totalLength;
    if (wrapped < 0) wrapped += totalLength;

    let lo = 0;
    let hi = sampleCount - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (arcLengths[mid] <= wrapped) lo = mid;
      else hi = mid - 1;
    }
    const i0 = lo;
    const i1 = (i0 + 1) % sampleCount;
    const segLen = Math.max(1e-5, arcLengths[i0 + 1] - arcLengths[i0]);
    const alpha = THREE.MathUtils.clamp((wrapped - arcLengths[i0]) / segLen, 0, 1);

    return {
      point: samples[i0].clone().lerp(samples[i1], alpha),
      tangent: tangents[i0].clone().lerp(tangents[i1], alpha).normalize(),
      normal: normals[i0].clone().lerp(normals[i1], alpha).normalize(),
      binormal: binormals[i0].clone().lerp(binormals[i1], alpha).normalize(),
      bankAngle: THREE.MathUtils.lerp(bankAngles[i0], bankAngles[i1], alpha),
      arcLength: wrapped,
    };
  };

  // Dynamic circuit center & bounding radius for environment placement
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  samples.forEach((p) => {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  });
  const trackCenterX = (minX + maxX) / 2;
  const trackCenterZ = (minZ + maxZ) / 2;
  let maxRadius = 0;
  samples.forEach((p) => {
    const r = Math.hypot(p.x - trackCenterX, p.z - trackCenterZ);
    if (r > maxRadius) maxRadius = r;
  });

  const halfWidth = track.trackWidth / 2;
  const up = new THREE.Vector3(0, 1, 0);

  // Fast 60m spatial hash lookup so terrain smoothly conforms to road shoulders without poking through
  const cellSize = 60;
  const sampleGrid = new Map<string, number[]>();
  for (let i = 0; i < sampleCount; i++) {
    const cx = Math.floor(samples[i].x / cellSize);
    const cz = Math.floor(samples[i].z / cellSize);
    const k = `${cx},${cz}`;
    let bucket = sampleGrid.get(k);
    if (!bucket) {
      bucket = [];
      sampleGrid.set(k, bucket);
    }
    bucket.push(i);
  }
  const nearestRoadInfo = (wx: number, wz: number): { dist: number; y: number } => {
    const cx = Math.floor(wx / cellSize);
    const cz = Math.floor(wz / cellSize);
    let bestDistSq = Infinity;
    let bestY = groundY;
    for (let dxCell = -2; dxCell <= 2; dxCell++) {
      for (let dzCell = -2; dzCell <= 2; dzCell++) {
        const bucket = sampleGrid.get(`${cx + dxCell},${cz + dzCell}`);
        if (!bucket) continue;
        for (let bi = 0; bi < bucket.length; bi++) {
          const sp = samples[bucket[bi]];
          const dx = wx - sp.x;
          const dz = wz - sp.z;
          const dSq = dx * dx + dz * dz;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestY = sp.y;
          }
        }
      }
    }
    return { dist: Math.sqrt(bestDistSq), y: bestY };
  };

  const isAlpineBiome = track.biome === 'alpine';
  const sculptedSpan = Math.max(3500, maxRadius * 3.05);
  const alpineRimSpan = sculptedSpan * 0.44;
  const parklandElevation = (wx: number, wz: number): number => {
    const hillAmp = isAlpineBiome ? 2.6 : 0.8;
    const h =
      Math.sin(wx * 0.0042 + wz * 0.0028) * Math.cos(wz * 0.0036 - wx * 0.0019) * hillAmp +
      Math.sin(wx * 0.0095 - wz * 0.008) * (hillAmp * 0.35);
    const distCenter = Math.hypot(wx - trackCenterX, wz - trackCenterZ);
    const rimT = THREE.MathUtils.clamp(
      (distCenter - maxRadius * 1.04) / Math.max(200, alpineRimSpan - maxRadius * 1.04),
      0,
      1
    );
    const rimRise = isAlpineBiome ? 10.5 * (rimT * rimT * (3 - 2 * rimT)) : 0;
    const dampAmp = 1 - rimT * 0.92;
    return groundY + Math.max(-0.2, (h * 0.5 + hillAmp * 0.38) * dampAmp) + rimRise;
  };

  const getTerrainY = (wx: number, wz: number): number => {
    const nr = nearestRoadInfo(wx, wz);
    const clearDist = halfWidth + 14.0;
    const blendOuter = halfWidth + 60.0;
    if (nr.dist <= clearDist) {
      return nr.y - 0.18;
    }
    const baseFieldY = parklandElevation(wx, wz);
    if (nr.dist >= blendOuter) {
      return baseFieldY;
    }
    const t = THREE.MathUtils.clamp((nr.dist - clearDist) / (blendOuter - clearDist), 0, 1);
    const smooth = t * t * (3 - 2 * t);
    return THREE.MathUtils.lerp(nr.y - 0.18, baseFieldY, smooth);
  };

  // Atmospheric Gradient Sky Dome (per track & time of day, wet-aware) + Radiant Sun Disc & Corona
  const skyTex = getGradientSkyTexture(track.id, track.biome, timeOfDay, weather, quality);
  const skyRadius = Math.max(6400, maxRadius * 5.2);
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(skyRadius, 32, 20),
    new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false })
  );
  skyDome.position.set(trackCenterX, 0, trackCenterZ);
  group.add(skyDome);

  const haloTex = createSolarHaloTexture(timeOfDay);
  const sunHalo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: haloTex,
      transparent: true,
      opacity: weather === 'wet' ? 0.22 : 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    })
  );
  const sunDist = Math.max(2400, maxRadius * 2.4);
  if (timeOfDay === 'Evening') {
    sunHalo.position.set(trackCenterX - sunDist * 0.78, sunDist * 0.14, trackCenterZ - sunDist * 0.56);
    sunHalo.scale.set(960, 960, 1);
  } else if (timeOfDay === 'Morning') {
    sunHalo.position.set(trackCenterX + sunDist * 0.72, sunDist * 0.24, trackCenterZ - sunDist * 0.45);
    sunHalo.scale.set(680, 680, 1);
  } else {
    sunHalo.position.set(trackCenterX + sunDist * 0.35, sunDist * 0.72, trackCenterZ + sunDist * 0.28);
    sunHalo.scale.set(560, 560, 1);
  }
  group.add(sunHalo);

  const usePbrSurface = quality !== 'Low';
  const pbrTier: 'high' | 'med' = quality === 'High' || quality === 'Ultra' ? 'high' : 'med';

  // Sculpted Parkland Terrain Grid (meets road shoulders smoothly without floating or piercing asphalt) + Outer Ring 4 Foothill Mesh
  const terrainTex = getGrassDetailTexture(track.biome, quality, anisotropy);
  const ultraGrassGroundPbr = usePbrSurface
    ? getUltraPbrSet(
        'Grass001',
        Math.round(sculptedSpan / 18),
        Math.round(sculptedSpan / 18),
        anisotropy,
        pbrTier
      )
    : null;
  terrainTex.repeat.set(Math.round(sculptedSpan / 34), Math.round(sculptedSpan / 34));
  const terrainSegs =
    quality === 'Low' ? 64 : quality === 'Ultra' ? 120 : quality === 'High' ? 104 : 84;
  const groundGeo = new THREE.PlaneGeometry(sculptedSpan, sculptedSpan, terrainSegs, terrainSegs);
  groundGeo.rotateX(-Math.PI / 2);
  {
    const posAttr = groundGeo.getAttribute('position') as THREE.BufferAttribute;
    const vColors = new Float32Array(posAttr.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < posAttr.count; i++) {
      const lx = posAttr.getX(i);
      const lz = posAttr.getZ(i);
      const wx = lx + trackCenterX;
      const wz = lz + trackCenterZ;
      const nr = nearestRoadInfo(wx, wz);
      const ty = getTerrainY(wx, wz);
      posAttr.setY(i, ty);
      const shoulderFactor = THREE.MathUtils.clamp(
        1 - (nr.dist - (halfWidth + 4.5)) / 36.0,
        0,
        1
      );
      const meadowPatch =
        0.96 +
        0.045 * Math.sin(wx * 0.017 + wz * 0.011) +
        0.025 * Math.cos(wx * 0.031 - wz * 0.025);
      const shade = THREE.MathUtils.lerp(meadowPatch, 0.92, shoulderFactor * 0.35);
      c.setRGB(shade * 0.96, shade * 1.02, shade * 0.93);
      vColors[i * 3] = c.r;
      vColors[i * 3 + 1] = c.g;
      vColors[i * 3 + 2] = c.b;
    }

    // Clamp any terrain triangle bridging over a lower road section so grass can never poke through asphalt
    const groundIndex = groundGeo.getIndex();
    if (groundIndex) {
      const triCheckDist = halfWidth + 18.0;
      for (let pass = 0; pass < 2; pass++) {
        for (let t = 0; t < groundIndex.count; t += 3) {
          const i0 = groundIndex.getX(t);
          const i1 = groundIndex.getX(t + 1);
          const i2 = groundIndex.getX(t + 2);
          const x0 = posAttr.getX(i0) + trackCenterX;
          const z0 = posAttr.getZ(i0) + trackCenterZ;
          const x1 = posAttr.getX(i1) + trackCenterX;
          const z1 = posAttr.getZ(i1) + trackCenterZ;
          const x2 = posAttr.getX(i2) + trackCenterX;
          const z2 = posAttr.getZ(i2) + trackCenterZ;
          const probes: Array<[number, number]> = [
            [(x0 + x1 + x2) / 3, (z0 + z1 + z2) / 3],
            [(x0 + x1) * 0.5, (z0 + z1) * 0.5],
            [(x1 + x2) * 0.5, (z1 + z2) * 0.5],
            [(x2 + x0) * 0.5, (z2 + z0) * 0.5],
          ];
          for (let pIdx = 0; pIdx < probes.length; pIdx++) {
            const nrP = nearestRoadInfo(probes[pIdx][0], probes[pIdx][1]);
            if (nrP.dist < triCheckDist) {
              const capY = nrP.y - 0.18;
              if (posAttr.getY(i0) > capY) posAttr.setY(i0, capY);
              if (posAttr.getY(i1) > capY) posAttr.setY(i1, capY);
              if (posAttr.getY(i2) > capY) posAttr.setY(i2, capY);
            }
          }
        }
      }
    }

    groundGeo.setAttribute('color', new THREE.BufferAttribute(vColors, 3));
    groundGeo.computeVertexNormals();
  }
  const groundMat = new THREE.MeshStandardMaterial({
    map: ultraGrassGroundPbr ? ultraGrassGroundPbr.map : terrainTex,
    normalMap: ultraGrassGroundPbr ? ultraGrassGroundPbr.normalMap : null,
    normalScale: new THREE.Vector2(0.24, 0.24),
    roughnessMap: null,
    color: ultraGrassGroundPbr
      ? weather === 'wet'
        ? 0x526e42
        : 0x648848
      : weather === 'wet'
        ? 0x92a88a
        : 0xd4e2cc,
    roughness: weather === 'wet' ? 0.92 : 0.98,
    metalness: 0.0,
    envMapIntensity: 0.1,
    vertexColors: true,
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 2,
  });
  if (usePbrSurface && ultraGrassGroundPbr) {
    bindUltraPbrKtx2(groundMat, ultraGrassGroundPbr, { aoIntensity: 0.55 });
    applyUltraAntiTileShader(groundMat, { macroVariation: 0.08, secondaryScale: 0.43 });
  }
  const cloudShadowUniform = { value: null as THREE.Texture | null };
  const cloudOffsetUniform = { value: new THREE.Vector2(0, 0) };
  const setCloudShadow = (tex: THREE.Texture, offset: THREE.Vector2) => {
    cloudShadowUniform.value = tex;
    cloudOffsetUniform.value.copy(offset);
  };
  const prevGroundCompile = groundMat.onBeforeCompile;
  groundMat.onBeforeCompile = (shader, rendererRef) => {
    prevGroundCompile?.(shader, rendererRef);
    shader.uniforms.uCloudShadowMap = cloudShadowUniform;
    shader.uniforms.uCloudShadowOffset = cloudOffsetUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vCloudWorldXZ;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvCloudWorldXZ = (modelMatrix * vec4(transformed, 1.0)).xz * 0.0011;'
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform sampler2D uCloudShadowMap;\nuniform vec2 uCloudShadowOffset;\nvarying vec2 vCloudWorldXZ;'
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float cShad = texture2D(uCloudShadowMap, vCloudWorldXZ + uCloudShadowOffset).r;
        diffuseColor.rgb *= mix(0.76, 1.0, cShad);`
      );
  };
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.position.set(trackCenterX, 0, trackCenterZ);
  ground.receiveShadow = true;
  group.add(ground);

  const isHighOrUltra = quality === 'High' || quality === 'Ultra';
  const nearCamUniform = { value: new THREE.Vector3(trackCenterX, groundY, trackCenterZ) };
  const asphaltHeightMap = isHighOrUltra ? getSurfaceHeightMap('asphalt', quality, anisotropy) : null;
  const terrainHeightKind =
    track.biome === 'desert'
      ? 'sand'
      : track.biome === 'coastal' || track.biome === 'night-marina'
        ? 'cobbles'
        : 'grass';
  const terrainHeightMap = isHighOrUltra ? getSurfaceHeightMap(terrainHeightKind, quality, anisotropy) : null;

  // Camera-following high-density near-terrain clipmap tile (120m span, High/Ultra only)
  // Uses downward skirts on borders and clamps strictly below road shoulders so zero cracks/z-fighting occur.
  let nearTerrainTile: THREE.Mesh | null = null;
  let nearTilePosAttr: THREE.BufferAttribute | null = null;
  let lastTileSnapX = Infinity;
  let lastTileSnapZ = Infinity;
  if (isHighOrUltra) {
    const tileSpan = 120;
    const tileSegs = 80;
    const tileGeo = new THREE.PlaneGeometry(tileSpan, tileSpan, tileSegs, tileSegs);
    tileGeo.rotateX(-Math.PI / 2);
    nearTilePosAttr = tileGeo.getAttribute('position') as THREE.BufferAttribute;
    const tileMat = new THREE.MeshStandardMaterial({
      map: ultraGrassGroundPbr ? ultraGrassGroundPbr.map : terrainTex,
      normalMap: ultraGrassGroundPbr ? ultraGrassGroundPbr.normalMap : null,
      normalScale: new THREE.Vector2(0.32, 0.32),
      displacementMap: terrainHeightMap,
      displacementScale: track.biome === 'desert' ? 0.32 : 0.16,
      displacementBias: -0.08,
      color: track.biome === 'desert' ? 0xc2a274 : weather === 'wet' ? 0x526e42 : 0x648848,
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: 0.1,
      polygonOffset: true,
      polygonOffsetFactor: 3,
      polygonOffsetUnits: 3,
    });
    nearTerrainTile = new THREE.Mesh(tileGeo, tileMat);
    nearTerrainTile.receiveShadow = true;
    nearTerrainTile.frustumCulled = false;
    group.add(nearTerrainTile);
  }

  // Pooled rolling gravel & sand tyre-track decals (zero allocations in frame loop)
  const MAX_TYRE_TRACKS = 96;
  const trackGeo = new THREE.PlaneGeometry(0.42, 1.8);
  trackGeo.rotateX(-Math.PI / 2);
  const trackMat = new THREE.MeshBasicMaterial({
    color: track.biome === 'desert' ? 0x6e5432 : 0x3b3630,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const tyreTracksInst = new THREE.InstancedMesh(trackGeo, trackMat, MAX_TYRE_TRACKS);
  const _trackDummy = new THREE.Object3D();
  _trackDummy.position.set(0, -500, 0);
  _trackDummy.scale.setScalar(0.001);
  _trackDummy.updateMatrix();
  for (let i = 0; i < MAX_TYRE_TRACKS; i++) {
    tyreTracksInst.setMatrixAt(i, _trackDummy.matrix);
  }
  tyreTracksInst.instanceMatrix.needsUpdate = true;
  tyreTracksInst.frustumCulled = false;
  group.add(tyreTracksInst);
  let nextTrackSlot = 0;

  const updateGroundDisplacement = (camPos: THREE.Vector3) => {
    nearCamUniform.value.copy(camPos);
    if (!nearTerrainTile || !nearTilePosAttr) return;
    const snapStep = 2.5;
    const sx = Math.round(camPos.x / snapStep) * snapStep;
    const sz = Math.round(camPos.z / snapStep) * snapStep;
    if (sx === lastTileSnapX && sz === lastTileSnapZ) return;
    lastTileSnapX = sx;
    lastTileSnapZ = sz;
    nearTerrainTile.position.set(sx, 0, sz);

    const tileHalf = 60;
    for (let i = 0; i < nearTilePosAttr.count; i++) {
      const lx = nearTilePosAttr.getX(i);
      const lz = nearTilePosAttr.getZ(i);
      const wx = sx + lx;
      const wz = sz + lz;
      const nr = nearestRoadInfo(wx, wz);
      const distFromCam = Math.hypot(lx, lz);
      let y = getTerrainY(wx, wz);
      if (nr.dist < halfWidth + 6.5) {
        y = Math.min(y, nr.y - 0.16);
      }
      if (Math.abs(lx) > tileHalf - 1.6 || Math.abs(lz) > tileHalf - 1.6 || distFromCam > 62) {
        y -= 0.45;
      }
      nearTilePosAttr.setY(i, y);
    }
    nearTilePosAttr.needsUpdate = true;
    nearTerrainTile.geometry.computeVertexNormals();
  };

  const stampTyreTrack = (
    wx: number,
    wy: number,
    wz: number,
    yaw: number,
    surface: TrackSurfaceType
  ) => {
    if (surface !== 'gravel' && !(track.biome === 'desert' && surface === 'runoff')) return;
    _trackDummy.position.set(wx, wy + 0.03, wz);
    _trackDummy.rotation.set(0, yaw, 0);
    _trackDummy.scale.setScalar(1);
    _trackDummy.updateMatrix();
    tyreTracksInst.setMatrixAt(nextTrackSlot, _trackDummy.matrix);
    tyreTracksInst.instanceMatrix.needsUpdate = true;
    nextTrackSlot = (nextTrackSlot + 1) % MAX_TYRE_TRACKS;
  };

  // Sculpted 3D Ring-4 Outer Valley & Rolling Foothills (1,540 m -> 5,600 m radius, zero flat map edge!)
  const skirtInnerR = sculptedSpan * 0.435;
  const skirtOuterR = isAlpineBiome ? Math.max(5400, skyRadius * 0.93) : skyRadius * 0.96;
  const horizonSkirtGeo = new THREE.RingGeometry(
    skirtInnerR,
    skirtOuterR,
    isAlpineBiome ? 84 : 48,
    isAlpineBiome ? 16 : 2
  );
  horizonSkirtGeo.rotateX(-Math.PI / 2);
  if (isAlpineBiome) {
    const hPos = horizonSkirtGeo.getAttribute('position') as THREE.BufferAttribute;
    const hCol = new Float32Array(hPos.count * 3);
    const colTmp = new THREE.Color();
    for (let i = 0; i < hPos.count; i++) {
      const lx = hPos.getX(i);
      const lz = hPos.getZ(i);
      const wx = lx + trackCenterX;
      const wz = lz + trackCenterZ;
      const r = Math.hypot(lx, lz);
      const t = THREE.MathUtils.clamp((r - skirtInnerR) / Math.max(1, skirtOuterR - skirtInnerR), 0, 1);
      const seamY = groundY + 10.5;
      if (t <= 0.02) {
        hPos.setY(i, seamY - 0.1);
        colTmp.setHex(weather === 'wet' ? 0x1e2c25 : 0x3b5930);
      } else {
        const ang = Math.atan2(lz, lx);
        // Stronger Lombardy foothills to North (-Z), gentle Brianza hills East/West, warm valley plain South (+Z)
        const northBias = THREE.MathUtils.clamp(-Math.sin(ang) * 0.65 + 0.45, 0.1, 1.0);
        const ridgeNoise =
          0.55 +
          0.25 * Math.sin(ang * 5.0 + t * 4.2) +
          0.2 * Math.cos(ang * 11.0 - t * 6.5);
        const foothillY =
          seamY +
          Math.pow(t, 1.25) * (24 + northBias * 115) * ridgeNoise +
          Math.sin(wx * 0.0022 + wz * 0.0018) * 14 * t;
        hPos.setY(i, foothillY);
        if (t < 0.45) {
          colTmp
            .setHex(weather === 'wet' ? 0x1e2c25 : 0x38542e)
            .lerp(new THREE.Color(weather === 'wet' ? 0x26352e : 0x2c4727), t / 0.45);
        } else {
          colTmp
            .setHex(weather === 'wet' ? 0x26352e : 0x2c4727)
            .lerp(new THREE.Color(weather === 'wet' ? 0x33404e : 0x455650), (t - 0.45) / 0.55);
        }
      }
      hCol[i * 3] = colTmp.r;
      hCol[i * 3 + 1] = colTmp.g;
      hCol[i * 3 + 2] = colTmp.b;
    }
    horizonSkirtGeo.setAttribute('color', new THREE.BufferAttribute(hCol, 3));
    horizonSkirtGeo.computeVertexNormals();
  }
  const horizonSkirtMat = new THREE.MeshStandardMaterial({
    color: isAlpineBiome
      ? 0xffffff
      : weather === 'wet'
        ? 0x1c2825
        : ultraMonza
          ? 0x3b5231
          : 0x263326,
    roughness: 0.96,
    metalness: 0.0,
    vertexColors: isAlpineBiome,
  });
  const horizonSkirt = new THREE.Mesh(horizonSkirtGeo, horizonSkirtMat);
  horizonSkirt.position.set(trackCenterX, isAlpineBiome ? 0 : groundY - 0.15, trackCenterZ);
  group.add(horizonSkirt);

  // Coastal Ocean Water Plane for coastal/cliffs biomes
  if (track.biome === 'coastal' || track.biome === 'cliffs') {
    const seaGeo = new THREE.RingGeometry(maxRadius + 180, Math.max(3200, maxRadius * 3.1), 48);
    seaGeo.rotateX(-Math.PI / 2);
    const seaMat = new THREE.MeshStandardMaterial({
      color: 0x0e2a47,
      roughness: 0.25,
      metalness: 0.65,
    });
    const sea = new THREE.Mesh(seaGeo, seaMat);
    sea.position.set(trackCenterX, groundY + 0.1, trackCenterZ);
    group.add(sea);
  }

  // Sculpted Terrain Embankment Shoulders (outside runoff, meets sculpted terrain smoothly)
  const ultraGrassBankPbr = usePbrSurface ? getUltraPbrSet('Grass001', 0.12, 1, anisotropy, pbrTier) : null;
  const bankMat = new THREE.MeshStandardMaterial({
    map: ultraGrassBankPbr ? ultraGrassBankPbr.map : terrainTex,
    normalMap: ultraGrassBankPbr ? ultraGrassBankPbr.normalMap : null,
    normalScale: new THREE.Vector2(0.24, 0.24),
    roughnessMap: null,
    color: ultraGrassBankPbr
      ? weather === 'wet'
        ? 0x526e42
        : 0x648848
      : weather === 'wet'
        ? 0x92a88a
        : 0xd4e2cc,
    roughness: weather === 'wet' ? 0.92 : 0.98,
    metalness: 0.0,
    envMapIntensity: 0.1,
    vertexColors: true,
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 2,
  });
  if (usePbrSurface && ultraGrassBankPbr) {
    bindUltraPbrKtx2(bankMat, ultraGrassBankPbr, { aoIntensity: 0.55 });
    applyUltraAntiTileShader(bankMat, { macroVariation: 0.07, secondaryScale: 0.43 });
  }
  const bankRepeat = Math.max(1, Math.round(totalLength / 18));
  const bankInnerCol = new THREE.Color(0.9, 0.94, 0.88);
  const bankOuterCol = new THREE.Color(0.96, 1.0, 0.94);
  const bankClamp = (x: number, z: number) => {
    const nrB = nearestRoadInfo(x, z);
    return Math.min(getTerrainY(x, z) - 0.02, nrB.y - 0.18);
  };
  const leftBank = createRibbonGeometry(
    samples,
    normals,
    binormals,
    arcLengths,
    totalLength,
    -halfWidth - 4.35,
    -halfWidth - 6.2,
    -0.025,
    groundY,
    bankRepeat,
    bankClamp,
    1,
    0,
    [bankInnerCol, bankOuterCol]
  );
  const rightBank = createRibbonGeometry(
    samples,
    normals,
    binormals,
    arcLengths,
    totalLength,
    halfWidth + 4.35,
    halfWidth + 6.2,
    -0.025,
    groundY,
    bankRepeat,
    bankClamp,
    1,
    0,
    [bankInnerCol, bankOuterCol]
  );
  const leftBankMesh = new THREE.Mesh(leftBank, bankMat);
  const rightBankMesh = new THREE.Mesh(rightBank, bankMat);
  group.add(leftBankMesh, rightBankMesh);

  // Layer 0: Run-Off / Concrete Aprons strictly outside kerbs with soft vertex-colour transition (no hard seam)
  const runoffTex = createRunoffTexture(track.biome, anisotropy);
  const ultraRunoffPbr = usePbrSurface ? getUltraPbrSet('Concrete034', 1, 1, anisotropy, pbrTier) : null;
  const runoffRepeat = Math.max(1, Math.round(totalLength / 10));
  const runoffMat = new THREE.MeshStandardMaterial({
    map: ultraRunoffPbr ? ultraRunoffPbr.map : runoffTex,
    normalMap: ultraRunoffPbr ? ultraRunoffPbr.normalMap : null,
    normalScale: ultraRunoffPbr ? new THREE.Vector2(0.75, 0.75) : new THREE.Vector2(1, 1),
    roughnessMap: ultraRunoffPbr ? ultraRunoffPbr.roughnessMap : null,
    roughness: 0.9,
    metalness: 0.02,
    envMapIntensity: 0.2,
    vertexColors: true,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
  if (usePbrSurface && ultraRunoffPbr) {
    bindUltraPbrKtx2(runoffMat, ultraRunoffPbr, { aoIntensity: 0.65 });
    applyUltraAntiTileShader(runoffMat, { macroVariation: 0.1, secondaryScale: 0.43 });
    applyParallaxOcclusionShader(
      runoffMat,
      loadHeightKtx2('Concrete034', pbrTier, 1, 1, anisotropy),
      pbrTier === 'high'
        ? { steps: 10, scale: 0.03, fadeStart: 16, fadeEnd: 36 }
        : { steps: 4, scale: 0.02, fadeStart: 10, fadeEnd: 24 }
    );
  }
  const runoffInnerBlend = new THREE.Color(0.76, 0.75, 0.76);
  const runoffOuterBlend = new THREE.Color(1.0, 1.0, 1.0);
  const leftRunoff = createRibbonGeometry(
    samples,
    normals,
    binormals,
    arcLengths,
    totalLength,
    -halfWidth - 1.15,
    -halfWidth - 4.35,
    0.012,
    -0.025,
    runoffRepeat,
    undefined,
    1,
    0,
    [runoffInnerBlend, runoffOuterBlend]
  );
  const rightRunoff = createRibbonGeometry(
    samples,
    normals,
    binormals,
    arcLengths,
    totalLength,
    halfWidth + 1.15,
    halfWidth + 4.35,
    0.012,
    -0.025,
    runoffRepeat,
    undefined,
    1,
    0,
    [runoffInnerBlend, runoffOuterBlend]
  );
  const leftRunoffMesh = new THREE.Mesh(leftRunoff, runoffMat);
  const rightRunoffMesh = new THREE.Mesh(rightRunoff, runoffMat);
  group.add(leftRunoffMesh, rightRunoffMesh);

  // Layer 1: Matte Worn Asphalt Road Surface (with realistic wet-sheen racing line in wet mode)
  const isWet = weather === 'wet';
  const asphaltMaps = createAsphaltMaps(anisotropy, quality === 'Low' ? 512 : 1024);
  const asphaltMacroTex = createAsphaltMacroTexture(anisotropy);
  const ultraAsphaltPbr = usePbrSurface ? getUltraPbrSet('Asphalt023S', 1, 1, anisotropy, pbrTier) : null;
  const ultraRubberTex = ultraMonza
    ? createUltraMonzaRacingLineTexture(tangents, binormals, totalLength, track.trackWidth, anisotropy)
    : null;
  const asphaltRepeatV = Math.max(1, Math.round(totalLength / 4.0));
  const asphaltRepeatU = track.trackWidth / 4.0;
  const asphaltMacroRepeatV = Math.max(1, Math.round(totalLength / 50.0));
  const asphaltMat = new THREE.MeshStandardMaterial({
    map: ultraAsphaltPbr ? ultraAsphaltPbr.map : asphaltMaps.map,
    normalMap: ultraAsphaltPbr ? ultraAsphaltPbr.normalMap : asphaltMaps.normalMap,
    normalScale: new THREE.Vector2(
      isWet ? 0.72 : usePbrSurface ? 0.96 : 0.84,
      isWet ? 0.72 : usePbrSurface ? 0.96 : 0.84
    ),
    roughnessMap: ultraAsphaltPbr ? ultraAsphaltPbr.roughnessMap : asphaltMaps.roughnessMap,
    roughness: isWet ? 0.5 : 0.9,
    metalness: isWet ? 0.08 : 0.0,
    envMapIntensity: isWet
      ? quality === 'High' || quality === 'Ultra'
        ? 0.85
        : 0.52
      : usePbrSurface
        ? 0.26
        : 0.22,
    color: isWet ? (ultraMonza ? 0x9aa2ab : 0xd4dbe3) : ultraMonza ? 0x6c6f74 : 0xffffff,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  if (usePbrSurface && ultraAsphaltPbr) {
    bindUltraPbrKtx2(asphaltMat, ultraAsphaltPbr, { aoIntensity: 0.6 });
  }
  asphaltMat.customProgramCacheKey = () =>
    ultraMonza
      ? isWet
        ? 'asphalt_ultra_monza_wet_v1'
        : 'asphalt_ultra_monza_dry_v1'
      : isWet
        ? 'asphalt_macro_wet_v2'
        : 'asphalt_macro_v1';
  asphaltMat.onBeforeCompile = (shader) => {
    shader.uniforms.uMacroMap = { value: asphaltMacroTex };
    if (isHighOrUltra && asphaltHeightMap) {
      shader.uniforms.uDispCameraPos = nearCamUniform;
      shader.uniforms.uAsphaltDispMap = { value: asphaltHeightMap };
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
uniform vec3 uDispCameraPos;
uniform sampler2D uAsphaltDispMap;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
float dispDist = length((modelMatrix * vec4(transformed, 1.0)).xz - uDispCameraPos.xz);
float dispFade = 1.0 - smoothstep(26.0, 60.0, dispDist);
float hSample = texture2D(uAsphaltDispMap, uv).r - 0.5;
transformed.y += hSample * 0.014 * dispFade;`
        );
    }
    if (ultraMonza && ultraRubberTex) {
      shader.uniforms.uMonzaRubberMap = { value: ultraRubberTex };
      shader.uniforms.uLapRepeat = { value: new THREE.Vector2(asphaltRepeatU, asphaltRepeatV) };
    }
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <uv_pars_vertex>',
        `#include <uv_pars_vertex>
attribute vec2 aMacroUv;
varying vec2 vMacroUv;`
      )
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
vMacroUv = aMacroUv;`
      );

    if (isHighOrUltra && asphaltHeightMap) {
      shader.uniforms.uDispCameraPos = nearCamUniform;
      shader.uniforms.uAsphaltDispMap = { value: asphaltHeightMap };
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
uniform vec3 uDispCameraPos;
uniform sampler2D uAsphaltDispMap;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
float dispDist = length((modelMatrix * vec4(transformed, 1.0)).xz - uDispCameraPos.xz);
float dispFade = 1.0 - smoothstep(26.0, 60.0, dispDist);
float hSample = texture2D(uAsphaltDispMap, uv).r - 0.5;
transformed.y += hSample * 0.014 * dispFade;`
        );
    }
    if (ultraMonza && ultraRubberTex) {
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `#include <common>
            float ultraAsphaltBlend(vec2 uv) {
              float w1 = sin(uv.x * 0.37 + sin(uv.y * 0.23) * 1.4);
              float w2 = cos(uv.y * 0.31 - cos(uv.x * 0.19) * 1.3);
              return smoothstep(-0.75, 0.75, w1 * 0.55 + w2 * 0.45);
            }
            vec2 ultraAsphaltRotUv(vec2 uv) {
              const mat2 rot = mat2(0.7986355, -0.601815, 0.601815, 0.7986355);
              return rot * (uv * 0.47) + vec2(0.29, 0.73);
            }
          `
        )
        .replace(
          '#include <map_pars_fragment>',
          `#include <map_pars_fragment>
uniform sampler2D uMacroMap;
uniform sampler2D uMonzaRubberMap;
uniform vec2 uLapRepeat;
varying vec2 vMacroUv;`
        )
        .replace(
          '#include <map_fragment>',
          /* glsl */ `
          #ifdef USE_MAP
            vec2 uAspA = vMapUv;
            vec2 uAspB = ultraAsphaltRotUv(uAspA);
            float uAspMix = ultraAsphaltBlend(uAspA);
            vec4 sampledDiffuseColor = mix(texture2D(map, uAspA), texture2D(map, uAspB), uAspMix * 0.46);
            diffuseColor *= sampledDiffuseColor;
          #endif
          vec4 macroTexel = texture2D( uMacroMap, vMacroUv );
          diffuseColor.rgb *= clamp( macroTexel.rgb * 2.0, 0.76, 1.20 );
          vec2 lapUv = vec2( clamp(vMapUv.x / uLapRepeat.x, 0.001, 0.999), fract(vMapUv.y / uLapRepeat.y) );
          vec4 rubberTexel = texture2D( uMonzaRubberMap, lapUv );
          diffuseColor.rgb *= rubberTexel.r * (1.0 - rubberTexel.g * 0.38);
          diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * 1.12 + vec3(0.014), rubberTexel.b * 0.40 );
          `
        )
        .replace(
          '#include <roughnessmap_fragment>',
          /* glsl */ `
          float roughnessFactor = roughness;
          #ifdef USE_ROUGHNESSMAP
            vec2 uAspRA = vRoughnessMapUv;
            vec2 uAspRB = ultraAsphaltRotUv(uAspRA);
            float uAspRMix = ultraAsphaltBlend(uAspRA);
            vec4 texelRoughness = mix(texture2D(roughnessMap, uAspRA), texture2D(roughnessMap, uAspRB), uAspRMix * 0.46);
            roughnessFactor *= texelRoughness.g;
          #endif
          roughnessFactor = clamp(
            roughnessFactor * rubberTexel.a * ${isWet ? 'mix(0.26, 0.94, macroTexel.a)' : 'mix(0.88, 1.04, macroTexel.a)'},
            ${isWet ? '0.16' : '0.62'},
            ${isWet ? '0.92' : '1.0'}
          );
          `
        )
        .replace(
          '#include <normal_fragment_maps>',
          /* glsl */ `
          #ifdef USE_NORMALMAP_TANGENTSPACE
            vec2 uAspNA = vNormalMapUv;
            vec2 uAspNB = ultraAsphaltRotUv(uAspNA);
            float uAspNMix = ultraAsphaltBlend(uAspNA);
            vec3 aspNA = texture2D(normalMap, uAspNA).xyz * 2.0 - 1.0;
            vec3 aspNB = texture2D(normalMap, uAspNB).xyz * 2.0 - 1.0;
            const mat2 invRotAsp = mat2(0.7986355, 0.601815, -0.601815, 0.7986355);
            aspNB.xy = invRotAsp * aspNB.xy;
            vec3 mapN = normalize(mix(aspNA, aspNB, uAspNMix * 0.46));
            mapN.xy *= normalScale;
            normal = normalize( tbn * mapN );
          #endif
          `
        );
    } else {
      const roughnessLine = isWet
        ? 'roughnessFactor = clamp( roughnessFactor * mix( 0.28, 0.94, macroTexel.a ), 0.16, 0.92 );'
        : 'roughnessFactor = clamp( roughnessFactor * mix( 0.88, 1.04, macroTexel.a ), 0.78, 1.0 );';
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <map_pars_fragment>',
          `#include <map_pars_fragment>
uniform sampler2D uMacroMap;
varying vec2 vMacroUv;`
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
vec4 macroTexel = texture2D( uMacroMap, vMacroUv );
diffuseColor.rgb *= clamp( macroTexel.rgb * 2.0, 0.72, 1.24 );`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
${roughnessLine}`
        );
    }
  };
  const roadGeo = createRibbonGeometry(
    samples,
    normals,
    binormals,
    arcLengths,
    totalLength,
    -halfWidth,
    halfWidth,
    ROAD_SURFACE_OFFSET,
    ROAD_SURFACE_OFFSET,
    asphaltRepeatV,
    undefined,
    asphaltRepeatU,
    asphaltMacroRepeatV
  );
  const roadMesh = new THREE.Mesh(roadGeo, asphaltMat);
  roadMesh.receiveShadow = true;
  group.add(roadMesh);

  // Layer 2: Continuous 3D Matte Kerbs generated from exact same road edge points & frames (zero gaps/overlap)
  const kerbTex = createKerbTexture(track.kerbColorA, track.kerbColorB, anisotropy);
  const ultraKerbPbr = usePbrSurface ? getUltraPbrSet('PaintedPlaster017', 2, 1, anisotropy, pbrTier) : null;
  const kerbRepeat = Math.max(1, Math.round(totalLength / 5.5));
  const kerbMat = new THREE.MeshStandardMaterial({
    map: kerbTex,
    normalMap: ultraKerbPbr ? ultraKerbPbr.normalMap : null,
    normalScale: ultraKerbPbr ? new THREE.Vector2(0.75, 0.75) : new THREE.Vector2(1, 1),
    roughnessMap: ultraKerbPbr ? ultraKerbPbr.roughnessMap : null,
    roughness: weather === 'wet' ? 0.42 : usePbrSurface ? 0.68 : 0.62,
    metalness: usePbrSurface ? 0.03 : 0.04,
    envMapIntensity: usePbrSurface ? 0.32 : 0.24,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  if (usePbrSurface && ultraKerbPbr) {
    bindUltraPbrKtx2(kerbMat, ultraKerbPbr, { applyColorMap: false, aoIntensity: 0.55 });
    kerbMat.customProgramCacheKey = () => 'kerb_ultra_monza_v1';
    kerbMat.onBeforeCompile = (shader) => {
      shader.uniforms.uKerbDetailMap = { value: ultraKerbPbr.map };
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <map_pars_fragment>',
          `#include <map_pars_fragment>\nuniform sampler2D uKerbDetailMap;`
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
vec3 kerbGrain = texture2D( uKerbDetailMap, vMapUv * vec2(1.0, 2.3) ).rgb;
diffuseColor.rgb *= mix( vec3(1.0), kerbGrain * 1.15, 0.42 );`
        );
    };
    applyParallaxOcclusionShader(
      kerbMat,
      loadHeightKtx2('PaintedPlaster017', pbrTier, 2, 1, anisotropy),
      pbrTier === 'high'
        ? { steps: 10, scale: 0.028, fadeStart: 15, fadeEnd: 34 }
        : { steps: 4, scale: 0.018, fadeStart: 10, fadeEnd: 22 }
    );
  }
  const leftKerbGeo = createRibbonGeometry(
    samples,
    normals,
    binormals,
    arcLengths,
    totalLength,
    -halfWidth - 1.15,
    -halfWidth,
    ROAD_SURFACE_OFFSET + 0.055,
    ROAD_SURFACE_OFFSET,
    kerbRepeat
  );
  const rightKerbGeo = createRibbonGeometry(
    samples,
    normals,
    binormals,
    arcLengths,
    totalLength,
    halfWidth,
    halfWidth + 1.15,
    ROAD_SURFACE_OFFSET,
    ROAD_SURFACE_OFFSET + 0.055,
    kerbRepeat
  );
  const leftKerbMesh = new THREE.Mesh(leftKerbGeo, kerbMat);
  const rightKerbMesh = new THREE.Mesh(rightKerbGeo, kerbMat);
  leftKerbMesh.receiveShadow = true;
  rightKerbMesh.receiveShadow = true;
  group.add(leftKerbMesh, rightKerbMesh);

  // Layer 3: Worn Off-White Continuous Track-Limit Edge Strips (feathered paint wear noise)
  const edgeTex = createEdgeLineTexture(anisotropy);
  const edgeRepeat = Math.max(1, Math.round(totalLength / 4.0));
  const edgeLineMat = new THREE.MeshStandardMaterial({
    map: edgeTex,
    roughness: 0.91,
    metalness: 0.0,
    envMapIntensity: 0.14,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const leftEdgeGeo = createRibbonGeometry(
    samples,
    normals,
    binormals,
    arcLengths,
    totalLength,
    -halfWidth + 0.06,
    -halfWidth + 0.3,
    ROAD_SURFACE_OFFSET + 0.003,
    ROAD_SURFACE_OFFSET + 0.003,
    edgeRepeat
  );
  const rightEdgeGeo = createRibbonGeometry(
    samples,
    normals,
    binormals,
    arcLengths,
    totalLength,
    halfWidth - 0.3,
    halfWidth - 0.06,
    ROAD_SURFACE_OFFSET + 0.003,
    ROAD_SURFACE_OFFSET + 0.003,
    edgeRepeat
  );
  group.add(new THREE.Mesh(leftEdgeGeo, edgeLineMat), new THREE.Mesh(rightEdgeGeo, edgeLineMat));

  // Continuous concrete barriers are built below after trackEnv & pitStations so they
  // match street vs GP sections, outside-corner tyre walls, pit openings, and road-crossing checks.

  // Layer 4: Optional Subtle Racing Line Guide (continuous shared-vertex strip)
  if (showRacingLine) {
    const lineMat = new THREE.MeshBasicMaterial({
      color: 0xe10600,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const lineGeo = createRibbonGeometry(
      samples,
      normals,
      binormals,
      arcLengths,
      totalLength,
      -0.16,
      0.16,
      ROAD_SURFACE_OFFSET + 0.005,
      ROAD_SURFACE_OFFSET + 0.005,
      0
    );
    group.add(new THREE.Mesh(lineGeo, lineMat));
  }

  // Painted Starting Grid Slots behind Start Line (supports up to 8 cars)
  const gridSlotMat = new THREE.MeshBasicMaterial({
    color: 0xe5e7eb,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const slotSideGeo = new THREE.PlaneGeometry(0.18, 2.4);
  slotSideGeo.rotateX(-Math.PI / 2);
  const slotFrontGeo = new THREE.PlaneGeometry(2.1, 0.18);
  slotFrontGeo.rotateX(-Math.PI / 2);

  const gridSlotsGroup = new THREE.Group();
  const gridStep = Math.max(1, Math.round((8.0 / totalLength) * sampleCount));
  for (let g = 0; g < 8; g++) {
    const backIdx = (sampleCount - (g + 1) * gridStep) % sampleCount;
    const gp = samples[backIdx];
    const gt = tangents[backIdx];
    const gNormal = normals[backIdx];
    const gRight = binormals[backIdx];
    const lane = (g % 2 === 0 ? -1 : 1) * 3.0;
    const center = gp.clone().addScaledVector(gRight, lane).addScaledVector(gNormal, ROAD_SURFACE_OFFSET + 0.004);

    const slotGroup = new THREE.Group();
    slotGroup.position.copy(center);
    slotGroup.rotation.y = Math.atan2(gt.x, gt.z);

    const frontLine = new THREE.Mesh(slotFrontGeo, gridSlotMat);
    frontLine.position.z = 1.2;
    const leftEdge = new THREE.Mesh(slotSideGeo, gridSlotMat);
    leftEdge.position.set(-1.0, 0, 0);
    const rightEdge = new THREE.Mesh(slotSideGeo, gridSlotMat);
    rightEdge.position.set(1.0, 0, 0);

    slotGroup.add(frontLine, leftEdge, rightEdge);
    gridSlotsGroup.add(slotGroup);
  }
  mergeStaticChildMeshes(gridSlotsGroup);
  group.add(gridSlotsGroup);

  // Trackside Floodlight Masts (galvanized tapered masts + angled hooded housings + glowing LED banks)
  const poleCount = isMobile
    ? Math.max(24, Math.round(totalLength / 135))
    : Math.max(44, Math.round(totalLength / 72));
  const poleGeo = new THREE.CylinderGeometry(0.14, 0.24, 8.2, 6);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x3b4454, roughness: 0.42, metalness: 0.75 });
  const poles = new THREE.InstancedMesh(poleGeo, poleMat, poleCount * 2);

  const armGeo = new THREE.BoxGeometry(1.15, 0.16, 0.22);
  const hoodGeo = new THREE.BoxGeometry(0.45, 0.36, 1.85);
  const hoodMat = new THREE.MeshStandardMaterial({ color: 0x161b24, roughness: 0.4, metalness: 0.65 });
  const arms = new THREE.InstancedMesh(armGeo, poleMat, poleCount * 2);
  const hoods = new THREE.InstancedMesh(hoodGeo, hoodMat, poleCount * 2);

  const isFloodlit = timeOfDay === 'Evening' || track.biome === 'night-marina';
  const headGeo = new THREE.PlaneGeometry(1.7, 0.28);
  const headMat = isFloodlit
    ? quality === 'Low'
      ? new THREE.MeshBasicMaterial({ color: 0xfff3d1 })
      : new THREE.MeshStandardMaterial({
          color: 0x1a1e26,
          emissive: new THREE.Color(0xfff1cc),
          emissiveMap: getLampEmissiveMap(quality, anisotropy),
          emissiveIntensity: quality === 'Medium' ? 1.5 : 2.1,
          roughness: 0.22,
        })
    : new THREE.MeshStandardMaterial({ color: 0x9aa4b2, roughness: 0.25, metalness: 0.7 });
  const heads = new THREE.InstancedMesh(headGeo, headMat, poleCount * 2);

  const dummy = new THREE.Object3D();
  let instIdx = 0;
  for (let i = 0; i < poleCount; i++) {
    const sIdx = Math.floor((i / poleCount) * sampleCount);
    const p = samples[sIdx];
    const t = tangents[sIdx];
    const right = new THREE.Vector3().crossVectors(t, up).normalize();

    [-1, 1].forEach((side) => {
      const pos = p.clone().addScaledVector(right, side * (halfWidth + 5.35));
      const yaw = Math.atan2(t.x, t.z);
      const baseH = Math.min(pos.y, getTerrainY(pos.x, pos.z) + 0.05);
      const poleHeight = pos.y + 8.1 - baseH;
      const sy = Math.max(1, poleHeight / 8.2);

      dummy.position.set(pos.x, baseH + poleHeight * 0.5, pos.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, sy, 1);
      dummy.updateMatrix();
      poles.setMatrixAt(instIdx, dummy.matrix);

      // Cantilevered mast arm pointing inward toward track
      dummy.position.set(pos.x - right.x * side * 0.45, pos.y + 8.05, pos.z - right.z * side * 0.45);
      dummy.rotation.set(0, yaw, side * 0.16);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      arms.setMatrixAt(instIdx, dummy.matrix);

      // Floodlight dark housing angled downward
      dummy.position.set(pos.x - right.x * side * 0.92, pos.y + 7.98, pos.z - right.z * side * 0.92);
      dummy.rotation.set(0, yaw, side * 0.45);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      hoods.setMatrixAt(instIdx, dummy.matrix);

      // Bright recessed LED face angled toward track
      dummy.position.set(pos.x - right.x * side * 1.12, pos.y + 7.88, pos.z - right.z * side * 1.12);
      dummy.rotation.set(0, yaw + (side > 0 ? -Math.PI / 2 : Math.PI / 2), 0);
      dummy.rotateX(0.45);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      heads.setMatrixAt(instIdx, dummy.matrix);

      instIdx++;
    });
  }
  poles.instanceMatrix.needsUpdate = true;
  heads.instanceMatrix.needsUpdate = true;
  group.add(poles, heads);
  if (!isMobile && quality !== 'Low') {
    arms.instanceMatrix.needsUpdate = true;
    hoods.instanceMatrix.needsUpdate = true;
    group.add(arms, hoods);
  }

  // Curvature Detection: Tecpro Tire Barriers flush against outer wall + Braking Boards
  const tireWallPositions: Array<{ pos: THREE.Vector3; yaw: number; red: boolean }> = [];
  const brakingSigns: Array<{ pos: THREE.Vector3; yaw: number; dist: string }> = [];
  const turnSpan = Math.max(4, Math.round((28 / totalLength) * sampleCount));
  const boardOffset150 = Math.max(12, Math.round((150 / totalLength) * sampleCount));
  const boardOffset100 = Math.max(8, Math.round((100 / totalLength) * sampleCount));
  const boardOffset50 = Math.max(4, Math.round((50 / totalLength) * sampleCount));
  const cooldownReset = Math.max(24, Math.round((180 / totalLength) * sampleCount));
  let cooldown = 0;

  for (let i = 0; i < sampleCount; i++) {
    if (cooldown > 0) cooldown--;
    const prevT = tangents[(i - turnSpan + sampleCount) % sampleCount];
    const nextT = tangents[(i + turnSpan) % sampleCount];
    const crossY = prevT.x * nextT.z - prevT.z * nextT.x;
    const turnAmount = Math.abs(crossY);

    if (turnAmount > 0.2) {
      const outsideSide = crossY > 0 ? 1 : -1;
      const p = samples[i];
      const t = tangents[i];
      const right = new THREE.Vector3().crossVectors(t, up).normalize();
      const pos = p.clone().addScaledVector(right, outsideSide * (halfWidth + 3.85));
      tireWallPositions.push({
        pos,
        yaw: Math.atan2(t.x, t.z),
        red: i % 2 === 0,
      });

      if (cooldown === 0 && turnAmount > 0.3) {
        cooldown = cooldownReset;
        [
          { offset: -boardOffset150, label: '150' },
          { offset: -boardOffset100, label: '100' },
          { offset: -boardOffset50, label: '50' },
        ].forEach((b) => {
          const bIdx = (i + b.offset + sampleCount) % sampleCount;
          const bp = samples[bIdx];
          const bt = tangents[bIdx];
          const bRight = new THREE.Vector3().crossVectors(bt, up).normalize();
          brakingSigns.push({
            pos: bp.clone().addScaledVector(bRight, outsideSide * (halfWidth + 3.7)),
            yaw: Math.atan2(bt.x, bt.z),
            dist: b.label,
          });
        });
      }
    }
  }

  if (tireWallPositions.length > 0) {
    const tecGeo = new THREE.BoxGeometry(0.85, 1.0, 2.0);
    const tecRedMat = new THREE.MeshStandardMaterial({ color: 0xd9140e, roughness: 0.45 });
    const tecWhiteMat = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.45 });

    const redItems = tireWallPositions.filter((x) => x.red);
    const whiteItems = tireWallPositions.filter((x) => !x.red);

    if (redItems.length > 0) {
      const redMesh = new THREE.InstancedMesh(tecGeo, tecRedMat, redItems.length);
      redItems.forEach((item, idx) => {
        dummy.position.set(item.pos.x, item.pos.y + 0.5, item.pos.z);
        dummy.rotation.set(0, item.yaw, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        redMesh.setMatrixAt(idx, dummy.matrix);
      });
      redMesh.instanceMatrix.needsUpdate = true;
      group.add(redMesh);
    }

    if (whiteItems.length > 0) {
      const whiteMesh = new THREE.InstancedMesh(tecGeo, tecWhiteMat, whiteItems.length);
      whiteItems.forEach((item, idx) => {
        dummy.position.set(item.pos.x, item.pos.y + 0.5, item.pos.z);
        dummy.rotation.set(0, item.yaw, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        whiteMesh.setMatrixAt(idx, dummy.matrix);
      });
      whiteMesh.instanceMatrix.needsUpdate = true;
      group.add(whiteMesh);
    }
  }

  // Braking Distance Marker Boards
  const signTexMap: Record<string, THREE.CanvasTexture> = {
    '150': createBrakingSignTexture('150'),
    '100': createBrakingSignTexture('100'),
    '50': createBrakingSignTexture('50'),
  };
  const signPostGeo = new THREE.BoxGeometry(0.12, 1.4, 0.12);
  const signBoardGeo = new THREE.BoxGeometry(1.1, 1.1, 0.1);
  const signPostMat = new THREE.MeshStandardMaterial({ color: 0x374151 });

  const signBoardMatMap: Record<string, THREE.MeshBasicMaterial> = {
    '150': new THREE.MeshBasicMaterial({ map: signTexMap['150'] }),
    '100': new THREE.MeshBasicMaterial({ map: signTexMap['100'] }),
    '50': new THREE.MeshBasicMaterial({ map: signTexMap['50'] }),
  };

  const brakingSignsGroup = new THREE.Group();
  brakingSigns.slice(0, 30).forEach((s) => {
    const signGroup = new THREE.Group();
    signGroup.position.set(s.pos.x, s.pos.y, s.pos.z);
    signGroup.rotation.y = s.yaw;

    const post = new THREE.Mesh(signPostGeo, signPostMat);
    post.position.y = 0.7;
    const board = new THREE.Mesh(signBoardGeo, signBoardMatMap[s.dist]);
    board.position.y = 1.6;
    signGroup.add(post, board);
    brakingSignsGroup.add(signGroup);
  });
  mergeStaticChildMeshes(brakingSignsGroup);
  group.add(brakingSignsGroup);

  // Overhead Sponsor Arch Bridge at Mid-Lap
  const midIdx = Math.floor(sampleCount * 0.48);
  const midPos = samples[midIdx];
  const midTan = tangents[midIdx];
  const bridgeGroup = new THREE.Group();
  bridgeGroup.position.copy(midPos);
  bridgeGroup.rotation.y = Math.atan2(midTan.x, midTan.z);

  const bridgeMat = new THREE.MeshStandardMaterial({ color: 0x1f2430, metalness: 0.65, roughness: 0.35 });
  const bannerTex = createBannerTexture('WORLD GP SERIES');
  const bPillarGeo = new THREE.BoxGeometry(0.9, 6.4, 1.2);
  const bLeft = new THREE.Mesh(bPillarGeo, bridgeMat);
  bLeft.position.set(-halfWidth - 2.4, 3.2, 0);
  const bRight = new THREE.Mesh(bPillarGeo, bridgeMat);
  bRight.position.set(halfWidth + 2.4, 3.2, 0);
  const bSpan = new THREE.Mesh(
    new THREE.BoxGeometry(track.trackWidth + 5.6, 1.8, 1.3),
    new THREE.MeshBasicMaterial({ map: bannerTex })
  );
  bSpan.position.set(0, 5.9, 0);
  bridgeGroup.add(bLeft, bRight, bSpan);
  mergeStaticChildMeshes(bridgeGroup);
  group.add(bridgeGroup);

  // Track Environment: Gravel Traps, Tyre Stacks, Catch Fencing, Animated Crowds, Screens, Marshals & Biome Scenery
  const startPos = samples[0];
  const startTan = tangents[0];
  const straightIdx = Math.max(4, Math.round((20 / totalLength) * sampleCount)) % sampleCount;
  const straightCenter = samples[straightIdx];
  const straightTan = tangents[straightIdx];
  const straightRight = binormals[straightIdx].clone();

  const standBaseMat = new THREE.MeshStandardMaterial({ color: 0x202632, roughness: 0.7, metalness: 0.3 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0x181c24, roughness: 0.35, metalness: 0.65 });
  const standTrimMat = new THREE.MeshBasicMaterial({ color: 0xe10600 });

  const isClearOfTrack = (worldX: number, worldZ: number, minDist: number): boolean => {
    const minSq = minDist * minDist;
    for (let i = 0; i < sampleCount; i += 2) {
      const sp = samples[i];
      const dx = worldX - sp.x;
      const dz = worldZ - sp.z;
      if (dx * dx + dz * dz < minSq) return false;
    }
    return true;
  };

  const isMonza = track.id === 'himalayan-ridge';
  const pitTextures: THREE.CanvasTexture[] = [];
  let monzaComplex: MonzaComplexResult | null = null;
  let monzaStartLights: THREE.Mesh[] | null = null;
  if (isMonza) {
    const monzaBuilt = buildMonzaPitAndStartComplex({
      group,
      samples,
      tangents,
      normals,
      binormals,
      totalLength,
      halfWidth,
      groundY,
      getTerrainY,
      quality,
      timeOfDay,
      anisotropy,
      roadSurfaceOffset: ROAD_SURFACE_OFFSET,
      ownedTextures: pitTextures,
    });
    monzaStartLights = monzaBuilt.startLights;
    monzaComplex = monzaBuilt.complex;
    buildMonzaPedestrianBridges({
      group,
      samples,
      tangents,
      totalLength,
      halfWidth,
      getTerrainY,
      ownedTextures: pitTextures,
    });
  }

  const trackEnv: TrackEnvironmentController = buildTrackEnvironment({
    group,
    track,
    samples,
    tangents,
    normals,
    binormals,
    arcLengths,
    totalLength,
    halfWidth,
    groundY,
    getTerrainY,
    maxRadius,
    trackCenterX,
    trackCenterZ,
    timeOfDay,
    weather,
    quality,
    anisotropy,
    isClearOfTrack,
    exclusionZones: monzaComplex?.exclusionZones,
  });

  // Two-Tier Autodromo Pit Building Complex, Paddock Club Deck & Race Control Timing Tower (non-Monza tracks)
  if (!isMonza) {
    const paddock = new THREE.Group();
    const paddockAnchor = straightCenter.clone().addScaledVector(straightRight, halfWidth + 14.5);
    const paddockGround = Math.min(straightCenter.y, getTerrainY(paddockAnchor.x, paddockAnchor.z));
    const paddockPlinthDepth = Math.max(0.5, straightCenter.y - paddockGround + 0.5);
    paddock.position.copy(paddockAnchor);
    paddock.rotation.y = Math.atan2(straightTan.x, straightTan.z);

    // Local +X points toward the pit straight when paddock is rotated by yaw = atan2(t.x, t.z)
    const concreteBaseMat = new THREE.MeshStandardMaterial({ color: 0x262c36, roughness: 0.78, metalness: 0.15 });
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(10.8, paddockPlinthDepth, 86), concreteBaseMat);
    plinth.position.set(-0.8, -paddockPlinthDepth * 0.5 + 0.08, 0);
    paddock.add(plinth);

    const pitWall = new THREE.Mesh(new THREE.BoxGeometry(9.0, 7.6, 84), standBaseMat);
    pitWall.position.set(-1.0, 3.8, 0);
    paddock.add(pitWall);

    // Pit garage piers separating 8 brightly illuminated bays facing the pit straight (+X side)
    const bayMat = new THREE.MeshStandardMaterial({
      color: 0x3b2e1e,
      emissive: new THREE.Color(0xffd896),
      emissiveIntensity: 1.05,
      roughness: 0.42,
    });
    const bayHeaderMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    const pierGeo = new THREE.BoxGeometry(1.1, 3.35, 1.45);
    for (let b = -36; b <= 36; b += 9.0) {
      if (b < 36) {
        const bz = b + 4.5;
        const bay = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.75, 6.8), bayMat);
        bay.position.set(3.65, 1.4, bz);
        paddock.add(bay);
        const header = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 7.2), bayHeaderMat);
        header.position.set(3.75, 3.02, bz);
        paddock.add(header);
      }
      const pier = new THREE.Mesh(pierGeo, canopyMat);
      pier.position.set(3.95, 1.67, b);
      paddock.add(pier);
    }

    // Cantilevered pit-lane service overhang + upper Paddock Club smoked glass deck
    const lowerCanopy = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.28, 84.4), canopyMat);
    lowerCanopy.position.set(5.1, 3.48, 0);
    paddock.add(lowerCanopy);

    const glassStrip = new THREE.Mesh(
      new THREE.BoxGeometry(9.4, 2.25, 80),
      new THREE.MeshStandardMaterial({ color: 0x264469, emissive: 0x1b3759, emissiveIntensity: 0.55, roughness: 0.14, metalness: 0.82 })
    );
    glassStrip.position.set(-0.95, 5.05, 0);
    paddock.add(glassStrip);

    // Rooftop canopy overhang + racing red fascia
    const upperCanopy = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.45, 85.0), canopyMat);
    upperCanopy.position.set(-0.2, 7.75, 0);
    paddock.add(upperCanopy);

    const paddockRoofAccent = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.34, 85.2),
      standTrimMat
    );
    paddockRoofAccent.position.set(5.6, 7.82, 0);
    paddock.add(paddockRoofAccent);

    // Race Control & Timing Tower facing track at pit complex south end
    const towerBody = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.7, 17.5, 12), concreteBaseMat);
    towerBody.position.set(1.2, 8.75, -45.5);
    paddock.add(towerBody);
    const towerGlassPod = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.0, 2.6, 12), glassStrip.material);
    towerGlassPod.position.set(1.2, 14.8, -45.5);
    paddock.add(towerGlassPod);
    const towerCrown = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.4, 0.35, 12), standTrimMat);
    towerCrown.position.set(1.2, 16.3, -45.5);
    paddock.add(towerCrown);
    const towerLED = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 9.2, 1.9),
      new THREE.MeshBasicMaterial({ color: 0xfacc15 })
    );
    towerLED.position.set(4.05, 7.5, -45.5);
    paddock.add(towerLED);

    mergeStaticChildMeshes(paddock);
    group.add(paddock);
  }

  // 7 Accurate Pit Stop Stations distributed evenly around the scaled circuit
  const pitStations: PitStation[] = [];
  const pitStationSides: Array<1 | -1> = [];
  const pitFractions = [0.014, 0.155, 0.30, 0.445, 0.59, 0.735, 0.88];
  const pitSampleIndices = pitFractions.map((f) => Math.round(f * sampleCount) % sampleCount);
  const pitExitSteps = Math.max(4, Math.round((34 / totalLength) * sampleCount));

  const createPitApronTexture = (): THREE.CanvasTexture => {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#333945';
      ctx.fillRect(0, 0, 128, 512);

      // Dashed white pit-lane boundary line on track side
      ctx.fillStyle = '#e5e7eb';
      for (let y = 0; y < 512; y += 36) {
        ctx.fillRect(4, y, 6, 22);
      }

      // Entry yellow chevrons (bottom) & exit white arrows (top)
      ctx.fillStyle = '#facc15';
      for (let y = 30; y < 120; y += 34) {
        ctx.fillRect(26, y, 76, 8);
      }

      // Center Red/White FIA Pit Box Stall (middle)
      ctx.strokeStyle = '#e10600';
      ctx.lineWidth = 8;
      ctx.strokeRect(20, 196, 88, 120);

      // Front yellow wheel-stop line
      ctx.fillStyle = '#facc15';
      ctx.fillRect(16, 312, 96, 10);

      // Center wheel alignment line
      ctx.fillStyle = '#f4f5f7';
      ctx.fillRect(61, 212, 6, 92);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.anisotropy = anisotropy;
    return tex;
  };

  const pitApronTex = showPitBox ? createPitApronTexture() : null;
  if (pitApronTex) pitTextures.push(pitApronTex);
  const sharedPitApronMat = pitApronTex
    ? new THREE.MeshStandardMaterial({
        map: pitApronTex,
        roughness: 0.65,
        metalness: 0.08,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    : null;
  const sharedSpeedTex = showPitBox ? createBrakingSignTexture('50') : null;
  if (sharedSpeedTex) pitTextures.push(sharedSpeedTex);
  const sharedSpeedMat = sharedSpeedTex
    ? new THREE.MeshBasicMaterial({ map: sharedSpeedTex })
    : null;
  const sharedPitSignTex = showPitBox && isMobile ? createBannerTexture('PIT LANE · SERVICE') : null;
  if (sharedPitSignTex) pitTextures.push(sharedPitSignTex);
  const sharedPitSignMat = sharedPitSignTex
    ? quality === 'Low'
      ? new THREE.MeshBasicMaterial({ map: sharedPitSignTex })
      : new THREE.MeshStandardMaterial({
          map: sharedPitSignTex,
          emissive: new THREE.Color(0xffffff),
          emissiveMap: sharedPitSignTex,
          emissiveIntensity: isFloodlit ? 1.2 : 0.7,
          roughness: 0.35,
        })
    : null;
  const allPitMeshesGroup = new THREE.Group();

  const crewTransforms: Array<{ pos: THREE.Vector3; yaw: number }> = [];

  pitSampleIndices.forEach((sIdx, idx) => {
    const anchor = samples[sIdx];
    const tan = tangents[sIdx];
    const rVec = binormals[sIdx];
    // Station 0 (start/finish) on right (+1 beside paddock), others pick clearest shoulder
    let side = 1;
    if (idx > 0) {
      const rightClear = isClearOfTrack(
        anchor.x + rVec.x * (halfWidth + 8),
        anchor.z + rVec.z * (halfWidth + 8),
        halfWidth + 4
      );
      if (!rightClear) side = -1;
    }

    const pos = anchor.clone().addScaledVector(rVec, side * (halfWidth + 2.45));
    const exitSampleIdx = (sIdx + pitExitSteps) % sampleCount;
    const exitPos = samples[exitSampleIdx].clone();
    const heading = Math.atan2(tan.x, tan.z);

    pitStations.push({
      id: idx + 1,
      sampleIdx: sIdx,
      pos,
      exitPos,
      heading,
    });
    pitStationSides.push(side as 1 | -1);

    if (showPitBox && sharedPitApronMat && sharedSpeedMat) {
      const pitGroup = new THREE.Group();
      pitGroup.position.copy(pos);
      pitGroup.rotation.y = heading;

      // Dedicated Asphalt Pit Lane + Painted Pit Box Stall (flush outside kerb)
      const apron = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 24), sharedPitApronMat);
      apron.rotation.x = -Math.PI / 2;
      apron.position.y = ROAD_SURFACE_OFFSET;
      if (side < 0) apron.scale.x = -1;
      pitGroup.add(apron);

      // Service Garage Canopy & Telemetry Wall just behind the pit stall
      const shelter = new THREE.Group();
      shelter.position.set(-side * 2.55, 0, 0);

      const wall = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.7, 9.2), standBaseMat);
      wall.position.y = 1.35;
      shelter.add(wall);

      const canopy = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.22, 9.6), canopyMat);
      canopy.position.set(side * 0.9, 2.85, 0);
      shelter.add(canopy);

      const redTrim = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.2, 9.6), standTrimMat);
      redTrim.position.set(side * 2.55, 2.85, 0);
      shelter.add(redTrim);

      // Overhead Pit Number & Status Signboard (shared on Low to maximize merge batching)
      let signMat: THREE.Material | null = sharedPitSignMat;
      if (!signMat) {
        const signTex = createBannerTexture(`PIT 0${idx + 1} · SERVICE`);
        pitTextures.push(signTex);
        signMat =
          quality === 'Low'
            ? new THREE.MeshBasicMaterial({ map: signTex })
            : new THREE.MeshStandardMaterial({
                map: signTex,
                emissive: new THREE.Color(0xffffff),
                emissiveMap: signTex,
                emissiveIntensity: isFloodlit ? 1.25 : 0.75,
                roughness: 0.35,
              });
      }
      const signBoard = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.56, 0.14), signMat);
      signBoard.position.set(side * 2.55, 3.35, 1.5);
      shelter.add(signBoard);

      // Pit Speed Limit "50" Board at Pit Entry
      const speedBoard = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.85, 0.08), sharedSpeedMat);
      speedBoard.position.set(side * 1.1, 1.8, -10.5);
      shelter.add(speedBoard);

      pitGroup.add(shelter);
      allPitMeshesGroup.add(pitGroup);

      // 4 Pit Crew Mechanics standing beside the pit box ready with wheel guns
      const crewOffsets = [
        { lx: -side * 1.75, lz: -1.65 },
        { lx: -side * 1.75, lz: 1.65 },
        { lx: -side * 2.05, lz: -0.55 },
        { lx: -side * 2.05, lz: 0.55 },
      ];
      crewOffsets.forEach((co) => {
        const wPt = new THREE.Vector3(co.lx, 0.52, co.lz)
          .applyAxisAngle(up, heading)
          .add(pos);
        crewTransforms.push({
          pos: wPt,
          yaw: heading + (side > 0 ? Math.PI / 2 : -Math.PI / 2),
        });
      });
    }
  });
  if (showPitBox) {
    mergeStaticChildMeshes(allPitMeshesGroup);
    group.add(allPitMeshesGroup);
  }

  // Render all 28 Pit Crew Mechanics across all 7 stations in 2 InstancedMesh draw calls
  if (crewTransforms.length > 0) {
    const suitGeo = new THREE.BoxGeometry(0.46, 0.92, 0.34);
    const suitMat = new THREE.MeshStandardMaterial({ color: 0xe10600, roughness: 0.5 });
    const suits = new THREE.InstancedMesh(suitGeo, suitMat, crewTransforms.length);

    const helmGeo = new THREE.SphereGeometry(0.2, 8, 8);
    const helmMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 });
    const helms = new THREE.InstancedMesh(helmGeo, helmMat, crewTransforms.length);

    crewTransforms.forEach((cm, idx) => {
      dummy.position.copy(cm.pos);
      dummy.rotation.set(0, cm.yaw, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      suits.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(cm.pos.x, cm.pos.y + 0.65, cm.pos.z);
      dummy.updateMatrix();
      helms.setMatrixAt(idx, dummy.matrix);
    });
    suits.instanceMatrix.needsUpdate = true;
    helms.instanceMatrix.needsUpdate = true;
    group.add(suits, helms);
  }

  // Start/Finish Gantry & Starting Lights (skip default box gantry for Monza, which uses monzaComplex truss gantry)
  const startLights: THREE.Mesh[] = monzaStartLights ?? [];
  if (!isMonza) {
    const gantryGroup = new THREE.Group();
    gantryGroup.position.copy(startPos);
    gantryGroup.rotation.y = Math.atan2(startTan.x, startTan.z);

    const gantryMat = new THREE.MeshStandardMaterial({ color: 0x1a1e28, metalness: 0.7, roughness: 0.28 });
    const pillarGeo = new THREE.BoxGeometry(0.85, 6.6, 0.85);

    const leftPillar = new THREE.Mesh(pillarGeo, gantryMat);
    leftPillar.position.set(-halfWidth - 1.5, 3.3, 0);
    gantryGroup.add(leftPillar);

    const rightPillar = new THREE.Mesh(pillarGeo, gantryMat);
    rightPillar.position.set(halfWidth + 1.5, 3.3, 0);
    gantryGroup.add(rightPillar);

    const beam = new THREE.Mesh(new THREE.BoxGeometry(track.trackWidth + 3.8, 1.25, 1.05), gantryMat);
    beam.position.set(0, 6.1, 0);
    gantryGroup.add(beam);

    const accentStrip = new THREE.Mesh(
      new THREE.BoxGeometry(track.trackWidth + 3.4, 0.18, 1.1),
      new THREE.MeshBasicMaterial({ color: 0xe10600 })
    );
    accentStrip.position.set(0, 6.65, 0);
    gantryGroup.add(accentStrip);

    // Checkered Finish Line on Asphalt
    const checkerCanvas = document.createElement('canvas');
    checkerCanvas.width = 256;
    checkerCanvas.height = 64;
    const cCtx = checkerCanvas.getContext('2d');
    if (cCtx) {
      const size = 16;
      for (let y = 0; y < 64; y += size) {
        for (let x = 0; x < 256; x += size) {
          cCtx.fillStyle = (x / size + y / size) % 2 === 0 ? '#ffffff' : '#111318';
          cCtx.fillRect(x, y, size, size);
        }
      }
    }
    const checkerTex = new THREE.CanvasTexture(checkerCanvas);
    configureSurfaceTexture(checkerTex, anisotropy);
    pitTextures.push(checkerTex);
    const finishLine = new THREE.Mesh(
      new THREE.PlaneGeometry(track.trackWidth - 0.16, 2.6),
      new THREE.MeshBasicMaterial({
        map: checkerTex,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      })
    );
    finishLine.rotation.x = -Math.PI / 2;
    finishLine.position.y = ROAD_SURFACE_OFFSET + 0.004;
    gantryGroup.add(finishLine);

    // 5 FIA Starting Lights (placed on -Z grid-facing side so starting grid cars clearly see them)
    const startLightEmissive = quality === 'Low' ? null : getStartLightEmissiveMap(quality, anisotropy);
    for (let i = 0; i < 5; i++) {
      const lightMat = new THREE.MeshStandardMaterial({
        color: 0x2a0808,
        emissive: 0x000000,
        emissiveMap: startLightEmissive,
        roughness: 0.2,
      });
      const lightBulb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 10), lightMat);
      lightBulb.position.set((i - 2) * 1.15, 5.85, -0.56);
      gantryGroup.add(lightBulb);
      startLights.push(lightBulb);
    }

    mergeStaticChildMeshes(gantryGroup, { skipObjects: new Set(startLights) });
    group.add(gantryGroup);
  }

  // Unified Continuous Barriers (Guardrails on straights, Tyre walls on outside of fast corners,
  // Concrete walls on street circuits, pit entry/exit openings, no road crossings, visible on Low+)
  const isStreetCircuit = track.id === 'gwadar-cliffs' || track.id === 'lahore-marina';
  const barrierLimitLeft = new Float32Array(sampleCount);
  const barrierLimitRight = new Float32Array(sampleCount);
  barrierLimitLeft.fill(NaN);
  barrierLimitRight.fill(NaN);

  const concreteMaskL = new Uint8Array(sampleCount);
  const concreteMaskR = new Uint8Array(sampleCount);
  const guardrailMaskL = new Uint8Array(sampleCount);
  const guardrailMaskR = new Uint8Array(sampleCount);
  const tyreMaskL = new Uint8Array(sampleCount);
  const tyreMaskR = new Uint8Array(sampleCount);

  const concreteOffL = new Float32Array(sampleCount);
  const concreteOffR = new Float32Array(sampleCount);
  const guardrailOffL = new Float32Array(sampleCount);
  const guardrailOffR = new Float32Array(sampleCount);

  // Mark pit entry/exit openings (bit 1 = right +1, bit 2 = left -1)
  const pitOpenMask = new Uint8Array(sampleCount);
  const markPitOpening = (centerIdx: number, side: 1 | -1, beforeM: number, afterM: number) => {
    const bit = side === 1 ? 1 : 2;
    const stepsBefore = Math.max(2, Math.round((beforeM / totalLength) * sampleCount));
    const stepsAfter = Math.max(2, Math.round((afterM / totalLength) * sampleCount));
    for (let k = -stepsBefore; k <= stepsAfter; k++) {
      const idx = ((centerIdx + k) % sampleCount + sampleCount) % sampleCount;
      pitOpenMask[idx] |= bit;
    }
  };
  if (pitStations.length > 0) {
    // Always keep main start/finish pit lane entry & exit open
    markPitOpening(pitStations[0].sampleIdx, 1, 22, 42);
    if (showPitBox) {
      for (let pIdx = 1; pIdx < pitStations.length; pIdx++) {
        markPitOpening(pitStations[pIdx].sampleIdx, pitStationSides[pIdx], 18, 40);
      }
    }
  }

  const minArcSep = 28.0;
  const minRoadClearSq = (halfWidth + 1.15) * (halfWidth + 1.15);
  const isBarrierClearOfOtherRoad = (srcIdx: number, wx: number, wz: number): boolean => {
    const srcS = arcLengths[srcIdx];
    for (let j = 0; j < sampleCount; j++) {
      const dS = Math.abs(srcS - arcLengths[j]);
      const circS = Math.min(dS, totalLength - dS);
      if (circS < minArcSep) continue;
      const dx = wx - samples[j].x;
      const dz = wz - samples[j].z;
      if (dx * dx + dz * dz < minRoadClearSq) return false;
    }
    return true;
  };

  for (let i = 0; i < sampleCount; i++) {
    const p = samples[i];
    const b = binormals[i];
    const gMask = trackEnv.gravelSampleMask[i];

    for (const side of [-1, 1] as const) {
      const isRight = side === 1;
      const pitBit = isRight ? 1 : 2;
      if ((pitOpenMask[i] & pitBit) !== 0) {
        // Pit apron opening: widen collision limit to pit-wall/garage line
        if (isRight) barrierLimitRight[i] = halfWidth + 5.6;
        else barrierLimitLeft[i] = halfWidth + 5.6;
        continue;
      }

      const isOutsideCorner = (isRight && gMask === 1) || (!isRight && gMask === 2);
      const baseOff = isStreetCircuit
        ? halfWidth + 2.55
        : isOutsideCorner
          ? halfWidth + 4.1
          : halfWidth + 4.35;

      const bx = p.x + b.x * side * baseOff;
      const bz = p.z + b.z * side * baseOff;
      if (!isBarrierClearOfOtherRoad(i, bx, bz)) {
        continue;
      }

      if (isRight) barrierLimitRight[i] = baseOff;
      else barrierLimitLeft[i] = baseOff;

      if (isStreetCircuit) {
        if (isRight) {
          concreteMaskR[i] = 1;
          concreteOffR[i] = baseOff;
        } else {
          concreteMaskL[i] = 1;
          concreteOffL[i] = baseOff;
        }
      } else if (isOutsideCorner) {
        if (isRight) {
          tyreMaskR[i] = 1;
          guardrailMaskR[i] = 1;
          guardrailOffR[i] = baseOff + 0.72;
        } else {
          tyreMaskL[i] = 1;
          guardrailMaskL[i] = 1;
          guardrailOffL[i] = baseOff + 0.72;
        }
      } else {
        if (isRight) {
          guardrailMaskR[i] = 1;
          guardrailOffR[i] = baseOff;
        } else {
          guardrailMaskL[i] = 1;
          guardrailOffL[i] = baseOff;
        }
      }
    }
  }

  // 1. Concrete Street Walls (Monaco & Tokyo)
  if (isStreetCircuit) {
    const barrierTex = getBarrierTexture(quality, anisotropy);
    const barrierRepeat = Math.max(1, Math.round(totalLength / 7));
    const barrierMat = new THREE.MeshStandardMaterial({
      map: barrierTex,
      roughness: 0.76,
      metalness: 0.14,
      side: THREE.DoubleSide,
    });
    const leftConcreteGeo = createSegmentedWallGeometry(
      samples,
      normals,
      binormals,
      arcLengths,
      totalLength,
      concreteMaskL,
      -1,
      concreteOffL,
      0.55,
      -0.1,
      1.15,
      barrierRepeat
    );
    const rightConcreteGeo = createSegmentedWallGeometry(
      samples,
      normals,
      binormals,
      arcLengths,
      totalLength,
      concreteMaskR,
      1,
      concreteOffR,
      0.55,
      -0.1,
      1.15,
      barrierRepeat
    );
    group.add(new THREE.Mesh(leftConcreteGeo, barrierMat), new THREE.Mesh(rightConcreteGeo, barrierMat));
  }

  // 2. Metallic Armco Guardrails + Steel Support Posts (GP straights & corner backing)
  if (!isStreetCircuit) {
    const railMat = new THREE.MeshStandardMaterial({
      color: 0xc8d1dc,
      roughness: 0.38,
      metalness: 0.72,
      side: THREE.DoubleSide,
    });
    const leftRailGeo = createSegmentedWallGeometry(
      samples,
      normals,
      binormals,
      arcLengths,
      totalLength,
      guardrailMaskL,
      -1,
      guardrailOffL,
      0.14,
      0.36,
      0.84,
      Math.max(1, Math.round(totalLength / 6))
    );
    const rightRailGeo = createSegmentedWallGeometry(
      samples,
      normals,
      binormals,
      arcLengths,
      totalLength,
      guardrailMaskR,
      1,
      guardrailOffR,
      0.14,
      0.36,
      0.84,
      Math.max(1, Math.round(totalLength / 6))
    );
    group.add(new THREE.Mesh(leftRailGeo, railMat), new THREE.Mesh(rightRailGeo, railMat));

    const postSpacingM = quality === 'Low' ? 6.0 : 3.8;
    const postStride = Math.max(1, Math.round((postSpacingM / totalLength) * sampleCount));
    const postTransforms: Array<{ x: number; y: number; z: number; yaw: number }> = [];
    for (let i = 0; i < sampleCount; i += postStride) {
      const yaw = Math.atan2(tangents[i].x, tangents[i].z);
      if (guardrailMaskL[i]) {
        const off = -(guardrailOffL[i] + 0.16);
        postTransforms.push({
          x: samples[i].x + binormals[i].x * off,
          y: samples[i].y + 0.44,
          z: samples[i].z + binormals[i].z * off,
          yaw,
        });
      }
      if (guardrailMaskR[i]) {
        const off = guardrailOffR[i] + 0.16;
        postTransforms.push({
          x: samples[i].x + binormals[i].x * off,
          y: samples[i].y + 0.44,
          z: samples[i].z + binormals[i].z * off,
          yaw,
        });
      }
    }
    if (postTransforms.length > 0) {
      const postGeo = new THREE.BoxGeometry(0.11, 0.92, 0.14);
      const postMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.55, metalness: 0.65 });
      const postInst = new THREE.InstancedMesh(postGeo, postMat, postTransforms.length);
      const pDummy = new THREE.Object3D();
      for (let k = 0; k < postTransforms.length; k++) {
        const pt = postTransforms[k];
        pDummy.position.set(pt.x, pt.y, pt.z);
        pDummy.rotation.set(0, pt.yaw, 0);
        pDummy.updateMatrix();
        postInst.setMatrixAt(k, pDummy.matrix);
      }
      postInst.instanceMatrix.needsUpdate = true;
      group.add(postInst);
    }

    // 3. Continuous Instanced Tyre Walls on Outside of Corners
    const tyreBlockSpacingM = quality === 'Low' ? 2.4 : 2.05;
    const tyreStride = Math.max(1, Math.round((tyreBlockSpacingM / totalLength) * sampleCount));
    const tyreItems: Array<{ x: number; y: number; z: number; yaw: number; red: boolean }> = [];
    for (let i = 0; i < sampleCount; i += tyreStride) {
      const yaw = Math.atan2(tangents[i].x, tangents[i].z);
      if (tyreMaskL[i]) {
        const off = -(halfWidth + 4.44);
        tyreItems.push({
          x: samples[i].x + binormals[i].x * off,
          y: samples[i].y + 0.51,
          z: samples[i].z + binormals[i].z * off,
          yaw,
          red: (tyreItems.length & 1) === 0,
        });
      }
      if (tyreMaskR[i]) {
        const off = halfWidth + 4.44;
        tyreItems.push({
          x: samples[i].x + binormals[i].x * off,
          y: samples[i].y + 0.51,
          z: samples[i].z + binormals[i].z * off,
          yaw,
          red: (tyreItems.length & 1) === 0,
        });
      }
    }
    if (tyreItems.length > 0) {
      const tecGeo = new THREE.BoxGeometry(0.68, 1.02, tyreBlockSpacingM * 0.96);
      const tecMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.48, metalness: 0.06 });
      const tecInst = new THREE.InstancedMesh(tecGeo, tecMat, tyreItems.length);
      const tDummy = new THREE.Object3D();
      const tCol = new THREE.Color();
      for (let k = 0; k < tyreItems.length; k++) {
        const it = tyreItems[k];
        tDummy.position.set(it.x, it.y, it.z);
        tDummy.rotation.set(0, it.yaw, 0);
        tDummy.updateMatrix();
        tecInst.setMatrixAt(k, tDummy.matrix);
        tecInst.setColorAt(k, tCol.setHex(it.red ? 0xd9140e : 0xf1f5f9));
      }
      tecInst.instanceMatrix.needsUpdate = true;
      if (tecInst.instanceColor) tecInst.instanceColor.needsUpdate = true;
      group.add(tecInst);
    }
  }

  const getBarrierLimit = (sIdx: number, side: 1 | -1): number | null => {
    const idx = ((sIdx % sampleCount) + sampleCount) % sampleCount;
    const val = side === 1 ? barrierLimitRight[idx] : barrierLimitLeft[idx];
    return Number.isNaN(val) ? null : val;
  };

  const classifySurface = (sIdx: number, lateralSigned: number): TrackSurfaceType => {
    const absLat = Math.abs(lateralSigned);
    if (absLat <= halfWidth) return 'asphalt';
    if (absLat <= halfWidth + 1.15) return 'kerb';
    const mask = trackEnv.gravelSampleMask[sIdx];
    const onGravelSide =
      (mask === 1 && lateralSigned > 0) || (mask === 2 && lateralSigned < 0);
    if (absLat <= halfWidth + 4.35) {
      return onGravelSide ? 'gravel' : 'runoff';
    }
    return 'grass';
  };

  const getPuddleFactor = (worldX: number, worldZ: number): number => {
    for (let i = 0; i < trackEnv.puddleZones.length; i++) {
      const pz = trackEnv.puddleZones[i];
      const dx = (worldX - pz.x) / pz.rx;
      const dz = (worldZ - pz.z) / pz.rz;
      const d2 = dx * dx + dz * dz;
      if (d2 < 1.0) return 1 - d2;
    }
    return 0;
  };

  const dispose = () => {
    const textures = [
      haloTex,
      runoffTex,
      asphaltMaps.map,
      asphaltMaps.normalMap,
      asphaltMaps.roughnessMap,
      asphaltMacroTex,
      ultraRubberTex,
      edgeTex,
      kerbTex,
      bannerTex,
      ...pitTextures,
      ...Object.values(signTexMap),
    ];
    textures.forEach((t) => {
      if (t && !t.userData?.sharedCached) t.dispose();
    });
    trackEnv.dispose();
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      } else if (obj instanceof THREE.Sprite) {
        obj.material.dispose();
      }
    });
  };

  return {
    group,
    curve,
    samples,
    tangents,
    normals,
    binormals,
    bankAngles,
    arcLengths,
    totalLength,
    halfWidth,
    surfaceOffset: ROAD_SURFACE_OFFSET,
    startLights,
    pitStations,
    skyTexture: skyTex,
    skyDome,
    sunHalo,
    asphaltMat,
    standPositions: trackEnv.standPositions,
    classifySurface,
    getBarrierLimit,
    getPuddleFactor,
    updateEnvironment: trackEnv.updateEnvironment,
    updateCulling: trackEnv.updateCulling,
    updateGroundDisplacement,
    setCloudShadow,
    stampTyreTrack,
    sampleAtArcLength,
    dispose,
  };
}
