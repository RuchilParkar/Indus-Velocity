import * as THREE from 'three';
import { GraphicsQuality, LegacyWeatherFlag, TimeOfDay, TrackBiome } from '../types/game';

const TEXTURE_CACHE = new Map<string, THREE.Texture>();

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clampAnisotropy(
  maxSupported: number,
  isMobile: boolean,
  quality: GraphicsQuality = 'Medium'
): number {
  const target = isMobile || quality === 'Low' ? 4 : quality === 'Medium' ? 8 : 16;
  return Math.max(1, Math.min(Math.max(1, maxSupported), target));
}

export function getPresetTexSize(quality: GraphicsQuality, highSize = 1024): number {
  if (quality === 'Ultra') return Math.min(2048, Math.max(highSize, 1024));
  if (quality === 'High') return highSize;
  if (quality === 'Medium') return Math.min(1024, highSize);
  return Math.min(512, highSize);
}

export function getCachedTextureMemoryBytes(): number {
  let bytes = 0;
  TEXTURE_CACHE.forEach((tex) => {
    const img = tex.image as { width?: number; height?: number } | undefined;
    const w = img?.width ?? 64;
    const h = img?.height ?? 64;
    bytes += Math.round(w * h * 4 * 1.333);
  });
  return bytes;
}

export function getCachedTextureCount(): number {
  return TEXTURE_CACHE.size;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement | null, CanvasRenderingContext2D | null] {
  if (typeof document === 'undefined') return [null, null];
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return [canvas, canvas.getContext('2d')];
}

function registerCached(
  key: string,
  canvas: HTMLCanvasElement | null,
  srgb: boolean,
  anisotropy = 4,
  repeat = true
): THREE.Texture {
  const existing = TEXTURE_CACHE.get(key);
  if (existing) {
    if (anisotropy > existing.anisotropy) {
      existing.anisotropy = anisotropy;
    }
    return existing;
  }

  let tex: THREE.Texture;
  if (canvas) {
    tex = new THREE.CanvasTexture(canvas);
  } else {
    const data = new Uint8Array([128, 128, 128, 255]);
    tex = new THREE.DataTexture(data, 1, 1);
    tex.needsUpdate = true;
  }
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = anisotropy;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.userData.sharedCached = true;
  TEXTURE_CACHE.set(key, tex);
  return tex;
}

function heightToNormalCanvas(
  heights: Float32Array,
  size: number,
  strength: number
): HTMLCanvasElement | null {
  const [canvas, ctx] = makeCanvas(size, size);
  if (!canvas || !ctx) return null;
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (heights[y * size + xp] - heights[y * size + xm]) * strength;
      const dy = (heights[yp * size + x] - heights[ym * size + x]) * strength;
      const inv = 1 / Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      d[i] = Math.round(((-dx * inv) * 0.5 + 0.5) * 255);
      d[i + 1] = Math.round(((-dy * inv) * 0.5 + 0.5) * 255);
      d[i + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

// ---------- CAR TEXTURES ----------

export function getPaintFlakeNormalMap(quality: GraphicsQuality, anisotropy = 4): THREE.Texture {
  const size = quality === 'High' || quality === 'Ultra' ? 512 : 256;
  const key = `car-flake-nrm-v2-${size}`;
  if (TEXTURE_CACHE.has(key)) return TEXTURE_CACHE.get(key)!;
  const rng = mulberry32(4117);
  const cell = size === 512 ? 3 : 2;
  const gridW = Math.ceil(size / cell);
  const cellTilts = new Float32Array(gridW * gridW);
  for (let i = 0; i < cellTilts.length; i++) {
    // Discrete metallic flake orientation per micro-cell (zero single-pixel aliasing)
    cellTilts[i] = (rng() - 0.5) * 0.85;
  }
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const gy = Math.floor(y / cell) % gridW;
    for (let x = 0; x < size; x++) {
      const gx = Math.floor(x / cell) % gridW;
      h[y * size + x] = cellTilts[gy * gridW + gx];
    }
  }
  const nCanvas = heightToNormalCanvas(h, size, 1.45);
  const tex = registerCached(key, nCanvas, false, anisotropy, true);
  tex.repeat.set(14, 14);
  return tex;
}

export function getRainLightEmissiveMap(quality: GraphicsQuality, anisotropy = 4): THREE.Texture {
  const size = quality === 'High' || quality === 'Ultra' ? 128 : 64;
  const key = `emissive-rain-light-${size}`;
  if (TEXTURE_CACHE.has(key)) return TEXTURE_CACHE.get(key)!;
  const [canvas, ctx] = makeCanvas(size, size);
  if (ctx) {
    ctx.fillStyle = '#080000';
    ctx.fillRect(0, 0, size, size);
    const cols = 4;
    const rows = 5;
    const pad = size * 0.1;
    const cellW = (size - pad * 2) / cols;
    const cellH = (size - pad * 2) / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cx = pad + (c + 0.5) * cellW;
        const cy = pad + (r + 0.5) * cellH;
        const rad = Math.min(cellW, cellH) * 0.34;
        const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(0.65, '#ff4d2e');
        grad.addColorStop(1, '#2a0000');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  return registerCached(key, canvas, true, anisotropy, false);
}

export function getBrakeDiscEmissiveMap(quality: GraphicsQuality, anisotropy = 4): THREE.Texture {
  const size = quality === 'High' || quality === 'Ultra' ? 256 : 128;
  const key = `emissive-brake-disc-${size}`;
  if (TEXTURE_CACHE.has(key)) return TEXTURE_CACHE.get(key)!;
  const [canvas, ctx] = makeCanvas(size, size);
  if (ctx) {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, size, size);
    const c = size * 0.5;
    // Radial thermal band: cool hub, hottest friction ring, cooler outer rim
    const grad = ctx.createRadialGradient(c, c, size * 0.16, c, c, size * 0.48);
    grad.addColorStop(0, '#000000');
    grad.addColorStop(0.28, '#2b0800');
    grad.addColorStop(0.55, '#ff9233');
    grad.addColorStop(0.82, '#ff4d00');
    grad.addColorStop(1, '#1a0400');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(c, c, size * 0.48, 0, Math.PI * 2);
    ctx.fill();
    // Subtle cooling slots
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = Math.max(1.5, size * 0.012);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(c + Math.cos(a) * size * 0.24, c + Math.sin(a) * size * 0.24);
      ctx.lineTo(c + Math.cos(a + 0.18) * size * 0.46, c + Math.sin(a + 0.18) * size * 0.46);
      ctx.stroke();
    }
  }
  return registerCached(key, canvas, true, anisotropy, false);
}

