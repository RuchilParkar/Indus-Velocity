import * as THREE from 'three';
import { GraphicsQuality, TimeOfDay } from '../types/game';
import { mergeStaticChildMeshes } from './meshBatcher';

export interface MonzaGrandstandSpec {
  id: string;
  label: string;
  lapFraction: number;
  side: -1 | 1; // -1 = Outside (West along main straight), +1 = Inside (East/Infield)
  length: number;
  tiers: number;
  hasRoof: boolean;
  teamBlock: 'solaris' | 'erebus' | 'tifosi' | 'mixed';
  lateralExtra?: number;
}

/**
 * Real Autodromo Nazionale Monza grandstand placement around the 5.793 km clockwise circuit.
 * Verified coordinates match tracks.ts `himalayan-ridge` (start heading North -Z, Turn 1 at ~0.105).
 */
export const MONZA_GRANDSTAND_SPECS: MonzaGrandstandSpec[] = [
  // Main Straight West (-1) opposite the Pit Complex
  { id: '27-30', label: 'Tribune 27-30', lapFraction: 0.955, side: -1, length: 44, tiers: 4, hasRoof: false, teamBlock: 'tifosi' },
  { id: '26c', label: 'Laterale Destra 26C', lapFraction: 0.967, side: -1, length: 56, tiers: 7, hasRoof: true, teamBlock: 'tifosi' },
  { id: '26ab', label: 'Laterale Destra 26A/B', lapFraction: 0.979, side: -1, length: 62, tiers: 7, hasRoof: true, teamBlock: 'solaris' },
  { id: '1', label: 'Tribuna Centrale 1', lapFraction: 0.997, side: -1, length: 96, tiers: 9, hasRoof: true, teamBlock: 'mixed' },
  { id: '2-3', label: 'Centrale Nord 2/3', lapFraction: 0.019, side: -1, length: 54, tiers: 7, hasRoof: true, teamBlock: 'tifosi' },
  { id: '4', label: 'Piscina / Sinistra 4', lapFraction: 0.036, side: -1, length: 48, tiers: 6, hasRoof: true, teamBlock: 'erebus' },
  { id: '6a', label: 'Alta Velocita 6A', lapFraction: 0.056, side: -1, length: 46, tiers: 5, hasRoof: false, teamBlock: 'mixed' },
  { id: '6b', label: 'Alta Velocita 6B', lapFraction: 0.071, side: -1, length: 46, tiers: 5, hasRoof: false, teamBlock: 'tifosi' },
  { id: '6c', label: 'Alta Velocita 6C', lapFraction: 0.086, side: -1, length: 48, tiers: 6, hasRoof: true, teamBlock: 'solaris' },

  // Turn 1-2 Prima Variante
  { id: '8a', label: 'Prima Variante 8A', lapFraction: 0.098, side: -1, length: 44, tiers: 6, hasRoof: true, teamBlock: 'tifosi', lateralExtra: 1.5 },
  { id: '8b', label: 'Prima Variante 8B', lapFraction: 0.111, side: -1, length: 34, tiers: 5, hasRoof: false, teamBlock: 'erebus', lateralExtra: 4.5 },
  { id: '9', label: 'Prima Variante Externa 9', lapFraction: 0.134, side: -1, length: 38, tiers: 5, hasRoof: false, teamBlock: 'mixed', lateralExtra: 2.0 },

  // Curva Grande / Biassono
  { id: '5', label: 'Biassono 5', lapFraction: 0.194, side: -1, length: 44, tiers: 5, hasRoof: false, teamBlock: 'mixed' },

  // Variante della Roggia
  { id: '10', label: 'Roggia 10', lapFraction: 0.312, side: -1, length: 46, tiers: 5, hasRoof: false, teamBlock: 'tifosi' },

  // Curva di Lesmo 1 & 2
  { id: 'lesmo-1', label: 'Lesmo 1', lapFraction: 0.388, side: -1, length: 40, tiers: 4, hasRoof: false, teamBlock: 'mixed' },
  { id: 'lesmo-2', label: 'Lesmo 2', lapFraction: 0.446, side: -1, length: 38, tiers: 4, hasRoof: false, teamBlock: 'erebus' },

  // Variante Ascari
  { id: '12', label: 'Ascari 12', lapFraction: 0.625, side: -1, length: 44, tiers: 5, hasRoof: false, teamBlock: 'tifosi' },
  { id: '13-14', label: 'Ascari 13/14', lapFraction: 0.646, side: -1, length: 48, tiers: 6, hasRoof: true, teamBlock: 'solaris' },
  { id: '15-16', label: 'Uscita Ascari 15/16', lapFraction: 0.669, side: 1, length: 44, tiers: 5, hasRoof: false, teamBlock: 'mixed' },

  // Curva Parabolica (Alboreto) & Vedano
  { id: '21a', label: 'Parabolica 21A', lapFraction: 0.842, side: -1, length: 44, tiers: 6, hasRoof: true, teamBlock: 'tifosi' },
  { id: '21b', label: 'Parabolica 21B', lapFraction: 0.858, side: -1, length: 46, tiers: 6, hasRoof: true, teamBlock: 'erebus' },
  { id: '23', label: 'Parabolica Interna 23', lapFraction: 0.865, side: 1, length: 44, tiers: 4, hasRoof: false, teamBlock: 'mixed' },
  { id: '22', label: 'Tribuna Parabolica 22', lapFraction: 0.875, side: -1, length: 56, tiers: 7, hasRoof: true, teamBlock: 'tifosi' },
  { id: '24', label: 'Vedano 24', lapFraction: 0.896, side: -1, length: 44, tiers: 5, hasRoof: false, teamBlock: 'solaris' },
];

