import * as THREE from 'three';
import { CircuitTrack, TimeOfDay, TrackBiome } from '../types/game';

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
  skyTexture: THREE.CanvasTexture;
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

function createTerrainTexture(track: CircuitTrack, anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = track.groundColor;
    ctx.fillRect(0, 0, 512, 512);

    if (track.biome === 'night-marina') {
      ctx.strokeStyle = 'rgba(255,255,255,0.04)';
      ctx.lineWidth = 2;
      for (let i = 0; i <= 512; i += 64) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, 512);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, i);
        ctx.lineTo(512, i);
        ctx.stroke();
      }
    } else if (track.biome === 'desert') {
      // Wind-blown desert dune ripples
      ctx.fillStyle = 'rgba(255, 215, 160, 0.05)';
      for (let y = 0; y < 512; y += 32) {
        ctx.fillRect(0, y, 512, 12);
      }
    } else {
      // Mowed circuit turf stripes
      ctx.fillStyle = 'rgba(255, 255, 255, 0.035)';
      for (let y = 0; y < 512; y += 64) {
        ctx.fillRect(0, y, 512, 32);
      }
    }

    for (let i = 0; i < 6500; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      ctx.fillStyle =
        Math.random() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.1)';
      ctx.fillRect(x, y, 3, 3);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(48, 48);
  tex.anisotropy = anisotropy;
  return tex;
}

