import * as THREE from 'three';
import { CircuitTrack, GraphicsQuality, LegacyWeatherFlag, TimeOfDay } from '../types/game';
import { buildSpatialChunkedGroup, SpatialChunkHandle, SpatialMeshPiece } from './meshBatcher';
import {
  getCatchFenceTexture,
  getGravelTextures,
  getNightWindowTowerTexture,
  getSpectatorAtlasTexture,
  getSponsorBannerTexture,
  getTyreWallTexture,
  getVegetationBillboardTexture,
} from './proceduralTextures';
import {
  applyParallaxOcclusionShader,
  applyUltraAntiTileShader,
  bindUltraPbrKtx2,
  getUltraPbrSet,
  loadHeightKtx2,
  loadMonzaSceneryModel,
  MonzaSceneryModelId,
} from './ultraAssets';
import {
  createArticulatedSpectatorGeometry,
  createBucketSeatGeometry,
  MONZA_GRANDSTAND_SPECS,
} from './monzaComplex';
import { buildWorldSurroundings } from './worldSurroundings';
import { MONZA_OSM_WORLD } from '../data/monzaOsmWorld';
import {
  BuildingPlacement,
  SpatialInstancedCuller,
  TreePlacement,
  TreeSpecies,
  buildInstancedBuildings,
  buildInstancedTrees,
  createSeededRng,
  getTargetTreeCountForQuality,
} from './instancedScenery';

export interface TrackEnvironmentController {
  standPositions: THREE.Vector3[];
  gravelSampleMask: Uint8Array;
  puddleZones: Array<{ x: number; z: number; rx: number; rz: number }>;
  materialCount: number;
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
  dispose: () => void;
}