export function getStartLightEmissiveMap(quality: GraphicsQuality, anisotropy = 4): THREE.Texture {
  const size = quality === 'High' || quality === 'Ultra' ? 128 : 64;
  const key = `emissive-start-light-${size}`;
  if (TEXTURE_CACHE.has(key)) return TEXTURE_CACHE.get(key)!;
  const [canvas, ctx] = makeCanvas(size, size);
  if (ctx) {
    ctx.fillStyle = '#0a0000';
    ctx.fillRect(0, 0, size, size);
    const c = size * 0.5;
    const grad = ctx.createRadialGradient(c, c, 0, c, c, size * 0.46);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.55, '#ff2a1a');
    grad.addColorStop(0.9, '#660800');
    grad.addColorStop(1, '#080000');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(c, c, size * 0.46, 0, Math.PI * 2);
    ctx.fill();
  }
  return registerCached(key, canvas, true, anisotropy, false);
}

export function getLampEmissiveMap(quality: GraphicsQuality, anisotropy = 4): THREE.Texture {
  const size = quality === 'High' || quality === 'Ultra' ? 256 : 128;
  const key = `emissive-night-lamp-${size}`;
  if (TEXTURE_CACHE.has(key)) return TEXTURE_CACHE.get(key)!;
  const [canvas, ctx] = makeCanvas(size, size);
  if (ctx) {
    ctx.fillStyle = '#12141a';
    ctx.fillRect(0, 0, size, size);
    const cols = 6;
    const rows = 2;
    const padX = size * 0.06;
    const padY = size * 0.14;
    const cw = (size - padX * 2) / cols;
    const ch = (size - padY * 2) / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = padX + c * cw + cw * 0.1;
        const y = padY + r * ch + ch * 0.1;
        ctx.fillStyle = '#fff5dc';
        ctx.fillRect(x, y, cw * 0.8, ch * 0.8);
      }
    }
  }
  return registerCached(key, canvas, true, anisotropy, false);
}

export function getCarbonWeaveTexture(quality: GraphicsQuality, anisotropy = 4): THREE.Texture {
  const size = quality === 'High' || quality === 'Ultra' ? 512 : 256;
  const key = `car-carbon-${size}`;
  if (TEXTURE_CACHE.has(key)) return TEXTURE_CACHE.get(key)!;
  const [canvas, ctx] = makeCanvas(size, size);
  if (ctx) {
    ctx.fillStyle = '#111318';
    ctx.fillRect(0, 0, size, size);
    const cell = quality === 'High' || quality === 'Ultra' ? 16 : 8;
    for (let y = 0; y < size; y += cell) {
      for (let x = 0; x < size; x += cell) {
        const phase = ((x + y) / cell) % 2 === 0;
        const grad = ctx.createLinearGradient(x, y, x + cell, y + cell);
        if (phase) {
          grad.addColorStop(0, '#1e222b');
          grad.addColorStop(0.5, '#2b303c');
          grad.addColorStop(1, '#12151c');
        } else {
          grad.addColorStop(0, '#0f1117');
          grad.addColorStop(0.5, '#1b1f27');
          grad.addColorStop(1, '#252a35');
        }
        ctx.fillStyle = grad;
        ctx.fillRect(x, y, cell, cell);
      }
    }
  }
  const tex = registerCached(key, canvas, true, anisotropy, true);
  tex.repeat.set(6, 6);
  return tex;
}

export function getTyreTreadNormalMap(
  quality: GraphicsQuality,
  anisotropy = 4,
  isWetTread = false
): THREE.Texture {
  const size = quality === 'High' || quality === 'Ultra' ? 512 : 256;
  const key = `car-tyre-nrm-${isWetTread ? 'wet' : 'slick'}-${size}`;
  if (TEXTURE_CACHE.has(key)) return TEXTURE_CACHE.get(key)!;
  const rng = mulberry32(isWetTread ? 9907 : 9901);
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    // Circumferential faint rubber grain & mould seam lines (or deep wet grooves)
    const groove1 = Math.abs(v - 0.34) < (isWetTread ? 0.032 : 0.015) ? (isWetTread ? -0.9 : -0.35) : 0;
    const groove2 = Math.abs(v - 0.66) < (isWetTread ? 0.032 : 0.015) ? (isWetTread ? -0.9 : -0.35) : 0;
    for (let x = 0; x < size; x++) {
      let chevron = 0;
      if (isWetTread) {
        const u = x / size;
        const diag = ((u * 8 + Math.abs(v - 0.5) * 3.2) % 1 + 1) % 1;
        if (diag < 0.22 && Math.abs(v - 0.5) > 0.07) {
          chevron = -0.85;
        }
      }
      h[y * size + x] = groove1 + groove2 + chevron + (rng() - 0.5) * 0.25;
    }
  }
  const nCanvas = heightToNormalCanvas(h, size, isWetTread ? 1.85 : 1.15);
  const tex = registerCached(key, nCanvas, false, anisotropy, true);
  tex.repeat.set(4, 1);
  return tex;
}

