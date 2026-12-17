import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import type { CSM } from 'three/examples/jsm/csm/CSM.js';
import { GraphicsQuality, TimeOfDay } from '../types/game';

export type UltraPbrId =
  | 'Asphalt023S'
  | 'Concrete034'
  | 'Grass001'
  | 'Gravel021'
  | 'PaintedPlaster017';

export interface UltraPbrSet {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
}

const HDRI_URL_BY_TIME: Record<TimeOfDay, string> = {
  Morning: '/assets/ultra/hdri/morning.hdr',
  Afternoon: '/assets/ultra/hdri/afternoon.hdr',
  Evening: '/assets/ultra/hdri/evening.hdr',
};

const hdriCache = new Map<TimeOfDay, Promise<THREE.DataTexture>>();
const pbrBaseCache = new Map<UltraPbrId, UltraPbrSet>();
const pbrVariantCache = new Map<string, UltraPbrSet>();
const pendingTextureLoads = new Set<Promise<void>>();

export function isMonzaUltra(trackId: string, quality: GraphicsQuality): boolean {
  return quality === 'Ultra' && trackId === 'himalayan-ridge';
}

export function loadMonzaHdri(timeOfDay: TimeOfDay): Promise<THREE.DataTexture> {
  const cached = hdriCache.get(timeOfDay);
  if (cached) return cached;

  const loader = new RGBELoader();
  loader.setDataType(THREE.HalfFloatType);

  const promise = new Promise<THREE.DataTexture>((resolve, reject) => {
    loader.load(
      HDRI_URL_BY_TIME[timeOfDay],
      (tex) => {
        tex.mapping = THREE.EquirectangularReflectionMapping;
        tex.needsUpdate = true;
        resolve(tex);
      },
      undefined,
      (err) => {
        hdriCache.delete(timeOfDay);
        reject(err);
      }
    );
  });

  hdriCache.set(timeOfDay, promise);
  return promise;
}

function loadPbrBaseSet(id: UltraPbrId): UltraPbrSet {
  const cached = pbrBaseCache.get(id);
  if (cached) return cached;

  const loader = new THREE.TextureLoader();
  const baseUrl = `/assets/ultra/pbr/${id}/${id}_1K-JPG`;

  const loadTex = (suffix: 'Color' | 'NormalGL' | 'Roughness', isColor: boolean): THREE.Texture => {
    let done!: () => void;
    const loadPromise = new Promise<void>((resolve) => {
      done = resolve;
    });
    pendingTextureLoads.add(loadPromise);

    const tex = loader.load(
      `${baseUrl}_${suffix}.jpg`,
      () => {
        tex.needsUpdate = true;
        pendingTextureLoads.delete(loadPromise);
        done();
      },
      undefined,
      () => {
        pendingTextureLoads.delete(loadPromise);
        done();
      }
    );
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    return tex;
  };

  const set: UltraPbrSet = {
    map: loadTex('Color', true),
    normalMap: loadTex('NormalGL', false),
    roughnessMap: loadTex('Roughness', false),
  };
  pbrBaseCache.set(id, set);
  return set;
}

/**
 * Returns cached CC0 PBR maps from ambientCG cloned with the requested tiling repeat & anisotropy.
 * Shares decoded HTMLImageElement source across clones without duplicate image fetches.
 */
export function getUltraPbrSet(
  id: UltraPbrId,
  repeatX: number,
  repeatY: number,
  anisotropy = 16
): UltraPbrSet {
  const key = `${id}-${repeatX.toFixed(3)}-${repeatY.toFixed(3)}-${anisotropy}`;
  const existing = pbrVariantCache.get(key);
  if (existing) return existing;

  const base = loadPbrBaseSet(id);
  const configure = (src: THREE.Texture): THREE.Texture => {
    const tex = src.clone();
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = anisotropy;
    tex.colorSpace = src.colorSpace;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    return tex;
  };

  const set: UltraPbrSet = {
    map: configure(base.map),
    normalMap: configure(base.normalMap),
    roughnessMap: configure(base.roughnessMap),
  };
  pbrVariantCache.set(key, set);
  return set;
}

export async function waitForUltraPbrReady(): Promise<void> {
  if (pendingTextureLoads.size === 0) return;
  await Promise.all(Array.from(pendingTextureLoads));
}

