import * as THREE from 'three';
import { TYRE_COMPOUNDS } from '../data/cars';
import { CarLivery, FormulaCar, GraphicsQuality, TyreCompound } from '../types/game';
import { mergeStaticChildMeshes } from './meshBatcher';
import {
  getBrakeDiscEmissiveMap,
  getCarbonWeaveTexture,
  getPaintFlakeNormalMap,
  getRainLightEmissiveMap,
  getSponsorDecalTexture,
  getSteeringWheelTexture,
  getTyreRubberTexture,
  getTyreSidewallDecalTexture,
  getTyreTreadNormalMap,
} from './proceduralTextures';

export interface WheelDashboardData {
  gear: number; // -1 = R, 0 = N, 1..8
  speedKmh: number;
  rpmRatio: number; // 0..1
  lap: number;
  totalLaps: number;
  position: number;
  totalCars: number;
  deltaMs: number | null;
  ersRatio: number; // 0..1
  drsAvailable: boolean;
  drsActive: boolean;
  brakeBias: number;
  tyreCompound: TyreCompound;
  tyreWearPct: number;
  fuelPct: number;
  pitLimiter: boolean;
  flagState: 'none' | 'yellow' | 'red' | 'green';
  radioMessage: string | null;
}

export interface WheelDashboardController {
  texture: THREE.CanvasTexture;
  update: (data: WheelDashboardData) => void;
  dispose: () => void;
}

export interface CarBuildOptions {
  castShadow?: boolean;
  ghost?: boolean;
  ghostTrail?: boolean;
  liveryOverride?: CarLivery;
  helmetColorOverride?: string;
  carNumberOverride?: number;
  cockpitCraneColor?: 'blue' | 'gold';
  quality?: GraphicsQuality;
  anisotropy?: number;
  driverLabel?: string;
  tyreCompound?: TyreCompound;
  liveWheelDashboard?: boolean;
}

export interface FormulaCarRig {
  group: THREE.Group;
  bodyPivot: THREE.Group;
  lodGroup?: THREE.Group;
  wheels: THREE.Group[];
  frontSteerPivots: THREE.Group[];
  wheelPivots: THREE.Group[];
  wheelRadii: number[];
  groundOffset: number;
  rearLight: THREE.Mesh;
  frontWingGroup?: THREE.Group;
  drsFlap?: THREE.Object3D;
  suspensionArms?: Array<{ group: THREE.Group; sideSign: number; isFront: boolean }>;
  exhaustGlowMats?: THREE.MeshStandardMaterial[];
  exhaustPlumeMeshes?: THREE.Mesh[];
  floorGlowMats?: THREE.MeshStandardMaterial[];
  tyreCompoundRingMats?: THREE.MeshStandardMaterial[];
  tireMats?: THREE.MeshStandardMaterial[];
  sidewallMats?: THREE.MeshBasicMaterial[];
  brakeGlowMats?: THREE.MeshStandardMaterial[];
  helmetGroup?: THREE.Group;
  steeringWheelGroup?: THREE.Group;
  wheelTurnPivot?: THREE.Group;
  shiftLedMats?: THREE.MeshStandardMaterial[];
  wheelDashboard?: WheelDashboardController;
  mirrorLeftMesh?: THREE.Mesh;
  mirrorRightMesh?: THREE.Mesh;
}

interface LoftStation {
  z: number;
  yCenter: number;
  halfW: number;
  halfHTop: number;
  halfHBot: number;
  roundness?: number;
}

function applyMetallicFlakeShader(
  mat: THREE.MeshPhysicalMaterial,
  quality: GraphicsQuality,
  sparkleStrength = 0.2
): void {
  if (quality === 'Low') return;
  const isFull = quality === 'High' || quality === 'Ultra';
  const fadeStart = isFull ? 11.0 : 8.0;
  const fadeEnd = isFull ? 30.0 : 22.0;
  const sparkle = isFull ? sparkleStrength : sparkleStrength * 0.55;

  mat.customProgramCacheKey = () => `car_flake_${quality}_${sparkle.toFixed(2)}`;
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `vec3 preFlakeNormal = normal;
float flakeStability = 0.0;
#include <normal_fragment_maps>
#ifdef USE_NORMALMAP
  float flakeDistFade = 1.0 - smoothstep(${fadeStart.toFixed(1)}, ${fadeEnd.toFixed(1)}, length(vViewPosition));
  float flakeMipFade = clamp(1.0 - length(fwidth(vNormalMapUv)) * 16.0, 0.0, 1.0);
  flakeStability = flakeDistFade * flakeMipFade;
  normal = normalize(mix(preFlakeNormal, normal, 0.25 + 0.75 * flakeStability));
#endif`
      )
      .replace(
        '#include <dithering_fragment>',
        /* glsl */ `#ifdef USE_NORMALMAP
  vec3 vDirFlake = normalize(vViewPosition);
  float flakeGlint = pow(max(dot(reflect(-vDirFlake, normal), vDirFlake), 0.0), 28.0);
  float microContrast = length(normal - preFlakeNormal);
  gl_FragColor.rgb += gl_FragColor.rgb * flakeGlint * microContrast * ${sparkle.toFixed(3)} * flakeStability;
#endif
#include <dithering_fragment>`
      );
  };
}

function addWheelBrakeAndSidewall(
  wheelGroup: THREE.Group,
  sideSign: number,
  isFront: boolean,
  brakeGlowMat: THREE.MeshStandardMaterial,
  sidewallMat: THREE.MeshBasicMaterial,
  quality: GraphicsQuality = 'Medium',
  includeSidewall = true
) {
  const rotor = new THREE.Mesh(
    new THREE.CylinderGeometry(isFront ? 0.175 : 0.184, isFront ? 0.175 : 0.184, 0.028, quality === 'Low' ? 12 : 18),
    brakeGlowMat
  );
  rotor.rotation.z = Math.PI / 2;
  rotor.position.x = sideSign * (isFront ? 0.105 : 0.132);
  wheelGroup.add(rotor);

  if (quality === 'Low' || !includeSidewall) return;

  const sidewallPlane = new THREE.Mesh(
    new THREE.CircleGeometry(isFront ? 0.345 : 0.365, 22),
    sidewallMat
  );
  sidewallPlane.rotation.y = sideSign > 0 ? Math.PI / 2 : -Math.PI / 2;
  sidewallPlane.position.x = sideSign * (isFront ? 0.172 : 0.214);
  wheelGroup.add(sidewallPlane);
}

function addNoseAndSideSponsorDecals(
  group: THREE.Group,
  car: FormulaCar,
  livery: CarLivery,
  opts: CarBuildOptions
) {
  const quality = opts.quality ?? 'Medium';
  if (quality === 'Low' && !opts.driverLabel) return;
  const anisotropy = opts.anisotropy ?? 4;
  const label = opts.liveryOverride
    ? opts.driverLabel || 'NR'
    : opts.driverLabel || car.team.split(' ')[0];
  const number = opts.carNumberOverride ?? (opts.liveryOverride ? 27 : car.number);
  const decalTex = getSponsorDecalTexture(number, label, livery.accent, quality, anisotropy);
  const decalMat = new THREE.MeshBasicMaterial({
    map: decalTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  // Nose top plate
  const nosePlate = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.40), decalMat);
  nosePlate.rotation.x = -Math.PI / 2 + 0.09;
  nosePlate.position.set(0, 0.415, -1.52);
  group.add(nosePlate);

  // Compact sidepod sponsor flanks aligned flush with the peak sidepod contour
  const isZeroPod = car.design.sidepodStyle === 'zero-pod';
  const isWidePod = car.design.sidepodStyle === 'wide-aero';
  const podPeakW = isZeroPod ? 0.14 : isWidePod ? 0.32 : 0.26;
  const podOffset = isZeroPod ? 0.38 : isWidePod ? 0.56 : 0.5;
  [-1, 1].forEach((side) => {
    const sidePlate = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.13), decalMat);
    sidePlate.rotation.y = side * (Math.PI / 2 - 0.08);
    sidePlate.position.set(side * (podOffset + podPeakW * 0.94), 0.39, 0.02);
    group.add(sidePlate);
  });
}

/**
 * Lofts a closed smooth aerodynamic shell along Z through cross-section stations.
 */
function createLoftedShell(stations: LoftStation[], radialSegs = 16): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let s = 0; s < stations.length; s++) {
    const st = stations[s];
    const exp = st.roundness ?? 1.0;
    const v = s / (stations.length - 1);

    for (let r = 0; r <= radialSegs; r++) {
      const theta = (r / radialSegs) * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      const x = Math.sign(cosT) * Math.pow(Math.abs(cosT), exp) * st.halfW;
      const rawY = Math.sign(sinT) * Math.pow(Math.abs(sinT), exp);
      const y = st.yCenter + rawY * (rawY >= 0 ? st.halfHTop : st.halfHBot);

      positions.push(x, y, st.z);
      uvs.push(r / radialSegs, v);
    }
  }

  const ringStride = radialSegs + 1;
  for (let s = 0; s < stations.length - 1; s++) {
    for (let r = 0; r < radialSegs; r++) {
      const a = s * ringStride + r;
      const b = a + 1;
      const c = a + ringStride;
      const d = c + 1;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  // Seal front and rear end caps so shells are completely solid from front, rear & underside
  const st0 = stations[0];
  const frontCenterIdx = positions.length / 3;
  positions.push(0, st0.yCenter, st0.z);
  uvs.push(0.5, 0);
  for (let r = 0; r < radialSegs; r++) {
    indices.push(frontCenterIdx, r + 1, r);
  }

  const stLast = stations[stations.length - 1];
  const rearCenterIdx = positions.length / 3;
  const lastBase = (stations.length - 1) * ringStride;
  positions.push(0, stLast.yCenter, stLast.z);
  uvs.push(0.5, 1);
  for (let r = 0; r < radialSegs; r++) {
    indices.push(rearCenterIdx, lastBase + r, lastBase + r + 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a rounded Pirelli-style F1 tire with curved sidewalls via LatheGeometry.
 */
function createTireGeometry(radius: number, width: number, isFront: boolean): THREE.BufferGeometry {
  const hw = width / 2;
  const rimR = isFront ? radius * 0.56 : radius * 0.54;
  const shoulderR = radius * 0.94;
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(rimR, -hw * 0.88),
    new THREE.Vector2(radius * 0.78, -hw),
    new THREE.Vector2(shoulderR, -hw * 0.95),
    new THREE.Vector2(radius, -hw * 0.72),
    new THREE.Vector2(radius, hw * 0.72),
    new THREE.Vector2(shoulderR, hw * 0.95),
    new THREE.Vector2(radius * 0.78, hw),
    new THREE.Vector2(rimR, hw * 0.88),
  ];
  const geo = new THREE.LatheGeometry(pts, 24);
  geo.rotateZ(Math.PI / 2);
  return geo;
}

/**
 * Creates a grounded contact shadow plane with soft chassis occlusion and 4 per-tyre dark contact patches.
 */
function createCarContactShadow(
  planeW: number,
  planeL: number,
  wheelPositions: Array<{ x: number; z: number; isFront: boolean }>,
  underbodyAlpha = 0.78
): THREE.Mesh {
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Soft chassis underbody occlusion
    const bodyGrad = ctx.createRadialGradient(w * 0.5, h * 0.5, 8, w * 0.5, h * 0.5, w * 0.44);
    bodyGrad.addColorStop(0, `rgba(0, 0, 0, ${underbodyAlpha})`);
    bodyGrad.addColorStop(0.58, `rgba(0, 0, 0, ${(underbodyAlpha * 0.45).toFixed(2)})`);
    bodyGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = bodyGrad;
    ctx.fillRect(0, 0, w, h);

    // 4 localized tyre-to-ground ambient occlusion contact patches
    const zOffset = -0.05;
    wheelPositions.forEach((wp) => {
      const cx = (wp.x / planeW + 0.5) * w;
      const cy = ((wp.z - zOffset) / planeL + 0.5) * h;
      const rx = wp.isFront ? 14 : 17;
      const ry = 22;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1, ry / rx);
      const tGrad = ctx.createRadialGradient(0, 0, 1.5, 0, 0, rx);
      tGrad.addColorStop(0, 'rgba(0, 0, 0, 0.94)');
      tGrad.addColorStop(0.55, 'rgba(0, 0, 0, 0.58)');
      tGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = tGrad;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }

  const tex = new THREE.CanvasTexture(canvas);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(planeW, planeL),
    new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(0, 0.002, -0.05);
  return mesh;
}

/**
 * Separates sprung chassis parts into `bodyPivot` (pivoted at ground y = 0) and
 * measures + normalises all 4 wheel tyres so their lowest vertex sits strictly at local y = 0.
 */
function finalizeCarGroundContact(
  group: THREE.Group,
  contactShadow: THREE.Mesh,
  wheelPivots: THREE.Group[],
  tireMeshes: THREE.Mesh[],
  skipBatchObjects: THREE.Object3D[] = []
): { bodyPivot: THREE.Group; groundOffset: number } {
  const bodyPivot = new THREE.Group();
  const excluded = new Set<THREE.Object3D>([contactShadow, ...wheelPivots]);
  const childrenSnapshot = [...group.children];
  childrenSnapshot.forEach((child) => {
    if (!excluded.has(child)) {
      bodyPivot.add(child);
    }
  });
  group.add(bodyPivot);

  group.updateMatrixWorld(true);
  const tireBox = new THREE.Box3();
  const tireMinYs = tireMeshes.map((tm) => {
    tireBox.setFromObject(tm);
    return tireBox.min.y;
  });
  const minCarTireY = tireMinYs.length > 0 ? Math.min(...tireMinYs) : 0;

  if (Math.abs(minCarTireY) > 1e-5) {
    bodyPivot.position.y -= minCarTireY;
  }
  wheelPivots.forEach((pivot, i) => {
    const dy = tireMinYs[i] ?? minCarTireY;
    if (Math.abs(dy) > 1e-5) {
      pivot.position.y -= dy;
    }
    pivot.userData.baseWheelY = pivot.position.y;
  });

  // Merge static subparts per material inside bodyPivot, any skipped wing groups & wheelPivots
  const skipSet = new Set<THREE.Object3D>(skipBatchObjects);
  mergeStaticChildMeshes(bodyPivot, { skipObjects: skipSet });
  skipBatchObjects.forEach((sb) => {
    if (sb instanceof THREE.Group && !sb.userData?.noMerge) {
      mergeStaticChildMeshes(sb);
    }
  });
  wheelPivots.forEach((pivot) => {
    const localSkip = new Set<THREE.Object3D>(tireMeshes);
    const hasCustomSubgroups = pivot.children.some(
      (c) => c.userData?.isSteerKnuckle || c.userData?.isSuspArm
    );
    if (hasCustomSubgroups) {
      pivot.children.forEach((child) => {
        if (child.userData?.isSuspArm) {
          localSkip.add(child);
          mergeStaticChildMeshes(child);
        } else if (child.userData?.isSteerKnuckle) {
          localSkip.add(child);
          const spinGroup = child.children.find((sc) => sc.userData?.isWheelSpinGroup);
          if (spinGroup) {
            mergeStaticChildMeshes(spinGroup, { skipObjects: localSkip });
            const knuckleSkip = new Set<THREE.Object3D>([spinGroup]);
            mergeStaticChildMeshes(child, { skipObjects: knuckleSkip });
          } else {
            mergeStaticChildMeshes(child, { skipObjects: localSkip });
          }
        }
      });
    } else {
      const wheelGroup = pivot.children.find((c) => c instanceof THREE.Group);
      if (wheelGroup) {
        localSkip.add(wheelGroup);
        mergeStaticChildMeshes(wheelGroup, { skipObjects: localSkip });
      }
      mergeStaticChildMeshes(pivot, { skipObjects: localSkip });
    }
  });

  group.updateMatrixWorld(true);

  return { bodyPivot, groundOffset: 0 };
}

function createFlippedMirrorPlaneGeo(width: number, height: number): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(width, height);
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    uv.setX(i, 1 - uv.getX(i));
  }
  uv.needsUpdate = true;
  return geo;
}

function createWheelDashboardController(accentColor: string, anisotropy = 4): WheelDashboardController {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(8, anisotropy);
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;

  const update = (d: WheelDashboardData) => {
    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = '#07090e';
    ctx.fillRect(0, 0, w, h);

    // Subtle carbon-tech bezel border
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 3;
    ctx.strokeRect(4, 4, w - 8, h - 8);

    // Top bar: Pit / Flag | Pos & Lap | DRS
    ctx.fillStyle = '#111622';
    ctx.fillRect(8, 8, w - 16, 48);

    // Left status pill (PIT LIMITER or FLAG)
    if (d.pitLimiter) {
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(14, 14, 118, 36);
      ctx.fillStyle = '#05070a';
      ctx.font = 'bold 21px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('PIT LIM', 73, 39);
    } else if (d.flagState !== 'none') {
      const flagBg =
        d.flagState === 'red' ? '#ef4444' : d.flagState === 'yellow' ? '#eab308' : '#22c55e';
      ctx.fillStyle = flagBg;
      ctx.fillRect(14, 14, 118, 36);
      ctx.fillStyle = '#05070a';
      ctx.font = 'bold 21px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(
        d.flagState === 'red' ? 'RED FLG' : d.flagState === 'yellow' ? 'YEL FLG' : 'GREEN',
        73,
        39
      );
    } else {
      ctx.fillStyle = '#1c2434';
      ctx.fillRect(14, 14, 118, 36);
      ctx.fillStyle = '#94a3b8';
      ctx.font = 'bold 18px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('TRACK OK', 73, 38);
    }

    // Center Pos & Lap
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 24px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`P${d.position}/${d.totalCars}   L${d.lap}/${d.totalLaps}`, w / 2, 40);

    // Right DRS pill
    if (d.drsActive) {
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(w - 122, 14, 108, 36);
      ctx.fillStyle = '#05070a';
    } else if (d.drsAvailable) {
      ctx.fillStyle = '#0f291e';
      ctx.fillRect(w - 122, 14, 108, 36);
      ctx.strokeStyle = '#22c55e';
      ctx.lineWidth = 2;
      ctx.strokeRect(w - 122, 14, 108, 36);
      ctx.fillStyle = '#4ade80';
    } else {
      ctx.fillStyle = '#1c2434';
      ctx.fillRect(w - 122, 14, 108, 36);
      ctx.fillStyle = '#64748b';
    }
    ctx.font = 'bold 22px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('DRS', w - 68, 39);

    // Main Gear (center-left)
    ctx.fillStyle = '#0d121c';
    ctx.fillRect(14, 66, 168, 178);
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 2;
    ctx.strokeRect(14, 66, 168, 178);

    const gearText = d.gear === 0 ? 'N' : d.gear < 0 ? 'R' : String(d.gear);
    ctx.fillStyle = d.rpmRatio > 0.92 ? '#38bdf8' : '#ffffff';
    ctx.font = '900 112px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(gearText, 98, 176);

    // Delta below gear
    if (d.deltaMs !== null && Number.isFinite(d.deltaMs)) {
      const sign = d.deltaMs <= 0 ? '-' : '+';
      const sec = Math.abs(d.deltaMs / 1000).toFixed(2);
      ctx.fillStyle = d.deltaMs <= 0 ? '#22c55e' : '#ef4444';
      ctx.font = 'bold 24px "JetBrains Mono", monospace';
      ctx.fillText(`${sign}${sec}s`, 98, 226);
    } else {
      ctx.fillStyle = '#64748b';
      ctx.font = 'bold 20px "JetBrains Mono", monospace';
      ctx.fillText('---.--', 98, 226);
    }

    // Center-right telemetry grid
    // Speed
    ctx.fillStyle = '#0d121c';
    ctx.fillRect(194, 66, 160, 102);
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 15px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('SPEED KM/H', 206, 88);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 54px "JetBrains Mono", monospace';
    ctx.fillText(String(Math.max(0, Math.round(d.speedKmh))).padStart(3, '0'), 206, 148);

    // Brake Bias & Fuel
    ctx.fillStyle = '#0d121c';
    ctx.fillRect(194, 176, 160, 68);
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('BBAL', 206, 198);
    ctx.fillText('FUEL', 286, 198);
    ctx.fillStyle = '#facc15';
    ctx.font = 'bold 26px "JetBrains Mono", monospace';
    ctx.fillText(`${Math.round(d.brakeBias)}%`, 206, 232);
    ctx.fillStyle = d.fuelPct < 15 ? '#ef4444' : '#e2e8f0';
    ctx.fillText(`${Math.round(d.fuelPct)}%`, 286, 232);

    // Right column: Tyre Compound + Wear
    ctx.fillStyle = '#0d121c';
    ctx.fillRect(364, 66, 134, 178);
    const tyreColor =
      d.tyreCompound === 'Soft' ? '#ef4444' : d.tyreCompound === 'Hard' ? '#f8fafc' : '#facc15';
    ctx.strokeStyle = tyreColor;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(431, 122, 34, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = tyreColor;
    ctx.font = '900 32px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(d.tyreCompound[0], 431, 133);
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('TYRE LIFE', 431, 184);
    ctx.fillStyle = d.tyreWearPct < 30 ? '#ef4444' : '#f8fafc';
    ctx.font = 'bold 28px "JetBrains Mono", monospace';
    ctx.fillText(`${Math.round(d.tyreWearPct)}%`, 431, 222);

    // Bottom ERS Battery Bar
    ctx.fillStyle = '#111622';
    ctx.fillRect(14, 256, w - 28, 48);
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 16px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText('ERS', 24, 286);

    const barX = 76;
    const barW = w - 166;
    const barH = 24;
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(barX, 268, barW, barH);
    const ersFillW = Math.max(0, Math.min(1, d.ersRatio)) * barW;
    ctx.fillStyle = d.ersRatio > 0.25 ? '#06b6d4' : '#f59e0b';
    ctx.fillRect(barX, 268, ersFillW, barH);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 20px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`${Math.round(d.ersRatio * 100)}%`, w - 22, 287);

    // Optional Radio Message Overlay
    if (d.radioMessage) {
      ctx.fillStyle = 'rgba(8, 12, 20, 0.94)';
      ctx.fillRect(12, 210, w - 24, 98);
      ctx.strokeStyle = '#22c55e';
      ctx.lineWidth = 3;
      ctx.strokeRect(12, 210, w - 24, 98);
      ctx.fillStyle = '#22c55e';
      ctx.font = 'bold 17px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText('TEAM RADIO // PIT WALL', 26, 238);
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText(d.radioMessage.slice(0, 40), 26, 274);
    }

    texture.needsUpdate = true;
  };

  update({
    gear: 1,
    speedKmh: 0,
    rpmRatio: 0.3,
    lap: 1,
    totalLaps: 3,
    position: 1,
    totalCars: 6,
    deltaMs: null,
    ersRatio: 1,
    drsAvailable: false,
    drsActive: false,
    brakeBias: 56,
    tyreCompound: 'Medium',
    tyreWearPct: 100,
    fuelPct: 100,
    pitLimiter: false,
    flagState: 'none',
    radioMessage: null,
  });

  return {
    texture,
    update,
    dispose: () => texture.dispose(),
  };
}

