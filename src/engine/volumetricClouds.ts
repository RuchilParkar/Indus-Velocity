import * as THREE from 'three';
import { GraphicsQuality, TimeOfDay, WeatherMode } from '../types/game';
import { WEATHER_PRESETS } from '../data/weather';

export interface VolumetricCloudParams {
  timeSec: number;
  sunDir: THREE.Vector3;
  weather: WeatherMode;
  rainIntensity: number;
  lightningFlash: number;
  timeOfDay: TimeOfDay;
  isNight: boolean;
  isPaused: boolean;
  camera: THREE.Camera;
}

export interface VolumetricCloudController {
  skyMesh: THREE.Mesh;
  cloudShadowTexture: THREE.Texture;
  cloudShadowOffset: THREE.Vector2;
  update: (renderer: THREE.WebGLRenderer, params: VolumetricCloudParams) => void;
  setSize: (w: number, h: number) => void;
  dispose: () => void;
}

const CLOUD_RAYMARCH_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const CLOUD_RAYMARCH_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;

uniform sampler2D tPrevCloud;
uniform float uHasPrev;
uniform float uTime;
uniform float uCoverage;
uniform float uDensity;
uniform float uAltitude;
uniform float uLightning;
uniform float uSteps;
uniform vec2 uWindOffset;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmbientColor;
uniform vec3 uStormUnderside;
uniform mat4 uInvProj;
uniform mat4 uCamWorld;

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float valueNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash31(i + vec3(0,0,0)), hash31(i + vec3(1,0,0)), f.x),
        mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), f.x),
        mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), f.x), f.y), f.z
  );
}

// Perlin-Worley style 3D FBM
float cloudFbm(vec3 p) {
  float n = 0.0;
  float amp = 0.52;
  for (int i = 0; i < 4; i++) {
    float vn = valueNoise(p);
    float worley = 1.0 - abs(vn * 2.0 - 1.0);
    n += amp * mix(vn, worley, 0.42);
    p *= 2.04;
    amp *= 0.48;
  }
  return n;
}

float hgPhase(float cosTheta, float g) {
  float g2 = g * g;
  return (1.0 - g2) / (4.0 * 3.14159 * pow(max(0.05, 1.0 + g2 - 2.0 * g * cosTheta), 1.5));
}