export interface MonzaComplexResult {
  /** World positions along pit complex to keep woodland groves cleanly outside buildings/apron. */
  exclusionZones: Array<{ x: number; z: number; radius: number }>;
  /** Podium spotlight or animated pit elements */
  updateComplex: (elapsedSec: number) => void;
}

/**
 * Builds the merged single-draw-call mold of an individual stadium bucket seat (seat pan + backrest)
 * so thousands of individual grandstand seats render via one InstancedMesh.
 */
export function createBucketSeatGeometry(): THREE.BufferGeometry {
  const pan = new THREE.BoxGeometry(0.44, 0.08, 0.44);
  pan.translate(0, 0.22, 0.04);
  const back = new THREE.BoxGeometry(0.44, 0.44, 0.08);
  back.translate(0, 0.44, -0.17);
  const base = new THREE.BoxGeometry(0.14, 0.2, 0.14);
  base.translate(0, 0.1, 0);

  const parts = [pan, back, base].map((g) => (g.index ? g.toNonIndexed() : g));
  pan.dispose();
  back.dispose();
  base.dispose();

  let vertTotal = 0;
  parts.forEach((p) => {
    vertTotal += (p.getAttribute('position') as THREE.BufferAttribute).count;
  });
  const pos = new Float32Array(vertTotal * 3);
  const nrm = new Float32Array(vertTotal * 3);
  let vOff = 0;
  parts.forEach((p) => {
    const pa = p.getAttribute('position') as THREE.BufferAttribute;
    const na = p.getAttribute('normal') as THREE.BufferAttribute;
    pos.set(pa.array as Float32Array, vOff * 3);
    nrm.set(na.array as Float32Array, vOff * 3);
    vOff += pa.count;
    p.dispose();
  });
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  return merged;
}

/**
 * Builds an articulated 3D human spectator silhouette (legs, jacket torso, twin cheering arms, head)
 * with an `aPartType` vertex attribute:
 * 0 = trousers/legs, 1 = torso/shirt, 2 = head/skin, 3 = upper/raising cheering arms
 */
export function createArticulatedSpectatorGeometry(): THREE.BufferGeometry {
  const legs = new THREE.BoxGeometry(0.36, 0.48, 0.24);
  legs.translate(0, 0.24, 0);

  const torso = new THREE.BoxGeometry(0.46, 0.54, 0.28);
  torso.translate(0, 0.75, 0);

  const armL = new THREE.BoxGeometry(0.14, 0.48, 0.14);
  armL.rotateZ(0.28);
  armL.translate(-0.31, 0.86, 0.04);

  const armR = new THREE.BoxGeometry(0.14, 0.48, 0.14);
  armR.rotateZ(-0.28);
  armR.translate(0.31, 0.86, 0.04);

  const head = new THREE.BoxGeometry(0.24, 0.26, 0.24);
  head.translate(0, 1.18, 0);

  const rawParts: Array<{ geo: THREE.BufferGeometry; partType: number }> = [
    { geo: legs, partType: 0 },
    { geo: torso, partType: 1 },
    { geo: armL, partType: 3 },
    { geo: armR, partType: 3 },
    { geo: head, partType: 2 },
  ];

  const nonIdx = rawParts.map(({ geo, partType }) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    geo.dispose();
    return { g, partType };
  });

  let totalVerts = 0;
  nonIdx.forEach(({ g }) => {
    totalVerts += (g.getAttribute('position') as THREE.BufferAttribute).count;
  });

  const posArr = new Float32Array(totalVerts * 3);
  const nrmArr = new Float32Array(totalVerts * 3);
  const uvArr = new Float32Array(totalVerts * 2);
  const partArr = new Float32Array(totalVerts);

  let vOff = 0;
  nonIdx.forEach(({ g, partType }) => {
    const pa = g.getAttribute('position') as THREE.BufferAttribute;
    const na = g.getAttribute('normal') as THREE.BufferAttribute;
    const ua = g.getAttribute('uv') as THREE.BufferAttribute;
    posArr.set(pa.array as Float32Array, vOff * 3);
    nrmArr.set(na.array as Float32Array, vOff * 3);
    uvArr.set(ua.array as Float32Array, vOff * 2);
    partArr.fill(partType, vOff, vOff + pa.count);
    vOff += pa.count;
    g.dispose();
  });

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(nrmArr, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  merged.setAttribute('aPartType', new THREE.BufferAttribute(partArr, 1));
  return merged;
}