function createDetailedCockpitWheel(
  wheelOffset: [number, number, number],
  accentColor: string,
  gloveColor: string,
  _carbonMat: THREE.Material,
  quality: GraphicsQuality,
  anisotropy: number,
  liveDashboard = false
): {
  steeringWheelGroup: THREE.Group;
  wheelTurnPivot: THREE.Group;
  shiftLedMats: THREE.MeshStandardMaterial[];
  wheelDashboard?: WheelDashboardController;
} {
  const steeringWheelGroup = new THREE.Group();
  steeringWheelGroup.position.set(wheelOffset[0], wheelOffset[1], wheelOffset[2]);
  steeringWheelGroup.rotation.x = -0.24;
  steeringWheelGroup.userData.noMerge = true;

  const wheelTurnPivot = new THREE.Group();
  steeringWheelGroup.add(wheelTurnPivot);

  // Sculpted beveled F1 butterfly carbon-fiber wheel chassis
  const wheelShape = new THREE.Shape();
  wheelShape.moveTo(-0.088, 0.068);
  wheelShape.lineTo(0.088, 0.068);
  wheelShape.quadraticCurveTo(0.118, 0.066, 0.126, 0.038);
  wheelShape.lineTo(0.128, -0.036);
  wheelShape.quadraticCurveTo(0.118, -0.066, 0.084, -0.068);
  wheelShape.lineTo(0.056, -0.068);
  wheelShape.lineTo(0.044, -0.056);
  wheelShape.lineTo(-0.044, -0.056);
  wheelShape.lineTo(-0.056, -0.068);
  wheelShape.lineTo(-0.084, -0.068);
  wheelShape.quadraticCurveTo(-0.118, -0.066, -0.128, -0.036);
  wheelShape.lineTo(-0.126, 0.038);
  wheelShape.quadraticCurveTo(-0.118, 0.066, -0.088, 0.068);

  const plateGeo = new THREE.ExtrudeGeometry(wheelShape, {
    depth: 0.016,
    bevelEnabled: true,
    bevelThickness: 0.003,
    bevelSize: 0.003,
    bevelSegments: 2,
  });
  plateGeo.translate(0, 0, -0.008);

  // High-detail 3K twill carbon weave + clearcoat finish for steering wheel face
  const wheelCarbonCanvas = document.createElement('canvas');
  wheelCarbonCanvas.width = 256;
  wheelCarbonCanvas.height = 256;
  const wCtx = wheelCarbonCanvas.getContext('2d')!;
  wCtx.fillStyle = '#14171e';
  wCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 8) {
    for (let x = 0; x < 256; x += 8) {
      const shift = (y / 8) % 2 === 0 ? 0 : 4;
      wCtx.fillStyle = '#1f2430';
      wCtx.fillRect((x + shift) % 256, y, 4, 4);
      wCtx.fillStyle = '#0d1016';
      wCtx.fillRect((x + shift + 4) % 256, y + 4, 4, 4);
    }
  }
  const wheelCarbonTex = new THREE.CanvasTexture(wheelCarbonCanvas);
  wheelCarbonTex.wrapS = THREE.RepeatWrapping;
  wheelCarbonTex.wrapT = THREE.RepeatWrapping;
  wheelCarbonTex.repeat.set(3, 3);
  wheelCarbonTex.colorSpace = THREE.SRGBColorSpace;
  wheelCarbonTex.anisotropy = Math.min(8, anisotropy);

  const wheelCarbonMat = new THREE.MeshPhysicalMaterial({
    map: wheelCarbonTex,
    bumpMap: wheelCarbonTex,
    bumpScale: 0.0025,
    color: 0xffffff,
    metalness: 0.32,
    roughness: 0.34,
    clearcoat: 0.55,
    clearcoatRoughness: 0.18,
  });

  const wheelPlate = new THREE.Mesh(plateGeo, wheelCarbonMat);
  wheelTurnPivot.add(wheelPlate);

  // Recessed metallic OLED screen bezel
  const bezelMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.132, 0.084, 0.006),
    new THREE.MeshStandardMaterial({ color: 0x1e2430, metalness: 0.75, roughness: 0.25 })
  );
  bezelMesh.position.set(0, 0.01, 0.01);
  wheelTurnPivot.add(bezelMesh);

  // Perforated Alcantara / racing suede grip texture
  const suedeCanvas = document.createElement('canvas');
  suedeCanvas.width = 128;
  suedeCanvas.height = 128;
  const sCtx = suedeCanvas.getContext('2d')!;
  sCtx.fillStyle = '#191c24';
  sCtx.fillRect(0, 0, 128, 128);
  sCtx.fillStyle = '#0e1016';
  for (let y = 4; y < 128; y += 8) {
    for (let x = 4; x < 128; x += 8) {
      sCtx.fillRect(x, y, 2, 2);
    }
  }
  const suedeTex = new THREE.CanvasTexture(suedeCanvas);
  suedeTex.wrapS = THREE.RepeatWrapping;
  suedeTex.wrapT = THREE.RepeatWrapping;
  suedeTex.repeat.set(2, 3);
  suedeTex.colorSpace = THREE.SRGBColorSpace;

  const rubberGripMat = new THREE.MeshStandardMaterial({
    map: suedeTex,
    bumpMap: suedeTex,
    bumpScale: 0.002,
    color: 0xffffff,
    roughness: 0.9,
    metalness: 0.05,
  });
  const gloveMat = new THREE.MeshStandardMaterial({
    map: suedeTex,
    color: new THREE.Color(gloveColor).lerp(new THREE.Color(0x161922), 0.65),
    roughness: 0.82,
    metalness: 0.06,
  });
  const cuffMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(gloveColor),
    roughness: 0.5,
    metalness: 0.15,
  });
  const stitchMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(accentColor),
    roughness: 0.5,
  });

  // Side grips, shift paddles, accent stitching rings & driver's gloved hands
  [-1, 1].forEach((side) => {
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.118, 12), rubberGripMat);
    grip.position.set(side * 0.114, -0.003, 0.005);
    wheelTurnPivot.add(grip);

    [-0.042, 0.036].forEach((ry) => {
      const stitchRing = new THREE.Mesh(new THREE.TorusGeometry(0.0205, 0.0018, 6, 14), stitchMat);
      stitchRing.rotation.x = Math.PI / 2;
      stitchRing.position.set(side * 0.114, ry, 0.005);
      wheelTurnPivot.add(stitchRing);
    });

    // Carbon rear shift paddle
    const paddle = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.026, 0.006), wheelCarbonMat);
    paddle.position.set(side * 0.072, 0.015, -0.022);
    paddle.rotation.z = side * 0.12;
    wheelTurnPivot.add(paddle);

    // Driver gloved hand wrapping grip (palm, fingers, thumb, cuff)
    const handGroup = new THREE.Group();
    handGroup.position.set(side * 0.116, -0.005, 0.012);
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.075, 0.042), gloveMat);
    palm.position.set(side * 0.012, 0, 0.008);
    handGroup.add(palm);

    const fingers = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.068, 0.028), gloveMat);
    fingers.position.set(side * -0.008, -0.002, -0.004);
    handGroup.add(fingers);

    const thumb = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.022, 0.032), gloveMat);
    thumb.position.set(side * -0.014, 0.034, 0.016);
    thumb.rotation.z = side * -0.35;
    handGroup.add(thumb);

    const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.085, 8), cuffMat);
    wrist.rotation.x = Math.PI / 2 - 0.15;
    wrist.position.set(side * 0.02, -0.042, 0.055);
    handGroup.add(wrist);

    wheelTurnPivot.add(handGroup);
  });

  // 3 metallic rotary dials with dark bezels & indicator ticks along the lower face
  const dialColors = [0xe10600, 0xfacc15, 0x38bdf8];
  const dialBezelMat = new THREE.MeshStandardMaterial({ color: 0x0f131a, metalness: 0.8, roughness: 0.3 });
  [-0.044, 0, 0.044].forEach((dx, idx) => {
    const bezel = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.008, 12), dialBezelMat);
    bezel.rotation.x = Math.PI / 2;
    bezel.position.set(dx, -0.042, 0.011);
    wheelTurnPivot.add(bezel);

    const dial = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0095, 0.0095, 0.012, 12),
      new THREE.MeshStandardMaterial({ color: dialColors[idx], metalness: 0.65, roughness: 0.25 })
    );
    dial.rotation.x = Math.PI / 2;
    dial.position.set(dx, -0.042, 0.014);
    wheelTurnPivot.add(dial);
  });

  // 6 tactile ringed buttons flanking the OLED screen
  const btnSpec: Array<[number, number, number]> = [
    [-0.082, 0.032, 0x22c55e],
    [-0.082, 0.006, 0xe10600],
    [-0.082, -0.02, 0x38bdf8],
    [0.082, 0.032, 0xfacc15],
    [0.082, 0.006, 0xe10600],
    [0.082, -0.02, 0x94a3b8],
  ];
  btnSpec.forEach(([bx, by, col]) => {
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.006, 10), dialBezelMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.set(bx, by, 0.011);
    wheelTurnPivot.add(collar);

    const btn = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0062, 0.0062, 0.009, 10),
      new THREE.MeshStandardMaterial({ color: col, roughness: 0.3, metalness: 0.25 })
    );
    btn.rotation.x = Math.PI / 2;
    btn.position.set(bx, by, 0.013);
    wheelTurnPivot.add(btn);
  });

  // 15 top RPM shift LEDs (5 green, 5 red, 5 blue)
  const shiftLedMats: THREE.MeshStandardMaterial[] = [];
  const ledGeo = new THREE.CylinderGeometry(0.0032, 0.0032, 0.005, 8);
  ledGeo.rotateX(Math.PI / 2);
  for (let i = 0; i < 15; i++) {
    const ledColor = i < 5 ? 0x22c55e : i < 10 ? 0xef4444 : 0x38bdf8;
    const ledMat = new THREE.MeshStandardMaterial({
      color: 0x111827,
      emissive: new THREE.Color(ledColor),
      emissiveIntensity: 0.05,
      roughness: 0.2,
    });
    shiftLedMats.push(ledMat);
    const ledMesh = new THREE.Mesh(ledGeo, ledMat);
    ledMesh.position.set(-0.064 + i * (0.128 / 14), 0.059, 0.014);
    wheelTurnPivot.add(ledMesh);
  }

  // Live or cached OLED telemetry screen
  let wheelDashboard: WheelDashboardController | undefined;
  let screenTex: THREE.Texture;
  if (liveDashboard) {
    wheelDashboard = createWheelDashboardController(accentColor, anisotropy);
    screenTex = wheelDashboard.texture;
  } else {
    screenTex = getSteeringWheelTexture(accentColor, quality, anisotropy);
  }

  const wheelScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.124, 0.076),
    new THREE.MeshBasicMaterial({ map: screenTex })
  );
  wheelScreen.position.set(0, 0.01, 0.0145);
  wheelTurnPivot.add(wheelScreen);

  return { steeringWheelGroup, wheelTurnPivot, shiftLedMats, wheelDashboard };
}

function addCockpitOrigamiCrane(
  group: THREE.Group,
  colorType: 'blue' | 'gold'
): void {
  const craneColor = colorType === 'gold' ? 0xc9a227 : 0x5ba3e8;
  const craneMat = new THREE.MeshStandardMaterial({
    color: craneColor,
    emissive: colorType === 'gold' ? 0x6b500b : 0x16426e,
    emissiveIntensity: 0.45,
    roughness: 0.45,
    metalness: colorType === 'gold' ? 0.42 : 0.08,
    side: THREE.DoubleSide,
  });
  const crane = new THREE.Group();
  const body = new THREE.Mesh(new THREE.OctahedronGeometry(0.024, 0), craneMat);
  body.scale.set(0.7, 0.55, 1.35);
  crane.add(body);

  const wingGeo = new THREE.BufferGeometry();
  wingGeo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        0, 0, -0.015,
        -0.048, 0.018, 0.005,
        0, 0, 0.018,
        0, 0, -0.015,
        0, 0, 0.018,
        0.048, 0.018, 0.005,
      ],
      3
    )
  );
  wingGeo.computeVertexNormals();
  const wings = new THREE.Mesh(wingGeo, craneMat);
  crane.add(wings);

  const tape = new THREE.Mesh(
    new THREE.BoxGeometry(0.018, 0.004, 0.026),
    new THREE.MeshBasicMaterial({ color: 0xe5dec9 })
  );
  tape.position.set(0, -0.014, 0);
  crane.add(tape);

  crane.position.set(0.115, 0.565, -0.24);
  crane.rotation.set(0.18, -0.25, 0.08);
  group.add(crane);
}

/**
 * Creates an angled tubular suspension wishbone link between chassis and hub.
 */
function createTubeLink(
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  radius: number,
  mat: THREE.Material
): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(p2, p1);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(radius, radius, len, 6);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(p1).add(p2).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return mesh;
}

/**
 * Builds a sleek, sculpted 3D Formula 1 racing car with lofted monocoque,
 * coke-bottle sidepods, cambered multi-element wings, curved halo, and lathe tires.
 */