void main() {
  vec2 ndc = vUv * 2.0 - 1.0;
  vec4 viewPos = uInvProj * vec4(ndc, 1.0, 1.0);
  vec3 rayDirView = normalize(viewPos.xyz / max(0.0001, viewPos.w));
  vec3 rayDir = normalize((uCamWorld * vec4(rayDirView, 0.0)).xyz);

  if (rayDir.y < 0.015 || uCoverage <= 0.02) {
    gl_FragColor = vec4(0.0);
    return;
  }

  float layerBot = uAltitude;
  float layerTop = uAltitude + 380.0;
  float tMin = layerBot / max(0.04, rayDir.y);
  float tMax = layerTop / max(0.04, rayDir.y);
  tMin = min(tMin, 3400.0);
  tMax = min(tMax, 4200.0);

  int steps = int(clamp(uSteps, 6.0, 24.0));
  float dt = (tMax - tMin) / float(steps);
  float jitter = hash31(vec3(vUv * 512.0, fract(uTime * 17.0))) * dt;
  float t = tMin + jitter;

  float sunCos = dot(rayDir, normalize(uSunDir));
  float silverLining = hgPhase(sunCos, 0.68) * 1.35 + hgPhase(sunCos, -0.25) * 0.25;

  float transmittance = 1.0;
  vec3 accumLight = vec3(0.0);

  for (int i = 0; i < 24; i++) {
    if (i >= steps || transmittance < 0.03) break;
    vec3 samplePos = rayDir * t;
    samplePos.xz += uWindOffset;
    float hFrac = clamp((samplePos.y - layerBot) / 380.0, 0.0, 1.0);
    float heightProfile = smoothstep(0.0, 0.22, hFrac) * smoothstep(1.0, 0.72, hFrac);

    float n = cloudFbm(samplePos * 0.00145);
    float d = max(0.0, (n * heightProfile) - (1.0 - uCoverage * 0.85)) * uDensity;

    if (d > 0.002) {
      float lightSample = cloudFbm((samplePos + uSunDir * 95.0) * 0.00145);
      float shadowTerm = exp(-max(0.0, lightSample - (1.0 - uCoverage * 0.75)) * 2.8);
      vec3 baseLit = mix(uStormUnderside, uAmbientColor, hFrac);
      vec3 directSun = uSunColor * (shadowTerm * 1.35 + silverLining * 0.45);
      vec3 internalLightning = vec3(0.75, 0.85, 1.0) * uLightning * (1.2 - hFrac * 0.5);
      vec3 stepCol = baseLit + directSun + internalLightning;

      float stepAlpha = 1.0 - exp(-d * dt * 0.014);
      accumLight += transmittance * stepCol * stepAlpha;
      transmittance *= (1.0 - stepAlpha);
    }
    t += dt;
  }

  float alpha = clamp(1.0 - transmittance, 0.0, 1.0) * smoothstep(0.015, 0.14, rayDir.y);
  vec4 current = vec4(accumLight, alpha);

  if (uHasPrev > 0.5) {
    vec4 prev = texture2D(tPrevCloud, vUv);
    current = mix(current, prev, 0.78);
  }
  gl_FragColor = current;
}
`;

export function createVolumetricCloudSystem(
  quality: GraphicsQuality,
  baseSkyTex: THREE.Texture,
  trackCenterX: number,
  trackCenterZ: number,
  skyRadius: number,
  cloudScale: 'Quarter' | 'Half' = 'Quarter',
  cloudSteps = 12
): VolumetricCloudController {
  const isRaymarched = quality === 'High' || quality === 'Ultra';
  const width = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const height = typeof window !== 'undefined' ? window.innerHeight : 720;
  const resFactor = cloudScale === 'Half' ? 0.5 : 0.25;

  const rtW = Math.max(128, Math.round(width * resFactor));
  const rtH = Math.max(72, Math.round(height * resFactor));
  let rtA = isRaymarched
    ? new THREE.WebGLRenderTarget(rtW, rtH, { type: THREE.HalfFloatType })
    : null;
  let rtB = isRaymarched
    ? new THREE.WebGLRenderTarget(rtW, rtH, { type: THREE.HalfFloatType })
    : null;
  let useAAsPrev = false;

  // Low/Medium 2D sprite cloud texture fallback
  const spriteCanvas = document.createElement('canvas');
  spriteCanvas.width = 512;
  spriteCanvas.height = 256;
  const sCtx = spriteCanvas.getContext('2d');
  if (sCtx) {
    sCtx.clearRect(0, 0, 512, 256);
    for (let i = 0; i < 42; i++) {
      const cx = ((i * 97) % 512);
      const cy = 28 + ((i * 53) % 150);
      const r = 24 + (i % 5) * 14;
      const g = sCtx.createRadialGradient(cx, cy, 4, cx, cy, r);
      g.addColorStop(0, 'rgba(255, 255, 255, 0.55)');
      g.addColorStop(0.55, 'rgba(230, 238, 248, 0.22)');
      g.addColorStop(1, 'rgba(255, 255, 255, 0)');
      sCtx.fillStyle = g;
      sCtx.beginPath();
      sCtx.arc(cx, cy, r, 0, Math.PI * 2);
      sCtx.fill();
    }
  }
  const fallbackCloudTex = new THREE.CanvasTexture(spriteCanvas);
  fallbackCloudTex.colorSpace = THREE.SRGBColorSpace;
  fallbackCloudTex.wrapS = THREE.RepeatWrapping;
  fallbackCloudTex.wrapT = THREE.ClampToEdgeWrapping;

  // Low-res scrolling cloud shadow map (128x128) sampled by ground/asphalt shaders
  const shCanvas = document.createElement('canvas');
  shCanvas.width = 128;
  shCanvas.height = 128;
  const shCtx = shCanvas.getContext('2d');
  if (shCtx) {
    shCtx.fillStyle = '#ffffff';
    shCtx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 22; i++) {
      const x = (i * 37) % 128;
      const y = (i * 61) % 128;
      const r = 16 + (i % 4) * 8;
      const g = shCtx.createRadialGradient(x, y, 2, x, y, r);
      g.addColorStop(0, 'rgba(130, 138, 152, 0.42)');
      g.addColorStop(1, 'rgba(255, 255, 255, 0)');
      shCtx.fillStyle = g;
      shCtx.beginPath();
      shCtx.arc(x, y, r, 0, Math.PI * 2);
      shCtx.fill();
    }
  }
  const cloudShadowTexture = new THREE.CanvasTexture(shCanvas);
  cloudShadowTexture.wrapS = THREE.RepeatWrapping;
  cloudShadowTexture.wrapT = THREE.RepeatWrapping;
  const cloudShadowOffset = new THREE.Vector2(0, 0);

  const rayScene = isRaymarched ? new THREE.Scene() : null;
  const rayCam = isRaymarched ? new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1) : null;
  const rayMat = isRaymarched
    ? new THREE.ShaderMaterial({
        vertexShader: CLOUD_RAYMARCH_VERT,
        fragmentShader: CLOUD_RAYMARCH_FRAG,
        uniforms: {
          tPrevCloud: { value: null },
          uHasPrev: { value: 0 },
          uTime: { value: 0 },
          uCoverage: { value: 0.45 },
          uDensity: { value: 1.0 },
          uAltitude: { value: 520 },
          uLightning: { value: 0 },
          uSteps: { value: cloudSteps },
          uWindOffset: { value: new THREE.Vector2() },
          uSunDir: { value: new THREE.Vector3(0.4, 0.6, 0.4) },
          uSunColor: { value: new THREE.Color(0xfff4e0) },
          uAmbientColor: { value: new THREE.Color(0xdbeafe) },
          uStormUnderside: { value: new THREE.Color(0x334155) },
          uInvProj: { value: new THREE.Matrix4() },
          uCamWorld: { value: new THREE.Matrix4() },
        },
        depthTest: false,
        depthWrite: false,
      })
    : null;
  if (rayScene && rayMat) {
    rayScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), rayMat));
  }

  // Sky dome that composites base sky + volumetric (or 2D sprite) clouds
  const skyMat = new THREE.ShaderMaterial({
    uniforms: {
      tSky: { value: baseSkyTex },
      tClouds: { value: rtA ? rtA.texture : fallbackCloudTex },
      uUseScreenClouds: { value: isRaymarched ? 1.0 : 0.0 },
      uWind: { value: 0.0 },
      uCloudOpacity: { value: 0.75 },
      uCloudTint: { value: new THREE.Color(0xffffff) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec4 vClipPos;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vClipPos = projectionMatrix * mv;
        gl_Position = vClipPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tSky;
      uniform sampler2D tClouds;
      uniform float uUseScreenClouds;
      uniform float uWind;
      uniform float uCloudOpacity;
      uniform vec3 uCloudTint;
      varying vec2 vUv;
      varying vec4 vClipPos;
      void main() {
        vec3 sky = texture2D(tSky, vUv).rgb;
        if (uUseScreenClouds > 0.5) {
          vec2 screenUv = (vClipPos.xy / max(0.0001, vClipPos.w)) * 0.5 + 0.5;
          vec4 cl = texture2D(tClouds, clamp(screenUv, 0.002, 0.998));
          sky = mix(sky, cl.rgb, clamp(cl.a * uCloudOpacity, 0.0, 1.0));
        } else {
          vec2 cuv = vec2(vUv.x + uWind, clamp((vUv.y - 0.45) * 1.9, 0.0, 1.0));
          vec4 cl = texture2D(tClouds, cuv);
          sky = mix(sky, cl.rgb * uCloudTint, cl.a * uCloudOpacity * smoothstep(0.46, 0.62, vUv.y));
        }
        gl_FragColor = vec4(sky, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
  });

  const skyGeo = new THREE.SphereGeometry(skyRadius, 32, 20);
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.position.set(trackCenterX, 0, trackCenterZ);

  const _camForward = new THREE.Vector3();
  const _invProj = new THREE.Matrix4();

  const update = (renderer: THREE.WebGLRenderer, p: VolumetricCloudParams) => {
    const preset = WEATHER_PRESETS[p.weather];
    const coverage =
      p.weather === 'Clear'
        ? 0.24
        : p.weather === 'Cloudy'
          ? 0.55
          : p.weather === 'Overcast' || p.weather === 'Fog'
            ? 0.78
            : 0.92;
    const density = p.weather === 'Clear' ? 0.65 : 0.95 + p.rainIntensity * 0.9;
    const altitude = p.weather === 'Thunderstorm' || p.weather === 'Heavy Rain' ? 380 : 540;

    cloudShadowOffset.set(
      (p.timeSec * 0.0035 * preset.windSpeed) % 1,
      (p.timeSec * 0.0018 * preset.windSpeed) % 1
    );
    skyMat.uniforms.uWind.value = (p.timeSec * 0.004) % 1;
    skyMat.uniforms.uCloudOpacity.value = p.weather === 'Clear' ? 0.62 : 0.92;

    if (p.isNight) {
      skyMat.uniforms.uCloudTint.value.setHex(0x64748b);
    } else if (p.timeOfDay === 'Evening' || p.timeOfDay === 'Morning') {
      skyMat.uniforms.uCloudTint.value.setHex(0xffbfa0);
    } else {
      skyMat.uniforms.uCloudTint.value.setHex(0xffffff);
    }

    if (!isRaymarched || !rtA || !rtB || !rayScene || !rayCam || !rayMat) {
      return;
    }

    // Skip raymarching during pause or when cockpit camera looks down
    p.camera.getWorldDirection(_camForward);
    if (p.isPaused || _camForward.y < -0.22) {
      return;
    }

    const prevTarget = useAAsPrev ? rtA : rtB;
    const nextTarget = useAAsPrev ? rtB : rtA;

    rayMat.uniforms.tPrevCloud.value = prevTarget.texture;
    rayMat.uniforms.uHasPrev.value = p.timeSec > 0.1 ? 1.0 : 0.0;
    rayMat.uniforms.uTime.value = p.timeSec;
    rayMat.uniforms.uCoverage.value = coverage;
    rayMat.uniforms.uDensity.value = density;
    rayMat.uniforms.uAltitude.value = altitude;
    rayMat.uniforms.uLightning.value = p.lightningFlash;
    rayMat.uniforms.uWindOffset.value.set(p.timeSec * preset.windSpeed * 1.6, p.timeSec * preset.windSpeed * 0.9);
    rayMat.uniforms.uSunDir.value.copy(p.sunDir).normalize();

    if (p.isNight) {
      rayMat.uniforms.uSunColor.value.setHex(0x93c5fd);
      rayMat.uniforms.uAmbientColor.value.setHex(0x334155);
      rayMat.uniforms.uStormUnderside.value.setHex(0x0f172a);
    } else if (p.timeOfDay === 'Evening') {
      rayMat.uniforms.uSunColor.value.setHex(0xff9e66);
      rayMat.uniforms.uAmbientColor.value.setHex(0xf9a8d4);
      rayMat.uniforms.uStormUnderside.value.setHex(0x3b2d44);
    } else if (p.timeOfDay === 'Morning') {
      rayMat.uniforms.uSunColor.value.setHex(0xffd4a3);
      rayMat.uniforms.uAmbientColor.value.setHex(0xfde68a);
      rayMat.uniforms.uStormUnderside.value.setHex(0x475569);
    } else {
      rayMat.uniforms.uSunColor.value.setHex(0xfff6e5);
      rayMat.uniforms.uAmbientColor.value.setHex(0xe2e8f0);
      rayMat.uniforms.uStormUnderside.value.setHex(p.rainIntensity > 0.25 ? 0x1e293b : 0x64748b);
    }

    _invProj.copy(p.camera.projectionMatrix).invert();
    rayMat.uniforms.uInvProj.value.copy(_invProj);
    rayMat.uniforms.uCamWorld.value.copy(p.camera.matrixWorld);

    const oldTarget = renderer.getRenderTarget();
    renderer.setRenderTarget(nextTarget);
    renderer.render(rayScene, rayCam);
    renderer.setRenderTarget(oldTarget);

    skyMat.uniforms.tClouds.value = nextTarget.texture;
    useAAsPrev = !useAAsPrev;
  };

  const setSize = (w: number, h: number) => {
    if (!rtA || !rtB) return;
    const nw = Math.max(128, Math.round(w * resFactor));
    const nh = Math.max(72, Math.round(h * resFactor));
    rtA.setSize(nw, nh);
    rtB.setSize(nw, nh);
  };

  const dispose = () => {
    rtA?.dispose();
    rtB?.dispose();
    rtA = null;
    rtB = null;
    fallbackCloudTex.dispose();
    cloudShadowTexture.dispose();
    skyGeo.dispose();
    skyMat.dispose();
    rayMat?.dispose();
  };

  return {
    skyMesh,
    cloudShadowTexture,
    cloudShadowOffset,
    update,
    setSize,
    dispose,
  };
}