function createMergedSpectatorGeometry(): THREE.BufferGeometry {
  // Combined low-poly torso + head geometry (~32 triangles total per spectator, 1 draw call)
  const torso = new THREE.BoxGeometry(0.54, 0.84, 0.36);
  torso.translate(0, 0.42, 0);
  const head = new THREE.BoxGeometry(0.32, 0.32, 0.32);
  head.translate(0, 1.04, 0);

  const nonIdxTorso = torso.index ? torso.toNonIndexed() : torso;
  const nonIdxHead = head.index ? head.toNonIndexed() : head;
  torso.dispose();
  head.dispose();

  const p1 = nonIdxTorso.getAttribute('position') as THREE.BufferAttribute;
  const n1 = nonIdxTorso.getAttribute('normal') as THREE.BufferAttribute;
  const u1 = nonIdxTorso.getAttribute('uv') as THREE.BufferAttribute;

  const p2 = nonIdxHead.getAttribute('position') as THREE.BufferAttribute;
  const n2 = nonIdxHead.getAttribute('normal') as THREE.BufferAttribute;
  const u2 = nonIdxHead.getAttribute('uv') as THREE.BufferAttribute;

  const totalVerts = p1.count + p2.count;
  const posArr = new Float32Array(totalVerts * 3);
  const nrmArr = new Float32Array(totalVerts * 3);
  const uvArr = new Float32Array(totalVerts * 2);

  posArr.set(p1.array as Float32Array, 0);
  posArr.set(p2.array as Float32Array, p1.count * 3);
  nrmArr.set(n1.array as Float32Array, 0);
  nrmArr.set(n2.array as Float32Array, p1.count * 3);
  uvArr.set(u1.array as Float32Array, 0);
  uvArr.set(u2.array as Float32Array, p1.count * 2);

  nonIdxTorso.dispose();
  nonIdxHead.dispose();

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(nrmArr, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  return merged;
}

function createBigScreenCanvas(): {
  canvas: HTMLCanvasElement | null;
  ctx: CanvasRenderingContext2D | null;
  tex: THREE.Texture;
} {
  if (typeof document === 'undefined') {
    const dt = new THREE.DataTexture(new Uint8Array([15, 23, 42, 255]), 1, 1);
    dt.needsUpdate = true;
    return { canvas: null, ctx: null, tex: dt };
  }
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, 256, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return { canvas, ctx, tex };
}

export function buildTrackEnvironment(params: {
  group: THREE.Group;
  track: CircuitTrack;
  samples: THREE.Vector3[];
  tangents: THREE.Vector3[];
  normals: THREE.Vector3[];
  binormals: THREE.Vector3[];
  arcLengths: number[];
  totalLength: number;
  halfWidth: number;
  groundY: number;
  getTerrainY?: (x: number, z: number) => number;
  maxRadius: number;
  trackCenterX: number;
  trackCenterZ: number;
  timeOfDay: TimeOfDay;
  weather: LegacyWeatherFlag;
  quality: GraphicsQuality;
  anisotropy: number;
  isClearOfTrack: (x: number, z: number, minDist: number) => boolean;
  exclusionZones?: Array<{ x: number; z: number; radius: number }>;
}): TrackEnvironmentController {
  const {
    group,
    track,
    samples,
    tangents,
    normals,
    binormals,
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
    exclusionZones,
  } = params;

  const terrainY = (x: number, z: number): number => (getTerrainY ? getTerrainY(x, z) : groundY);

  const isLow = quality === 'Low';
  const isHigh = quality === 'High' || quality === 'Ultra';
  const isMonza = track.id === 'himalayan-ridge';
  const sampleCount = samples.length;
  const up = new THREE.Vector3(0, 1, 0);
  const dummy = new THREE.Object3D();
  const colorObj = new THREE.Color();
  const localTextures: THREE.Texture[] = [];
  const animatedShaderUniforms: Array<{
    uTime: { value: number };
    uExcite: { value: number };
    uWavePhase: { value: number };
    uPlayerPos: { value: THREE.Vector3 };
  }> = [];
  const staticChunkPieces: SpatialMeshPiece[] = [];
  const _pieceMatrix = new THREE.Matrix4();
  const _pieceQuat = new THREE.Quaternion();
  const _pieceScale = new THREE.Vector3();
  const _piecePos = new THREE.Vector3();
  const _eulerTmp = new THREE.Euler();
  const pushPiece = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
    sx = 1,
    sy = 1,
    sz = 1
  ) => {
    _piecePos.set(x, y, z);
    _eulerTmp.set(rx, ry, rz);
    _pieceQuat.setFromEuler(_eulerTmp);
    _pieceScale.set(sx, sy, sz);
    _pieceMatrix.compose(_piecePos, _pieceQuat, _pieceScale);
    staticChunkPieces.push({
      geometry,
      material,
      matrix: _pieceMatrix.clone(),
      center: _piecePos.clone(),
    });
  };
  let materialCount = 0;
  const culler = new SpatialInstancedCuller(920);
  const windUniform = { value: 0 };
  const instancedDisposables: Array<{ geometry: THREE.BufferGeometry; material: THREE.Material }> = [];

  // Track which outer segments sit on heavy corner exits -> Gravel Traps (grip 0.4, heavy drag)
  const gravelSampleMask = new Uint8Array(sampleCount);
  const turnSpan = Math.max(4, Math.round((28 / totalLength) * sampleCount));
  for (let i = 0; i < sampleCount; i++) {
    const prevT = tangents[(i - turnSpan + sampleCount) % sampleCount];
    const nextT = tangents[(i + turnSpan) % sampleCount];
    const crossY = prevT.x * nextT.z - prevT.z * nextT.x;
    if (Math.abs(crossY) > 0.22) {
      gravelSampleMask[i] = crossY > 0 ? 1 : 2; // 1 = outside +right, 2 = outside -left
    }
  }

  // Gravel trap contoured beds hugging corner exits using coarse pebble normal/roughness/AO maps (zero curve overhang)
  const gravelTextures = getGravelTextures(track.biome, quality, anisotropy);
  gravelTextures.map.repeat.set(2, 4);
  gravelTextures.normalMap.repeat.set(2, 4);
  const usePbrGravel = !isLow;
  const gravelTier: 'high' | 'med' = isHigh ? 'high' : 'med';
  const ultraGravelPbr = usePbrGravel ? getUltraPbrSet('Gravel021', 2.4, 4.8, anisotropy, gravelTier) : null;
  const gravelMat = new THREE.MeshStandardMaterial({
    map: ultraGravelPbr ? ultraGravelPbr.map : gravelTextures.map,
    normalMap: ultraGravelPbr ? ultraGravelPbr.normalMap : gravelTextures.normalMap,
    normalScale: new THREE.Vector2(usePbrGravel ? 1.28 : 1.15, usePbrGravel ? 1.28 : 1.15),
    roughnessMap: ultraGravelPbr ? ultraGravelPbr.roughnessMap : null,
    roughness: weather === 'wet' && usePbrGravel ? 0.68 : 0.96,
    metalness: 0.0,
    envMapIntensity: usePbrGravel ? 0.22 : 0.18,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  if (usePbrGravel && ultraGravelPbr) {
    bindUltraPbrKtx2(gravelMat, ultraGravelPbr, { aoIntensity: 0.7 });
    applyUltraAntiTileShader(gravelMat, { macroVariation: 0.14, secondaryScale: 0.47 });
    applyParallaxOcclusionShader(
      gravelMat,
      loadHeightKtx2('Gravel021', gravelTier, 2.4, 4.8, anisotropy),
      gravelTier === 'high'
        ? { steps: 10, scale: 0.032, fadeStart: 16, fadeEnd: 36 }
        : { steps: 4, scale: 0.022, fadeStart: 10, fadeEnd: 24 }
    );
  }
  materialCount++;

  // Build contoured curved BufferGeometry ribbon runs per contiguous corner gravel trap
  const buildContouredGravelBeds = () => {
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const pInner = new THREE.Vector3();
    const pOuter = new THREE.Vector3();
    const step = Math.max(1, isLow ? 2 : 1);

    [1, 2].forEach((targetMask) => {
      let i = 0;
      while (i < sampleCount) {
        if (gravelSampleMask[i] !== targetMask) {
          i += step;
          continue;
        }
        const runIndices: number[] = [];
        while (i < sampleCount && gravelSampleMask[i] === targetMask) {
          runIndices.push(i);
          i += step;
        }
        if (runIndices.length < 2) continue;
        const side = targetMask === 1 ? 1 : -1;
        const baseVert = positions.length / 3;
        for (let r = 0; r < runIndices.length; r++) {
          const sIdx = runIndices[r];
          const p = samples[sIdx];
          const n = normals[sIdx];
          const b = binormals[sIdx];
          pInner.copy(p).addScaledVector(b, side * (halfWidth + 1.16)).addScaledVector(n, 0.018);
          pOuter.copy(p).addScaledVector(b, side * (halfWidth + 4.30)).addScaledVector(n, -0.02);
          positions.push(pInner.x, pInner.y, pInner.z, pOuter.x, pOuter.y, pOuter.z);
          uvs.push(0, r * 0.45, 1, r * 0.45);
        }
        for (let r = 0; r < runIndices.length - 1; r++) {
          const a = baseVert + r * 2;
          const b = a + 1;
          const c = a + 2;
          const d = a + 3;
          if (side < 0) {
            indices.push(a, c, b, b, c, d);
          } else {
            indices.push(a, b, c, b, d, c);
          }
        }
      }
    });

    if (indices.length === 0) return;
    const gGeo = new THREE.BufferGeometry();
    gGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    gGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    gGeo.setIndex(indices);
    gGeo.computeVertexNormals();
    const gravelMesh = new THREE.Mesh(gGeo, gravelMat);
    group.add(gravelMesh);
  };
  buildContouredGravelBeds();

  const gravelTrapSpots: Array<{ pos: THREE.Vector3; yaw: number; side: number }> = [];
  const gStep = Math.max(5, Math.round((12 / totalLength) * sampleCount));
  for (let i = 0; i < sampleCount; i += gStep) {
    const mask = gravelSampleMask[i];
    if (!mask) continue;
    const side = mask === 1 ? 1 : -1;
    const p = samples[i];
    const r = binormals[i];
    const t = tangents[i];
    gravelTrapSpots.push({
      pos: p.clone().addScaledVector(r, side * (halfWidth + 2.9)),
      yaw: Math.atan2(t.x, t.z),
      side,
    });
  }

  // Wet-weather reflective water-streak puddles (High quality only; high env reflection for sky & floodlights)
  const puddleZones: Array<{ x: number; z: number; rx: number; rz: number }> = [];
  if (weather === 'wet' && isHigh) {
    const puddleMat = new THREE.MeshStandardMaterial({
      color: 0x16202c,
      roughness: 0.03,
      metalness: 0.88,
      envMapIntensity: 1.2,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    materialCount++;
    const pGeo = new THREE.CircleGeometry(1, 18);
    pGeo.rotateX(-Math.PI / 2);
    const pSpots: THREE.Vector3[] = [];
    const pYaws: number[] = [];
    const stride = Math.max(16, Math.floor(sampleCount / 22));
    for (let i = Math.floor(stride * 0.5); i < sampleCount; i += stride) {
      if (gravelSampleMask[i] !== 0) continue; // Keep puddles off corner kerbs/marks
      const lat = ((i % 3) - 1) * halfWidth * 0.34;
      const pos = samples[i].clone().addScaledVector(binormals[i], lat);
      pSpots.push(pos);
      pYaws.push(Math.atan2(tangents[i].x, tangents[i].z));
      puddleZones.push({ x: pos.x, z: pos.z, rx: 3.6, rz: 9.2 });
    }
    if (pSpots.length > 0) {
      const puddles = new THREE.InstancedMesh(pGeo, puddleMat, pSpots.length);
      pSpots.forEach((pt, idx) => {
        dummy.position.set(pt.x, pt.y + 0.035, pt.z);
        dummy.rotation.set(0, pYaws[idx], 0);
        dummy.scale.set(2.9 + (idx % 2) * 0.8, 1, 7.6 + (idx % 3) * 1.4);
        dummy.updateMatrix();
        puddles.setMatrixAt(idx, dummy.matrix);
      });
      puddles.instanceMatrix.needsUpdate = true;
      group.add(puddles);
    }
  }

  // Banded Red/White Safety Tyre Walls + Rubber Tyre Stacks flush against outside corner barriers
  const tyreWallTex = getTyreWallTexture(quality, anisotropy);
  const tyreWallMat = new THREE.MeshStandardMaterial({
    map: tyreWallTex,
    roughness: 0.85,
    metalness: 0.05,
  });
  materialCount++;
  const tyreStackGeo = new THREE.CylinderGeometry(0.46, 0.46, 1.05, 10);
  if (gravelTrapSpots.length > 0) {
    const stackCount = Math.min(gravelTrapSpots.length * 2, isLow ? 36 : isHigh ? 150 : 88);
    const stacks = new THREE.InstancedMesh(tyreStackGeo, tyreWallMat, stackCount);
    const beltMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.52, metalness: 0.05 });
    const belts = !isLow ? new THREE.InstancedMesh(new THREE.BoxGeometry(0.32, 0.92, 2.2), beltMat, stackCount) : null;
    if (belts) materialCount++;

    for (let i = 0; i < stackCount; i++) {
      const gs = gravelTrapSpots[Math.floor((i / stackCount) * gravelTrapSpots.length)];
      const side = gs.side;
      const offsetOut = 1.48;
      const fwd = Math.sin(gs.yaw);
      const fwdZ = Math.cos(gs.yaw);
      const rightX = -fwdZ;
      const rightZ = fwd;
      dummy.position.set(
        gs.pos.x + rightX * side * offsetOut + fwd * ((i % 3) - 1) * 1.05,
        gs.pos.y + 0.50,
        gs.pos.z + rightZ * side * offsetOut + fwdZ * ((i % 3) - 1) * 1.05
      );
      dummy.rotation.set(0, gs.yaw, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      stacks.setMatrixAt(i, dummy.matrix);

      if (belts) {
        dummy.position.set(
          gs.pos.x + rightX * side * (offsetOut - 0.52) + fwd * ((i % 3) - 1) * 1.05,
          gs.pos.y + 0.46,
          gs.pos.z + rightZ * side * (offsetOut - 0.52) + fwdZ * ((i % 3) - 1) * 1.05
        );
        dummy.updateMatrix();
        belts.setMatrixAt(i, dummy.matrix);
        belts.setColorAt(i, colorObj.setHex(i % 2 === 0 ? 0xe10600 : 0xf1f5f9));
      }
    }
    stacks.instanceMatrix.needsUpdate = true;
    group.add(stacks);
    if (belts) {
      belts.instanceMatrix.needsUpdate = true;
      if (belts.instanceColor) belts.instanceColor.needsUpdate = true;
      group.add(belts);
    }
  }

  // FIA Alpha-Tested Catch Fencing along main straight & major grandstands
  const fenceTex = getCatchFenceTexture(quality, anisotropy);
  const fenceMat = new THREE.MeshStandardMaterial({
    map: fenceTex,
    alphaTest: 0.4,
    transparent: false,
    roughness: 0.45,
    metalness: 0.65,
    side: THREE.DoubleSide,
  });
  materialCount++;

  // Grandstands, Tiered Seating, Aisles, Support Columns, Glass Fronts, LED Boards, Pit Crew & Celebrations
  const standPositions: THREE.Vector3[] = [];
  const straightIdx = Math.max(4, Math.round((22 / totalLength) * sampleCount)) % sampleCount;
  const straightCenter = samples[straightIdx];
  const straightTan = tangents[straightIdx];
  const straightRight = binormals[straightIdx];

  const tierMat = new THREE.MeshStandardMaterial({ color: 0x2d3544, roughness: 0.68 });
  const stairMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.72 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0x161a22, roughness: 0.36, metalness: 0.6 });
  const columnMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.4, metalness: 0.75 });
  const glassFrontMat = new THREE.MeshStandardMaterial({
    color: 0x60a5fa,
    roughness: 0.12,
    metalness: 0.7,
    transparent: true,
    opacity: 0.42,
  });
  const standTrimMat = new THREE.MeshBasicMaterial({ color: 0xe10600 });
  const standWarmInteriorMat = new THREE.MeshBasicMaterial({
    color: timeOfDay === 'Evening' ? 0xfde68a : 0x374151,
  });
  materialCount += 7;

  // Animated LED Fascia & Ad Board Strip Texture
  const ledCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  let ledCtx: CanvasRenderingContext2D | null = null;
  let ledTex: THREE.Texture;
  if (ledCanvas) {
    ledCanvas.width = 512;
    ledCanvas.height = 64;
    ledCtx = ledCanvas.getContext('2d');
    if (ledCtx) {
      ledCtx.fillStyle = '#0f172a';
      ledCtx.fillRect(0, 0, 512, 64);
      ledCtx.fillStyle = '#c9a227';
      ledCtx.font = 'bold 28px monospace';
      ledCtx.fillText('SOLARIS GP  ·  EREBUS MOTORSPORT  ·  INDUS VELOCITY', 16, 42);
    }
    ledTex = new THREE.CanvasTexture(ledCanvas);
    ledTex.wrapS = THREE.RepeatWrapping;
    ledTex.colorSpace = THREE.SRGBColorSpace;
  } else {
    ledTex = getSponsorBannerTexture(0, quality, anisotropy);
  }
  localTextures.push(ledTex);
  const ledMat = new THREE.MeshBasicMaterial({ map: ledTex });
  materialCount++;

  const targetSpectators = isMonza
    ? isHigh
      ? 5800
      : quality === 'Medium'
        ? 2600
        : 850
    : isHigh
      ? 4200
      : quality === 'Medium'
        ? 2200
        : 750;
  const spectatorEntries: Array<{ pos: THREE.Vector3; yaw: number; colorHex: number; heightScale: number; phase: number; standIdx: number }> = [];
  const standSpectatorBuckets: Array<Array<{ pos: THREE.Vector3; yaw: number; colorHex: number; heightScale: number; phase: number }>> = [];
  const flagEntries: Array<{ pos: THREE.Vector3; yaw: number; colorHex: number; phase: number }> = [];
  const flashPoints: THREE.Vector3[] = [];
  const solarisColors = [0xf5f2ea, 0xc9a227, 0xfef3c7, 0xd4af37];
  const erebusColors = [0x1b1b22, 0xb3261e, 0x3f3f46, 0xdc2626];
  const tifosiColors = [0xb91c1c, 0xdc2626, 0xf8fafc, 0xfacc15, 0x991b1b, 0xe11d48];
  const neutralColors = [0xe5e7eb, 0x3b82f6, 0x14b8a6, 0xfacc15, 0x22c55e];

  const isClearOfExclusion = (wx: number, wz: number): boolean => {
    if (!exclusionZones || exclusionZones.length === 0) return true;
    for (let i = 0; i < exclusionZones.length; i++) {
      const ez = exclusionZones[i];
      const dx = wx - ez.x;
      const dz = wz - ez.z;
      if (dx * dx + dz * dz < ez.radius * ez.radius) return false;
    }
    return true;
  };

  const standQueue: Array<{
    anchor: THREE.Vector3;
    tangent: THREE.Vector3;
    side: number;
    length: number;
    tiers: number;
    hasRoof: boolean;
    teamBlock: 'solaris' | 'erebus' | 'tifosi' | 'mixed';
    extraOffset?: number;
  }> = [];

  const isStandFootprintClear = (
    anchor: THREE.Vector3,
    tangent: THREE.Vector3,
    rVec: THREE.Vector3,
    side: number,
    length: number,
    tiers: number,
    extraOffset: number
  ): boolean => {
    const standPos = anchor.clone().addScaledVector(rVec, side * (halfWidth + 10.2 + extraOffset));
    const yaw = Math.atan2(tangent.x, tangent.z);
    const stepDir = -side;
    const depth = tiers * 2.1 + 1.6;
    const pt = new THREE.Vector3();
    for (let li = 0; li <= 6; li++) {
      const lz = (-0.5 + li / 6) * (length + 2.0);
      for (let wi = 0; wi <= 3; wi++) {
        const lx = stepDir * (-1.4 + (wi / 3) * depth);
        pt.set(lx, 0, lz).applyAxisAngle(up, yaw).add(standPos);
        if (!isClearOfTrack(pt.x, pt.z, halfWidth + 7.2)) return false;
        if (!isClearOfExclusion(pt.x, pt.z)) return false;
      }
    }
    return true;
  };

  if (isMonza) {
    MONZA_GRANDSTAND_SPECS.forEach((spec) => {
      const sIdx = Math.round(((spec.lapFraction % 1 + 1) % 1) * sampleCount) % sampleCount;
      const p = samples[sIdx];
      const t = tangents[sIdx];
      const rVec = binormals[sIdx];
      const baseExtra = spec.lateralExtra ?? 0.8;
      // Try exact slot first, or step outward up to +10m if corner curvature brings stand edge close to asphalt
      let chosenExtra: number | null = null;
      for (let bump = 0; bump <= 10; bump += 2.5) {
        if (isStandFootprintClear(p, t, rVec, spec.side, spec.length, spec.tiers, baseExtra + bump)) {
          chosenExtra = baseExtra + bump;
          break;
        }
      }
      if (chosenExtra !== null) {
        standQueue.push({
          anchor: p,
          tangent: t,
          side: spec.side,
          length: spec.length,
          tiers: spec.tiers,
          hasRoof: spec.hasRoof,
          teamBlock: spec.teamBlock,
          extraOffset: chosenExtra,
        });
      }
    });
  } else {
    standQueue.push({
      anchor: straightCenter,
      tangent: straightTan,
      side: -1,
      length: 78,
      tiers: 6,
      hasRoof: true,
      teamBlock: 'solaris',
    });

    const bleacherStep = isLow
      ? Math.max(22, Math.round((250 / totalLength) * sampleCount))
      : Math.max(12, Math.round((125 / totalLength) * sampleCount));
    for (let sIdx = bleacherStep; sIdx < sampleCount - Math.floor(bleacherStep * 0.6); sIdx += bleacherStep) {
      const p = samples[sIdx];
      const t = tangents[sIdx];
      const rVec = binormals[sIdx];
      const major = (sIdx / bleacherStep) % 2 === 0;
      const tb: 'solaris' | 'erebus' | 'mixed' =
        (sIdx / bleacherStep) % 3 === 0 ? 'erebus' : (sIdx / bleacherStep) % 3 === 1 ? 'solaris' : 'mixed';
      [-1, 1].forEach((side) => {
        const len = major ? 46 : 32;
        const tiers = major ? 5 : 4;
        if (isStandFootprintClear(p, t, rVec, side, len, tiers, 0)) {
          standQueue.push({
            anchor: p,
            tangent: t,
            side,
            length: len,
            tiers,
            hasRoof: major,
            teamBlock: tb,
          });
        }
      });
    }
  }

  const perStandCap = Math.max(14, Math.ceil(targetSpectators / Math.max(1, standQueue.length)));
  const crowdLodMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  materialCount++;

  const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  const unitColGeo = new THREE.CylinderGeometry(0.16, 0.2, 1, 6);
  const fenceGeo = new THREE.PlaneGeometry(54, 2.35);

  const standDummy = new THREE.Object3D();
  const childLocalMat = new THREE.Matrix4();
  const standWorldMat = new THREE.Matrix4();

  const pushStandPart = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    standPos: THREE.Vector3,
    yaw: number,
    lx: number,
    ly: number,
    lz: number,
    rx: number,
    ry: number,
    rz: number,
    sx: number,
    sy: number,
    sz: number
  ) => {
    standDummy.position.copy(standPos);
    standDummy.rotation.set(0, yaw, 0);
    standDummy.scale.set(1, 1, 1);
    standDummy.updateMatrix();
    standWorldMat.copy(standDummy.matrix);

    standDummy.position.set(lx, ly, lz);
    standDummy.rotation.set(rx, ry, rz);
    standDummy.scale.set(sx, sy, sz);
    standDummy.updateMatrix();
    childLocalMat.multiplyMatrices(standWorldMat, standDummy.matrix);

    staticChunkPieces.push({
      geometry: geo,
      material: mat,
      matrix: childLocalMat.clone(),
      center: standPos.clone(),
    });
  };

  const fencePosts: THREE.Vector3[] = [];
  const fenceArms: Array<{ pos: THREE.Vector3; yaw: number; sideDir: number }> = [];
  const fencePanelSegs: Array<{ pos: THREE.Vector3; yaw: number; len: number }> = [];
  const seatEntries: Array<{ pos: THREE.Vector3; yaw: number; colorHex: number }> = [];
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.4, metalness: 0.78 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.35, metalness: 0.8 });
  materialCount += 2;

  standQueue.forEach((cfg, standIdx) => {
    const rVec = new THREE.Vector3().crossVectors(cfg.tangent, up).normalize();
    const standPos = cfg.anchor.clone().addScaledVector(rVec, cfg.side * (halfWidth + 10.2 + (cfg.extraOffset ?? 0)));
    const yaw = Math.atan2(cfg.tangent.x, cfg.tangent.z);
    standPositions.push(standPos);
    while (standSpectatorBuckets.length <= standIdx) standSpectatorBuckets.push([]);

    const stepDir = -cfg.side;
    // Solid concrete foundation plinth reaching terrainY so grandstands never float on hillside climbs
    const standGroundY = Math.min(standPos.y, terrainY(standPos.x, standPos.z));
    const plinthDepth = Math.max(0.8, standPos.y - standGroundY + 1.1);
    pushStandPart(
      unitBoxGeo,
      tierMat,
      standPos,
      yaw,
      stepDir * (cfg.tiers * 0.85),
      -plinthDepth * 0.5 + 0.15,
      0,
      0,
      0,
      0,
      cfg.tiers * 2.1 + 1.4,
      plinthDepth,
      cfg.length + 0.6
    );

    const seatYaw = yaw + (cfg.side < 0 ? -Math.PI / 2 : Math.PI / 2);
    const seatZoneColor =
      cfg.teamBlock === 'tifosi'
        ? 0xb91c1c
        : cfg.teamBlock === 'solaris'
          ? 0xd6b240
          : cfg.teamBlock === 'erebus'
            ? 0x3f3f46
            : 0x2563eb;

    for (let t = 0; t < cfg.tiers; t++) {
      const h = 0.95 + t * 1.02;
      pushStandPart(unitBoxGeo, tierMat, standPos, yaw, stepDir * (t * 1.95), h / 2, 0, 0, 0, 0, 2.1, h, cfg.length);
      if (!isMonza && !isLow && t > 0) {
        // Seating bench lip per row
        pushStandPart(unitBoxGeo, stairMat, standPos, yaw, stepDir * (t * 1.95) - stepDir * 0.7, h + 0.14, 0, 0, 0, 0, 0.45, 0.24, cfg.length - 1);
      }

      if (isMonza) {
        // Collect individual molded bucket seats along every row
        const seatPitch = isLow ? 2.4 : 1.18;
        const seatCols = Math.max(8, Math.floor((cfg.length - 3) / seatPitch));
        for (let sc = 0; sc < seatCols; sc++) {
          const zFrac = (sc + 0.5) / seatCols;
          const lz = (zFrac - 0.5) * (cfg.length - 2.4);
          // Leave clean vertical stair aisles clear
          if (Math.abs(Math.abs(lz) - cfg.length * 0.42) < 1.1) continue;
          if (cfg.length >= 70 && Math.abs(lz) < 1.1) continue;
          const sWorld = new THREE.Vector3(stepDir * (t * 1.95), h + 0.02, lz).applyAxisAngle(up, yaw).add(standPos);
          seatEntries.push({
            pos: sWorld,
            yaw: seatYaw,
            colorHex: t % 3 === 0 ? 0xe5e7eb : seatZoneColor,
          });
        }
      }
    }

    // Stairways & Safety Handrails at stand aisles
    const aisleFracs = isMonza && cfg.length >= 70 ? [-0.44, 0, 0.44] : [-0.42, 0.42];
    aisleFracs.forEach((zFrac) => {
      pushStandPart(
        unitBoxGeo,
        stairMat,
        standPos,
        yaw,
        stepDir * (cfg.tiers * 0.85),
        cfg.tiers * 0.52,
        zFrac * cfg.length,
        0,
        0,
        stepDir * 0.44,
        cfg.tiers * 2.1,
        0.22,
        1.5
      );
      if (isMonza && !isLow) {
        // Tubular steel handrails flanking stairways
        [-0.75, 0.75].forEach((railOff) => {
          pushStandPart(
            unitBoxGeo,
            railMat,
            standPos,
            yaw,
            stepDir * (cfg.tiers * 0.85),
            cfg.tiers * 0.52 + 0.72,
            zFrac * cfg.length + railOff,
            0,
            0,
            stepDir * 0.44,
            cfg.tiers * 2.05,
            0.07,
            0.07
          );
        });
      }
    });

    // Rear steel raker support trusses & end-wall safety rails on Monza stands
    if (isMonza) {
      const topH = 0.95 + (cfg.tiers - 1) * 1.02;
      const rearX = stepDir * ((cfg.tiers - 1) * 1.95 + 0.95);
      // Top rear safety handrail
      pushStandPart(unitBoxGeo, railMat, standPos, yaw, rearX, topH + 0.75, 0, 0, 0, 0, 0.09, 0.09, cfg.length);
      // Vertical steel raker columns under tall stands
      const rakerFracs = cfg.length >= 70 ? [-0.45, -0.15, 0.15, 0.45] : [-0.4, 0, 0.4];
      rakerFracs.forEach((rf) => {
        pushStandPart(unitBoxGeo, steelMat, standPos, yaw, rearX, topH * 0.5, rf * cfg.length, 0, 0, 0, 0.28, topH + 0.4, 0.28);
      });
    }

    // Track-facing glass balustrade + top steel handrail + LED fascia
    pushStandPart(unitBoxGeo, glassFrontMat, standPos, yaw, -stepDir * 1.12, 1.35, 0, 0, 0, 0, 0.12, 0.85, cfg.length);
    if (isMonza) {
      pushStandPart(unitBoxGeo, railMat, standPos, yaw, -stepDir * 1.12, 1.82, 0, 0, 0, 0, 0.12, 0.08, cfg.length);
    }
    pushStandPart(unitBoxGeo, ledMat, standPos, yaw, -stepDir * 1.15, 0.52, 0, 0, 0, 0, 0.14, 0.56, cfg.length);

    if (cfg.hasRoof) {
      const roofH = 1.4 + cfg.tiers * 1.05 + 1.8;
      const roofSpan = isMonza ? Math.max(12.2, cfg.tiers * 2.1) : 11.4;
      pushStandPart(unitBoxGeo, canopyMat, standPos, yaw, stepDir * (cfg.tiers * 0.95), roofH, 0, 0, 0, stepDir * -0.14, roofSpan, 0.38, cfg.length + 2);
      pushStandPart(unitBoxGeo, standTrimMat, standPos, yaw, -stepDir * 1.8, roofH - 0.8, 0, 0, 0, 0, 0.24, 0.34, cfg.length + 2);
      // Warm interior light bar under roof
      pushStandPart(unitBoxGeo, standWarmInteriorMat, standPos, yaw, stepDir * 1.2, roofH - 0.42, 0, 0, 0, 0, 0.45, 0.14, cfg.length - 4);
      // Support columns & Monza roof truss ribs
      const colFracs = isMonza && cfg.length >= 70 ? [-0.46, -0.23, 0, 0.23, 0.46] : [-0.44, 0, 0.44];
      colFracs.forEach((zf) => {
        pushStandPart(unitColGeo, columnMat, standPos, yaw, stepDir * (cfg.tiers * 1.75), roofH / 2, zf * cfg.length, 0, 0, 0, 1.15, roofH, 1.15);
        if (isMonza) {
          pushStandPart(unitBoxGeo, steelMat, standPos, yaw, stepDir * (cfg.tiers * 0.95), roofH + 0.32, zf * cfg.length, 0, 0, stepDir * -0.14, roofSpan + 0.4, 0.32, 0.26);
        }
      });
    }

    // Trackside FIA Debris Catch Fencing: steel posts + top arms + short-chord curved wire panels
    if (isMonza || standIdx === 0 || (!isLow && standIdx % 2 === 0)) {
      const segs = isLow ? 3 : 4;
      const segLen = cfg.length / segs;
      const fenceLatOff = 5.05 + (cfg.extraOffset ?? 0);
      for (let s = 0; s <= segs; s++) {
        const lz = -cfg.length * 0.5 + s * segLen;
        const postWorld = new THREE.Vector3(-stepDir * -5.15, 0, lz).applyAxisAngle(up, yaw);
        // Offset along stand outer barrier line (halfWidth + 5.05 m)
        const bx = standPos.x + rVec.x * (-cfg.side * fenceLatOff) + cfg.tangent.x * lz;
        const bz = standPos.z + rVec.z * (-cfg.side * fenceLatOff) + cfg.tangent.z * lz;
        fencePosts.push(new THREE.Vector3(bx, standPos.y + 1.75, bz));
        fenceArms.push({
          pos: new THREE.Vector3(bx - rVec.x * cfg.side * 0.35, standPos.y + 3.42, bz - rVec.z * cfg.side * 0.35),
          yaw,
          sideDir: cfg.side,
        });
        if (s < segs) {
          const lzMid = lz + segLen * 0.5;
          const fx = standPos.x + rVec.x * (-cfg.side * fenceLatOff) + cfg.tangent.x * lzMid;
          const fz = standPos.z + rVec.z * (-cfg.side * fenceLatOff) + cfg.tangent.z * lzMid;
          fencePanelSegs.push({ pos: new THREE.Vector3(fx, standPos.y + 2.15, fz), yaw: yaw + Math.PI / 2, len: segLen });
        }
        void postWorld;
      }
    }

    // Team-colored Spectator Blocks + Camera Flash spots
    if (spectatorEntries.length < targetSpectators) {
      const cols = Math.max(8, Math.round(Math.sqrt((perStandCap / cfg.tiers) * 2.2) * cfg.tiers * 0.35));
      const zCols = Math.max(6, Math.ceil(perStandCap / cfg.tiers));
      for (let t = 0; t < cfg.tiers && spectatorEntries.length < targetSpectators; t++) {
        const h = 0.95 + t * 1.02;
        for (let c = 0; c < Math.max(cols, zCols) && spectatorEntries.length < targetSpectators; c++) {
          const frac = (c + 0.5) / Math.max(cols, zCols);
          const localZ = (frac - 0.5) * (cfg.length - 1.8) + Math.sin(c * 9.1 + t) * 0.22;
          const localX = stepDir * (t * 1.95) + Math.cos(c * 4.3 + t) * 0.22;
          const worldPt = new THREE.Vector3(localX, h + 0.02, localZ)
            .applyAxisAngle(up, yaw)
            .add(standPos);

          const pal =
            cfg.teamBlock === 'solaris'
              ? c % 5 === 0
                ? neutralColors
                : solarisColors
              : cfg.teamBlock === 'erebus'
                ? c % 5 === 0
                  ? neutralColors
                  : erebusColors
                : cfg.teamBlock === 'tifosi'
                  ? c % 6 === 0
                    ? neutralColors
                    : tifosiColors
                  : frac < 0.35
                    ? solarisColors
                    : frac > 0.65
                      ? erebusColors
                      : neutralColors;
          const colorHex = pal[(c * 13 + t * 7 + standIdx) % pal.length];
          const heightScale = 0.88 + ((c * 17 + t * 5) % 9) * 0.032;
          const phase = (c * 0.73 + t * 1.19 + standIdx * 0.5) % (Math.PI * 2);
          const spItem = {
            pos: worldPt,
            yaw: yaw + (cfg.side < 0 ? -Math.PI / 2 : Math.PI / 2),
            colorHex,
            heightScale,
            phase,
            standIdx,
          };
          spectatorEntries.push(spItem);
          standSpectatorBuckets[standIdx].push(spItem);
          if (spectatorEntries.length % (isMonza ? 16 : 26) === 0) {
            flagEntries.push({ pos: worldPt, yaw, colorHex, phase });
          }
          if (!isLow && (standIdx < 4 || t === cfg.tiers - 1) && c % 14 === 0 && flashPoints.length < 28) {
            flashPoints.push(worldPt.clone().add(new THREE.Vector3(0, 1.35, 0)));
          }
        }
      }
    }
  });

  // Pooled Single-Draw-Call Molded Bucket Seats across all Monza stands
  if (seatEntries.length > 0) {
    const seatGeo = createBucketSeatGeometry();
    const seatMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, metalness: 0.08 });
    materialCount++;
    const seatsInst = new THREE.InstancedMesh(seatGeo, seatMat, seatEntries.length);
    seatEntries.forEach((se, idx) => {
      dummy.position.copy(se.pos);
      dummy.rotation.set(0, se.yaw, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      seatsInst.setMatrixAt(idx, dummy.matrix);
      seatsInst.setColorAt(idx, colorObj.setHex(se.colorHex));
    });
    seatsInst.instanceMatrix.needsUpdate = true;
    if (seatsInst.instanceColor) seatsInst.instanceColor.needsUpdate = true;
    group.add(seatsInst);
  }

  // Monza Stadium Floodlight Masts (24 tall 15.8 m steel lighting towers around main straight & all key corners)
  if (isMonza) {
    const towerFractions = [
      0.955, 0.975, 0.996, 0.022, 0.048, 0.074, 0.096, 0.116,
      0.165, 0.215, 0.295, 0.325, 0.388, 0.448, 0.560, 0.626,
      0.665, 0.745, 0.805, 0.842, 0.875, 0.898, 0.922, 0.940,
    ];
    const towerPositions: Array<{ pos: THREE.Vector3; yaw: number; side: number }> = [];
    towerFractions.forEach((tf, idx) => {
      const sIdx = Math.round(tf * sampleCount) % sampleCount;
      const p = samples[sIdx];
      const t = tangents[sIdx];
      const rVec = binormals[sIdx];
      const side = idx % 3 === 1 ? 1 : -1;
      const tp = p.clone().addScaledVector(rVec, side * (halfWidth + 24.5));
      if (isClearOfTrack(tp.x, tp.z, halfWidth + 14) && isClearOfExclusion(tp.x, tp.z)) {
        towerPositions.push({ pos: tp, yaw: Math.atan2(t.x, t.z), side });
      }
    });
    if (towerPositions.length > 0) {
      const mastGeo = new THREE.CylinderGeometry(0.24, 0.48, 15.8, 7);
      const rigGeo = new THREE.BoxGeometry(0.45, 1.45, 4.4);
      const lampGeo = new THREE.BoxGeometry(0.18, 1.15, 3.9);
      const mastMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.38, metalness: 0.78 });
      const lampMat = timeOfDay === 'Evening'
        ? new THREE.MeshBasicMaterial({ color: 0xfff3d1 })
        : new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.2, metalness: 0.5 });
      materialCount += 2;
      const masts = new THREE.InstancedMesh(mastGeo, mastMat, towerPositions.length);
      const rigs = new THREE.InstancedMesh(rigGeo, mastMat, towerPositions.length);
      const lamps = new THREE.InstancedMesh(lampGeo, lampMat, towerPositions.length);
      towerPositions.forEach((tw, idx) => {
        const gy = Math.min(tw.pos.y, terrainY(tw.pos.x, tw.pos.z));
        dummy.position.set(tw.pos.x, gy + 7.9, tw.pos.z);
        dummy.rotation.set(0, tw.yaw, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        masts.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(tw.pos.x, gy + 15.6, tw.pos.z);
        dummy.rotation.set(0, tw.yaw, tw.side * -0.35);
        dummy.updateMatrix();
        rigs.setMatrixAt(idx, dummy.matrix);

        const inVec = new THREE.Vector3(-tw.side * 0.22, 0, 0).applyAxisAngle(up, tw.yaw);
        dummy.position.set(tw.pos.x + inVec.x, gy + 15.45, tw.pos.z + inVec.z);
        dummy.updateMatrix();
        lamps.setMatrixAt(idx, dummy.matrix);
      });
      masts.instanceMatrix.needsUpdate = true;
      rigs.instanceMatrix.needsUpdate = true;
      lamps.instanceMatrix.needsUpdate = true;
      group.add(masts, rigs, lamps);
    }
  }

  // Monza Perimeter Catch Fencing along high-speed straights & outer corners outside grandstands
  if (isMonza) {
    const segSpan = 16;
    const perimeterStride = Math.max(8, Math.round((segSpan / totalLength) * sampleCount));
    const perimFenceStart = Math.round(0.05 * sampleCount);
    for (let sIdx = perimFenceStart; sIdx < sampleCount - perimFenceStart; sIdx += perimeterStride * 2) {
      const p0 = samples[sIdx];
      const p1 = samples[(sIdx + perimeterStride) % sampleCount];
      const t0 = tangents[sIdx];
      const r0 = binormals[sIdx];
      const yaw0 = Math.atan2(t0.x, t0.z);
      const side = (Math.floor(sIdx / (perimeterStride * 2)) % 2 === 0) ? -1 : 1;
      const mid = p0.clone().lerp(p1, 0.5).addScaledVector(r0, side * (halfWidth + 5.15));
      if (!isClearOfTrack(mid.x, mid.z, halfWidth + 4.9)) continue;
      // Avoid overlapping pit complex on straight
      if (mid.x > -405 && mid.x < -360 && mid.z > 250 && mid.z < 640 && side > 0) continue;
      const a0 = p0.clone().addScaledVector(r0, side * (halfWidth + 5.15));
      const a1 = p1.clone().addScaledVector(r0, side * (halfWidth + 5.15));
      fencePosts.push(
        new THREE.Vector3(a0.x, terrainY(a0.x, a0.z) + 1.75, a0.z),
        new THREE.Vector3(a1.x, terrainY(a1.x, a1.z) + 1.75, a1.z)
      );
      fenceArms.push({ pos: new THREE.Vector3(a0.x, a0.y + 3.42, a0.z), yaw: yaw0, sideDir: side });
      const segLen = Math.max(8, a0.distanceTo(a1));
      fencePanelSegs.push({
        pos: new THREE.Vector3(mid.x, mid.y + 2.15, mid.z),
        yaw: yaw0 + Math.PI / 2,
        len: Math.min(28, segLen),
      });
    }
  }

  // Ring 1 Trackside Broadcast TV Towers (elevated lattice platforms + broadcast cameras) & Track-Level Photo Tripods
  {
    const tvTowerCount = isMonza ? (isLow ? 8 : 16) : isLow ? 4 : 8;
    const tvTowerMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.4, metalness: 0.72 });
    const camBodyMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.28, metalness: 0.35 });
    const lensMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.2, metalness: 0.8 });
    materialCount += 3;

    const towerMastGeo = new THREE.CylinderGeometry(0.18, 0.34, 7.6, 5);
    const cageGeo = new THREE.BoxGeometry(1.55, 1.1, 1.55);
    const camBoxGeo = new THREE.BoxGeometry(0.45, 0.42, 0.85);
    const tvMasts = new THREE.InstancedMesh(towerMastGeo, tvTowerMat, tvTowerCount);
    const tvCages = new THREE.InstancedMesh(cageGeo, canopyMat, tvTowerCount);
    const tvCams = new THREE.InstancedMesh(camBoxGeo, camBodyMat, tvTowerCount);
    let tvPlaced = 0;

    for (let i = 0; i < tvTowerCount; i++) {
      const idx = Math.floor(((i + 0.3) / tvTowerCount) * sampleCount) % sampleCount;
      const p = samples[idx];
      const r = binormals[idx];
      const t = tangents[idx];
      const side = i % 2 === 0 ? -1 : 1;
      const tp = p.clone().addScaledVector(r, side * (halfWidth + 6.45));
      if (!isClearOfTrack(tp.x, tp.z, halfWidth + 5.6)) continue;
      if (isMonza && tp.x > -405 && tp.x < -360 && tp.z > 240 && tp.z < 640 && side > 0) continue;
      const gy = Math.min(tp.y, terrainY(tp.x, tp.z)) - 0.3;
      const topY = tp.y + 7.4;
      const h = topY - gy;
      const lookYaw = Math.atan2(-r.x * side - t.x * 0.4, -r.z * side - t.z * 0.4);

      dummy.position.set(tp.x, gy + h * 0.5, tp.z);
      dummy.rotation.set(0, lookYaw, 0);
      dummy.scale.set(1, h / 7.6, 1);
      dummy.updateMatrix();
      tvMasts.setMatrixAt(tvPlaced, dummy.matrix);

      dummy.position.set(tp.x, topY + 0.55, tp.z);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      tvCages.setMatrixAt(tvPlaced, dummy.matrix);

      dummy.position.set(tp.x, topY + 1.25, tp.z);
      dummy.updateMatrix();
      tvCams.setMatrixAt(tvPlaced, dummy.matrix);
      tvPlaced++;
    }
    tvMasts.count = tvPlaced;
    tvCages.count = tvPlaced;
    tvCams.count = tvPlaced;
    tvMasts.instanceMatrix.needsUpdate = true;
    tvCages.instanceMatrix.needsUpdate = true;
    tvCams.instanceMatrix.needsUpdate = true;
    group.add(tvMasts, tvCages, tvCams);

    // Track-level Tripod Broadcast Cameras & Photographers behind barriers on corners & straight
    const tripodCount = isMonza ? (isLow ? 10 : 22) : isLow ? 6 : 12;
    const triStandGeo = new THREE.CylinderGeometry(0.05, 0.24, 1.35, 4);
    const triCamGeo = new THREE.BoxGeometry(0.28, 0.24, 0.68);
    const triStands = new THREE.InstancedMesh(triStandGeo, lensMat, tripodCount);
    const triCams = new THREE.InstancedMesh(triCamGeo, camBodyMat, tripodCount);
    let triPlaced = 0;
    for (let i = 0; i < tripodCount; i++) {
      const idx = Math.floor(((i + 0.65) / tripodCount) * sampleCount) % sampleCount;
      const p = samples[idx];
      const r = binormals[idx];
      const t = tangents[idx];
      const side = i % 2 === 0 ? 1 : -1;
      const cp = p.clone().addScaledVector(r, side * (halfWidth + 5.55));
      if (!isClearOfTrack(cp.x, cp.z, halfWidth + 5.2)) continue;
      const cy = terrainY(cp.x, cp.z);
      const yaw = Math.atan2(-r.x * side + t.x * 0.3, -r.z * side + t.z * 0.3);

      dummy.position.set(cp.x, cy + 0.68, cp.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      triStands.setMatrixAt(triPlaced, dummy.matrix);

      dummy.position.set(cp.x, cy + 1.45, cp.z);
      dummy.updateMatrix();
      triCams.setMatrixAt(triPlaced, dummy.matrix);
      triPlaced++;
    }
    triStands.count = triPlaced;
    triCams.count = triPlaced;
    triStands.instanceMatrix.needsUpdate = true;
    triCams.instanceMatrix.needsUpdate = true;
    group.add(triStands, triCams);
  }

  // Batch catch-fence posts & arms via 2 InstancedMeshes (low draw calls!) and panels via spatial chunks
  if (fencePosts.length > 0) {
    const fPostGeo = new THREE.CylinderGeometry(0.08, 0.09, 3.5, 5);
    const fArmGeo = new THREE.BoxGeometry(0.85, 0.08, 0.1);
    const fPostsInst = new THREE.InstancedMesh(fPostGeo, steelMat, fencePosts.length);
    fencePosts.forEach((fp, i) => {
      dummy.position.copy(fp);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      fPostsInst.setMatrixAt(i, dummy.matrix);
    });
    fPostsInst.instanceMatrix.needsUpdate = true;
    group.add(fPostsInst);

    const fArmsInst = new THREE.InstancedMesh(fArmGeo, steelMat, fenceArms.length);
    fenceArms.forEach((fa, i) => {
      dummy.position.copy(fa.pos);
      dummy.rotation.set(0, fa.yaw, fa.sideDir * 0.45);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      fArmsInst.setMatrixAt(i, dummy.matrix);
    });
    fArmsInst.instanceMatrix.needsUpdate = true;
    group.add(fArmsInst);

    // Instance catch-fence panels across 4 spatial chunks (replaces merged static pieces)
    if (fencePanelSegs.length > 0) {
      const fChunkCount = 4;
      const fBins: typeof fencePanelSegs[] = Array.from({ length: fChunkCount }, () => []);
      fencePanelSegs.forEach((fp) => {
        const ang = Math.atan2(fp.pos.z - trackCenterZ, fp.pos.x - trackCenterX);
        const cIdx = Math.min(fChunkCount - 1, Math.max(0, Math.floor(((ang + Math.PI) / (Math.PI * 2)) * fChunkCount)));
        fBins[cIdx].push(fp);
      });
      fBins.forEach((bin) => {
        if (bin.length === 0) return;
        const fInst = new THREE.InstancedMesh(fenceGeo, fenceMat, bin.length);
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        bin.forEach((fp, i) => {
          if (fp.pos.x < minX) minX = fp.pos.x; if (fp.pos.x > maxX) maxX = fp.pos.x;
          if (fp.pos.z < minZ) minZ = fp.pos.z; if (fp.pos.z > maxZ) maxZ = fp.pos.z;
          dummy.position.copy(fp.pos);
          dummy.rotation.set(0, fp.yaw, 0);
          dummy.scale.set(fp.len / 54, 1, 1);
          dummy.updateMatrix();
          fInst.setMatrixAt(i, dummy.matrix);
        });
        fInst.instanceMatrix.needsUpdate = true;
        const center = new THREE.Vector3((minX + maxX) * 0.5, groundY + 2, (minZ + maxZ) * 0.5);
        const radius = Math.hypot((maxX - minX) * 0.5, (maxZ - minZ) * 0.5) + 40;
        fInst.boundingSphere = new THREE.Sphere(center, radius);
        group.add(fInst);
        culler.addChunk({
          center,
          radius,
          single: fInst,
          lod0DistSq: 0,
          lod1DistSq: 0,
          maxDistSq: (680 + radius) * (680 + radius),
        });
      });
    }

    // Instanced Apex & Pit-Entry Safety Cones (chunked)
    const coneCount = Math.min(48, Math.max(16, Math.round(totalLength / 140)));
    const coneGeo = new THREE.ConeGeometry(0.24, 0.72, 6);
    coneGeo.translate(0, 0.36, 0);
    const coneMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.55 });
    materialCount++;
    const conesInst = new THREE.InstancedMesh(coneGeo, coneMat, coneCount);
    let conesPlaced = 0;
    for (let c = 0; c < coneCount; c++) {
      const sIdx = Math.floor((c / coneCount) * sampleCount);
      const p = samples[sIdx];
      const r = binormals[sIdx];
      const side = c % 2 === 0 ? 1 : -1;
      dummy.position.copy(p).addScaledVector(r, side * (halfWidth + 1.35));
      dummy.rotation.set(0, c * 0.5, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      conesInst.setMatrixAt(conesPlaced++, dummy.matrix);
    }
    conesInst.count = conesPlaced;
    conesInst.instanceMatrix.needsUpdate = true;
    group.add(conesInst);
    instancedDisposables.push({ geometry: coneGeo, material: coneMat });
  }

  // Render Animated Spectators grouped into 3 spatial clusters (culls off-screen fans cleanly with only 3 draw calls!)
  if (spectatorEntries.length > 0) {
    const baseSpecGeo = isMonza ? createArticulatedSpectatorGeometry() : createMergedSpectatorGeometry();
    const specAtlas = getSpectatorAtlasTexture(quality, anisotropy);

    const specMat = new THREE.MeshStandardMaterial({
      map: specAtlas,
      color: 0xffffff,
      roughness: 0.72,
      metalness: 0.04,
    });
    if (!isLow || isMonza) {
      const uniforms = {
        uTime: { value: 0 },
        uExcite: { value: 0.25 },
        uWavePhase: { value: -1 },
        uPlayerPos: { value: new THREE.Vector3() },
      };
      animatedShaderUniforms.push(uniforms);
      specMat.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = uniforms.uTime;
        shader.uniforms.uExcite = uniforms.uExcite;
        shader.uniforms.uWavePhase = uniforms.uWavePhase;
        shader.uniforms.uPlayerPos = uniforms.uPlayerPos;
        shader.vertexShader = shader.vertexShader
          .replace(
            '#include <common>',
            `#include <common>
            attribute vec2 aSeed;
            ${isMonza ? 'attribute float aPartType;\nvarying float vPartType;\nvarying float vSeedX;' : ''}
            uniform float uTime;
            uniform float uExcite;
            uniform float uWavePhase;
            uniform vec3 uPlayerPos;`
          )
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
            vec3 instWorld = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
            float pDist = distance(instWorld, uPlayerPos);
            float nearBoost = smoothstep(65.0, 8.0, pDist);
            float exciteNow = clamp(uExcite + nearBoost * 0.55, 0.1, 1.35);
            float mexWave = uWavePhase >= 0.0 ? max(0.0, sin((aSeed.y * 1.4 - uWavePhase) * 2.4)) * 0.36 : 0.0;
            ${isMonza ? `vPartType = aPartType;\n            vSeedX = aSeed.x;\n            if (aPartType >= 2.5) {\n              float armWave = max(0.0, sin(uTime * (6.2 + aSeed.x * 3.0) + aSeed.y * 2.0));\n              float raiseAmt = clamp(exciteNow * 0.72 + mexWave * 1.6, 0.08, 1.0);\n              transformed.y += raiseAmt * (0.22 + 0.16 * armWave);\n              transformed.x *= mix(1.0, 0.85, raiseAmt);\n            }` : ''}
            float animAmp = (${isLow ? '0.0' : '0.04 + 0.16 * exciteNow'}) * clamp(position.y, 0.0, 1.2);
            float hop = max(0.0, sin(uTime * (4.4 + aSeed.x * 2.4 + nearBoost * 3.0) + aSeed.y)) * animAmp + mexWave * clamp(position.y, 0.0, 1.0);
            transformed.y = transformed.y * (0.88 + aSeed.x * 0.24) + hop;
            transformed.x += sin(uTime * 3.4 + aSeed.y) * ${isLow ? '0.0' : '0.05'} * exciteNow * clamp(position.y, 0.0, 1.0);`
          );

        if (isMonza) {
          shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\nvarying float vPartType;\nvarying float vSeedX;')
            .replace(
              '#include <color_fragment>',
              `#include <color_fragment>
              if (vPartType < 0.5) {
                diffuseColor.rgb = vec3(0.14, 0.16, 0.22);
              } else if (vPartType > 1.5 && vPartType < 2.5) {
                vec3 lightSkin = vec3(0.92, 0.74, 0.62);
                vec3 deepSkin = vec3(0.45, 0.29, 0.20);
                diffuseColor.rgb = mix(lightSkin, deepSkin, fract(vSeedX * 3.71));
              }`
            );
        }
      };
    }
    materialCount++;

    const clusters: typeof standSpectatorBuckets = [[], [], []];
    const standClusterSpan = Math.max(1, Math.ceil(standSpectatorBuckets.length / 3));
    standSpectatorBuckets.forEach((bucket, sIdx) => {
      const cIdx = Math.min(2, Math.floor(sIdx / standClusterSpan));
      for (let b = 0; b < bucket.length; b++) clusters[cIdx].push(bucket[b]);
    });

    clusters.forEach((cluster) => {
      if (cluster.length === 0) return;
      const g = baseSpecGeo.clone();
      const seedAttr = new Float32Array(cluster.length * 2);
      const inst = new THREE.InstancedMesh(g, specMat, cluster.length);
      let minCx = Infinity, maxCx = -Infinity, minCz = Infinity, maxCz = -Infinity;
      cluster.forEach((sp, idx) => {
        if (sp.pos.x < minCx) minCx = sp.pos.x; if (sp.pos.x > maxCx) maxCx = sp.pos.x;
        if (sp.pos.z < minCz) minCz = sp.pos.z; if (sp.pos.z > maxCz) maxCz = sp.pos.z;
        dummy.position.copy(sp.pos);
        dummy.rotation.set(0, sp.yaw, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        inst.setMatrixAt(idx, dummy.matrix);
        inst.setColorAt(idx, colorObj.setHex(sp.colorHex));
        seedAttr[idx * 2] = (sp.heightScale - 0.88) / 0.28;
        seedAttr[idx * 2 + 1] = sp.phase;
      });
      g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seedAttr, 2));
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.boundingSphere = new THREE.Sphere(
        new THREE.Vector3((minCx + maxCx) * 0.5, groundY + 6, (minCz + maxCz) * 0.5),
        Math.hypot((maxCx - minCx) * 0.5, (maxCz - minCz) * 0.5) + 35
      );
      group.add(inst);
    });
    baseSpecGeo.dispose();
  }

  // Story Marker: Ruch + Family Watch Point in Grandstand C (Stand 0, front row)
  let ruchSpectatorGroup: THREE.Group | null = null;
  let ruchBaseY = 0;
  if (standQueue.length > 0) {
    const gc = standQueue[0];
    const rVec = new THREE.Vector3().crossVectors(gc.tangent, up).normalize();
    const standPos = gc.anchor.clone().addScaledVector(rVec, gc.side * (halfWidth + 10.2));
    const yaw = Math.atan2(gc.tangent.x, gc.tangent.z) + (gc.side < 0 ? -Math.PI / 2 : Math.PI / 2);
    ruchBaseY = 2.02;
    ruchSpectatorGroup = new THREE.Group();
    ruchSpectatorGroup.position.copy(standPos).addScaledVector(rVec, gc.side * -1.4);
    ruchSpectatorGroup.position.y += ruchBaseY;
    ruchSpectatorGroup.rotation.y = yaw;

    const hoodieMat = new THREE.MeshBasicMaterial({ color: 0xefe6d8 });
    const jacketMat = new THREE.MeshBasicMaterial({ color: 0x3e5c76 });
    const scarfMat = new THREE.MeshBasicMaterial({ color: 0xc9a227 });
    const lanyardMat = new THREE.MeshBasicMaterial({ color: 0xf5f2ea });
    materialCount += 4;

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.56, 0.24), jacketMat);
    torso.position.y = 0.55;
    const hoodieInner = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.52, 0.26), hoodieMat);
    hoodieInner.position.y = 0.55;
    const scarf = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.28), scarfMat);
    scarf.position.y = 0.82;
    const lanyard = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.15), lanyardMat);
    lanyard.position.set(0, 0.56, 0.14);
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0x8d613c })
    );
    head.position.y = 1.02;
    ruchSpectatorGroup.add(torso, hoodieInner, scarf, lanyard, head);
    group.add(ruchSpectatorGroup);
  }

  // Crowd Waving Flags (Solaris & Erebus team banners + national colors, mounted on flagpoles for Monza)
  if (flagEntries.length > 0) {
    const flagW = isMonza ? 1.45 : 1.15;
    const flagH = isMonza ? 0.92 : 0.76;
    const flagGeo = new THREE.PlaneGeometry(flagW, flagH, 4, 1);
    flagGeo.translate(flagW * 0.5, 0, 0);
    const flagMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    if (!isLow) {
      const fUniforms = {
        uTime: { value: 0 },
        uExcite: { value: 0.3 },
        uWavePhase: { value: -1 },
        uPlayerPos: { value: new THREE.Vector3() },
      };
      animatedShaderUniforms.push(fUniforms);
      flagMat.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = fUniforms.uTime;
        shader.uniforms.uExcite = fUniforms.uExcite;
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uExcite;')
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
            transformed.z += sin(uTime * (5.5 + uExcite * 3.5) + transformed.x * 4.5) * 0.16 * transformed.x;`
          );
      };
    }
    materialCount++;
    const flags = new THREE.InstancedMesh(flagGeo, flagMat, flagEntries.length);
    const flagYOffset = isMonza ? 1.85 : 1.38;
    flagEntries.forEach((f, idx) => {
      dummy.position.set(f.pos.x, f.pos.y + flagYOffset, f.pos.z);
      dummy.rotation.set(0, f.yaw + 0.3, 0.12);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      flags.setMatrixAt(idx, dummy.matrix);
      flags.setColorAt(idx, colorObj.setHex(f.colorHex));
    });
    flags.instanceMatrix.needsUpdate = true;
    if (flags.instanceColor) flags.instanceColor.needsUpdate = true;
    group.add(flags);

    if (isMonza) {
      const poleGeo = new THREE.CylinderGeometry(0.025, 0.03, 1.9, 5);
      const poles = new THREE.InstancedMesh(poleGeo, steelMat, flagEntries.length);
      flagEntries.forEach((f, idx) => {
        dummy.position.set(f.pos.x, f.pos.y + 1.35, f.pos.z);
        dummy.rotation.set(0, 0, 0.12);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        poles.setMatrixAt(idx, dummy.matrix);
      });
      poles.instanceMatrix.needsUpdate = true;
      group.add(poles);
    }
  }

  // Far Crowd Billboard Strip LOD along outermost rim behind main stand
  const stripTex = getSpectatorAtlasTexture(quality, anisotropy);
  const farStrip = new THREE.Mesh(new THREE.PlaneGeometry(92, 4.2), crowdLodMat);
  farStrip.material.map = stripTex;
  farStrip.material.needsUpdate = true;
  farStrip.position.copy(straightCenter).addScaledVector(straightRight, -(halfWidth + 24));
  farStrip.position.y += 4.6;
  farStrip.rotation.y = Math.atan2(straightTan.x, straightTan.z) + Math.PI / 2;
  group.add(farStrip);

  // Pit-Wall Team Crew (Solaris white/gold & Erebus black/red standing on pit wall; Monza builds these inside monzaComplex)
  if (!isMonza) {
    const pwCrewCount = isLow ? 8 : 16;
    const pwGeo = new THREE.BoxGeometry(0.42, 1.05, 0.28);
    const pwMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 });
    materialCount++;
    const pwInst = new THREE.InstancedMesh(pwGeo, pwMat, pwCrewCount);
    for (let i = 0; i < pwCrewCount; i++) {
      const zOff = (i - pwCrewCount / 2) * 3.4;
      const crewPos = straightCenter
        .clone()
        .addScaledVector(straightRight, halfWidth + 6.2)
        .addScaledVector(straightTan, zOff);
      dummy.position.set(crewPos.x, crewPos.y + 0.55, crewPos.z);
      dummy.rotation.set(0, Math.atan2(straightTan.x, straightTan.z) - Math.PI / 2, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      pwInst.setMatrixAt(i, dummy.matrix);
      pwInst.setColorAt(i, colorObj.setHex(i < pwCrewCount / 2 ? 0xc9a227 : 0xb3261e));
    }
    pwInst.instanceMatrix.needsUpdate = true;
    if (pwInst.instanceColor) pwInst.instanceColor.needsUpdate = true;
    group.add(pwInst);
  }

  // Trackside Original Sponsor Ad Boards + LED Ad Strips (batched into spatial chunks around full circuit!)
  const boardGeo = new THREE.BoxGeometry(0.16, 1.45, 7.5);
  const boardStride = isLow ? 34 : isMonza ? 14 : 20;
  const maxBoards = isMonza ? (isLow ? 22 : 48) : isLow ? 8 : 20;
  const sponsorMats = (isLow ? [0] : [0, 1, 2, 3]).map((v) => {
    materialCount++;
    return new THREE.MeshBasicMaterial({ map: getSponsorBannerTexture(v, quality, anisotropy) });
  });
  for (let i = 10, bIdx = 0; i < sampleCount - 10; i += boardStride, bIdx++) {
    if (bIdx >= maxBoards) break;
    const p = samples[i];
    const t = tangents[i];
    const rVec = binormals[i];
    const side = bIdx % 2 === 0 ? 1 : -1;
    const bp = p.clone().addScaledVector(rVec, side * (halfWidth + 5.05));
    if (!isClearOfTrack(bp.x, bp.z, halfWidth + 4.8)) continue;
    pushPiece(boardGeo, bIdx % 3 === 0 ? ledMat : sponsorMats[bIdx % sponsorMats.length], bp.x, bp.y + 1.45, bp.z, 0, Math.atan2(t.x, t.z), 0);
  }

  // FIA Marshal Posts (grounded shelters + canopy roofs + digital LED flag boards + animated flags + marshals)
  const marshalCount = isMonza ? (isLow ? 8 : 10) : isLow ? 6 : 8;
  const postHutGeo = new THREE.BoxGeometry(1.9, 2.35, 1.8);
  const postHutMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.55 });
  const postRoofGeo = new THREE.BoxGeometry(2.35, 0.18, 2.25);
  const postLedGeo = new THREE.BoxGeometry(0.18, 0.72, 1.15);
  const postLedMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });
  materialCount += 2;
  const postHuts = new THREE.InstancedMesh(postHutGeo, postHutMat, marshalCount);
  const postRoofs = new THREE.InstancedMesh(postRoofGeo, canopyMat, marshalCount);
  const postLeds = new THREE.InstancedMesh(postLedGeo, postLedMat, marshalCount);
  const marshalFlags = !isLow
    ? new THREE.InstancedMesh(new THREE.PlaneGeometry(0.95, 0.62), new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide }), marshalCount)
    : null;
  for (let m = 0; m < marshalCount; m++) {
    const idx = Math.floor(((m + 0.5) / marshalCount) * sampleCount) % sampleCount;
    const p = samples[idx];
    const r = binormals[idx];
    const t = tangents[idx];
    const side = m % 2 === 0 ? 1 : -1;
    const mp = p.clone().addScaledVector(r, side * (halfWidth + 5.75));
    const mpGround = Math.min(mp.y, terrainY(mp.x, mp.z));
    const yaw = Math.atan2(t.x, t.z);
    const hutBaseH = Math.max(2.35, mp.y - mpGround + 2.35);

    dummy.position.set(mp.x, mpGround + hutBaseH * 0.5, mp.z);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(1, hutBaseH / 2.35, 1);
    dummy.updateMatrix();
    postHuts.setMatrixAt(m, dummy.matrix);

    dummy.position.set(mp.x, mp.y + 2.42, mp.z);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    postRoofs.setMatrixAt(m, dummy.matrix);

    dummy.position.set(mp.x - r.x * side * 0.98, mp.y + 1.85, mp.z - r.z * side * 0.98);
    dummy.updateMatrix();
    postLeds.setMatrixAt(m, dummy.matrix);

    if (marshalFlags) {
      dummy.position.set(mp.x, mp.y + 2.85, mp.z);
      dummy.updateMatrix();
      marshalFlags.setMatrixAt(m, dummy.matrix);
    }
  }
  postHuts.instanceMatrix.needsUpdate = true;
  postRoofs.instanceMatrix.needsUpdate = true;
  postLeds.instanceMatrix.needsUpdate = true;
  group.add(postHuts, postRoofs, postLeds);
  if (marshalFlags) {
    marshalFlags.instanceMatrix.needsUpdate = true;
    group.add(marshalFlags);
  }

  // Looping Animated Big Screens (Jumbotrons on steel truss frames)
  const screenObj = createBigScreenCanvas();
  localTextures.push(screenObj.tex);
  const screenMat = new THREE.MeshBasicMaterial({ map: screenObj.tex, side: THREE.DoubleSide });
  materialCount++;
  const screenFrameGeo = new THREE.BoxGeometry(0.45, 5.4, 9.6);
  const screenFaceGeo = new THREE.PlaneGeometry(9.0, 4.6);
  const screenIndices = isMonza
    ? [
        Math.floor(sampleCount * 0.025),
        Math.floor(sampleCount * 0.112),
        Math.floor(sampleCount * 0.648),
        Math.floor(sampleCount * 0.870),
      ]
    : [Math.floor(sampleCount * 0.06), Math.floor(sampleCount * 0.54)];
  screenIndices.forEach((sIdx, idx) => {
    const p = samples[sIdx];
    const t = tangents[sIdx];
    const rVec = binormals[sIdx];
    const side = isMonza ? (idx % 2 === 0 ? 1 : -1) : idx === 0 ? -1 : 1;
    const yaw = Math.atan2(t.x, t.z);
    const latOffset = isMonza ? halfWidth + 11.4 : halfWidth + 9.2;
    const sp = p.clone().addScaledVector(rVec, side * latOffset);
    if (!isClearOfTrack(sp.x, sp.z, halfWidth + 6.5)) return;
    pushPiece(screenFrameGeo, canopyMat, sp.x, sp.y + 6.4, sp.z, 0, yaw, 0);
    if (isMonza) {
      pushPiece(unitBoxGeo, steelMat, sp.x, sp.y + 1.9, sp.z, 0, yaw, 0, 0.55, 3.8, 1.4);
    }
    const faceOffset = side > 0 ? -0.25 : 0.25;
    const fx = sp.x + Math.cos(yaw) * faceOffset;
    const fz = sp.z - Math.sin(yaw) * faceOffset;
    const bx = sp.x - Math.cos(yaw) * faceOffset;
    const bz = sp.z + Math.sin(yaw) * faceOffset;
    pushPiece(screenFaceGeo, screenMat, fx, sp.y + 6.4, fz, 0, yaw + (side > 0 ? -Math.PI / 2 : Math.PI / 2), 0);
    pushPiece(screenFaceGeo, screenMat, bx, sp.y + 6.4, bz, 0, yaw + (side > 0 ? Math.PI / 2 : -Math.PI / 2), 0);
  });

  // Pooled Night/Dusk Camera Flashes + Start Smoke Flares + Podium Confetti/Fireworks (Med/High only!)
  let flashInst: THREE.InstancedMesh | null = null;
  if (!isLow && flashPoints.length > 0 && timeOfDay === 'Evening') {
    const flashMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    materialCount++;
    flashInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.45, 0.45, 0.45), flashMat, flashPoints.length);
    group.add(flashInst);
  }

  let flareInst: THREE.InstancedMesh | null = null;
  const flarePositions: THREE.Vector3[] = [];
  if (!isLow && standQueue.length > 0) {
    const gc = standQueue[0];
    const rVec = new THREE.Vector3().crossVectors(gc.tangent, up).normalize();
    const standPos = gc.anchor.clone().addScaledVector(rVec, gc.side * (halfWidth + 14.5));
    for (let f = 0; f < 6; f++) {
      flarePositions.push(standPos.clone().addScaledVector(gc.tangent, (f - 2.5) * 11));
    }
    flareInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.55, 1.4, 5.5, 6),
      new THREE.MeshBasicMaterial({ color: 0xc9a227, transparent: true, opacity: 0.42, depthWrite: false }),
      flarePositions.length
    );
    materialCount++;
    group.add(flareInst);
  }

  const confettiCount = !isLow ? (isHigh ? 90 : 48) : 0;
  let confettiInst: THREE.InstancedMesh | null = null;
  const confettiState: Array<{ x: number; y: number; z: number; vx: number; vy: number; vz: number }> = [];
  if (confettiCount > 0) {
    const cMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    materialCount++;
    confettiInst = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.32, 0.22), cMat, confettiCount);
    const cfColors = [0xc9a227, 0xf5f2ea, 0xe10600, 0x38bdf8, 0xfacc15];
    for (let c = 0; c < confettiCount; c++) {
      confettiState.push({
        x: straightCenter.x + ((c * 37) % 18) - 9,
        y: straightCenter.y + 6 + (c % 10) * 1.1,
        z: straightCenter.z + ((c * 53) % 18) - 9,
        vx: (((c * 19) % 11) - 5) * 0.85,
        vy: 3.5 + (c % 6) * 0.9,
        vz: (((c * 29) % 11) - 5) * 0.85,
      });
      confettiInst.setColorAt(c, colorObj.setHex(cfColors[c % cfColors.length]));
    }
    if (confettiInst.instanceColor) confettiInst.instanceColor.needsUpdate = true;
    confettiInst.visible = false;
    group.add(confettiInst);
  }

  // Biome-Specific Scenery + 3-LOD Instanced Trees (400 / 1000 / 2000 / 3500) + 12-Variant Buildings
  const vegTex = getVegetationBillboardTexture(track.biome, quality, anisotropy);
  const vegBillboardMat = new THREE.MeshBasicMaterial({
    map: vegTex,
    alphaTest: 0.44,
    transparent: false,
    side: THREE.DoubleSide,
  });
  materialCount++;

  const addTreesAndBillboards = (_count: number, minRadius: number, _foliageColor: number, cypress = false) => {
    const targetTrees = getTargetTreeCountForQuality(quality);
    const rng = createSeededRng(track.id.length * 9187 + Math.round(minRadius));
    const speciesPool: TreeSpecies[] = cypress
      ? ['poplar', 'pine', 'broadleaf', 'bush', 'dead']
      : ['pine', 'broadleaf', 'broadleaf', 'poplar', 'bush', 'dead'];
    const tintPool = [0x2d5a27, 0x3a6b31, 0x244c22, 0x457538, 0x325e2e, 0x5c5346];
    const placements: TreePlacement[] = [];
    let attempts = 0;
    while (placements.length < targetTrees && attempts < targetTrees * 7) {
      attempts++;
      const bandRoll = rng();
      const rMin = bandRoll < 0.45 ? halfWidth + 24 : bandRoll < 0.8 ? minRadius * 0.55 : minRadius * 0.95;
      const rMax = bandRoll < 0.45 ? minRadius * 0.65 : bandRoll < 0.8 ? minRadius + 180 : minRadius + 460;
      const rad = rMin + rng() * Math.max(40, rMax - rMin);
      const ang = rng() * Math.PI * 2;
      const tx = trackCenterX + Math.cos(ang) * rad;
      const tz = trackCenterZ + Math.sin(ang) * rad;
      if (!isClearOfTrack(tx, tz, halfWidth + 18)) continue;
      const sp = speciesPool[Math.floor(rng() * speciesPool.length)];
      placements.push({
        x: tx,
        y: groundY - 0.15,
        z: tz,
        scale: 0.82 + rng() * 0.56,
        yaw: rng() * Math.PI * 2,
        species: sp,
        tint: sp === 'dead' ? 0x6b5e4c : tintPool[Math.floor(rng() * 5)],
      });
    }
    const tRes = buildInstancedTrees(group, culler, placements, vegTex, windUniform, 4);
    materialCount += tRes.materialCount;
    instancedDisposables.push(...tRes.disposables);
  };

  const addPerimeterBuildings = (bCount: number, baseRad: number, palette: number[]) => {
    const rng = createSeededRng(track.id.length * 4421 + bCount);
    const placements: BuildingPlacement[] = [];
    for (let i = 0; i < bCount * 3 && placements.length < bCount; i++) {
      const ang = rng() * Math.PI * 2;
      const rad = baseRad + rng() * 260;
      const bx = trackCenterX + Math.cos(ang) * rad;
      const bz = trackCenterZ + Math.sin(ang) * rad;
      if (!isClearOfTrack(bx, bz, halfWidth + 28)) continue;
      placements.push({
        x: bx,
        y: groundY - 0.5,
        z: bz,
        w: 14 + rng() * 22,
        h: 18 + rng() * 58,
        d: 14 + rng() * 22,
        yaw: rng() * Math.PI * 2,
        variant: i % 12,
        color: palette[i % palette.length],
        emissive: timeOfDay === 'Evening' ? 0.35 + rng() * 0.65 : 0.08 + rng() * 0.2,
      });
    }
    const bRes = buildInstancedBuildings(group, culler, placements, timeOfDay === 'Evening', 3);
    materialCount += bRes.materialCount;
    instancedDisposables.push(...bRes.disposables);
  };

  let worldSurroundingsUpdate: ((elapsedSec: number) => void) | null = null;
  if (track.biome === 'night-marina') {
    // Tokyo: Neon window towers + neon light strips + light cones
    const towerCount = isLow ? 16 : isHigh ? 42 : 28;
    const towerTex = getNightWindowTowerTexture(quality, anisotropy);
    const towerGeo = new THREE.BoxGeometry(50, 210, 50);
    const towerMat = new THREE.MeshStandardMaterial({
      map: towerTex,
      emissiveMap: towerTex,
      emissive: new THREE.Color(0x93c5fd),
      emissiveIntensity: 0.75,
      roughness: 0.35,
      metalness: 0.55,
    });
    materialCount++;
    const towers = new THREE.InstancedMesh(towerGeo, towerMat, towerCount);
    for (let i = 0; i < towerCount; i++) {
      const ang = (i / towerCount) * Math.PI * 2;
      const rad = maxRadius + 150 + (i % 4) * 105;
      const hScale = 0.55 + ((i * 7) % 10) * 0.14;
      dummy.position.set(trackCenterX + Math.cos(ang) * rad, (210 * hScale) / 2 - 1, trackCenterZ + Math.sin(ang) * rad);
      dummy.rotation.set(0, ang, 0);
      dummy.scale.set(1, hScale, 1);
      dummy.updateMatrix();
      towers.setMatrixAt(i, dummy.matrix);
    }
    towers.instanceMatrix.needsUpdate = true;
    group.add(towers);

    // Night floodlight beams around circuit
    if (!isLow) {
      const coneGeo = new THREE.ConeGeometry(4.2, 11.0, 10, 1, true);
      const coneMat = new THREE.MeshBasicMaterial({
        color: 0xffe8b8,
        transparent: true,
        opacity: 0.09,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      materialCount++;
      const beamCount = 24;
      const beams = new THREE.InstancedMesh(coneGeo, coneMat, beamCount);
      for (let b = 0; b < beamCount; b++) {
        const sIdx = Math.floor((b / beamCount) * sampleCount);
        const p = samples[sIdx];
        const r = binormals[sIdx];
        const side = b % 2 === 0 ? 1 : -1;
        dummy.position.copy(p).addScaledVector(r, side * (halfWidth + 4.4));
        dummy.position.y += 3.6;
        dummy.rotation.set(0, 0, side * 0.25);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        beams.setMatrixAt(b, dummy.matrix);
      }
      beams.instanceMatrix.needsUpdate = true;
      group.add(beams);
    }
  } else if (track.biome === 'alpine') {
    // MONZA / ALPINE QUALITY SAMPLE:
    // 1. Distant Layered Snow-Capped Italian Prealps / Grigne Horizon Massif (3.8 - 4.7 km out, rises from 5.4km valley floor)
    const ridgeSegments = isLow ? 80 : 144;
    const ridgeGeo = new THREE.CylinderGeometry(maxRadius + 2950, maxRadius + 3450, 1, ridgeSegments, 6, true);
    {
      const posAttr = ridgeGeo.getAttribute('position') as THREE.BufferAttribute;
      const vCols = new Float32Array(posAttr.count * 3);
      const col = new THREE.Color();
      for (let i = 0; i < posAttr.count; i++) {
        const vx = posAttr.getX(i);
        const vy = posAttr.getY(i);
        const vz = posAttr.getZ(i);
        const ang = Math.atan2(vz, vx);
        const bandNorm = THREE.MathUtils.clamp(vy + 0.5, 0, 1); // 0 = base, 1 = ridge crest
        const northMassif = THREE.MathUtils.clamp(-Math.sin(ang) * 0.55 + 0.65, 0.28, 1.15);
        const harmonic =
          0.42 +
          0.24 * Math.sin(ang * 5.0 + 0.4) +
          0.18 * Math.cos(ang * 13.0 - 1.1) +
          0.11 * Math.sin(ang * 27.0 + 2.2) +
          0.07 * Math.cos(ang * 43.0 - 0.6);
        const crestHeight = (165 + harmonic * 340) * northMassif;
        const radialWobble = 1 + 0.1 * Math.sin(ang * 9.0 + 1.5) * bandNorm;
        const yWorld = groundY + 18 + bandNorm * crestHeight;
        posAttr.setXYZ(i, vx * radialWobble, yWorld, vz * radialWobble);

        // Conifer foothills -> cool Dolomite granite -> crisp snowcap ridge
        if (bandNorm < 0.36) {
          col.setHex(0x213524);
        } else if (bandNorm < 0.72) {
          col.setHex(0x475563).lerp(colorObj.setHex(0x5b6a7a), (bandNorm - 0.36) / 0.36);
        } else {
          col.setHex(0x738294).lerp(colorObj.setHex(0xdde7f3), Math.pow((bandNorm - 0.72) / 0.28, 0.85));
        }
        vCols[i * 3] = col.r;
        vCols[i * 3 + 1] = col.g;
        vCols[i * 3 + 2] = col.b;
      }
      ridgeGeo.setAttribute('color', new THREE.BufferAttribute(vCols, 3));
      ridgeGeo.computeVertexNormals();
    }
    const ridgeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.92,
      metalness: 0.02,
      side: THREE.DoubleSide,
      vertexColors: true,
    });
    materialCount++;
    const ridgeMesh = new THREE.Mesh(ridgeGeo, ridgeMat);
    ridgeMesh.position.set(trackCenterX, 0, trackCenterZ);
    group.add(ridgeMesh);

    // 2-4. Surroundings: Monza uses real aligned OpenStreetMap landuse (buildings, parking, forests, roads/paths, Sopraelevata)
    const isClearOfStructures = (wx: number, wz: number): boolean => {
      if (!isClearOfTrack(wx, wz, halfWidth + 15.5)) return false;
      if (!isClearOfExclusion(wx, wz)) return false;
      if (Math.hypot(wx - straightCenter.x, wz - straightCenter.z) < 42) return false;
      for (let si = 0; si < standPositions.length; si++) {
        const sp = standPositions[si];
        const standClearR = Math.max(36, (standQueue[si]?.length ?? 46) * 0.58 + 14);
        const dx = wx - sp.x;
        const dz = wz - sp.z;
        if (dx * dx + dz * dz < standClearR * standClearR) return false;
      }
      return true;
    };

    if (isMonza) {
      const osmStats = buildWorldSurroundings({
        group,
        data: MONZA_OSM_WORLD,
        terrainY,
        isClearOfTrack,
        isClearOfStructures,
        halfWidth,
        trackCenterX,
        trackCenterZ,
        groundY,
        quality,
        timeOfDay,
        weather,
        anisotropy,
        pushPiece,
        ownedTextures: localTextures,
        culler,
        windUniform,
        treeBillboardTex: vegTex,
        disposables: instancedDisposables,
      });
      materialCount += osmStats.materialCount;
      worldSurroundingsUpdate = osmStats.updateSurroundings;
    } else {
      // Historic Banked Oval ("Sopraelevata") Landmark in verified clear parkland sector
      let ovalPos: THREE.Vector3 | null = null;
      for (let rad = maxRadius * 0.45; rad <= maxRadius * 1.12 && !ovalPos; rad += 65) {
        for (let stepA = 0; stepA < 16; stepA++) {
          const ang = (stepA / 16) * Math.PI * 2;
          const tx = trackCenterX + Math.cos(ang) * rad;
          const tz = trackCenterZ + Math.sin(ang) * rad;
          if (isClearOfTrack(tx, tz, halfWidth + 68)) {
            ovalPos = new THREE.Vector3(tx, terrainY(tx, tz), tz);
            break;
          }
        }
      }
      if (ovalPos) {
        const concreteArchMat = new THREE.MeshStandardMaterial({ color: 0x7b7870, roughness: 0.86, metalness: 0.04 });
        const oldDeckMat = new THREE.MeshStandardMaterial({ color: 0x575753, roughness: 0.9, side: THREE.DoubleSide });
        materialCount += 2;
        const bankSegs = isLow ? 8 : 16;
        const bankRadius = 46;
        const deckGeo = new THREE.BoxGeometry(10.5, 0.55, 11.2);
        const pierGeo = new THREE.BoxGeometry(1.4, 8.2, 2.2);
        const decks = new THREE.InstancedMesh(deckGeo, oldDeckMat, bankSegs);
        const piers = new THREE.InstancedMesh(pierGeo, concreteArchMat, bankSegs);
        const baseTheta = Math.atan2(trackCenterZ - ovalPos.z, trackCenterX - ovalPos.x);
        for (let b = 0; b < bankSegs; b++) {
          const a = baseTheta - 0.75 + (b / Math.max(1, bankSegs - 1)) * 1.5;
          const dx = ovalPos.x + Math.cos(a) * bankRadius;
          const dz = ovalPos.z + Math.sin(a) * bankRadius;
          const gy = terrainY(dx, dz);
          const yaw = -a;
          dummy.position.set(dx, gy + 5.6, dz);
          dummy.rotation.set(0, yaw, -0.58);
          dummy.scale.setScalar(1);
          dummy.updateMatrix();
          decks.setMatrixAt(b, dummy.matrix);

          dummy.position.set(dx, gy + 3.2, dz);
          dummy.rotation.set(0, yaw, 0);
          dummy.updateMatrix();
          piers.setMatrixAt(b, dummy.matrix);
        }
        decks.instanceMatrix.needsUpdate = true;
        piers.instanceMatrix.needsUpdate = true;
        group.add(decks, piers);
      }

      // Terracotta Hip-Roofed Italian Parkland Villas (grounded on terrainY!)
      const villaMat = new THREE.MeshStandardMaterial({ color: 0xd9b68e, roughness: 0.8 });
      const terraMat = new THREE.MeshStandardMaterial({ color: 0xa64935, roughness: 0.78 });
      materialCount += 2;
      const villaSpots: THREE.Vector3[] = [];
      for (let v = 0; v < 24 && villaSpots.length < (isLow ? 8 : 14); v++) {
        const ang = (v / 24) * Math.PI * 2 + 0.25;
        const rad = 110 + ((v * 137) % Math.max(160, Math.round(maxRadius * 1.05)));
        const vx = trackCenterX + Math.cos(ang) * rad;
        const vz = trackCenterZ + Math.sin(ang) * rad;
        if (isClearOfTrack(vx, vz, halfWidth + 32)) {
          villaSpots.push(new THREE.Vector3(vx, terrainY(vx, vz), vz));
        }
      }
      if (villaSpots.length > 0) {
        const villas = new THREE.InstancedMesh(new THREE.BoxGeometry(15, 8.2, 11), villaMat, villaSpots.length);
        const roofs = new THREE.InstancedMesh(new THREE.ConeGeometry(10.8, 3.6, 4), terraMat, villaSpots.length);
        villaSpots.forEach((vp, idx) => {
          const yaw = (idx * 0.9) % Math.PI;
          dummy.position.set(vp.x, vp.y + 4.1, vp.z);
          dummy.rotation.set(0, yaw, 0);
          dummy.scale.setScalar(1);
          dummy.updateMatrix();
          villas.setMatrixAt(idx, dummy.matrix);

          dummy.position.set(vp.x, vp.y + 9.9, vp.z);
          dummy.rotation.set(0, yaw + Math.PI / 4, 0);
          dummy.updateMatrix();
          roofs.setMatrixAt(idx, dummy.matrix);
        });
        villas.instanceMatrix.needsUpdate = true;
        roofs.instanceMatrix.needsUpdate = true;
        group.add(villas, roofs);
      }

      // Parkland Forest Groves & Cypress Boulevards
      const nearGroves: Array<{ x: number; y: number; z: number; s: number; rot: number; isCypress: boolean; shade: number }> = [];
      const farBillboards: Array<{ x: number; y: number; z: number; s: number; rot: number }> = [];
      const nearCap = isLow ? 0 : isHigh ? 170 : 96;
      const farCap = isLow ? 40 : isHigh ? 95 : 65;
      const treePal = [0x1c4023, 0x26522b, 0x316132, 0x17331d, 0x224927];

      const stride = Math.max(6, Math.floor(sampleCount / 85));
      for (let i = 0; i < sampleCount && nearGroves.length + farBillboards.length < nearCap + farCap; i += stride) {
        const s = samples[i];
        const b = binormals[i];
        const t = tangents[i];
        for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
          const side = sideIdx === 0 ? -1 : 1;
          for (let row = 0; row < 2; row++) {
            const latDist = halfWidth + 19 + row * 22 + ((i * 7 + row * 13) % 14);
            const wx = s.x + b.x * side * latDist + t.x * (((i * 19 + row * 5) % 15) - 7);
            const wz = s.z + b.z * side * latDist + t.z * (((i * 19 + row * 5) % 15) - 7);
            if (!isClearOfStructures(wx, wz)) continue;
            const wy = terrainY(wx, wz);
            const sc = 0.88 + ((i * 11 + sideIdx * 3 + row * 7) % 5) * 0.2;
            const isCypress = (i + row + sideIdx) % 3 === 0;
            if (!isLow && row === 0 && nearGroves.length < nearCap) {
              nearGroves.push({ x: wx, y: wy, z: wz, s: sc, rot: i * 0.71 + row, isCypress, shade: treePal[(i + row) % treePal.length] });
            } else if (farBillboards.length < farCap) {
              farBillboards.push({ x: wx, y: wy, z: wz, s: sc * 1.15, rot: i * 0.53 });
            }
          }
        }
      }

      if (nearGroves.length > 0) {
        const trunkGeo = new THREE.CylinderGeometry(0.32, 0.52, 4.6, 5);
        const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b382a, roughness: 0.9 });
        const cypressGeo = new THREE.ConeGeometry(1.65, 11.8, 7);
        const oakGeo = new THREE.DodecahedronGeometry(3.4, 0);
        const foliageMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, flatShading: true });
        materialCount += 2;

        const halves: Array<typeof nearGroves> = [[], []];
        nearGroves.forEach((tr) => {
          halves[tr.z >= trackCenterZ ? 1 : 0].push(tr);
        });

        halves.forEach((qList) => {
          if (qList.length === 0) return;
          const cyps = qList.filter((x) => x.isCypress);
          const oaks = qList.filter((x) => !x.isCypress);

          const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, qList.length);
          let cMinX = Infinity, cMaxX = -Infinity, cMinZ = Infinity, cMaxZ = -Infinity;
          qList.forEach((tr, idx) => {
            if (tr.x < cMinX) cMinX = tr.x; if (tr.x > cMaxX) cMaxX = tr.x;
            if (tr.z < cMinZ) cMinZ = tr.z; if (tr.z > cMaxZ) cMaxZ = tr.z;
            dummy.position.set(tr.x, tr.y + 2.1 * tr.s, tr.z);
            dummy.rotation.set(0, tr.rot, 0);
            dummy.scale.setScalar(tr.s);
            dummy.updateMatrix();
            trunks.setMatrixAt(idx, dummy.matrix);
          });
          const qCenter = new THREE.Vector3((cMinX + cMaxX) * 0.5, groundY + 5, (cMinZ + cMaxZ) * 0.5);
          const qRad = Math.hypot((cMaxX - cMinX) * 0.5, (cMaxZ - cMinZ) * 0.5) + 25;
          trunks.instanceMatrix.needsUpdate = true;
          trunks.boundingSphere = new THREE.Sphere(qCenter.clone(), qRad);
          group.add(trunks);

          if (cyps.length > 0) {
            const cMesh = new THREE.InstancedMesh(cypressGeo, foliageMat, cyps.length);
            cyps.forEach((tr, idx) => {
              dummy.position.set(tr.x, tr.y + 7.8 * tr.s, tr.z);
              dummy.rotation.set(0, tr.rot, 0);
              dummy.scale.setScalar(tr.s);
              dummy.updateMatrix();
              cMesh.setMatrixAt(idx, dummy.matrix);
              cMesh.setColorAt(idx, colorObj.setHex(tr.shade));
            });
            cMesh.instanceMatrix.needsUpdate = true;
            if (cMesh.instanceColor) cMesh.instanceColor.needsUpdate = true;
            cMesh.boundingSphere = new THREE.Sphere(qCenter.clone(), qRad);
            group.add(cMesh);
          }
          if (oaks.length > 0) {
            const oMesh = new THREE.InstancedMesh(oakGeo, foliageMat, oaks.length);
            oaks.forEach((tr, idx) => {
              dummy.position.set(tr.x, tr.y + 6.4 * tr.s, tr.z);
              dummy.rotation.set(0, tr.rot, 0);
              dummy.scale.set(tr.s * 1.15, tr.s * 0.82, tr.s * 1.15);
              dummy.updateMatrix();
              oMesh.setMatrixAt(idx, dummy.matrix);
              oMesh.setColorAt(idx, colorObj.setHex(tr.shade));
            });
            oMesh.instanceMatrix.needsUpdate = true;
            if (oMesh.instanceColor) oMesh.instanceColor.needsUpdate = true;
            oMesh.boundingSphere = new THREE.Sphere(qCenter.clone(), qRad);
            group.add(oMesh);
          }
        });
      }

      if (farBillboards.length > 0) {
        const billGeo = new THREE.PlaneGeometry(10.2, 12.2);
        const bills = new THREE.InstancedMesh(billGeo, vegBillboardMat, farBillboards.length * 2);
        farBillboards.forEach((fp, idx) => {
          const y = fp.y + 5.8 * fp.s;
          dummy.position.set(fp.x, y, fp.z);
          dummy.scale.setScalar(fp.s);
          dummy.rotation.set(0, fp.rot, 0);
          dummy.updateMatrix();
          bills.setMatrixAt(idx * 2, dummy.matrix);

          dummy.rotation.set(0, fp.rot + Math.PI / 2, 0);
          dummy.updateMatrix();
          bills.setMatrixAt(idx * 2 + 1, dummy.matrix);
        });
        bills.instanceMatrix.needsUpdate = true;
        group.add(bills);
      }
    }
  } else if (track.biome === 'cliffs') {
    // Monaco: Harbor yachts + hillside apartments + lit tunnel arch section!
    const hullMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3, metalness: 0.2 });
    const deckMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4 });
    materialCount += 2;
    const yachtCount = isLow ? 6 : 14;
    const hulls = new THREE.InstancedMesh(new THREE.BoxGeometry(8, 3.2, 26), hullMat, yachtCount);
    const cabins = new THREE.InstancedMesh(new THREE.BoxGeometry(5.6, 3.0, 14), deckMat, yachtCount);
    for (let y = 0; y < yachtCount; y++) {
      const ang = -0.7 + (y / yachtCount) * 2.2;
      const rad = maxRadius + 215 + (y % 3) * 48;
      const x = trackCenterX + Math.cos(ang) * rad;
      const z = trackCenterZ + Math.sin(ang) * rad;
      dummy.position.set(x, groundY + 1.4, z);
      dummy.rotation.set(0, ang + Math.PI / 2, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      hulls.setMatrixAt(y, dummy.matrix);
      dummy.position.set(x, groundY + 4.1, z);
      dummy.updateMatrix();
      cabins.setMatrixAt(y, dummy.matrix);
    }
    hulls.instanceMatrix.needsUpdate = true;
    cabins.instanceMatrix.needsUpdate = true;
    group.add(hulls, cabins);

    // Monaco Hillside Riviera blocks & Fast Tunnel Section
    const hillMat = new THREE.MeshStandardMaterial({ color: 0x9c826b, roughness: 0.72 });
    materialCount++;
    const blocks = new THREE.InstancedMesh(new THREE.BoxGeometry(22, 34, 18), hillMat, 16);
    for (let b = 0; b < 16; b++) {
      const ang = 2.0 + (b / 16) * 2.6;
      const rad = maxRadius + 135 + (b % 3) * 52;
      dummy.position.set(trackCenterX + Math.cos(ang) * rad, groundY + 17 + (b % 3) * 8, trackCenterZ + Math.sin(ang) * rad);
      dummy.rotation.set(0, ang, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      blocks.setMatrixAt(b, dummy.matrix);
    }
    blocks.instanceMatrix.needsUpdate = true;
    group.add(blocks);

    // Monaco Tunnel Section (merged into static chunks!)
    const tunStart = Math.floor(sampleCount * 0.65);
    const tunLen = Math.max(8, Math.round((85 / totalLength) * sampleCount));
    const archMat = new THREE.MeshStandardMaterial({ color: 0x1e2430, roughness: 0.7 });
    const stripLightMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });
    const archGeo = new THREE.BoxGeometry(track.trackWidth + 9.2, 0.75, 5.4);
    const lampGeo = new THREE.BoxGeometry(2.6, 0.14, 3.8);
    materialCount += 2;
    for (let k = 0; k < tunLen; k += 2) {
      const idx = (tunStart + k) % sampleCount;
      const p = samples[idx];
      const t = tangents[idx];
      const yaw = Math.atan2(t.x, t.z);
      pushPiece(archGeo, archMat, p.x, p.y + 6.4, p.z, 0, yaw, 0);
      pushPiece(lampGeo, stripLightMat, p.x, p.y + 6.0, p.z, 0, yaw, 0);
    }
    addTreesAndBillboards(55, maxRadius + 115, 0x2a4e2b);
    addPerimeterBuildings(isLow ? 28 : 54, maxRadius + 95, [0xdcc29e, 0xe2e8f0, 0x64748b, 0x94a3b8]);
  } else if (track.biome === 'desert') {
    // Abu Dhabi: Sand dunes, glowing marina hotel towers & sunset marina lights
    const duneMat = new THREE.MeshStandardMaterial({ color: 0x8a6440, roughness: 0.95, flatShading: true });
    materialCount++;
    const dunes = new THREE.InstancedMesh(new THREE.CylinderGeometry(76, 145, 96, 8), duneMat, isLow ? 10 : 22);
    for (let d = 0; d < (isLow ? 10 : 22); d++) {
      const ang = (d / 22) * Math.PI * 2;
      const rad = maxRadius + 240 + (d % 4) * 140;
      dummy.position.set(trackCenterX + Math.cos(ang) * rad, 42, trackCenterZ + Math.sin(ang) * rad);
      dummy.rotation.set(0, ang, 0);
      dummy.scale.set(1.2, 0.65 + (d % 3) * 0.25, 1);
      dummy.updateMatrix();
      dunes.setMatrixAt(d, dummy.matrix);
    }
    dunes.instanceMatrix.needsUpdate = true;
    group.add(dunes);

    const glassTowerMat = new THREE.MeshStandardMaterial({
      color: 0x162436,
      emissive: new THREE.Color(0xf97316),
      emissiveIntensity: timeOfDay === 'Evening' ? 0.45 : 0.15,
      metalness: 0.78,
      roughness: 0.2,
    });
    materialCount++;
    const yasTowers = new THREE.InstancedMesh(new THREE.CylinderGeometry(24, 30, 145, 10), glassTowerMat, 12);
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      const rad = maxRadius + 145 + (i % 2) * 85;
      dummy.position.set(trackCenterX + Math.cos(ang) * rad, 70, trackCenterZ + Math.sin(ang) * rad);
      dummy.rotation.set(0, ang, 0);
      dummy.scale.set(1, 0.75 + (i % 3) * 0.25, 1);
      dummy.updateMatrix();
      yasTowers.setMatrixAt(i, dummy.matrix);
    }
    yasTowers.instanceMatrix.needsUpdate = true;
    group.add(yasTowers);
    addTreesAndBillboards(45, maxRadius + 100, 0x3b5c2c);
  } else if (track.biome === 'parkland') {
    // UK: Dense hedgerow perimeter walls + oak parkland clumps
    const hedgeMat = new THREE.MeshStandardMaterial({ color: 0x203b1e, roughness: 0.92 });
    materialCount++;
    const hedgeCount = isLow ? 22 : 48;
    const hedges = new THREE.InstancedMesh(new THREE.BoxGeometry(2.2, 1.8, 18), hedgeMat, hedgeCount);
    let placedHedges = 0;
    for (let h = 0; h < hedgeCount; h++) {
      const idx = Math.floor((h / hedgeCount) * sampleCount);
      const p = samples[idx];
      const r = binormals[idx];
      const t = tangents[idx];
      const side = h % 2 === 0 ? 1 : -1;
      const test = p.clone().addScaledVector(r, side * (halfWidth + 24));
      if (!isClearOfTrack(test.x, test.z, halfWidth + 14)) continue;
      dummy.position.set(test.x, test.y + 0.9, test.z);
      dummy.rotation.set(0, Math.atan2(t.x, t.z), 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      hedges.setMatrixAt(placedHedges++, dummy.matrix);
    }
    hedges.count = placedHedges;
    hedges.instanceMatrix.needsUpdate = true;
    if (placedHedges > 0) group.add(hedges);
    addTreesAndBillboards(125, maxRadius + 85, 0x2d542b);
    addPerimeterBuildings(isLow ? 20 : 42, maxRadius + 140, [0x94a3b8, 0x64748b, 0xcbd5e1]);
  } else {
    // India Coastal: Palm grove + skyline silhouette blocks
    const cityMat = new THREE.MeshStandardMaterial({ color: 0x2a3444, roughness: 0.65, metalness: 0.3 });
    materialCount++;
    const skyline = new THREE.InstancedMesh(new THREE.BoxGeometry(36, 130, 36), cityMat, 14);
    for (let c = 0; c < 14; c++) {
      const ang = 0.2 + (c / 14) * Math.PI * 1.4;
      const rad = maxRadius + 210 + (c % 3) * 85;
      const hs = 0.6 + (c % 4) * 0.28;
      dummy.position.set(trackCenterX + Math.cos(ang) * rad, (130 * hs) / 2, trackCenterZ + Math.sin(ang) * rad);
      dummy.rotation.set(0, ang, 0);
      dummy.scale.set(1, hs, 1);
      dummy.updateMatrix();
      skyline.setMatrixAt(c, dummy.matrix);
    }
    skyline.instanceMatrix.needsUpdate = true;
    group.add(skyline);
    addTreesAndBillboards(105, maxRadius + 85, 0x2e5e2b);
    addPerimeterBuildings(isLow ? 32 : 64, maxRadius + 155, [0x334155, 0x475569, 0x64748b, 0x94a3b8]);
  }

  // Build spatially chunked static geometry groups (wide cull distance prevents straightaway/aerial stand pop-out)
  const chunkHandles: SpatialChunkHandle[] = buildSpatialChunkedGroup(
    group,
    staticChunkPieces,
    trackCenterX,
    trackCenterZ,
    isLow ? 4 : 6,
    isMonza ? (isLow ? 650 : 1450) : isLow ? 220 : 380
  );

  // Atmosphere: Sky Blimp (High), Broadcast Camera Helicopter (Med/High) & Flocking Sky Birds (Med/High)
  let blimpGroup: THREE.Group | null = null;
  let heliGroup: THREE.Group | null = null;
  let heliMainRotor: THREE.Mesh | null = null;
  let heliTailRotor: THREE.Mesh | null = null;

  if (isHigh) {
    blimpGroup = new THREE.Group();
    const blimpMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.4 });
    const blimpBandMat = new THREE.MeshBasicMaterial({ color: 0xe10600 });
    materialCount += 2;
    const hull = new THREE.Mesh(new THREE.SphereGeometry(14, 16, 12), blimpMat);
    hull.scale.set(1, 0.85, 2.8);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(1.2, 12, 10), blimpBandMat);
    fin.position.set(0, 6, -24);
    blimpGroup.add(hull, fin);
    blimpGroup.position.set(trackCenterX, 165, trackCenterZ);
    group.add(blimpGroup);
  }

  if (!isLow) {
    heliGroup = new THREE.Group();
    const hBodyMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3, metalness: 0.4 });
    const hTrimMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.4 });
    const hGlassMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.12, metalness: 0.85 });
    const hRotorMat = new THREE.MeshBasicMaterial({ color: 0x1e293b, transparent: true, opacity: 0.72, side: THREE.DoubleSide });
    materialCount += 4;

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.85, 4.6), hBodyMat);
    const noseGlass = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.3, 1.3), hGlassMat);
    noseGlass.position.set(0, 0.15, 2.5);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.38, 4.65), hTrimMat);
    stripe.position.y = -0.25;
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.55, 5.8), hBodyMat);
    tail.position.set(0, 0.25, -4.8);
    const skidL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 3.6), hGlassMat);
    skidL.position.set(-0.95, -1.25, 0);
    const skidR = skidL.clone();
    skidR.position.x = 0.95;

    heliMainRotor = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.08, 0.42), hRotorMat);
    heliMainRotor.position.set(0, 1.25, 0.2);
    heliTailRotor = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.8, 0.22), hRotorMat);
    heliTailRotor.position.set(0.32, 0.35, -7.5);

    heliGroup.add(cabin, noseGlass, stripe, tail, skidL, skidR, heliMainRotor, heliTailRotor);
    heliGroup.position.set(trackCenterX, 92, trackCenterZ);
    group.add(heliGroup);
  }

  let birdsInst: THREE.InstancedMesh | null = null;
  const birdCount = isHigh ? 28 : quality === 'Medium' ? 14 : 0;
  if (birdCount > 0) {
    const birdMat = new THREE.MeshBasicMaterial({ color: 0x0f172a, side: THREE.DoubleSide });
    materialCount++;
    const birdGeo = new THREE.BoxGeometry(1.4, 0.12, 0.42);
    birdsInst = new THREE.InstancedMesh(birdGeo, birdMat, birdCount);
    group.add(birdsInst);
  }

  // Photoscanned Scenery across all tracks (Medium = light 512px/decimated tier, High/Ultra = full 1K tier; Low = untouched)
  // Loads only the active track's biome-appropriate assets on demand.
  let monzaPhotoDisposed = false;
  const monzaPhotoChunks: Array<{ group: THREE.Group; center: THREE.Vector3; cullSq: number }> = [];
  const monzaPhotoDisposables: Array<{ geometry: THREE.BufferGeometry; material: THREE.Material }> = [];

  if (!isLow) {
    const pbrTier = isHigh ? 'high' : 'med';
    const hasForestFloor = track.biome === 'alpine' || track.biome === 'parkland';
    const hasTrees = track.biome === 'alpine' || track.biome === 'parkland';
    const hasShrubsAndGrass = track.biome !== 'desert';
    const hasRocks = track.biome !== 'night-marina';

    if (hasForestFloor) {
      const groundFloorPbr = getUltraPbrSet('Ground037', 6, 6, anisotropy, pbrTier);
      const floorPatchMat = new THREE.MeshStandardMaterial({
        map: groundFloorPbr.map,
        normalMap: groundFloorPbr.normalMap,
        roughnessMap: groundFloorPbr.roughnessMap,
        roughness: 0.94,
        metalness: 0.0,
        envMapIntensity: 0.25,
      });
      bindUltraPbrKtx2(floorPatchMat, groundFloorPbr, { aoIntensity: 0.65 });
      applyUltraAntiTileShader(floorPatchMat, { macroVariation: 0.12, secondaryScale: 0.43 });
      materialCount += 1;
      const floorGeo = new THREE.CircleGeometry(18, 12);
      floorGeo.rotateX(-Math.PI / 2);
      const floorCount = isHigh ? 28 : 14;
      const floorMatrices: THREE.Matrix4[] = [];
      for (let i = 0; i < floorCount; i++) {
        const idx = Math.floor(((i + 0.35) / floorCount) * sampleCount) % sampleCount;
        const side = i % 2 === 0 ? 1 : -1;
        const p = samples[idx].clone().addScaledVector(binormals[idx], side * (halfWidth + 32 + (i % 3) * 9));
        if (!isClearOfTrack(p.x, p.z, halfWidth + 20) || !isClearOfExclusion(p.x, p.z)) continue;
        dummy.position.set(p.x, p.y - 0.12, p.z);
        dummy.rotation.set(0, (i * 1.37) % (Math.PI * 2), 0);
        dummy.scale.set(1.1 + (i % 3) * 0.35, 1, 0.9 + ((i + 1) % 3) * 0.3);
        dummy.updateMatrix();
        floorMatrices.push(dummy.matrix.clone());
      }
      if (floorMatrices.length > 0) {
        const floorInst = new THREE.InstancedMesh(floorGeo, floorPatchMat, floorMatrices.length);
        floorMatrices.forEach((m, i) => floorInst.setMatrixAt(i, m));
        floorInst.instanceMatrix.needsUpdate = true;
        floorInst.receiveShadow = true;
        group.add(floorInst);
      }
      monzaPhotoDisposables.push({ geometry: floorGeo, material: floorPatchMat });
    }

    if (hasRocks) {
      const rockPbr = getUltraPbrSet('Rock030', 3, 3, anisotropy, pbrTier);
      const rockPatchMat = new THREE.MeshStandardMaterial({
        map: rockPbr.map,
        normalMap: rockPbr.normalMap,
        roughnessMap: rockPbr.roughnessMap,
        roughness: 0.88,
        metalness: 0.02,
        envMapIntensity: 0.3,
      });
      bindUltraPbrKtx2(rockPatchMat, rockPbr, { aoIntensity: 0.7 });
      applyUltraAntiTileShader(rockPatchMat, { macroVariation: 0.12, secondaryScale: 0.47 });
      materialCount += 1;
      const rockOutcropGeo = new THREE.DodecahedronGeometry(2.6, 1);
      const rockOutcropMatrices: THREE.Matrix4[] = [];
      const outcropCount = isHigh ? 24 : 12;
      for (let i = 0; i < outcropCount; i++) {
        const idx = Math.floor(((i + 0.65) / outcropCount) * sampleCount) % sampleCount;
        const side = i % 2 === 0 ? -1 : 1;
        const p = samples[idx].clone().addScaledVector(binormals[idx], side * (halfWidth + 16 + (i % 4) * 5));
        if (!isClearOfTrack(p.x, p.z, halfWidth + 12) || !isClearOfExclusion(p.x, p.z)) continue;
        dummy.position.set(p.x, p.y + 0.35, p.z);
        dummy.rotation.set((i % 3) * 0.25, (i * 2.1) % (Math.PI * 2), 0.15);
        dummy.scale.set(1.2 + (i % 3) * 0.4, 0.55 + (i % 2) * 0.25, 1.0 + ((i + 1) % 3) * 0.35);
        dummy.updateMatrix();
        rockOutcropMatrices.push(dummy.matrix.clone());
      }
      if (rockOutcropMatrices.length > 0) {
        const rockInst = new THREE.InstancedMesh(rockOutcropGeo, rockPatchMat, rockOutcropMatrices.length);
        rockOutcropMatrices.forEach((m, i) => rockInst.setMatrixAt(i, m));
        rockInst.instanceMatrix.needsUpdate = true;
        group.add(rockInst);
      }
      monzaPhotoDisposables.push({ geometry: rockOutcropGeo, material: rockPatchMat });
    }

    // Async load optimized Meshopt + WebP GLB models & instance them in spatial distance-culled chunks
    const SECTOR_COUNT = 8;
    const cullDist = isHigh ? 380 : 240;
    const cullSq = cullDist * cullDist;
    const sectorBuckets: Array<{ group: THREE.Group; sum: THREE.Vector3; count: number }> = Array.from(
      { length: SECTOR_COUNT },
      () => ({ group: new THREE.Group(), sum: new THREE.Vector3(), count: 0 })
    );

    const buildPlacements = (
      total: number,
      minOffset: number,
      spread: number,
      minTrackClearance: number,
      scaleBase: number,
      scaleVar: number,
      alignToTangent = false
    ) => {
      const perSector: THREE.Matrix4[][] = Array.from({ length: SECTOR_COUNT }, () => []);
      for (let i = 0; i < total; i++) {
        // Skip start/finish & pit-lane straight (first/last 6% of lap) for natural props
        const frac = (i + 0.5) / total;
        if (frac < 0.06 || frac > 0.94) continue;
        const idx = Math.floor(frac * sampleCount) % sampleCount;
        const side = i % 2 === 0 ? 1 : -1;
        const distOut = halfWidth + minOffset + ((i * 7) % 10) * (spread / 10);
        const p = samples[idx].clone().addScaledVector(binormals[idx], side * distOut);
        if (!isClearOfTrack(p.x, p.z, halfWidth + minTrackClearance) || !isClearOfExclusion(p.x, p.z)) {
          continue;
        }
        const sc = scaleBase + ((i * 13) % 10) * (scaleVar / 10);
        const tanYaw = Math.atan2(tangents[idx].x, tangents[idx].z);
        dummy.position.set(p.x, p.y - 0.05, p.z);
        dummy.rotation.set(0, alignToTangent ? tanYaw : (i * 1.93) % (Math.PI * 2), 0);
        dummy.scale.setScalar(sc);
        dummy.updateMatrix();
        const sec = Math.min(SECTOR_COUNT - 1, Math.floor(frac * SECTOR_COUNT));
        perSector[sec].push(dummy.matrix.clone());
        sectorBuckets[sec].sum.add(p);
        sectorBuckets[sec].count += 1;
      }
      return perSector;
    };

    const specs: Array<{
      id: MonzaSceneryModelId;
      placements: THREE.Matrix4[][];
    }> = [
      ...(hasTrees
        ? [
            {
              id: 'fir_sapling' as const,
              placements: buildPlacements(isHigh ? 140 : 72, 17, 26, 14, 1.35, 0.85),
            },
          ]
        : []),
      ...(hasShrubsAndGrass
        ? [
            {
              id: 'shrub_01' as const,
              placements: buildPlacements(isHigh ? 110 : 56, 13, 14, 11.5, 1.15, 0.65),
            },
            ...(track.biome !== 'cliffs' && track.biome !== 'night-marina'
              ? [
                  {
                    id: 'grass_medium_01' as const,
                    placements: buildPlacements(isHigh ? 160 : 80, 8.5, 8.0, 8.0, 1.1, 0.55),
                  },
                ]
              : []),
          ]
        : []),
      ...(hasRocks
        ? [
            {
              id: 'rock_moss_set_01' as const,
              placements: buildPlacements(isHigh ? 64 : 32, 11.5, 12, 10.5, 1.05, 0.7),
            },
          ]
        : []),
      {
        id: 'concrete_road_barrier',
        placements: buildPlacements(isHigh ? 36 : 18, 9.5, 4.0, 8.8, 1.0, 0.1, true),
      },
      {
        id: 'old_tyre',
        placements: buildPlacements(isHigh ? 44 : 22, 9.0, 5.0, 8.5, 1.05, 0.25),
      },
    ];

    void Promise.all(
      specs.map(async (spec) => {
        const parts = await loadMonzaSceneryModel(spec.id, quality);
        if (monzaPhotoDisposed || parts.length === 0) return;
        for (let s = 0; s < SECTOR_COUNT; s++) {
          const mats = spec.placements[s];
          if (mats.length === 0) continue;
          parts.forEach((part) => {
            const inst = new THREE.InstancedMesh(part.geometry, part.material, mats.length);
            mats.forEach((m, idx) => inst.setMatrixAt(idx, m));
            inst.instanceMatrix.needsUpdate = true;
            inst.frustumCulled = false;
            sectorBuckets[s].group.add(inst);
            monzaPhotoDisposables.push({ geometry: part.geometry, material: part.material });
          });
        }
      })
    )
      .then(() => {
        if (monzaPhotoDisposed) return;
        sectorBuckets.forEach((b) => {
          if (b.count === 0) return;
          const center = b.sum.divideScalar(b.count);
          group.add(b.group);
          monzaPhotoChunks.push({ group: b.group, center, cullSq });
        });
      })
      .catch(() => {
        // Keep procedural fallback scenery if model load fails
      });
  }

  let lastScreenDrawSec = -10;
  let lastLedDrawSec = -10;
  const _centerTmp = new THREE.Vector3();
  const updateEnvironment = (
    elapsedSec: number,
    playerPos: THREE.Vector3,
    excitement: number,
    lap: number,
    totalLaps: number,
    speedKmh: number,
    raceFinished = false
  ) => {
    windUniform.value = elapsedSec;
    const distFromMainStand = playerPos.distanceTo(straightCenter);
    const waveActive = distFromMainStand < 65 ? (elapsedSec * 1.8) % 6.28 : -1;

    for (let i = 0; i < animatedShaderUniforms.length; i++) {
      animatedShaderUniforms[i].uTime.value = elapsedSec;
      animatedShaderUniforms[i].uExcite.value = excitement;
      animatedShaderUniforms[i].uWavePhase.value = waveActive;
      animatedShaderUniforms[i].uPlayerPos.value.copy(playerPos);
    }

    // Chunk distance culling around player camera/car
    for (let c = 0; c < chunkHandles.length; c++) {
      const ch = chunkHandles[c];
      const dx = ch.center.x - playerPos.x;
      const dz = ch.center.z - playerPos.z;
      ch.group.visible = dx * dx + dz * dz <= ch.cullRadiusSq;
    }

    for (let m = 0; m < monzaPhotoChunks.length; m++) {
      const mc = monzaPhotoChunks[m];
      const dx = mc.center.x - playerPos.x;
      const dz = mc.center.z - playerPos.z;
      mc.group.visible = dx * dx + dz * dz <= mc.cullSq;
    }

    if (ruchSpectatorGroup && !isLow) {
      const isFinal = lap >= totalLaps || raceFinished;
      const bounce = isFinal
        ? 0.22 + Math.abs(Math.sin(elapsedSec * 5.2)) * 0.14
        : Math.max(0, Math.sin(elapsedSec * 3.0)) * 0.05 * excitement;
      ruchSpectatorGroup.position.y = ruchBaseY + bounce;
    }

    if (flareInst) {
      if (elapsedSec < 9.5) {
        flareInst.visible = true;
        const fade = Math.max(0, 1 - elapsedSec / 9.5);
        (flareInst.material as THREE.MeshBasicMaterial).opacity = 0.42 * fade;
        for (let f = 0; f < flarePositions.length; f++) {
          const fp = flarePositions[f];
          const sc = 0.8 + Math.sin(elapsedSec * 4 + f) * 0.18 + (elapsedSec / 9.5) * 0.9;
          dummy.position.set(fp.x, fp.y + 3.2 + elapsedSec * 0.35, fp.z);
          dummy.rotation.set(0, elapsedSec + f, 0);
          dummy.scale.set(sc, sc, sc);
          dummy.updateMatrix();
          flareInst.setMatrixAt(f, dummy.matrix);
        }
        flareInst.instanceMatrix.needsUpdate = true;
      } else {
        flareInst.visible = false;
      }
    }

    if (flashInst && flashPoints.length > 0) {
      for (let f = 0; f < flashPoints.length; f++) {
        const fp = flashPoints[f];
        const pulse = Math.sin(elapsedSec * (9.5 + (f % 5) * 2.1) + f * 3.7);
        const lit = pulse > 0.92;
        dummy.position.copy(fp);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(lit ? 1.0 : 0.001);
        dummy.updateMatrix();
        flashInst.setMatrixAt(f, dummy.matrix);
      }
      flashInst.instanceMatrix.needsUpdate = true;
    }

    if (confettiInst) {
      confettiInst.visible = raceFinished;
      if (raceFinished) {
        for (let c = 0; c < confettiCount; c++) {
          const cs = confettiState[c];
          const t = (elapsedSec * 1.4 + c * 0.13) % 4.0;
          dummy.position.set(
            cs.x + cs.vx * t,
            cs.y + Math.sin(t * Math.PI) * cs.vy * 1.8 - t * 1.2,
            cs.z + cs.vz * t
          );
          dummy.rotation.set(elapsedSec * 4 + c, elapsedSec * 3, c);
          dummy.scale.setScalar(1);
          dummy.updateMatrix();
          confettiInst.setMatrixAt(c, dummy.matrix);
        }
        confettiInst.instanceMatrix.needsUpdate = true;
      }
    }

    if (marshalFlags && !isLow) {
      const mPhase = elapsedSec * (4.5 + excitement * 3.0);
      for (let m = 0; m < marshalCount; m++) {
        const idx = Math.floor(((m + 0.5) / marshalCount) * sampleCount) % sampleCount;
        const p = samples[idx];
        const r = binormals[idx];
        const t = tangents[idx];
        const side = m % 2 === 0 ? 1 : -1;
        _centerTmp.copy(p).addScaledVector(r, side * (halfWidth + 5.6));
        dummy.position.set(_centerTmp.x, _centerTmp.y + 2.55, _centerTmp.z);
        dummy.rotation.set(0, Math.atan2(t.x, t.z), Math.sin(mPhase + m) * 0.35);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        marshalFlags.setMatrixAt(m, dummy.matrix);
      }
      marshalFlags.instanceMatrix.needsUpdate = true;
    }

    if (!isLow && ledCtx && elapsedSec - lastLedDrawSec > 0.18) {
      lastLedDrawSec = elapsedSec;
      ledTex.offset.x = (elapsedSec * 0.09) % 1;
    }

    if (blimpGroup) {
      const ang = elapsedSec * 0.045;
      const rad = Math.max(260, maxRadius * 0.72);
      blimpGroup.position.set(
        trackCenterX + Math.cos(ang) * rad,
        155 + Math.sin(elapsedSec * 0.35) * 6,
        trackCenterZ + Math.sin(ang) * rad
      );
      blimpGroup.rotation.y = -ang;
    }

    if (heliGroup) {
      const hAng = elapsedSec * 0.12 + 1.4;
      const hRad = Math.max(190, maxRadius * 0.44);
      heliGroup.position.set(
        trackCenterX * 0.65 + playerPos.x * 0.35 + Math.cos(hAng) * hRad,
        88 + Math.sin(elapsedSec * 0.6) * 8,
        trackCenterZ * 0.65 + playerPos.z * 0.35 + Math.sin(hAng) * hRad
      );
      heliGroup.rotation.y = -hAng + Math.PI;
      heliGroup.rotation.z = 0.12;
      if (heliMainRotor) heliMainRotor.rotation.y = elapsedSec * 28;
      if (heliTailRotor) heliTailRotor.rotation.x = elapsedSec * 36;
    }

    worldSurroundingsUpdate?.(elapsedSec);

    if (birdsInst) {
      for (let b = 0; b < birdCount; b++) {
        const ang = elapsedSec * 0.14 + (b / birdCount) * Math.PI * 2;
        const rad = 160 + (b % 4) * 55;
        dummy.position.set(
          playerPos.x * 0.25 + trackCenterX * 0.75 + Math.cos(ang) * rad,
          48 + (b % 5) * 9 + Math.sin(elapsedSec * 2.2 + b) * 2.4,
          playerPos.z * 0.25 + trackCenterZ * 0.75 + Math.sin(ang) * rad
        );
        dummy.rotation.set(0, -ang, Math.sin(elapsedSec * 7.5 + b) * 0.28);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        birdsInst.setMatrixAt(b, dummy.matrix);
      }
      birdsInst.instanceMatrix.needsUpdate = true;
    }

    if (spectatorEntries.length > 0) {
      farStrip.visible = playerPos.distanceTo(farStrip.position) > 95;
    }
    if (!isLow && screenObj.ctx && elapsedSec - lastScreenDrawSec > 0.35) {
      lastScreenDrawSec = elapsedSec;
      const ctx = screenObj.ctx;
      ctx.fillStyle = '#090d16';
      ctx.fillRect(0, 0, 256, 128);
      ctx.fillStyle = '#e10600';
      ctx.fillRect(0, 0, 256, 22);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 12px monospace';
      ctx.fillText('LIVE TIMING · GRANDSTAND CAM', 10, 15);
      ctx.fillStyle = '#c9a227';
      ctx.font = 'bold 26px monospace';
      ctx.fillText(`LAP ${lap}/${totalLaps}`, 14, 58);
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 20px monospace';
      ctx.fillText(`${Math.round(speedKmh)} KM/H`, 14, 92);
      // Animated racing replay ribbon on right half of big screen
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(202, 76, 36, 22, 0.2, 0, Math.PI * 2);
      ctx.stroke();
      const dotAng = (elapsedSec * 0.9) % (Math.PI * 2);
      ctx.fillStyle = '#c9a227';
      ctx.beginPath();
      ctx.arc(202 + Math.cos(dotAng) * 36, 76 + Math.sin(dotAng) * 22, 4.5, 0, Math.PI * 2);
      ctx.fill();
      screenObj.tex.needsUpdate = true;
    }
  };

  const dispose = () => {
    monzaPhotoDisposed = true;
    localTextures.forEach((t) => {
      if (!t.userData?.sharedCached) t.dispose();
    });
    monzaPhotoDisposables.forEach((d) => {
      d.geometry.dispose();
      d.material.dispose();
    });
    instancedDisposables.forEach((d) => {
      d.geometry.dispose();
      d.material.dispose();
    });
  };

  return {
    standPositions,
    gravelSampleMask,
    puddleZones,
    materialCount,
    updateEnvironment,
    updateCulling: (camera: THREE.Camera) => culler.update(camera),
    dispose,
  };
}