export function buildFormulaCar(
  car: FormulaCar,
  castShadowOrOptions: boolean | CarBuildOptions = true
): FormulaCarRig {
  const opts: CarBuildOptions =
    typeof castShadowOrOptions === 'boolean'
      ? { castShadow: castShadowOrOptions }
      : castShadowOrOptions;
  const castShadow = opts.ghost ? false : opts.castShadow ?? true;
  if (car.design.isAuroraSignature) {
    return buildAuroraCar(car, opts);
  }
  if (car.design.isHadesPrototype) {
    return buildHadesCar(car, opts);
  }
  if (car.design.isHyperPrototype) {
    return buildHyperPrototypeCar(car, opts);
  }
  const livery = opts.liveryOverride ?? car.livery;
  const { design } = car;
  const quality = opts.quality ?? 'Medium';
  const anisotropy = opts.anisotropy ?? 4;
  const helmetColor = opts.helmetColorOverride ?? livery.helmet;
  const group = new THREE.Group();

  const carbonTex = getCarbonWeaveTexture(quality, anisotropy);
  const flakeNormal = quality === 'Low' ? null : getPaintFlakeNormalMap(quality, anisotropy);
  const tyreRubberTex = getTyreRubberTexture(quality, anisotropy);
  const compoundWord: TyreCompound = opts.tyreCompound ?? 'Medium';
  const compoundSpec = TYRE_COMPOUNDS[compoundWord] ?? TYRE_COMPOUNDS.Medium;
  const tyreNormal = getTyreTreadNormalMap(quality, anisotropy, compoundSpec.isWetTread);
  const sidewallTex = getTyreSidewallDecalTexture(compoundSpec.color, compoundSpec.label, quality, anisotropy);

  const primaryMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(livery.primary),
    metalness: 0.44,
    roughness: 0.2,
    clearcoat: 0.95,
    clearcoatRoughness: 0.1,
    envMapIntensity: 1.4,
    normalMap: flakeNormal,
    normalScale: new THREE.Vector2(0.08, 0.08),
  });
  applyMetallicFlakeShader(primaryMat, quality, 0.24);

  const secondaryMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(livery.secondary),
    metalness: 0.34,
    roughness: 0.28,
    clearcoat: 0.72,
    clearcoatRoughness: 0.16,
    envMapIntensity: 1.1,
    normalMap: flakeNormal,
    normalScale: new THREE.Vector2(0.06, 0.06),
  });
  applyMetallicFlakeShader(secondaryMat, quality, 0.16);

  const accentMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(livery.accent),
    metalness: 0.38,
    roughness: 0.22,
    clearcoat: 0.85,
    clearcoatRoughness: 0.12,
    envMapIntensity: 1.25,
  });

  const wingMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(livery.wing),
    map: carbonTex,
    metalness: 0.38,
    roughness: 0.3,
    clearcoat: 0.72,
    clearcoatRoughness: 0.16,
    envMapIntensity: 0.95,
  });

  const carbonMat = new THREE.MeshStandardMaterial({
    map: carbonTex,
    color: 0xffffff,
    metalness: 0.28,
    roughness: 0.44,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    map: tyreRubberTex,
    normalMap: tyreNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    color: 0xffffff,
    metalness: 0.04,
    roughness: 0.86,
  });

  const sidewallMat = new THREE.MeshBasicMaterial({
    map: sidewallTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const brakeDiscEmissive = quality === 'Low' ? null : getBrakeDiscEmissiveMap(quality, anisotropy);
  const brakeGlowMat = new THREE.MeshStandardMaterial({
    color: 0x8f97a3,
    emissive: new THREE.Color(0xff4d00),
    emissiveMap: brakeDiscEmissive,
    emissiveIntensity: 0,
    metalness: 0.78,
    roughness: 0.3,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: design.wheelStyle === 'gold-lip' ? 0xd4af37 : 0xc0c6d0,
    metalness: 0.85,
    roughness: 0.2,
  });

  const caliperMat = new THREE.MeshStandardMaterial({
    color: 0xe10600,
    metalness: 0.45,
    roughness: 0.3,
  });

  const helmetMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(helmetColor),
    metalness: 0.45,
    roughness: 0.16,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.45,
  });

  const goldMat = new THREE.MeshPhysicalMaterial({
    color: 0xd4af37,
    metalness: 0.9,
    roughness: 0.18,
    clearcoat: 0.7,
  });

  const emberMat = new THREE.MeshStandardMaterial({
    color: 0xff2814,
    emissive: new THREE.Color(0xff1e08),
    emissiveIntensity: 2.2,
    roughness: 0.2,
  });

  const enableShadows = (mesh: THREE.Object3D) => {
    mesh.castShadow = castShadow;
    mesh.receiveShadow = castShadow;
  };

  // --- SOFT GROUNDED CONTACT SHADOW ---
  const wheelCoords = [
    { x: -0.92, z: -1.62, isFront: true },
    { x: 0.92, z: -1.62, isFront: true },
    { x: -0.96, z: 1.48, isFront: false },
    { x: 0.96, z: 1.48, isFront: false },
  ];
  const contactShadow = createCarContactShadow(2.8, 5.5, wheelCoords, 0.74);
  group.add(contactShadow);

  // --- SCULPTED GROUND-EFFECT FLOOR, TITANIUM SKID PLANK, GEARBOX & ENCLOSED VENTURI DIFFUSER ---
  const fwSpan = design.sidepodStyle === 'wide-aero' ? 0.92 : 0.84;
  const floorShape = new THREE.Shape();
  floorShape.moveTo(0, -1.05); // Front T-tray tip (Shape Y maps to -Z after rotateX)
  floorShape.lineTo(0.28, -0.95);
  floorShape.lineTo(fwSpan, -0.52);
  floorShape.quadraticCurveTo(fwSpan + 0.04, 0.25, fwSpan - 0.06, 1.02);
  floorShape.lineTo(0.56, 1.48);
  floorShape.lineTo(0.46, 2.04);
  floorShape.lineTo(-0.46, 2.04);
  floorShape.lineTo(-0.56, 1.48);
  floorShape.lineTo(-(fwSpan - 0.06), 1.02);
  floorShape.quadraticCurveTo(-(fwSpan + 0.04), 0.25, -fwSpan, -0.52);
  floorShape.lineTo(-0.28, -0.95);
  floorShape.closePath();

  const floorGeo = new THREE.ExtrudeGeometry(floorShape, {
    depth: 0.05,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.02,
    bevelSegments: 2,
  });
  floorGeo.rotateX(Math.PI / 2);
  const floorMesh = new THREE.Mesh(floorGeo, carbonMat);
  floorMesh.position.set(0, 0.14, 0);
  enableShadows(floorMesh);
  group.add(floorMesh);

  // Full-length Underbody Carbon/Titanium Skid Plank (seated strictly below floor bottom y = 0.075)
  const skidPlank = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.014, 2.94), secondaryMat);
  skidPlank.position.set(0, 0.070, 0.48);
  group.add(skidPlank);

  [-0.78, -0.05, 0.78, 1.52].forEach((zBlock) => {
    const wearBlock = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.016, 0.15), rimMat);
    wearBlock.position.set(0, 0.067, zBlock);
    group.add(wearBlock);
  });

  // Under-nose T-tray Stay Keel & Sidepod Undercut Vertical Floor Strakes
  const frontKeel = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, 0.42), carbonMat);
  frontKeel.position.set(0, 0.22, -0.96);
  group.add(frontKeel);
  [-1, 1].forEach((side) => {
    const undercutStrake = new THREE.Mesh(new THREE.BoxGeometry(0.020, 0.072, 0.56), carbonMat);
    undercutStrake.position.set(side * (fwSpan - 0.16), 0.175, -0.22);
    undercutStrake.rotation.y = side * 0.12;
    undercutStrake.rotation.z = side * -0.18;
    group.add(undercutStrake);
  });

  // Carbon Rear Gearbox Casing & Enclosed Venturi Diffuser Roof + Kick-Up Side Walls + 5 Strakes
  const gearboxShell = new THREE.Mesh(
    createLoftedShell([
      { z: 1.24, yCenter: 0.30, halfW: 0.18, halfHTop: 0.14, halfHBot: 0.16, roundness: 0.65 },
      { z: 1.65, yCenter: 0.29, halfW: 0.16, halfHTop: 0.13, halfHBot: 0.15, roundness: 0.72 },
      { z: 2.08, yCenter: 0.29, halfW: 0.12, halfHTop: 0.10, halfHBot: 0.10, roundness: 0.82 },
    ], 12),
    carbonMat
  );
  enableShadows(gearboxShell);
  group.add(gearboxShell);

  const diffuserRoof = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.024, 0.68), carbonMat);
  diffuserRoof.position.set(0, 0.20, 1.80);
  diffuserRoof.rotation.x = -0.24;
  enableShadows(diffuserRoof);
  group.add(diffuserRoof);

  // Curved Venturi Exit Ramp Lip & Twin Wastegate Tailpipes
  const diffuserLip = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.022, 0.14), accentMat);
  diffuserLip.position.set(0, 0.285, 2.12);
  diffuserLip.rotation.x = -0.34;
  group.add(diffuserLip);

  [-1, 1].forEach((side) => {
    const wastegate = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.025, 0.22, 8), rimMat);
    wastegate.rotation.x = Math.PI / 2;
    wastegate.position.set(side * 0.075, 0.34, 1.98);
    group.add(wastegate);
  });

  [-0.45, -0.30, -0.15, 0, 0.15, 0.30, 0.45].forEach((xPos, idx) => {
    const isOuterWall = idx === 0 || idx === 6;
    const strake = new THREE.Mesh(
      new THREE.BoxGeometry(isOuterWall ? 0.026 : 0.02, isOuterWall ? 0.16 : 0.13, 0.62),
      carbonMat
    );
    strake.position.set(xPos, 0.18, 1.84);
    strake.rotation.x = -0.24;
    group.add(strake);
  });

  if (design.hasFloorWinglets) {
    [-1, 1].forEach((side) => {
      const edgeBlade = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.09, 1.45), accentMat);
      edgeBlade.position.set(side * (fwSpan - 0.02), 0.18, 0.25);
      edgeBlade.rotation.z = side * -0.22;
      group.add(edgeBlade);
    });
  }

  // Hyper-Prototype Molten Ground-Effect Floor Edge & Gold Barge Fin
  if (design.isHyperPrototype) {
    [-1, 1].forEach((side) => {
      const trimTube = new THREE.Mesh(
        new THREE.TubeGeometry(
          new THREE.CatmullRomCurve3([
            new THREE.Vector3(side * 0.3, 0.13, -0.95),
            new THREE.Vector3(side * (fwSpan + 0.02), 0.13, -0.45),
            new THREE.Vector3(side * (fwSpan + 0.01), 0.13, 0.95),
            new THREE.Vector3(side * 0.48, 0.14, 1.98),
          ]),
          16,
          0.015,
          6,
          false
        ),
        emberMat
      );
      group.add(trimTube);

      const goldBarge = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.22, 0.65), goldMat);
      goldBarge.position.set(side * (fwSpan - 0.08), 0.25, -0.78);
      goldBarge.rotation.y = side * 0.18;
      group.add(goldBarge);
    });
  }

  // --- LOFTED MONOCOQUE FUSELAGE & NOSE CONE ---
  const isNeedle = design.noseStyle === 'needle';
  const isHighNose = design.noseStyle === 'high-nose';
  const isShovel = design.noseStyle === 'shovel-scoop';
  const isWedge = design.noseStyle === 'wedge-led';

  const noseTipY = isHighNose ? 0.38 : isNeedle ? 0.22 : 0.21;
  const noseTipW = isNeedle ? 0.055 : isShovel ? 0.22 : 0.11;
  const noseTipZ = isNeedle ? -2.76 : -2.62;

  const fuselageStations: LoftStation[] = [
    { z: noseTipZ, yCenter: noseTipY, halfW: noseTipW, halfHTop: 0.045, halfHBot: 0.035, roundness: 0.9 },
    { z: -2.25, yCenter: isHighNose ? 0.41 : 0.27, halfW: isNeedle ? 0.13 : 0.19, halfHTop: 0.09, halfHBot: 0.07, roundness: 0.85 },
    { z: -1.65, yCenter: isHighNose ? 0.44 : 0.34, halfW: 0.25, halfHTop: 0.14, halfHBot: 0.12, roundness: 0.82 },
    { z: -1.0, yCenter: 0.39, halfW: 0.31, halfHTop: 0.19, halfHBot: 0.17, roundness: 0.78 },
    { z: -0.45, yCenter: 0.42, halfW: 0.34, halfHTop: 0.21, halfHBot: 0.2, roundness: 0.76 },
    { z: 0.15, yCenter: 0.44, halfW: 0.34, halfHTop: 0.24, halfHBot: 0.22, roundness: 0.78 },
    { z: 0.75, yCenter: 0.46, halfW: 0.29, halfHTop: 0.26, halfHBot: 0.22, roundness: 0.85 },
    { z: 1.35, yCenter: 0.41, halfW: 0.2, halfHTop: 0.2, halfHBot: 0.18, roundness: 0.9 },
    { z: 1.98, yCenter: 0.34, halfW: 0.11, halfHTop: 0.12, halfHBot: 0.11, roundness: 0.95 },
  ];

  const fuselageGeo = createLoftedShell(fuselageStations, 16);
  const fuselageMesh = new THREE.Mesh(fuselageGeo, primaryMat);
  enableShadows(fuselageMesh);
  group.add(fuselageMesh);

  // Accent Racing Spine / Nose Decal Curve
  const stripeStations: LoftStation[] = [
    { z: noseTipZ + 0.1, yCenter: noseTipY + 0.048, halfW: noseTipW * 0.55, halfHTop: 0.012, halfHBot: 0.005 },
    { z: -2.0, yCenter: isHighNose ? 0.505 : 0.375, halfW: 0.085, halfHTop: 0.015, halfHBot: 0.005 },
    { z: -1.1, yCenter: 0.575, halfW: 0.095, halfHTop: 0.016, halfHBot: 0.005 },
    { z: -0.62, yCenter: 0.605, halfW: 0.075, halfHTop: 0.014, halfHBot: 0.005 },
  ];
  const noseStripe = new THREE.Mesh(createLoftedShell(stripeStations, 8), accentMat);
  group.add(noseStripe);

  // Special Nose Aero Variants
  if (design.noseStyle === 'walrus-twin') {
    [-1, 1].forEach((side) => {
      const tusk = new THREE.Mesh(
        createLoftedShell([
          { z: -2.65, yCenter: 0.21, halfW: 0.045, halfHTop: 0.04, halfHBot: 0.03 },
          { z: -1.85, yCenter: 0.32, halfW: 0.075, halfHTop: 0.07, halfHBot: 0.05 },
        ], 10),
        design.isHyperPrototype ? goldMat : accentMat
      );
      tusk.position.x = side * 0.17;
      group.add(tusk);

      // Vertical carbon stay connecting walrus tusk firmly onto front wing mainplane
      const walrusStay = createTubeLink(
        new THREE.Vector3(side * 0.17, 0.21, -2.48),
        new THREE.Vector3(side * 0.17, 0.155, -2.50),
        0.016,
        carbonMat
      );
      group.add(walrusStay);

      if (design.isHyperPrototype) {
        const fangLed = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.028, 0.48), emberMat);
        fangLed.position.set(side * 0.17, 0.24, -2.42);
        fangLed.rotation.x = 0.12;
        group.add(fangLed);
      }
    });
  } else if (isHighNose) {
    [-1, 1].forEach((side) => {
      const strut = createTubeLink(
        new THREE.Vector3(side * 0.12, 0.36, -2.38),
        new THREE.Vector3(side * 0.14, 0.16, -2.44),
        0.026,
        carbonMat
      );
      group.add(strut);
    });
  } else if (isWedge) {
    const ledArc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.022, 0.34, 8),
      new THREE.MeshBasicMaterial({ color: 0xff2b20 })
    );
    ledArc.rotation.z = Math.PI / 2;
    ledArc.position.set(0, 0.22, -2.6);
    group.add(ledArc);
  } else if (isShovel) {
    const scoop = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 0.34, 8), carbonMat);
    scoop.rotation.x = Math.PI / 2;
    scoop.scale.set(1.5, 0.45, 1);
    scoop.position.set(0, 0.47, -1.45);
    group.add(scoop);
  }

  if (design.hasNoseCanards) {
    [-1, 1].forEach((side) => {
      const canardShape = new THREE.Shape();
      canardShape.moveTo(0, 0);
      if (side > 0) {
        canardShape.quadraticCurveTo(0.18, 0.06, 0.22, 0.26);
        canardShape.lineTo(0.02, 0.28);
      } else {
        canardShape.lineTo(-0.02, 0.28);
        canardShape.lineTo(-0.22, 0.26);
        canardShape.quadraticCurveTo(-0.18, 0.06, 0, 0);
      }
      canardShape.closePath();
      const cGeo = new THREE.ExtrudeGeometry(canardShape, { depth: 0.022, bevelEnabled: false });
      cGeo.rotateX(Math.PI / 2);
      const canard = new THREE.Mesh(cGeo, accentMat);
      canard.position.set(side * 0.22, 0.38, -1.9);
      group.add(canard);
    });
  }

  // --- SCULPTED COKE-BOTTLE SIDEPODS ---
  const isZeroPod = design.sidepodStyle === 'zero-pod';
  const isWidePod = design.sidepodStyle === 'wide-aero';
  const podPeakW = isZeroPod ? 0.14 : isWidePod ? 0.32 : 0.26;
  const podOffset = isZeroPod ? 0.38 : isWidePod ? 0.56 : 0.5;

  [-1, 1].forEach((side) => {
    const podStations: LoftStation[] = [
      { z: -0.62, yCenter: 0.39, halfW: podPeakW * 0.72, halfHTop: 0.13, halfHBot: 0.08, roundness: 0.8 },
      { z: -0.25, yCenter: 0.36, halfW: podPeakW, halfHTop: 0.16, halfHBot: 0.14, roundness: 0.78 },
      { z: 0.35, yCenter: 0.34, halfW: podPeakW * 0.92, halfHTop: 0.15, halfHBot: 0.14, roundness: 0.82 },
      { z: 0.95, yCenter: 0.3, halfW: podPeakW * 0.62, halfHTop: 0.12, halfHBot: 0.11, roundness: 0.88 },
      { z: 1.55, yCenter: 0.26, halfW: podPeakW * 0.25, halfHTop: 0.08, halfHBot: 0.07, roundness: 0.95 },
    ];
    const podMesh = new THREE.Mesh(createLoftedShell(podStations, 12), primaryMat);
    podMesh.position.x = side * podOffset;
    enableShadows(podMesh);
    group.add(podMesh);

    // Sculpted Carbon Radiator Inlet Mouth tucked cleanly into sidepod shoulder
    const inletGeo = new THREE.SphereGeometry(podPeakW * 0.68, 10, 8);
    inletGeo.scale(0.88, 0.56, 0.30);
    const inlet = new THREE.Mesh(inletGeo, design.isHyperPrototype ? emberMat : carbonMat);
    inlet.position.set(side * podOffset, 0.395, -0.58);
    group.add(inlet);

    if (design.isHyperPrototype) {
      for (let g = 0; g < 3; g++) {
        const gillFin = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.03, 0.16), goldMat);
        gillFin.position.set(side * (podOffset + 0.08), 0.48, -0.08 + g * 0.28);
        gillFin.rotation.y = side * -0.45;
        gillFin.rotation.x = 0.25;
        group.add(gillFin);
      }
    }

    // Undercut Sidepod Floor Vane & Shoulder Cooling Louvers
    const undercutVane = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.13, 0.72), carbonMat);
    undercutVane.position.set(side * (podOffset + podPeakW * 0.62), 0.20, -0.22);
    undercutVane.rotation.y = side * 0.14;
    group.add(undercutVane);

    if (quality !== 'Low') {
      for (let g = 0; g < 3; g++) {
        const shoulderLouver = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.014, 0.045), carbonMat);
        shoulderLouver.position.set(side * (podOffset - 0.02), 0.485, -0.05 + g * 0.14);
        shoulderLouver.rotation.x = 0.22;
        group.add(shoulderLouver);
      }
    }

    // Sleek Flowing Sidepod Accent Stripe
    const stripeGeo = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * (podOffset + podPeakW * 0.82), 0.38, -0.45),
        new THREE.Vector3(side * (podOffset + podPeakW * 0.94), 0.35, 0.2),
        new THREE.Vector3(side * (podOffset + podPeakW * 0.45), 0.29, 1.15),
      ]),
      12,
      0.022,
      6,
      false
    );
    group.add(new THREE.Mesh(stripeGeo, accentMat));

    if (design.sidepodStyle === 'louvered') {
      for (let l = 0; l < 4; l++) {
        const gill = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.02, 0.055), secondaryMat);
        gill.position.set(side * podOffset, 0.5, -0.1 + l * 0.22);
        gill.rotation.x = 0.22;
        group.add(gill);
      }
    } else if (design.sidepodStyle === 'chimney') {
      const chimney = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.09, 0.22, 8),
        secondaryMat
      );
      chimney.rotation.x = -0.35;
      chimney.position.set(side * (podOffset - 0.04), 0.52, 0.22);
      group.add(chimney);
    }
  });

  // --- SCULPTED AIRBOX, ENGINE COVER COWL & SHARK FIN ---
  if (design.finStyle === 'dual-tunnel') {
    [-1, 1].forEach((side) => {
      const horn = new THREE.Mesh(
        createLoftedShell([
          { z: 0.22, yCenter: 0.69, halfW: 0.075, halfHTop: 0.11, halfHBot: 0.08 },
          { z: 0.65, yCenter: 0.72, halfW: 0.085, halfHTop: 0.1, halfHBot: 0.08 },
          { z: 1.2, yCenter: 0.6, halfW: 0.05, halfHTop: 0.06, halfHBot: 0.06 },
        ], 10),
        primaryMat
      );
      horn.position.x = side * 0.14;
      group.add(horn);
    });
  } else {
    const airboxMesh = new THREE.Mesh(
      createLoftedShell([
        { z: 0.18, yCenter: 0.74, halfW: 0.12, halfHTop: 0.12, halfHBot: 0.08, roundness: 0.88 },
        { z: 0.45, yCenter: 0.77, halfW: 0.14, halfHTop: 0.13, halfHBot: 0.11, roundness: 0.9 },
        { z: 0.95, yCenter: 0.71, halfW: 0.1, halfHTop: 0.1, halfHBot: 0.11, roundness: 0.9 },
        { z: 1.55, yCenter: 0.54, halfW: 0.045, halfHTop: 0.06, halfHBot: 0.07, roundness: 0.95 },
      ], 12),
      secondaryMat
    );
    enableShadows(airboxMesh);
    group.add(airboxMesh);

    // Dark oval airbox intake scoop
    const intakeHole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.06, 10), carbonMat);
    intakeHole.rotation.x = Math.PI / 2;
    intakeHole.position.set(0, 0.76, 0.2);
    group.add(intakeHole);
  }

  // Sculpted Shark Fin / V-Tail / T-Wing
  if (design.finStyle === 'v-tail') {
    [-1, 1].forEach((side) => {
      const vShape = new THREE.Shape();
      vShape.moveTo(0, 0);
      vShape.lineTo(0.95, 0);
      vShape.quadraticCurveTo(0.85, 0.34, 0.18, 0.38);
      vShape.closePath();
      const vGeo = new THREE.ExtrudeGeometry(vShape, { depth: 0.024, bevelEnabled: false });
      vGeo.rotateY(-Math.PI / 2);
      const vFin = new THREE.Mesh(vGeo, accentMat);
      vFin.position.set(side * 0.14, 0.62, 0.68);
      vFin.rotation.z = side * -0.45;
      group.add(vFin);
    });
  } else if (design.finStyle !== 'teardrop') {
    const finShape = new THREE.Shape();
    finShape.moveTo(0, 0);
    finShape.lineTo(1.12, 0);
    finShape.lineTo(1.06, 0.3);
    finShape.quadraticCurveTo(0.45, 0.38, 0.04, 0.24);
    finShape.closePath();
    const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: 0.026, bevelEnabled: false });
    finGeo.rotateY(-Math.PI / 2);
    const sharkFin = new THREE.Mesh(finGeo, secondaryMat);
    sharkFin.position.set(0.013, 0.56, 0.65);
    enableShadows(sharkFin);
    group.add(sharkFin);

    if (design.finStyle === 't-wing') {
      const tPost = createTubeLink(
        new THREE.Vector3(0, 0.82, 1.58),
        new THREE.Vector3(0, design.bodyVariant === 'nocturne-batwing' ? 1.01 : 0.96, 1.59),
        0.016,
        carbonMat
      );
      const tWing = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.025, 0.14), accentMat);
      tWing.position.set(0, 0.96, 1.56);
      group.add(tPost, tWing);
    }
  }

  // Exhaust Tailpipes (Quad Afterburners on Hyper Prototype)
  if (design.isHyperPrototype) {
    [-0.12, -0.04, 0.04, 0.12].forEach((ex, idx) => {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, 0.32, 10), goldMat);
      pipe.rotation.x = Math.PI / 2 - 0.12;
      pipe.position.set(ex, idx === 1 || idx === 2 ? 0.41 : 0.36, 2.06);
      const core = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.04, 8), emberMat);
      core.rotation.x = Math.PI / 2 - 0.12;
      core.position.set(ex, idx === 1 || idx === 2 ? 0.425 : 0.375, 2.21);
      group.add(pipe, core);
    });
  } else {
    const exhaustOffsets = design.hasTwinExhaust ? [-0.09, 0.09] : [0];
    exhaustOffsets.forEach((ex) => {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.055, 0.28, 10), rimMat);
      pipe.rotation.x = Math.PI / 2 - 0.12;
      pipe.position.set(ex, 0.38, 2.04);
      group.add(pipe);
    });
  }

  // --- COCKPIT, BUTTERFLY STEERING WHEEL, HEADREST, HELMET, HALO & CHROME MIRRORS ---
  const cockpitWell = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.18, 14), carbonMat);
  cockpitWell.scale.set(0.95, 1, 1.85);
  cockpitWell.position.set(0, 0.46, -0.06);
  group.add(cockpitWell);

  // Thick FIA Foam Headrest Surround Collar cradling helmet + Driver Suit Shoulders
  const headrest = new THREE.Mesh(
    new THREE.CylinderGeometry(0.235, 0.245, 0.075, 14, 1, false, -1.65, 3.3),
    secondaryMat
  );
  headrest.position.set(0, 0.615, 0.08);
  group.add(headrest);

  const driverShoulders = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.24), primaryMat);
  driverShoulders.position.set(0, 0.53, 0.03);
  group.add(driverShoulders);

  const driverNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.085, 0.10, 10), carbonMat);
  driverNeck.position.set(0, 0.585, 0.02);
  group.add(driverNeck);

  // Angled Carbon Steering Column & Butterfly F1 Steering Wheel with OLED Telemetry Display
  const steerColumn = createTubeLink(
    new THREE.Vector3(0, 0.54, -0.50),
    new THREE.Vector3(0, 0.635, -0.34),
    0.017,
    carbonMat
  );
  group.add(steerColumn);

  const wheelOffset: [number, number, number] = design.cockpit?.wheelOffset ?? [0, 0.635, -0.34];
  const {
    steeringWheelGroup,
    wheelTurnPivot,
    shiftLedMats,
    wheelDashboard,
  } = createDetailedCockpitWheel(
    wheelOffset,
    livery.accent,
    livery.primary,
    carbonMat,
    quality,
    anisotropy,
    Boolean(opts.liveWheelDashboard)
  );
  group.add(steeringWheelGroup);

  // Driver Helmet with Curved Tinted Visor, Aero Spoiler, Brow Strip & HANS Collar
  const helmetGroup = new THREE.Group();
  helmetGroup.userData.noMerge = true;
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.155, 18, 14), helmetMat);
  helmet.scale.set(0.95, 1.0, 1.12);
  helmet.position.set(0, 0.65, 0.02);
  enableShadows(helmet);
  helmetGroup.add(helmet);

  const helmetSpoiler = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.032, 0.11), accentMat);
  helmetSpoiler.position.set(0, 0.75, 0.12);
  helmetSpoiler.rotation.x = -0.28;
  helmetGroup.add(helmetSpoiler);

  const hansCollar = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.028, 8, 14, Math.PI * 1.15), carbonMat);
  hansCollar.rotation.x = Math.PI / 2 - 0.15;
  hansCollar.rotation.z = -Math.PI * 0.075;
  hansCollar.position.set(0, 0.54, 0.04);
  helmetGroup.add(hansCollar);

  const visor = new THREE.Mesh(
    new THREE.CylinderGeometry(0.158, 0.158, 0.07, 16, 1, false, -0.85, 1.7),
    new THREE.MeshPhysicalMaterial({ color: 0x0a0d14, metalness: 0.9, roughness: 0.06, clearcoat: 1, envMapIntensity: 1.5 })
  );
  visor.rotation.y = Math.PI;
  visor.position.set(0, 0.66, 0.0);
  helmetGroup.add(visor);

  const visorStrip = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.16, 0.018, 14, 1, false, -0.8, 1.6),
    accentMat
  );
  visorStrip.rotation.y = Math.PI;
  visorStrip.position.set(0, 0.692, 0.0);
  helmetGroup.add(visorStrip);
  group.add(helmetGroup);

  // Sculpted Curved Halo with Aero Fairing & Shoulder Winglets
  const haloCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.24, 0.64, 0.14),
    new THREE.Vector3(-0.23, 0.84, -0.12),
    new THREE.Vector3(0, 0.855, -0.34),
    new THREE.Vector3(0.23, 0.84, -0.12),
    new THREE.Vector3(0.24, 0.64, 0.14),
  ]);
  const haloArch = new THREE.Mesh(
    new THREE.TubeGeometry(haloCurve, 20, 0.025, 10, false),
    design.isHyperPrototype ? goldMat : carbonMat
  );
  enableShadows(haloArch);
  group.add(haloArch);

  const haloFairing = new THREE.Mesh(
    new THREE.TubeGeometry(haloCurve, 16, 0.015, 6, false),
    primaryMat
  );
  haloFairing.position.y = 0.014;
  group.add(haloFairing);

  [-1, 1].forEach((side) => {
    const haloWinglet = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.014, 0.14), carbonMat);
    haloWinglet.position.set(side * 0.255, 0.74, -0.08);
    haloWinglet.rotation.z = side * -0.18;
    group.add(haloWinglet);
  });

  if (design.isHyperPrototype) {
    // Sleek Fighter-Jet Semi-Enclosed Tinted Cockpit Canopy
    const canopyGeo = new THREE.SphereGeometry(0.26, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.52);
    canopyGeo.scale(0.95, 0.85, 2.2);
    const canopyMat = new THREE.MeshPhysicalMaterial({
      color: 0x10131c,
      metalness: 0.75,
      roughness: 0.06,
      clearcoat: 1,
      transparent: true,
      opacity: 0.78,
    });
    const canopy = new THREE.Mesh(canopyGeo, canopyMat);
    canopy.position.set(0, 0.56, -0.06);
    group.add(canopy);
  }

  const haloPillar = createTubeLink(
    new THREE.Vector3(0, 0.855, -0.34),
    new THREE.Vector3(0, 0.58, -0.54),
    0.021,
    carbonMat
  );
  group.add(haloPillar);

  // Dual-Stalk Sculpted Aero Wing Mirrors with Chrome Reflective Glass
  let mirrorLeftMesh: THREE.Mesh | undefined;
  let mirrorRightMesh: THREE.Mesh | undefined;
  [-1, 1].forEach((side) => {
    const innerStalk = createTubeLink(
      new THREE.Vector3(side * 0.30, 0.54, -0.45),
      new THREE.Vector3(side * 0.48, 0.61, -0.48),
      0.011,
      carbonMat
    );
    const lowerStay = createTubeLink(
      new THREE.Vector3(side * 0.46, 0.46, -0.44),
      new THREE.Vector3(side * 0.51, 0.60, -0.48),
      0.009,
      carbonMat
    );
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.065, 0.10), primaryMat);
    housing.position.set(side * 0.51, 0.62, -0.48);
    housing.rotation.y = side * 0.22;
    const mirrorGlass = new THREE.Mesh(createFlippedMirrorPlaneGeo(0.11, 0.044), rimMat);
    mirrorGlass.position.set(side * 0.50, 0.62, -0.428);
    mirrorGlass.rotation.y = side * 0.22;
    if (side < 0) mirrorLeftMesh = mirrorGlass;
    else mirrorRightMesh = mirrorGlass;
    group.add(innerStalk, lowerStay, housing, mirrorGlass);
  });

  // --- SWEPT MULTI-ELEMENT FRONT WING WITH NOSE PYLONS & SLOT DIVIDERS ---
  const frontWingGroup = new THREE.Group();
  const fwWidth = design.noseStyle === 'needle' ? 1.88 : isWidePod ? 2.12 : 1.98;
  const halfFW = fwWidth / 2;

  // Twin sculpted nose-to-wing mounting pylons uniting nose cleanly into frontWingMain + upper flaps
  [-1, 1].forEach((side) => {
    const nosePylon = new THREE.Mesh(new THREE.BoxGeometry(0.030, 0.14, 0.40), carbonMat);
    nosePylon.position.set(side * 0.095, 0.20, -2.30);
    enableShadows(nosePylon);
    frontWingGroup.add(nosePylon);
  });

  const frontWingShape = new THREE.Shape();
  frontWingShape.moveTo(-halfFW, 0.16);
  frontWingShape.lineTo(0, 0);
  frontWingShape.lineTo(halfFW, 0.16);
  frontWingShape.lineTo(halfFW, 0.46);
  frontWingShape.quadraticCurveTo(halfFW * 0.45, 0.34, 0, 0.38);
  frontWingShape.quadraticCurveTo(-halfFW * 0.45, 0.34, -halfFW, 0.46);
  frontWingShape.closePath();

  const frontWingGeo = new THREE.ExtrudeGeometry(frontWingShape, {
    depth: 0.032,
    bevelEnabled: true,
    bevelSize: 0.008,
    bevelThickness: 0.008,
    bevelSegments: 2,
  });
  frontWingGeo.rotateX(Math.PI / 2);
  const frontWingMain = new THREE.Mesh(frontWingGeo, wingMat);
  frontWingMain.position.set(0, 0.155, -2.74);
  enableShadows(frontWingMain);
  frontWingGroup.add(frontWingMain);

  [-1, 1].forEach((side) => {
    // Cambered secondary & tertiary flaps overlapping cleanly between nose pylons & endplate
    const flapLen = halfFW - 0.08;
    const flap2 = new THREE.Mesh(new THREE.BoxGeometry(flapLen, 0.024, 0.15), accentMat);
    flap2.position.set(side * (0.08 + flapLen * 0.5), 0.162, -2.36);
    flap2.rotation.x = 0.22;
    flap2.rotation.y = side * -0.11;
    enableShadows(flap2);
    frontWingGroup.add(flap2);

    const flap3 = new THREE.Mesh(new THREE.BoxGeometry(flapLen - 0.02, 0.022, 0.13), primaryMat);
    flap3.position.set(side * (0.09 + (flapLen - 0.02) * 0.5), 0.190, -2.25);
    flap3.rotation.x = 0.28;
    flap3.rotation.y = side * -0.12;
    enableShadows(flap3);
    frontWingGroup.add(flap3);

    const flap4 = new THREE.Mesh(new THREE.BoxGeometry(flapLen - 0.06, 0.018, 0.095), secondaryMat);
    flap4.position.set(side * (0.11 + (flapLen - 0.06) * 0.5), 0.218, -2.16);
    flap4.rotation.x = 0.34;
    flap4.rotation.y = side * -0.14;
    enableShadows(flap4);
    frontWingGroup.add(flap4);

    const footplate = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.014, 0.44), carbonMat);
    footplate.position.set(side * (halfFW + 0.018), 0.125, -2.35);
    frontWingGroup.add(footplate);

    // Compact aerodynamic slot separator dividers seated strictly inside flap stack (no protruding tops)
    [0.42, 0.72].forEach((sFrac) => {
      const slotTab = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.056, 0.24), carbonMat);
      slotTab.position.set(side * (halfFW * sFrac), 0.162, -2.35);
      enableShadows(slotTab);
      frontWingGroup.add(slotTab);
    });

    // Curved FIA-2026 Sculpted Endplate + Outer Diveplane Winglet
    const epShape = new THREE.Shape();
    epShape.moveTo(0, 0);
    epShape.lineTo(0.48, 0.02);
    epShape.quadraticCurveTo(0.44, 0.28, 0.12, 0.30);
    epShape.quadraticCurveTo(0.02, 0.16, 0, 0);
    const epGeo = new THREE.ExtrudeGeometry(epShape, { depth: 0.030, bevelEnabled: false });
    epGeo.rotateY(-Math.PI / 2);
    const ep = new THREE.Mesh(epGeo, primaryMat);
    ep.position.set(side * halfFW, 0.128, -2.57);
    enableShadows(ep);
    frontWingGroup.add(ep);

    const diveplane = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.018, 0.20), carbonMat);
    diveplane.position.set(side * (halfFW + 0.025), 0.24, -2.35);
    diveplane.rotation.x = 0.20;
    enableShadows(diveplane);
    frontWingGroup.add(diveplane);

    if (design.isHyperPrototype) {
      const tipBlade = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.32, 0.36), goldMat);
      tipBlade.position.set(side * (halfFW + 0.04), 0.3, -2.42);
      tipBlade.rotation.z = side * -0.35;
      enableShadows(tipBlade);
      frontWingGroup.add(tipBlade);
    }
  });
  group.add(frontWingGroup);

  // --- CURVED REAR WING, LOWER BEAM WING & ANIMATED HINGED DRS FLAP ---
  const rwSpan =
    design.rearWingStyle === 'low-drag'
      ? 1.02
      : design.rearWingStyle === 'biplane-high'
        ? 1.32
        : 1.18;
  const rwHeight =
    design.rearWingStyle === 'low-drag'
      ? 0.78
      : design.rearWingStyle === 'biplane-high'
        ? 0.98
        : 0.9;

  // Swan-neck pylons
  if (design.rearWingStyle === 'biplane-high' || design.rearWingStyle === 'swept-curved') {
    [-1, 1].forEach((side) => {
      const pylon = createTubeLink(
        new THREE.Vector3(side * 0.15, 0.42, 1.78),
        new THREE.Vector3(side * 0.17, rwHeight + 0.03, 2.02),
        0.022,
        carbonMat
      );
      group.add(pylon);
    });
  } else {
    const pylon = createTubeLink(
      new THREE.Vector3(0, 0.42, 1.78),
      new THREE.Vector3(0, rwHeight + 0.03, 2.02),
      0.026,
      carbonMat
    );
    group.add(pylon);
  }

  // Dual-Element Lower Beam Wing spanning crashPod to both endplates so rear wing endplates never float
  const beamWing = new THREE.Mesh(new THREE.BoxGeometry(rwSpan + 0.02, 0.032, 0.22), carbonMat);
  beamWing.position.set(0, 0.48, 2.02);
  beamWing.rotation.x = 0.20;
  enableShadows(beamWing);
  group.add(beamWing);

  const beamWingUpper = new THREE.Mesh(new THREE.BoxGeometry(rwSpan, 0.022, 0.14), secondaryMat);
  beamWingUpper.position.set(0, 0.535, 2.09);
  beamWingUpper.rotation.x = 0.26;
  group.add(beamWingUpper);

  // Cambered Mainplane & Central DRS Hydraulic Actuator Pod
  const rwMain = new THREE.Mesh(new THREE.BoxGeometry(rwSpan, 0.04, 0.3), wingMat);
  rwMain.position.set(0, rwHeight, 2.08);
  rwMain.rotation.x = design.rearWingStyle === 'low-drag' ? 0.04 : 0.16;
  enableShadows(rwMain);
  group.add(rwMain);

  const drsPod = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.065, 0.18), carbonMat);
  drsPod.position.set(0, rwHeight + 0.06, 2.15);
  group.add(drsPod);

  // Articulated DRS Flap hinged at trailing edge (RaceScene rotates drsFlap.rotation.x when DRS activates)
  const drsPivot = new THREE.Group();
  drsPivot.position.set(0, rwHeight + (design.rearWingStyle === 'low-drag' ? 0.08 : 0.14), 2.27);
  const drsFlapBlade = new THREE.Mesh(new THREE.BoxGeometry(rwSpan - 0.04, 0.032, 0.19), accentMat);
  drsFlapBlade.position.set(0, 0, -0.095);
  drsFlapBlade.rotation.x = design.rearWingStyle === 'low-drag' ? 0.12 : 0.34;
  enableShadows(drsFlapBlade);
  drsPivot.add(drsFlapBlade);
  group.add(drsPivot);

  if (design.isHyperPrototype) {
    const drsGlowBar = new THREE.Mesh(new THREE.BoxGeometry(rwSpan - 0.08, 0.024, 0.04), emberMat);
    drsGlowBar.position.set(0, rwHeight + 0.02, 2.24);
    group.add(drsGlowBar);

    const upperCrest = new THREE.Mesh(new THREE.BoxGeometry(rwSpan + 0.06, 0.03, 0.14), goldMat);
    upperCrest.position.set(0, rwHeight + 0.2, 2.23);
    upperCrest.rotation.x = 0.26;
    group.add(upperCrest);
  }

  // Swept curved rear wing endplates reaching down solidly to beamWing (zero floating gap)
  const repShape = new THREE.Shape();
  repShape.moveTo(0, -0.10);
  repShape.lineTo(0.46, 0.10);
  repShape.quadraticCurveTo(0.5, 0.52, 0.42, 0.62);
  repShape.lineTo(0.06, 0.58);
  repShape.quadraticCurveTo(-0.02, 0.24, 0, -0.10);
  const repGeo = new THREE.ExtrudeGeometry(repShape, { depth: 0.03, bevelEnabled: false });
  repGeo.rotateY(-Math.PI / 2);

  [-1, 1].forEach((side) => {
    const rep = new THREE.Mesh(repGeo, primaryMat);
    rep.position.set(side * (rwSpan / 2), rwHeight - 0.34, 1.85);
    if (design.rearWingStyle === 'low-drag') {
      rep.scale.y = 0.78;
    }
    enableShadows(rep);
    group.add(rep);

    for (let lv = 0; lv < 3; lv++) {
      const louverSlot = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.014, 0.12), accentMat);
      louverSlot.position.set(side * (rwSpan / 2 - 0.01), rwHeight + 0.06 + lv * 0.04, 2.04);
      louverSlot.rotation.x = -0.22;
      group.add(louverSlot);
    }
  });

  // Rear Crash Structure & FIA Rain Light
  const crashPod = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.19, 0.28), carbonMat);
  crashPod.position.set(0, 0.29, 2.10);
  group.add(crashPod);

  const rainLightEmissive = quality === 'Low' ? null : getRainLightEmissiveMap(quality, anisotropy);
  const rearLightMat = new THREE.MeshStandardMaterial({
    color: 0xff1100,
    emissive: new THREE.Color(0xe10600),
    emissiveMap: rainLightEmissive,
    emissiveIntensity: 1.6,
    roughness: 0.2,
  });
  const rearLight = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.12, 0.05), rearLightMat);
  rearLight.position.set(0, 0.3, 2.25);
  group.add(rearLight);

  // --- LATHE PIRELLI TIRES, STATIONARY CALIPERS/BRAKE DUCTS, GLOWING DISCS & ARTICULATED A-ARMS ---
  const wheels: THREE.Group[] = [];
  const frontSteerPivots: THREE.Group[] = [];
  const wheelPivots: THREE.Group[] = [];
  const wheelRadii: number[] = [];
  const tireMeshes: THREE.Mesh[] = [];
  const suspensionArms: Array<{ group: THREE.Group; sideSign: number; isFront: boolean }> = [];
  const tyreCompoundRingMats: THREE.MeshStandardMaterial[] = [];
  const tyreRingMat = new THREE.MeshStandardMaterial({
    color: 0xe10600,
    roughness: 0.35,
    metalness: 0.15,
  });
  tyreCompoundRingMats.push(tyreRingMat);

  const frontTireGeo = createTireGeometry(0.355, 0.33, true);
  const rearTireGeo = createTireGeometry(0.37, 0.42, false);

  const openBarrelMat = new THREE.MeshStandardMaterial({
    map: carbonTex,
    color: 0xffffff,
    metalness: 0.28,
    roughness: 0.44,
    side: THREE.DoubleSide,
  });
  const frontRimGeo = new THREE.CylinderGeometry(0.21, 0.21, 0.27, 16, 1, true);
  frontRimGeo.rotateZ(Math.PI / 2);
  const rearRimGeo = new THREE.CylinderGeometry(0.21, 0.21, 0.34, 16, 1, true);
  rearRimGeo.rotateZ(Math.PI / 2);

  const stripeRingGeo = new THREE.TorusGeometry(0.255, 0.016, 6, 22);
  stripeRingGeo.rotateY(Math.PI / 2);

  const wheelPositions: Array<{ x: number; y: number; z: number; isFront: boolean }> = [
    { x: -0.92, y: 0.355, z: -1.62, isFront: true },
    { x: 0.92, y: 0.355, z: -1.62, isFront: true },
    { x: -0.96, y: 0.37, z: 1.48, isFront: false },
    { x: 0.96, y: 0.37, z: 1.48, isFront: false },
  ];

  // Keep close-up detail & dynamic wishbone articulation on hero/showroom cars while keeping 8-car AI grids silky smooth
  const isHeroCar = Boolean(opts.driverLabel || castShadow || quality === 'High' || quality === 'Ultra');
  const articulateSuspension = Boolean(opts.driverLabel || castShadow);

  wheelPositions.forEach((pos) => {
    const pivot = new THREE.Group();
    pivot.position.set(pos.x, pos.y, pos.z);
    pivot.userData.baseWheelY = pos.y;

    const sideSign = Math.sign(pos.x);

    // Steering Knuckle (front wheels steer; rear wheels mount caliper/duct statically on pivot for fewer draw calls)
    const carrierGroup = pos.isFront ? new THREE.Group() : pivot;
    if (pos.isFront) {
      carrierGroup.userData.isSteerKnuckle = true;
    }

    // Solid inner carbon brake cooling duct drum behind the visible brake disc
    if (isHeroCar || pos.isFront) {
      const brakeScoop = new THREE.Mesh(
        new THREE.CylinderGeometry(0.185, 0.195, 0.04, 14),
        carbonMat
      );
      brakeScoop.rotation.z = Math.PI / 2;
      brakeScoop.position.x = -sideSign * (pos.isFront ? 0.095 : 0.12);
      carrierGroup.add(brakeScoop);
    }

    // Multi-piston Red Brake Caliper framed cleanly between spokes
    const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.115, 0.085), caliperMat);
    caliper.position.set(sideSign * (pos.isFront ? 0.105 : 0.132), 0.068, -0.105);
    caliper.rotation.x = 0.55;
    carrierGroup.add(caliper);

    const wheelGroup = new THREE.Group();
    wheelGroup.userData.isWheelSpinGroup = true;
    const tire = new THREE.Mesh(pos.isFront ? frontTireGeo : rearTireGeo, tireMat);
    enableShadows(tire);
    tireMeshes.push(tire);
    wheelGroup.add(tire);

    if (design.wheelStyle === 'aero-disc') {
      const cover = new THREE.Mesh(
        new THREE.CylinderGeometry(0.23, 0.23, pos.isFront ? 0.31 : 0.38, 18),
        secondaryMat
      );
      cover.rotation.z = Math.PI / 2;
      wheelGroup.add(cover);
    } else {
      const barrel = new THREE.Mesh(pos.isFront ? frontRimGeo : rearRimGeo, openBarrelMat);
      wheelGroup.add(barrel);

      // 5-spoke split alloy wheel face leaving crisp open windows onto rotor & caliper
      for (let sp = 0; sp < 5; sp++) {
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.39, 0.022), rimMat);
        spoke.rotation.x = (sp * Math.PI) / 5;
        spoke.position.x = sideSign * (pos.isFront ? 0.140 : 0.172);
        wheelGroup.add(spoke);
      }

      if (design.wheelStyle === 'turbine') {
        const vane = new THREE.Mesh(
          new THREE.CylinderGeometry(0.22, 0.22, 0.04, 14),
          accentMat
        );
        vane.rotation.z = Math.PI / 2;
        vane.position.x = sideSign * (pos.isFront ? 0.14 : 0.17);
        wheelGroup.add(vane);
      }
    }

    // Anodized Center-Lock Wheel Nut (red left / blue right like real F1) & Brake Duct Scoop
    if (quality !== 'Low') {
      const nutMat = new THREE.MeshStandardMaterial({
        color: sideSign < 0 ? 0xe10600 : 0x2563eb,
        metalness: 0.75,
        roughness: 0.25,
      });
      const nut = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.395, 10), nutMat);
      nut.rotation.z = Math.PI / 2;
      wheelGroup.add(nut);

      const brakeScoop = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, 0.16), carbonMat);
      brakeScoop.position.set(-sideSign * 0.12, 0.02, -0.08);
      carrierGroup.add(brakeScoop);
    }

    const ring = new THREE.Mesh(stripeRingGeo, tyreRingMat);
    ring.position.x = sideSign * (pos.isFront ? 0.155 : 0.195);
    wheelGroup.add(ring);

    addWheelBrakeAndSidewall(wheelGroup, sideSign, pos.isFront, brakeGlowMat, sidewallMat, quality, isHeroCar);
    carrierGroup.add(wheelGroup);
    if (pos.isFront) {
      pivot.add(carrierGroup);
    }

    // Optional Front (or All-4 on Hyper Prototype) Wheel Aero Fenders (open-ended top crown arch)
    if ((pos.isFront && design.hasFrontFenders) || design.isHyperPrototype) {
      const archShellMat = primaryMat.clone();
      archShellMat.side = THREE.DoubleSide;
      const fender = new THREE.Mesh(
        new THREE.CylinderGeometry(
          pos.isFront ? 0.405 : 0.42,
          pos.isFront ? 0.405 : 0.42,
          pos.isFront ? 0.34 : 0.43,
          16,
          1,
          true,
          0.42,
          2.30
        ),
        archShellMat
      );
      fender.rotation.z = Math.PI / 2;
      carrierGroup.add(fender);

      if (design.isHyperPrototype) {
        const trimMat = goldMat.clone();
        trimMat.side = THREE.DoubleSide;
        const fenderTrim = new THREE.Mesh(
          new THREE.CylinderGeometry(
            pos.isFront ? 0.41 : 0.425,
            pos.isFront ? 0.41 : 0.425,
            0.036,
            16,
            1,
            true,
            0.42,
            2.30
          ),
          trimMat
        );
        fenderTrim.rotation.z = Math.PI / 2;
        fenderTrim.position.x = sideSign * (pos.isFront ? 0.155 : 0.195);
        carrierGroup.add(fenderTrim);
      }
    }

    // Chassis-Anchored Wishbone Suspension Arms + Pushrod + Driveshaft/Tie-Rod
    // Inner pickups tucked strictly inside the monocoque (front ±0.14) and carbon gearbox (rear ±0.09)
    const innerWorldX = pos.isFront ? 0.14 : 0.09;
    const armOffsetX = -sideSign * (Math.abs(pos.x) - innerWorldX);
    const armLenX = Math.abs(pos.x) - innerWorldX - 0.11;
    const suspGroup = new THREE.Group();
    if (articulateSuspension) {
      suspGroup.userData.isSuspArm = true;
    }
    suspGroup.position.set(armOffsetX, 0, 0);

    const chassisUpperY = pos.isFront ? 0.032 : 0.045;
    const chassisLowerY = pos.isFront ? -0.092 : -0.102;
    const hubUpper = new THREE.Vector3(sideSign * armLenX, 0.072, 0);
    const hubLower = new THREE.Vector3(sideSign * armLenX, -0.092, 0);

    suspGroup.add(
      createTubeLink(new THREE.Vector3(0, chassisUpperY, -0.19), hubUpper, 0.017, carbonMat),
      createTubeLink(new THREE.Vector3(0, chassisUpperY, 0.19), hubUpper, 0.017, carbonMat),
      createTubeLink(new THREE.Vector3(0, chassisLowerY, -0.18), hubLower, 0.019, carbonMat),
      createTubeLink(new THREE.Vector3(0, chassisLowerY, 0.18), hubLower, 0.019, carbonMat),
      createTubeLink(
        new THREE.Vector3(0, pos.isFront ? 0.068 : -0.02, -0.04),
        pos.isFront ? hubLower : hubUpper,
        0.014,
        carbonMat
      ),
      createTubeLink(
        new THREE.Vector3(0, -0.01, pos.isFront ? -0.09 : 0.0),
        new THREE.Vector3(sideSign * armLenX, 0.0, pos.isFront ? -0.07 : 0.0),
        0.015,
        carbonMat
      )
    );
    if (articulateSuspension) {
      pivot.add(suspGroup);
      suspensionArms.push({ group: suspGroup, sideSign, isFront: pos.isFront });
    } else {
      suspGroup.position.set(sideSign * innerWorldX, pos.y, pos.z);
      group.add(suspGroup);
    }

    group.add(pivot);

    wheels.push(wheelGroup);
    if (pos.isFront) frontSteerPivots.push(carrierGroup);
    wheelPivots.push(pivot);
    wheelRadii.push(pos.isFront ? 0.355 : 0.37);
  });

  // Bespoke Aero Silhouettes for the 6 New Expansion Cars (merged cleanly by material)
  if (design.bodyVariant === 'verdant-twin-keel') {
    // Twin-keel sculpted front chin pods + heritage gold roll-hoop bezel + chrome tailpipe flares
    [-1, 1].forEach((side) => {
      const keel = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.14, 0.56), accentMat);
      keel.position.set(side * 0.125, 0.24, -1.62);
      keel.rotation.x = 0.08;
      group.add(keel);

      const bargeWing = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.024, 0.68), secondaryMat);
      bargeWing.position.set(side * 0.62, 0.21, -0.78);
      bargeWing.rotation.y = side * 0.16;
      group.add(bargeWing);
    });
    const rollRim = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.014, 8, 16), accentMat);
    rollRim.position.set(0, 0.76, 0.18);
    group.add(rollRim);
  } else if (design.bodyVariant === 'mirage-arrow') {
    // Desert Longtail Aero: low contoured bargeboards & integrated engine-cover slipstream crest
    [-1, 1].forEach((side) => {
      const boomerang = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.095, 0.78), accentMat);
      boomerang.position.set(side * 0.78, 0.195, -0.45);
      boomerang.rotation.y = side * 0.18;
      boomerang.rotation.z = side * -0.14;
      group.add(boomerang);
    });
    const longtailCrest = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.05, 0.88), accentMat);
    longtailCrest.position.set(0, 0.76, 0.86);
    longtailCrest.rotation.x = 0.24;
    group.add(longtailCrest);
  } else if (design.bodyVariant === 'cryo-fan') {
    // Cryo-Fan Electric Aero: cyan cryo light bar, turbine intake cowls, rear twin diffuser exhaust extractor cones
    const cryoBar = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.026, 0.08), accentMat);
    cryoBar.position.set(0, 0.30, -2.26);
    group.add(cryoBar);
    [-1, 1].forEach((side) => {
      const cryoShroud = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.16, 0.92), primaryMat);
      cryoShroud.position.set(side * 0.56, 0.22, 0.08);
      cryoShroud.rotation.z = side * -0.12;
      group.add(cryoShroud);

      const fanCone = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.22, 10), accentMat);
      fanCone.rotation.x = Math.PI / 2;
      fanCone.position.set(side * 0.22, 0.24, 2.02);
      group.add(fanCone);
    });
  } else if (design.bodyVariant === 'fujin-duckbill') {
    // Kyoto Aero: stacked twin-tier barge vanes & sleek aero eyebrow strake seated atop front wheel fender
    [-1, 1].forEach((side) => {
      const bargeUpper = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.022, 0.74), accentMat);
      bargeUpper.position.set(side * 0.68, 0.48, -0.48);
      bargeUpper.rotation.y = side * -0.16;
      group.add(bargeUpper);

      const fenderFin = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.048, 0.42), accentMat);
      fenderFin.position.set(side * 0.92, 0.76, -1.62);
      group.add(fenderFin);
    });
  } else if (design.bodyVariant === 'corsaro-corsa') {
    // Bologna Kerb-Hunter: twin-tier curved sidepod winglet scoops & sharp forward diffuser flicks
    [-1, 1].forEach((side) => {
      const podScoop = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.026, 0.56), accentMat);
      podScoop.position.set(side * 0.72, 0.52, -0.15);
      podScoop.rotation.z = side * -0.18;
      group.add(podScoop);

      const kerbSkirt = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.09, 1.32), secondaryMat);
      kerbSkirt.position.set(side * 0.90, 0.16, 0.22);
      group.add(kerbSkirt);
    });
  } else if (design.bodyVariant === 'nocturne-batwing') {
    // Sub-Hyper Nocturne: dramatic swept gull-wing front diveplanes, upper bi-deck T-wing & glowing diffuser bar
    [-1, 1].forEach((side) => {
      const gullWing = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.026, 0.44), accentMat);
      gullWing.position.set(side * 0.72, 0.28, -1.16);
      gullWing.rotation.y = side * 0.24;
      gullWing.rotation.z = side * 0.16;
      group.add(gullWing);

      const batShoulder = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.18, 0.88), primaryMat);
      batShoulder.position.set(side * 0.86, 0.36, 0.28);
      batShoulder.rotation.z = side * -0.24;
      group.add(batShoulder);
    });
    const upperTWing = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.024, 0.15), primaryMat);
    upperTWing.position.set(0, 1.01, 1.62);
    group.add(upperTWing);
  }

  addNoseAndSideSponsorDecals(group, car, livery, opts);
  if (opts.cockpitCraneColor) {
    addCockpitOrigamiCrane(group, opts.cockpitCraneColor);
  }

  const { bodyPivot, groundOffset } = finalizeCarGroundContact(
    group,
    contactShadow,
    wheelPivots,
    tireMeshes,
    [
      frontWingGroup,
      rearLight,
      drsPivot,
      steeringWheelGroup,
      helmetGroup,
      ...(mirrorLeftMesh ? [mirrorLeftMesh] : []),
      ...(mirrorRightMesh ? [mirrorRightMesh] : []),
    ]
  );

  // Lower-detail LOD silhouette for distant AI cars (toggled by RaceScene beyond ~52m)
  const lodGroup = new THREE.Group();
  lodGroup.visible = false;
  const lodBody = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.34, 3.85), primaryMat);
  lodBody.position.set(0, 0.34, -0.1);
  const lodPods = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.26, 1.85), secondaryMat);
  lodPods.position.set(0, 0.30, 0.25);
  const lodFW = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.06, 0.38), wingMat);
  lodFW.position.set(0, 0.16, -2.42);
  const lodRW = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.28, 0.32), wingMat);
  lodRW.position.set(0, 0.88, 2.08);
  const lodWheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.32, 8);
  lodWheelGeo.rotateZ(Math.PI / 2);
  [
    [-0.86, 0.36, -1.62],
    [0.86, 0.36, -1.62],
    [-0.90, 0.36, 1.52],
    [0.90, 0.36, 1.52],
  ].forEach(([wx, wy, wz]) => {
    const lw = new THREE.Mesh(lodWheelGeo, tireMat);
    lw.position.set(wx, wy, wz);
    lodGroup.add(lw);
  });
  lodGroup.add(lodBody, lodPods, lodFW, lodRW);
  mergeStaticChildMeshes(lodGroup);
  group.add(lodGroup);

  return {
    group,
    bodyPivot,
    lodGroup,
    wheels,
    frontSteerPivots,
    wheelPivots,
    wheelRadii,
    groundOffset,
    rearLight,
    frontWingGroup,
    drsFlap: drsPivot,
    suspensionArms,
    tyreCompoundRingMats,
    tireMats: [tireMat],
    sidewallMats: [sidewallMat],
    brakeGlowMats: [brakeGlowMat],
    helmetGroup,
    steeringWheelGroup,
    wheelTurnPivot,
    shiftLedMats,
    wheelDashboard,
    mirrorLeftMesh,
    mirrorRightMesh,
  };
}