function createBarrierTexture(anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Bright metallic silver-grey Armco / FIA concrete barrier (readable & realistic, not black!)
    ctx.fillStyle = '#6b7280';
    ctx.fillRect(0, 0, 256, 128);

    // Corrugated steel Armco guardrail bands
    ctx.fillStyle = '#9ca3af';
    ctx.fillRect(0, 32, 256, 18);
    ctx.fillRect(0, 72, 256, 18);

    ctx.fillStyle = '#4b5563';
    ctx.fillRect(0, 50, 256, 10);
    ctx.fillRect(0, 90, 256, 38);

    // Crisp FIA Red & White safety top rail
    ctx.fillStyle = '#e10600';
    ctx.fillRect(0, 0, 128, 22);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(128, 0, 128, 22);

    // Vertical panel joint
    ctx.fillStyle = 'rgba(17, 24, 39, 0.45)';
    ctx.fillRect(252, 0, 4, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = anisotropy;
  return tex;
}

function createSkyTexture(biome: TrackBiome, timeOfDay: TimeOfDay): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    if (timeOfDay === 'Evening') {
      // Heavenly golden-hour sunset: velvet indigo -> violet-rose -> tangerine -> molten gold
      grad.addColorStop(0, '#0c1026');
      grad.addColorStop(0.24, '#241c42');
      grad.addColorStop(0.37, '#5a2b53');
      grad.addColorStop(0.45, '#ad4547');
      grad.addColorStop(0.5, '#ee7f42');
      grad.addColorStop(0.54, '#ffd27a');
      grad.addColorStop(0.58, '#4a313c');
      grad.addColorStop(1, '#1a1624');
    } else if (timeOfDay === 'Morning') {
      // Crisp dawn sky: deep morning cobalt -> mist blue -> soft apricot dawn
      grad.addColorStop(0, '#16345e');
      grad.addColorStop(0.32, '#4173a6');
      grad.addColorStop(0.46, '#9fc3db');
      grad.addColorStop(0.52, '#f5cdb0');
      grad.addColorStop(0.57, '#758a9e');
      grad.addColorStop(1, '#222b38');
    } else {
      // Afternoon: vibrant clear Formula Grand Prix daylight
      grad.addColorStop(0, '#12407a');
      grad.addColorStop(0.3, '#2b6cb0');
      grad.addColorStop(0.47, '#7cb5e2');
      grad.addColorStop(0.53, '#cce4f6');
      grad.addColorStop(0.58, '#536b82');
      grad.addColorStop(1, '#1c2633');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    // Soft backlit volumetric cloud streaks near horizon (y = 175..265)
    const cloudCount = timeOfDay === 'Evening' ? 42 : 26;
    for (let i = 0; i < cloudCount; i++) {
      const cx = ((i * 79) % 512);
      const cy = 170 + ((i * 29) % 86);
      const cw = 70 + ((i * 19) % 130);
      const ch = 6 + (i % 4) * 4;
      const cGrad = ctx.createRadialGradient(cx, cy, 2, cx, cy, cw * 0.55);
      if (timeOfDay === 'Evening') {
        cGrad.addColorStop(0, i % 2 === 0 ? 'rgba(255, 214, 138, 0.36)' : 'rgba(255, 138, 101, 0.28)');
        cGrad.addColorStop(1, 'rgba(255, 138, 101, 0)');
      } else if (timeOfDay === 'Morning') {
        cGrad.addColorStop(0, 'rgba(255, 240, 224, 0.28)');
        cGrad.addColorStop(1, 'rgba(255, 240, 224, 0)');
      } else {
        cGrad.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
        cGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      }
      ctx.fillStyle = cGrad;
      ctx.beginPath();
      ctx.ellipse(cx, cy, cw, ch, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle twilight stars high in zenith for Evening / Night Marina
    if (timeOfDay === 'Evening' || biome === 'night-marina') {
      for (let s = 0; s < 85; s++) {
        const sx = (s * 97) % 512;
        const sy = (s * 43) % 140;
        ctx.fillStyle = `rgba(255, 248, 235, ${0.18 + (s % 4) * 0.12})`;
        ctx.fillRect(sx, sy, 1.5, 1.5);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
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
  groundClampY?: number,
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
      pOuter.y = groundClampY;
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

function createBarrierWallGeometry(
  samples: THREE.Vector3[],
  normals: THREE.Vector3[],
  binormals: THREE.Vector3[],
  arcLengths: number[],
  totalLength: number,
  offsetA: number,
  offsetB: number,
  height: number,
  uvRepeatY: number
): THREE.BufferGeometry {
  const count = samples.length;
  const positions = new Float32Array((count + 1) * 4 * 3);
  const uvs = new Float32Array((count + 1) * 4 * 2);
  const indices: number[] = [];
  const minOff = Math.min(offsetA, offsetB);
  const maxOff = Math.max(offsetA, offsetB);
  const pMinBase = new THREE.Vector3();
  const pMinTop = new THREE.Vector3();
  const pMaxTop = new THREE.Vector3();
  const pMaxBase = new THREE.Vector3();

  // Build 4 vertices per cross-section: min-base, min-top, max-top, max-bottom
  for (let i = 0; i <= count; i++) {
    const idx = i % count;
    const p = samples[idx];
    const n = normals[idx];
    const b = binormals[idx];

    pMinBase.copy(p).addScaledVector(b, minOff).addScaledVector(n, -0.1);
    pMinTop.copy(p).addScaledVector(b, minOff).addScaledVector(n, height);
    pMaxTop.copy(p).addScaledVector(b, maxOff).addScaledVector(n, height);
    pMaxBase.copy(p).addScaledVector(b, maxOff).addScaledVector(n, -0.1);

    const pBase = i * 12;
    positions[pBase] = pMinBase.x;
    positions[pBase + 1] = pMinBase.y;
    positions[pBase + 2] = pMinBase.z;
    positions[pBase + 3] = pMinTop.x;
    positions[pBase + 4] = pMinTop.y;
    positions[pBase + 5] = pMinTop.z;
    positions[pBase + 6] = pMaxTop.x;
    positions[pBase + 7] = pMaxTop.y;
    positions[pBase + 8] = pMaxTop.z;
    positions[pBase + 9] = pMaxBase.x;
    positions[pBase + 10] = pMaxBase.y;
    positions[pBase + 11] = pMaxBase.z;

    const s = i === count ? totalLength : arcLengths[idx];
    const u = (s / totalLength) * uvRepeatY;
    const uBase = i * 8;
    uvs[uBase] = u;
    uvs[uBase + 1] = 0;
    uvs[uBase + 2] = u;
    uvs[uBase + 3] = 1;
    uvs[uBase + 4] = u;
    uvs[uBase + 5] = 1;
    uvs[uBase + 6] = u;
    uvs[uBase + 7] = 0;

    if (i < count) {
      const s0 = i * 4;
      const s1 = (i + 1) * 4;
      for (let k = 0; k < 3; k++) {
        const a = s0 + k;
        const bVert = s0 + k + 1;
        const c = s1 + k;
        const d = s1 + k + 1;
        indices.push(a, bVert, c);
        indices.push(bVert, d, c);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  weldSeamNormals(geo, 4, count);
  return geo;
}

export interface TrackBuildOptions {
  isMobile?: boolean;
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
  const anisotropy = isMobile
    ? Math.min(Math.max(1, maxAnisotropy), 4)
    : Math.min(16, Math.max(8, maxAnisotropy));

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

  // Atmospheric Sky Dome + Radiant Sun Halo Disc
  const skyTex = createSkyTexture(track.biome, timeOfDay);
  skyTex.colorSpace = THREE.SRGBColorSpace;
  skyTex.mapping = THREE.EquirectangularReflectionMapping;
  const skyRadius = Math.max(3600, maxRadius * 3.4);
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(skyRadius, 28, 18),
    new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false })
  );
  skyDome.position.set(trackCenterX, 0, trackCenterZ);
  group.add(skyDome);

  const haloTex = createSolarHaloTexture(timeOfDay);
  const sunHalo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: haloTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    })
  );
  const sunDist = Math.max(1600, maxRadius * 2.1);
  if (timeOfDay === 'Evening') {
    sunHalo.position.set(trackCenterX - sunDist * 0.78, sunDist * 0.14, trackCenterZ - sunDist * 0.56);
    sunHalo.scale.set(920, 920, 1);
  } else if (timeOfDay === 'Morning') {
    sunHalo.position.set(trackCenterX + sunDist * 0.72, sunDist * 0.24, trackCenterZ - sunDist * 0.45);
    sunHalo.scale.set(660, 660, 1);
  } else {
    sunHalo.position.set(trackCenterX + sunDist * 0.35, sunDist * 0.72, trackCenterZ + sunDist * 0.28);
    sunHalo.scale.set(540, 540, 1);
  }
  group.add(sunHalo);

  // Textured Terrain Ground Plane
  const terrainTex = createTerrainTexture(track, anisotropy);
  const groundSize = Math.max(6400, maxRadius * 7.2);
  terrainTex.repeat.set(Math.round(groundSize / 42), Math.round(groundSize / 42));
  const groundGeo = new THREE.PlaneGeometry(groundSize, groundSize);
  groundGeo.rotateX(-Math.PI / 2);
  const groundMat = new THREE.MeshStandardMaterial({
    map: terrainTex,
    roughness: 0.92,
    metalness: 0.04,
  });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.position.set(trackCenterX, groundY, trackCenterZ);
  ground.receiveShadow = true;
  group.add(ground);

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

  // Sculpted Terrain Embankment Shoulders (outside runoff, blends cleanly to terrain groundY)
  const bankMat = new THREE.MeshStandardMaterial({
    map: terrainTex,
    roughness: 0.92,
    metalness: 0.04,
  });
  const bankRepeat = Math.max(1, Math.round(totalLength / 42));
  const leftBank = createRibbonGeometry(
    samples,
    normals,
    binormals,
    arcLengths,
    totalLength,
    -halfWidth - 4.35,
    -halfWidth - 7.8,
    -0.025,
    groundY,
    bankRepeat,
    groundY
  );
  const rightBank = createRibbonGeometry(
    samples,
    normals,
    binormals,
    arcLengths,
    totalLength,
    halfWidth + 4.35,
    halfWidth + 7.8,
    -0.025,
    groundY,
    bankRepeat,
    groundY
  );
  const leftBankMesh = new THREE.Mesh(leftBank, bankMat);
  const rightBankMesh = new THREE.Mesh(rightBank, bankMat);
  leftBankMesh.receiveShadow = true;
  rightBankMesh.receiveShadow = true;
  group.add(leftBankMesh, rightBankMesh);

  // Layer 0: Run-Off / Gravel Aprons strictly outside kerbs with soft vertex-colour transition (no hard seam)
  const runoffTex = createRunoffTexture(track.biome, anisotropy);
  const runoffRepeat = Math.max(1, Math.round(totalLength / 10));
  const runoffMat = new THREE.MeshStandardMaterial({
    map: runoffTex,
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.14,
    vertexColors: true,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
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
  leftRunoffMesh.receiveShadow = true;
  rightRunoffMesh.receiveShadow = true;
  group.add(leftRunoffMesh, rightRunoffMesh);

  // Layer 1: Matte Worn Asphalt Road Surface (1024x1024 desktop / 512x512 mobile + 50m macro wear)
  const asphaltMaps = createAsphaltMaps(anisotropy, isMobile ? 512 : 1024);
  const asphaltMacroTex = createAsphaltMacroTexture(anisotropy);
  const asphaltRepeatV = Math.max(1, Math.round(totalLength / 4.0));
  const asphaltRepeatU = track.trackWidth / 4.0;
  const asphaltMacroRepeatV = Math.max(1, Math.round(totalLength / 50.0));
  const asphaltMat = new THREE.MeshStandardMaterial({
    map: asphaltMaps.map,
    normalMap: asphaltMaps.normalMap,
    normalScale: new THREE.Vector2(0.82, 0.82),
    roughnessMap: asphaltMaps.roughnessMap,
    roughness: 0.92,
    metalness: 0.0,
    envMapIntensity: 0.18,
  });
  asphaltMat.customProgramCacheKey = () => 'asphalt_macro_v1';
  asphaltMat.onBeforeCompile = (shader) => {
    shader.uniforms.uMacroMap = { value: asphaltMacroTex };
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
roughnessFactor = clamp( roughnessFactor * mix( 0.88, 1.04, macroTexel.a ), 0.78, 1.0 );`
      );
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
  const kerbRepeat = Math.max(1, Math.round(totalLength / 5.5));
  const kerbMat = new THREE.MeshStandardMaterial({
    map: kerbTex,
    roughness: 0.86,
    metalness: 0.0,
    envMapIntensity: 0.18,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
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

  // Continuous Metallic Armco / FIA Concrete Safety Walls
  const barrierTex = createBarrierTexture(anisotropy);
  const barrierRepeat = Math.max(1, Math.round(totalLength / 8));
  const barrierMat = new THREE.MeshStandardMaterial({
    map: barrierTex,
    roughness: 0.45,
    metalness: 0.42,
    side: THREE.DoubleSide,
  });
  const leftWallGeo = createBarrierWallGeometry(
    samples,
    normals,
    binormals,
    arcLengths,
    totalLength,
    -halfWidth - 4.35,
    -halfWidth - 4.9,
    1.15,
    barrierRepeat
  );
  const rightWallGeo = createBarrierWallGeometry(
    samples,
    normals,
    binormals,
    arcLengths,
    totalLength,
    halfWidth + 4.9,
    halfWidth + 4.35,
    1.15,
    barrierRepeat
  );
  group.add(new THREE.Mesh(leftWallGeo, barrierMat));
  group.add(new THREE.Mesh(rightWallGeo, barrierMat));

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
    group.add(slotGroup);
  }

  // Trackside Floodlight Towers (outside the safety barrier, lighter density on mobile)
  const poleCount = isMobile
    ? Math.max(24, Math.round(totalLength / 135))
    : Math.max(48, Math.round(totalLength / 68));
  const poleGeo = new THREE.BoxGeometry(0.36, 7.2, 0.36);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.45, metalness: 0.7 });
  const poles = new THREE.InstancedMesh(poleGeo, poleMat, poleCount * 2);

  const headGeo = new THREE.BoxGeometry(1.6, 0.42, 0.65);
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfff4d6 });
  const heads = new THREE.InstancedMesh(headGeo, headMat, poleCount * 2);

  const dummy = new THREE.Object3D();
  let instIdx = 0;
  for (let i = 0; i < poleCount; i++) {
    const sIdx = Math.floor((i / poleCount) * sampleCount);
    const p = samples[sIdx];
    const t = tangents[sIdx];
    const right = new THREE.Vector3().crossVectors(t, up).normalize();

    [-1, 1].forEach((side) => {
      const pos = p.clone().addScaledVector(right, side * (halfWidth + 5.3));
      const yaw = Math.atan2(t.x, t.z);

      dummy.position.set(pos.x, pos.y + 3.5, pos.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.updateMatrix();
      poles.setMatrixAt(instIdx, dummy.matrix);

      dummy.position.set(pos.x - right.x * side * 0.45, pos.y + 7.1, pos.z - right.z * side * 0.45);
      dummy.rotation.set(0, yaw + (side > 0 ? Math.PI / 2 : -Math.PI / 2), 0);
      dummy.updateMatrix();
      heads.setMatrixAt(instIdx, dummy.matrix);

      instIdx++;
    });
  }
  poles.instanceMatrix.needsUpdate = true;
  heads.instanceMatrix.needsUpdate = true;
  group.add(poles, heads);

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

  brakingSigns.slice(0, 30).forEach((s) => {
    const signGroup = new THREE.Group();
    signGroup.position.set(s.pos.x, s.pos.y, s.pos.z);
    signGroup.rotation.y = s.yaw;

    const post = new THREE.Mesh(signPostGeo, signPostMat);
    post.position.y = 0.7;
    const board = new THREE.Mesh(
      signBoardGeo,
      new THREE.MeshBasicMaterial({ map: signTexMap[s.dist] })
    );
    board.position.y = 1.6;
    signGroup.add(post, board);
    group.add(signGroup);
  });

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
  group.add(bridgeGroup);

  // Main Grandstand, Corner Grandstands, Crowd Spectators & Pit Paddock Complex
  const startPos = samples[0];
  const startTan = tangents[0];
  const straightIdx = Math.max(4, Math.round((20 / totalLength) * sampleCount)) % sampleCount;
  const straightCenter = samples[straightIdx];
  const straightTan = tangents[straightIdx];
  const straightRight = binormals[straightIdx].clone();

  const standBaseMat = new THREE.MeshStandardMaterial({ color: 0x202632, roughness: 0.7, metalness: 0.3 });
  const tierMat = new THREE.MeshStandardMaterial({ color: 0x333b4a, roughness: 0.65 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0x181c24, roughness: 0.35, metalness: 0.65 });
  const standTrimMat = new THREE.MeshBasicMaterial({ color: 0xe10600 });

  const crowdTransforms: Array<{ pos: THREE.Vector3; yaw: number; colorHex: number }> = [];
  const jerseyPalette = [0xff1e1e, 0xffffff, 0x3b82f6, 0xfacc15, 0x22c55e, 0xf97316, 0xe5e7eb];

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

  const addGrandstand = (
    anchor: THREE.Vector3,
    tangent: THREE.Vector3,
    sideSign: number,
    length: number,
    tierCount: number,
    hasRoof: boolean
  ) => {
    const rightVec = new THREE.Vector3().crossVectors(tangent, up).normalize();
    const standPos = anchor.clone().addScaledVector(rightVec, sideSign * (halfWidth + 10.5));
    const yaw = Math.atan2(tangent.x, tangent.z);

    const stand = new THREE.Group();
    stand.position.copy(standPos);
    stand.rotation.y = yaw;

    // Local +X equals -rightVec, so stepping AWAY from track is always -sideSign
    const stepDir = -sideSign;
    for (let t = 0; t < tierCount; t++) {
      const h = 1.0 + t * 1.1;
      const tier = new THREE.Mesh(new THREE.BoxGeometry(2.2, h, length), tierMat);
      tier.position.set(stepDir * (t * 2.0), h / 2, 0);
      stand.add(tier);

      // Dense seated spectators along each rising tier facing the track (lighter on mobile)
      const stepZ = isMobile ? 2.6 : 1.35;
      for (let z = -length / 2 + 1.2; z <= length / 2 - 1.2; z += stepZ) {
        if (Math.abs(z % 16) < 0.9) continue;
        const localX = stepDir * (t * 2.0) + (Math.random() - 0.5) * 0.3;
        const localZ = z + (Math.random() - 0.5) * 0.25;
        const worldPt = new THREE.Vector3(localX, h + 0.48, localZ)
          .applyAxisAngle(up, yaw)
          .add(standPos);
        const cIdx = Math.floor(Math.abs(z * 13 + t * 7) % jerseyPalette.length);
        crowdTransforms.push({
          pos: worldPt,
          yaw: yaw + (sideSign < 0 ? -Math.PI / 2 : Math.PI / 2),
          colorHex: jerseyPalette[cIdx],
        });
      }
    }

    if (hasRoof) {
      const roof = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.42, length + 2), canopyMat);
      roof.position.set(stepDir * 3.1, 8.6, 0);
      roof.rotation.z = stepDir * -0.14;
      stand.add(roof);

      const trim = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.38, length + 2), standTrimMat);
      trim.position.set(-stepDir * 2.0, 7.85, 0);
      stand.add(trim);
    }

    group.add(stand);
  };

  // Main Start/Finish Grandstand (right beside the start grid)
  addGrandstand(straightCenter, straightTan, -1, 68, 4, true);

  // Full Start-to-End Continuous Perimeter Bleacher Stands & Crowds all around the circuit
  const bleacherStep = isMobile
    ? Math.max(18, Math.round((210 / totalLength) * sampleCount))
    : Math.max(12, Math.round((105 / totalLength) * sampleCount));
  const majorCornerStep = bleacherStep * 3;
  for (let sIdx = bleacherStep; sIdx < sampleCount - Math.floor(bleacherStep * 0.7); sIdx += bleacherStep) {
    const p = samples[sIdx];
    const t = tangents[sIdx];
    const rVec = new THREE.Vector3().crossVectors(t, up).normalize();
    const isMajorCorner = sIdx % majorCornerStep < bleacherStep;

    [-1, 1].forEach((side) => {
      const testPt = p.clone().addScaledVector(rVec, side * (halfWidth + 13));
      if (isClearOfTrack(testPt.x, testPt.z, halfWidth + 8.5)) {
        addGrandstand(p, t, side, isMajorCorner ? 34 : 26, isMajorCorner ? 4 : 3, isMajorCorner);
      }
    });
  }

  // Render All Spectators + Team Flags in 3 Instanced Draw Calls
  if (crowdTransforms.length > 0) {
    const bodyGeo = new THREE.BoxGeometry(0.56, 0.88, 0.42);
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.55,
      metalness: 0.05,
    });
    const bodies = new THREE.InstancedMesh(bodyGeo, bodyMat, crowdTransforms.length);

    const headGeo = new THREE.SphereGeometry(0.2, 6, 6);
    const headMat = new THREE.MeshStandardMaterial({ color: 0xf1cfb4, roughness: 0.65 });
    const heads = new THREE.InstancedMesh(headGeo, headMat, crowdTransforms.length);

    const flagIndices: number[] = [];
    const colorObj = new THREE.Color();
    crowdTransforms.forEach((spec, idx) => {
      dummy.position.copy(spec.pos);
      dummy.rotation.set(0, spec.yaw, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      bodies.setMatrixAt(idx, dummy.matrix);
      bodies.setColorAt(idx, colorObj.setHex(spec.colorHex));

      dummy.position.set(spec.pos.x, spec.pos.y + 0.62, spec.pos.z);
      dummy.updateMatrix();
      heads.setMatrixAt(idx, dummy.matrix);

      if (idx % 18 === 0) flagIndices.push(idx);
    });
    bodies.instanceMatrix.needsUpdate = true;
    if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true;
    heads.instanceMatrix.needsUpdate = true;
    group.add(bodies, heads);

    if (flagIndices.length > 0) {
      const flagGeo = new THREE.BoxGeometry(0.06, 0.9, 1.15);
      const flagMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const flags = new THREE.InstancedMesh(flagGeo, flagMat, flagIndices.length);
      flagIndices.forEach((cIdx, fIdx) => {
        const spec = crowdTransforms[cIdx];
        dummy.position.set(spec.pos.x, spec.pos.y + 1.3, spec.pos.z);
        dummy.rotation.set(0, spec.yaw + 0.35, 0.12);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        flags.setMatrixAt(fIdx, dummy.matrix);
        flags.setColorAt(fIdx, colorObj.setHex(spec.colorHex));
      });
      flags.instanceMatrix.needsUpdate = true;
      if (flags.instanceColor) flags.instanceColor.needsUpdate = true;
      group.add(flags);
    }
  }

  // FIA Catch-Fencing along Main Straight Barrier
  const fenceGeo = new THREE.PlaneGeometry(66, 2.2);
  const fenceMat = new THREE.MeshBasicMaterial({
    color: 0x94a3b8,
    transparent: true,
    opacity: 0.22,
    side: THREE.DoubleSide,
  });
  const leftFence = new THREE.Mesh(fenceGeo, fenceMat);
  leftFence.position
    .copy(straightCenter)
    .addScaledVector(straightRight, -(halfWidth + 4.6));
  leftFence.position.y += 2.25;
  leftFence.rotation.y = Math.atan2(straightTan.x, straightTan.z) + Math.PI / 2;
  group.add(leftFence);

  // Pit Paddock Complex with Garage Bay Doors
  const paddock = new THREE.Group();
  paddock.position
    .copy(straightCenter)
    .addScaledVector(straightRight, halfWidth + 14.0);
  paddock.rotation.y = Math.atan2(straightTan.x, straightTan.z);

  const pitWall = new THREE.Mesh(new THREE.BoxGeometry(9.5, 6.2, 58), standBaseMat);
  pitWall.position.y = 3.1;
  paddock.add(pitWall);

  const bayMat = new THREE.MeshStandardMaterial({ color: 0x0d1016, roughness: 0.8 });
  for (let b = -22; b <= 22; b += 7.4) {
    const bay = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.5, 5.2), bayMat);
    bay.position.set(-4.78, 1.25, b);
    paddock.add(bay);
  }

  const glassStrip = new THREE.Mesh(
    new THREE.BoxGeometry(9.65, 1.6, 54),
    new THREE.MeshStandardMaterial({ color: 0x223654, emissive: 0x102036, roughness: 0.15, metalness: 0.85 })
  );
  glassStrip.position.y = 4.2;
  paddock.add(glassStrip);

  const paddockRoofAccent = new THREE.Mesh(
    new THREE.BoxGeometry(9.9, 0.35, 58.4),
    standTrimMat
  );
  paddockRoofAccent.position.y = 6.25;
  paddock.add(paddockRoofAccent);
  group.add(paddock);

  // 7 Accurate Pit Stop Stations distributed evenly around the scaled circuit
  const pitStations: PitStation[] = [];
  const pitFractions = [0.014, 0.155, 0.30, 0.445, 0.59, 0.735, 0.88];
  const pitSampleIndices = pitFractions.map((f) => Math.round(f * sampleCount) % sampleCount);
  const pitExitSteps = Math.max(4, Math.round((34 / totalLength) * sampleCount));
  const pitTextures: THREE.CanvasTexture[] = [];

  const createPitApronTexture = (): THREE.CanvasTexture => {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#1b1f28';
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

    if (showPitBox && pitApronTex) {
      const pitGroup = new THREE.Group();
      pitGroup.position.copy(pos);
      pitGroup.rotation.y = heading;

      // Dedicated Asphalt Pit Lane + Painted Pit Box Stall (flush outside kerb)
      const apron = new THREE.Mesh(
        new THREE.PlaneGeometry(2.6, 24),
        new THREE.MeshStandardMaterial({
          map: pitApronTex,
          roughness: 0.65,
          metalness: 0.08,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        })
      );
      apron.rotation.x = -Math.PI / 2;
      apron.position.y = ROAD_SURFACE_OFFSET;
      // Flip apron UVs if mounted on left side so dashed line stays facing track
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

      // Overhead Pit Number & Status Signboard
      const signTex = createBannerTexture(`PIT 0${idx + 1} · SERVICE`);
      pitTextures.push(signTex);
      const signBoard = new THREE.Mesh(
        new THREE.BoxGeometry(2.8, 0.56, 0.14),
        new THREE.MeshBasicMaterial({ map: signTex })
      );
      signBoard.position.set(side * 2.55, 3.35, 1.5);
      shelter.add(signBoard);

      // Pit Speed Limit "50" Board at Pit Entry
      const speedTex = createBrakingSignTexture('50');
      pitTextures.push(speedTex);
      const speedBoard = new THREE.Mesh(
        new THREE.BoxGeometry(0.85, 0.85, 0.08),
        new THREE.MeshBasicMaterial({ map: speedTex })
      );
      speedBoard.position.set(side * 1.1, 1.8, -10.5);
      shelter.add(speedBoard);

      pitGroup.add(shelter);
      group.add(pitGroup);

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

  // Biome-Specific Realistic Scenery (Trees with clearance check, Mountains, Desert Buttes, Skyline)
  const sceneryMult = isMobile ? 0.5 : 1;
  const addTreeRing = (count: number, minRadius: number, foliageColor: number) => {
    const targetCount = Math.max(12, Math.round(count * sceneryMult));
    const validPositions: Array<{ x: number; z: number; s: number; rot: number }> = [];
    for (let i = 0; i < targetCount; i++) {
      const angle = (i / targetCount) * Math.PI * 2;
      const r = minRadius + (i % 5) * 95;
      const x = Math.cos(angle) * r + trackCenterX;
      const z = Math.sin(angle) * r + trackCenterZ;
      if (isClearOfTrack(x, z, halfWidth + 28)) {
        validPositions.push({ x, z, s: 1.0 + (i % 3) * 0.3, rot: i * 0.7 });
      }
    }
    if (validPositions.length === 0) return;

    const trunkGeo = new THREE.CylinderGeometry(0.45, 0.65, 4.2, 6);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b382a, roughness: 0.9 });
    const crownLowerGeo = new THREE.ConeGeometry(3.4, 7.5, 7);
    const crownUpperGeo = new THREE.ConeGeometry(2.4, 6.0, 7);
    const crownMat = new THREE.MeshStandardMaterial({ color: foliageColor, roughness: 0.85, flatShading: true });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, validPositions.length);
    const lowerCrowns = new THREE.InstancedMesh(crownLowerGeo, crownMat, validPositions.length);
    const upperCrowns = new THREE.InstancedMesh(crownUpperGeo, crownMat, validPositions.length);

    validPositions.forEach((tp, idx) => {
      dummy.position.set(tp.x, groundY + 0.35 + 1.8 * tp.s, tp.z);
      dummy.rotation.set(0, tp.rot, 0);
      dummy.scale.setScalar(tp.s);
      dummy.updateMatrix();
      trunks.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(tp.x, groundY + 0.35 + 6.8 * tp.s, tp.z);
      dummy.updateMatrix();
      lowerCrowns.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(tp.x, groundY + 0.35 + 10.6 * tp.s, tp.z);
      dummy.updateMatrix();
      upperCrowns.setMatrixAt(idx, dummy.matrix);
    });
    trunks.instanceMatrix.needsUpdate = true;
    lowerCrowns.instanceMatrix.needsUpdate = true;
    upperCrowns.instanceMatrix.needsUpdate = true;
    group.add(trunks, lowerCrowns, upperCrowns);
  };

  if (track.biome === 'alpine') {
    const peakCount = isMobile ? 14 : 28;
    const peakGeo = new THREE.ConeGeometry(210, 320, 6);
    const peakMat = new THREE.MeshStandardMaterial({ color: 0x26313f, roughness: 0.9, flatShading: true });
    const peaks = new THREE.InstancedMesh(peakGeo, peakMat, peakCount);
    for (let i = 0; i < peakCount; i++) {
      const angle = (i / peakCount) * Math.PI * 2;
      const radius = maxRadius + 320 + (i % 3) * 180;
      dummy.position.set(
        trackCenterX + Math.cos(angle) * radius,
        115 + (i % 4) * 32,
        trackCenterZ + Math.sin(angle) * radius
      );
      dummy.rotation.set(0, angle * 1.7, 0);
      const scale = 0.9 + (i % 3) * 0.4;
      dummy.scale.set(scale, scale * 1.1, scale);
      dummy.updateMatrix();
      peaks.setMatrixAt(i, dummy.matrix);
    }
    peaks.instanceMatrix.needsUpdate = true;
    group.add(peaks);
    addTreeRing(96, maxRadius + 120, 0x25422c);
  } else if (track.biome === 'night-marina') {
    const towerCount = isMobile ? 16 : 30;
    const towerGeo = new THREE.BoxGeometry(52, 190, 52);
    const towerMat = new THREE.MeshStandardMaterial({
      color: 0x182032,
      emissive: 0x101c30,
      roughness: 0.35,
      metalness: 0.65,
    });
    const towers = new THREE.InstancedMesh(towerGeo, towerMat, towerCount);
    for (let i = 0; i < towerCount; i++) {
      const angle = (i / towerCount) * Math.PI * 2;
      const radius = maxRadius + 160 + (i % 4) * 110;
      const hScale = 0.55 + ((i * 7) % 10) * 0.14;
      dummy.position.set(
        trackCenterX + Math.cos(angle) * radius,
        (190 * hScale) / 2 - 1,
        trackCenterZ + Math.sin(angle) * radius
      );
      dummy.rotation.set(0, angle, 0);
      dummy.scale.set(1, hScale, 1);
      dummy.updateMatrix();
      towers.setMatrixAt(i, dummy.matrix);
    }
    towers.instanceMatrix.needsUpdate = true;
    group.add(towers);
  } else if (track.biome === 'desert') {
    const butteCount = isMobile ? 12 : 24;
    const butteGeo = new THREE.CylinderGeometry(72, 135, 110, 7);
    const butteMat = new THREE.MeshStandardMaterial({ color: 0x6b4b32, roughness: 0.95, flatShading: true });
    const buttes = new THREE.InstancedMesh(butteGeo, butteMat, butteCount);
    for (let i = 0; i < butteCount; i++) {
      const angle = (i / butteCount) * Math.PI * 2;
      const radius = maxRadius + 240 + (i % 4) * 140;
      dummy.position.set(
        trackCenterX + Math.cos(angle) * radius,
        46,
        trackCenterZ + Math.sin(angle) * radius
      );
      dummy.rotation.set(0, angle * 1.3, 0);
      dummy.scale.set(1 + (i % 2) * 0.4, 0.7 + (i % 3) * 0.35, 1);
      dummy.updateMatrix();
      buttes.setMatrixAt(i, dummy.matrix);
    }
    buttes.instanceMatrix.needsUpdate = true;
    group.add(buttes);
  } else if (track.biome === 'parkland') {
    addTreeRing(110, maxRadius + 110, 0x2c4f2b);
  } else {
    // Coastal & cliffs
    addTreeRing(88, maxRadius + 115, 0x284729);
  }

  // Start/Finish Gantry & Starting Lights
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

  // 5 FIA Starting Lights
  const startLights: THREE.Mesh[] = [];
  for (let i = 0; i < 5; i++) {
    const lightMat = new THREE.MeshStandardMaterial({
      color: 0x2a0808,
      emissive: 0x000000,
      roughness: 0.2,
    });
    const lightBulb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 10), lightMat);
    lightBulb.position.set((i - 2) * 1.15, 5.85, 0.56);
    gantryGroup.add(lightBulb);
    startLights.push(lightBulb);
  }

  group.add(gantryGroup);

  const dispose = () => {
    const textures = [
      skyTex,
      haloTex,
      terrainTex,
      runoffTex,
      asphaltMaps.map,
      asphaltMaps.normalMap,
      asphaltMaps.roughnessMap,
      asphaltMacroTex,
      edgeTex,
      kerbTex,
      barrierTex,
      checkerTex,
      bannerTex,
      ...pitTextures,
      ...Object.values(signTexMap),
    ];
    textures.forEach((t) => t.dispose());
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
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
    sampleAtArcLength,
    dispose,
  };
}
