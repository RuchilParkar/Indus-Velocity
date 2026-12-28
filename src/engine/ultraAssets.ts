import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { CSM } from 'three/examples/jsm/csm/CSM.js';
import { GraphicsQuality, TimeOfDay } from '../types/game';

export type UltraPbrId =
  | 'Asphalt023S'
  | 'Concrete034'
  | 'Grass001'
  | 'Gravel021'
  | 'PaintedPlaster017'
  | 'Rock030'
  | 'Ground037';

export interface UltraPbrSet {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
  aoMap: THREE.Texture;
  ktx2Promise?: Promise<UltraPbrSet>;
}

const HDRI_URL_BY_TIME: Record<TimeOfDay, string> = {
  Morning: '/assets/ultra/hdri/morning.hdr',
  Afternoon: '/assets/ultra/hdri/afternoon.hdr',
  Evening: '/assets/ultra/hdri/evening.hdr',
};

const hdriCache = new Map<TimeOfDay, Promise<THREE.DataTexture>>();
const pbrBaseCache = new Map<string, UltraPbrSet>();
const pbrKtx2BaseCache = new Map<string, Promise<UltraPbrSet>>();
const pbrVariantCache = new Map<string, UltraPbrSet>();
const pendingTextureLoads = new Set<Promise<void>>();
let sharedKtx2Loader: KTX2Loader | null = null;

export function initKtx2Loader(renderer: THREE.WebGLRenderer): KTX2Loader {
  if (!sharedKtx2Loader) {
    sharedKtx2Loader = new KTX2Loader();
    sharedKtx2Loader.setTranscoderPath('/assets/basis/');
    sharedKtx2Loader.detectSupport(renderer);
  }
  return sharedKtx2Loader;
}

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

function loadKtx2BaseSet(id: UltraPbrId, tier: 'high' | 'med'): Promise<UltraPbrSet> | null {
  if (!sharedKtx2Loader) return null;
  const cacheKey = `${id}-${tier}`;
  const cached = pbrKtx2BaseCache.get(cacheKey);
  if (cached) return cached;

  const loader = sharedKtx2Loader;
  const loadKtx = (suffix: 'Color' | 'NormalGL' | 'Roughness' | 'AO', isColor: boolean, isAo = false) =>
    new Promise<THREE.CompressedTexture>((resolve, reject) => {
      const url = `/assets/ultra/pbr_ktx2/${tier}/${id}_${suffix}.ktx2`;
      loader.load(
        url,
        (tex) => {
          tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
          tex.wrapS = THREE.RepeatWrapping;
          tex.wrapT = THREE.RepeatWrapping;
          if (isAo) tex.channel = 0;
          tex.needsUpdate = true;
          resolve(tex);
        },
        undefined,
        reject
      );
    });

  const promise = Promise.all([
    loadKtx('Color', true),
    loadKtx('NormalGL', false),
    loadKtx('Roughness', false),
    loadKtx('AO', false, true),
  ]).then(([map, normalMap, roughnessMap, aoMap]) => ({
    map,
    normalMap,
    roughnessMap,
    aoMap,
  }));

  pendingTextureLoads.add(
    promise.then(
      () => undefined,
      () => undefined
    )
  );
  pbrKtx2BaseCache.set(cacheKey, promise);
  return promise;
}