/**
 * Builds a smooth tapered horn or claw mesh along a 3D curve.
 */
function createTaperedCurveMesh(
  curve: THREE.CatmullRomCurve3,
  baseRadius: number,
  tipRadius: number,
  material: THREE.Material,
  tubularSegments = 14,
  radialSegments = 8
): THREE.Mesh {
  const frames = curve.computeFrenetFrames(tubularSegments, false);
  const positions: number[] = [];
  const indices: number[] = [];
  const stride = radialSegments + 1;

  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    const center = curve.getPointAt(t);
    const n = frames.normals[i];
    const b = frames.binormals[i];
    const radius = baseRadius * Math.pow(1 - t, 0.85) + tipRadius * t;

    for (let j = 0; j <= radialSegments; j++) {
      const theta = (j / radialSegments) * Math.PI * 2;
      const cos = Math.cos(theta);
      const sin = Math.sin(theta);
      positions.push(
        center.x + (n.x * cos + b.x * sin) * radius,
        center.y + (n.y * cos + b.y * sin) * radius,
        center.z + (n.z * cos + b.z * sin) * radius
      );
    }
  }

  for (let i = 0; i < tubularSegments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, d, b, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, material);
}

/**
 * Builds the bespoke, menacing obsidian devilish hyper-Formula chassis for Indus Apex X-99
 * with swept devil horns, twin nose tusks, angry crimson eyes, jagged spine, clawed cowls,
 * and dihedral bat-wing aero.
 */