export interface AntiTileOptions {
  macroVariation?: number;
  secondaryScale?: number;
}

/**
 * Breaks up visible texture tiling on long straights and broad fields by blending
 * a rotated secondary sample (and un-rotating tangent normals cleanly) plus soft
 * low-frequency organic value modulation.
 */
export function applyUltraAntiTileShader(
  material: THREE.MeshStandardMaterial,
  options: AntiTileOptions = {}
): void {
  const macroVar = options.macroVariation ?? 0.08;
  const secScale = options.secondaryScale ?? 0.43;
  const prevCompile = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey?.bind(material);

  material.customProgramCacheKey = () => {
    const baseKey = prevKey ? prevKey() : '';
    return `${baseKey}|ultra-antitile-${macroVar.toFixed(2)}-${secScale.toFixed(2)}`;
  };

  material.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) {
      prevCompile.call(material, shader, renderer);
    }

    const helperFn = /* glsl */ `
      float ultraAntiTileBlend(vec2 uv) {
        float w1 = sin(uv.x * 0.41 + sin(uv.y * 0.27) * 1.45);
        float w2 = cos(uv.y * 0.37 - cos(uv.x * 0.23) * 1.35);
        return smoothstep(-0.75, 0.75, w1 * 0.55 + w2 * 0.45);
      }
      vec2 ultraRotUv(vec2 uv) {
        const mat2 rot = mat2(0.7986355, -0.601815, 0.601815, 0.7986355);
        return rot * (uv * ${secScale.toFixed(4)}) + vec2(0.37, 0.61);
      }
      float ultraMacroTint(vec2 uv) {
        float l = sin(uv.x * 0.13 + uv.y * 0.09) * 0.55 + cos(uv.x * 0.07 - uv.y * 0.17) * 0.45;
        return 1.0 + l * ${macroVar.toFixed(4)};
      }
    `;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>\n${helperFn}`
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      /* glsl */ `
      #ifdef USE_MAP
        vec2 ultraUvA = vMapUv;
        vec2 ultraUvB = ultraRotUv(ultraUvA);
        float ultraMixM = ultraAntiTileBlend(ultraUvA);
        vec4 sampledA = texture2D( map, ultraUvA );
        vec4 sampledB = texture2D( map, ultraUvB );
        vec4 sampledDiffuseColor = mix( sampledA, sampledB, ultraMixM * 0.45 );
        sampledDiffuseColor.rgb *= ultraMacroTint(ultraUvA);
        #ifdef DECODE_VIDEO_TEXTURE
          sampledDiffuseColor = sRGBTransferEOTF( sampledDiffuseColor );
        #endif
        diffuseColor *= sampledDiffuseColor;
      #endif
      `
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      /* glsl */ `
      float roughnessFactor = roughness;
      #ifdef USE_ROUGHNESSMAP
        vec2 ultraUvRA = vRoughnessMapUv;
        vec2 ultraUvRB = ultraRotUv(ultraUvRA);
        float ultraMixR = ultraAntiTileBlend(ultraUvRA);
        vec4 texelRoughness = mix(
          texture2D( roughnessMap, ultraUvRA ),
          texture2D( roughnessMap, ultraUvRB ),
          ultraMixR * 0.45
        );
        roughnessFactor *= texelRoughness.g;
      #endif
      `
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      /* glsl */ `
      #ifdef USE_NORMALMAP_OBJECTSPACE
        normal = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
        #ifdef FLIP_SIDED
          normal = - normal;
        #endif
        #ifdef DOUBLE_SIDED
          normal = normal * faceDirection;
        #endif
        normal = normalize( normalMatrix * normal );
      #elif defined( USE_NORMALMAP_TANGENTSPACE )
        vec2 ultraUvNA = vNormalMapUv;
        vec2 ultraUvNB = ultraRotUv(ultraUvNA);
        float ultraMixN = ultraAntiTileBlend(ultraUvNA);
        vec3 mapNA = texture2D( normalMap, ultraUvNA ).xyz * 2.0 - 1.0;
        vec3 mapNB = texture2D( normalMap, ultraUvNB ).xyz * 2.0 - 1.0;
        const mat2 invRot = mat2(0.7986355, 0.601815, -0.601815, 0.7986355);
        mapNB.xy = invRot * mapNB.xy;
        vec3 mapN = normalize(mix(mapNA, mapNB, ultraMixN * 0.45));
        mapN.xy *= normalScale;
        normal = normalize( tbn * mapN );
      #elif defined( USE_BUMPMAP )
        normal = perturbNormalArb( - vViewPosition, normal, dHdxy_fwd(), faceDirection );
      #endif
      `
    );
  };
}

/**
 * Safely attaches Three.js CSM without overwriting an existing custom `onBeforeCompile`
 * (such as Monza macro asphalt shading or anti-tiling multi-scale sampling).
 */
export function setupCsmMaterialSafely(csm: CSM, material: THREE.Material): void {
  const anyMat = material as THREE.Material & {
    onBeforeCompile?: ((parameters: THREE.WebGLProgramParametersWithUniforms, renderer: THREE.WebGLRenderer) => void) | undefined;
    customProgramCacheKey?: (() => string) | undefined;
  };
  const prevCompile = anyMat.onBeforeCompile;
  const prevKey = anyMat.customProgramCacheKey?.bind(material);

  csm.setupMaterial(material);
  const csmCompile = anyMat.onBeforeCompile;

  anyMat.customProgramCacheKey = () => {
    const baseKey = prevKey ? prevKey() : '';
    return `${baseKey}|csm-${csm.cascades}`;
  };

  if (prevCompile && csmCompile && prevCompile !== csmCompile) {
    anyMat.onBeforeCompile = (shader, renderer) => {
      prevCompile.call(material, shader, renderer);
      csmCompile.call(material, shader, renderer);
    };
  }
  material.needsUpdate = true;
}

/**
 * Generates a full-lap Monza racing-line rubber & braking-zone tyre-mark texture
 * from the smoothed track spline curvature.
 * R: albedo rubber darkening, G: twin braking-zone tyre marks, B: outer dusty marbles, A: roughness scale.
 */
export function createUltraMonzaRacingLineTexture(
  tangents: THREE.Vector3[],
  binormals: THREE.Vector3[],
  totalLength: number,
  trackWidth: number,
  anisotropy = 16
): THREE.DataTexture {
  const sampleCount = tangents.length;
  const width = 128;
  const height = 2048;
  const data = new Uint8Array(width * height * 4);
  const halfWidth = Math.max(1, trackWidth * 0.5);

  const curTurn = new Float32Array(sampleCount);
  const aheadTurn = new Float32Array(sampleCount);
  const behindTurn = new Float32Array(sampleCount);
  const curvatureMag = new Float32Array(sampleCount);

  const spanStep = Math.max(4, Math.round((18 / totalLength) * sampleCount));
  const lookAheadStep = Math.max(6, Math.round((34 / totalLength) * sampleCount));
  const dv = new THREE.Vector3();

  for (let i = 0; i < sampleCount; i++) {
    const tPrev = tangents[(i - spanStep + sampleCount) % sampleCount];
    const tNext = tangents[(i + spanStep) % sampleCount];
    dv.subVectors(tNext, tPrev);
    // Positive => inside apex sits on +binormal side (normU > 0.5)
    const signed = dv.dot(binormals[i]);
    curTurn[i] = signed;
    curvatureMag[i] = Math.abs(signed);
  }

  for (let i = 0; i < sampleCount; i++) {
    aheadTurn[i] = curTurn[(i + lookAheadStep) % sampleCount];
    behindTurn[i] = curTurn[(i - lookAheadStep + sampleCount) % sampleCount];
  }

  // Compute smooth target lateral racing line in [-0.74, +0.74] half-width units
  let lineLat = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    const apexShift = THREE.MathUtils.clamp(curTurn[i] * 2.1, -0.72, 0.72);
    const entryWide = THREE.MathUtils.clamp(-aheadTurn[i] * 1.15, -0.58, 0.58);
    const exitWide = THREE.MathUtils.clamp(-behindTurn[i] * 1.05, -0.58, 0.58);
    lineLat[i] = THREE.MathUtils.clamp(apexShift + (entryWide + exitWide) * 0.5, -0.72, 0.72);
  }
  for (let pass = 0; pass < 18; pass++) {
    const next = new Float32Array(sampleCount);
    for (let i = 0; i < sampleCount; i++) {
      next[i] =
        lineLat[(i - 1 + sampleCount) % sampleCount] * 0.25 +
        lineLat[i] * 0.5 +
        lineLat[(i + 1) % sampleCount] * 0.25;
    }
    lineLat = next;
  }

  // Braking intensity right before corners (sharp rise in curvature ahead)
  let brakeIntensity = new Float32Array(sampleCount);
  const brakeHorizon = Math.max(8, Math.round((46 / totalLength) * sampleCount));
  for (let i = 0; i < sampleCount; i++) {
    const peakAhead = Math.max(
      curvatureMag[(i + Math.round(brakeHorizon * 0.55)) % sampleCount],
      curvatureMag[(i + brakeHorizon) % sampleCount]
    );
    const localCurv = curvatureMag[i];
    const delta = Math.max(0, peakAhead - localCurv * 0.85);
    const raw = THREE.MathUtils.clamp((delta - 0.08) * 3.1, 0, 1);
    brakeIntensity[i] = raw;
  }
  for (let pass = 0; pass < 8; pass++) {
    const next = new Float32Array(sampleCount);
    for (let i = 0; i < sampleCount; i++) {
      next[i] =
        brakeIntensity[(i - 1 + sampleCount) % sampleCount] * 0.25 +
        brakeIntensity[i] * 0.5 +
        brakeIntensity[(i + 1) % sampleCount] * 0.25;
    }
    brakeIntensity = next;
  }

  const hash2 = (x: number, y: number): number => {
    const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
    return n - Math.floor(n);
  };

  for (let y = 0; y < height; y++) {
    const t = y / height;
    const fIdx = t * sampleCount;
    const i0 = Math.floor(fIdx) % sampleCount;
    const i1 = (i0 + 1) % sampleCount;
    const frac = fIdx - Math.floor(fIdx);

    const centerU = 0.5 + THREE.MathUtils.lerp(lineLat[i0], lineLat[i1], frac) * 0.5;
    const brake = THREE.MathUtils.lerp(brakeIntensity[i0], brakeIntensity[i1], frac);
    const trackLatOffset = 0.84 / (halfWidth * 2); // ~1.68 m F1 car track width in U coords

    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width;
      const distFromLine = Math.abs(u - centerU);

      // Broad warm-rubbered racing groove
      const groove = Math.exp(-Math.pow(distFromLine / 0.16, 2));
      // Distinct twin tyre bands inside the groove & stronger lockup streaks under braking
      const leftTyreDist = Math.abs(u - (centerU - trackLatOffset));
      const rightTyreDist = Math.abs(u - (centerU + trackLatOffset));
      const twinBand =
        Math.exp(-Math.pow(leftTyreDist / 0.042, 2)) +
        Math.exp(-Math.pow(rightTyreDist / 0.042, 2));
      const brakeStreaks =
        brake *
        THREE.MathUtils.clamp(twinBand, 0, 1) *
        (0.72 + 0.28 * Math.sin(y * 0.37 + hash2(x, y) * 1.4));

      // Dusty marbles near outer verges away from racing groove
      const edgeDist = Math.max(0, Math.abs(u - 0.5) - 0.33) / 0.17;
      const marbles =
        THREE.MathUtils.clamp(edgeDist * edgeDist, 0, 1) *
        (1.0 - groove * 0.75) *
        (0.65 + 0.35 * hash2(x * 0.7, y * 0.3));

      const rubberAmt = THREE.MathUtils.clamp(groove * 0.68 + brakeStreaks * 0.85, 0, 1);

      const pIdx = (y * width + x) * 4;
      // R: albedo darkening (1.0 -> ~0.48 in heavy rubbered groove + skid marks)
      data[pIdx] = Math.round(THREE.MathUtils.clamp(1.0 - rubberAmt * 0.52, 0.44, 1.0) * 255);
      // G: extra braking mark contrast
      data[pIdx + 1] = Math.round(THREE.MathUtils.clamp(brakeStreaks, 0, 1) * 255);
      // B: outer edge dust/marbles brighten slightly
      data[pIdx + 2] = Math.round(THREE.MathUtils.clamp(marbles, 0, 1) * 255);
      // A: roughness modifier (burnished rubber smoother ~0.66 vs clean aggregate 1.0)
      data[pIdx + 3] = Math.round(
        THREE.MathUtils.clamp(1.0 - rubberAmt * 0.34 + marbles * 0.08, 0.62, 1.0) * 255
      );
    }
  }

  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.flipY = false;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}
