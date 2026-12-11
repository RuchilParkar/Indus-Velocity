import * as THREE from 'three';
import { CircuitTrack, GraphicsQuality, TimeOfDay, WeatherMode } from '../types/game';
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
    speedKmh: number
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
  const animatedShaderUniforms: Array<{ uTime: { value: number }; uExcite: { value: number } }> = [];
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

  // Grandstands, Animated Spectators, Far Crowd Billboards, Big Screens, Sponsor Boards & Marshal Posts
  const standPositions: THREE.Vector3[] = [];
  const straightIdx = Math.max(4, Math.round((22 / totalLength) * sampleCount)) % sampleCount;
  const straightCenter = samples[straightIdx];
  const straightTan = tangents[straightIdx];
  const straightRight = binormals[straightIdx];

  const tierMat = new THREE.MeshStandardMaterial({ color: 0x323a4a, roughness: 0.66 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0x161a22, roughness: 0.36, metalness: 0.6 });
  const standTrimMat = new THREE.MeshBasicMaterial({ color: 0xe10600 });
  materialCount += 3;

  const targetSpectators = isHigh ? 6000 : quality === 'Medium' ? 2500 : 800;
  const spectatorEntries: Array<{ pos: THREE.Vector3; yaw: number; colorHex: number; heightScale: number; phase: number }> = [];
  const flagEntries: Array<{ pos: THREE.Vector3; yaw: number; colorHex: number; phase: number }> = [];
  const jerseyPalette = [0xff1e1e, 0xffffff, 0x3b82f6, 0xfacc15, 0x22c55e, 0xf97316, 0xe5e7eb, 0x14b8a6];

  const standQueue: Array<{
    anchor: THREE.Vector3;
    tangent: THREE.Vector3;
    side: number;
    length: number;
    tiers: number;
    hasRoof: boolean;
  }> = [
    {
      anchor: straightCenter,
      tangent: straightTan,
      side: -1,
      length: 76,
      tiers: 6,
      hasRoof: true,
    },
  ];

  const bleacherStep = isLow
    ? Math.max(20, Math.round((240 / totalLength) * sampleCount))
    : Math.max(12, Math.round((115 / totalLength) * sampleCount));
  for (let sIdx = bleacherStep; sIdx < sampleCount - Math.floor(bleacherStep * 0.6); sIdx += bleacherStep) {
    const p = samples[sIdx];
    const t = tangents[sIdx];
    const rVec = binormals[sIdx];
    const major = (sIdx / bleacherStep) % 2 === 0;
    [-1, 1].forEach((side) => {
      const testPt = p.clone().addScaledVector(rVec, side * (halfWidth + 14));
      if (isClearOfTrack(testPt.x, testPt.z, halfWidth + 9)) {
        standQueue.push({
          anchor: p,
          tangent: t,
          side,
          length: major ? 44 : 30,
          tiers: major ? 5 : 4,
          hasRoof: major,
        });
      }
    });
  }

  // Distribute targetSpectators evenly across queued stands so High ~6000, Med ~2500, Low ~800
  const perStandCap = Math.max(14, Math.ceil(targetSpectators / Math.max(1, standQueue.length)));
  const fenceGeo = new THREE.PlaneGeometry(54, 2.35);
  const crowdLodMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
  });
  materialCount++;

  // Reusable tier geometry scaled cleanly per stand
  const unitTierGeo = new THREE.BoxGeometry(1, 1, 1);

  standQueue.forEach((cfg, standIdx) => {
    const rVec = new THREE.Vector3().crossVectors(cfg.tangent, up).normalize();
    const standPos = cfg.anchor.clone().addScaledVector(rVec, cfg.side * (halfWidth + 10.2));
    const yaw = Math.atan2(cfg.tangent.x, cfg.tangent.z);
    standPositions.push(standPos);

    const stand = new THREE.Group();
    stand.position.copy(standPos);
    stand.rotation.y = yaw;

    const stepDir = -cfg.side;
    for (let t = 0; t < cfg.tiers; t++) {
      const h = 0.95 + t * 1.02;
      const tier = new THREE.Mesh(unitTierGeo, tierMat);
      tier.scale.set(2.1, h, cfg.length);
      tier.position.set(stepDir * (t * 1.95), h / 2, 0);
      stand.add(tier);
    }

    if (cfg.hasRoof) {
      const roof = new THREE.Mesh(unitTierGeo, canopyMat);
      roof.scale.set(11.4, 0.38, cfg.length + 2);
      roof.position.set(stepDir * (cfg.tiers * 0.95), 1.4 + cfg.tiers * 1.05 + 1.8, 0);
      roof.rotation.z = stepDir * -0.14;
      stand.add(roof);

      const trim = new THREE.Mesh(unitTierGeo, standTrimMat);
      trim.scale.set(0.24, 0.34, cfg.length + 2);
      trim.position.set(-stepDir * 1.8, 1.4 + cfg.tiers * 1.05 + 1.0, 0);
      stand.add(trim);
    }

    // Add catch-fence panel in front of main straight & major stands
    if (standIdx === 0 || (!isLow && standIdx % 3 === 0)) {
      const fMesh = new THREE.Mesh(fenceGeo, fenceMat);
      fMesh.scale.set(cfg.length / 54, 1, 1);
      fMesh.position.set(-stepDir * 5.2, 2.25, 0);
      fMesh.rotation.y = Math.PI / 2;
      stand.add(fMesh);
    }

    group.add(stand);

    // Fill spectators on this stand up to budget
    if (spectatorEntries.length < targetSpectators) {
      const cols = Math.max(8, Math.round(Math.sqrt((perStandCap / cfg.tiers) * 2.2) * cfg.tiers * 0.35));
      const zCols = Math.max(6, Math.ceil(perStandCap / cfg.tiers));
      for (let t = 0; t < cfg.tiers && spectatorEntries.length < targetSpectators; t++) {
        const h = 0.95 + t * 1.02;
        for (let c = 0; c < Math.max(cols, zCols) && spectatorEntries.length < targetSpectators; c++) {
          const frac = (c + 0.5) / Math.max(cols, zCols);
          const localZ = (frac - 0.5) * (cfg.length - 1.8) + (Math.sin(c * 9.1 + t) * 0.25);
          const localX = stepDir * (t * 1.95) + Math.cos(c * 4.3 + t) * 0.25;
          const worldPt = new THREE.Vector3(localX, h + 0.02, localZ)
            .applyAxisAngle(up, yaw)
            .add(standPos);
          const colorHex = jerseyPalette[(c * 13 + t * 7 + standIdx) % jerseyPalette.length];
          const heightScale = 0.88 + ((c * 17 + t * 5) % 9) * 0.032;
          const phase = (c * 0.73 + t * 1.19 + standIdx * 0.5) % (Math.PI * 2);
          spectatorEntries.push({
            pos: worldPt,
            yaw: yaw + (cfg.side < 0 ? -Math.PI / 2 : Math.PI / 2),
            colorHex,
            heightScale,
            phase,
          });
          if (spectatorEntries.length % 28 === 0) {
            flagEntries.push({ pos: worldPt, yaw, colorHex, phase });
          }
        }
      }
    }
  });

  // Render Animated Spectators via 1 single merged InstancedMesh (Low = static 800, Med ~2500, High ~6000)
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
      const uniforms = { uTime: { value: 0 }, uExcite: { value: 0.25 } };
      animatedShaderUniforms.push(uniforms);
      specMat.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = uniforms.uTime;
        shader.uniforms.uExcite = uniforms.uExcite;
        shader.vertexShader = shader.vertexShader
          .replace(
            '#include <common>',
            `#include <common>
            attribute vec2 aSeed;
            uniform float uTime;
            uniform float uExcite;`
          )
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
            float animAmp = (0.04 + 0.14 * uExcite) * clamp(position.y, 0.0, 1.2);
            float hop = max(0.0, sin(uTime * (4.2 + aSeed.x * 2.1) + aSeed.y)) * animAmp;
            transformed.y = transformed.y * (0.88 + aSeed.x * 0.24) + hop;
            transformed.x += sin(uTime * 3.1 + aSeed.y) * 0.04 * uExcite * clamp(position.y, 0.0, 1.0);`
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

  // Crowd Waving Flags & Marshal Posts (animated in vertex shader on Medium & High)
  if (flagEntries.length > 0) {
    const flagGeo = new THREE.PlaneGeometry(1.1, 0.72, 4, 1);
    flagGeo.translate(0.55, 0, 0);
    const flagMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    if (!isLow) {
      const fUniforms = { uTime: { value: 0 }, uExcite: { value: 0.3 } };
      animatedShaderUniforms.push(fUniforms);
      flagMat.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = fUniforms.uTime;
        shader.uniforms.uExcite = fUniforms.uExcite;
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uExcite;')
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
            transformed.z += sin(uTime * (5.5 + uExcite * 3.5) + transformed.x * 4.5) * 0.14 * transformed.x;`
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
  const farStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(92, 4.2),
    crowdLodMat
  );
  farStrip.material.map = stripTex;
  farStrip.material.needsUpdate = true;
  farStrip.position
    .copy(straightCenter)
    .addScaledVector(straightRight, -(halfWidth + 24));
  farStrip.position.y += 4.6;
  farStrip.rotation.y = Math.atan2(straightTan.x, straightTan.z) + Math.PI / 2;
  group.add(farStrip);

  // Trackside Original Sponsor Ad Boards + Marshal Posts + Looping Animated Big Screens
  const boardGeo = new THREE.BoxGeometry(0.16, 1.45, 7.5);
  const boardStride = isLow ? 38 : 22;
  const sponsorMats = [0, 1, 2, 3].map((v) => {
    materialCount++;
    return new THREE.MeshBasicMaterial({ map: getSponsorBannerTexture(v, quality, anisotropy) });
  });
  for (let i = 10, bIdx = 0; i < sampleCount - 10; i += boardStride, bIdx++) {
    if (bIdx > (isLow ? 8 : 16)) break;
    const p = samples[i];
    const t = tangents[i];
    const rVec = binormals[i];
    const side = bIdx % 2 === 0 ? 1 : -1;
    const board = new THREE.Mesh(boardGeo, sponsorMats[bIdx % sponsorMats.length]);
    board.position.copy(p).addScaledVector(rVec, side * (halfWidth + 4.95));
    board.position.y += 1.45;
    board.rotation.y = Math.atan2(t.x, t.z);
    group.add(board);
  }

  // Marshal Posts (6 corners around circuit)
  const marshalCount = 6;
  const postHutGeo = new THREE.BoxGeometry(1.6, 2.2, 1.6);
  const postHutMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.6 });
  materialCount++;
  const postHuts = new THREE.InstancedMesh(postHutGeo, postHutMat, marshalCount);
  for (let m = 0; m < marshalCount; m++) {
    const idx = Math.floor(((m + 0.5) / marshalCount) * sampleCount) % sampleCount;
    const p = samples[idx];
    const r = binormals[idx];
    const t = tangents[idx];
    const side = m % 2 === 0 ? 1 : -1;
    dummy.position.copy(p).addScaledVector(r, side * (halfWidth + 5.6));
    dummy.position.y += 1.1;
    dummy.rotation.set(0, Math.atan2(t.x, t.z), 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    postHuts.setMatrixAt(m, dummy.matrix);
  }
  postHuts.instanceMatrix.needsUpdate = true;
  group.add(postHuts);

  // Looping Animated Big Screens (2 Jumbotrons)
  const screenObj = createBigScreenCanvas();
  localTextures.push(screenObj.tex);
  const screenMat = new THREE.MeshBasicMaterial({ map: screenObj.tex });
  materialCount++;
  const screenIndices = [
    Math.floor(sampleCount * 0.06),
    Math.floor(sampleCount * 0.54),
  ];
  screenIndices.forEach((sIdx, idx) => {
    const p = samples[sIdx];
    const t = tangents[sIdx];
    const rVec = binormals[sIdx];
    const side = idx === 0 ? -1 : 1;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.45, 5.4, 9.6), canopyMat);
    frame.position.copy(p).addScaledVector(rVec, side * (halfWidth + 9.2));
    frame.position.y += 6.2;
    frame.rotation.y = Math.atan2(t.x, t.z);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(9.0, 4.6), screenMat);
    face.position.x = side > 0 ? -0.24 : 0.24;
    face.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
    frame.add(face);
    group.add(frame);
  });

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

    // Monaco Tunnel Section (series of glowing overhead concrete arches around 68% lap)
    const tunStart = Math.floor(sampleCount * 0.65);
    const tunLen = Math.max(8, Math.round((85 / totalLength) * sampleCount));
    const archMat = new THREE.MeshStandardMaterial({ color: 0x1e2430, roughness: 0.7 });
    const stripLightMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });
    materialCount += 2;
    for (let k = 0; k < tunLen; k += 2) {
      const idx = (tunStart + k) % sampleCount;
      const p = samples[idx];
      const t = tangents[idx];
      const arch = new THREE.Mesh(
        new THREE.BoxGeometry(track.trackWidth + 9.2, 0.75, 5.4),
        archMat
      );
      arch.position.set(p.x, p.y + 6.4, p.z);
      arch.rotation.y = Math.atan2(t.x, t.z);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 3.8), stripLightMat);
      lamp.position.y = -0.4;
      arch.add(lamp);
      group.add(arch);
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
  const updateEnvironment = (
    elapsedSec: number,
    playerPos: THREE.Vector3,
    excitement: number,
    lap: number,
    totalLaps: number,
    speedKmh: number
  ) => {
    for (let i = 0; i < animatedShaderUniforms.length; i++) {
      animatedShaderUniforms[i].uTime.value = elapsedSec;
      animatedShaderUniforms[i].uExcite.value = excitement;
    }

    if (ruchSpectatorGroup && !isLow) {
      const isFinal = lap >= totalLaps;
      const bounce = isFinal
        ? 0.22 + Math.abs(Math.sin(elapsedSec * 5.2)) * 0.14
        : Math.max(0, Math.sin(elapsedSec * 3.0)) * 0.05 * excitement;
      ruchSpectatorGroup.position.y = ruchBaseY + bounce;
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

    // Distance-based LOD toggle for far billboard vs 3D crowd & Big Screen animated telemetry canvas (Med/High)
    if (spectatorInst) {
      farStrip.visible = playerPos.distanceTo(farStrip.position) > 95;
    }
    if (!isLow && screenObj.ctx && elapsedSec - lastScreenDrawSec > 0.45) {
      lastScreenDrawSec = elapsedSec;
      const ctx = screenObj.ctx;
      ctx.fillStyle = '#090d16';
      ctx.fillRect(0, 0, 256, 128);
      ctx.fillStyle = '#e10600';
      ctx.fillRect(0, 0, 256, 22);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 13px monospace';
      ctx.fillText('INDUS VELOCITY LIVE', 12, 15);
      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 28px monospace';
      ctx.fillText(`LAP ${lap}/${totalLaps}`, 14, 62);
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 22px monospace';
      ctx.fillText(`${Math.round(speedKmh)} KM/H`, 14, 102);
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

