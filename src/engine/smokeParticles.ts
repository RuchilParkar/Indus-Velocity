import * as THREE from 'three';
import { GraphicsQuality } from '../types/game';
import { TrackSurfaceType } from './carPhysics';

let cachedSmokeAtlas: THREE.Texture | null = null;

function getSoftSmokeAtlasTexture(): THREE.Texture {
  if (cachedSmokeAtlas) return cachedSmokeAtlas;
  if (typeof document === 'undefined') {
    const dt = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    dt.needsUpdate = true;
    cachedSmokeAtlas = dt;
    return dt;
  }

  const size = 256;
  const half = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    // 2x2 quad-cell cloud variations built from overlapping feathered puffs
    for (let cy = 0; cy < 2; cy++) {
      for (let cx = 0; cx < 2; cx++) {
        const ox = cx * half + half * 0.5;
        const oy = cy * half + half * 0.5;
        const lobes = 7 + cx + cy;
        for (let l = 0; l < lobes; l++) {
          const ang = (l / lobes) * Math.PI * 2 + cx * 0.7 + cy * 1.1;
          const dist = l === 0 ? 0 : half * (0.12 + ((l * 13 + cx * 7) % 5) * 0.032);
          const lx = ox + Math.cos(ang) * dist;
          const ly = oy + Math.sin(ang) * dist;
          const rad = half * (l === 0 ? 0.36 : 0.24 + ((l + cy) % 3) * 0.04);
          const g = ctx.createRadialGradient(lx, ly, 1, lx, ly, rad);
          g.addColorStop(0, 'rgba(255, 255, 255, 0.36)');
          g.addColorStop(0.45, 'rgba(248, 250, 252, 0.16)');
          g.addColorStop(1, 'rgba(248, 250, 252, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(lx, ly, rad, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.userData.sharedCached = true;
  cachedSmokeAtlas = tex;
  return tex;
}

export interface SoftSmokeSystem {
  mesh: THREE.Points;
  emitTyreParticle: (params: {
    wx: number;
    wy: number;
    wz: number;
    vx: number;
    vz: number;
    sideSign: number;
    surface: TrackSurfaceType;
    isWet: boolean;
    intensity: number;
  }) => void;
  emitCrashBurst: (params: {
    wx: number;
    wy: number;
    wz: number;
    vx: number;
    vz: number;
    severity: 'light' | 'medium' | 'heavy';
  }) => void;
  update: (dt: number, elapsedSec: number, sunDirWorld?: THREE.Vector3, camera?: THREE.Camera) => void;
  dispose: () => void;
}

/**
 * Pooled billboard soft-particle tyre smoke, dust, and spray emitter.
 * Budgets: High=400, Medium=200, Low=80, zero per-frame allocations.
 */
export function createSoftSmokeSystem(
  scene: THREE.Scene,
  quality: GraphicsQuality,
  sceneTintHex: number
): SoftSmokeSystem {
  const poolSize = quality === 'High' || quality === 'Ultra' ? 400 : quality === 'Medium' ? 200 : 80;

  const positions = new Float32Array(poolSize * 3);
  const colors = new Float32Array(poolSize * 3);
  const sizes = new Float32Array(poolSize);
  const alphas = new Float32Array(poolSize);
  const angles = new Float32Array(poolSize);
  const cells = new Float32Array(poolSize);

  const velX = new Float32Array(poolSize);
  const velY = new Float32Array(poolSize);
  const velZ = new Float32Array(poolSize);
  const angVel = new Float32Array(poolSize);
  const age = new Float32Array(poolSize);
  const maxLife = new Float32Array(poolSize);
  const baseSize = new Float32Array(poolSize);
  const peakAlpha = new Float32Array(poolSize);
  const seed = new Float32Array(poolSize);

  for (let i = 0; i < poolSize; i++) {
    positions[i * 3 + 1] = -9999;
    age[i] = 99;
    maxLife[i] = 1;
  }

  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  const colAttr = new THREE.BufferAttribute(colors, 3);
  const sizeAttr = new THREE.BufferAttribute(sizes, 1);
  const alphaAttr = new THREE.BufferAttribute(alphas, 1);
  const angleAttr = new THREE.BufferAttribute(angles, 1);
  const cellAttr = new THREE.BufferAttribute(cells, 1);

  geo.setAttribute('position', posAttr);
  geo.setAttribute('color', colAttr);
  geo.setAttribute('aSize', sizeAttr);
  geo.setAttribute('aAlpha', alphaAttr);
  geo.setAttribute('aAngle', angleAttr);
  geo.setAttribute('aCell', cellAttr);

  const tintColor = new THREE.Color(sceneTintHex);
  const sunDirVS = new THREE.Vector3(0.4, 0.75, 0.5).normalize();
  const useLitSprites = quality !== 'Low';
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: getSoftSmokeAtlasTexture() },
      uTint: { value: tintColor },
      uSunDirVS: { value: sunDirVS },
      uLitSprites: { value: useLitSprites ? 1.0 : 0.0 },
      uPixelRatio: { value: typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1 },
    },
    vertexShader: `
      attribute float aSize;
      attribute float aAlpha;
      attribute float aAngle;
      attribute float aCell;
      attribute vec3 color;
      uniform float uPixelRatio;
      varying float vAlpha;
      varying float vAngle;
      varying float vCell;
      varying float vViewDepth;
      varying vec3 vColor;
      void main() {
        vAlpha = aAlpha;
        vAngle = aAngle;
        vCell = aCell;
        vColor = color;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewDepth = -mvPos.z;
        gl_Position = projectionMatrix * mvPos;
        gl_PointSize = clamp((aSize * uPixelRatio * 420.0) / max(1.0, vViewDepth), 0.0, 220.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform vec3 uTint;
      uniform vec3 uSunDirVS;
      uniform float uLitSprites;
      varying float vAlpha;
      varying float vAngle;
      varying float vCell;
      varying float vViewDepth;
      varying vec3 vColor;
      void main() {
        if (vAlpha <= 0.002) discard;
        vec2 centered = gl_PointCoord - 0.5;
        float r2 = dot(centered * 2.0, centered * 2.0);
        if (r2 > 1.0) discard;
        float c = cos(vAngle);
        float s = sin(vAngle);
        vec2 rot = vec2(centered.x * c - centered.y * s, centered.x * s + centered.y * c) + 0.5;
        if (rot.x < 0.0 || rot.x > 1.0 || rot.y < 0.0 || rot.y > 1.0) discard;
        float cx = mod(vCell, 2.0);
        float cy = floor(vCell * 0.5);
        vec2 atlasUv = (rot * 0.48 + 0.01) + vec2(cx * 0.5, cy * 0.5);
        vec4 tex = texture2D(uMap, atlasUv);
        // Near-camera & far-distance depth fading + soft radial feathering (zero hard clipping)
        float nearFade = smoothstep(1.2, 4.5, vViewDepth);
        float farFade = 1.0 - smoothstep(105.0, 210.0, vViewDepth);
        float radialSoft = smoothstep(0.5, 0.2, length(centered));
        float a = tex.a * vAlpha * radialSoft * nearFade * farFade;
        if (a <= 0.002) discard;

        vec3 lit = vColor;
        if (uLitSprites > 0.5) {
          vec3 billN = normalize(vec3(centered.x * 2.0, -centered.y * 2.0, sqrt(max(0.02, 1.0 - r2))));
          float ndotl = dot(billN, normalize(uSunDirVS)) * 0.5 + 0.5;
          vec3 shade = mix(vec3(0.56, 0.60, 0.68), uTint * 1.18, smoothstep(0.15, 0.9, ndotl));
          lit = vColor * shade;
        } else {
          lit = mix(vColor, vColor * uTint * 1.12, 0.3);
        }
        gl_FragColor = vec4(lit, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
  });

  const mesh = new THREE.Points(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  scene.add(mesh);

  let cursor = 0;

  const emitTyreParticle: SoftSmokeSystem['emitTyreParticle'] = ({
    wx,
    wy,
    wz,
    vx,
    vz,
    sideSign,
    surface,
    isWet,
    intensity,
  }) => {
    const i = cursor;
    cursor = (cursor + 1) % poolSize;

    const i3 = i * 3;
    const jx = ((cursor * 17) % 11) * 0.015 - 0.08;
    const jz = ((cursor * 23) % 11) * 0.015 - 0.08;
    positions[i3] = wx + jx;
    positions[i3 + 1] = wy + 0.14;
    positions[i3 + 2] = wz + jz;

    // Inherit partial car velocity + buoyancy + outward lateral drift so plume trails organically
    const speedMag = Math.hypot(vx, vz) || 1;
    const rightX = -vz / speedMag;
    const rightZ = vx / speedMag;
    const sideDrift = sideSign * (0.45 + ((i * 7) % 5) * 0.14);

    velX[i] = vx * 0.32 + rightX * sideDrift;
    velY[i] = (isWet ? 1.45 : 0.95) + ((i * 11) % 7) * 0.12;
    velZ[i] = vz * 0.32 + rightZ * sideDrift;

    age[i] = 0;
    maxLife[i] = isWet ? 0.55 + ((i % 4) * 0.1) : 0.95 + ((i % 7) * 0.1);
    angles[i] = ((i * 1.37) % (Math.PI * 2));
    angVel[i] = ((i % 2 === 0 ? 1 : -1) * (0.55 + (i % 5) * 0.16));
    cells[i] = i % 4;
    seed[i] = (i * 0.91) % 6.28;

    const clamped = Math.min(1, Math.max(0.08, intensity));
    baseSize[i] = (isWet ? 0.55 : 0.42) + clamped * 0.28;
    sizes[i] = baseSize[i];
    peakAlpha[i] = (isWet ? 0.28 : 0.34) * (0.45 + clamped * 0.55);
    alphas[i] = 0.04;

    if (surface === 'gravel') {
      colors[i3] = 0.64;
      colors[i3 + 1] = 0.54;
      colors[i3 + 2] = 0.39;
    } else if (surface === 'grass') {
      colors[i3] = 0.42;
      colors[i3 + 1] = 0.45;
      colors[i3 + 2] = 0.31;
    } else if (isWet) {
      colors[i3] = 0.8;
      colors[i3 + 1] = 0.86;
      colors[i3 + 2] = 0.93;
    } else {
      const shade = 0.78 + (i % 4) * 0.04;
      colors[i3] = shade;
      colors[i3 + 1] = shade;
      colors[i3 + 2] = Math.min(1, shade + 0.03);
    }
  };

  const emitCrashBurst: SoftSmokeSystem['emitCrashBurst'] = ({
    wx,
    wy,
    wz,
    vx,
    vz,
    severity,
  }) => {
    const baseCount = severity === 'heavy' ? 18 : severity === 'medium' ? 11 : 6;
    const count = quality === 'Low' ? Math.ceil(baseCount * 0.5) : quality === 'Medium' ? Math.ceil(baseCount * 0.75) : baseCount;
    for (let k = 0; k < count; k++) {
      const i = cursor;
      cursor = (cursor + 1) % poolSize;
      const i3 = i * 3;
      const ang = (k / Math.max(1, count)) * Math.PI * 2 + (i % 5) * 0.3;
      const rad = 0.25 + (k % 3) * 0.22;
      positions[i3] = wx + Math.cos(ang) * rad;
      positions[i3 + 1] = wy + 0.28 + (k % 4) * 0.14;
      positions[i3 + 2] = wz + Math.sin(ang) * rad;

      const outSpd = (severity === 'heavy' ? 4.8 : severity === 'medium' ? 3.2 : 1.9) + (k % 3) * 0.6;
      velX[i] = vx * 0.2 + Math.cos(ang) * outSpd;
      velY[i] = 1.6 + (k % 4) * 0.55;
      velZ[i] = vz * 0.2 + Math.sin(ang) * outSpd;

      age[i] = 0;
      maxLife[i] = severity === 'heavy' ? 1.45 + (k % 4) * 0.15 : 1.05 + (k % 3) * 0.12;
      angles[i] = (i * 1.73) % (Math.PI * 2);
      angVel[i] = (k % 2 === 0 ? 1 : -1) * 0.9;
      cells[i] = i % 4;
      seed[i] = (i * 0.77) % 6.28;

      baseSize[i] = severity === 'heavy' ? 0.72 : severity === 'medium' ? 0.56 : 0.42;
      sizes[i] = baseSize[i];
      peakAlpha[i] = severity === 'heavy' ? 0.44 : severity === 'medium' ? 0.36 : 0.26;
      alphas[i] = 0.08;

      const dark = severity === 'heavy' ? 0.32 + (k % 3) * 0.07 : 0.52 + (k % 3) * 0.08;
      colors[i3] = dark;
      colors[i3 + 1] = dark * 0.98;
      colors[i3 + 2] = dark * 0.95;
    }
  };

  const _sunTmp = new THREE.Vector3();
  const update: SoftSmokeSystem['update'] = (dt, elapsedSec, sunDirWorld, camera) => {
    if (useLitSprites && sunDirWorld && camera) {
      _sunTmp.copy(sunDirWorld).transformDirection(camera.matrixWorldInverse).normalize();
      sunDirVS.copy(_sunTmp);
    }
    const safeDt = Math.min(0.05, Math.max(0.001, dt));
    const drag = Math.exp(-2.85 * safeDt);
    let anyActive = false;

    for (let i = 0; i < poolSize; i++) {
      if (age[i] >= maxLife[i]) {
        alphas[i] = 0;
        sizes[i] = 0;
        positions[i * 3 + 1] = -9999;
        continue;
      }
      anyActive = true;
      age[i] += safeDt;
      const t = Math.min(1, age[i] / maxLife[i]);
      const i3 = i * 3;

      velX[i] *= drag;
      velZ[i] *= drag;
      velY[i] = velY[i] * Math.exp(-1.1 * safeDt) + 0.38 * safeDt; // gentle buoyancy + expansion

      const turb = Math.sin(elapsedSec * 4.2 + seed[i]) * 0.42;
      positions[i3] += (velX[i] + turb) * safeDt;
      positions[i3 + 1] += velY[i] * safeDt;
      positions[i3 + 2] += (velZ[i] + Math.cos(elapsedSec * 3.7 + seed[i]) * 0.36) * safeDt;

      angles[i] += angVel[i] * safeDt;
      // Size grows 3-4.6x smoothly across lifetime
      sizes[i] = baseSize[i] * (1.0 + Math.pow(t, 0.72) * 3.6);

      // Fast-bloom in first 12% then slow organic ease-out fade
      const fadeEnv = t < 0.12 ? t / 0.12 : Math.pow(1 - (t - 0.12) / 0.88, 1.7);
      alphas[i] = peakAlpha[i] * fadeEnv;
    }

    if (anyActive) {
      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
      sizeAttr.needsUpdate = true;
      alphaAttr.needsUpdate = true;
      angleAttr.needsUpdate = true;
    }
  };

  const dispose = () => {
    scene.remove(mesh);
    geo.dispose();
    mat.dispose();
  };

  return { mesh, emitTyreParticle, emitCrashBurst, update, dispose };
}
