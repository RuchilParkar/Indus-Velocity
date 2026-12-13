import * as THREE from 'three';
import { CircuitTrack, GraphicsQuality, TimeOfDay, WeatherMode } from '../types/game';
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
  maxRadius: number;
  trackCenterX: number;
  trackCenterZ: number;
  timeOfDay: TimeOfDay;
  weather: WeatherMode;
  quality: GraphicsQuality;
  anisotropy: number;
  isClearOfTrack: (x: number, z: number, minDist: number) => boolean;
}): TrackEnvironmentController {
  const {
    group,
    track,
    samples,
    tangents,
    binormals,
    totalLength,
    halfWidth,
    groundY,
    maxRadius,
    trackCenterX,
    trackCenterZ,
    timeOfDay,
    weather,
    quality,
    anisotropy,
    isClearOfTrack,
  } = params;

  const isLow = quality === 'Low';
  const isHigh = quality === 'High';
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

  // Gravel trap patches along corner exits using coarse pebble normal map
  const gravelTextures = getGravelTextures(track.biome, quality, anisotropy);
  gravelTextures.map.repeat.set(3, 5);
  gravelTextures.normalMap.repeat.set(3, 5);
  const gravelMat = new THREE.MeshStandardMaterial({
    map: gravelTextures.map,
    normalMap: gravelTextures.normalMap,
    normalScale: new THREE.Vector2(1.1, 1.1),
    roughness: 0.96,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  materialCount++;

  const gravelTrapSpots: Array<{ pos: THREE.Vector3; yaw: number }> = [];
  const gStep = Math.max(6, Math.round((16 / totalLength) * sampleCount));
  for (let i = 0; i < sampleCount; i += gStep) {
    const mask = gravelSampleMask[i];
    if (!mask) continue;
    const side = mask === 1 ? 1 : -1;
    const p = samples[i];
    const r = binormals[i];
    const t = tangents[i];
    gravelTrapSpots.push({
      pos: p.clone().addScaledVector(r, side * (halfWidth + 2.75)),
      yaw: Math.atan2(t.x, t.z),
    });
  }
  if (gravelTrapSpots.length > 0) {
    const gPatchGeo = new THREE.PlaneGeometry(3.05, 16.5);
    gPatchGeo.rotateX(-Math.PI / 2);
    const gravelInst = new THREE.InstancedMesh(gPatchGeo, gravelMat, gravelTrapSpots.length);
    gravelTrapSpots.forEach((gp, idx) => {
      dummy.position.set(gp.pos.x, gp.pos.y + 0.016, gp.pos.z);
      dummy.rotation.set(0, gp.yaw, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      gravelInst.setMatrixAt(idx, dummy.matrix);
    });
    gravelInst.instanceMatrix.needsUpdate = true;
    gravelInst.receiveShadow = true;
    group.add(gravelInst);
  }

  // Wet-weather reflective puddles (High quality only; subtle low-contrast dark glossy sheets on straights)
  const puddleZones: Array<{ x: number; z: number; rx: number; rz: number }> = [];
  if (weather === 'wet' && isHigh) {
    const puddleMat = new THREE.MeshStandardMaterial({
      color: 0x161c24,
      roughness: 0.06,
      metalness: 0.72,
      envMapIntensity: 0.9,
      transparent: true,
      opacity: 0.36,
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
    const stride = Math.max(20, Math.floor(sampleCount / 14));
    for (let i = Math.floor(stride * 0.6); i < sampleCount; i += stride) {
      if (gravelSampleMask[i] !== 0) continue; // Keep puddles off corner kerbs/marks
      const lat = (i % 2 === 0 ? 1 : -1) * halfWidth * 0.42;
      const pos = samples[i].clone().addScaledVector(binormals[i], lat);
      pSpots.push(pos);
      pYaws.push(Math.atan2(tangents[i].x, tangents[i].z));
      puddleZones.push({ x: pos.x, z: pos.z, rx: 4.0, rz: 7.2 });
    }
    if (pSpots.length > 0) {
      const puddles = new THREE.InstancedMesh(pGeo, puddleMat, pSpots.length);
      pSpots.forEach((pt, idx) => {
        dummy.position.set(pt.x, pt.y + 0.036, pt.z);
        dummy.rotation.set(0, pYaws[idx], 0);
        dummy.scale.set(3.4, 1, 6.8);
        dummy.updateMatrix();
        puddles.setMatrixAt(idx, dummy.matrix);
      });
      puddles.instanceMatrix.needsUpdate = true;
      group.add(puddles);
    }
  }

  // Rubber Tyre Stacks along heavy corner barriers & Orange Pit Entry Cones
  const tyreWallTex = getTyreWallTexture(quality, anisotropy);
  const tyreWallMat = new THREE.MeshStandardMaterial({
    map: tyreWallTex,
    roughness: 0.85,
    metalness: 0.05,
  });
  materialCount++;
  const tyreStackGeo = new THREE.CylinderGeometry(0.46, 0.46, 1.05, 10);
  if (gravelTrapSpots.length > 0) {
    const stackCount = Math.min(gravelTrapSpots.length * 2, isLow ? 36 : isHigh ? 140 : 80);
    const stacks = new THREE.InstancedMesh(tyreStackGeo, tyreWallMat, stackCount);
    for (let i = 0; i < stackCount; i++) {
      const gs = gravelTrapSpots[Math.floor((i / stackCount) * gravelTrapSpots.length)];
      const mask = gravelSampleMask[Math.floor((i / stackCount) * sampleCount)] || 1;
      const side = mask === 1 ? 1 : -1;
      const offsetOut = 1.25;
      const fwd = Math.sin(gs.yaw);
      const fwdZ = Math.cos(gs.yaw);
      const rightX = -fwdZ;
      const rightZ = fwd;
      dummy.position.set(
        gs.pos.x + rightX * side * offsetOut + fwd * ((i % 3) - 1) * 1.1,
        gs.pos.y + 0.52,
        gs.pos.z + rightZ * side * offsetOut + fwdZ * ((i % 3) - 1) * 1.1
      );
      dummy.rotation.set(0, gs.yaw, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      stacks.setMatrixAt(i, dummy.matrix);
    }
    stacks.instanceMatrix.needsUpdate = true;
    group.add(stacks);
  }

  // FIA Alpha-Tested Catch Fencing along main straight & major grandstands
  const fenceTex = getCatchFenceTexture(quality, anisotropy);
  const fenceMat = new THREE.MeshStandardMaterial({
    map: fenceTex,
    alphaTest: 0.35,
    transparent: true,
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

  const targetSpectators = isHigh ? 6000 : quality === 'Medium' ? 2500 : 800;
  const spectatorEntries: Array<{ pos: THREE.Vector3; yaw: number; colorHex: number; heightScale: number; phase: number }> = [];
  const flagEntries: Array<{ pos: THREE.Vector3; yaw: number; colorHex: number; phase: number }> = [];
  const flashPoints: THREE.Vector3[] = [];
  const solarisColors = [0xf5f2ea, 0xc9a227, 0xfef3c7, 0xd4af37];
  const erebusColors = [0x1b1b22, 0xb3261e, 0x3f3f46, 0xdc2626];
  const neutralColors = [0xe5e7eb, 0x3b82f6, 0x14b8a6, 0xfacc15, 0x22c55e];

  const standQueue: Array<{
    anchor: THREE.Vector3;
    tangent: THREE.Vector3;
    side: number;
    length: number;
    tiers: number;
    hasRoof: boolean;
    teamBlock: 'solaris' | 'erebus' | 'mixed';
  }> = [
    {
      anchor: straightCenter,
      tangent: straightTan,
      side: -1,
      length: 78,
      tiers: 6,
      hasRoof: true,
      teamBlock: 'solaris',
    },
  ];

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
      const testPt = p.clone().addScaledVector(rVec, side * (halfWidth + 14));
      if (isClearOfTrack(testPt.x, testPt.z, halfWidth + 9)) {
        standQueue.push({
          anchor: p,
          tangent: t,
          side,
          length: major ? 46 : 32,
          tiers: major ? 5 : 4,
          hasRoof: major,
          teamBlock: tb,
        });
      }
    });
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

  standQueue.forEach((cfg, standIdx) => {
    const rVec = new THREE.Vector3().crossVectors(cfg.tangent, up).normalize();
    const standPos = cfg.anchor.clone().addScaledVector(rVec, cfg.side * (halfWidth + 10.2));
    const yaw = Math.atan2(cfg.tangent.x, cfg.tangent.z);
    standPositions.push(standPos);

    const stepDir = -cfg.side;
    for (let t = 0; t < cfg.tiers; t++) {
      const h = 0.95 + t * 1.02;
      pushStandPart(unitBoxGeo, tierMat, standPos, yaw, stepDir * (t * 1.95), h / 2, 0, 0, 0, 0, 2.1, h, cfg.length);
      if (!isLow && t > 0) {
        // Seating bench lip per row
        pushStandPart(unitBoxGeo, stairMat, standPos, yaw, stepDir * (t * 1.95) - stepDir * 0.7, h + 0.14, 0, 0, 0, 0, 0.45, 0.24, cfg.length - 1);
      }
    }

    // Stairways at stand ends
    [-0.42, 0.42].forEach((zFrac) => {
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
    });

    // Track-facing glass balustrade + LED fascia
    pushStandPart(unitBoxGeo, glassFrontMat, standPos, yaw, -stepDir * 1.12, 1.35, 0, 0, 0, 0, 0.12, 0.85, cfg.length);
    pushStandPart(unitBoxGeo, ledMat, standPos, yaw, -stepDir * 1.15, 0.52, 0, 0, 0, 0, 0.14, 0.56, cfg.length);

    if (cfg.hasRoof) {
      const roofH = 1.4 + cfg.tiers * 1.05 + 1.8;
      pushStandPart(unitBoxGeo, canopyMat, standPos, yaw, stepDir * (cfg.tiers * 0.95), roofH, 0, 0, 0, stepDir * -0.14, 11.4, 0.38, cfg.length + 2);
      pushStandPart(unitBoxGeo, standTrimMat, standPos, yaw, -stepDir * 1.8, roofH - 0.8, 0, 0, 0, 0, 0.24, 0.34, cfg.length + 2);
      // Warm interior light bar under roof
      pushStandPart(unitBoxGeo, standWarmInteriorMat, standPos, yaw, stepDir * 1.2, roofH - 0.42, 0, 0, 0, 0, 0.45, 0.14, cfg.length - 4);
      // Support columns
      [-0.44, 0, 0.44].forEach((zf) => {
        pushStandPart(unitColGeo, columnMat, standPos, yaw, stepDir * (cfg.tiers * 1.7), roofH / 2, zf * cfg.length, 0, 0, 0, 1, roofH, 1);
      });
    }

    if (standIdx === 0 || (!isLow && standIdx % 3 === 0)) {
      pushStandPart(fenceGeo, fenceMat, standPos, yaw, -stepDir * 5.2, 2.25, 0, 0, Math.PI / 2, 0, cfg.length / 54, 1, 1);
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
                : frac < 0.35
                  ? solarisColors
                  : frac > 0.65
                    ? erebusColors
                    : neutralColors;
          const colorHex = pal[(c * 13 + t * 7 + standIdx) % pal.length];
          const heightScale = 0.88 + ((c * 17 + t * 5) % 9) * 0.032;
          const phase = (c * 0.73 + t * 1.19 + standIdx * 0.5) % (Math.PI * 2);
          spectatorEntries.push({
            pos: worldPt,
            yaw: yaw + (cfg.side < 0 ? -Math.PI / 2 : Math.PI / 2),
            colorHex,
            heightScale,
            phase,
          });
          if (spectatorEntries.length % 26 === 0) {
            flagEntries.push({ pos: worldPt, yaw, colorHex, phase });
          }
          if (!isLow && (standIdx < 4 || t === cfg.tiers - 1) && c % 14 === 0 && flashPoints.length < 28) {
            flashPoints.push(worldPt.clone().add(new THREE.Vector3(0, 1.35, 0)));
          }
        }
      }
    }
  });

  // Render Animated Spectators via 1 InstancedMesh (Mexican Wave + Proximity + Final Lap stand in vertex shader!)
  let spectatorInst: THREE.InstancedMesh | null = null;
  if (spectatorEntries.length > 0) {
    const specGeo = createMergedSpectatorGeometry();
    const specAtlas = getSpectatorAtlasTexture(quality, anisotropy);
    const seedAttr = new Float32Array(spectatorEntries.length * 2);

    const specMat = new THREE.MeshStandardMaterial({
      map: specAtlas,
      color: 0xffffff,
      roughness: 0.7,
      metalness: 0.04,
    });
    if (!isLow) {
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
            float nearBoost = smoothstep(55.0, 8.0, pDist);
            float exciteNow = clamp(uExcite + nearBoost * 0.48, 0.1, 1.25);
            float mexWave = uWavePhase >= 0.0 ? max(0.0, sin((aSeed.y * 1.4 - uWavePhase) * 2.4)) * 0.34 : 0.0;
            float animAmp = (0.04 + 0.16 * exciteNow) * clamp(position.y, 0.0, 1.2);
            float hop = max(0.0, sin(uTime * (4.4 + aSeed.x * 2.4 + nearBoost * 3.0) + aSeed.y)) * animAmp + mexWave * clamp(position.y, 0.0, 1.0);
            transformed.y = transformed.y * (0.88 + aSeed.x * 0.24) + hop;
            transformed.x += sin(uTime * 3.4 + aSeed.y) * 0.05 * exciteNow * clamp(position.y, 0.0, 1.0);`
          );
      };
    }
    materialCount++;

    spectatorInst = new THREE.InstancedMesh(specGeo, specMat, spectatorEntries.length);
    spectatorEntries.forEach((sp, idx) => {
      dummy.position.copy(sp.pos);
      dummy.rotation.set(0, sp.yaw, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      spectatorInst!.setMatrixAt(idx, dummy.matrix);
      spectatorInst!.setColorAt(idx, colorObj.setHex(sp.colorHex));
      seedAttr[idx * 2] = (sp.heightScale - 0.88) / 0.28;
      seedAttr[idx * 2 + 1] = sp.phase;
    });
    specGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seedAttr, 2));
    spectatorInst.instanceMatrix.needsUpdate = true;
    if (spectatorInst.instanceColor) spectatorInst.instanceColor.needsUpdate = true;
    group.add(spectatorInst);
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

  // Crowd Waving Flags (Solaris & Erebus team banners + national colors)
  if (flagEntries.length > 0) {
    const flagGeo = new THREE.PlaneGeometry(1.15, 0.76, 4, 1);
    flagGeo.translate(0.57, 0, 0);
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
            transformed.z += sin(uTime * (5.5 + uExcite * 3.5) + transformed.x * 4.5) * 0.15 * transformed.x;`
          );
      };
    }
    materialCount++;
    const flags = new THREE.InstancedMesh(flagGeo, flagMat, flagEntries.length);
    flagEntries.forEach((f, idx) => {
      dummy.position.set(f.pos.x, f.pos.y + 1.38, f.pos.z);
      dummy.rotation.set(0, f.yaw + 0.3, 0.12);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      flags.setMatrixAt(idx, dummy.matrix);
      flags.setColorAt(idx, colorObj.setHex(f.colorHex));
    });
    flags.instanceMatrix.needsUpdate = true;
    if (flags.instanceColor) flags.instanceColor.needsUpdate = true;
    group.add(flags);
  }

  // Far Crowd Billboard Strip LOD along outermost rim behind main stand
  const stripTex = getSponsorBannerTexture(0, quality, anisotropy);
  const farStrip = new THREE.Mesh(new THREE.PlaneGeometry(92, 4.2), crowdLodMat);
  farStrip.material.map = stripTex;
  farStrip.material.needsUpdate = true;
  farStrip.position.copy(straightCenter).addScaledVector(straightRight, -(halfWidth + 24));
  farStrip.position.y += 4.6;
  farStrip.rotation.y = Math.atan2(straightTan.x, straightTan.z) + Math.PI / 2;
  group.add(farStrip);

  // Pit-Wall Team Crew (Solaris white/gold & Erebus black/red standing on pit wall)
  {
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

  // Trackside Original Sponsor Ad Boards + LED Ad Strips (batched into spatial chunks!)
  const boardGeo = new THREE.BoxGeometry(0.16, 1.45, 7.5);
  const boardStride = isLow ? 38 : 22;
  const sponsorMats = (isLow ? [0] : [0, 1, 2, 3]).map((v) => {
    materialCount++;
    return new THREE.MeshBasicMaterial({ map: getSponsorBannerTexture(v, quality, anisotropy) });
  });
  for (let i = 10, bIdx = 0; i < sampleCount - 10; i += boardStride, bIdx++) {
    if (bIdx > (isLow ? 8 : 16)) break;
    const p = samples[i];
    const t = tangents[i];
    const rVec = binormals[i];
    const side = bIdx % 2 === 0 ? 1 : -1;
    const bp = p.clone().addScaledVector(rVec, side * (halfWidth + 4.95));
    pushPiece(boardGeo, bIdx % 3 === 0 ? ledMat : sponsorMats[bIdx % sponsorMats.length], bp.x, bp.y + 1.45, bp.z, 0, Math.atan2(t.x, t.z), 0);
  }

  // Marshal Posts (6 corners around circuit with animated marshal flags!)
  const marshalCount = 6;
  const postHutGeo = new THREE.BoxGeometry(1.6, 2.2, 1.6);
  const postHutMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.6 });
  materialCount++;
  const postHuts = new THREE.InstancedMesh(postHutGeo, postHutMat, marshalCount);
  const marshalFlags = !isLow
    ? new THREE.InstancedMesh(new THREE.PlaneGeometry(0.9, 0.6), new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide }), marshalCount)
    : null;
  for (let m = 0; m < marshalCount; m++) {
    const idx = Math.floor(((m + 0.5) / marshalCount) * sampleCount) % sampleCount;
    const p = samples[idx];
    const r = binormals[idx];
    const t = tangents[idx];
    const side = m % 2 === 0 ? 1 : -1;
    const mp = p.clone().addScaledVector(r, side * (halfWidth + 5.6));
    dummy.position.set(mp.x, mp.y + 1.1, mp.z);
    dummy.rotation.set(0, Math.atan2(t.x, t.z), 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    postHuts.setMatrixAt(m, dummy.matrix);
    if (marshalFlags) {
      dummy.position.set(mp.x, mp.y + 2.55, mp.z);
      dummy.updateMatrix();
      marshalFlags.setMatrixAt(m, dummy.matrix);
    }
  }
  postHuts.instanceMatrix.needsUpdate = true;
  group.add(postHuts);
  if (marshalFlags) {
    marshalFlags.instanceMatrix.needsUpdate = true;
    group.add(marshalFlags);
  }

  // Looping Animated Big Screens (2 Jumbotrons)
  const screenObj = createBigScreenCanvas();
  localTextures.push(screenObj.tex);
  const screenMat = new THREE.MeshBasicMaterial({ map: screenObj.tex });
  materialCount++;
  const screenFrameGeo = new THREE.BoxGeometry(0.45, 5.4, 9.6);
  const screenFaceGeo = new THREE.PlaneGeometry(9.0, 4.6);
  const screenIndices = [Math.floor(sampleCount * 0.06), Math.floor(sampleCount * 0.54)];
  screenIndices.forEach((sIdx, idx) => {
    const p = samples[sIdx];
    const t = tangents[sIdx];
    const rVec = binormals[sIdx];
    const side = idx === 0 ? -1 : 1;
    const yaw = Math.atan2(t.x, t.z);
    const sp = p.clone().addScaledVector(rVec, side * (halfWidth + 9.2));
    pushPiece(screenFrameGeo, canopyMat, sp.x, sp.y + 6.2, sp.z, 0, yaw, 0);
    const faceOffset = side > 0 ? -0.24 : 0.24;
    const fx = sp.x + Math.cos(yaw) * faceOffset;
    const fz = sp.z - Math.sin(yaw) * faceOffset;
    pushPiece(screenFaceGeo, screenMat, fx, sp.y + 6.2, fz, 0, yaw + (side > 0 ? -Math.PI / 2 : Math.PI / 2), 0);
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

  // Biome-Specific Scenery + Vegetation InstancedMesh & Far Billboard LOD + Night Cones
  const biomeMult = isLow ? 0.45 : isHigh ? 1.15 : 0.85;
  const vegTex = getVegetationBillboardTexture(track.biome, quality, anisotropy);
  const vegBillboardMat = new THREE.MeshBasicMaterial({
    map: vegTex,
    alphaTest: 0.4,
    transparent: true,
    side: THREE.DoubleSide,
  });
  materialCount++;

  const addTreesAndBillboards = (count: number, minRadius: number, foliageColor: number, cypress = false) => {
    const nearPts: Array<{ x: number; z: number; s: number; rot: number }> = [];
    const farPts: Array<{ x: number; z: number; s: number; rot: number }> = [];
    const total = Math.max(16, Math.round(count * biomeMult));
    for (let i = 0; i < total; i++) {
      const ang = (i / total) * Math.PI * 2 + (i % 5) * 0.04;
      const rad = minRadius + (i % 6) * 85;
      const x = Math.cos(ang) * rad + trackCenterX;
      const z = Math.sin(ang) * rad + trackCenterZ;
      if (!isClearOfTrack(x, z, halfWidth + 24)) continue;
      const item = { x, z, s: 0.95 + (i % 4) * 0.26, rot: i * 0.61 };
      if (i % 2 === 0 && !isLow) nearPts.push(item);
      else farPts.push(item);
    }

    if (nearPts.length > 0) {
      const trunkGeo = new THREE.CylinderGeometry(0.38, 0.58, cypress ? 5.2 : 4.2, 6);
      const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b382a, roughness: 0.9 });
      const crownGeo = cypress
        ? new THREE.ConeGeometry(1.75, 11.5, 7)
        : new THREE.ConeGeometry(3.5, 7.6, 7);
      const crownMat = new THREE.MeshStandardMaterial({ color: foliageColor, roughness: 0.85, flatShading: true });
      materialCount += 2;
      const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, nearPts.length);
      const crowns = new THREE.InstancedMesh(crownGeo, crownMat, nearPts.length);
      nearPts.forEach((tp, idx) => {
        dummy.position.set(tp.x, groundY + 2.1 * tp.s, tp.z);
        dummy.rotation.set(0, tp.rot, 0);
        dummy.scale.setScalar(tp.s);
        dummy.updateMatrix();
        trunks.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(tp.x, groundY + (cypress ? 7.8 : 6.9) * tp.s, tp.z);
        dummy.updateMatrix();
        crowns.setMatrixAt(idx, dummy.matrix);
      });
      trunks.instanceMatrix.needsUpdate = true;
      crowns.instanceMatrix.needsUpdate = true;
      group.add(trunks, crowns);
    }

    if (farPts.length > 0) {
      const billGeo = new THREE.PlaneGeometry(9.5, 11.5);
      const bills = new THREE.InstancedMesh(billGeo, vegBillboardMat, farPts.length * 2);
      farPts.forEach((fp, idx) => {
        const y = groundY + 5.6 * fp.s;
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
  };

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
    // Italy: Alpine peaks, terracotta villas & Tuscan cypresses
    const peakCount = isLow ? 14 : 28;
    const peakGeo = new THREE.ConeGeometry(210, 320, 6);
    const peakMat = new THREE.MeshStandardMaterial({ color: 0x26313f, roughness: 0.9, flatShading: true });
    materialCount++;
    const peaks = new THREE.InstancedMesh(peakGeo, peakMat, peakCount);
    for (let i = 0; i < peakCount; i++) {
      const ang = (i / peakCount) * Math.PI * 2;
      const rad = maxRadius + 320 + (i % 3) * 180;
      const sc = 0.9 + (i % 3) * 0.4;
      dummy.position.set(
        trackCenterX + Math.cos(ang) * rad,
        groundY + (320 * sc * 1.1) / 2 - 4,
        trackCenterZ + Math.sin(ang) * rad
      );
      dummy.rotation.set(0, ang * 1.7, 0);
      dummy.scale.set(sc, sc * 1.1, sc);
      dummy.updateMatrix();
      peaks.setMatrixAt(i, dummy.matrix);
    }
    peaks.instanceMatrix.needsUpdate = true;
    group.add(peaks);

    // Classic Italian hillside villas
    const villaMat = new THREE.MeshStandardMaterial({ color: 0xd6b08a, roughness: 0.8 });
    materialCount++;
    const villas = new THREE.InstancedMesh(new THREE.BoxGeometry(16, 10, 12), villaMat, 10);
    for (let v = 0; v < 10; v++) {
      const ang = (v / 10) * Math.PI * 2 + 0.3;
      const rad = maxRadius + 95 + (v % 3) * 45;
      dummy.position.set(trackCenterX + Math.cos(ang) * rad, groundY + 5, trackCenterZ + Math.sin(ang) * rad);
      dummy.rotation.set(0, ang, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      villas.setMatrixAt(v, dummy.matrix);
    }
    villas.instanceMatrix.needsUpdate = true;
    group.add(villas);
    addTreesAndBillboards(100, maxRadius + 90, 0x214025, true);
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
      hedges.setMatrixAt(h, dummy.matrix);
    }
    hedges.instanceMatrix.needsUpdate = true;
    group.add(hedges);
    addTreesAndBillboards(125, maxRadius + 85, 0x2d542b);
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
  }

  // Build spatially chunked static geometry groups (low draw calls + fast distance culling)
  const chunkHandles: SpatialChunkHandle[] = buildSpatialChunkedGroup(
    group,
    staticChunkPieces,
    trackCenterX,
    trackCenterZ,
    isLow ? 3 : 5,
    isLow ? 250 : 440
  );

  // Atmosphere: Sky Blimp (High only) & Flocking Sky Birds (Medium & High)
  let blimpGroup: THREE.Group | null = null;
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

  let birdsInst: THREE.InstancedMesh | null = null;
  const birdCount = isHigh ? 28 : quality === 'Medium' ? 14 : 0;
  if (birdCount > 0) {
    const birdMat = new THREE.MeshBasicMaterial({ color: 0x0f172a, side: THREE.DoubleSide });
    materialCount++;
    const birdGeo = new THREE.BoxGeometry(1.4, 0.12, 0.42);
    birdsInst = new THREE.InstancedMesh(birdGeo, birdMat, birdCount);
    group.add(birdsInst);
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

    if (spectatorInst) {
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
    localTextures.forEach((t) => {
      if (!t.userData?.sharedCached) t.dispose();
    });
  };

  return {
    standPositions,
    gravelSampleMask,
    puddleZones,
    materialCount,
    updateEnvironment,
    dispose,
  };
}