export function getTyreRubberTexture(quality: GraphicsQuality, anisotropy = 4): THREE.Texture {
  const size = quality === 'High' || quality === 'Ultra' ? 512 : 256;
  const key = `car-tyre-albedo-${size}`;
  if (TEXTURE_CACHE.has(key)) return TEXTURE_CACHE.get(key)!;
  const rng = mulberry32(5521);
  const [canvas, ctx] = makeCanvas(size, size);
  if (ctx) {
    // Contact patch slightly dustier near edges, darker matte rubber center
    const grad = ctx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0, '#2a2b2e');
    grad.addColorStop(0.22, '#17191d');
    grad.addColorStop(0.5, '#14161a');
    grad.addColorStop(0.78, '#17191d');
    grad.addColorStop(1, '#2b2c2f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    const specks = Math.round(size * 6);
    for (let i = 0; i < specks; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const g = Math.floor(22 + rng() * 24);
      ctx.fillStyle = `rgba(${g}, ${g}, ${g + 2}, 0.32)`;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  return registerCached(key, canvas, true, anisotropy, true);
}

export function getTyreSidewallDecalTexture(
  compoundColor: string,
  compoundWord: string,
  quality: GraphicsQuality,
  anisotropy = 4
): THREE.Texture {
  const size = quality === 'High' || quality === 'Ultra' ? 512 : 256;
  const key = `tyre-sidewall-${compoundColor}-${compoundWord}-${size}`;
  if (TEXTURE_CACHE.has(key)) return TEXTURE_CACHE.get(key)!;
  const [canvas, ctx] = makeCanvas(size, size);
  if (ctx) {
    const cx = size / 2;
    const cy = size / 2;
    ctx.clearRect(0, 0, size, size);

    // Thin outer rubber dust shading ring
    ctx.strokeStyle = 'rgba(170, 165, 155, 0.14)';
    ctx.lineWidth = size * 0.04;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.45, 0, Math.PI * 2);
    ctx.stroke();

    // Dual compound colour arcs
    ctx.strokeStyle = compoundColor;
    ctx.lineWidth = size * 0.045;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.355, -0.95, 0.95);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.355, Math.PI - 0.95, Math.PI + 0.95);
    ctx.stroke();

    // Radial sidewall branding
    const drawCurvedLabel = (text: string, baseAngle: number, radius: number, color: string) => {
      ctx.save();
      ctx.fillStyle = color;
      ctx.font = `700 ${Math.round(size * 0.062)}px "Chakra Petch", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const step = 0.14;
      const start = baseAngle - ((text.length - 1) * step) / 2;
      for (let i = 0; i < text.length; i++) {
        const a = start + i * step;
        ctx.save();
        ctx.translate(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius);
        ctx.rotate(a + Math.PI / 2);
        ctx.fillText(text[i], 0, 0);
        ctx.restore();
      }
      ctx.restore();
    };

    drawCurvedLabel('APEX P-ZERO', -Math.PI / 2, size * 0.405, '#e5e7eb');
    drawCurvedLabel(compoundWord.toUpperCase(), Math.PI / 2, size * 0.405, compoundColor);
  }
  return registerCached(key, canvas, true, anisotropy, false);
}

export function getSponsorDecalTexture(
  carNumber: number,
  label: string,
  accentHex: string,
  quality: GraphicsQuality,
  anisotropy = 4
): THREE.Texture {
  const w = quality === 'High' || quality === 'Ultra' ? 512 : 256;
  const h = Math.round(w * 0.5);
  const key = `car-decal-${carNumber}-${label}-${accentHex}-${w}`;
  if (TEXTURE_CACHE.has(key)) return TEXTURE_CACHE.get(key)!;
  const [canvas, ctx] = makeCanvas(w, h);
  if (ctx) {
    ctx.clearRect(0, 0, w, h);

    // Subtle graphic chevrons + geometric mark
    ctx.fillStyle = accentHex;
    ctx.beginPath();
    ctx.moveTo(w * 0.06, h * 0.2);
    ctx.lineTo(w * 0.19, h * 0.2);
    ctx.lineTo(w * 0.14, h * 0.8);
    ctx.lineTo(w * 0.01, h * 0.8);
    ctx.closePath();
    ctx.fill();

    // Racing Number plate
    ctx.fillStyle = '#f8fafc';
    ctx.font = `900 ${Math.round(h * 0.52)}px "Chakra Petch", sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(carNumber), w * 0.22, h * 0.45);

    // Original sponsor / team wordmark
    ctx.fillStyle = '#e2e8f0';
    ctx.font = `700 ${Math.round(h * 0.18)}px sans-serif`;
    ctx.fillText(label.toUpperCase().slice(0, 14), w * 0.48, h * 0.36);

    ctx.fillStyle = accentHex;
    ctx.fillRect(w * 0.48, h * 0.54, w * 0.42, Math.max(2, h * 0.04));

    ctx.fillStyle = 'rgba(226, 232, 240, 0.82)';
    ctx.font = `600 ${Math.round(h * 0.13)}px monospace`;
    ctx.fillText('VORTEX AERO', w * 0.48, h * 0.72);
  }
  return registerCached(key, canvas, true, anisotropy, false);
}