function loadPbrBaseSet(id: UltraPbrId, tier: 'high' | 'med' = 'high'): UltraPbrSet {
  const cacheKey = `${id}-${tier}`;
  const cached = pbrBaseCache.get(cacheKey);
  if (cached) return cached;

  const loader = new THREE.TextureLoader();
  const useMedWebp = tier === 'med' && (id === 'Rock030' || id === 'Ground037');
  const baseUrl = useMedWebp
    ? `/assets/ultra/pbr_med/${id}/${id}_512`
    : `/assets/ultra/pbr/${id}/${id}_1K-JPG`;
  const ext = useMedWebp ? 'webp' : 'jpg';

  const loadTex = (suffix: 'Color' | 'NormalGL' | 'Roughness', isColor: boolean): THREE.Texture => {
    let done!: () => void;
    const loadPromise = new Promise<void>((resolve) => {
      done = resolve;
    });
    pendingTextureLoads.add(loadPromise);

    const tex = loader.load(
      `${baseUrl}_${suffix}.${ext}`,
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

  const roughnessMap = loadTex('Roughness', false);
  const aoFallback = roughnessMap.clone();
  aoFallback.colorSpace = THREE.NoColorSpace;
  aoFallback.channel = 0;

  const set: UltraPbrSet = {
    map: loadTex('Color', true),
    normalMap: loadTex('NormalGL', false),
    roughnessMap,
    aoMap: aoFallback,
  };
  pbrBaseCache.set(cacheKey, set);
  return set;
}

/**
 * Returns cached CC0 PBR maps (Color, Normal, Roughness, AO) with requested repeat & anisotropy.
 * Automatically upgrades materials to GPU-compressed KTX2 (512px Medium / 1024px High) when KTX2Loader is ready.
 */
export function getUltraPbrSet(
  id: UltraPbrId,
  repeatX: number,
  repeatY: number,
  anisotropy = 16,
  tier: 'high' | 'med' = 'high'
): UltraPbrSet {
  const key = `${id}-${tier}-${repeatX.toFixed(3)}-${repeatY.toFixed(3)}-${anisotropy}`;
  const existing = pbrVariantCache.get(key);
  if (existing) return existing;

  const base = loadPbrBaseSet(id, tier);
  const configure = <T extends THREE.Texture>(src: T, isAo = false): T => {
    const tex = src.clone() as T;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = anisotropy;
    tex.colorSpace = src.colorSpace;
    if (isAo) tex.channel = 0;
    if (!(tex instanceof THREE.CompressedTexture)) {
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
    }
    tex.needsUpdate = true;
    return tex;
  };

  const ktx2Base = loadKtx2BaseSet(id, tier);
  const ktx2Promise = ktx2Base
    ? ktx2Base.then((kSet) => ({
        map: configure(kSet.map),
        normalMap: configure(kSet.normalMap),
        roughnessMap: configure(kSet.roughnessMap),
        aoMap: configure(kSet.aoMap, true),
      }))
    : undefined;

  const set: UltraPbrSet = {
    map: configure(base.map),
    normalMap: configure(base.normalMap),
    roughnessMap: configure(base.roughnessMap),
    aoMap: configure(base.aoMap, true),
    ktx2Promise,
  };
  pbrVariantCache.set(key, set);
  return set;
}

export function bindUltraPbrKtx2(
  material: THREE.MeshStandardMaterial,
  pbr: UltraPbrSet,
  options: { applyColorMap?: boolean; aoIntensity?: number } = {}
): void {
  const applyColorMap = options.applyColorMap !== false;
  material.aoMap = pbr.aoMap;
  material.aoMapIntensity = options.aoIntensity ?? 0.65;
  if (!pbr.ktx2Promise) return;
  void pbr.ktx2Promise
    .then((kSet) => {
      if (applyColorMap) material.map = kSet.map;
      material.normalMap = kSet.normalMap;
      material.roughnessMap = kSet.roughnessMap;
      material.aoMap = kSet.aoMap;
      material.needsUpdate = true;
    })
    .catch(() => {
      // Keep JPG/WebP fallback if KTX2 decode fails
    });
}

const heightKtx2Cache = new Map<string, Promise<THREE.CompressedTexture>>();

export function loadHeightKtx2(
  id: 'PaintedPlaster017' | 'Concrete034' | 'Gravel021',
  tier: 'high' | 'med',
  repeatX = 1,
  repeatY = 1,
  anisotropy = 8
): Promise<THREE.CompressedTexture> | null {
  if (!sharedKtx2Loader) return null;
  const key = `${id}-${tier}`;
  let basePromise = heightKtx2Cache.get(key);
  if (!basePromise) {
    const loader = sharedKtx2Loader;
    basePromise = new Promise<THREE.CompressedTexture>((resolve, reject) => {
      loader.load(
        `/assets/ultra/pbr_ktx2/${tier}/${id}_Height.ktx2`,
        (tex) => {
          tex.colorSpace = THREE.NoColorSpace;
          tex.wrapS = THREE.RepeatWrapping;
          tex.wrapT = THREE.RepeatWrapping;
          tex.needsUpdate = true;
          resolve(tex);
        },
        undefined,
        reject
      );
    });
    heightKtx2Cache.set(key, basePromise);
  }
  return basePromise.then((src) => {
    const tex = src.clone();
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = anisotropy;
    tex.colorSpace = THREE.NoColorSpace;
    tex.needsUpdate = true;
    return tex;
  });
}

export interface PomOptions {
  steps?: number;
  scale?: number;
  fadeStart?: number;
  fadeEnd?: number;
}

/**
 * Tangent-space Parallax Occlusion Mapping (POM) using screen-space cotangent frame,
 * smoothly faded with camera distance and grazing angles so surfaces never swim.
 */
export function applyParallaxOcclusionShader(
  material: THREE.MeshStandardMaterial,
  heightPromise: Promise<THREE.CompressedTexture> | null,
  options: PomOptions = {}
): void {
  if (!heightPromise) return;
  const steps = Math.max(2, Math.round(options.steps ?? 8));
  const scale = options.scale ?? 0.028;
  const fadeStart = options.fadeStart ?? 14.0;
  const fadeEnd = options.fadeEnd ?? 32.0;

  const prevCompile = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey?.bind(material);
  const uPomHeightMap: { value: THREE.Texture | null } = { value: null };
  const uPomHasMap = { value: 0 };

  void heightPromise
    .then((tex) => {
      uPomHeightMap.value = tex;
      uPomHasMap.value = 1;
    })
    .catch(() => {
      // Keep flat UV sampling if height map fails
    });

  material.customProgramCacheKey = () => {
    const base = prevKey ? prevKey() : '';
    return `${base}|pom-s${steps}`;
  };

  material.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) {
      prevCompile.call(material, shader, renderer);
    }

    shader.uniforms.uPomHeightMap = uPomHeightMap;
    shader.uniforms.uPomHasMap = uPomHasMap;

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
uniform sampler2D uPomHeightMap;
uniform float uPomHasMap;
vec2 pomUvOffset = vec2(0.0);

vec2 computePomOffset(vec2 uv, vec3 viewPos, vec3 viewNormal) {
  if (uPomHasMap < 0.5) return vec2(0.0);
  float dist = length(viewPos);
  float distFade = 1.0 - smoothstep(${fadeStart.toFixed(2)}, ${fadeEnd.toFixed(2)}, dist);
  if (distFade <= 0.001) return vec2(0.0);

  vec3 V = normalize(viewPos);
  vec3 N = normalize(viewNormal);
  float ndotv = abs(dot(N, V));
  float angleFade = smoothstep(0.18, 0.55, ndotv);
  float strength = ${scale.toFixed(4)} * distFade * angleFade;
  if (strength <= 0.0001) return vec2(0.0);

  vec3 dp1 = dFdx(-viewPos);
  vec3 dp2 = dFdy(-viewPos);
  vec2 duv1 = dFdx(uv);
  vec2 duv2 = dFdy(uv);
  vec3 dp2perp = cross(dp2, N);
  vec3 dp1perp = cross(N, dp1);
  vec3 T = dp2perp * duv1.x + dp1perp * duv2.x;
  vec3 B = dp2perp * duv1.y + dp1perp * duv2.y;
  float invmax = inversesqrt(max(dot(T, T), dot(B, B)) + 1e-8);
  mat3 TBN = mat3(T * invmax, B * invmax, N);
  vec3 viewDirTS = normalize(transpose(TBN) * V);

  vec2 p = (viewDirTS.xy / max(0.28, abs(viewDirTS.z))) * strength;
  vec2 deltaUv = p / float(${steps});
  float layerDepth = 1.0 / float(${steps});
  float curLayerDepth = 0.0;
  vec2 curUv = uv;
  float curDepth = 1.0 - texture2D(uPomHeightMap, curUv).r;

  for (int i = 0; i < ${steps}; i++) {
    if (curLayerDepth >= curDepth) break;
    curUv -= deltaUv;
    curDepth = 1.0 - texture2D(uPomHeightMap, curUv).r;
    curLayerDepth += layerDepth;
  }

  vec2 prevUv = curUv + deltaUv;
  float afterDepth = curDepth - curLayerDepth;
  float beforeDepth = (1.0 - texture2D(uPomHeightMap, prevUv).r) - curLayerDepth + layerDepth;
  float weight = clamp(afterDepth / (afterDepth - beforeDepth + 1e-5), 0.0, 1.0);
  vec2 finalUv = mix(curUv, prevUv, weight);
  return clamp(finalUv - uv, vec2(-0.045), vec2(0.045));
}
`
      )
      .replace(/\bvMapUv\b(?!\s*;)/g, '(vMapUv + pomUvOffset)')
      .replace(/\bvNormalMapUv\b/g, '(vNormalMapUv + pomUvOffset)')
      .replace(/\bvRoughnessMapUv\b/g, '(vRoughnessMapUv + pomUvOffset)')
      .replace(/\bvAoMapUv\b/g, '(vAoMapUv + pomUvOffset)')
      .replace(
        '#include <clipping_planes_fragment>',
        /* glsl */ `#include <clipping_planes_fragment>
#ifdef USE_MAP
  #ifdef FLAT_SHADED
    vec3 pomGeoNormal = normalize( cross( dFdx( vViewPosition ), dFdy( vViewPosition ) ) );
  #else
    vec3 pomGeoNormal = normalize( vNormal );
    #ifdef DOUBLE_SIDED
      pomGeoNormal *= ( gl_FrontFacing ? 1.0 : - 1.0 );
    #endif
  #endif
  pomUvOffset = computePomOffset(vMapUv, vViewPosition, pomGeoNormal);
#endif
`
      );
  };
}

export interface AtmosphericFogOptions {
  enabled: boolean;
  baseY?: number;
  heightFalloff?: number;
  heightWeight?: number;
  nearClearM?: number;
  fadeSpanM?: number;
}

const DEFAULT_FOG_PARS_VERTEX = THREE.ShaderChunk.fog_pars_vertex;
const DEFAULT_FOG_VERTEX = THREE.ShaderChunk.fog_vertex;
const DEFAULT_FOG_PARS_FRAGMENT = THREE.ShaderChunk.fog_pars_fragment;
const DEFAULT_FOG_FRAGMENT = THREE.ShaderChunk.fog_fragment;

/**
 * Configures distance + height-based atmospheric fog in Three.js fog shader chunks.
 * Keeps a clear near-camera braking/corner visibility zone and smoothly layers valley mist.
 */
export function configureAtmosphericFogShader(options: AtmosphericFogOptions): void {
  if (!options.enabled) {
    THREE.ShaderChunk.fog_pars_vertex = DEFAULT_FOG_PARS_VERTEX;
    THREE.ShaderChunk.fog_vertex = DEFAULT_FOG_VERTEX;
    THREE.ShaderChunk.fog_pars_fragment = DEFAULT_FOG_PARS_FRAGMENT;
    THREE.ShaderChunk.fog_fragment = DEFAULT_FOG_FRAGMENT;
    return;
  }

  const baseY = (options.baseY ?? 0).toFixed(2);
  const falloff = (options.heightFalloff ?? 0.038).toFixed(4);
  const weight = (options.heightWeight ?? 0.5).toFixed(3);
  const nearClear = (options.nearClearM ?? 68.0).toFixed(1);
  const fadeEnd = ((options.nearClearM ?? 68.0) + (options.fadeSpanM ?? 90.0)).toFixed(1);

  THREE.ShaderChunk.fog_pars_vertex = /* glsl */ `
#ifdef USE_FOG
  varying float vFogDepth;
  varying float vFogWorldY;
#endif
`;

  THREE.ShaderChunk.fog_vertex = /* glsl */ `
#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vec4 fogWp = vec4( transformed, 1.0 );
  #ifdef USE_INSTANCING
    fogWp = instanceMatrix * fogWp;
  #endif
  fogWp = modelMatrix * fogWp;
  vFogWorldY = fogWp.y;
#endif
`;

  THREE.ShaderChunk.fog_pars_fragment = /* glsl */ `
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  varying float vFogWorldY;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
#endif
`;

  THREE.ShaderChunk.fog_fragment = /* glsl */ `
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float distFog = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
    float nearClearMask = smoothstep( ${nearClear}, ${fadeEnd}, vFogDepth );
    float hAbove = max( 0.0, vFogWorldY - (${baseY}) );
    float heightFactor = exp( - hAbove * ${falloff} );
    float fogFactor = clamp( distFog * nearClearMask * mix( 1.0 - ${weight}, 1.0 + ${weight}, heightFactor ), 0.0, 0.94 );
  #else
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
  #endif
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif
`;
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

export type MonzaSceneryModelId =
  | 'fir_sapling'
  | 'shrub_01'
  | 'grass_medium_01'
  | 'rock_moss_set_01'
  | 'concrete_road_barrier'
  | 'old_tyre';

export interface MonzaModelPart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
}

const monzaModelCache = new Map<string, Promise<MonzaModelPart[]>>();
let sharedGltfLoader: GLTFLoader | null = null;

function getMonzaGltfLoader(): GLTFLoader {
  if (!sharedGltfLoader) {
    sharedGltfLoader = new GLTFLoader();
    sharedGltfLoader.setMeshoptDecoder(MeshoptDecoder);
  }
  return sharedGltfLoader;
}

/**
 * Loads a Meshopt + WebP compressed CC0 Monza scenery GLB on demand.
 * Medium uses the lightweight decimated 512px tier; High/Ultra use 1024px.
 */
export function loadMonzaSceneryModel(
  id: MonzaSceneryModelId,
  quality: GraphicsQuality
): Promise<MonzaModelPart[]> {
  const tier = quality === 'High' || quality === 'Ultra' ? 'high' : 'med';
  const key = `${tier}:${id}`;
  const cached = monzaModelCache.get(key);
  if (cached) return cached;

  const loader = getMonzaGltfLoader();
  const url = `/assets/ultra/models/monza/${tier}/${id}.glb`;

  const promise = new Promise<MonzaModelPart[]>((resolve, reject) => {
    loader.load(
      url,
      (gltf) => {
        const parts: MonzaModelPart[] = [];
        gltf.scene.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(gltf.scene);
        const minY = Number.isFinite(box.min.y) ? box.min.y : 0;
        const centerX = Number.isFinite(box.min.x) ? (box.min.x + box.max.x) * 0.5 : 0;
        const centerZ = Number.isFinite(box.min.z) ? (box.min.z + box.max.z) * 0.5 : 0;
        const normMat = new THREE.Matrix4().makeTranslation(-centerX, -minY, -centerZ);

        gltf.scene.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh) || !obj.geometry) return;
          const geo = obj.geometry.clone();
          geo.applyMatrix4(obj.matrixWorld);
          geo.applyMatrix4(normMat);
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          const mat = mats[0] ?? new THREE.MeshStandardMaterial({ color: 0x556b4d, roughness: 0.85 });
          if (mat instanceof THREE.MeshStandardMaterial) {
            if (mat.alphaMap || mat.transparent || mat.alphaTest > 0) {
              mat.alphaTest = Math.max(0.35, mat.alphaTest);
              mat.transparent = false;
              mat.side = THREE.DoubleSide;
            }
          }
          parts.push({ geometry: geo, material: mat });
        });
        resolve(parts);
      },
      undefined,
      (err) => {
        monzaModelCache.delete(key);
        reject(err);
      }
    );
  });

  monzaModelCache.set(key, promise);
  return promise;
}