function buildHyperPrototypeCar(_car: FormulaCar, opts: CarBuildOptions = {}): FormulaCarRig {
  const castShadow = opts.castShadow ?? true;
  const liveryOv = opts.liveryOverride;
  const quality = opts.quality ?? 'Medium';
  const anisotropy = opts.anisotropy ?? 4;
  const group = new THREE.Group();
  const carbonTex = getCarbonWeaveTexture(quality, anisotropy);
  const flakeNormal = quality === 'Low' ? null : getPaintFlakeNormalMap(quality, anisotropy);
  const tyreRubberTex = getTyreRubberTexture(quality, anisotropy);
  const compoundWord: TyreCompound = opts.tyreCompound ?? 'Medium';
  const compoundSpec = TYRE_COMPOUNDS[compoundWord] ?? TYRE_COMPOUNDS.Medium;
  const tyreNormal = getTyreTreadNormalMap(quality, anisotropy, compoundSpec.isWetTread);
  const sidewallTex = getTyreSidewallDecalTexture(compoundSpec.color, compoundSpec.label, quality, anisotropy);

  const stealthBlackMat = new THREE.MeshPhysicalMaterial({
    color: liveryOv ? new THREE.Color(liveryOv.primary) : new THREE.Color(0x050507),
    metalness: 0.48,
    roughness: 0.34,
    clearcoat: 0.65,
    clearcoatRoughness: 0.22,
    normalMap: flakeNormal,
    normalScale: new THREE.Vector2(0.08, 0.08),
  });
  applyMetallicFlakeShader(stealthBlackMat, quality, 0.18);

  const glossObsidianMat = new THREE.MeshPhysicalMaterial({
    color: liveryOv ? new THREE.Color(liveryOv.secondary) : new THREE.Color(0x0c0d12),
    metalness: 0.56,
    roughness: 0.22,
    clearcoat: 0.94,
    clearcoatRoughness: 0.1,
    normalMap: flakeNormal,
    normalScale: new THREE.Vector2(0.08, 0.08),
  });

  const satinCarbonMat = new THREE.MeshStandardMaterial({
    map: carbonTex,
    color: 0xffffff,
    metalness: 0.36,
    roughness: 0.42,
  });

  const gunmetalMat = new THREE.MeshStandardMaterial({
    color: 0x262b36,
    metalness: 0.88,
    roughness: 0.24,
  });

  const darkCrimsonMat = new THREE.MeshPhysicalMaterial({
    color: 0x9e0200,
    metalness: 0.46,
    roughness: 0.24,
    clearcoat: 0.88,
    clearcoatRoughness: 0.14,
  });

  const emberGlowMat = new THREE.MeshStandardMaterial({
    color: 0xff2208,
    emissive: new THREE.Color(0xe10600),
    emissiveIntensity: 2.8,
    roughness: 0.18,
  });

  const hellfireCoreMat = new THREE.MeshStandardMaterial({
    color: 0xff6b1a,
    emissive: new THREE.Color(0xff2600),
    emissiveIntensity: 3.3,
    roughness: 0.15,
  });

  const canopyGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x040508,
    metalness: 0.92,
    roughness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    map: tyreRubberTex,
    normalMap: tyreNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    color: 0xffffff,
    metalness: 0.05,
    roughness: 0.86,
  });

  const sidewallMat = new THREE.MeshBasicMaterial({
    map: sidewallTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const brakeDiscEmissive = quality === 'Low' ? null : getBrakeDiscEmissiveMap(quality, anisotropy);
  const brakeGlowMat = new THREE.MeshStandardMaterial({
    color: 0x8f97a3,
    emissive: new THREE.Color(0xff4d00),
    emissiveMap: brakeDiscEmissive,
    emissiveIntensity: 0,
    metalness: 0.78,
    roughness: 0.3,
  });

  const caliperMat = new THREE.MeshStandardMaterial({
    color: 0xe10600,
    metalness: 0.48,
    roughness: 0.28,
  });

  const openBarrelMat = new THREE.MeshStandardMaterial({
    map: carbonTex,
    color: 0xffffff,
    metalness: 0.34,
    roughness: 0.44,
    side: THREE.DoubleSide,
  });

  const enableShadows = (mesh: THREE.Object3D) => {
    mesh.castShadow = castShadow;
    mesh.receiveShadow = castShadow;
  };

  // Heavy Contact Shadow
  const x99WheelCoords = [
    { x: -0.98, z: -1.62, isFront: true },
    { x: 0.98, z: -1.62, isFront: true },
    { x: -1.02, z: 1.48, isFront: false },
    { x: 1.02, z: 1.48, isFront: false },
  ];
  const contactShadow = createCarContactShadow(3.0, 5.9, x99WheelCoords, 0.84);
  group.add(contactShadow);

  // --- RAZOR-EDGED GROUND-EFFECT FLOOR & CRIMSON-TRIMMED REAR DIFFUSER ---
  const floorShape = new THREE.Shape();
  floorShape.moveTo(0, -1.35);
  floorShape.lineTo(0.44, -1.12);
  floorShape.lineTo(1.1, -0.62);
  floorShape.lineTo(1.12, 1.15);
  floorShape.lineTo(0.72, 2.12);
  floorShape.lineTo(-0.72, 2.12);
  floorShape.lineTo(-1.12, 1.15);
  floorShape.lineTo(-1.1, -0.62);
  floorShape.lineTo(-0.44, -1.12);
  floorShape.closePath();

  const floorGeo = new THREE.ExtrudeGeometry(floorShape, {
    depth: 0.06,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 2,
  });
  floorGeo.rotateX(Math.PI / 2);
  const floor = new THREE.Mesh(floorGeo, satinCarbonMat);
  floor.position.set(0, 0.135, 0);
  enableShadows(floor);
  group.add(floor);

  // Full-length Underbody Skid Plank + Gunmetal Wear Blocks + Rear Gearbox + Enclosed Venturi Diffuser Roof
  const skidPlank = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.014, 3.08), satinCarbonMat);
  skidPlank.position.set(0, 0.068, 0.42);
  group.add(skidPlank);

  [-0.82, -0.05, 0.78, 1.56].forEach((zBlock) => {
    const wearBlock = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.016, 0.16), gunmetalMat);
    wearBlock.position.set(0, 0.065, zBlock);
    group.add(wearBlock);
  });

  const gearboxShell = new THREE.Mesh(
    createLoftedShell([
      { z: 1.24, yCenter: 0.31, halfW: 0.19, halfHTop: 0.14, halfHBot: 0.16, roundness: 0.55 },
      { z: 1.68, yCenter: 0.30, halfW: 0.17, halfHTop: 0.13, halfHBot: 0.15, roundness: 0.62 },
      { z: 2.12, yCenter: 0.29, halfW: 0.13, halfHTop: 0.11, halfHBot: 0.11, roundness: 0.72 },
    ], 12),
    satinCarbonMat
  );
  enableShadows(gearboxShell);
  group.add(gearboxShell);

  const diffuserRoof = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.024, 0.68), satinCarbonMat);
  diffuserRoof.position.set(0, 0.21, 1.96);
  diffuserRoof.rotation.x = -0.25;
  enableShadows(diffuserRoof);
  group.add(diffuserRoof);

  // 6 Sharp Rear Diffuser Strakes + Glowing Underglow Vein
  [-0.48, -0.29, -0.1, 0.1, 0.29, 0.48].forEach((xPos, idx) => {
    const fin = new THREE.Mesh(
      new THREE.BoxGeometry(0.028, 0.19, 0.62),
      idx === 0 || idx === 5 ? darkCrimsonMat : satinCarbonMat
    );
    fin.position.set(xPos, 0.21, 2.02);
    fin.rotation.x = -0.26;
    group.add(fin);
  });

  // Chiseled Angular Stealth Fuselage
  const hullStations: LoftStation[] = [
    { z: -2.8, yCenter: 0.2, halfW: 0.2, halfHTop: 0.04, halfHBot: 0.035, roundness: 0.35 },
    { z: -2.2, yCenter: 0.3, halfW: 0.29, halfHTop: 0.12, halfHBot: 0.075, roundness: 0.38 },
    { z: -1.45, yCenter: 0.38, halfW: 0.39, halfHTop: 0.17, halfHBot: 0.12, roundness: 0.4 },
    { z: -0.65, yCenter: 0.45, halfW: 0.45, halfHTop: 0.25, halfHBot: 0.18, roundness: 0.42 },
    { z: 0.15, yCenter: 0.49, halfW: 0.44, halfHTop: 0.28, halfHBot: 0.2, roundness: 0.42 },
    { z: 0.95, yCenter: 0.45, halfW: 0.36, halfHTop: 0.24, halfHBot: 0.19, roundness: 0.46 },
    { z: 2.0, yCenter: 0.37, halfW: 0.22, halfHTop: 0.15, halfHBot: 0.12, roundness: 0.52 },
  ];
  const hull = new THREE.Mesh(createLoftedShell(hullStations, 16), stealthBlackMat);
  enableShadows(hull);
  group.add(hull);

  // Full Enclosed Mirrored-Black Fighter Canopy + Jagged Crimson Brow Frame + Interior Steering Wheel
  const wheelOffsetHyper: [number, number, number] = _car.design.cockpit?.wheelOffset ?? [0, 0.645, -0.35];
  const hyperWheel = createDetailedCockpitWheel(
    wheelOffsetHyper,
    (liveryOv ?? _car.livery).accent,
    (liveryOv ?? _car.livery).primary,
    satinCarbonMat,
    opts.quality ?? 'Medium',
    opts.anisotropy ?? 4,
    Boolean(opts.liveWheelDashboard)
  );
  group.add(hyperWheel.steeringWheelGroup);

  const hyperCockpitHideGroup = new THREE.Group();
  hyperCockpitHideGroup.userData.noMerge = true;

  const canopyGeo = new THREE.SphereGeometry(0.32, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56);
  canopyGeo.scale(1.04, 0.78, 2.6);
  const canopy = new THREE.Mesh(canopyGeo, canopyGlassMat);
  canopy.position.set(0, 0.61, -0.18);
  enableShadows(canopy);
  hyperCockpitHideGroup.add(canopy);

  // Center Canopy Armored Spine Ridge
  const canopySpine = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.06, 1.35), glossObsidianMat);
  canopySpine.position.set(0, 0.85, -0.22);
  canopySpine.rotation.x = 0.06;
  hyperCockpitHideGroup.add(canopySpine);
  group.add(hyperCockpitHideGroup);

  let hyperMirrorLeft: THREE.Mesh | undefined;
  let hyperMirrorRight: THREE.Mesh | undefined;

  // Twin Sculpted Swept-Back Obsidian Devil Horns + Glowing Under-Veins
  [-1, 1].forEach((side) => {
    const hornCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.21, 0.68, 0.05),
      new THREE.Vector3(side * 0.31, 0.86, 0.32),
      new THREE.Vector3(side * 0.4, 1.03, 0.64),
      new THREE.Vector3(side * 0.48, 1.18, 0.96),
    ]);
    const horn = createTaperedCurveMesh(hornCurve, 0.095, 0.008, glossObsidianMat, 14, 8);
    enableShadows(horn);
    group.add(horn);

    const veinCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.22, 0.63, 0.12),
      new THREE.Vector3(side * 0.32, 0.81, 0.39),
      new THREE.Vector3(side * 0.41, 0.98, 0.7),
      new THREE.Vector3(side * 0.47, 1.13, 0.94),
    ]);
    const vein = createTaperedCurveMesh(veinCurve, 0.022, 0.004, emberGlowMat, 12, 6);
    group.add(vein);

    // Muscular Twin Haunches Behind Canopy
    const spine = new THREE.Mesh(
      createLoftedShell(
        [
          { z: 0.24, yCenter: 0.71, halfW: 0.1, halfHTop: 0.13, halfHBot: 0.08, roundness: 0.4 },
          { z: 0.95, yCenter: 0.69, halfW: 0.12, halfHTop: 0.11, halfHBot: 0.09, roundness: 0.42 },
          { z: 1.78, yCenter: 0.56, halfW: 0.07, halfHTop: 0.07, halfHBot: 0.07, roundness: 0.5 },
        ],
        10
      ),
      satinCarbonMat
    );
    spine.position.x = side * 0.18;
    enableShadows(spine);
    group.add(spine);

    // Massive Canted Bat-Wing Tail Fins with Jagged Trailing Edge
    const batShape = new THREE.Shape();
    batShape.moveTo(0, 0);
    batShape.lineTo(1.12, -0.02);
    batShape.lineTo(1.26, 0.54);
    batShape.lineTo(0.84, 0.36);
    batShape.lineTo(0.45, 0.46);
    batShape.lineTo(0.16, 0.34);
    batShape.closePath();
    const batGeo = new THREE.ExtrudeGeometry(batShape, { depth: 0.032, bevelEnabled: false });
    batGeo.rotateY(-Math.PI / 2);
    const batFin = new THREE.Mesh(batGeo, stealthBlackMat);
    batFin.position.set(side * 0.21, 0.6, 0.74);
    batFin.rotation.z = side * -0.46;
    enableShadows(batFin);
    group.add(batFin);

    const batRim = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.035, 0.85), darkCrimsonMat);
    batRim.position.set(side * 0.39, 0.96, 1.38);
    batRim.rotation.z = side * -0.46;
    batRim.rotation.x = -0.18;
    group.add(batRim);
  });

  // 5-Blade Jagged Serrated Dorsal Spine + Molten Crimson Channel
  const spineChannel = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.03, 1.45), emberGlowMat);
  spineChannel.position.set(0, 0.72, 1.05);
  spineChannel.rotation.x = 0.14;
  group.add(spineChannel);

  for (let b = 0; b < 5; b++) {
    const bladeShape = new THREE.Shape();
    const scale = 1 - b * 0.12;
    bladeShape.moveTo(0, 0);
    bladeShape.lineTo(0.24 * scale, 0);
    bladeShape.lineTo(0.3 * scale, 0.2 * scale);
    bladeShape.lineTo(0.06 * scale, 0.11 * scale);
    bladeShape.closePath();
    const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, { depth: 0.028, bevelEnabled: false });
    bladeGeo.rotateY(-Math.PI / 2);
    const blade = new THREE.Mesh(bladeGeo, glossObsidianMat);
    blade.position.set(0.014, 0.71 - b * 0.038, 0.38 + b * 0.27);
    enableShadows(blade);
    group.add(blade);
  }

  // Predator Demon Nose: Twin Forward-Curving Obsidian Tusks + Angry Slanted Glowing Eyes
  [-1, 1].forEach((side) => {
    const tuskCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.24, 0.27, -2.05),
      new THREE.Vector3(side * 0.24, 0.22, -2.56),
      new THREE.Vector3(side * 0.17, 0.19, -3.02),
    ]);
    const tusk = createTaperedCurveMesh(tuskCurve, 0.085, 0.01, glossObsidianMat, 10, 8);
    enableShadows(tusk);
    group.add(tusk);

    const tuskEdge = createTaperedCurveMesh(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.26, 0.28, -2.25),
        new THREE.Vector3(side * 0.25, 0.23, -2.68),
        new THREE.Vector3(side * 0.18, 0.2, -3.0),
      ]),
      0.016,
      0.004,
      darkCrimsonMat,
      8,
      6
    );
    group.add(tuskEdge);

    // Angry Glaring Demon-Eye LED Slit under Sharp Carbon Brow
    const eyeSlit = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.03, 0.075), emberGlowMat);
    eyeSlit.position.set(side * 0.22, 0.34, -2.22);
    eyeSlit.rotation.y = side * 0.3;
    eyeSlit.rotation.z = side * -0.34;
    group.add(eyeSlit);

    const eyeBrow = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.028, 0.16), glossObsidianMat);
    eyeBrow.position.set(side * 0.22, 0.37, -2.21);
    eyeBrow.rotation.y = side * 0.3;
    eyeBrow.rotation.z = side * -0.34;
    group.add(eyeBrow);
  });

  // Armored Sidepods + Hellfire Cooling Gill Slots + Sawtooth Floor Claws
  [-1, 1].forEach((side) => {
    const sidePodStations: LoftStation[] = [
      { z: -0.82, yCenter: 0.4, halfW: 0.27, halfHTop: 0.15, halfHBot: 0.09, roundness: 0.38 },
      { z: -0.2, yCenter: 0.41, halfW: 0.39, halfHTop: 0.19, halfHBot: 0.16, roundness: 0.4 },
      { z: 0.58, yCenter: 0.39, halfW: 0.37, halfHTop: 0.18, halfHBot: 0.16, roundness: 0.42 },
      { z: 1.32, yCenter: 0.35, halfW: 0.27, halfHTop: 0.15, halfHBot: 0.13, roundness: 0.48 },
      { z: 1.88, yCenter: 0.3, halfW: 0.15, halfHTop: 0.09, halfHBot: 0.09, roundness: 0.54 },
    ];
    const sidePod = new THREE.Mesh(createLoftedShell(sidePodStations, 12), stealthBlackMat);
    sidePod.position.x = side * 0.65;
    enableShadows(sidePod);
    group.add(sidePod);

    // Molten Crimson Intake Mouth + 4 Hellfire Shoulder Gill Slots
    const duct = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.16, 0.1), emberGlowMat);
    duct.position.set(side * 0.65, 0.4, -0.8);
    group.add(duct);

    for (let g = 0; g < 4; g++) {
      const gill = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.022, 0.07), emberGlowMat);
      gill.position.set(side *  0.68, 0.56, -0.22 + g * 0.24);
      gill.rotation.y = side * -0.4;
      gill.rotation.z = side * -0.18;
      group.add(gill);
    }

    // Razor Floor Bargeboard + 4 Jagged Sawtooth Vortex Spikes
    const sideBlade = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.18, 1.92), darkCrimsonMat);
    sideBlade.position.set(side * 1.07, 0.23, 0.25);
    sideBlade.rotation.z = side * -0.22;
    group.add(sideBlade);

    for (let s = 0; s < 4; s++) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.24, 4), glossObsidianMat);
      spike.position.set(side * 1.13, 0.25, -0.35 + s * 0.44);
      spike.rotation.z = side * -0.82;
      spike.rotation.x = -0.35;
      group.add(spike);
    }

    // Forward-Curving Devil-Claw Bargeboard Horn
    const bargeClaw = createTaperedCurveMesh(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.46, 0.46, -0.82),
        new THREE.Vector3(side * 0.84, 0.34, -0.96),
        new THREE.Vector3(side * 1.08, 0.18, -1.16),
      ]),
      0.065,
      0.01,
      glossObsidianMat,
      10,
      6
    );
    group.add(bargeClaw);

    // Armored Stalk Wing Mirrors with Chrome Lens + Chiseled Aero Bridges
    const mirrorStalk = createTubeLink(
      new THREE.Vector3(side * 0.36, 0.59, -0.44),
      new THREE.Vector3(side * 0.54, 0.66, -0.48),
      0.012,
      satinCarbonMat
    );
    const mirrorHousing = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.062, 0.10), glossObsidianMat);
    mirrorHousing.position.set(side * 0.57, 0.67, -0.48);
    mirrorHousing.rotation.y = side * 0.22;
    const mirrorGlass = new THREE.Mesh(createFlippedMirrorPlaneGeo(0.11, 0.042), gunmetalMat);
    mirrorGlass.position.set(side * 0.56, 0.67, -0.428);
    mirrorGlass.rotation.y = side * 0.22;
    if (side < 0) hyperMirrorLeft = mirrorGlass;
    else hyperMirrorRight = mirrorGlass;
    group.add(mirrorStalk, mirrorHousing, mirrorGlass);

    // Chiseled Aero Bridges connecting Nose/Hull to Front Wheel Shrouds
    const bridgeArm = createTubeLink(
      new THREE.Vector3(side * 0.34, 0.35, -1.65),
      new THREE.Vector3(side * 0.88, 0.46, -1.58),
      0.072,
      satinCarbonMat
    );
    group.add(bridgeArm);
  });

  // Massive 2.34m Serrated Bat-Wing Front Splitter, Twin Nose Pylons & Horned Endplates
  const frontWingGroup = new THREE.Group();
  [-1, 1].forEach((side) => {
    const nosePylon = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.15, 0.42), satinCarbonMat);
    nosePylon.position.set(side * 0.11, 0.21, -2.42);
    enableShadows(nosePylon);
    frontWingGroup.add(nosePylon);
  });

  const fwShape = new THREE.Shape();
  fwShape.moveTo(-1.17, 0.24);
  fwShape.lineTo(0, -0.1);
  fwShape.lineTo(1.17, 0.24);
  fwShape.lineTo(1.12, 0.62);
  fwShape.lineTo(0.45, 0.38);
  fwShape.lineTo(0, 0.46);
  fwShape.lineTo(-0.45, 0.38);
  fwShape.lineTo(-1.12, 0.62);
  fwShape.closePath();

  const fwGeo = new THREE.ExtrudeGeometry(fwShape, {
    depth: 0.042,
    bevelEnabled: true,
    bevelSize: 0.012,
    bevelThickness: 0.012,
    bevelSegments: 2,
  });
  fwGeo.rotateX(Math.PI / 2);
  const fwMain = new THREE.Mesh(fwGeo, satinCarbonMat);
  fwMain.position.set(0, 0.155, -2.86);
  enableShadows(fwMain);
  frontWingGroup.add(fwMain);

  [-1, 1].forEach((side) => {
    const fEndShape = new THREE.Shape();
    fEndShape.moveTo(0, 0);
    fEndShape.lineTo(0.62, 0.02);
    fEndShape.quadraticCurveTo(0.68, 0.54, 0.32, 0.38);
    fEndShape.quadraticCurveTo(0.1, 0.44, 0, 0);
    const fEndGeo = new THREE.ExtrudeGeometry(fEndShape, { depth: 0.036, bevelEnabled: false });
    fEndGeo.rotateY(-Math.PI / 2);
    const fEnd = new THREE.Mesh(fEndGeo, glossObsidianMat);
    fEnd.position.set(side * 1.16, 0.13, -2.64);
    fEnd.rotation.z = side * 0.22;
    enableShadows(fEnd);
    frontWingGroup.add(fEnd);

    const fEndTrim = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.03, 0.56), emberGlowMat);
    fEndTrim.position.set(side * 1.18, 0.16, -2.34);
    frontWingGroup.add(fEndTrim);

    const flap = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.032, 0.18), darkCrimsonMat);
    flap.position.set(side * 0.62, 0.21, -2.44);
    flap.rotation.x = 0.28;
    flap.rotation.y = side * -0.20;
    enableShadows(flap);
    frontWingGroup.add(flap);

    [0.45, 0.76].forEach((sFrac) => {
      const slotTab = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.07, 0.28), satinCarbonMat);
      slotTab.position.set(side * (1.12 * sFrac), 0.17, -2.44);
      frontWingGroup.add(slotTab);
    });
  });
  group.add(frontWingGroup);

  // Dihedral Demon-Wing Rear Spoiler (1.66m Span), Beam Wing, Articulated DRS Flap & Spiked Horn Endplates
  const drsPivot = new THREE.Group();
  drsPivot.position.set(0, 1.18, 2.24);
  const drsActuatorPod = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.075, 0.20), satinCarbonMat);
  drsActuatorPod.position.set(0, 1.12, 2.16);
  group.add(drsActuatorPod);

  const beamWing = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.035, 0.22), satinCarbonMat);
  beamWing.position.set(0, 0.52, 2.04);
  beamWing.rotation.x = 0.18;
  group.add(beamWing);

  [-1, 1].forEach((side) => {
    const pylon = createTubeLink(
      new THREE.Vector3(side * 0.24, 0.48, 1.72),
      new THREE.Vector3(side * 0.28, 1.06, 2.08),
      0.036,
      satinCarbonMat
    );
    group.add(pylon);

    // Gull-wing angled mainplane halves meeting at V-center
    const wingHalf = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.045, 0.36), glossObsidianMat);
    wingHalf.position.set(side * 0.41, 1.07, 2.1);
    wingHalf.rotation.x = 0.2;
    wingHalf.rotation.y = side * -0.14;
    wingHalf.rotation.z = side * 0.14;
    enableShadows(wingHalf);
    group.add(wingHalf);

    const drsHalf = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.038, 0.2), darkCrimsonMat);
    drsHalf.position.set(side * 0.42, 0, -0.02);
    drsHalf.rotation.x = 0.38;
    drsHalf.rotation.y = side * -0.14;
    drsHalf.rotation.z = side * 0.16;
    enableShadows(drsHalf);
    drsPivot.add(drsHalf);

    // Lower X-Vane Diffuser Wing
    const lowerX = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.03, 0.18), darkCrimsonMat);
    lowerX.position.set(side * 0.36, 0.64, 2.06);
    lowerX.rotation.z = side * -0.18;
    lowerX.rotation.x = 0.22;
    group.add(lowerX);

    // Jagged Horned Rear Wing Endplate + 3 Crimson Slash Vents
    const rEndShape = new THREE.Shape();
    rEndShape.moveTo(0, 0);
    rEndShape.lineTo(0.62, 0.22);
    rEndShape.lineTo(0.74, 1.14);
    rEndShape.lineTo(0.42, 0.94);
    rEndShape.lineTo(0.06, 1.02);
    rEndShape.closePath();
    const rEndGeo = new THREE.ExtrudeGeometry(rEndShape, { depth: 0.042, bevelEnabled: false });
    rEndGeo.rotateY(-Math.PI / 2);
    const rEnd = new THREE.Mesh(rEndGeo, stealthBlackMat);
    rEnd.position.set(side * 0.82, 0.28, 1.78);
    rEnd.rotation.z = side * -0.08;
    enableShadows(rEnd);
    group.add(rEnd);

    for (let v = 0; v < 3; v++) {
      const slash = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.025, 0.2), emberGlowMat);
      slash.position.set(side * 0.82, 0.56 + v * 0.14, 2.1);
      slash.rotation.x = -0.35;
      group.add(slash);
    }
  });
  group.add(drsPivot);

  // Quad Angled Hellfire Afterburners + Sinister V-Fang Crimson Tail Light
  [-0.16, -0.055, 0.055, 0.16].forEach((ex, idx) => {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.054, 0.36, 10), gunmetalMat);
    pipe.rotation.x = Math.PI / 2 - 0.14;
    pipe.rotation.z = Math.sign(ex) * -0.08;
    pipe.position.set(ex, idx === 1 || idx === 2 ? 0.44 : 0.37, 2.1);
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.05, 8), hellfireCoreMat);
    core.rotation.x = Math.PI / 2 - 0.14;
    core.position.set(ex, idx === 1 || idx === 2 ? 0.46 : 0.39, 2.26);
    group.add(pipe, core);
  });

  const rearLight = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.055, 0.065), emberGlowMat);
  rearLight.position.set(0, 0.27, 2.24);
  group.add(rearLight);

  // Clawed Obsidian Wheel Shrouds, Open Rim Barrels, Glowing Rotors, Red Calipers & Articulated Wishbones
  const wheels: THREE.Group[] = [];
  const frontSteerPivots: THREE.Group[] = [];
  const wheelPivots: THREE.Group[] = [];
  const tireMeshes: THREE.Mesh[] = [];
  const suspensionArms: Array<{ group: THREE.Group; sideSign: number; isFront: boolean }> = [];

  const frontTireGeo = createTireGeometry(0.365, 0.35, true);
  const rearTireGeo = createTireGeometry(0.385, 0.46, false);
  const frontBarrelGeo = new THREE.CylinderGeometry(0.225, 0.225, 0.29, 16, 1, true);
  frontBarrelGeo.rotateZ(Math.PI / 2);
  const rearBarrelGeo = new THREE.CylinderGeometry(0.225, 0.225, 0.38, 16, 1, true);
  rearBarrelGeo.rotateZ(Math.PI / 2);

  const wheelPositions: Array<{ x: number; y: number; z: number; isFront: boolean }> = [
    { x: -0.98, y: 0.365, z: -1.62, isFront: true },
    { x: 0.98, y: 0.365, z: -1.62, isFront: true },
    { x: -1.02, y: 0.385, z: 1.48, isFront: false },
    { x: 1.02, y: 0.385, z: 1.48, isFront: false },
  ];

  const caliperHaloGeo = new THREE.TorusGeometry(0.24, 0.015, 6, 22);
  caliperHaloGeo.rotateY(Math.PI / 2);
  const isHeroCar = Boolean(opts.driverLabel || castShadow || quality === 'High' || quality === 'Ultra');
  const articulateSuspension = Boolean(opts.driverLabel || castShadow);

  wheelPositions.forEach((pos) => {
    const pivot = new THREE.Group();
    pivot.position.set(pos.x, pos.y, pos.z);
    pivot.userData.baseWheelY = pos.y;

    const sideSign = Math.sign(pos.x);
    const carrierGroup = pos.isFront ? new THREE.Group() : pivot;
    if (pos.isFront) {
      carrierGroup.userData.isSteerKnuckle = true;
    }

    if (isHeroCar || pos.isFront) {
      const brakeScoop = new THREE.Mesh(
        new THREE.CylinderGeometry(0.188, 0.198, 0.04, 14),
        satinCarbonMat
      );
      brakeScoop.rotation.z = Math.PI / 2;
      brakeScoop.position.x = -sideSign * (pos.isFront ? 0.10 : 0.128);
      carrierGroup.add(brakeScoop);
    }

    const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.118, 0.088), caliperMat);
    caliper.position.set(sideSign * (pos.isFront ? 0.106 : 0.134), 0.07, -0.105);
    caliper.rotation.x = 0.55;
    carrierGroup.add(caliper);

    const wheelGroup = new THREE.Group();
    wheelGroup.userData.isWheelSpinGroup = true;
    const tire = new THREE.Mesh(pos.isFront ? frontTireGeo : rearTireGeo, tireMat);
    enableShadows(tire);
    tireMeshes.push(tire);
    wheelGroup.add(tire);

    const barrel = new THREE.Mesh(pos.isFront ? frontBarrelGeo : rearBarrelGeo, openBarrelMat);
    wheelGroup.add(barrel);

    // 6 Blood-Crimson Razor Turbine Blades + Glowing Brake Halo Ring
    for (let sp = 0; sp < 6; sp++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.42, 0.026), darkCrimsonMat);
      blade.rotation.x = (sp * Math.PI) / 6;
      blade.position.x = sideSign * (pos.isFront ? 0.155 : 0.205);
      wheelGroup.add(blade);
    }

    const halo = new THREE.Mesh(caliperHaloGeo, emberGlowMat);
    halo.position.x = sideSign * (pos.isFront ? 0.155 : 0.205);
    wheelGroup.add(halo);

    addWheelBrakeAndSidewall(wheelGroup, sideSign, pos.isFront, brakeGlowMat, sidewallMat, quality, isHeroCar);

    if (quality !== 'Low') {
      const hub = new THREE.Mesh(
        new THREE.CylinderGeometry(0.052, 0.052, pos.isFront ? 0.37 : 0.47, 10),
        gunmetalMat
      );
      hub.rotation.z = Math.PI / 2;
      wheelGroup.add(hub);
    }

    // Armored Clawed Top Wheel Cowl (open-ended top crown arch so rims & brakes stay unobstructed)
    const cowlMat = glossObsidianMat.clone();
    cowlMat.side = THREE.DoubleSide;
    const cowl = new THREE.Mesh(
      new THREE.CylinderGeometry(
        pos.isFront ? 0.425 : 0.445,
        pos.isFront ? 0.425 : 0.445,
        pos.isFront ? 0.36 : 0.46,
        16,
        1,
        true,
        0.42,
        2.30
      ),
      cowlMat
    );
    cowl.rotation.z = Math.PI / 2;
    enableShadows(cowl);
    carrierGroup.add(cowl);

    // 3 Triple-Claw Obsidian Aero Strakes atop each Wheel Cowl
    [-0.1, 0, 0.1].forEach((offsetX, cIdx) => {
      const claw = new THREE.Mesh(
        new THREE.BoxGeometry(0.026, 0.085, pos.isFront ? 0.44 : 0.52),
        cIdx === 1 ? darkCrimsonMat : stealthBlackMat
      );
      claw.position.set(offsetX, pos.isFront ? 0.44 : 0.46, 0.04);
      claw.rotation.x = -0.22;
      carrierGroup.add(claw);
    });

    carrierGroup.add(wheelGroup);
    if (pos.isFront) pivot.add(carrierGroup);

    const innerWorldX = pos.isFront ? 0.16 : 0.11;
    const armOffsetX = -sideSign * (Math.abs(pos.x) - innerWorldX);
    const armLenX = Math.abs(pos.x) - innerWorldX - 0.11;
    const suspGroup = new THREE.Group();
    if (articulateSuspension) suspGroup.userData.isSuspArm = true;
    suspGroup.position.set(armOffsetX, 0, 0);

    const hubUpper = new THREE.Vector3(sideSign * armLenX, 0.075, 0);
    const hubLower = new THREE.Vector3(sideSign * armLenX, -0.095, 0);
    suspGroup.add(
      createTubeLink(new THREE.Vector3(0, 0.04, -0.20), hubUpper, 0.018, satinCarbonMat),
      createTubeLink(new THREE.Vector3(0, 0.04, 0.20), hubUpper, 0.018, satinCarbonMat),
      createTubeLink(new THREE.Vector3(0, -0.09, -0.19), hubLower, 0.020, satinCarbonMat),
      createTubeLink(new THREE.Vector3(0, -0.09, 0.19), hubLower, 0.020, satinCarbonMat),
      createTubeLink(new THREE.Vector3(0, pos.isFront ? 0.07 : -0.02, -0.04), pos.isFront ? hubLower : hubUpper, 0.015, satinCarbonMat)
    );
    if (articulateSuspension) {
      pivot.add(suspGroup);
      suspensionArms.push({ group: suspGroup, sideSign, isFront: pos.isFront });
    } else {
      suspGroup.position.set(sideSign * innerWorldX, pos.y, pos.z);
      group.add(suspGroup);
    }

    group.add(pivot);
    wheels.push(wheelGroup);
    if (pos.isFront) frontSteerPivots.push(carrierGroup);
    wheelPivots.push(pivot);
  });

  addNoseAndSideSponsorDecals(group, _car, liveryOv ?? _car.livery, opts);

  const { bodyPivot, groundOffset } = finalizeCarGroundContact(
    group,
    contactShadow,
    wheelPivots,
    tireMeshes,
    [
      frontWingGroup,
      rearLight,
      drsPivot,
      hyperWheel.steeringWheelGroup,
      hyperCockpitHideGroup,
      ...(hyperMirrorLeft ? [hyperMirrorLeft] : []),
      ...(hyperMirrorRight ? [hyperMirrorRight] : []),
    ]
  );

  // Lower-detail LOD silhouette for distant AI cars (toggled by RaceScene beyond ~52m)
  const lodGroup = new THREE.Group();
  lodGroup.visible = false;
  const lodBodyMat = new THREE.MeshStandardMaterial({ color: (liveryOv ?? _car.livery).primary, roughness: 0.4, metalness: 0.4 });
  const lodAccentMat = new THREE.MeshStandardMaterial({ color: (liveryOv ?? _car.livery).secondary, roughness: 0.5, metalness: 0.3 });
  const lodBody = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.34, 3.85), lodBodyMat);
  lodBody.position.set(0, 0.34, -0.1);
  const lodPods = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.26, 1.85), lodAccentMat);
  lodPods.position.set(0, 0.30, 0.25);
  const lodFW = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.06, 0.38), lodAccentMat);
  lodFW.position.set(0, 0.16, -2.42);
  const lodRW = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.28, 0.32), lodAccentMat);
  lodRW.position.set(0, 0.88, 2.08);
  const lodWheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.32, 8);
  lodWheelGeo.rotateZ(Math.PI / 2);
  [
    [-0.86, 0.36, -1.62],
    [0.86, 0.36, -1.62],
    [-0.90, 0.36, 1.52],
    [0.90, 0.36, 1.52],
  ].forEach(([wx, wy, wz]) => {
    const lw = new THREE.Mesh(lodWheelGeo, tireMat);
    lw.position.set(wx, wy, wz);
    lodGroup.add(lw);
  });
  lodGroup.add(lodBody, lodPods, lodFW, lodRW);
  mergeStaticChildMeshes(lodGroup);
  group.add(lodGroup);

  return {
    group,
    bodyPivot,
    lodGroup,
    wheels,
    frontSteerPivots,
    wheelPivots,
    wheelRadii: [0.365, 0.365, 0.385, 0.385],
    groundOffset,
    rearLight,
    frontWingGroup,
    drsFlap: drsPivot,
    suspensionArms,
    tireMats: [tireMat],
    sidewallMats: [sidewallMat],
    brakeGlowMats: [brakeGlowMat],
    helmetGroup: hyperCockpitHideGroup,
    steeringWheelGroup: hyperWheel.steeringWheelGroup,
    wheelTurnPivot: hyperWheel.wheelTurnPivot,
    shiftLedMats: hyperWheel.shiftLedMats,
    wheelDashboard: hyperWheel.wheelDashboard,
    mirrorLeftMesh: hyperMirrorLeft,
    mirrorRightMesh: hyperMirrorRight,
  };
}