// ---------- TRACK SURROUNDINGS & SKY TEXTURES ----------

export function getGrassDetailTexture(
  biome: TrackBiome,
  quality: GraphicsQuality,
  anisotropy = 4
): THREE.Texture {
  const size = getPresetTexSize(quality, 1024);
  const key = `grass-detail-${biome}-${size}`;
  if (TEXTURE_CACHE.has(key)) return TEXTURE_CACHE.get(key)!;
  const rng = mulberry32(3041);
  const [canvas, ctx] = makeCanvas(size, size);
  if (ctx) {
    const base =
      biome === 'alpine'
        ? '#2d4b2b'
        : biome === 'parkland'
          ? '#2e4f2a'
          : biome === 'night-marina'
            ? '#243a27'
            : biome === 'cliffs'
              ? '#354f2d'
              : '#314d29';
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, size, size);

    // Organic large patch mottling (subtle macro colour drift)
    for (let i = 0; i < 65; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const r = size * (0.06 + rng() * 0.11);
      const grad = ctx.createRadialGradient(x, y, 2, x, y, r);
      const warm = i % 2 === 0;
      const col = warm ? 'rgba(76, 114, 52, 0.14)' : 'rgba(26, 48, 24, 0.15)';
      grad.addColorStop(0, col);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Fine grass blades / turf variation
    const bladeCount = quality === 'Low' ? 4000 : quality === 'Medium' ? 9500 : 16000;
    for (let i = 0; i < bladeCount; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const len = 3 + rng() * 5;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(88, 128, 58, 0.22)' : 'rgba(26, 48, 22, 0.24)';
      ctx.fillRect(x, y, 1.5, len);
    }
  }
  return registerCached(key, canvas, true, anisotropy, true);
}

export function getGravelTextures(
  biome: TrackBiome,
  quality: GraphicsQuality,
  anisotropy = 4
): { map: THREE.Texture; normalMap: THREE.Texture } {
  const size = getPresetTexSize(quality, 1024);
  const mapKey = `gravel-map-${biome}-${size}`;
  const nrmKey = `gravel-nrm-${size}`;
  if (TEXTURE_CACHE.has(mapKey) && TEXTURE_CACHE.has(nrmKey)) {
    return {
      map: TEXTURE_CACHE.get(mapKey)!,
      normalMap: TEXTURE_CACHE.get(nrmKey)!,
    };
  }
  const rng = mulberry32(8213);
  const [canvas, ctx] = makeCanvas(size, size);
  const heights = new Float32Array(size * size);

  if (ctx) {
    ctx.fillStyle = biome === 'desert' ? '#9c7e57' : '#7b746a';
    ctx.fillRect(0, 0, size, size);
  }

  const pebbles = quality === 'Low' ? 2600 : quality === 'Medium' ? 6800 : 12000;
  for (let i = 0; i < pebbles; i++) {
    const px = Math.floor(rng() * size);
    const py = Math.floor(rng() * size);
    const rad = 1 + Math.floor(rng() * (size >= 1024 ? 3 : 2));
    const shade = Math.floor(96 + rng() * 75);
    if (ctx) {
      ctx.fillStyle =
        biome === 'desert'
          ? `rgb(${Math.min(220, shade + 28)}, ${Math.min(195, shade + 6)}, ${Math.max(40, shade - 35)})`
          : `rgb(${shade}, ${shade - 4}, ${shade - 10})`;
      ctx.fillRect(px, py, rad, rad);
    }
    const hVal = rng();
    for (let dy = 0; dy < rad; dy++) {
      for (let dx = 0; dx < rad; dx++) {
        heights[((py + dy) % size) * size + ((px + dx) % size)] = hVal;
      }
    }
  }
  const map = registerCached(mapKey, canvas, true, anisotropy, true);
  let normalMap = TEXTURE_CACHE.get(nrmKey);
  if (!normalMap) {
    const nCanvas = heightToNormalCanvas(heights, size, 1.9);
    normalMap = registerCached(nrmKey, nCanvas, false, anisotropy, true);
  }
  return { map, normalMap };
}

export function getBarrierTexture(quality: GraphicsQuality, anisotropy = 4): THREE.Texture {
  const w = quality === 'High' || quality === 'Ultra' ? 1024 : 512;
  const h = Math.round(w * 0.5);
  const key = `barrier-concrete-${w}`;
  if (TEXTURE_CACHE.has(key)) return TEXTURE_CACHE.get(key)!;
  const rng = mulberry32(1904);
  const [canvas, ctx] = makeCanvas(w, h);
  if (ctx) {
    // Weathered FIA concrete block gradient + lower tire-scuff dirt
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#cfd5de');
    grad.addColorStop(0.18, '#b4bcc8');
    grad.addColorStop(0.76, '#939ba8');
    grad.addColorStop(1, '#585e68');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Concrete grain noise & horizontal Armco rib
    for (let i = 0; i < w * 4; i++) {
      const gx = rng() * w;
      const gy = rng() * h;
      ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(20,24,30,0.08)';
      ctx.fillRect(gx, gy, 2, 2);
    }

    // Horizontal red/white safety striping along top rail
    ctx.fillStyle = '#d9140e';
    ctx.fillRect(0, 0, w * 0.5, h * 0.11);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(w * 0.5, 0, w * 0.5, h * 0.11);

    // Expansion joint seams
    ctx.fillStyle = 'rgba(15, 20, 28, 0.52)';
    ctx.fillRect(0, 0, Math.max(3, w * 0.012), h);
    ctx.fillRect(w * 0.5, 0, Math.max(2, w * 0.008), h);

    // Subtle rubber scuff marks
    for (let s = 0; s < 8; s++) {
      ctx.fillStyle = 'rgba(20, 22, 26, 0.12)';
      ctx.fillRect(rng() * w * 0.85, h * (0.45 + rng() * 0.3), w * 0.08, h * 0.06);
    }
  }
  return registerCached(key, canvas, true, anisotropy, true);
}