function createTextBannerTexture(text: string, bg = '#11161f', fg = '#f8fafc', stripe = '#b91c1c'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 1024, 128);
    ctx.fillStyle = stripe;
    ctx.fillRect(0, 0, 1024, 14);
    ctx.fillRect(0, 114, 1024, 14);
    ctx.fillStyle = fg;
    ctx.font = '700 48px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 512, 66);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createTimingPylonTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#090d14';
    ctx.fillRect(0, 0, 128, 512);
    ctx.fillStyle = '#b91c1c';
    ctx.fillRect(0, 0, 128, 44);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('MONZA', 64, 28);

    const rows = [
      { pos: '1', code: 'NR', col: '#c9a227' },
      { pos: '2', code: 'HAD', col: '#ef4444' },
      { pos: '3', code: 'SAT', col: '#f8fafc' },
      { pos: '4', code: 'BEL', col: '#38bdf8' },
      { pos: '5', code: 'OKA', col: '#facc15' },
      { pos: '6', code: 'MAR', col: '#a3e635' },
      { pos: '7', code: 'KOR', col: '#fb923c' },
      { pos: '8', code: 'DEV', col: '#cbd5e1' },
    ];
    ctx.textAlign = 'left';
    rows.forEach((r, idx) => {
      const y = 76 + idx * 52;
      ctx.fillStyle = '#18202c';
      ctx.fillRect(8, y - 22, 112, 42);
      ctx.fillStyle = r.col;
      ctx.fillRect(8, y - 22, 8, 42);
      ctx.font = 'bold 24px monospace';
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(`${r.pos} ${r.code}`, 24, y + 7);
    });
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds the authentic real-scale Monza Pit Complex:
 * - ~196 m two-story pit building + 12 illuminated garage bays + paddock club glass terrace + reticular roof
 * - Animated/posed 3D pit crew mechanics inside/beside bays & pit-wall race engineers
 * - Multi-story curved glass Race Control Tower ("Direzione Gara") + illuminated timing pylon
 * - Iconic Monza cantilevered overhanging Podium just past the start/finish line (5.45 m min clear height)
 * - Steel-truss Start/Finish light gantry + 5 twin starting light pods
 */