/**
 * Builds the bespoke Hades Underworld GT Formula chassis:
 * obsidian-black metallic clearcoat body, molten ember-orange & deep-red emissive veins,
 * crown-like front wing endplates, twin-pronged bident rear wing endplates, glowing flame-orange
 * underbody skirt, throttle-reactive dark-fire exhaust glow, glowing wheel rims, and Pirelli tyre rings.
 */
function buildHadesCar(_car: FormulaCar, opts: CarBuildOptions = {}): FormulaCarRig {
  const castShadow = opts.ghost ? false : opts.castShadow ?? true;
  const isGhost = Boolean(opts.ghost);
  const liveryOv = opts.liveryOverride;
  const quality = opts.quality ?? 'Medium';
  const anisotropy = opts.anisotropy ?? 4;
  const group = new THREE.Group();
  const carbonTex = getCarbonWeaveTexture(quality, anisotropy);
  const flakeNormal = quality === 'Low' ? null : getPaintFlakeNormalMap(quality, anisotropy);
  const tyreRubberTex = getTyreRubberTexture(quality, anisotropy);
  const compoundWord: TyreCompound = opts.tyreCompound ?? 'Medium';
  const compoundSpec = TYRE_COMPOUNDS[compoundWord] ?? TYRE_COMPOUNDS.Medium;
  const tyreNormal = getTyreTreadNormalMap(quality, anisotropy, compoundSpec.isWetTread);
  const sidewallTex = getTyreSidewallDecalTexture(compoundSpec.color, compoundSpec.label, quality, anisotropy);

  // Obsidian-black chassis with subtle metallic clearcoat (or Nr teal-and-white override in Story mode)
  const obsidianMat = new THREE.MeshPhysicalMaterial({
    color: liveryOv ? new THREE.Color(liveryOv.primary) : new THREE.Color(0x08090d),
    metalness: 0.58,
    roughness: 0.22,
    clearcoat: 0.88,
    clearcoatRoughness: 0.12,
    normalMap: flakeNormal,
    normalScale: new THREE.Vector2(0.08, 0.08),
  });
  applyMetallicFlakeShader(obsidianMat, quality, 0.22);

  const satinObsidianMat = new THREE.MeshPhysicalMaterial({
    color: liveryOv ? new THREE.Color(liveryOv.secondary) : new THREE.Color(0x11131a),
    metalness: 0.48,
    roughness: 0.32,
    clearcoat: 0.65,
    clearcoatRoughness: 0.2,
    normalMap: flakeNormal,
    normalScale: new THREE.Vector2(0.06, 0.06),
  });

  const forgedCarbonMat = new THREE.MeshStandardMaterial({
    map: carbonTex,
    color: 0xffffff,
    metalness: 0.34,
    roughness: 0.44,
  });

  const darkBronzeMetalMat = new THREE.MeshStandardMaterial({
    color: 0x2c2220,
    metalness: 0.88,
    roughness: 0.24,
  });

  // Molten ember-orange & deep-red emissive trim materials
  const emberOrangeMat = new THREE.MeshStandardMaterial({
    color: 0xff6a1a,
    emissive: new THREE.Color(0xff4d00),
    emissiveIntensity: 2.5,
    roughness: 0.18,
  });

  const deepRedGlowMat = new THREE.MeshStandardMaterial({
    color: 0xd90400,
    emissive: new THREE.Color(0xb80000),
    emissiveIntensity: 2.1,
    roughness: 0.2,
  });

  const rimGlowMat = new THREE.MeshStandardMaterial({
    color: 0xff5e1a,
    emissive: new THREE.Color(0xff3800),
    emissiveIntensity: 2.2,
    metalness: 0.55,
    roughness: 0.18,
  });

  // Dark-fire exhaust glow materials (intensified dynamically with throttle in RaceScene)
  const darkFireCoreMat = new THREE.MeshStandardMaterial({
    color: 0xff4500,
    emissive: new THREE.Color(0xff2e00),
    emissiveIntensity: 1.8,
    roughness: 0.14,
  });

  const darkFirePlumeMat = new THREE.MeshStandardMaterial({
    color: 0x9b111e,
    emissive: new THREE.Color(0xff5500),
    emissiveIntensity: 1.4,
    transparent: true,
    opacity: 0.72,
    roughness: 0.15,
  });

  const canopyGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x050609,
    metalness: 0.9,
    roughness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    map: tyreRubberTex,
    normalMap: tyreNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    color: 0xffffff,
    metalness: 0.05,
    roughness: 0.86,
  });

  const sidewallMat = new THREE.MeshBasicMaterial({
    map: sidewallTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const brakeDiscEmissive = quality === 'Low' ? null : getBrakeDiscEmissiveMap(quality, anisotropy);
  const brakeGlowMat = new THREE.MeshStandardMaterial({
    color: 0x8f97a3,
    emissive: new THREE.Color(0xff4d00),
    emissiveMap: brakeDiscEmissive,
    emissiveIntensity: 0,
    metalness: 0.78,
    roughness: 0.3,
  });

  const caliperMat = new THREE.MeshStandardMaterial({
    color: 0xe10600,
    metalness: 0.48,
    roughness: 0.28,
  });

  const openBarrelMat = new THREE.MeshStandardMaterial({
    map: carbonTex,
    color: 0xffffff,
    metalness: 0.34,
    roughness: 0.44,
    side: THREE.DoubleSide,
  });

  const tyreCompoundRingMat = new THREE.MeshStandardMaterial({
    color: 0xe10600,
    roughness: 0.35,
    metalness: 0.15,
  });

  const enableShadows = (mesh: THREE.Object3D) => {
    mesh.castShadow = castShadow;
    mesh.receiveShadow = castShadow;
  };

  // Contact Shadow
  const hadesWheelCoords = [
    { x: -0.96, z: -1.62, isFront: true },
    { x: 0.96, z: -1.62, isFront: true },
    { x: -1.0, z: 1.48, isFront: false },
    { x: 1.0, z: 1.48, isFront: false },
  ];
  const contactShadow = createCarContactShadow(2.9, 5.8, hadesWheelCoords, 0.84);
  group.add(contactShadow);

  // --- GROUND-EFFECT FLOOR + GLOWING FLAME-ORANGE UNDERBODY STRIPS ---
  const floorShape = new THREE.Shape();
  floorShape.moveTo(0, -1.22);
  floorShape.lineTo(0.36, -1.04);
  floorShape.lineTo(0.98, -0.58);
  floorShape.quadraticCurveTo(1.06, 0.25, 0.96, 1.12);
  floorShape.lineTo(0.64, 2.08);
  floorShape.lineTo(-0.64, 2.08);
  floorShape.lineTo(-0.96, 1.12);
  floorShape.quadraticCurveTo(-1.06, 0.25, -0.98, -0.58);
  floorShape.lineTo(-0.36, -1.04);
  floorShape.closePath();

  const floorGeo = new THREE.ExtrudeGeometry(floorShape, {
    depth: 0.052,
    bevelEnabled: true,
    bevelThickness: 0.016,
    bevelSize: 0.018,
    bevelSegments: 2,
  });
  floorGeo.rotateX(Math.PI / 2);
  const floor = new THREE.Mesh(floorGeo, forgedCarbonMat);
  floor.position.set(0, 0.135, 0);
  enableShadows(floor);
  group.add(floor);

  // Full-length Carbon Skid Plank, Bronze-Titanium Wear Blocks, Gearbox Casing & Closed Diffuser Roof
  const skidPlank = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.014, 2.98), satinObsidianMat);
  skidPlank.position.set(0, 0.064, 0.44);
  group.add(skidPlank);

  [-0.78, -0.05, 0.78, 1.54].forEach((zBlock) => {
    const wearBlock = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.016, 0.15), darkBronzeMetalMat);
    wearBlock.position.set(0, 0.061, zBlock);
    group.add(wearBlock);
  });

  const gearboxShell = new THREE.Mesh(
    createLoftedShell([
      { z: 1.24, yCenter: 0.31, halfW: 0.18, halfHTop: 0.14, halfHBot: 0.16, roundness: 0.58 },
      { z: 1.66, yCenter: 0.30, halfW: 0.16, halfHTop: 0.13, halfHBot: 0.15, roundness: 0.65 },
      { z: 2.08, yCenter: 0.29, halfW: 0.12, halfHTop: 0.10, halfHBot: 0.10, roundness: 0.76 },
    ], 12),
    forgedCarbonMat
  );
  enableShadows(gearboxShell);
  group.add(gearboxShell);

  const diffuserRoof = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.024, 0.64), forgedCarbonMat);
  diffuserRoof.position.set(0, 0.20, 1.94);
  diffuserRoof.rotation.x = -0.24;
  enableShadows(diffuserRoof);
  group.add(diffuserRoof);

  // Glowing flame-orange underbody edge tubes + glowing ventral underbody rails flanking skid plank
  [-1, 1].forEach((side) => {
    const underStrip = new THREE.Mesh(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * 0.12, 0.105, -1.16),
          new THREE.Vector3(side * 0.96, 0.105, -0.56),
          new THREE.Vector3(side * 1.0, 0.105, 0.32),
          new THREE.Vector3(side * 0.92, 0.105, 1.12),
          new THREE.Vector3(side * 0.62, 0.11, 2.04),
        ]),
        24,
        0.018,
        8,
        false
      ),
      emberOrangeMat
    );
    group.add(underStrip);

    const railGlow = new THREE.Mesh(
      new THREE.BoxGeometry(0.026, 0.012, 2.68),
      emberOrangeMat
    );
    railGlow.position.set(side * 0.155, 0.065, 0.44);
    group.add(railGlow);
  });

  // Diffuser strakes trimmed in deep red
  [-0.44, -0.26, -0.09, 0.09, 0.26, 0.44].forEach((xPos, idx) => {
    const strake = new THREE.Mesh(
      new THREE.BoxGeometry(0.024, 0.17, 0.56),
      idx === 0 || idx === 5 ? deepRedGlowMat : forgedCarbonMat
    );
    strake.position.set(xPos, 0.2, 1.98);
    strake.rotation.x = -0.24;
    group.add(strake);
  });

  // --- SCULPTED OBSIDIAN-BLACK MONOCOQUE & HIGH-NOSE CONE ---
  const hullStations: LoftStation[] = [
    { z: -2.76, yCenter: 0.29, halfW: 0.095, halfHTop: 0.045, halfHBot: 0.035, roundness: 0.62 },
    { z: -2.22, yCenter: 0.35, halfW: 0.2, halfHTop: 0.1, halfHBot: 0.07, roundness: 0.58 },
    { z: -1.55, yCenter: 0.41, halfW: 0.29, halfHTop: 0.15, halfHBot: 0.12, roundness: 0.55 },
    { z: -0.78, yCenter: 0.45, halfW: 0.36, halfHTop: 0.21, halfHBot: 0.17, roundness: 0.56 },
    { z: 0.05, yCenter: 0.48, halfW: 0.36, halfHTop: 0.24, halfHBot: 0.19, roundness: 0.58 },
    { z: 0.85, yCenter: 0.47, halfW: 0.31, halfHTop: 0.25, halfHBot: 0.19, roundness: 0.64 },
    { z: 1.5, yCenter: 0.42, halfW: 0.22, halfHTop: 0.19, halfHBot: 0.16, roundness: 0.72 },
    { z: 2.02, yCenter: 0.35, halfW: 0.13, halfHTop: 0.12, halfHBot: 0.11, roundness: 0.8 },
  ];
  const hull = new THREE.Mesh(createLoftedShell(hullStations, 16), obsidianMat);
  enableShadows(hull);
  group.add(hull);

  // Twin molten ember-orange & deep-red nose lines + sculpted nose pylons
  [-1, 1].forEach((side) => {
    const noseEmberLine = new THREE.Mesh(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * 0.055, 0.335, -2.7),
          new THREE.Vector3(side * 0.13, 0.43, -2.05),
          new THREE.Vector3(side * 0.21, 0.54, -1.25),
          new THREE.Vector3(side * 0.25, 0.59, -0.58),
        ]),
        16,
        0.013,
        6,
        false
      ),
      emberOrangeMat
    );
    group.add(noseEmberLine);

    const noseRedAccent = new THREE.Mesh(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * 0.09, 0.28, -2.62),
          new THREE.Vector3(side * 0.2, 0.36, -1.85),
          new THREE.Vector3(side * 0.29, 0.42, -1.1),
        ]),
        14,
        0.011,
        6,
        false
      ),
      deepRedGlowMat
    );
    group.add(noseRedAccent);

    const nosePylon = createTubeLink(
      new THREE.Vector3(side * 0.11, 0.32, -2.42),
      new THREE.Vector3(side * 0.13, 0.15, -2.46),
      0.025,
      forgedCarbonMat
    );
    group.add(nosePylon);
  });

  // --- COCKPIT, CROWN HALO ARCH & OBSIDIAN AIRBOX ---
  const cockpitWell = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.22, 0.16, 12),
    forgedCarbonMat
  );
  cockpitWell.scale.set(0.95, 1, 1.85);
  cockpitWell.position.set(0, 0.48, -0.06);
  group.add(cockpitWell);

  const wheelOffsetHades: [number, number, number] = _car.design.cockpit?.wheelOffset ?? [0, 0.645, -0.34];
  const hadesWheel = createDetailedCockpitWheel(
    wheelOffsetHades,
    (liveryOv ?? _car.livery).accent,
    (liveryOv ?? _car.livery).primary,
    forgedCarbonMat,
    opts.quality ?? 'Medium',
    opts.anisotropy ?? 4,
    Boolean(opts.liveWheelDashboard)
  );
  group.add(hadesWheel.steeringWheelGroup);

  const hadesHelmetGroup = new THREE.Group();
  hadesHelmetGroup.userData.noMerge = true;
  const helmetMat = new THREE.MeshPhysicalMaterial({
    color: opts.helmetColorOverride
      ? new THREE.Color(opts.helmetColorOverride)
      : liveryOv
        ? new THREE.Color(liveryOv.helmet)
        : new THREE.Color(0x08090d),
    metalness: 0.5,
    roughness: 0.2,
    clearcoat: 0.9,
  });
  const helmet = new THREE.Mesh(
    new THREE.SphereGeometry(0.155, 16, 12),
    helmetMat
  );
  helmet.scale.set(0.95, 1.0, 1.12);
  helmet.position.set(0, 0.65, 0.02);
  enableShadows(helmet);
  hadesHelmetGroup.add(helmet);

  const helmetCrownVisor = new THREE.Mesh(
    new THREE.CylinderGeometry(0.159, 0.159, 0.065, 14, 1, false, -0.85, 1.7),
    emberOrangeMat
  );
  helmetCrownVisor.rotation.y = Math.PI;
  helmetCrownVisor.position.set(0, 0.66, 0.0);
  hadesHelmetGroup.add(helmetCrownVisor);

  [-1, 1].forEach((side) => {
    const crack = new THREE.Mesh(
      new THREE.BoxGeometry(0.012, 0.01, 0.16),
      deepRedGlowMat
    );
    crack.position.set(side * 0.065, 0.77, 0.01);
    crack.rotation.z = side * 0.32;
    crack.rotation.y = side * -0.25;
    hadesHelmetGroup.add(crack);
  });
  group.add(hadesHelmetGroup);

  // Dark mirrored canopy shield + halo arch trimmed in deep-red & ember crown
  const canopyGeo = new THREE.SphereGeometry(0.27, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.52);
  canopyGeo.scale(0.98, 0.82, 2.25);
  const canopy = new THREE.Mesh(canopyGeo, canopyGlassMat);
  canopy.position.set(0, 0.58, -0.08);
  hadesHelmetGroup.add(canopy);

  const haloCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.24, 0.64, 0.14),
    new THREE.Vector3(-0.23, 0.84, -0.12),
    new THREE.Vector3(0, 0.86, -0.35),
    new THREE.Vector3(0.23, 0.84, -0.12),
    new THREE.Vector3(0.24, 0.64, 0.14),
  ]);
  const haloArch = new THREE.Mesh(
    new THREE.TubeGeometry(haloCurve, 20, 0.025, 8, false),
    obsidianMat
  );
  enableShadows(haloArch);
  group.add(haloArch);

  const haloEmberVein = new THREE.Mesh(
    new THREE.TubeGeometry(haloCurve, 20, 0.009, 6, false),
    emberOrangeMat
  );
  haloEmberVein.position.y = 0.022;
  group.add(haloEmberVein);

  const haloPillar = createTubeLink(
    new THREE.Vector3(0, 0.86, -0.35),
    new THREE.Vector3(0, 0.6, -0.54),
    0.021,
    forgedCarbonMat
  );
  group.add(haloPillar);

  // Engine cover airbox cowl & twin bident V-tail dorsal crest
  const airbox = new THREE.Mesh(
    createLoftedShell(
      [
        { z: 0.16, yCenter: 0.76, halfW: 0.13, halfHTop: 0.13, halfHBot: 0.08, roundness: 0.6 },
        { z: 0.52, yCenter: 0.79, halfW: 0.14, halfHTop: 0.14, halfHBot: 0.1, roundness: 0.62 },
        { z: 1.05, yCenter: 0.72, halfW: 0.1, halfHTop: 0.1, halfHBot: 0.1, roundness: 0.7 },
        { z: 1.65, yCenter: 0.54, halfW: 0.05, halfHTop: 0.06, halfHBot: 0.07, roundness: 0.82 },
      ],
      12
    ),
    obsidianMat
  );
  enableShadows(airbox);
  group.add(airbox);

  const dorsalEmberSpine = new THREE.Mesh(
    new THREE.BoxGeometry(0.028, 0.026, 1.35),
    emberOrangeMat
  );
  dorsalEmberSpine.position.set(0, 0.78, 1.05);
  dorsalEmberSpine.rotation.x = 0.16;
  group.add(dorsalEmberSpine);

  // --- WIDE SIDEPODS WITH MOLTEN EMBER-ORANGE & DEEP-RED GLOWING LINES ---
  let hadesMirrorLeft: THREE.Mesh | undefined;
  let hadesMirrorRight: THREE.Mesh | undefined;
  [-1, 1].forEach((side) => {
    const podStations: LoftStation[] = [
      { z: -0.7, yCenter: 0.4, halfW: 0.24, halfHTop: 0.14, halfHBot: 0.09, roundness: 0.55 },
      { z: -0.22, yCenter: 0.39, halfW: 0.35, halfHTop: 0.18, halfHBot: 0.15, roundness: 0.56 },
      { z: 0.45, yCenter: 0.36, halfW: 0.32, halfHTop: 0.16, halfHBot: 0.14, roundness: 0.62 },
      { z: 1.15, yCenter: 0.31, halfW: 0.22, halfHTop: 0.12, halfHBot: 0.11, roundness: 0.72 },
      { z: 1.72, yCenter: 0.27, halfW: 0.1, halfHTop: 0.08, halfHBot: 0.07, roundness: 0.85 },
    ];
    const pod = new THREE.Mesh(createLoftedShell(podStations, 12), satinObsidianMat);
    pod.position.x = side * 0.58;
    enableShadows(pod);
    group.add(pod);

    // Molten glowing intake frame
    const intakeGlow = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.13, 0.08), deepRedGlowMat);
    intakeGlow.position.set(side * 0.58, 0.4, -0.68);
    group.add(intakeGlow);

    // Upper molten ember-orange accent line sweeping across sidepod shoulder
    const podEmberCurve = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.76, 0.49, -0.58),
        new THREE.Vector3(side * 0.88, 0.47, 0.05),
        new THREE.Vector3(side * 0.78, 0.4, 0.88),
        new THREE.Vector3(side * 0.61, 0.31, 1.56),
      ]),
      18,
      0.014,
      6,
      false
    );
    group.add(new THREE.Mesh(podEmberCurve, emberOrangeMat));

    // Lower deep-red glowing accent line along sidepod undercut
    const podRedCurve = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.72, 0.31, -0.62),
        new THREE.Vector3(side * 0.87, 0.29, 0.02),
        new THREE.Vector3(side * 0.75, 0.25, 0.92),
        new THREE.Vector3(side * 0.58, 0.21, 1.56),
      ]),
      16,
      0.012,
      6,
      false
    );
    group.add(new THREE.Mesh(podRedCurve, deepRedGlowMat));

    // Wing mirrors on stalks with metallic lens
    const stalk = createTubeLink(
      new THREE.Vector3(side * 0.33, 0.58, -0.45),
      new THREE.Vector3(side * 0.5, 0.64, -0.48),
      0.012,
      forgedCarbonMat
    );
    const mirrorHousing = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.06, 0.095), obsidianMat);
    mirrorHousing.position.set(side * 0.54, 0.65, -0.48);
    mirrorHousing.rotation.y = side * 0.25;
    const mirrorLens = new THREE.Mesh(createFlippedMirrorPlaneGeo(0.105, 0.04), darkBronzeMetalMat);
    mirrorLens.position.set(side * 0.53, 0.65, -0.43);
    mirrorLens.rotation.y = side * 0.25;
    if (side < 0) hadesMirrorLeft = mirrorLens;
    else hadesMirrorRight = mirrorLens;
    group.add(stalk, mirrorHousing, mirrorLens);
  });

  // --- FRONT WING WITH CROWN-LIKE SCULPTED ENDPLATES ---
  const frontWingGroup = new THREE.Group();
  const halfFW = 1.08;
  const fwShape = new THREE.Shape();
  fwShape.moveTo(-halfFW, 0.18);
  fwShape.lineTo(0, -0.04);
  fwShape.lineTo(halfFW, 0.18);
  fwShape.lineTo(halfFW, 0.52);
  fwShape.quadraticCurveTo(halfFW * 0.48, 0.36, 0, 0.42);
  fwShape.quadraticCurveTo(-halfFW * 0.48, 0.36, -halfFW, 0.52);
  fwShape.closePath();

  const fwGeo = new THREE.ExtrudeGeometry(fwShape, {
    depth: 0.036,
    bevelEnabled: true,
    bevelSize: 0.01,
    bevelThickness: 0.01,
    bevelSegments: 2,
  });
  fwGeo.rotateX(Math.PI / 2);
  const frontWingMain = new THREE.Mesh(fwGeo, obsidianMat);
  frontWingMain.position.set(0, 0.16, -2.82);
  enableShadows(frontWingMain);
  frontWingGroup.add(frontWingMain);

  // Leading-edge ember trim across front wing nose + sculpted nose pylons + crown endplates
  [-1, 1].forEach((side) => {
    const fwPylon = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.14, 0.36), forgedCarbonMat);
    fwPylon.position.set(side * 0.10, 0.22, -2.42);
    enableShadows(fwPylon);
    frontWingGroup.add(fwPylon);

    const cascadeLower = new THREE.Mesh(
      new THREE.BoxGeometry(halfFW - 0.10, 0.026, 0.16),
      deepRedGlowMat
    );
    cascadeLower.position.set(side * (halfFW * 0.51), 0.195, -2.42);
    cascadeLower.rotation.x = 0.25;
    cascadeLower.rotation.y = side * -0.14;
    frontWingGroup.add(cascadeLower);

    const cascadeUpper = new THREE.Mesh(
      new THREE.BoxGeometry(halfFW - 0.14, 0.022, 0.12),
      satinObsidianMat
    );
    cascadeUpper.position.set(side * (halfFW * 0.52), 0.235, -2.28);
    cascadeUpper.rotation.x = 0.32;
    cascadeUpper.rotation.y = side * -0.16;
    frontWingGroup.add(cascadeUpper);

    [0.44, 0.74].forEach((sFrac) => {
      const slotTab = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.062, 0.24), forgedCarbonMat);
      slotTab.position.set(side * (halfFW * sFrac), 0.185, -2.36);
      frontWingGroup.add(slotTab);
    });

    // Crown-like sculpted 3-spire front wing endplate silhouette
    const crownShape = new THREE.Shape();
    crownShape.moveTo(0, 0);
    crownShape.lineTo(0.56, 0);
    crownShape.lineTo(0.52, 0.32); // Rear crown spire
    crownShape.lineTo(0.41, 0.2);
    crownShape.lineTo(0.28, 0.4); // Tall central crown peak
    crownShape.lineTo(0.15, 0.2);
    crownShape.lineTo(0.05, 0.3); // Forward crown spire
    crownShape.closePath();
    const crownGeo = new THREE.ExtrudeGeometry(crownShape, {
      depth: 0.034,
      bevelEnabled: true,
      bevelSize: 0.005,
      bevelThickness: 0.005,
      bevelSegments: 1,
    });
    crownGeo.rotateY(-Math.PI / 2);
    const crownEndplate = new THREE.Mesh(crownGeo, obsidianMat);
    crownEndplate.position.set(side * halfFW, 0.14, -2.62);
    crownEndplate.rotation.z = side * 0.1;
    enableShadows(crownEndplate);
    frontWingGroup.add(crownEndplate);

    // Glowing molten ember crown edge tracing the three peaks + base strip
    const crownRimCurve = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * (halfFW + 0.01), 0.44, -2.57),
        new THREE.Vector3(side * (halfFW + 0.01), 0.34, -2.47),
        new THREE.Vector3(side * (halfFW + 0.01), 0.54, -2.34),
        new THREE.Vector3(side * (halfFW + 0.01), 0.34, -2.21),
        new THREE.Vector3(side * (halfFW + 0.01), 0.46, -2.1),
      ]),
      16,
      0.01,
      6,
      false
    );
    frontWingGroup.add(new THREE.Mesh(crownRimCurve, emberOrangeMat));

    const crownFootStrip = new THREE.Mesh(
      new THREE.BoxGeometry(0.02, 0.025, 0.54),
      deepRedGlowMat
    );
    crownFootStrip.position.set(side * (halfFW + 0.018), 0.155, -2.34);
    frontWingGroup.add(crownFootStrip);
  });
  group.add(frontWingGroup);

  // --- REAR WING WITH TWIN-PRONGED BIDENT-STYLE ENDPLATES & ARTICULATED DRS ---
  const rwSpan = 1.34;
  const rwHeight = 1.02;

  [-1, 1].forEach((side) => {
    const pylon = createTubeLink(
      new THREE.Vector3(side * 0.19, 0.46, 1.76),
      new THREE.Vector3(side * 0.22, rwHeight + 0.02, 2.08),
      0.028,
      forgedCarbonMat
    );
    group.add(pylon);
  });

  const rwMain = new THREE.Mesh(new THREE.BoxGeometry(rwSpan, 0.044, 0.34), obsidianMat);
  rwMain.position.set(0, rwHeight, 2.08);
  rwMain.rotation.x = 0.16;
  enableShadows(rwMain);
  group.add(rwMain);

  const drsPod = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.068, 0.18), forgedCarbonMat);
  drsPod.position.set(0, rwHeight + 0.06, 2.16);
  group.add(drsPod);

  const drsPivot = new THREE.Group();
  drsPivot.position.set(0, rwHeight + 0.14, 2.28);
  const rwDrsFlap = new THREE.Mesh(
    new THREE.BoxGeometry(rwSpan - 0.06, 0.036, 0.2),
    satinObsidianMat
  );
  rwDrsFlap.position.set(0, 0, -0.08);
  rwDrsFlap.rotation.x = 0.34;
  enableShadows(rwDrsFlap);
  drsPivot.add(rwDrsFlap);

  const rwEmberEdge = new THREE.Mesh(
    new THREE.BoxGeometry(rwSpan - 0.08, 0.02, 0.036),
    emberOrangeMat
  );
  rwEmberEdge.position.set(0, 0.04, 0.02);
  drsPivot.add(rwEmberEdge);
  group.add(drsPivot);

  const beamWing = new THREE.Mesh(new THREE.BoxGeometry(rwSpan - 0.02, 0.032, 0.2), deepRedGlowMat);
  beamWing.position.set(0, 0.54, 2.02);
  beamWing.rotation.x = 0.18;
  group.add(beamWing);

  // Sculpted Twin-Pronged Bident Endplates (forked twin tines extending upward/aft on each side)
  const bidentShape = new THREE.Shape();
  bidentShape.moveTo(0, 0);
  bidentShape.lineTo(0.42, 0.14);
  bidentShape.lineTo(0.64, 0.64);
  bidentShape.lineTo(0.76, 1.08); // Aft/upper sharp bident prong tip
  bidentShape.lineTo(0.5, 0.8);
  bidentShape.lineTo(0.4, 0.7); // Deep U-notch between the two bident tines
  bidentShape.lineTo(0.28, 0.8);
  bidentShape.lineTo(0.12, 1.14); // Forward sharp bident prong tip
  bidentShape.lineTo(0.05, 0.66);
  bidentShape.lineTo(-0.02, 0.32);
  bidentShape.closePath();

  const bidentGeo = new THREE.ExtrudeGeometry(bidentShape, {
    depth: 0.036,
    bevelEnabled: true,
    bevelSize: 0.006,
    bevelThickness: 0.006,
    bevelSegments: 1,
  });
  bidentGeo.rotateY(-Math.PI / 2);

  [-1, 1].forEach((side) => {
    const bidentPlate = new THREE.Mesh(bidentGeo, obsidianMat);
    bidentPlate.position.set(side * (rwSpan / 2), 0.38, 1.84);
    bidentPlate.rotation.z = side * -0.05;
    enableShadows(bidentPlate);
    group.add(bidentPlate);

    // Molten ember-orange glowing outline along both bident tines
    const tineFrontGlow = createTubeLink(
      new THREE.Vector3(side * (rwSpan / 2 + 0.015), 1.04, 1.89),
      new THREE.Vector3(side * (rwSpan / 2 + 0.022), 1.52, 1.96),
      0.012,
      emberOrangeMat
    );
    const tineRearGlow = createTubeLink(
      new THREE.Vector3(side * (rwSpan / 2 + 0.015), 1.02, 2.48),
      new THREE.Vector3(side * (rwSpan / 2 + 0.022), 1.46, 2.6),
      0.012,
      emberOrangeMat
    );
    const tineNotchBridge = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 0.022, 0.2),
      deepRedGlowMat
    );
    tineNotchBridge.position.set(side * (rwSpan / 2), 1.08, 2.24);
    group.add(tineFrontGlow, tineRearGlow, tineNotchBridge);
  });

  // --- DARK-FIRE THROTTLE-REACTIVE EXHAUSTS & TAIL LIGHT ---
  const exhaustGlowMats: THREE.MeshStandardMaterial[] = [darkFireCoreMat, darkFirePlumeMat];
  const exhaustPlumeMeshes: THREE.Mesh[] = [];

  [-0.13, -0.045, 0.045, 0.13].forEach((ex, idx) => {
    const ey = idx === 1 || idx === 2 ? 0.42 : 0.36;
    const pipe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.048, 0.34, 10),
      darkBronzeMetalMat
    );
    pipe.rotation.x = Math.PI / 2 - 0.12;
    pipe.position.set(ex, ey, 2.08);

    const core = new THREE.Mesh(
      new THREE.CylinderGeometry(0.028, 0.032, 0.06, 10),
      darkFireCoreMat
    );
    core.rotation.x = Math.PI / 2 - 0.12;
    core.position.set(ex, ey + 0.015, 2.24);

    // Conical dark-fire exhaust flare that stretches & brightens with throttle
    const plumeGeo = new THREE.ConeGeometry(0.028, 0.24, 10);
    plumeGeo.rotateX(Math.PI / 2);
    plumeGeo.translate(0, 0, 0.12);
    const plume = new THREE.Mesh(plumeGeo, darkFirePlumeMat);
    plume.position.set(ex, ey + 0.018, 2.25);
    plume.scale.set(0.85, 0.85, 0.45);
    exhaustPlumeMeshes.push(plume);

    group.add(pipe, core, plume);
  });

  const rearLight = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.075, 0.055), deepRedGlowMat);
  rearLight.position.set(0, 0.27, 2.23);
  group.add(rearLight);

  // --- GLOWING WHEEL RIMS, OPEN BARRELS, VISIBLE BRAKES, MOLTEN ARCHES & ARTICULATED WISHBONES ---
  const wheels: THREE.Group[] = [];
  const frontSteerPivots: THREE.Group[] = [];
  const wheelPivots: THREE.Group[] = [];
  const tireMeshes: THREE.Mesh[] = [];
  const suspensionArms: Array<{ group: THREE.Group; sideSign: number; isFront: boolean }> = [];

  const frontTireGeo = createTireGeometry(0.36, 0.34, true);
  const rearTireGeo = createTireGeometry(0.38, 0.44, false);
  const frontBarrelGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.28, 16, 1, true);
  frontBarrelGeo.rotateZ(Math.PI / 2);
  const rearBarrelGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.35, 16, 1, true);
  rearBarrelGeo.rotateZ(Math.PI / 2);

  const rimGlowGeoFront = new THREE.TorusGeometry(0.215, 0.014, 8, 24);
  rimGlowGeoFront.rotateY(Math.PI / 2);
  const rimGlowGeoRear = new THREE.TorusGeometry(0.22, 0.014, 8, 24);
  rimGlowGeoRear.rotateY(Math.PI / 2);

  const compoundRingGeo = new THREE.TorusGeometry(0.268, 0.016, 6, 24);
  compoundRingGeo.rotateY(Math.PI / 2);

  const wheelPositions: Array<{ x: number; y: number; z: number; isFront: boolean }> = [
    { x: -0.96, y: 0.36, z: -1.62, isFront: true },
    { x: 0.96, y: 0.36, z: -1.62, isFront: true },
    { x: -1.0, y: 0.38, z: 1.48, isFront: false },
    { x: 1.0, y: 0.38, z: 1.48, isFront: false },
  ];

  const isHeroCar = Boolean(!isGhost && (opts.driverLabel || castShadow || quality === 'High' || quality === 'Ultra'));
  const articulateSuspension = Boolean(!isGhost && (opts.driverLabel || castShadow));

  wheelPositions.forEach((pos) => {
    const pivot = new THREE.Group();
    pivot.position.set(pos.x, pos.y, pos.z);
    pivot.userData.baseWheelY = pos.y;

    const sideSign = Math.sign(pos.x);
    const carrierGroup = pos.isFront ? new THREE.Group() : pivot;
    if (pos.isFront) {
      carrierGroup.userData.isSteerKnuckle = true;
    }

    if (!isGhost && (isHeroCar || pos.isFront)) {
      const brakeScoop = new THREE.Mesh(
        new THREE.CylinderGeometry(0.185, 0.195, 0.04, 14),
        forgedCarbonMat
      );
      brakeScoop.rotation.z = Math.PI / 2;
      brakeScoop.position.x = -sideSign * (pos.isFront ? 0.095 : 0.12);
      carrierGroup.add(brakeScoop);
    }

    if (!isGhost) {
      const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.115, 0.085), caliperMat);
      caliper.position.set(sideSign * (pos.isFront ? 0.105 : 0.132), 0.068, -0.105);
      caliper.rotation.x = 0.55;
      carrierGroup.add(caliper);
    }

    const wheelGroup = new THREE.Group();
    wheelGroup.userData.isWheelSpinGroup = true;
    const tire = new THREE.Mesh(pos.isFront ? frontTireGeo : rearTireGeo, tireMat);
    enableShadows(tire);
    tireMeshes.push(tire);
    wheelGroup.add(tire);

    const barrel = new THREE.Mesh(pos.isFront ? frontBarrelGeo : rearBarrelGeo, openBarrelMat);
    wheelGroup.add(barrel);

    // 5 turbine alloy spokes + glowing ember rim ring + glowing deep-red center nut
    for (let sp = 0; sp < 5; sp++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.39, 0.024), rimGlowMat);
      spoke.rotation.x = (sp * Math.PI) / 5;
      spoke.position.x = sideSign * (pos.isFront ? 0.145 : 0.185);
      wheelGroup.add(spoke);
    }

    const innerRimGlow = new THREE.Mesh(
      pos.isFront ? rimGlowGeoFront : rimGlowGeoRear,
      rimGlowMat
    );
    innerRimGlow.position.x = sideSign * (pos.isFront ? 0.155 : 0.195);
    wheelGroup.add(innerRimGlow);

    // Classic Pirelli Tyre Compound Colour Sidewall Ring (kept distinct from glowing rim)
    const compoundRing = new THREE.Mesh(compoundRingGeo, tyreCompoundRingMat);
    compoundRing.position.x = sideSign * (pos.isFront ? 0.16 : 0.205);
    wheelGroup.add(compoundRing);

    if (!isGhost) {
      addWheelBrakeAndSidewall(wheelGroup, sideSign, pos.isFront, brakeGlowMat, sidewallMat, quality, isHeroCar);
    }

    if (quality !== 'Low') {
      const centerNut = new THREE.Mesh(
        new THREE.CylinderGeometry(0.048, 0.048, pos.isFront ? 0.35 : 0.45, 10),
        deepRedGlowMat
      );
      centerNut.rotation.z = Math.PI / 2;
      wheelGroup.add(centerNut);
    }

    // Sculpted Obsidian Wheel Arch / Fender + Glowing Ember & Deep-Red Wheel Arch Lines (open-ended top crown arch)
    const archRadius = pos.isFront ? 0.415 : 0.435;
    const archWidth = pos.isFront ? 0.34 : 0.44;
    const hadesArchMat = obsidianMat.clone();
    hadesArchMat.side = THREE.DoubleSide;
    const arch = new THREE.Mesh(
      new THREE.CylinderGeometry(archRadius, archRadius, archWidth, 16, 1, true, 0.42, 2.30),
      hadesArchMat
    );
    arch.rotation.z = Math.PI / 2;
    enableShadows(arch);
    carrierGroup.add(arch);

    const emberArchMat = emberOrangeMat.clone();
    emberArchMat.side = THREE.DoubleSide;
    const archOuterGlow = new THREE.Mesh(
      new THREE.CylinderGeometry(
        archRadius + 0.008,
        archRadius + 0.008,
        0.026,
        16,
        1,
        true,
        0.42,
        2.30
      ),
      emberArchMat
    );
    archOuterGlow.rotation.z = Math.PI / 2;
    archOuterGlow.position.x = sideSign * (archWidth * 0.44);
    carrierGroup.add(archOuterGlow);

    const redArchMat = deepRedGlowMat.clone();
    redArchMat.side = THREE.DoubleSide;
    const archInnerGlow = new THREE.Mesh(
      new THREE.CylinderGeometry(
        archRadius + 0.008,
        archRadius + 0.008,
        0.022,
        16,
        1,
        true,
        0.46,
        2.22
      ),
      redArchMat
    );
    archInnerGlow.rotation.z = Math.PI / 2;
    archInnerGlow.position.x = -sideSign * (archWidth * 0.42);
    carrierGroup.add(archInnerGlow);

    carrierGroup.add(wheelGroup);
    if (pos.isFront) pivot.add(carrierGroup);

    // Tubular A-arm suspension links tucked cleanly inside monocoque/gearbox
    const innerWorldX = pos.isFront ? 0.15 : 0.10;
    const armOffsetX = -sideSign * (Math.abs(pos.x) - innerWorldX);
    const armLenX = Math.abs(pos.x) - innerWorldX - 0.11;
    const suspGroup = new THREE.Group();
    if (articulateSuspension) suspGroup.userData.isSuspArm = true;
    suspGroup.position.set(armOffsetX, 0, 0);

    const hubUpper = new THREE.Vector3(sideSign * armLenX, 0.072, 0);
    const hubLower = new THREE.Vector3(sideSign * armLenX, -0.092, 0);
    suspGroup.add(
      createTubeLink(new THREE.Vector3(0, 0.036, -0.19), hubUpper, 0.017, forgedCarbonMat),
      createTubeLink(new THREE.Vector3(0, 0.036, 0.19), hubUpper, 0.017, forgedCarbonMat),
      createTubeLink(new THREE.Vector3(0, -0.092, -0.18), hubLower, 0.019, forgedCarbonMat),
      createTubeLink(new THREE.Vector3(0, -0.092, 0.18), hubLower, 0.019, forgedCarbonMat)
    );
    if (articulateSuspension) {
      pivot.add(suspGroup);
      suspensionArms.push({ group: suspGroup, sideSign, isFront: pos.isFront });
    } else {
      suspGroup.position.set(sideSign * innerWorldX, pos.y, pos.z);
      group.add(suspGroup);
    }

    group.add(pivot);
    wheels.push(wheelGroup);
    if (pos.isFront) frontSteerPivots.push(carrierGroup);
    wheelPivots.push(pivot);
  });

  if (!isGhost) {
    addNoseAndSideSponsorDecals(group, _car, liveryOv ?? _car.livery, opts);
  }

  const { bodyPivot, groundOffset } = finalizeCarGroundContact(
    group,
    contactShadow,
    wheelPivots,
    tireMeshes,
    [
      frontWingGroup,
      rearLight,
      drsPivot,
      ...exhaustPlumeMeshes,
      hadesWheel.steeringWheelGroup,
      hadesHelmetGroup,
      ...(hadesMirrorLeft ? [hadesMirrorLeft] : []),
      ...(hadesMirrorRight ? [hadesMirrorRight] : []),
    ]
  );

  if (isGhost) {
    contactShadow.visible = false;
    const ghostBodyMat = new THREE.MeshStandardMaterial({
      color: 0x161922,
      emissive: new THREE.Color(0xff5a1f),
      emissiveIntensity: 0.42,
      metalness: 0.18,
      roughness: 0.45,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
    });
    const ghostEmberMat = new THREE.MeshBasicMaterial({
      color: 0xff6a1a,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
    });
    const glowMatSet = new Set<THREE.Material>([
      emberOrangeMat,
      deepRedGlowMat,
      rimGlowMat,
      darkFireCoreMat,
      darkFirePlumeMat,
    ]);
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj !== contactShadow) {
        obj.castShadow = false;
        obj.receiveShadow = false;
        const curMat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
        obj.material = glowMatSet.has(curMat) ? ghostEmberMat : ghostBodyMat;
      }
    });

    if (opts.ghostTrail) {
      const trailMat = new THREE.MeshBasicMaterial({
        color: 0xff5a1f,
        transparent: true,
        opacity: 0.2,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      [-0.52, 0.52].forEach((tx) => {
        const trailGeo = new THREE.PlaneGeometry(0.18, 2.2);
        trailGeo.rotateX(-Math.PI / 2);
        const trail = new THREE.Mesh(trailGeo, trailMat);
        trail.position.set(tx, 0.72, 3.25);
        bodyPivot.add(trail);
      });
    }
  }

  return {
    group,
    bodyPivot,
    wheels,
    frontSteerPivots,
    wheelPivots,
    wheelRadii: [0.36, 0.36, 0.38, 0.38],
    groundOffset,
    rearLight,
    frontWingGroup,
    drsFlap: drsPivot,
    suspensionArms,
    exhaustGlowMats: isGhost ? [] : exhaustGlowMats,
    exhaustPlumeMeshes: isGhost ? [] : exhaustPlumeMeshes,
    tyreCompoundRingMats: isGhost ? [] : [tyreCompoundRingMat],
    tireMats: isGhost ? [] : [tireMat],
    sidewallMats: isGhost ? [] : [sidewallMat],
    brakeGlowMats: isGhost ? [] : [brakeGlowMat],
    helmetGroup: hadesHelmetGroup,
    steeringWheelGroup: hadesWheel.steeringWheelGroup,
    wheelTurnPivot: hadesWheel.wheelTurnPivot,
    shiftLedMats: hadesWheel.shiftLedMats,
    wheelDashboard: hadesWheel.wheelDashboard,
    mirrorLeftMesh: hadesMirrorLeft,
    mirrorRightMesh: hadesMirrorRight,
  };
}