export function getTyreWallTexture(quality: GraphicsQuality, anisotropy = 4): THREE.Texture {
  const size = quality === 'High' || quality === 'Ultra' ? 512 : 256;
  const key = `tyre-wall-tex-${size}`;
  if (TEXTURE_CACHE.has(key)) return TEXTURE_CACHE.get(key)!;
  const [canvas, ctx] = makeCanvas(size, size);
  if (ctx) {
    ctx.fillStyle = '#181a1f';
    ctx.fillRect(0, 0, size, size);
    const rows = 4;
    const rowH = size / rows;
    for (let r = 0; r < rows; r++) {
      const y = r * rowH;
      const grad = ctx.createLinearGradient(0, y, 0, y + rowH);
      grad.addColorStop(0, '#0d0e11');
      grad.addColorStop(0.25, '#2b2e36');
      grad.addColorStop(0.7, '#1d2026');
      grad.addColorStop(1, '#0c0d10');
      ctx.fillStyle = grad;
      ctx.fillRect(0, y, size, rowH);
    }
  }
  return registerCached(key, canvas, true, anisotropy, true);
}

export function getCatchFenceTexture(quality: GraphicsQuality, anisotropy = 4): THREE.Texture {
  const size = quality === 'High' || quality === 'Ultra' ? 512 : 256;
  const key = `catch-fence-alpha-${size}`;
  if (TEXTURE_CACHE.has(key)) return TEXTURE_CACHE.get(key)!;
  const [canvas, ctx] = makeCanvas(size, size);
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const step = size / 16;
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = Math.max(1.5, size / 128);
    for (let x = 0; x <= size; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, size);
      ctx.stroke();
    }
    for (let y = 0; y <= size; y += step * 1.333) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();
    }
    // Horizontal steel tension cables
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = Math.max(2.5, size / 72);
    [size * 0.25, size * 0.6, size * 0.92].forEach((cy) => {
      ctx.beginPath();
      ctx.moveTo(0, cy);
      ctx.lineTo(size, cy);
      ctx.stroke();
    });
  }
  const tex = registerCached(key, canvas, true, anisotropy, true);
  tex.repeat.set(16, 1);
  return tex;
}

const SPONSOR_DEFS: Array<{ bg: string; fg: string; accent: string; title: string; sub: string }> = [
  { bg: '#0f172a', fg: '#f8fafc', accent: '#e10600', title: 'INDUS VELOCITY', sub: 'PRECISION · SPEED · DOMINANCE' },
  { bg: '#18181b', fg: '#f8fafc', accent: '#14b8a6', title: 'VORTEX CARBON', sub: 'AERO COMPOSITES' },
  { bg: '#0b192c', fg: '#f8fafc', accent: '#f59e0b', title: 'APEX TURBO OIL', sub: 'ZERO-FRICTION LABS' },
  { bg: '#1a1114', fg: '#f8fafc', accent: '#fb923c', title: 'HALO TELEMETRY', sub: 'PRECISIONTIMING' },
];