export function buildMonzaPitAndStartComplex(params: {
  group: THREE.Group;
  samples: THREE.Vector3[];
  tangents: THREE.Vector3[];
  normals: THREE.Vector3[];
  binormals: THREE.Vector3[];
  totalLength: number;
  halfWidth: number;
  groundY: number;
  getTerrainY: (x: number, z: number) => number;
  quality: GraphicsQuality;
  timeOfDay: TimeOfDay;
  anisotropy: number;
  roadSurfaceOffset: number;
  ownedTextures: THREE.Texture[];
}): {
  startLights: THREE.Mesh[];
  complex: MonzaComplexResult;
} {
  const {
    group,
    samples,
    tangents,
    binormals,
    totalLength,
    halfWidth,
    getTerrainY,
    quality,
    timeOfDay,
    anisotropy,
    roadSurfaceOffset,
    ownedTextures,
  } = params;

  const isLow = quality === 'Low';
  const isEvening = timeOfDay === 'Evening';
  const sampleCount = samples.length;
  const exclusionZones: Array<{ x: number; z: number; radius: number }> = [];

  // Center the 196 m Monza pit complex ~32 m south of Start/Finish along the inside (+1) straight
  const centerOffsetMeters = -32;
  const centerIdx =
    ((Math.round((centerOffsetMeters / totalLength) * sampleCount) % sampleCount) + sampleCount) % sampleCount;
  const pAnchorBase = samples[centerIdx];
  const pTan = tangents[centerIdx];
  const pRight = binormals[centerIdx];
  const pYaw = Math.atan2(pTan.x, pTan.z);

  const localUp = new THREE.Vector3(0, 1, 0);
  const pitLength = 196;
  const pitLatCenter = halfWidth + 19.6; // Inside (+1): wall at +10.9m, pit apron +11..+16.5m, building front +17.5m..+30.5m
  const paddockOrigin = pAnchorBase.clone().addScaledVector(pRight, pitLatCenter);

  // Exclude trees across full 240 m pit & paddock footprint
  for (let z = -125; z <= 125; z += 35) {
    const wp = pAnchorBase.clone().addScaledVector(pRight, pitLatCenter).addScaledVector(pTan, z);
    exclusionZones.push({ x: wp.x, z: wp.z, radius: 42 });
  }

  const paddock = new THREE.Group();
  paddock.position.copy(paddockOrigin);
  paddock.rotation.y = pYaw;

  // Materials (high contrast brushed steel, smoked solar glass, concrete plinth, crimson Monza trim)
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x3b424e, roughness: 0.84, metalness: 0.08 });
  const apronMat = new THREE.MeshStandardMaterial({
    color: 0x2a303a,
    roughness: 0.78,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const wallDarkMat = new THREE.MeshStandardMaterial({ color: 0x1b2029, roughness: 0.65, metalness: 0.35 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x8b95a5, roughness: 0.34, metalness: 0.78 });
  const claddingMat = new THREE.MeshStandardMaterial({ color: 0xd8dde6, roughness: 0.48, metalness: 0.32 });
  const solarGlassMat = new THREE.MeshStandardMaterial({
    color: 0x1e3a5f,
    emissive: isEvening ? 0x264873 : 0x0d1f36,
    emissiveIntensity: isEvening ? 0.65 : 0.25,
    roughness: 0.1,
    metalness: 0.88,
  });
  const trimRedMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.45, metalness: 0.2 });
  const trimGoldMat = new THREE.MeshStandardMaterial({ color: 0xc9a227, roughness: 0.32, metalness: 0.7 });
  const garageGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: new THREE.Color(0xffe7b3),
    emissiveIntensity: isEvening ? 1.15 : 0.75,
    roughness: 0.35,
  });
  const yellowLineMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });

  // Grounding plinth under entire 196 m pit building + behind paddock
  // Note: When rotated by yaw = atan2(t.x, t.z), local +X points toward the track (-binormal), -X away (+binormal).
  const groundMinY = Math.min(
    paddockOrigin.y,
    getTerrainY(paddockOrigin.x, paddockOrigin.z),
    getTerrainY(paddockOrigin.x + pRight.x * 10, paddockOrigin.z + pRight.z * 10)
  );
  const plinthH = Math.max(0.8, paddockOrigin.y - groundMinY + 0.6);
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(15.5, plinthH, pitLength + 6), concreteMat);
  plinth.position.set(-1.8, -plinthH * 0.5 + 0.06, 0);
  paddock.add(plinth);

  // Dedicated Concrete Pit-Lane Apron (between pit wall +11.2 m and garage front +17.5 m -> local x = +6.5 .. +14.2)
  const apron = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.08, pitLength + 46), apronMat);
  apron.position.set(10.2, roadSurfaceOffset + 0.01, 0);
  paddock.add(apron);

  // Yellow pit-lane fast-lane line & red/white pit boxes along apron (+12.6 m local X)
  const fastLine = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.02, pitLength + 34), yellowLineMat);
  fastLine.position.set(12.6, roadSurfaceOffset + 0.05, 0);
  paddock.add(fastLine);

  // Pit Wall Command Stanchions along barrier line (local x = +14.2 m, right behind track barrier)
  const pitWallWall = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.35, 136), concreteMat);
  pitWallWall.position.set(14.2, 0.68, 0);
  paddock.add(pitWallWall);

  for (let sIdx = -54; sIdx <= 54; sIdx += 27) {
    const boothDeck = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.16, 16), wallDarkMat);
    boothDeck.position.set(13.8, 1.42, sIdx);
    const boothRoof = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.12, 16.4), steelMat);
    boothRoof.position.set(13.8, 3.25, sIdx);
    const boothTrim = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 16.4), sIdx % 54 === 0 ? trimGoldMat : trimRedMat);
    boothTrim.position.set(14.65, 3.25, sIdx);
    const boothGlass = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.95, 15.2), solarGlassMat);
    boothGlass.position.set(14.48, 1.95, sIdx);
    paddock.add(boothDeck, boothRoof, boothTrim, boothGlass);
    [-7.6, 0, 7.6].forEach((pOff) => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.85, 0.12), steelMat);
      post.position.set(13.2, 2.35, sIdx + pOff);
      paddock.add(post);
    });
  }

  // Main Two-Story Pit Building Core (local x = +5.5 .. -7.4 -> 12.9 m deep, 196 m long!)
  const lowerCore = new THREE.Mesh(new THREE.BoxGeometry(11.6, 4.1, pitLength), wallDarkMat);
  lowerCore.position.set(-1.2, 2.05, 0);
  paddock.add(lowerCore);

  // Upper Paddock Club Mezzanine & Hospitality Floor (4.1 m -> 8.8 m)
  const upperCore = new THREE.Mesh(new THREE.BoxGeometry(12.2, 4.5, pitLength), claddingMat);
  upperCore.position.set(-1.0, 6.35, 0);
  paddock.add(upperCore);

  // Full-length smoked solar glass curtain wall on Level 2 facing the track (+X side)
  const upperGlass = new THREE.Mesh(new THREE.BoxGeometry(0.25, 3.3, pitLength - 6), solarGlassMat);
  upperGlass.position.set(5.15, 6.4, 0);
  paddock.add(upperGlass);

  // Exterior cantilevered Level 2 balcony + smoked glass balustrade
  const balconySlab = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.28, pitLength + 1), steelMat);
  balconySlab.position.set(6.3, 4.24, 0);
  const balconyRail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.05, pitLength + 0.6), solarGlassMat);
  balconyRail.position.set(7.52, 4.88, 0);
  const balconyTopBar = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, pitLength + 0.6), steelMat);
  balconyTopBar.position.set(7.52, 5.44, 0);
  paddock.add(balconySlab, balconyRail, balconyTopBar);

  // Heavy Monza modernized reticular steel rooftop canopy overhanging pit lane (+X side)
  const roofDeck = new THREE.Mesh(new THREE.BoxGeometry(16.8, 0.45, pitLength + 4), wallDarkMat);
  roofDeck.position.set(0.8, 8.92, 0);
  const roofFascia = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.56, pitLength + 4.2), trimRedMat);
  roofFascia.position.set(9.18, 9.0, 0);
  paddock.add(roofDeck, roofFascia);

  // Structural steel upright columns & reticular roof girders at 24 m Monza intervals
  for (let z = -96; z <= 96; z += 24) {
    const frontCol = new THREE.Mesh(new THREE.BoxGeometry(0.45, 9.1, 0.55), steelMat);
    frontCol.position.set(5.4, 4.55, z);
    const trussChord = new THREE.Mesh(new THREE.BoxGeometry(17.2, 0.68, 0.42), steelMat);
    trussChord.position.set(0.9, 9.48, z);
    const frontStrut = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.9, 0.24), steelMat);
    frontStrut.position.set(8.8, 9.25, z);
    paddock.add(frontCol, trussChord, frontStrut);
  }

  // Monza Building Signage Board on Pit Roof Fascia facing track (+X side)
  const pitBannerTex = createTextBannerTexture('AUTODROMO DI MONZA  ·  PADDOCK & PITS', '#0f172a', '#f8fafc', '#b91c1c');
  ownedTextures.push(pitBannerTex);
  const pitSign = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 1.35),
    new THREE.MeshBasicMaterial({ map: pitBannerTex, side: THREE.DoubleSide })
  );
  pitSign.rotation.y = Math.PI / 2;
  pitSign.position.set(9.36, 9.75, -18);
  paddock.add(pitSign);

  // 12 Team Garage Bays across the 196 m Ground Floor + Overhead Wheel-Gun Gantry Booms
  const garageCount = 12;
  const bayPitch = 15.2;
  const crewWorldSpots: Array<{ pos: THREE.Vector3; yaw: number; color: number }> = [];
  const teamAccentPalette = [0xc9a227, 0xb91c1c, 0x38bdf8, 0x22c55e, 0xf97316, 0xe5e7eb];

  for (let b = 0; b < garageCount; b++) {
    const bz = -((garageCount - 1) * 0.5) * bayPitch + b * bayPitch;
    const accentColor = teamAccentPalette[b % teamAccentPalette.length];

    // Illuminated garage doorway facing track (+X side)
    const bayLight = new THREE.Mesh(new THREE.BoxGeometry(0.35, 3.1, 10.6), garageGlowMat);
    bayLight.position.set(4.68, 1.6, bz);
    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.36, 11.4), wallDarkMat);
    doorFrame.position.set(5.05, 3.32, bz);
    const pierL = new THREE.Mesh(new THREE.BoxGeometry(0.85, 3.6, 1.4), claddingMat);
    pierL.position.set(5.1, 1.8, bz - bayPitch * 0.5);
    paddock.add(bayLight, doorFrame, pierL);

    if (b === garageCount - 1) {
      const pierEnd = new THREE.Mesh(new THREE.BoxGeometry(0.85, 3.6, 1.4), claddingMat);
      pierEnd.position.set(5.1, 1.8, bz + bayPitch * 0.5);
      paddock.add(pierEnd);
    }

    // Team garage livery fascia header
    const bayHeader = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.42, 10.8),
      new THREE.MeshBasicMaterial({ color: accentColor })
    );
    bayHeader.position.set(5.32, 3.72, bz);
    paddock.add(bayHeader);

    // Pit-box stop stripes painted on concrete apron in front of garage
    if (!isLow) {
      const boxStrip = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.02, 5.2), yellowLineMat);
      boxStrip.position.set(9.2, roadSurfaceOffset + 0.05, bz);
      paddock.add(boxStrip);
    }

    // Pneumatic Wheel-Gun Boom Arms high above apron (y = 3.55 m)
    if (!isLow && b % 2 === 0) {
      const boom = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.14, 0.18), steelMat);
      boom.position.set(7.3, 3.55, bz);
      paddock.add(boom);
    }

    // 2 Pit Crew Mechanics standing beside garage bay & apron edge
    const crewCap = isLow ? 1 : 2;
    for (let c = 0; c < crewCap; c++) {
      const localC = new THREE.Vector3(6.2 + c * 1.1, 0, bz + (c === 0 ? -1.8 : 1.8));
      localC.applyAxisAngle(localUp, pYaw).add(paddockOrigin);
      crewWorldSpots.push({
        pos: localC,
        yaw: pYaw + Math.PI / 2,
        color: accentColor,
      });
    }
  }

  // Pit-Wall Engineers standing behind command wall booths
  const engineerCount = isLow ? 6 : 12;
  for (let e = 0; e < engineerCount; e++) {
    const ez = -52 + (e / Math.max(1, engineerCount - 1)) * 104;
    const localE = new THREE.Vector3(13.7, 1.48, ez).applyAxisAngle(localUp, pYaw).add(paddockOrigin);
    crewWorldSpots.push({
      pos: localE,
      yaw: pYaw + Math.PI / 2,
      color: e < engineerCount / 2 ? 0xc9a227 : 0xb91c1c,
    });
  }

  // Multi-Story Curved-Glass Race Control Tower ("Direzione Gara") at north end of pit building (z = +106 m local)
  const towerZ = 106;
  const towerCore = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 4.9, 21.5, 14), concreteMat);
  towerCore.position.set(0.2, 10.75, towerZ);
  paddock.add(towerCore);

  // Stacked glass observation pods & horizontal steel sun-breakers
  [10.8, 14.4, 18.0].forEach((ty, tIdx) => {
    const podR = 5.4 + tIdx * 0.25;
    const podGlass = new THREE.Mesh(new THREE.CylinderGeometry(podR, podR * 0.96, 2.7, 14), solarGlassMat);
    podGlass.position.set(0.2, ty, towerZ);
    const podSlab = new THREE.Mesh(new THREE.CylinderGeometry(podR + 0.55, podR + 0.55, 0.34, 14), steelMat);
    podSlab.position.set(0.2, ty - 1.48, towerZ);
    const louver = new THREE.Mesh(new THREE.CylinderGeometry(podR + 0.5, podR + 0.5, 0.26, 14), tIdx === 2 ? trimRedMat : claddingMat);
    louver.position.set(0.2, ty + 1.42, towerZ);
    paddock.add(podGlass, podSlab, louver);
  });

  // Control Tower roof mast + illuminated timing pylon facing Tribuna Centrale (+X)
  const towerSpire = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.28, 7.5, 6), steelMat);
  towerSpire.position.set(0.2, 24.8, towerZ);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 8), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
  beacon.position.set(0.2, 28.6, towerZ);
  paddock.add(towerSpire, beacon);

  const pylonTex = createTimingPylonTexture();
  ownedTextures.push(pylonTex);
  const pylonBody = new THREE.Mesh(new THREE.BoxGeometry(1.1, 14.2, 3.2), wallDarkMat);
  pylonBody.position.set(6.4, 10.6, towerZ);
  const pylonScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(3.0, 13.4),
    new THREE.MeshBasicMaterial({ map: pylonTex, side: THREE.DoubleSide })
  );
  pylonScreen.position.set(6.98, 10.6, towerZ);
  pylonScreen.rotation.y = Math.PI / 2;
  paddock.add(pylonBody, pylonScreen);

  // Iconic Monza Cantilevered Podium extending out toward trackside pit wall at s = +18 m (z = +50 m local)
  // Minimum underside clearance y = 5.45 m, inner lip at local x = +11.4 m (pit wall outer boundary, never over racing asphalt!)
  const podiumZ = 50;
  const podiumTowerSupport = new THREE.Mesh(new THREE.BoxGeometry(2.6, 7.2, 4.4), steelMat);
  podiumTowerSupport.position.set(5.6, 3.6, podiumZ);
  paddock.add(podiumTowerSupport);

  // Cantilevered twin steel truss booms projecting toward trackside
  [-1.5, 1.5].forEach((pzOff) => {
    const boom = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.55, 0.42), steelMat);
    boom.position.set(9.2, 5.45, podiumZ + pzOff);
    const diag = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.28, 0.28), steelMat);
    diag.position.set(7.6, 4.35, podiumZ + pzOff);
    diag.rotation.z = 0.52;
    paddock.add(boom, diag);
  });

  // Circular/Octagonal Cantilevered Podium Deck (y = 5.85 m, clear underside > 5.45 m)
  const podiumDeck = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 3.8, 0.42, 16), claddingMat);
  podiumDeck.position.set(11.4, 5.88, podiumZ);
  const podiumRim = new THREE.Mesh(new THREE.CylinderGeometry(4.32, 4.32, 0.26, 16), trimRedMat);
  podiumRim.position.set(11.4, 5.95, podiumZ);
  const podiumRail = new THREE.Mesh(
    new THREE.CylinderGeometry(4.12, 4.12, 0.95, 16, 1, true),
    new THREE.MeshStandardMaterial({
      color: 0x93c5fd,
      transparent: true,
      opacity: 0.38,
      roughness: 0.1,
      metalness: 0.7,
      side: THREE.DoubleSide,
    })
  );
  podiumRail.position.set(11.4, 6.55, podiumZ);
  paddock.add(podiumDeck, podiumRim, podiumRail);

  // 3-Step Podium Blocks + Winner Backdrop Arch facing Tribuna Centrale & Straight (+X)
  const step1 = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.65, 1.35), claddingMat);
  step1.position.set(12.2, 6.4, podiumZ);
  const step2 = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.42, 1.2), trimGoldMat);
  step2.position.set(12.0, 6.28, podiumZ - 1.4);
  const step3 = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.28, 1.2), steelMat);
  step3.position.set(12.0, 6.21, podiumZ + 1.4);
  const podiumBackwall = new THREE.Mesh(new THREE.BoxGeometry(0.32, 2.8, 6.4), wallDarkMat);
  podiumBackwall.position.set(10.1, 7.45, podiumZ);
  const podiumCanopy = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.22, 7.2), trimRedMat);
  podiumCanopy.position.set(12.0, 8.95, podiumZ);
  paddock.add(step1, step2, step3, podiumBackwall, podiumCanopy);

  mergeStaticChildMeshes(paddock);
  group.add(paddock);

  // Instanced Animated-Pose 3D Pit Crew Mechanics & Pit-Wall Engineers
  let crewSuitsMesh: THREE.InstancedMesh | null = null;
  const crewBaseData = crewWorldSpots;
  if (crewWorldSpots.length > 0) {
    const cSuitGeo = new THREE.BoxGeometry(0.46, 0.96, 0.3);
    const cHelmGeo = new THREE.SphereGeometry(0.18, 8, 8);
    const cSuitMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 });
    const cHelmMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.28, metalness: 0.15 });
    crewSuitsMesh = new THREE.InstancedMesh(cSuitGeo, cSuitMat, crewWorldSpots.length);
    const crewHelmsMesh = new THREE.InstancedMesh(cHelmGeo, cHelmMat, crewWorldSpots.length);
    const dObj = new THREE.Object3D();
    const colTmp = new THREE.Color();
    crewWorldSpots.forEach((cm, idx) => {
      dObj.position.set(cm.pos.x, cm.pos.y + 0.52, cm.pos.z);
      dObj.rotation.set(0, cm.yaw, 0);
      dObj.scale.setScalar(1);
      dObj.updateMatrix();
      crewSuitsMesh!.setMatrixAt(idx, dObj.matrix);
      crewSuitsMesh!.setColorAt(idx, colTmp.setHex(cm.color));

      dObj.position.set(cm.pos.x, cm.pos.y + 1.18, cm.pos.z);
      dObj.updateMatrix();
      crewHelmsMesh.setMatrixAt(idx, dObj.matrix);
    });
    crewSuitsMesh.instanceMatrix.needsUpdate = true;
    if (crewSuitsMesh.instanceColor) crewSuitsMesh.instanceColor.needsUpdate = true;
    crewHelmsMesh.instanceMatrix.needsUpdate = true;
    group.add(crewSuitsMesh, crewHelmsMesh);
  }

  // Monza Engineered Steel-Truss Start/Finish Gantry + 5 Twin FIA Start Lights (s = 0)
  const startPos = samples[0];
  const startTan = tangents[0];
  const gantryGroup = new THREE.Group();
  gantryGroup.position.copy(startPos);
  gantryGroup.rotation.y = Math.atan2(startTan.x, startTan.z);

  const gantrySpanX = halfWidth * 2 + 10.6; // Clear legs at +/-11.3m completely outside barriers (+/-10.9m)
  const legOffset = halfWidth + 5.3;

  [-1, 1].forEach((sideSign) => {
    const lx = sideSign * legOffset;
    // Twin vertical steel truss chords per side leg
    [-0.55, 0.55].forEach((lz) => {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.32, 7.6, 0.32), steelMat);
      col.position.set(lx, 3.8, lz);
      gantryGroup.add(col);
    });
    // Cross braces on leg
    for (let cy = 1.4; cy <= 6.2; cy += 1.6) {
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 1.35), steelMat);
      brace.position.set(lx, cy, 0);
      gantryGroup.add(brace);
    }
  });

  // Main upper & lower truss chords spanning across track (y = 5.95 m clear underside!)
  const lowerChord = new THREE.Mesh(new THREE.BoxGeometry(gantrySpanX, 0.24, 1.35), wallDarkMat);
  lowerChord.position.set(0, 6.08, 0);
  const upperChord = new THREE.Mesh(new THREE.BoxGeometry(gantrySpanX + 0.6, 0.24, 1.35), steelMat);
  upperChord.position.set(0, 7.45, 0);
  gantryGroup.add(lowerChord, upperChord);

  // Diagonal truss verticals across overhead bridge
  for (let bx = -legOffset + 2; bx <= legOffset - 2; bx += 2.2) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.35, 1.25), steelMat);
    post.position.set(bx, 6.76, 0);
    gantryGroup.add(post);
  }

  // Monza Header Timing Banner spanning center of gantry
  const gantryBannerTex = createTextBannerTexture('MONZA AUTODROMO  ·  GP D\'ITALIA', '#0f172a', '#f8fafc', '#c9a227');
  ownedTextures.push(gantryBannerTex);
  const gBanner = new THREE.Mesh(
    new THREE.BoxGeometry(gantrySpanX - 3.6, 1.05, 1.42),
    new THREE.MeshBasicMaterial({ map: gantryBannerTex })
  );
  gBanner.position.set(0, 6.78, 0);
  gantryGroup.add(gBanner);

  // Checkered Start/Finish Line on Asphalt
  const checkerCanvas = document.createElement('canvas');
  checkerCanvas.width = 256;
  checkerCanvas.height = 64;
  const cCtx = checkerCanvas.getContext('2d');
  if (cCtx) {
    const sq = 16;
    for (let y = 0; y < 64; y += sq) {
      for (let x = 0; x < 256; x += sq) {
        cCtx.fillStyle = (x / sq + y / sq) % 2 === 0 ? '#ffffff' : '#111318';
        cCtx.fillRect(x, y, sq, sq);
      }
    }
  }
  const checkerTex = new THREE.CanvasTexture(checkerCanvas);
  checkerTex.wrapS = THREE.RepeatWrapping;
  checkerTex.wrapT = THREE.RepeatWrapping;
  checkerTex.colorSpace = THREE.SRGBColorSpace;
  checkerTex.anisotropy = anisotropy;
  ownedTextures.push(checkerTex);

  const finishLine = new THREE.Mesh(
    new THREE.PlaneGeometry(halfWidth * 2 - 0.16, 2.8),
    new THREE.MeshBasicMaterial({
      map: checkerTex,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    })
  );
  finishLine.rotation.x = -Math.PI / 2;
  finishLine.position.y = roadSurfaceOffset + 0.004;
  gantryGroup.add(finishLine);

  // Suspended FIA 5-Pod Start Light Housing Bar centered at y = 5.42 m facing grid cars (-Z side!)
  const lightBarBack = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.72, 0.45), wallDarkMat);
  lightBarBack.position.set(0, 5.42, -0.65);
  gantryGroup.add(lightBarBack);

  const startLights: THREE.Mesh[] = [];
  for (let i = 0; i < 5; i++) {
    const podHousing = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.62, 0.32), wallDarkMat);
    podHousing.position.set((i - 2) * 1.25, 5.42, -0.85);
    gantryGroup.add(podHousing);

    const lightMat = new THREE.MeshStandardMaterial({
      color: 0x2a0808,
      emissive: 0x000000,
      roughness: 0.18,
    });
    const lightBulb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 12), lightMat);
    lightBulb.position.set((i - 2) * 1.25, 5.42, -1.02);
    gantryGroup.add(lightBulb);
    startLights.push(lightBulb);
  }

  mergeStaticChildMeshes(gantryGroup, { skipObjects: new Set(startLights) });
  group.add(gantryGroup);

  void crewBaseData;

  return {
    startLights,
    complex: {
      exclusionZones,
      updateComplex: (_elapsedSec: number) => {
        // Static/shader elements stay zero-cost; reserved for future animated gantry beacons
      },
    },
  };
}