/**
 * Helper: builds a sculpted 3D folded paper-crane emblem for Scorpian NR20.
 */
function createCraneEmblem(mat: THREE.Material, scale = 1): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.OctahedronGeometry(0.055 * scale, 0), mat);
  body.scale.set(0.6, 0.45, 1.5);
  g.add(body);

  const wingGeo = new THREE.BufferGeometry();
  wingGeo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        0, 0, -0.04 * scale,
        -0.14 * scale, 0.048 * scale, 0.01 * scale,
        0, 0, 0.04 * scale,
        0, 0, -0.04 * scale,
        0, 0, 0.04 * scale,
        0.14 * scale, 0.048 * scale, 0.01 * scale,
      ],
      3
    )
  );
  wingGeo.computeVertexNormals();
  g.add(new THREE.Mesh(wingGeo, mat));
  return g;
}

/**
 * Builds NR's signature championship machine: Scorpian NR20
 * Pearl-white clearcoat pearlescent body, real gold-leaf trim, mirror-gold halo,
 * folded paper-crane wings & emblems, glowing gold floor edge strip & exhausts.
 */
function buildAuroraCar(car: FormulaCar, opts: CarBuildOptions = {}): FormulaCarRig {
  const castShadow = opts.castShadow ?? true;
  const quality = opts.quality ?? 'Medium';
  const anisotropy = opts.anisotropy ?? 4;
  const group = new THREE.Group();

  const carbonTex = getCarbonWeaveTexture(quality, anisotropy);
  const flakeNormal = quality === 'Low' ? null : getPaintFlakeNormalMap(quality, anisotropy);
  const tyreRubberTex = getTyreRubberTexture(quality, anisotropy);
  const compoundWord: TyreCompound = opts.tyreCompound ?? 'Soft';
  const compoundSpec = TYRE_COMPOUNDS[compoundWord] ?? TYRE_COMPOUNDS.Soft;
  const tyreNormal = getTyreTreadNormalMap(quality, anisotropy, compoundSpec.isWetTread);
  const sidewallTex = getTyreSidewallDecalTexture('#FFFFFF', compoundSpec.label, quality, anisotropy);

  // Pearl white clearcoat with subtle pearlescent iridescence
  const pearlWhiteMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#F5F2EA'),
    metalness: 0.24,
    roughness: 0.14,
    clearcoat: 1.0,
    clearcoatRoughness: 0.07,
    iridescence: 0.55,
    iridescenceIOR: 1.32,
    normalMap: flakeNormal,
    normalScale: new THREE.Vector2(0.05, 0.05),
  });
  applyMetallicFlakeShader(pearlWhiteMat, quality, 0.22);

  // Real gold-leaf metallic accent (#C9A227)
  const goldLeafMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#C9A227'),
    metalness: 0.96,
    roughness: 0.14,
    clearcoat: 0.85,
    clearcoatRoughness: 0.08,
  });

  // Satin dark carbon weave undertray & wings
  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x181b24,
    map: carbonTex,
    roughness: 0.44,
    metalness: 0.25,
  });

  const floorGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: new THREE.Color('#C9A227'),
    emissiveIntensity: 1.4,
    roughness: 0.25,
  });

  const exhaustGoldCoreMat = new THREE.MeshStandardMaterial({
    color: 0xfff8e1,
    emissive: new THREE.Color('#F59E0B'),
    emissiveIntensity: 2.0,
    roughness: 0.2,
  });

  const exhaustGoldPlumeMat = new THREE.MeshStandardMaterial({
    color: 0xfde68a,
    emissive: new THREE.Color('#C9A227'),
    emissiveIntensity: 1.8,
    transparent: true,
    opacity: 0.6,
    depthWrite: false,
  });

  const brakeGlowMat = new THREE.MeshStandardMaterial({
    color: 0x8f97a3,
    emissive: new THREE.Color(0xff5a14),
    emissiveIntensity: 0,
    metalness: 0.78,
    roughness: 0.3,
  });

  const caliperMat = new THREE.MeshStandardMaterial({
    color: 0xe10600,
    metalness: 0.48,
    roughness: 0.28,
  });

  const openGoldBarrelMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#C9A227'),
    metalness: 0.92,
    roughness: 0.16,
    clearcoat: 0.85,
    side: THREE.DoubleSide,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x202227,
    map: tyreRubberTex,
    normalMap: tyreNormal,
    normalScale: new THREE.Vector2(0.5, 0.5),
    roughness: 0.88,
    metalness: 0.02,
  });

  const sidewallMat = new THREE.MeshBasicMaterial({
    map: sidewallTex,
    transparent: true,
    depthWrite: false,
  });

  const tyreCompoundRingMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(compoundSpec.color),
    emissive: new THREE.Color(compoundSpec.color),
    emissiveIntensity: 0.28,
    roughness: 0.45,
  });

  const enableShadows = (mesh: THREE.Mesh) => {
    if (castShadow) mesh.castShadow = true;
  };

  // Ground contact shadow
  const wheelCoords = [
    { x: -0.94, z: -1.62, isFront: true },
    { x: 0.94, z: -1.62, isFront: true },
    { x: -0.98, z: 1.48, isFront: false },
    { x: 0.98, z: 1.48, isFront: false },
  ];
  const contactShadow = createCarContactShadow(2.8, 5.7, wheelCoords, 0.78);
  group.add(contactShadow);

  // Underfloor Sculpted Carbon Venturi Plank, Gold Wear Blocks, Gearbox & Enclosed Diffuser + Underglow
  const auroraFloorShape = new THREE.Shape();
  auroraFloorShape.moveTo(0, -1.16);
  auroraFloorShape.lineTo(0.32, -0.98);
  auroraFloorShape.lineTo(0.88, -0.52);
  auroraFloorShape.quadraticCurveTo(0.92, 0.25, 0.86, 1.08);
  auroraFloorShape.lineTo(0.58, 1.54);
  auroraFloorShape.lineTo(0.48, 2.04);
  auroraFloorShape.lineTo(-0.48, 2.04);
  auroraFloorShape.lineTo(-0.58, 1.54);
  auroraFloorShape.lineTo(-0.86, 1.08);
  auroraFloorShape.quadraticCurveTo(-0.92, 0.25, -0.88, -0.52);
  auroraFloorShape.lineTo(-0.32, -0.98);
  auroraFloorShape.closePath();

  const floorGeo = new THREE.ExtrudeGeometry(auroraFloorShape, {
    depth: 0.05,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.018,
    bevelSegments: 2,
  });
  floorGeo.rotateX(Math.PI / 2);
  const floor = new THREE.Mesh(floorGeo, carbonMat);
  floor.position.set(0, 0.14, 0);
  enableShadows(floor);
  group.add(floor);

  const skidPlank = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.014, 2.94), carbonMat);
  skidPlank.position.set(0, 0.068, 0.45);
  group.add(skidPlank);

  [-0.78, -0.05, 0.78, 1.54].forEach((zBlock) => {
    const wearBlock = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.016, 0.15), goldLeafMat);
    wearBlock.position.set(0, 0.065, zBlock);
    group.add(wearBlock);
  });

  const gearboxShell = new THREE.Mesh(
    createLoftedShell([
      { z: 1.24, yCenter: 0.30, halfW: 0.18, halfHTop: 0.14, halfHBot: 0.15, roundness: 0.65 },
      { z: 1.66, yCenter: 0.29, halfW: 0.16, halfHTop: 0.13, halfHBot: 0.14, roundness: 0.72 },
      { z: 2.08, yCenter: 0.29, halfW: 0.12, halfHTop: 0.10, halfHBot: 0.10, roundness: 0.82 },
    ], 12),
    carbonMat
  );
  enableShadows(gearboxShell);
  group.add(gearboxShell);

  const diffuserRoof = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.024, 0.66), carbonMat);
  diffuserRoof.position.set(0, 0.20, 1.88);
  diffuserRoof.rotation.x = -0.24;
  enableShadows(diffuserRoof);
  group.add(diffuserRoof);

  [-0.44, -0.26, -0.09, 0.09, 0.26, 0.44].forEach((xPos, idx) => {
    const fin = new THREE.Mesh(
      new THREE.BoxGeometry(0.022, 0.15, 0.60),
      idx === 0 || idx === 5 ? goldLeafMat : carbonMat
    );
    fin.position.set(xPos, 0.18, 1.88);
    fin.rotation.x = -0.24;
    group.add(fin);
  });

  const underGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.18, 2.95),
    new THREE.MeshBasicMaterial({
      color: 0xc9a227,
      transparent: true,
      opacity: 0.18,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  underGlow.rotation.x = -Math.PI / 2;
  underGlow.position.set(0, 0.088, 0.18);
  group.add(underGlow);

  [-0.86, 0.86].forEach((fx) => {
    const glowStrip = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.02, 1.48), floorGlowMat);
    glowStrip.position.set(fx, 0.145, 0.25);
    group.add(glowStrip);
  });

  // Sculpted Pearl-White Monocoque Chassis
  const bodyStations: LoftStation[] = [
    { z: -2.42, yCenter: 0.24, halfW: 0.14, halfHTop: 0.06, halfHBot: 0.04, roundness: 0.7 },
    { z: -1.7, yCenter: 0.34, halfW: 0.25, halfHTop: 0.12, halfHBot: 0.08, roundness: 0.65 },
    { z: -0.95, yCenter: 0.43, halfW: 0.34, halfHTop: 0.16, halfHBot: 0.12, roundness: 0.62 },
    { z: -0.3, yCenter: 0.48, halfW: 0.39, halfHTop: 0.19, halfHBot: 0.18, roundness: 0.64 },
    { z: 0.45, yCenter: 0.46, halfW: 0.37, halfHTop: 0.22, halfHBot: 0.18, roundness: 0.7 },
    { z: 1.28, yCenter: 0.41, halfW: 0.27, halfHTop: 0.17, halfHBot: 0.15, roundness: 0.78 },
    { z: 2.02, yCenter: 0.35, halfW: 0.15, halfHTop: 0.11, halfHBot: 0.1, roundness: 0.85 },
  ];
  const monocoque = new THREE.Mesh(createLoftedShell(bodyStations, 18), pearlWhiteMat);
  enableShadows(monocoque);
  group.add(monocoque);

  // Gold-Leaf Spine Ribbon & Nose Blade
  const goldNoseCurve = new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.31, -2.35),
      new THREE.Vector3(0, 0.45, -1.55),
      new THREE.Vector3(0, 0.6, -0.7),
    ]),
    16,
    0.015,
    6,
    false
  );
  group.add(new THREE.Mesh(goldNoseCurve, goldLeafMat));

  // Nose & Engine Cover Origami Crane Emblems
  const noseCrane = createCraneEmblem(goldLeafMat, 0.85);
  noseCrane.position.set(0, 0.46, -1.78);
  noseCrane.rotation.x = 0.14;
  group.add(noseCrane);

  // Sculpted Pearl-White Airbox & Shark Fin + Engine Cover Origami Crane Emblem
  const auroraAirbox = new THREE.Mesh(
    createLoftedShell([
      { z: 0.18, yCenter: 0.72, halfW: 0.12, halfHTop: 0.11, halfHBot: 0.09, roundness: 0.85 },
      { z: 0.55, yCenter: 0.74, halfW: 0.13, halfHTop: 0.12, halfHBot: 0.11, roundness: 0.88 },
      { z: 1.08, yCenter: 0.67, halfW: 0.09, halfHTop: 0.09, halfHBot: 0.10, roundness: 0.90 },
      { z: 1.65, yCenter: 0.52, halfW: 0.045, halfHTop: 0.06, halfHBot: 0.06, roundness: 0.95 },
    ], 12),
    pearlWhiteMat
  );
  enableShadows(auroraAirbox);
  group.add(auroraAirbox);

  const coverCrane = createCraneEmblem(goldLeafMat, 1.05);
  coverCrane.position.set(0, 0.865, 0.54);
  group.add(coverCrane);

  // Cockpit, Headrest, Steering Column & Butterfly OLED Wheel, NR Helmet, Taped Gold Crane, and Mirror-Gold Halo Arch
  const cockpitWell = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.16, 12), carbonMat);
  cockpitWell.scale.set(0.95, 1, 1.85);
  cockpitWell.position.set(0, 0.48, -0.06);
  group.add(cockpitWell);

  const headrest = new THREE.Mesh(
    new THREE.CylinderGeometry(0.235, 0.245, 0.075, 14, 1, false, -1.65, 3.3),
    carbonMat
  );
  headrest.position.set(0, 0.615, 0.08);
  group.add(headrest);

  const driverShoulders = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.24), pearlWhiteMat);
  driverShoulders.position.set(0, 0.53, 0.03);
  group.add(driverShoulders);

  const driverNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.085, 0.10, 10), carbonMat);
  driverNeck.position.set(0, 0.585, 0.02);
  group.add(driverNeck);

  const steerColumn = createTubeLink(
    new THREE.Vector3(0, 0.54, -0.50),
    new THREE.Vector3(0, 0.635, -0.34),
    0.017,
    carbonMat
  );
  group.add(steerColumn);

  const wheelOffsetAurora: [number, number, number] = car.design.cockpit?.wheelOffset ?? [0, 0.64, -0.34];
  const auroraWheel = createDetailedCockpitWheel(
    wheelOffsetAurora,
    '#C9A227',
    '#F5F2EA',
    carbonMat,
    quality,
    anisotropy,
    Boolean(opts.liveWheelDashboard)
  );
  group.add(auroraWheel.steeringWheelGroup);

  const auroraHelmetGroup = new THREE.Group();
  auroraHelmetGroup.userData.noMerge = true;
  const helmetMat = new THREE.MeshPhysicalMaterial({
    color: opts.helmetColorOverride ? new THREE.Color(opts.helmetColorOverride) : new THREE.Color('#F5F2EA'),
    metalness: 0.4,
    roughness: 0.18,
    clearcoat: 0.95,
  });
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.155, 16, 12), helmetMat);
  helmet.scale.set(0.95, 1.0, 1.12);
  helmet.position.set(0, 0.65, 0.02);
  auroraHelmetGroup.add(helmet);

  const helmetGoldCrest = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.018, 0.18), goldLeafMat);
  helmetGoldCrest.position.set(0, 0.79, 0.02);
  auroraHelmetGroup.add(helmetGoldCrest);

  const visor = new THREE.Mesh(
    new THREE.CylinderGeometry(0.159, 0.159, 0.065, 14, 1, false, -0.85, 1.7),
    new THREE.MeshPhysicalMaterial({ color: 0x161b26, metalness: 0.92, roughness: 0.06, clearcoat: 1 })
  );
  visor.rotation.y = Math.PI;
  visor.position.set(0, 0.66, 0.0);
  auroraHelmetGroup.add(visor);
  group.add(auroraHelmetGroup);

  addCockpitOrigamiCrane(group, 'gold');

  // Mirror-Gold Halo Arch
  const haloCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.24, 0.64, 0.14),
    new THREE.Vector3(-0.23, 0.84, -0.12),
    new THREE.Vector3(0, 0.86, -0.35),
    new THREE.Vector3(0.23, 0.84, -0.12),
    new THREE.Vector3(0.24, 0.64, 0.14),
  ]);
  const haloArch = new THREE.Mesh(new THREE.TubeGeometry(haloCurve, 20, 0.025, 8, false), goldLeafMat);
  group.add(haloArch);
  group.add(createTubeLink(new THREE.Vector3(0, 0.86, -0.35), new THREE.Vector3(0, 0.6, -0.54), 0.021, goldLeafMat));

  // Swept Sidepods + Gold-Leaf Contour Lines
  let auroraMirrorLeft: THREE.Mesh | undefined;
  let auroraMirrorRight: THREE.Mesh | undefined;
  [-1, 1].forEach((side) => {
    const podStations: LoftStation[] = [
      { z: -0.7, yCenter: 0.4, halfW: 0.24, halfHTop: 0.14, halfHBot: 0.09, roundness: 0.55 },
      { z: -0.22, yCenter: 0.39, halfW: 0.35, halfHTop: 0.18, halfHBot: 0.15, roundness: 0.56 },
      { z: 0.45, yCenter: 0.36, halfW: 0.32, halfHTop: 0.16, halfHBot: 0.14, roundness: 0.62 },
      { z: 1.15, yCenter: 0.31, halfW: 0.22, halfHTop: 0.12, halfHBot: 0.11, roundness: 0.72 },
      { z: 1.72, yCenter: 0.27, halfW: 0.1, halfHTop: 0.08, halfHBot: 0.07, roundness: 0.85 },
    ];
    const pod = new THREE.Mesh(createLoftedShell(podStations, 12), pearlWhiteMat);
    pod.position.x = side * 0.57;
    group.add(pod);

    const podGoldCurve = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.74, 0.48, -0.58),
        new THREE.Vector3(side * 0.87, 0.46, 0.06),
        new THREE.Vector3(side * 0.76, 0.39, 0.88),
        new THREE.Vector3(side * 0.59, 0.3, 1.56),
      ]),
      18,
      0.015,
      6,
      false
    );
    group.add(new THREE.Mesh(podGoldCurve, goldLeafMat));

    const stalk = createTubeLink(
      new THREE.Vector3(side * 0.33, 0.58, -0.45),
      new THREE.Vector3(side * 0.5, 0.64, -0.48),
      0.012,
      carbonMat
    );
    const mirrorHousing = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.06, 0.095), goldLeafMat);
    mirrorHousing.position.set(side * 0.54, 0.65, -0.48);
    mirrorHousing.rotation.y = side * 0.25;
    const mirrorLens = new THREE.Mesh(createFlippedMirrorPlaneGeo(0.105, 0.04), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.95, roughness: 0.05 }));
    mirrorLens.position.set(side * 0.53, 0.65, -0.43);
    mirrorLens.rotation.y = side * 0.25;
    if (side < 0) auroraMirrorLeft = mirrorLens;
    else auroraMirrorRight = mirrorLens;
    group.add(stalk, mirrorHousing, mirrorLens);
  });

  // Origami Crane-Wing Swept Multi-Element Front Wing + Nose Pylons
  const frontWingGroup = new THREE.Group();
  const fwSpan = 1.02;
  [-1, 1].forEach((side) => {
    const fwPylon = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.095, 0.30), carbonMat);
    fwPylon.position.set(side * 0.095, 0.195, -2.26);
    enableShadows(fwPylon);
    frontWingGroup.add(fwPylon);
  });

  const fwShape = new THREE.Shape();
  fwShape.moveTo(-fwSpan, 0.16);
  fwShape.lineTo(0, 0);
  fwShape.lineTo(fwSpan, 0.16);
  fwShape.lineTo(fwSpan, 0.46);
  fwShape.quadraticCurveTo(fwSpan * 0.45, 0.34, 0, 0.38);
  fwShape.quadraticCurveTo(-fwSpan * 0.45, 0.34, -fwSpan, 0.46);
  fwShape.closePath();
  const fwGeo = new THREE.ExtrudeGeometry(fwShape, {
    depth: 0.032,
    bevelEnabled: true,
    bevelSize: 0.008,
    bevelThickness: 0.008,
    bevelSegments: 2,
  });
  fwGeo.rotateX(Math.PI / 2);
  const fwMain = new THREE.Mesh(fwGeo, pearlWhiteMat);
  fwMain.position.set(0, 0.16, -2.66);
  enableShadows(fwMain);
  frontWingGroup.add(fwMain);

  [-1, 1].forEach((side) => {
    const flapLen = fwSpan - 0.08;
    const flap2 = new THREE.Mesh(new THREE.BoxGeometry(flapLen, 0.024, 0.15), goldLeafMat);
    flap2.position.set(side * (0.08 + flapLen * 0.5), 0.17, -2.30);
    flap2.rotation.x = 0.22;
    flap2.rotation.y = side * -0.11;
    enableShadows(flap2);
    frontWingGroup.add(flap2);

    [0.42, 0.72].forEach((sFrac) => {
      const slotTab = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.036, 0.22), carbonMat);
      slotTab.position.set(side * (fwSpan * sFrac), 0.162, -2.32);
      frontWingGroup.add(slotTab);
    });

    // Folded paper-crane wing endplate silhouette (faceted origami wing tips)
    const wingShape = new THREE.Shape();
    wingShape.moveTo(0, 0);
    wingShape.lineTo(0.46, 0.02);
    wingShape.lineTo(0.28, 0.34);
    wingShape.lineTo(0.06, 0.22);
    wingShape.closePath();
    const epGeo = new THREE.ExtrudeGeometry(wingShape, { depth: 0.025, bevelEnabled: false });
    epGeo.rotateY(-Math.PI / 2);
    const craneEp = new THREE.Mesh(epGeo, goldLeafMat);
    craneEp.position.set(side * fwSpan, 0.135, -2.52);
    craneEp.rotation.z = side * -0.18;
    enableShadows(craneEp);
    frontWingGroup.add(craneEp);
  });
  group.add(frontWingGroup);

  // Sculpted Bi-Plane Gold-Trimmed Rear Wing, Twin Swan-Neck Pylons, Beam Wing & Articulated DRS Flap
  const rwSpan = 1.24;
  [-1, 1].forEach((side) => {
    const pylon = createTubeLink(
      new THREE.Vector3(side * 0.15, 0.44, 1.78),
      new THREE.Vector3(side * 0.17, 0.90, 2.24),
      0.024,
      carbonMat
    );
    group.add(pylon);
  });

  const beamWing = new THREE.Mesh(new THREE.BoxGeometry(rwSpan + 0.02, 0.032, 0.22), carbonMat);
  beamWing.position.set(0, 0.48, 2.16);
  beamWing.rotation.x = 0.18;
  enableShadows(beamWing);
  group.add(beamWing);

  const rwMain = new THREE.Mesh(new THREE.BoxGeometry(rwSpan, 0.04, 0.30), carbonMat);
  rwMain.position.set(0, 0.86, 2.24);
  rwMain.rotation.x = 0.16;
  enableShadows(rwMain);
  group.add(rwMain);

  const drsPod = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.065, 0.18), carbonMat);
  drsPod.position.set(0, 0.92, 2.30);
  group.add(drsPod);

  const drsPivot = new THREE.Group();
  drsPivot.position.set(0, 0.98, 2.40);
  const rwTop = new THREE.Mesh(new THREE.BoxGeometry(rwSpan - 0.04, 0.034, 0.22), pearlWhiteMat);
  rwTop.position.set(0, 0, -0.08);
  rwTop.rotation.x = 0.28;
  enableShadows(rwTop);
  drsPivot.add(rwTop);

  // Gold Crane Silhouette embedded on top of articulated DRS upper plane
  const rearCrane = createCraneEmblem(goldLeafMat, 1.45);
  rearCrane.position.set(0, 0.03, -0.06);
  rearCrane.rotation.x = 0.18;
  drsPivot.add(rearCrane);
  group.add(drsPivot);

  [-1, 1].forEach((side) => {
    const ep = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.62, 0.42), goldLeafMat);
    ep.position.set(side * (rwSpan / 2), 0.72, 2.26);
    enableShadows(ep);
    group.add(ep);
  });

  // Warm Gold Exhausts & Tail Light
  const exhaustGlowMats: THREE.MeshStandardMaterial[] = [exhaustGoldCoreMat, exhaustGoldPlumeMat];
  const exhaustPlumeMeshes: THREE.Mesh[] = [];
  [-0.08, 0.08].forEach((ex) => {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.048, 0.32, 10), carbonMat);
    pipe.rotation.x = Math.PI / 2 - 0.1;
    pipe.position.set(ex, 0.38, 2.08);
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.032, 0.05, 10), exhaustGoldCoreMat);
    core.rotation.x = Math.PI / 2 - 0.1;
    core.position.set(ex, 0.39, 2.23);
    const plumeGeo = new THREE.ConeGeometry(0.03, 0.24, 10);
    plumeGeo.rotateX(Math.PI / 2);
    plumeGeo.translate(0, 0, 0.12);
    const plume = new THREE.Mesh(plumeGeo, exhaustGoldPlumeMat);
    plume.position.set(ex, 0.392, 2.25);
    plume.scale.set(0.85, 0.85, 0.45);
    exhaustPlumeMeshes.push(plume);
    group.add(pipe, core, plume);
  });

  const rearLight = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.07, 0.05), goldLeafMat);
  rearLight.position.set(0, 0.27, 2.22);
  group.add(rearLight);

  // Gold-Rim Open Wheels, White Lettering Sidewalls, Visible Brake Discs/Calipers, Gold-Accented Arches & Articulated Wishbones
  const wheels: THREE.Group[] = [];
  const frontSteerPivots: THREE.Group[] = [];
  const wheelPivots: THREE.Group[] = [];
  const tireMeshes: THREE.Mesh[] = [];
  const suspensionArms: Array<{ group: THREE.Group; sideSign: number; isFront: boolean }> = [];
  const frontTireGeo = createTireGeometry(0.36, 0.34, true);
  const rearTireGeo = createTireGeometry(0.38, 0.44, false);
  const frontBarrelGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.28, 16, 1, true);
  frontBarrelGeo.rotateZ(Math.PI / 2);
  const rearBarrelGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.35, 16, 1, true);
  rearBarrelGeo.rotateZ(Math.PI / 2);
  const compoundRingGeo = new THREE.TorusGeometry(0.268, 0.016, 6, 24);
  compoundRingGeo.rotateY(Math.PI / 2);
  const isHeroCar = Boolean(opts.driverLabel || castShadow || quality === 'High' || quality === 'Ultra');
  const articulateSuspension = Boolean(opts.driverLabel || castShadow);

  [
    { x: -0.94, y: 0.36, z: -1.62, isFront: true },
    { x: 0.94, y: 0.36, z: -1.62, isFront: true },
    { x: -0.98, y: 0.38, z: 1.48, isFront: false },
    { x: 0.98, y: 0.38, z: 1.48, isFront: false },
  ].forEach((pos) => {
    const pivot = new THREE.Group();
    pivot.position.set(pos.x, pos.y, pos.z);
    pivot.userData.baseWheelY = pos.y;
    const sideSign = Math.sign(pos.x);

    const carrierGroup = pos.isFront ? new THREE.Group() : pivot;
    if (pos.isFront) {
      carrierGroup.userData.isSteerKnuckle = true;
    }

    if (isHeroCar || pos.isFront) {
      const brakeScoop = new THREE.Mesh(
        new THREE.CylinderGeometry(0.185, 0.195, 0.04, 14),
        carbonMat
      );
      brakeScoop.rotation.z = Math.PI / 2;
      brakeScoop.position.x = -sideSign * (pos.isFront ? 0.095 : 0.12);
      carrierGroup.add(brakeScoop);
    }

    const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.115, 0.085), caliperMat);
    caliper.position.set(sideSign * (pos.isFront ? 0.105 : 0.132), 0.068, -0.105);
    caliper.rotation.x = 0.55;
    carrierGroup.add(caliper);

    const wheelGroup = new THREE.Group();
    wheelGroup.userData.isWheelSpinGroup = true;
    const tire = new THREE.Mesh(pos.isFront ? frontTireGeo : rearTireGeo, tireMat);
    enableShadows(tire);
    tireMeshes.push(tire);
    wheelGroup.add(tire);

    const barrel = new THREE.Mesh(pos.isFront ? frontBarrelGeo : rearBarrelGeo, openGoldBarrelMat);
    wheelGroup.add(barrel);

    for (let sp = 0; sp < 5; sp++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.39, 0.022), goldLeafMat);
      spoke.rotation.x = (sp * Math.PI) / 5;
      spoke.position.x = sideSign * (pos.isFront ? 0.140 : 0.175);
      wheelGroup.add(spoke);
    }

    if (quality !== 'Low') {
      const nut = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.39, 8), goldLeafMat);
      nut.rotation.z = Math.PI / 2;
      wheelGroup.add(nut);
    }

    const compoundRing = new THREE.Mesh(compoundRingGeo, tyreCompoundRingMat);
    compoundRing.position.x = sideSign * (pos.isFront ? 0.16 : 0.205);
    wheelGroup.add(compoundRing);

    addWheelBrakeAndSidewall(wheelGroup, sideSign, pos.isFront, brakeGlowMat, sidewallMat, quality, isHeroCar);

    // Gold-leaf trimmed sculpted aero fender arch (open-ended top crown arch so wheels & calipers stay visible)
    const archR = pos.isFront ? 0.415 : 0.435;
    const archW = pos.isFront ? 0.34 : 0.44;
    const auroraArchMat = pearlWhiteMat.clone();
    auroraArchMat.side = THREE.DoubleSide;
    const arch = new THREE.Mesh(
      new THREE.CylinderGeometry(archR, archR, archW, 16, 1, true, 0.42, 2.30),
      auroraArchMat
    );
    arch.rotation.z = Math.PI / 2;
    enableShadows(arch);
    carrierGroup.add(arch);

    const auroraTrimMat = goldLeafMat.clone();
    auroraTrimMat.side = THREE.DoubleSide;
    const archGoldTrim = new THREE.Mesh(
      new THREE.CylinderGeometry(archR + 0.008, archR + 0.008, 0.024, 16, 1, true, 0.42, 2.30),
      auroraTrimMat
    );
    archGoldTrim.rotation.z = Math.PI / 2;
    archGoldTrim.position.x = sideSign * (archW * 0.43);
    carrierGroup.add(archGoldTrim);

    carrierGroup.add(wheelGroup);
    if (pos.isFront) pivot.add(carrierGroup);

    const innerWorldX = pos.isFront ? 0.15 : 0.10;
    const armOffsetX = -sideSign * (Math.abs(pos.x) - innerWorldX);
    const armLenX = Math.abs(pos.x) - innerWorldX - 0.11;
    const suspGroup = new THREE.Group();
    if (articulateSuspension) suspGroup.userData.isSuspArm = true;
    suspGroup.position.set(armOffsetX, 0, 0);

    const hubUpper = new THREE.Vector3(sideSign * armLenX, 0.072, 0);
    const hubLower = new THREE.Vector3(sideSign * armLenX, -0.092, 0);
    suspGroup.add(
      createTubeLink(new THREE.Vector3(0, 0.036, -0.19), hubUpper, 0.017, carbonMat),
      createTubeLink(new THREE.Vector3(0, 0.036, 0.19), hubUpper, 0.017, carbonMat),
      createTubeLink(new THREE.Vector3(0, -0.092, -0.18), hubLower, 0.019, carbonMat),
      createTubeLink(new THREE.Vector3(0, -0.092, 0.18), hubLower, 0.019, carbonMat)
    );
    if (articulateSuspension) {
      pivot.add(suspGroup);
      suspensionArms.push({ group: suspGroup, sideSign, isFront: pos.isFront });
    } else {
      suspGroup.position.set(sideSign * innerWorldX, pos.y, pos.z);
      group.add(suspGroup);
    }

    group.add(pivot);
    wheels.push(wheelGroup);
    if (pos.isFront) frontSteerPivots.push(carrierGroup);
    wheelPivots.push(pivot);
  });

  addNoseAndSideSponsorDecals(group, car, car.livery, {
    ...opts,
    driverLabel: 'NR',
    carNumberOverride: 27,
  });

  const { bodyPivot, groundOffset } = finalizeCarGroundContact(
    group,
    contactShadow,
    wheelPivots,
    tireMeshes,
    [
      frontWingGroup,
      rearLight,
      drsPivot,
      ...exhaustPlumeMeshes,
      auroraWheel.steeringWheelGroup,
      auroraHelmetGroup,
      ...(auroraMirrorLeft ? [auroraMirrorLeft] : []),
      ...(auroraMirrorRight ? [auroraMirrorRight] : []),
    ]
  );

  return {
    group,
    bodyPivot,
    wheels,
    frontSteerPivots,
    wheelPivots,
    wheelRadii: [0.36, 0.36, 0.38, 0.38],
    groundOffset,
    rearLight,
    frontWingGroup,
    drsFlap: drsPivot,
    suspensionArms,
    exhaustGlowMats,
    exhaustPlumeMeshes,
    floorGlowMats: [floorGlowMat],
    tyreCompoundRingMats: [tyreCompoundRingMat],
    tireMats: [tireMat],
    sidewallMats: [sidewallMat],
    brakeGlowMats: [brakeGlowMat],
    helmetGroup: auroraHelmetGroup,
    steeringWheelGroup: auroraWheel.steeringWheelGroup,
    wheelTurnPivot: auroraWheel.wheelTurnPivot,
    shiftLedMats: auroraWheel.shiftLedMats,
    wheelDashboard: auroraWheel.wheelDashboard,
    mirrorLeftMesh: auroraMirrorLeft,
    mirrorRightMesh: auroraMirrorRight,
  };
}