export function getSponsorBannerTexture(variant: number, quality: GraphicsQuality, anisotropy = 4): THREE.Texture {
  const def = SPONSOR_DEFS[Math.abs(variant) % SPONSOR_DEFS.length];
  const w = quality === 'High' || quality === 'Ultra' ? 1024 : 512;
  const h = Math.round(w * 0.25);
  const key = `sponsor-banner-${variant % SPONSOR_DEFS.length}-${w}`;
  if (TEXTURE_CACHE.has(key)) return TEXTURE_CACHE.get(key)!;
  const [canvas, ctx] = makeCanvas(w, h);
  if (ctx) {
    ctx.fillStyle = def.bg;
    ctx.fillRect(0, 0, w, h);

    // Geometric left brand emblem
    ctx.fillStyle = def.accent;
    ctx.beginPath();
    ctx.moveTo(w * 0.04, h * 0.16);
    ctx.lineTo(w * 0.11, h * 0.16);
    ctx.lineTo(w * 0.085, h * 0.84);
    ctx.lineTo(w * 0.015, h * 0.84);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = def.fg;
    ctx.font = `900 ${Math.round(h * 0.42)}px "Chakra Petch", sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.fillText(def.title, w * 0.15, h * 0.42);

    ctx.fillStyle = def.accent;
    ctx.font = `700 ${Math.round(h * 0.2)}px sans-serif`;
    ctx.fillText(def.sub, w * 0.15, h * 0.76);

    ctx.fillStyle = def.accent;
    ctx.fillRect(0, 0, w, Math.max(3, h * 0.06));
  }
  return registerCached(key, canvas, true, anisotropy, false);
}

export function getSpectatorAtlasTexture(quality: GraphicsQuality, anisotropy = 4): THREE.Texture {
  const size = quality === 'Low' ? 256 : 512;
  const key = `spectator-atlas-${size}`;
  if (TEXTURE_CACHE.has(key)) return TEXTURE_CACHE.get(key)!;
  const [canvas, ctx] = makeCanvas(size, size);
  if (ctx) {
    // 2x2 torso cloth jersey variations with subtle fabric fold + collar
    const swatches = ['#ffffff', '#e2e8f0', '#cbd5e1', '#f1f5f9'];
    const half = size / 2;
    swatches.forEach((col, i) => {
      const ox = (i % 2) * half;
      const oy = Math.floor(i / 2) * half;
      const grad = ctx.createLinearGradient(ox, oy, ox, oy + half);
      grad.addColorStop(0, col);
      grad.addColorStop(0.55, '#cbd5e1');
      grad.addColorStop(1, '#64748b');
      ctx.fillStyle = grad;
      ctx.fillRect(ox, oy, half, half);
      // Team stripe across chest
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.fillRect(ox, oy + half * 0.34, half, half * 0.14);
    });
  }
  return registerCached(key, canvas, true, anisotropy, false);
}

export function getVegetationBillboardTexture(
  biome: TrackBiome,
  quality: GraphicsQuality,
  anisotropy = 4
): THREE.Texture {
  const size = quality === 'Low' ? 256 : 512;
  const key = `veg-billboard-${biome}-${size}`;
  if (TEXTURE_CACHE.has(key)) return TEXTURE_CACHE.get(key)!;
  const [canvas, ctx] = makeCanvas(size, size);
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const cx = size * 0.5;
    // Trunk
    ctx.fillStyle = '#4a3525';
    ctx.fillRect(cx - size * 0.045, size * 0.45, size * 0.09, size * 0.52);

    if (biome === 'coastal' || biome === 'desert') {
      // Palm frond starburst silhouette
      ctx.fillStyle = biome === 'desert' ? '#4a6b38' : '#2d5c2b';
      for (let a = 0; a < 7; a++) {
        const ang = (a / 7) * Math.PI * 2;
        ctx.save();
        ctx.translate(cx, size * 0.42);
        ctx.rotate(ang);
        ctx.beginPath();
        ctx.ellipse(size * 0.22, 0, size * 0.24, size * 0.075, 0.15, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    } else if (biome === 'alpine') {
      // Tall Tuscan cypress silhouette
      ctx.fillStyle = '#1f3b24';
      ctx.beginPath();
      ctx.ellipse(cx, size * 0.48, size * 0.14, size * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Full deciduous canopy cluster
      const shades = ['#214021', '#2c5228', '#386330'];
      shades.forEach((s, idx) => {
        ctx.fillStyle = s;
        ctx.beginPath();
        ctx.arc(cx + (idx - 1) * size * 0.12, size * (0.38 - (idx % 2) * 0.08), size * 0.22, 0, Math.PI * 2);
        ctx.fill();
      });
    }
  }
  return registerCached(key, canvas, true, anisotropy, false);
}

export function getNightWindowTowerTexture(quality: GraphicsQuality, anisotropy = 4): THREE.Texture {
  const size = quality === 'High' || quality === 'Ultra' ? 512 : 256;
  const key = `tokyo-tower-win-${size}`;
  if (TEXTURE_CACHE.has(key)) return TEXTURE_CACHE.get(key)!;
  const rng = mulberry32(717);
  const [canvas, ctx] = makeCanvas(size, size);
  if (ctx) {
    ctx.fillStyle = '#0e1422';
    ctx.fillRect(0, 0, size, size);
    const cols = 12;
    const rows = 24;
    const cw = size / cols;
    const rh = size / rows;
    for (let r = 1; r < rows - 1; r++) {
      for (let c = 1; c < cols - 1; c++) {
        if (rng() > 0.36) {
          const neon = rng();
          ctx.fillStyle =
            neon > 0.88
              ? '#38bdf8'
              : neon > 0.78
                ? '#f43f5e'
                : neon > 0.5
                  ? '#fde68a'
                  : '#94a3b8';
          ctx.fillRect(c * cw + cw * 0.2, r * rh + rh * 0.22, cw * 0.58, rh * 0.52);
        }
      }
    }
  }
  return registerCached(key, canvas, true, anisotropy, true);
}

export function getGradientSkyTexture(
  trackId: string,
  biome: TrackBiome,
  timeOfDay: TimeOfDay,
  weather: LegacyWeatherFlag,
  quality: GraphicsQuality
): THREE.Texture {
  const w = quality === 'High' || quality === 'Ultra' ? 2048 : quality === 'Medium' ? 1024 : 512;
  const h = w / 2;
  const key = `sky-${trackId}-${biome}-${timeOfDay}-${weather}-${w}`;
  if (TEXTURE_CACHE.has(key)) return TEXTURE_CACHE.get(key)!;
  const rng = mulberry32(911);
  const [canvas, ctx] = makeCanvas(w, h);
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    if (weather === 'wet') {
      // Dark overcast rainstorm gradient
      grad.addColorStop(0, '#141c28');
      grad.addColorStop(0.32, '#273447');
      grad.addColorStop(0.5, '#475569');
      grad.addColorStop(0.56, '#334155');
      grad.addColorStop(1, '#111827');
    } else if (biome === 'night-marina' || (trackId === 'lahore-marina' && timeOfDay === 'Evening')) {
      // Tokyo Night with Neon skyline glow
      grad.addColorStop(0, '#050816');
      grad.addColorStop(0.34, '#111834');
      grad.addColorStop(0.47, '#2b1b4a');
      grad.addColorStop(0.52, '#5e2c6b');
      grad.addColorStop(0.56, '#0d2e4a');
      grad.addColorStop(1, '#090d16');
    } else if (biome === 'alpine' && timeOfDay === 'Evening') {
      // Monza Alpine Dusk: deep cobalt zenith fading through warm terracotta-amber horizon glow
      grad.addColorStop(0, '#0f1c3a');
      grad.addColorStop(0.26, '#273a64');
      grad.addColorStop(0.41, '#7a4d62');
      grad.addColorStop(0.49, '#e08952');
      grad.addColorStop(0.54, '#f7c888');
      grad.addColorStop(0.61, '#4c4648');
      grad.addColorStop(1, '#14191e');
    } else if (biome === 'desert' || timeOfDay === 'Evening') {
      // Abu Dhabi / Sunset dramatic amber-magenta sky
      grad.addColorStop(0, '#0f1633');
      grad.addColorStop(0.28, '#2d214f');
      grad.addColorStop(0.42, '#8b3a52');
      grad.addColorStop(0.5, '#f07b3f');
      grad.addColorStop(0.54, '#ffd27a');
      grad.addColorStop(0.6, '#523b44');
      grad.addColorStop(1, '#19141d');
    } else if (biome === 'parkland') {
      // UK cool bright overcast
      grad.addColorStop(0, '#475569');
      grad.addColorStop(0.32, '#64748b');
      grad.addColorStop(0.48, '#94a3b8');
      grad.addColorStop(0.53, '#cbd5e1');
      grad.addColorStop(0.6, '#475569');
      grad.addColorStop(1, '#1e293b');
    } else if (biome === 'alpine') {
      // Monza / Italy crisp Alpine daylight sky & warm sunlit valley haze
      grad.addColorStop(0, '#133b72');
      grad.addColorStop(0.24, '#3674b5');
      grad.addColorStop(0.42, '#8ac0e3');
      grad.addColorStop(0.49, '#d6e9f2');
      grad.addColorStop(0.53, '#f7e5c6');
      grad.addColorStop(0.59, '#6c7c66');
      grad.addColorStop(1, '#1d2720');
    } else if (biome === 'cliffs') {
      // Monaco bright Riviera sea haze
      grad.addColorStop(0, '#154d94');
      grad.addColorStop(0.32, '#3b86d1');
      grad.addColorStop(0.48, '#a6d6f5');
      grad.addColorStop(0.53, '#e2f2fc');
      grad.addColorStop(0.59, '#5e83a6');
      grad.addColorStop(1, '#182b42');
    } else {
      // India hazy warm afternoon
      grad.addColorStop(0, '#1b477e');
      grad.addColorStop(0.3, '#4a7bb0');
      grad.addColorStop(0.46, '#a9c5d9');
      grad.addColorStop(0.52, '#f2d9b8');
      grad.addColorStop(0.58, '#8c7e6a');
      grad.addColorStop(1, '#26241d');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Volumetric horizon mist band + clouds
    const cloudCount = weather === 'wet' ? 56 : biome === 'parkland' ? 48 : 30;
    for (let i = 0; i < cloudCount; i++) {
      const cx = rng() * w;
      const cy = h * (0.28 + rng() * 0.24);
      const cw = w * (0.08 + rng() * 0.16);
      const ch = h * (0.015 + rng() * 0.03);
      const cGrad = ctx.createRadialGradient(cx, cy, 2, cx, cy, cw * 0.55);
      const cTint =
        weather === 'wet'
          ? 'rgba(148, 163, 184, 0.24)'
          : biome === 'desert' || timeOfDay === 'Evening'
            ? 'rgba(255, 195, 130, 0.28)'
            : biome === 'parkland'
              ? 'rgba(226, 232, 240, 0.34)'
              : 'rgba(255, 250, 240, 0.22)';
      cGrad.addColorStop(0, cTint);
      cGrad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = cGrad;
      ctx.beginPath();
      ctx.ellipse(cx, cy, cw, ch, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Tokyo neon horizon bloom spots
    if (biome === 'night-marina' && weather !== 'wet') {
      for (let i = 0; i < 16; i++) {
        const nx = (i / 16) * w;
        const ny = h * 0.51;
        const nGrad = ctx.createRadialGradient(nx, ny, 2, nx, ny, w * 0.09);
        nGrad.addColorStop(0, i % 2 === 0 ? 'rgba(56, 189, 248, 0.26)' : 'rgba(244, 63, 94, 0.24)');
        nGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = nGrad;
        ctx.fillRect(nx - w * 0.1, ny - h * 0.1, w * 0.2, h * 0.2);
      }
      for (let s = 0; s < 120; s++) {
        ctx.fillStyle = `rgba(255, 250, 235, ${0.2 + rng() * 0.45})`;
        ctx.fillRect(rng() * w, rng() * h * 0.35, 1.5, 1.5);
      }
    }
  }
  const tex = registerCached(key, canvas, true, 1, false);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  return tex;
}

export function getSteeringWheelTexture(
  accentHex: string,
  quality: GraphicsQuality,
  anisotropy = 4
): THREE.Texture {
  const size = quality === 'Low' ? 128 : 256;
  const key = `f1-wheel-oled-${accentHex}-${size}`;
  if (TEXTURE_CACHE.has(key)) return TEXTURE_CACHE.get(key)!;
  const [canvas, ctx] = makeCanvas(size, size);
  if (ctx) {
    ctx.fillStyle = '#090b10';
    ctx.fillRect(0, 0, size, size);

    // Top shift LED strip (green -> red -> blue)
    const leds = 10;
    const padX = size * 0.1;
    const step = (size * 0.8) / leds;
    for (let i = 0; i < leds; i++) {
      ctx.fillStyle = i < 4 ? '#22c55e' : i < 7 ? '#ef4444' : '#38bdf8';
      ctx.beginPath();
      ctx.arc(padX + (i + 0.5) * step, size * 0.14, size * 0.032, 0, Math.PI * 2);
      ctx.fill();
    }

    // Center telemetry OLED box
    ctx.fillStyle = '#111622';
    ctx.fillRect(size * 0.12, size * 0.24, size * 0.76, size * 0.44);
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = Math.max(2, size * 0.015);
    ctx.strokeRect(size * 0.12, size * 0.24, size * 0.76, size * 0.44);

    // Speed & gear readout graphics
    ctx.fillStyle = '#f8fafc';
    ctx.font = `bold ${Math.round(size * 0.22)}px monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('1', size * 0.5, size * 0.45);

    ctx.fillStyle = '#22c55e';
    ctx.font = `bold ${Math.round(size * 0.09)}px monospace`;
    ctx.fillText('DRS READY', size * 0.5, size * 0.61);

    // Colored rotary dial dots at lower corners
    const dialCols = ['#e10600', '#facc15', '#38bdf8'];
    dialCols.forEach((col, idx) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(size * (0.24 + idx * 0.26), size * 0.82, size * 0.065, 0, Math.PI * 2);
      ctx.fill();
    });
  }
  return registerCached(key, canvas, true, anisotropy, false);
}