/**
 * Builds the iconic Monza Steel-Truss Pedestrian Overpass Bridges spanning the track
 * at Curva Grande exit (~0.155) and Serraglio straight (~0.580), safely clearing all cars/cameras (>= 7.1m).
 */
export function buildMonzaPedestrianBridges(params: {
  group: THREE.Group;
  samples: THREE.Vector3[];
  tangents: THREE.Vector3[];
  totalLength: number;
  halfWidth: number;
  getTerrainY: (x: number, z: number) => number;
  ownedTextures: THREE.Texture[];
}): void {
  const { group, samples, tangents, halfWidth, getTerrainY, ownedTextures } = params;
  const sampleCount = samples.length;
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x7c8696, roughness: 0.36, metalness: 0.78 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e2430, roughness: 0.55, metalness: 0.35 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x93c5fd,
    transparent: true,
    opacity: 0.35,
    roughness: 0.1,
    metalness: 0.7,
    side: THREE.DoubleSide,
  });
  const roofTrimMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.45 });

  const bridgeSpecs = [
    { frac: 0.155, title: 'PASSERELLA CURVA GRANDE · MONZA' },
    { frac: 0.580, title: 'PASSERELLA SERRAGLIO · MONZA' },
  ];

  const legX = halfWidth + 6.8; // Outside barriers (+/- 10.9m) -> legs at +/-12.8m
  const spanX = legX * 2 + 1.2;
  const deckY = 7.25;

  bridgeSpecs.forEach((b) => {
    const sIdx = Math.round(b.frac * sampleCount) % sampleCount;
    const p = samples[sIdx];
    const t = tangents[sIdx];
    const bridgeGroup = new THREE.Group();
    bridgeGroup.position.copy(p);
    bridgeGroup.rotation.y = Math.atan2(t.x, t.z);

    // Side stair towers grounded down into terrainY
    [-1, 1].forEach((side) => {
      const lx = side * legX;
      const rightWorld = new THREE.Vector3(Math.cos(bridgeGroup.rotation.y), 0, -Math.sin(bridgeGroup.rotation.y));
      const worldX = p.x + rightWorld.x * lx;
      const worldZ = p.z + rightWorld.z * lx;
      const gy = Math.min(p.y, getTerrainY(worldX, worldZ)) - 0.5;
      const colH = deckY + 2.8 - gy;

      const leg1 = new THREE.Mesh(new THREE.BoxGeometry(0.45, colH, 0.45), steelMat);
      leg1.position.set(lx, gy + colH * 0.5, -1.2);
      const leg2 = new THREE.Mesh(new THREE.BoxGeometry(0.45, colH, 0.45), steelMat);
      leg2.position.set(lx, gy + colH * 0.5, 1.2);
      const stairBox = new THREE.Mesh(new THREE.BoxGeometry(1.9, colH * 0.9, 3.2), darkMat);
      stairBox.position.set(lx + side * 1.15, gy + colH * 0.45, 0);
      bridgeGroup.add(leg1, leg2, stairBox);
    });

    // Enclosed Glass & Steel Truss Pedestrian Walkway Span
    const deck = new THREE.Mesh(new THREE.BoxGeometry(spanX, 0.36, 3.0), darkMat);
    deck.position.set(0, deckY, 0);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(spanX + 0.6, 0.24, 3.4), darkMat);
    roof.position.set(0, deckY + 2.65, 0);
    const glassFront = new THREE.Mesh(new THREE.PlaneGeometry(spanX - 2, 1.85), glassMat);
    glassFront.position.set(0, deckY + 1.2, 1.48);
    const glassBack = new THREE.Mesh(new THREE.PlaneGeometry(spanX - 2, 1.85), glassMat);
    glassBack.position.set(0, deckY + 1.2, -1.48);
    const fascia = new THREE.Mesh(new THREE.BoxGeometry(spanX + 0.4, 0.22, 3.5), roofTrimMat);
    fascia.position.set(0, deckY + 2.75, 0);
    bridgeGroup.add(deck, roof, glassFront, glassBack, fascia);

    for (let bx = -legX + 1.5; bx <= legX - 1.5; bx += 2.6) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.55, 3.1), steelMat);
      rib.position.set(bx, deckY + 1.35, 0);
      bridgeGroup.add(rib);
    }

    const tex = createTextBannerTexture(b.title, '#0f172a', '#f8fafc', '#c9a227');
    ownedTextures.push(tex);
    const signMat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide });
    const sFront = new THREE.Mesh(new THREE.PlaneGeometry(spanX - 5.2, 0.92), signMat);
    sFront.position.set(0, deckY + 2.05, 1.56);
    const sBack = new THREE.Mesh(new THREE.PlaneGeometry(spanX - 5.2, 0.92), signMat);
    sBack.position.set(0, deckY + 2.05, -1.56);
    sBack.rotation.y = Math.PI;
    bridgeGroup.add(sFront, sBack);

    mergeStaticChildMeshes(bridgeGroup);
    group.add(bridgeGroup);
  });
}
