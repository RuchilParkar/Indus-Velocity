import * as THREE from 'three';
import { GraphicsQuality, LegacyWeatherFlag, TimeOfDay } from '../types/game';

export interface WorldBuildingItem {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  yaw: number;
  kind: 'paddock' | 'villa' | 'commercial' | 'monument';
  roofStyle?: 'flat' | 'hip' | 'gable';
}

export interface WorldRoadItem {
  pts: Array<[number, number]>;
  width: number;
  kind: 'road' | 'path';
  traffic?: boolean;
}

export interface WorldParkingLot {
  x: number;
  z: number;
  w: number;
  d: number;
  yaw: number;
}

export interface WorldTreeItem {
  x: number;
  z: number;
  s: number;
  yaw: number;
  sp: 'oak' | 'pine' | 'cypress' | 'palm' | 'birch';
  tint: number;
}

export interface WorldBushItem {
  x: number;
  z: number;
  s: number;
  tint: number;
}

export interface TrackSurroundingsData {
  attribution: string;
  buildings: WorldBuildingItem[];
  parkingLots: WorldParkingLot[];
  roads: WorldRoadItem[];
  sopraelevata?: Array<Array<[number, number]>>;
  trees: WorldTreeItem[];
  bushes: WorldBushItem[];
}

export interface BuildWorldSurroundingsParams {
  group: THREE.Group;
  data: TrackSurroundingsData;
  terrainY: (x: number, z: number) => number;
  isClearOfTrack: (x: number, z: number, minDist: number) => boolean;
  isClearOfStructures: (x: number, z: number) => boolean;
  halfWidth: number;
  trackCenterX: number;
  trackCenterZ: number;
  groundY: number;
  quality: GraphicsQuality;
  timeOfDay: TimeOfDay;
  weather: LegacyWeatherFlag;
  anisotropy: number;
  pushPiece: (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    rx?: number,
    ry?: number,
    rz?: number,
    sx?: number,
    sy?: number,
    sz?: number
  ) => void;
  ownedTextures: THREE.Texture[];
}

function mergeNonIndexedGeos(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const parts = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  let totalVerts = 0;
  parts.forEach((p) => {
    totalVerts += (p.getAttribute('position') as THREE.BufferAttribute).count;
  });
  const pos = new Float32Array(totalVerts * 3);
  const nrm = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  let off = 0;
  parts.forEach((p, idx) => {
    const pa = p.getAttribute('position') as THREE.BufferAttribute;
    const na = p.getAttribute('normal') as THREE.BufferAttribute;
    const ua = p.getAttribute('uv') as THREE.BufferAttribute | undefined;
    pos.set(pa.array as Float32Array, off * 3);
    nrm.set(na.array as Float32Array, off * 3);
    if (ua) uvs.set(ua.array as Float32Array, off * 2);
    off += pa.count;
    p.dispose();
    if (geos[idx] !== p) geos[idx].dispose();
  });
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return out;
}

function createOakCrownGeometry(): THREE.BufferGeometry {
  const g1 = new THREE.DodecahedronGeometry(2.8, 0);
  g1.translate(0, 6.2, 0);
  const g2 = new THREE.DodecahedronGeometry(2.15, 0);
  g2.translate(-1.35, 5.2, 0.75);
  const g3 = new THREE.DodecahedronGeometry(2.05, 0);
  g3.translate(1.3, 5.4, -0.75);
  const g4 = new THREE.DodecahedronGeometry(1.75, 0);
  g4.translate(0.1, 7.6, 0.25);
  return mergeNonIndexedGeos([g1, g2, g3, g4]);
}

function createStonePineCrownGeometry(): THREE.BufferGeometry {
  const g1 = new THREE.DodecahedronGeometry(3.2, 0);
  g1.scale(1.25, 0.42, 1.25);
  g1.translate(0, 8.2, 0);
  const g2 = new THREE.DodecahedronGeometry(2.3, 0);
  g2.scale(1.15, 0.46, 1.15);
  g2.translate(0.6, 8.8, -0.4);
  return mergeNonIndexedGeos([g1, g2]);
}

function createCypressCrownGeometry(): THREE.BufferGeometry {
  const g1 = new THREE.ConeGeometry(1.45, 9.8, 7);
  g1.translate(0, 6.6, 0);
  const g2 = new THREE.ConeGeometry(1.25, 4.4, 7);
  g2.translate(0, 3.3, 0);
  return mergeNonIndexedGeos([g1, g2]);
}

function createBushGeometry(): THREE.BufferGeometry {
  const g1 = new THREE.DodecahedronGeometry(0.95, 0);
  g1.scale(1.15, 0.75, 1.1);
  g1.translate(0, 0.55, 0);
  const g2 = new THREE.DodecahedronGeometry(0.7, 0);
  g2.translate(0.55, 0.42, 0.35);
  const g3 = new THREE.DodecahedronGeometry(0.65, 0);
  g3.translate(-0.5, 0.4, -0.3);
  return mergeNonIndexedGeos([g1, g2, g3]);
}

function createGrassTuftTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 128, 128);
    const blades = 18;
    for (let i = 0; i < blades; i++) {
      const bx = 14 + (i / (blades - 1)) * 100 + ((i % 3) - 1) * 3;
      const tipX = bx + ((i * 19) % 24) - 12;
      const tipY = 18 + ((i * 13) % 42);
      ctx.strokeStyle = i % 3 === 0 ? '#4d7c3f' : i % 2 === 0 ? '#3b662f' : '#5b8a47';
      ctx.lineWidth = 4.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bx, 126);
      ctx.quadraticCurveTo((bx + tipX) * 0.5, 76, tipX, tipY);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createParkingSurfaceTexture(anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#2d323b';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 3;
    for (let y = 16; y < 256; y += 36) {
      ctx.beginPath();
      ctx.moveTo(12, y);
      ctx.lineTo(86, y);
      ctx.moveTo(170, y);
      ctx.lineTo(244, y);
      ctx.stroke();
    }
    ctx.fillStyle = '#475569';
    ctx.fillRect(114, 0, 28, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = anisotropy;
  return tex;
}

function buildTerrainConformingRibbonGeo(
  runs: WorldRoadItem[],
  terrainY: (x: number, z: number) => number,
  yOffset: number
): THREE.BufferGeometry | null {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (const run of runs) {
    if (run.pts.length < 2) continue;
    const densified: Array<[number, number]> = [];
    for (let i = 0; i < run.pts.length - 1; i++) {
      const [ax, az] = run.pts[i];
      const [bx, bz] = run.pts[i + 1];
      const seg = Math.hypot(bx - ax, bz - az);
      const sub = Math.max(1, Math.ceil(seg / 14));
      for (let s = 0; s < sub; s++) {
        const t = s / sub;
        densified.push([ax + (bx - ax) * t, az + (bz - az) * t]);
      }
    }
    densified.push(run.pts[run.pts.length - 1]);

    const hw = run.width * 0.5;
    const baseVert = positions.length / 3;
    let distAccum = 0;
    for (let i = 0; i < densified.length; i++) {
      const [px, pz] = densified[i];
      const prev = densified[Math.max(0, i - 1)];
      const next = densified[Math.min(densified.length - 1, i + 1)];
      const tx = next[0] - prev[0];
      const tz = next[1] - prev[1];
      const tl = Math.hypot(tx, tz) || 1;
      const rx = -tz / tl;
      const rz = tx / tl;

      const lx = px - rx * hw;
      const lz = pz - rz * hw;
      const rxp = px + rx * hw;
      const rzp = pz + rz * hw;
      const cy = terrainY(px, pz);
      const ly = Math.max(terrainY(lx, lz), cy) + yOffset;
      const ry = Math.max(terrainY(rxp, rzp), cy) + yOffset;

      positions.push(lx, ly, lz, rxp, ry, rzp);
      if (i > 0) distAccum += Math.hypot(px - prev[0], pz - prev[1]);
      uvs.push(0, distAccum * 0.1, 1, distAccum * 0.1);

      if (i < densified.length - 1) {
        const a = baseVert + i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, b, c, b, d, c);
      }
    }
  }

  if (indices.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Shared OSM & Procedural Surroundings Renderer usable across all tracks.
 * Strictly grounds every element on terrainY and filters against track & grandstand clearances.
 */
export function buildWorldSurroundings(params: BuildWorldSurroundingsParams): {
  materialCount: number;
  treeCount: number;
  bushCount: number;
  buildingCount: number;
  updateSurroundings: (elapsedSec: number) => void;
} {
  const {
    group,
    data,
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
    ownedTextures,
  } = params;

  const isLow = quality === 'Low';
  const isHigh = quality === 'High' || quality === 'Ultra';
  const isEvening = timeOfDay === 'Evening';
  const isWet = weather === 'wet';
  const dummy = new THREE.Object3D();
  const colorObj = new THREE.Color();
  let materialCount = 0;

  // 1. OSM Access Roads & Parco di Monza Pathways (strictly terrain-clamped, zero track intersection)
  const validRoadRuns = data.roads.filter((r) =>
    r.pts.every(([x, z]) => isClearOfTrack(x, z, halfWidth + 10.5))
  );
  const carRoads = validRoadRuns.filter((r) => r.kind === 'road');
  const parkPaths = validRoadRuns.filter((r) => r.kind === 'path');

  const roadGeo = buildTerrainConformingRibbonGeo(carRoads, terrainY, 0.08);
  if (roadGeo) {
    const roadMat = new THREE.MeshStandardMaterial({
      color: isWet ? 0x262b33 : 0x363b44,
      roughness: isWet ? 0.52 : 0.9,
      metalness: 0.02,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    materialCount++;
    group.add(new THREE.Mesh(roadGeo, roadMat));
  }

  const pathGeo = buildTerrainConformingRibbonGeo(parkPaths, terrainY, 0.06);
  if (pathGeo) {
    const pathMat = new THREE.MeshStandardMaterial({
      color: isWet ? 0x5c5346 : 0x8e806b,
      roughness: 0.94,
      metalness: 0.0,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    materialCount++;
    group.add(new THREE.Mesh(pathGeo, pathMat));
  }

  // 2. OSM Parking Lots + Instanced Parked Cars
  const validLots = data.parkingLots.filter((lot) => {
    const clearR = halfWidth + 14 + Math.hypot(lot.w, lot.d) * 0.5;
    return isClearOfTrack(lot.x, lot.z, clearR) && isClearOfStructures(lot.x, lot.z);
  });
  if (validLots.length > 0) {
    const lotTex = createParkingSurfaceTexture(anisotropy);
    ownedTextures.push(lotTex);
    const lotMat = new THREE.MeshStandardMaterial({
      map: lotTex,
      roughness: isWet ? 0.58 : 0.88,
      metalness: 0.02,
    });
    materialCount++;
    const lotGeo = new THREE.BoxGeometry(1, 1, 1);
    const lotsInst = new THREE.InstancedMesh(lotGeo, lotMat, validLots.length);

    const parkedCarPositions: Array<{ x: number; y: number; z: number; yaw: number; col: number }> = [];
    const carCols = [0xe2e8f0, 0x94a3b8, 0x1e293b, 0xb91c1c, 0x2563eb, 0x0f766e, 0xd97706];
    const up = new THREE.Vector3(0, 1, 0);

    validLots.forEach((lot, idx) => {
      const cos = Math.cos(lot.yaw);
      const sin = Math.sin(lot.yaw);
      const hw = lot.w * 0.5;
      const hd = lot.d * 0.5;
      const corners = [
        terrainY(lot.x + cos * hw - sin * hd, lot.z + sin * hw + cos * hd),
        terrainY(lot.x - cos * hw - sin * hd, lot.z - sin * hw + cos * hd),
        terrainY(lot.x + cos * hw + sin * hd, lot.z + sin * hw - cos * hd),
        terrainY(lot.x - cos * hw + sin * hd, lot.z - sin * hw - cos * hd),
      ];
      const topY = Math.max(...corners, terrainY(lot.x, lot.z)) + 0.06;
      const minY = Math.min(...corners, topY) - 0.85;
      const plinthH = Math.max(0.4, topY - minY);

      dummy.position.set(lot.x, topY - plinthH * 0.5, lot.z);
      dummy.rotation.set(0, lot.yaw, 0);
      dummy.scale.set(lot.w, plinthH, lot.d);
      dummy.updateMatrix();
      lotsInst.setMatrixAt(idx, dummy.matrix);

      // Fill orderly parked cars along aisles inside lots
      const maxCarsPerLot = isLow ? 4 : isHigh ? 14 : 9;
      if (parkedCarPositions.length < (isLow ? 80 : 320)) {
        const cols = Math.max(2, Math.floor((lot.w - 4) / 3.4));
        const rows = Math.max(1, Math.floor((lot.d - 4) / 6.5));
        let added = 0;
        for (let r = 0; r < rows && added < maxCarsPerLot; r++) {
          for (let c = 0; c < cols && added < maxCarsPerLot; c++) {
            if ((idx + c * 3 + r * 7) % 5 === 0) continue; // natural empty bays
            const lx = -hw + 2.5 + (c + 0.5) * ((lot.w - 5) / cols);
            const lz = -hd + 3.0 + (r + 0.5) * ((lot.d - 6) / rows);
            const wp = new THREE.Vector3(lx, 0, lz).applyAxisAngle(up, lot.yaw).add(new THREE.Vector3(lot.x, 0, lot.z));
            if (!isClearOfTrack(wp.x, wp.z, halfWidth + 14)) continue;
            parkedCarPositions.push({
              x: wp.x,
              y: topY,
              z: wp.z,
              yaw: lot.yaw + (r % 2 === 0 ? 0 : Math.PI),
              col: carCols[(idx * 7 + r * 3 + c) % carCols.length],
            });
            added++;
          }
        }
      }
    });
    lotsInst.instanceMatrix.needsUpdate = true;
    group.add(lotsInst);

    // Coach Buses & Team Hospitality Transporters parked at larger parking hubs (Ring 3)
    const busPositions: Array<{ x: number; y: number; z: number; yaw: number; col: number }> = [];
    const busCols = [0xf8fafc, 0xb91c1c, 0x1e293b, 0xc9a227, 0x2563eb];
    validLots.forEach((lot, idx) => {
      if (lot.w < 22 || lot.d < 15 || busPositions.length >= (isLow ? 8 : 28)) return;
      const bCount = Math.min(2, Math.floor((lot.w - 10) / 14));
      for (let b = 0; b < bCount; b++) {
        const lx = -lot.w * 0.25 + b * 6.5;
        const lz = lot.d * 0.28;
        const wp = new THREE.Vector3(lx, 0, lz).applyAxisAngle(up, lot.yaw).add(new THREE.Vector3(lot.x, 0, lot.z));
        if (!isClearOfTrack(wp.x, wp.z, halfWidth + 16)) continue;
        const by = terrainY(wp.x, wp.z) + 0.08;
        busPositions.push({
          x: wp.x,
          y: by,
          z: wp.z,
          yaw: lot.yaw,
          col: busCols[(idx + b) % busCols.length],
        });
      }
    });
    if (busPositions.length > 0) {
      const busBodyGeo = new THREE.BoxGeometry(2.55, 3.15, 11.4);
      busBodyGeo.translate(0, 1.65, 0);
      const busMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0.22 });
      materialCount++;
      const busInst = new THREE.InstancedMesh(busBodyGeo, busMat, busPositions.length);
      busPositions.forEach((bp, idx) => {
        dummy.position.set(bp.x, bp.y, bp.z);
        dummy.rotation.set(0, bp.yaw, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        busInst.setMatrixAt(idx, dummy.matrix);
        busInst.setColorAt(idx, colorObj.setHex(bp.col));
      });
      busInst.instanceMatrix.needsUpdate = true;
      if (busInst.instanceColor) busInst.instanceColor.needsUpdate = true;
      group.add(busInst);
    }

    if (parkedCarPositions.length > 0) {
      const pBody = new THREE.BoxGeometry(1.85, 0.72, 4.15);
      pBody.translate(0, 0.45, 0);
      const pCabin = new THREE.BoxGeometry(1.55, 0.56, 2.05);
      pCabin.translate(0, 1.02, -0.15);
      const pCarGeo = mergeNonIndexedGeos([pBody, pCabin]);
      const pCarMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.36, metalness: 0.35 });
      materialCount++;
      const pInst = new THREE.InstancedMesh(pCarGeo, pCarMat, parkedCarPositions.length);
      parkedCarPositions.forEach((pc, idx) => {
        dummy.position.set(pc.x, pc.y, pc.z);
        dummy.rotation.set(0, pc.yaw, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        pInst.setMatrixAt(idx, dummy.matrix);
        pInst.setColorAt(idx, colorObj.setHex(pc.col));
      });
      pInst.instanceMatrix.needsUpdate = true;
      if (pInst.instanceColor) pInst.instanceColor.needsUpdate = true;
      group.add(pInst);
    }
  }

  // 3. Real OSM Buildings (grounded with terrain-hugging foundation drop so ZERO corner ever floats)
  const validBuildings = data.buildings.filter((b) => {
    const diagR = Math.hypot(b.w, b.d) * 0.55;
    if (!isClearOfTrack(b.x, b.z, halfWidth + 14.5 + diagR)) return false;
    return isClearOfStructures(b.x, b.z);
  });
  const buildingLimit = isLow ? Math.min(240, validBuildings.length) : validBuildings.length;
  const shownBuildings = validBuildings.slice(0, buildingLimit);
  if (shownBuildings.length > 0) {
    const villas = shownBuildings.filter((b) => b.kind === 'villa');
    const others = shownBuildings.filter((b) => b.kind !== 'villa');

    const wallMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.82,
      metalness: 0.04,
      emissive: isEvening ? new THREE.Color(0x2b2418) : new THREE.Color(0x000000),
      emissiveIntensity: isEvening ? 0.35 : 0,
    });
    const terraMat = new THREE.MeshStandardMaterial({ color: 0xa64935, roughness: 0.78 });
    const flatRoofMat = new THREE.MeshStandardMaterial({ color: 0x3b4250, roughness: 0.75 });
    materialCount += 3;

    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const hipRoof = new THREE.ConeGeometry(0.76, 1, 4);
    hipRoof.rotateY(Math.PI / 4);

    const placeBldgGroup = (list: WorldBuildingItem[], roofGeo: THREE.BufferGeometry, roofMat: THREE.Material, wallPalette: number[]) => {
      if (list.length === 0) return;
      const bodies = new THREE.InstancedMesh(unitBox, wallMat, list.length);
      const roofs = new THREE.InstancedMesh(roofGeo, roofMat, list.length);
      list.forEach((b, idx) => {
        const cos = Math.cos(b.yaw), sin = Math.sin(b.yaw);
        const hw = b.w * 0.5, hd = b.d * 0.5;
        const corners = [
          terrainY(b.x + cos * hw - sin * hd, b.z + sin * hw + cos * hd),
          terrainY(b.x - cos * hw - sin * hd, b.z - sin * hw + cos * hd),
          terrainY(b.x + cos * hw + sin * hd, b.z + sin * hw - cos * hd),
          terrainY(b.x - cos * hw + sin * hd, b.z - sin * hw - cos * hd),
        ];
        const yMax = Math.max(...corners, terrainY(b.x, b.z));
        const yMin = Math.min(...corners, yMax) - 0.65; // Sunken skirt below lowest corner!
        const topY = yMax + b.h;
        const totalH = topY - yMin;

        dummy.position.set(b.x, yMin + totalH * 0.5, b.z);
        dummy.rotation.set(0, b.yaw, 0);
        dummy.scale.set(b.w, totalH, b.d);
        dummy.updateMatrix();
        bodies.setMatrixAt(idx, dummy.matrix);
        bodies.setColorAt(idx, colorObj.setHex(wallPalette[idx % wallPalette.length]));

        const roofH = b.kind === 'villa' ? Math.min(3.4, Math.max(1.8, Math.min(b.w, b.d) * 0.25)) : 0.35;
        dummy.position.set(b.x, topY + roofH * 0.5 - 0.05, b.z);
        dummy.scale.set(b.w + 0.5, roofH, b.d + 0.5);
        dummy.updateMatrix();
        roofs.setMatrixAt(idx, dummy.matrix);
      });
      bodies.instanceMatrix.needsUpdate = true;
      if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true;
      roofs.instanceMatrix.needsUpdate = true;
      group.add(bodies, roofs);
    };

    placeBldgGroup(villas, hipRoof, terraMat, [0xdcc29e, 0xe8d5b7, 0xcab08e, 0xd4c8b8]);
    placeBldgGroup(others, unitBox, flatRoofMat, [0x64748b, 0x475569, 0x94a3b8, 0x7c8594]);
  }

  // 4. Historic Monza Banked Oval ("Sopraelevata") traced cleanly from OSM outside track bounds
  if (data.sopraelevata && data.sopraelevata.length > 0) {
    const deckMat = new THREE.MeshStandardMaterial({ color: 0x62615c, roughness: 0.9, side: THREE.DoubleSide });
    const pierMat = new THREE.MeshStandardMaterial({ color: 0x7d7a72, roughness: 0.86, metalness: 0.04 });
    materialCount += 2;

    const dPos: number[] = [];
    const dIdx: number[] = [];
    const pierPlacements: Array<{ x: number; botY: number; topY: number; z: number; yaw: number }> = [];

    data.sopraelevata.forEach((run) => {
      if (run.length < 2) return;
      // Split into contiguous valid sub-runs clear of GP circuit & structures
      const validSubRuns: Array<Array<[number, number]>> = [];
      let curSub: Array<[number, number]> = [];
      for (let i = 0; i < run.length; i++) {
        const [x, z] = run[i];
        if (isClearOfTrack(x, z, halfWidth + 16) && isClearOfStructures(x, z)) {
          curSub.push([x, z]);
        } else {
          if (curSub.length >= 2) validSubRuns.push(curSub);
          curSub = [];
        }
      }
      if (curSub.length >= 2) validSubRuns.push(curSub);

      validSubRuns.forEach((subRun) => {
        // Resample smoothly every ~10 m for zero slab seams
        const pts: Array<[number, number]> = [];
        for (let i = 0; i < subRun.length - 1; i++) {
          const [ax, az] = subRun[i];
          const [bx, bz] = subRun[i + 1];
          const seg = Math.hypot(bx - ax, bz - az);
          const steps = Math.max(1, Math.ceil(seg / 10));
          for (let s = 0; s < steps; s++) {
            const t = s / steps;
            pts.push([ax + (bx - ax) * t, az + (bz - az) * t]);
          }
        }
        pts.push(subRun[subRun.length - 1]);
        if (pts.length < 2) return;

        const baseVert = dPos.length / 3;
        const deckW = 10.6;
        const halfW = deckW * 0.5;
        const bankRise = 4.6; // ~25 deg classic banking slope from inner lip to high outer crest
        for (let i = 0; i < pts.length; i++) {
          const [px, pz] = pts[i];
          const prev = pts[Math.max(0, i - 1)];
          const next = pts[Math.min(pts.length - 1, i + 1)];
          const tx = next[0] - prev[0];
          const tz = next[1] - prev[1];
          const tl = Math.hypot(tx, tz) || 1;
          let ox = -tz / tl;
          let oz = tx / tl;
          // Ensure "outer" edge faces away from trackCenter
          if ((trackCenterX - px) * ox + (trackCenterZ - pz) * oz > 0) {
            ox = -ox;
            oz = -oz;
          }
          const gy = terrainY(px, pz);
          const inX = px - ox * halfW;
          const inZ = pz - oz * halfW;
          const outX = px + ox * halfW;
          const outZ = pz + oz * halfW;
          const inY = gy + 2.2;
          const outY = gy + 2.2 + bankRise;
          dPos.push(inX, inY, inZ, outX, outY, outZ);

          if (i % 2 === 0) {
            const pierX = px + ox * (halfW * 0.65);
            const pierZ = pz + oz * (halfW * 0.65);
            const deckYAtPier = THREE.MathUtils.lerp(inY, outY, 0.825);
            const pierBot = Math.min(gy, terrainY(pierX, pierZ)) - 0.5;
            pierPlacements.push({
              x: pierX,
              z: pierZ,
              botY: pierBot,
              topY: deckYAtPier - 0.15,
              yaw: Math.atan2(tx, tz),
            });
          }

          if (i < pts.length - 1) {
            const a = baseVert + i * 2;
            const b = a + 1;
            const c = a + 2;
            const d = a + 3;
            dIdx.push(a, b, c, b, d, c);
          }
        }
      });
    });

    if (dIdx.length > 0) {
      const bankGeo = new THREE.BufferGeometry();
      bankGeo.setAttribute('position', new THREE.Float32BufferAttribute(dPos, 3));
      bankGeo.setIndex(dIdx);
      bankGeo.computeVertexNormals();
      group.add(new THREE.Mesh(bankGeo, deckMat));
    }

    if (pierPlacements.length > 0) {
      const pGeo = new THREE.BoxGeometry(1.4, 1, 1.8);
      const piers = new THREE.InstancedMesh(pGeo, pierMat, pierPlacements.length);
      pierPlacements.forEach((pm, idx) => {
        const h = Math.max(0.8, pm.topY - pm.botY);
        dummy.position.set(pm.x, pm.botY + h * 0.5, pm.z);
        dummy.rotation.set(0, pm.yaw, 0);
        dummy.scale.set(1, h, 1);
        dummy.updateMatrix();
        piers.setMatrixAt(idx, dummy.matrix);
      });
      piers.instanceMatrix.needsUpdate = true;
      group.add(piers);
    }
  }

  // 5. Varied 3D Parco di Monza Forest Trees (Oak, Italian Stone Pine, Cypress) + Ground Bushes
  const validTrees = data.trees.filter(
    (tr) => isClearOfTrack(tr.x, tr.z, halfWidth + 14.5) && isClearOfStructures(tr.x, tr.z)
  );
  const treeMult = isLow ? 0.35 : isHigh ? 1.0 : 0.65;
  const maxTrees = Math.min(validTrees.length, Math.round(validTrees.length * treeMult));
  const usedTrees = validTrees.slice(0, maxTrees);

  if (usedTrees.length > 0) {
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4d3829, roughness: 0.92 });
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, flatShading: true });
    materialCount += 2;

    const trunkGeo = new THREE.CylinderGeometry(0.32, 0.56, 4.8, 5);
    trunkGeo.translate(0, 2.3, 0);
    const oakGeo = createOakCrownGeometry();
    const pineGeo = createStonePineCrownGeometry();
    const cypGeo = createCypressCrownGeometry();

    // Split trees into North & South spatial clusters for crisp frustum culling
    const halves: [WorldTreeItem[], WorldTreeItem[]] = [[], []];
    usedTrees.forEach((tr) => halves[tr.z >= trackCenterZ ? 1 : 0].push(tr));

    halves.forEach((cluster) => {
      if (cluster.length === 0) return;
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, cluster.length);
      cluster.forEach((tr, idx) => {
        if (tr.x < minX) minX = tr.x; if (tr.x > maxX) maxX = tr.x;
        if (tr.z < minZ) minZ = tr.z; if (tr.z > maxZ) maxZ = tr.z;
        const wy = terrainY(tr.x, tr.z);
        dummy.position.set(tr.x, wy - 0.15, tr.z);
        dummy.rotation.set(0, tr.yaw, 0);
        dummy.scale.set(tr.s, tr.sp === 'pine' ? tr.s * 1.45 : tr.s, tr.s);
        dummy.updateMatrix();
        trunks.setMatrixAt(idx, dummy.matrix);
      });
      const bSphere = new THREE.Sphere(
        new THREE.Vector3((minX + maxX) * 0.5, groundY + 6, (minZ + maxZ) * 0.5),
        Math.hypot((maxX - minX) * 0.5, (maxZ - minZ) * 0.5) + 40
      );
      trunks.instanceMatrix.needsUpdate = true;
      trunks.boundingSphere = bSphere.clone();
      group.add(trunks);

      const bySpecies: Array<{ items: WorldTreeItem[]; geo: THREE.BufferGeometry }> = [
        { items: cluster.filter((t) => t.sp === 'oak' || t.sp === 'birch'), geo: oakGeo },
        { items: cluster.filter((t) => t.sp === 'pine'), geo: pineGeo },
        { items: cluster.filter((t) => t.sp === 'cypress'), geo: cypGeo },
      ];
      bySpecies.forEach(({ items, geo }) => {
        if (items.length === 0) return;
        const inst = new THREE.InstancedMesh(geo, canopyMat, items.length);
        items.forEach((tr, idx) => {
          const wy = terrainY(tr.x, tr.z);
          dummy.position.set(tr.x, wy - 0.15, tr.z);
          dummy.rotation.set(0, tr.yaw, 0);
          dummy.scale.setScalar(tr.s);
          dummy.updateMatrix();
          inst.setMatrixAt(idx, dummy.matrix);
          inst.setColorAt(idx, colorObj.setHex(tr.tint));
        });
        inst.instanceMatrix.needsUpdate = true;
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
        inst.boundingSphere = bSphere.clone();
        group.add(inst);
      });
    });
  }

  // 6. Grounded Woodland Shrubs / Bushes & Trackside Verge Grass Tufts
  const validBushes = data.bushes.filter(
    (bu) => isClearOfTrack(bu.x, bu.z, halfWidth + 12.2) && isClearOfStructures(bu.x, bu.z)
  );
  const bushMult = isLow ? 0.25 : isHigh ? 1.0 : 0.6;
  const usedBushes = validBushes.slice(0, Math.round(validBushes.length * bushMult));
  if (usedBushes.length > 0) {
    const bushGeo = createBushGeometry();
    const bushMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true });
    materialCount++;
    const bushInst = new THREE.InstancedMesh(bushGeo, bushMat, usedBushes.length);
    usedBushes.forEach((bu, idx) => {
      const wy = terrainY(bu.x, bu.z);
      dummy.position.set(bu.x, wy - 0.08, bu.z);
      dummy.rotation.set(0, idx * 1.1, 0);
      dummy.scale.setScalar(bu.s);
      dummy.updateMatrix();
      bushInst.setMatrixAt(idx, dummy.matrix);
      bushInst.setColorAt(idx, colorObj.setHex(bu.tint));
    });
    bushInst.instanceMatrix.needsUpdate = true;
    if (bushInst.instanceColor) bushInst.instanceColor.needsUpdate = true;
    group.add(bushInst);
  }

  // Grass tufts near verges / open shoulders (Med / High / Ultra)
  if (!isLow && usedBushes.length > 0) {
    const grassTex = createGrassTuftTexture();
    ownedTextures.push(grassTex);
    const tuftP1 = new THREE.PlaneGeometry(1.4, 0.72);
    tuftP1.translate(0, 0.34, 0);
    const tuftP2 = new THREE.PlaneGeometry(1.4, 0.72);
    tuftP2.rotateY(Math.PI * 0.33);
    tuftP2.translate(0, 0.34, 0);
    const tuftGeo = mergeNonIndexedGeos([tuftP1, tuftP2]);

    const tuftMat = new THREE.MeshBasicMaterial({
      map: grassTex,
      alphaTest: 0.38,
      transparent: false,
      side: THREE.DoubleSide,
    });
    materialCount++;
    const tuftCap = Math.min(usedBushes.length, isHigh ? 620 : 320);
    const tuftInst = new THREE.InstancedMesh(tuftGeo, tuftMat, tuftCap);
    for (let i = 0; i < tuftCap; i++) {
      const b = usedBushes[i];
      const gx = b.x + Math.sin(i * 4.3) * 1.4;
      const gz = b.z + Math.cos(i * 5.7) * 1.4;
      const gy = terrainY(gx, gz);
      dummy.position.set(gx, gy - 0.04, gz);
      dummy.rotation.set(0, i * 0.85, 0);
      dummy.scale.setScalar(0.9 + (i % 4) * 0.16);
      dummy.updateMatrix();
      tuftInst.setMatrixAt(i, dummy.matrix);
    }
    tuftInst.instanceMatrix.needsUpdate = true;
    group.add(tuftInst);
  }

  // 7. Ring 3 Venue Amenities (Fan Zone Tents, Stalls, Ticket Gates & Perimeter Fences)
  {
    const fanZoneCenters: Array<{ x: number; z: number; yaw: number }> = [];
    // Find 4 spacious clear meadow / plaza spots inside 150-550m around the venue (avoiding tracks & buildings)
    const candidateAngles = [0.65, 2.25, 3.85, 5.25, 1.35, 3.05, 4.55];
    for (let i = 0; i < candidateAngles.length && fanZoneCenters.length < 4; i++) {
      const ang = candidateAngles[i];
      for (let rad = 180; rad <= 520; rad += 65) {
        const fx = trackCenterX + Math.cos(ang) * rad;
        const fz = trackCenterZ + Math.sin(ang) * rad;
        if (isClearOfTrack(fx, fz, halfWidth + 46) && isClearOfStructures(fx, fz)) {
          fanZoneCenters.push({ x: fx, z: fz, yaw: ang });
          break;
        }
      }
    }

    if (fanZoneCenters.length > 0) {
      const tentWallGeo = new THREE.BoxGeometry(6.4, 3.2, 6.4);
      tentWallGeo.translate(0, 1.6, 0);
      const tentRoofGeo = new THREE.ConeGeometry(4.9, 2.4, 4);
      tentRoofGeo.rotateY(Math.PI / 4);
      tentRoofGeo.translate(0, 4.4, 0);
      const stallGeo = new THREE.BoxGeometry(4.2, 2.6, 2.8);
      stallGeo.translate(0, 1.3, 0);
      const plazaGeo = new THREE.BoxGeometry(46, 0.16, 36);

      const whiteTentMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.65 });
      const peakTentMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 });
      const plazaMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.88 });
      materialCount += 3;

      const tentsPerZone = isLow ? 3 : 6;
      const stallsPerZone = isLow ? 2 : 5;
      const tentColors = [0xb91c1c, 0xc9a227, 0x2563eb, 0xf8fafc, 0x0f766e, 0xe11d48];

      const plazaInst = new THREE.InstancedMesh(plazaGeo, plazaMat, fanZoneCenters.length);
      const tentWalls = new THREE.InstancedMesh(tentWallGeo, whiteTentMat, fanZoneCenters.length * tentsPerZone);
      const tentRoofs = new THREE.InstancedMesh(tentRoofGeo, peakTentMat, fanZoneCenters.length * tentsPerZone);
      const stalls = new THREE.InstancedMesh(stallGeo, peakTentMat, fanZoneCenters.length * stallsPerZone);
      const up = new THREE.Vector3(0, 1, 0);

      fanZoneCenters.forEach((fz, zIdx) => {
        const py = terrainY(fz.x, fz.z);
        dummy.position.set(fz.x, py + 0.05, fz.z);
        dummy.rotation.set(0, fz.yaw, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        plazaInst.setMatrixAt(zIdx, dummy.matrix);

        for (let t = 0; t < tentsPerZone; t++) {
          const lx = ((t % 3) - 1) * 12;
          const lz = (Math.floor(t / 3) - 0.5) * 13;
          const wp = new THREE.Vector3(lx, 0, lz).applyAxisAngle(up, fz.yaw).add(new THREE.Vector3(fz.x, 0, fz.z));
          const wy = terrainY(wp.x, wp.z);
          const idx = zIdx * tentsPerZone + t;
          dummy.position.set(wp.x, wy, wp.z);
          dummy.rotation.set(0, fz.yaw, 0);
          dummy.scale.setScalar(1);
          dummy.updateMatrix();
          tentWalls.setMatrixAt(idx, dummy.matrix);
          tentRoofs.setMatrixAt(idx, dummy.matrix);
          tentRoofs.setColorAt(idx, colorObj.setHex(tentColors[(t + zIdx) % tentColors.length]));
        }

        for (let s = 0; s < stallsPerZone; s++) {
          const lx = (s - (stallsPerZone - 1) * 0.5) * 7.5;
          const lz = 13.5;
          const wp = new THREE.Vector3(lx, 0, lz).applyAxisAngle(up, fz.yaw).add(new THREE.Vector3(fz.x, 0, fz.z));
          const wy = terrainY(wp.x, wp.z);
          const idx = zIdx * stallsPerZone + s;
          dummy.position.set(wp.x, wy, wp.z);
          dummy.rotation.set(0, fz.yaw, 0);
          dummy.scale.setScalar(1);
          dummy.updateMatrix();
          stalls.setMatrixAt(idx, dummy.matrix);
          stalls.setColorAt(idx, colorObj.setHex(tentColors[(s * 2 + zIdx) % tentColors.length]));
        }
      });
      plazaInst.instanceMatrix.needsUpdate = true;
      tentWalls.instanceMatrix.needsUpdate = true;
      tentRoofs.instanceMatrix.needsUpdate = true;
      if (tentRoofs.instanceColor) tentRoofs.instanceColor.needsUpdate = true;
      stalls.instanceMatrix.needsUpdate = true;
      if (stalls.instanceColor) stalls.instanceColor.needsUpdate = true;
      group.add(plazaInst, tentWalls, tentRoofs, stalls);
    }

    // Ticket Gate Entrance Archways & Access Security Booths along Venue Perimeter Roads
    const gateSpots: Array<{ x: number; z: number; yaw: number }> = [];
    for (let i = 0; i < carRoads.length && gateSpots.length < 4; i++) {
      const rd = carRoads[i];
      if (rd.pts.length < 2) continue;
      const [px, pz] = rd.pts[Math.floor(rd.pts.length * 0.5)];
      const dC = Math.hypot(px - trackCenterX, pz - trackCenterZ);
      if (dC < 260 || dC > 950 || !isClearOfTrack(px, pz, halfWidth + 40)) continue;
      const [nx, nz] = rd.pts[Math.min(rd.pts.length - 1, Math.floor(rd.pts.length * 0.5) + 1)];
      gateSpots.push({ x: px, z: pz, yaw: Math.atan2(nx - px, nz - pz) });
    }
    if (gateSpots.length > 0) {
      const gateCanopyGeo = new THREE.BoxGeometry(11.5, 0.75, 4.2);
      const boothGeo = new THREE.BoxGeometry(1.6, 2.7, 2.4);
      const gateMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.45 });
      const boothMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.55 });
      materialCount += 2;
      const gCanopies = new THREE.InstancedMesh(gateCanopyGeo, gateMat, gateSpots.length);
      const gBooths = new THREE.InstancedMesh(boothGeo, boothMat, gateSpots.length * 2);
      const up = new THREE.Vector3(0, 1, 0);
      gateSpots.forEach((gs, i) => {
        const gy = terrainY(gs.x, gs.z);
        dummy.position.set(gs.x, gy + 4.3, gs.z);
        dummy.rotation.set(0, gs.yaw, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        gCanopies.setMatrixAt(i, dummy.matrix);

        [-4.2, 4.2].forEach((sideX, bIdx) => {
          const bp = new THREE.Vector3(sideX, 0, 0).applyAxisAngle(up, gs.yaw).add(new THREE.Vector3(gs.x, 0, gs.z));
          const by = terrainY(bp.x, bp.z);
          dummy.position.set(bp.x, by + 1.35, bp.z);
          dummy.rotation.set(0, gs.yaw, 0);
          dummy.updateMatrix();
          gBooths.setMatrixAt(i * 2 + bIdx, dummy.matrix);
        });
      });
      gCanopies.instanceMatrix.needsUpdate = true;
      gBooths.instanceMatrix.needsUpdate = true;
      group.add(gCanopies, gBooths);
    }
  }

  // 8. Ring 4 Steel Transmission Power Lines (2 high-voltage corridors across outer valley)
  if (!isLow) {
    const pylonCountPerLine = 8;
    const pylonPoints: Array<{ x: number; y: number; z: number; yaw: number }> = [];
    const wireVerts: number[] = [];
    const corridors = [
      { ax: trackCenterX - 1850, az: trackCenterZ - 1480, bx: trackCenterX + 1850, bz: trackCenterZ - 1380 },
      { ax: trackCenterX - 1850, az: trackCenterZ + 1780, bx: trackCenterX + 1850, bz: trackCenterZ + 1650 },
    ];
    corridors.forEach((c) => {
      const yaw = Math.atan2(c.bx - c.ax, c.bz - c.az);
      const linePts: Array<{ x: number; y: number; z: number }> = [];
      for (let i = 0; i < pylonCountPerLine; i++) {
        const t = i / (pylonCountPerLine - 1);
        const px = c.ax + (c.bx - c.ax) * t;
        const pz = c.az + (c.bz - c.az) * t;
        if (!isClearOfTrack(px, pz, halfWidth + 95)) continue;
        const py = terrainY(px, pz);
        pylonPoints.push({ x: px, y: py, z: pz, yaw });
        linePts.push({ x: px, y: py + 24, z: pz });
      }
      for (let i = 0; i < linePts.length - 1; i++) {
        const p0 = linePts[i];
        const p1 = linePts[i + 1];
        [-4.2, 4.2].forEach((armOff) => {
          const rx = Math.cos(yaw) * armOff;
          const rz = -Math.sin(yaw) * armOff;
          const midX = (p0.x + p1.x) * 0.5 + rx;
          const midZ = (p0.z + p1.z) * 0.5 + rz;
          const midY = (p0.y + p1.y) * 0.5 - 3.6;
          wireVerts.push(p0.x + rx, p0.y, p0.z + rz, midX, midY, midZ);
          wireVerts.push(midX, midY, midZ, p1.x + rx, p1.y, p1.z + rz);
        });
      }
    });

    if (pylonPoints.length > 0) {
      const shaft = new THREE.CylinderGeometry(0.42, 1.55, 28, 4);
      shaft.translate(0, 14, 0);
      const cross1 = new THREE.BoxGeometry(10.2, 0.45, 0.65);
      cross1.translate(0, 22, 0);
      const cross2 = new THREE.BoxGeometry(7.8, 0.45, 0.65);
      cross2.translate(0, 26, 0);
      const pylonGeo = mergeNonIndexedGeos([shaft, cross1, cross2]);
      const pylonMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.42, metalness: 0.72 });
      materialCount++;
      const pylonsInst = new THREE.InstancedMesh(pylonGeo, pylonMat, pylonPoints.length);
      pylonPoints.forEach((pp, i) => {
        dummy.position.set(pp.x, pp.y - 0.5, pp.z);
        dummy.rotation.set(0, pp.yaw, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        pylonsInst.setMatrixAt(i, dummy.matrix);
      });
      pylonsInst.instanceMatrix.needsUpdate = true;
      group.add(pylonsInst);

      if (wireVerts.length > 0) {
        const wGeo = new THREE.BufferGeometry();
        wGeo.setAttribute('position', new THREE.Float32BufferAttribute(wireVerts, 3));
        const wMat = new THREE.LineBasicMaterial({ color: 0x1e293b });
        group.add(new THREE.LineSegments(wGeo, wMat));
      }
    }
  }

  // 9. Ring 3 & Ring 4 Dense Lombardy Forest Filler (cluster groves from 160 m to 3.8 km so horizon looks lush & forested)
  {
    const farCount = isLow ? 650 : isHigh ? 3400 : 1850;
    const farTrunkMat = new THREE.MeshStandardMaterial({ color: 0x453325, roughness: 0.92 });
    const farFoliageMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true });
    materialCount += 2;

    const farTrunkGeo = new THREE.CylinderGeometry(0.45, 0.72, 6.2, 5);
    farTrunkGeo.translate(0, 3.0, 0);
    const farCrownA = new THREE.DodecahedronGeometry(6.2, 0);
    farCrownA.scale(1.2, 1.15, 1.2);
    farCrownA.translate(0, 9.2, 0);
    const farCrownB = new THREE.DodecahedronGeometry(4.6, 0);
    farCrownB.translate(3.4, 7.6, -2.2);
    const farCrownC = new THREE.DodecahedronGeometry(4.4, 0);
    farCrownC.translate(-3.1, 7.8, 2.4);
    const farCrownGeo = mergeNonIndexedGeos([farCrownA, farCrownB, farCrownC]);

    const farPts: Array<{ x: number; y: number; z: number; s: number; col: number }> = [];
    const farCols = [0x1c3d22, 0x264e28, 0x2e5b2e, 0x17311b, 0x366433];
    let fSeed = 4242;
    const fRand = () => {
      fSeed = (fSeed * 1664525 + 1013904223) >>> 0;
      return fSeed / 4294967296;
    };

    // Place ~90 dense woodland grove hubs inside Ring 2/3 open infield/outfield + Ring 4 perimeter
    const groveCenters: Array<{ gx: number; gz: number; rad: number }> = [];
    for (let g = 0; g < 95; g++) {
      const ang = (g * 2.39996) % (Math.PI * 2);
      const r = 210 + Math.pow(fRand(), 0.75) * 2850;
      const gx = trackCenterX + Math.cos(ang) * r;
      const gz = trackCenterZ + Math.sin(ang) * r;
      if (!isClearOfTrack(gx, gz, halfWidth + 42)) continue;
      groveCenters.push({ gx, gz, rad: 48 + fRand() * 95 });
    }

    for (let i = 0; i < farCount * 2 && farPts.length < farCount; i++) {
      let fx: number;
      let fz: number;
      if (i % 4 !== 0 && groveCenters.length > 0) {
        const g = groveCenters[i % groveCenters.length];
        const a = fRand() * Math.PI * 2;
        const rr = Math.sqrt(fRand()) * g.rad;
        fx = g.gx + Math.cos(a) * rr;
        fz = g.gz + Math.sin(a) * rr;
      } else {
        const u = Math.sqrt(fRand());
        const rad = 180 + u * 3550;
        const ang = fRand() * Math.PI * 2;
        fx = trackCenterX + Math.cos(ang) * rad;
        fz = trackCenterZ + Math.sin(ang) * rad;
      }
      if (!isClearOfTrack(fx, fz, halfWidth + 24) || !isClearOfStructures(fx, fz)) continue;
      let blocked = false;
      for (let bi = 0; bi < Math.min(340, validBuildings.length); bi++) {
        const b = validBuildings[bi];
        if (Math.abs(fx - b.x) < b.w * 0.62 + 7 && Math.abs(fz - b.z) < b.d * 0.62 + 7) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;
      farPts.push({
        x: fx,
        y: terrainY(fx, fz) - 0.35,
        z: fz,
        s: 0.92 + fRand() * 0.88,
        col: farCols[farPts.length % farCols.length],
      });
    }

    if (farPts.length > 0) {
      const fTrunks = new THREE.InstancedMesh(farTrunkGeo, farTrunkMat, farPts.length);
      const fCrowns = new THREE.InstancedMesh(farCrownGeo, farFoliageMat, farPts.length);
      farPts.forEach((fp, i) => {
        dummy.position.set(fp.x, fp.y, fp.z);
        dummy.rotation.set(0, i * 0.77, 0);
        dummy.scale.setScalar(fp.s);
        dummy.updateMatrix();
        fTrunks.setMatrixAt(i, dummy.matrix);
        fCrowns.setMatrixAt(i, dummy.matrix);
        fCrowns.setColorAt(i, colorObj.setHex(fp.col));
      });
      fTrunks.instanceMatrix.needsUpdate = true;
      fCrowns.instanceMatrix.needsUpdate = true;
      if (fCrowns.instanceColor) fCrowns.instanceColor.needsUpdate = true;
      group.add(fTrunks, fCrowns);
    }
  }

  // 10. Ring 4 Nearby Lombardy Towns & Distant Southern Skyline (2.2 km - 4.8 km)
  {
    const townMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.72,
      metalness: 0.15,
      emissive: isEvening ? new THREE.Color(0x3a2e22) : new THREE.Color(0x000000),
      emissiveIntensity: isEvening ? 0.5 : 0,
    });
    const skylineMat = new THREE.MeshStandardMaterial({
      color: isEvening ? 0x263244 : 0x5d6b7a,
      roughness: 0.45,
      metalness: 0.5,
      emissive: isEvening ? new THREE.Color(0xfbbf24) : new THREE.Color(0x000000),
      emissiveIntensity: isEvening ? 0.35 : 0,
    });
    materialCount += 2;
    const townCount = isLow ? 140 : isHigh ? 360 : 240;
    const townGeo = new THREE.BoxGeometry(1, 1, 1);
    const townsInst = new THREE.InstancedMesh(townGeo, townMat, townCount);
    const townPal = [0xd6c7b4, 0x9ca3af, 0xb8a99a, 0x7c8594];

    // Clusters representing Monza City South, Biassono North-East, Vedano West, Villasanta East (1.9 - 3.6 km)
    const hubs = [
      { cx: trackCenterX - 1800, cz: trackCenterZ + 1750, spread: 750 }, // Monza urban north/center
      { cx: trackCenterX + 1950, cz: trackCenterZ + 650, spread: 680 },  // Villasanta / Arcore
      { cx: trackCenterX - 1900, cz: trackCenterZ - 950, spread: 650 },  // Vedano / Muggiò
      { cx: trackCenterX + 1450, cz: trackCenterZ - 2050, spread: 720 }, // Biassono / Lesmo hills
    ];
    for (let i = 0; i < townCount; i++) {
      const h = hubs[i % hubs.length];
      const ang = (i * 2.39996) % (Math.PI * 2);
      const r = Math.sqrt((i / townCount) * 0.9 + 0.08) * h.spread;
      const bx = h.cx + Math.cos(ang) * r;
      const bz = h.cz + Math.sin(ang) * r;
      const by = terrainY(bx, bz) - 1.5;
      const bw = 16 + (i % 5) * 6;
      const bd = 14 + ((i * 3) % 5) * 5;
      const bh = 9 + (i % 7) * 3.5;
      dummy.position.set(bx, by + bh * 0.5, bz);
      dummy.rotation.set(0, (i * 0.37) % Math.PI, 0);
      dummy.scale.set(bw, bh, bd);
      dummy.updateMatrix();
      townsInst.setMatrixAt(i, dummy.matrix);
      townsInst.setColorAt(i, colorObj.setHex(townPal[i % townPal.length]));
    }
    townsInst.instanceMatrix.needsUpdate = true;
    if (townsInst.instanceColor) townsInst.instanceColor.needsUpdate = true;
    group.add(townsInst);

    // Distant High-Rise Skyline Silhouette along Southern Milan / Monza Horizon (~3.8 - 4.8 km South)
    const skyCount = isLow ? 20 : 48;
    const skyInst = new THREE.InstancedMesh(townGeo, skylineMat, skyCount);
    for (let s = 0; s < skyCount; s++) {
      const bx = trackCenterX + (s - skyCount * 0.5) * 145 + Math.sin(s * 2.1) * 40;
      const bz = trackCenterZ + 3850 + (s % 4) * 240;
      const by = terrainY(bx, bz) - 6;
      const bw = 38 + (s % 4) * 14;
      const bh = 42 + (s % 9) * 14;
      dummy.position.set(bx, by + bh * 0.5, bz);
      dummy.rotation.set(0, (s * 0.19) % 1.0, 0);
      dummy.scale.set(bw, bh, bw * 0.9);
      dummy.updateMatrix();
      skyInst.setMatrixAt(s, dummy.matrix);
    }
    skyInst.instanceMatrix.needsUpdate = true;
    group.add(skyInst);
  }

  // 11. Animated Moving Road Traffic on Outer OSM Highways (Med/High/Ultra)
  const trafficState: Array<{
    pts: Array<[number, number]>;
    speed: number;
    phase: number;
    color: number;
  }> = [];
  let trafficInst: THREE.InstancedMesh | null = null;
  if (!isLow) {
    const arterialRoads = carRoads.filter((r) => r.traffic && r.pts.length >= 3);
    const maxCars = isHigh ? 44 : 24;
    const carPalette = [0xf8fafc, 0x94a3b8, 0x1e293b, 0xb91c1c, 0x2563eb, 0xd97706];
    for (let i = 0; i < maxCars && arterialRoads.length > 0; i++) {
      const rd = arterialRoads[(i * 7) % arterialRoads.length];
      trafficState.push({
        pts: rd.pts,
        speed: 0.045 + (i % 5) * 0.012,
        phase: (i * 0.37) % 1,
        color: carPalette[i % carPalette.length],
      });
    }
    if (trafficState.length > 0) {
      const tBody = new THREE.BoxGeometry(1.9, 0.75, 4.2);
      tBody.translate(0, 0.45, 0);
      const tCabin = new THREE.BoxGeometry(1.6, 0.55, 2.1);
      tCabin.translate(0, 1.0, -0.1);
      const tGeo = mergeNonIndexedGeos([tBody, tCabin]);
      const tMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.38, metalness: 0.35 });
      materialCount++;
      trafficInst = new THREE.InstancedMesh(tGeo, tMat, trafficState.length);
      trafficState.forEach((tc, i) => trafficInst!.setColorAt(i, colorObj.setHex(tc.color)));
      if (trafficInst.instanceColor) trafficInst.instanceColor.needsUpdate = true;
      group.add(trafficInst);
    }
  }

  const updateSurroundings = (elapsedSec: number) => {
    if (!trafficInst || trafficState.length === 0) return;
    for (let i = 0; i < trafficState.length; i++) {
      const tc = trafficState[i];
      // Ping-pong smoothly along finite road segments so vehicles never teleport off road ends
      const rawT = (tc.phase + elapsedSec * tc.speed) % 2.0;
      const ping = rawT <= 1.0 ? rawT : 2.0 - rawT;
      const dir = rawT <= 1.0 ? 1 : -1;
      const segPos = ping * (tc.pts.length - 1);
      const segIdx = Math.min(tc.pts.length - 2, Math.floor(segPos));
      const frac = segPos - segIdx;
      const [ax, az] = tc.pts[segIdx];
      const [bx, bz] = tc.pts[segIdx + 1];
      const wx = ax + (bx - ax) * frac;
      const wz = az + (bz - az) * frac;
      const yaw = Math.atan2((bx - ax) * dir, (bz - az) * dir);
      const laneOff = 1.65;
      const lx = wx + Math.cos(yaw) * laneOff;
      const lz = wz - Math.sin(yaw) * laneOff;
      dummy.position.set(lx, terrainY(lx, lz) + 0.08, lz);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      trafficInst.setMatrixAt(i, dummy.matrix);
    }
    trafficInst.instanceMatrix.needsUpdate = true;
  };

  return {
    materialCount,
    treeCount: usedTrees.length,
    bushCount: usedBushes.length,
    buildingCount: shownBuildings.length,
    updateSurroundings,
  };
}