export function getCarContactShadowTexture(): THREE.Texture {
  const key = 'car-contact-shadow-128';
  if (TEXTURE_CACHE.has(key)) return TEXTURE_CACHE.get(key)!;
  const [canvas, ctx] = makeCanvas(128, 256);
  if (ctx) {
    ctx.clearRect(0, 0, 128, 256);
    const grad = ctx.createRadialGradient(64, 128, 12, 64, 128, 62);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.82)');
    grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.42)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.save();
    ctx.translate(64, 128);
    ctx.scale(1, 2.0);
    ctx.translate(-64, -128);
    ctx.fillRect(0, 0, 128, 256);
    ctx.restore();
  }
  return registerCached(key, canvas, false, 1, false);
}

export type SurfaceHeightKind = 'asphalt' | 'gravel' | 'grass' | 'sand' | 'cobbles' | 'kerb';

/**
 * Generates a tileable 1K (Low/Med) or 2K (High/Ultra) linear heightmap for
 * asphalt aggregate/cracks, gravel stones, soil clumps, sand ripples, cobbles, or kerbs.
 */
export function getSurfaceHeightMap(
  kind: SurfaceHeightKind,
  quality: GraphicsQuality,
  anisotropy = 4
): THREE.Texture {
  const size = quality === 'High' || quality === 'Ultra' ? 2048 : 1024;
  const key = `surface-height-${kind}-${size}`;
  if (TEXTURE_CACHE.has(key)) return TEXTURE_CACHE.get(key)!;
  const [canvas, ctx] = makeCanvas(size, size);
  if (ctx) {
    const rng = mulberry32(kind.length * 7919 + 42);
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, size, size);
    if (kind === 'asphalt') {
      // Aggregate micro-bumps, longitudinal tyre grooves & fine cracks
      const bumps = size === 2048 ? 14000 : 6000;
      for (let i = 0; i < bumps; i++) {
        const v = Math.floor(110 + rng() * 44);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(rng() * size, rng() * size, 2, 2);
      }
      ctx.strokeStyle = 'rgba(70,70,70,0.45)';
      ctx.lineWidth = 2;
      for (let c = 0; c < 14; c++) {
        ctx.beginPath();
        let cx = rng() * size;
        let cy = rng() * size;
        ctx.moveTo(cx, cy);
        for (let s = 0; s < 5; s++) {
          cx += (rng() - 0.5) * 90;
          cy += (rng() - 0.5) * 90;
          ctx.lineTo(cx, cy);
        }
        ctx.stroke();
      }
    } else if (kind === 'gravel') {
      const stones = size === 2048 ? 9000 : 4000;
      for (let i = 0; i < stones; i++) {
        const v = Math.floor(90 + rng() * 145);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.beginPath();
        ctx.arc(rng() * size, rng() * size, 2 + rng() * 5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (kind === 'sand') {
      for (let y = 0; y < size; y += 4) {
        const wave = Math.sin((y / size) * Math.PI * 24) * 38 + 128;
        const v = Math.max(0, Math.min(255, Math.round(wave)));
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(0, y, size, 4);
      }
    } else if (kind === 'cobbles') {
      const step = size / 16;
      for (let r = 0; r < 16; r++) {
        for (let c = 0; c < 16; c++) {
          const ox = (r % 2) * (step * 0.5);
          const v = Math.floor(155 + rng() * 70);
          ctx.fillStyle = `rgb(${v},${v},${v})`;
          ctx.fillRect((c * step + ox) % size + 3, r * step + 3, step - 6, step - 6);
        }
      }
    } else if (kind === 'kerb') {
      for (let y = 0; y < size; y += 8) {
        const edge = Math.sin((y / size) * Math.PI * 16) > 0 ? 185 : 120;
        ctx.fillStyle = `rgb(${edge},${edge},${edge})`;
        ctx.fillRect(0, y, size, 8);
      }
    } else {
      // grass soil clumps
      for (let i = 0; i < 420; i++) {
        const x = rng() * size;
        const y = rng() * size;
        const rad = 12 + rng() * 34;
        const g = ctx.createRadialGradient(x, y, 2, x, y, rad);
        const v = Math.floor(150 + rng() * 80);
        g.addColorStop(0, `rgba(${v},${v},${v},0.35)`);
        g.addColorStop(1, 'rgba(128,128,128,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  return registerCached(key, canvas, false, anisotropy, true);
}
