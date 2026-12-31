import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { getCarById } from '../../data/cars';
import { buildFormulaCar, FormulaCarRig } from '../../engine/carBuilder';
import { clampAnisotropy } from '../../engine/proceduralTextures';
import { getCarHeroColor } from '../ui/tokens';
import { CarbonFinish, GraphicsQuality, MenuScreen } from '../../types/game';
import { detectPrimaryTouchDevice, syncAppHeightVar } from '../../utils/device';

export type InspectorTarget = 'overview' | 'front-wing' | 'cockpit' | 'wheel' | 'diffuser';

interface ShowroomSceneProps {
  carId: string;
  activeScreen: MenuScreen;
  graphicsQuality: GraphicsQuality;
  helmetColor?: string;
  carbonFinish?: CarbonFinish;
  inspectorMode?: boolean;
  inspectorTarget?: InspectorTarget;
  isCompact?: boolean;
  isPortrait?: boolean;
}

export const ShowroomScene: React.FC<ShowroomSceneProps> = ({
  carId,
  activeScreen,
  graphicsQuality,
  helmetColor,
  carbonFinish = 'Gloss',
  inspectorMode = false,
  inspectorTarget = 'overview',
  isCompact = false,
  isPortrait = false,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const screenRef = useRef<MenuScreen>(activeScreen);
  const carIdRef = useRef<string>(carId);
  const helmetColorRef = useRef<string | undefined>(helmetColor);
  const carbonFinishRef = useRef<CarbonFinish>(carbonFinish);
  const inspectorModeRef = useRef<boolean>(inspectorMode);
  const inspectorTargetRef = useRef<InspectorTarget>(inspectorTarget);
  const compactRef = useRef<boolean>(isCompact);
  const portraitRef = useRef<boolean>(isPortrait);
  const rebuildCarRef = useRef<((nextCarId: string) => void) | null>(null);

  useEffect(() => {
    screenRef.current = activeScreen;
    compactRef.current = isCompact;
    portraitRef.current = isPortrait;
    inspectorModeRef.current = inspectorMode;
    inspectorTargetRef.current = inspectorTarget;
  }, [activeScreen, isCompact, isPortrait, inspectorMode, inspectorTarget]);

  useEffect(() => {
    carIdRef.current = carId;
    helmetColorRef.current = helmetColor;
    carbonFinishRef.current = carbonFinish;
    rebuildCarRef.current?.(carId);
  }, [carId, helmetColor, carbonFinish]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const darkBg = new THREE.Color(0x06080d);
    const garageBg = new THREE.Color(0x090c14);
    const darkFloor = new THREE.Color(0x0b0f17);
    const garageFloor = new THREE.Color(0x0f141e);
    const darkDisc = new THREE.Color(0x111620);
    const garageDisc = new THREE.Color(0x151b28);
    const redRimColor = new THREE.Color(0xff2b1a);
    const orangeAccentColor = new THREE.Color(0xff721f);

    const scene = new THREE.Scene();
    const darkFog = new THREE.FogExp2(0x06080d, 0.032);
    scene.background = screenRef.current === 'home' ? null : darkBg.clone();
    scene.fog = screenRef.current === 'home' ? null : darkFog;

    const camera = new THREE.PerspectiveCamera(width < height ? 50 : 36, width / height, 0.1, 100);
    camera.position.set(4.1, 1.48, 4.65);

    const isHigh = graphicsQuality === 'High' || graphicsQuality === 'Ultra';
    const isLow = graphicsQuality === 'Low';
    const isTouchPrimary = detectPrimaryTouchDevice();
    const isMobileScreen = width < 768 || isTouchPrimary;
    const enableShadows = !isLow && !isMobileScreen;

    const renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: !isLow,
      powerPreference: 'high-performance',
    });
    renderer.setClearColor(0x000000, 0);
    const maxDpr = isTouchPrimary ? 1.5 : isLow ? 1 : isMobileScreen ? 1.5 : isHigh ? 2 : 1.35;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.16;
    if (enableShadows) {
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }

    container.appendChild(renderer.domElement);

    // Rich Studio Reflection Environment Map (desktop; mobile uses HemisphereLight directly for speed)
    let envRT: THREE.WebGLRenderTarget | null = null;
    if (!isMobileScreen) {
      const envCanvas = document.createElement('canvas');
      envCanvas.width = 256;
      envCanvas.height = 128;
      const eCtx = envCanvas.getContext('2d');
      if (eCtx) {
        const grad = eCtx.createLinearGradient(0, 0, 0, 128);
        grad.addColorStop(0, '#111827');
        grad.addColorStop(0.28, '#28364e');
        grad.addColorStop(0.48, '#0c111b');
        grad.addColorStop(0.68, '#17111a');
        grad.addColorStop(1, '#040508');
        eCtx.fillStyle = grad;
        eCtx.fillRect(0, 0, 256, 128);

        // Bright studio softbox bands for glossy paint & wet floor reflections
        eCtx.fillStyle = 'rgba(255, 248, 236, 0.92)';
        eCtx.fillRect(36, 16, 78, 12);
        eCtx.fillRect(148, 18, 68, 10);

        // Racing red/orange accent strip
        const redGrad = eCtx.createLinearGradient(10, 56, 120, 56);
        redGrad.addColorStop(0, 'rgba(255,30,30,0)');
        redGrad.addColorStop(0.5, 'rgba(255,68,28,0.85)');
        redGrad.addColorStop(1, 'rgba(255,140,30,0)');
        eCtx.fillStyle = redGrad;
        eCtx.fillRect(10, 52, 110, 10);

        // Electric cyan cool rim strip
        const cyanGrad = eCtx.createLinearGradient(135, 58, 245, 58);
        cyanGrad.addColorStop(0, 'rgba(34,211,238,0)');
        cyanGrad.addColorStop(0.5, 'rgba(34,211,238,0.75)');
        cyanGrad.addColorStop(1, 'rgba(34,211,238,0)');
        eCtx.fillStyle = cyanGrad;
        eCtx.fillRect(135, 54, 110, 8);
      }
      const studioEnvSource = new THREE.CanvasTexture(envCanvas);
      studioEnvSource.colorSpace = THREE.SRGBColorSpace;
      studioEnvSource.mapping = THREE.EquirectangularReflectionMapping;
      const pmrem = new THREE.PMREMGenerator(renderer);
      pmrem.compileEquirectangularShader();
      envRT = pmrem.fromEquirectangular(studioEnvSource);
      scene.environment = envRT.texture;
      scene.environmentIntensity = 0.68;
      pmrem.dispose();
      studioEnvSource.dispose();
    }

    // Studio Lighting Rig — high-contrast AAA automotive lighting
    const ambient = new THREE.AmbientLight(0xd9e4ff, 0.16);
    scene.add(ambient);

    const hemi = new THREE.HemisphereLight(0xaec8f5, 0x160f14, isMobileScreen ? 0.68 : 0.44);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff4e6, 2.75);
    keyLight.position.set(5.5, 8.2, 5.4);
    if (enableShadows) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.width = isHigh ? 1024 : 512;
      keyLight.shadow.mapSize.height = isHigh ? 1024 : 512;
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 25;
      keyLight.shadow.bias = -0.0004;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.PointLight(0xff2b1a, 34, 24, 1.5);
    rimLight.position.set(-4.2, 2.5, -3.4);
    scene.add(rimLight);

    const warmBackLight = new THREE.PointLight(0xff7621, 22, 22, 1.5);
    warmBackLight.position.set(-2.2, 1.6, 3.8);
    scene.add(warmBackLight);

    const fillLight = new THREE.PointLight(0x22d3ee, 20, 24, 1.6);
    fillLight.position.set(4.8, 3.1, -3.8);
    scene.add(fillLight);

    const frontBounceLight = new THREE.PointLight(0xeef4ff, 14, 20, 1.5);
    frontBounceLight.position.set(2.4, 2.1, 5.2);
    scene.add(frontBounceLight);

    // Wet Reflective Showroom Floor Roughness & Subtle Grain Texture
    const floorCanvas = document.createElement('canvas');
    floorCanvas.width = 512;
    floorCanvas.height = 512;
    const fCtx = floorCanvas.getContext('2d');
    if (fCtx) {
      fCtx.fillStyle = '#4a4a4a';
      fCtx.fillRect(0, 0, 512, 512);
      // Soft wet puddle sheen patches (darker = glossier reflection)
      for (let i = 0; i < 42; i++) {
        const px = Math.random() * 512;
        const py = Math.random() * 512;
        const pr = 26 + Math.random() * 90;
        const pGrad = fCtx.createRadialGradient(px, py, 4, px, py, pr);
        const wet = Math.random() > 0.35;
        pGrad.addColorStop(0, wet ? 'rgba(18, 18, 18, 0.72)' : 'rgba(130, 130, 130, 0.38)');
        pGrad.addColorStop(1, 'rgba(74, 74, 74, 0)');
        fCtx.fillStyle = pGrad;
        fCtx.fillRect(px - pr, py - pr, pr * 2, pr * 2);
      }
      // Fine micro-aggregate speckles
      for (let i = 0; i < 4500; i++) {
        const x = Math.random() * 512;
        const y = Math.random() * 512;
        const v = 50 + Math.floor(Math.random() * 80);
        fCtx.fillStyle = `rgba(${v},${v},${v},0.22)`;
        fCtx.fillRect(x, y, 2, 2);
      }
    }
    const floorRoughTex = new THREE.CanvasTexture(floorCanvas);
    floorRoughTex.wrapS = THREE.RepeatWrapping;
    floorRoughTex.wrapT = THREE.RepeatWrapping;
    floorRoughTex.repeat.set(6, 6);

    const floorGeo = new THREE.PlaneGeometry(80, 80);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshStandardMaterial({
      color: darkFloor.clone(),
      roughness: 0.48,
      roughnessMap: floorRoughTex,
      metalness: 0.56,
      envMapIntensity: 1.35,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.receiveShadow = enableShadows;
    scene.add(floor);

    const grid = new THREE.GridHelper(52, 42, 0x263247, 0x101520);
    grid.position.y = 0.005;
    if (grid.material instanceof THREE.Material) {
      grid.material.transparent = true;
      grid.material.opacity = 0.36;
    }
    scene.add(grid);

    const turntableGroup = new THREE.Group();
    const discTopY = 0.09;
    const discGeo = new THREE.CylinderGeometry(3.22, 3.44, discTopY, 64);
    const discMat = new THREE.MeshStandardMaterial({
      color: darkDisc.clone(),
      metalness: 0.55,
      roughness: 0.28,
      roughnessMap: floorRoughTex,
      envMapIntensity: 1.25,
    });
    const disc = new THREE.Mesh(discGeo, discMat);
    disc.position.y = discTopY * 0.5;
    disc.receiveShadow = enableShadows;
    turntableGroup.add(disc);

    // Subtle outer machined bevel ring
    const bezelGeo = new THREE.RingGeometry(3.24, 3.36, 72);
    bezelGeo.rotateX(-Math.PI / 2);
    const bezelMat = new THREE.MeshStandardMaterial({
      color: 0x242c3c,
      metalness: 0.85,
      roughness: 0.3,
    });
    const bezel = new THREE.Mesh(bezelGeo, bezelMat);
    bezel.position.y = discTopY + 0.001;
    turntableGroup.add(bezel);

    // Soft Showroom Floor Contact Shadow Catcher under the car & tyres
    const catcherCanvas = document.createElement('canvas');
    catcherCanvas.width = 128;
    catcherCanvas.height = 256;
    const cCtx = catcherCanvas.getContext('2d');
    if (cCtx) {
      const grad = cCtx.createRadialGradient(64, 128, 12, 64, 128, 62);
      grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
      grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.34)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      cCtx.fillStyle = grad;
      cCtx.fillRect(0, 0, 128, 256);
    }
    const catcherTex = new THREE.CanvasTexture(catcherCanvas);
    const catcherMat = new THREE.MeshBasicMaterial({
      map: catcherTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const shadowCatcher = new THREE.Mesh(new THREE.PlaneGeometry(3.15, 6.1), catcherMat);
    shadowCatcher.rotation.x = -Math.PI / 2;
    shadowCatcher.position.set(0, discTopY + 0.002, -0.05);
    turntableGroup.add(shadowCatcher);

    // Crisp hard-edged poster ground shadow silhouette (used on Home transparent poster stage)
    const hardShadowCanvas = document.createElement('canvas');
    hardShadowCanvas.width = 256;
    hardShadowCanvas.height = 512;
    const hsCtx = hardShadowCanvas.getContext('2d');
    if (hsCtx) {
      hsCtx.fillStyle = 'rgba(11, 12, 16, 0.92)';
      hsCtx.beginPath();
      hsCtx.moveTo(56, 48);
      hsCtx.lineTo(200, 48);
      hsCtx.lineTo(234, 240);
      hsCtx.lineTo(222, 466);
      hsCtx.lineTo(34, 466);
      hsCtx.lineTo(22, 240);
      hsCtx.closePath();
      hsCtx.fill();
    }
    const hardShadowTex = new THREE.CanvasTexture(hardShadowCanvas);
    const hardShadowMat = new THREE.MeshBasicMaterial({
      map: hardShadowTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const hardShadowMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.65, 5.7), hardShadowMat);
    hardShadowMesh.rotation.x = -Math.PI / 2;
    hardShadowMesh.position.set(0.16, discTopY + 0.003, 0.14);
    turntableGroup.add(hardShadowMesh);

    // Glowing LED Turntable Ring + Outer Halo Glow
    const redRingGeo = new THREE.RingGeometry(3.16, 3.22, 80);
    redRingGeo.rotateX(-Math.PI / 2);
    const redRingMat = new THREE.MeshBasicMaterial({
      color: redRimColor.clone(),
      transparent: true,
      opacity: 0.95,
    });
    const redRing = new THREE.Mesh(redRingGeo, redRingMat);
    redRing.position.y = discTopY + 0.004;
    turntableGroup.add(redRing);

    const glowRingGeo = new THREE.RingGeometry(3.04, 3.48, 80);
    glowRingGeo.rotateX(-Math.PI / 2);
    const glowRingMat = new THREE.MeshBasicMaterial({
      color: orangeAccentColor.clone(),
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const glowRing = new THREE.Mesh(glowRingGeo, glowRingMat);
    glowRing.position.y = discTopY + 0.003;
    turntableGroup.add(glowRing);

    scene.add(turntableGroup);

    // Soft Additive Volumetric Spotlight Cones
    const beamCanvas = document.createElement('canvas');
    beamCanvas.width = 64;
    beamCanvas.height = 256;
    const bCtx = beamCanvas.getContext('2d');
    if (bCtx) {
      const bGrad = bCtx.createLinearGradient(0, 0, 0, 256);
      bGrad.addColorStop(0, 'rgba(255,255,255,0.28)');
      bGrad.addColorStop(0.45, 'rgba(255,255,255,0.11)');
      bGrad.addColorStop(1, 'rgba(255,255,255,0)');
      bCtx.fillStyle = bGrad;
      bCtx.fillRect(0, 0, 64, 256);
    }
    const beamTex = new THREE.CanvasTexture(beamCanvas);
    const makeBeam = (color: number, pos: [number, number, number], rotZ: number, rotX: number, opacity: number) => {
      const coneGeo = new THREE.ConeGeometry(2.65, 8.2, 24, 1, true);
      const coneMat = new THREE.MeshBasicMaterial({
        color,
        map: beamTex,
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const cone = new THREE.Mesh(coneGeo, coneMat);
      cone.position.set(pos[0], pos[1], pos[2]);
      cone.rotation.set(rotX, 0, rotZ);
      scene.add(cone);
      return { mesh: cone, mat: coneMat, basePos: pos, baseRotZ: rotZ, baseRotX: rotX };
    };

    const beamLeft = makeBeam(0xff2e1a, [-2.3, 3.65, -1.35], -0.42, 0.22, isLow ? 0.1 : 0.26);
    const beamRight = makeBeam(0x00e5ff, [2.5, 3.75, -1.25], 0.42, 0.2, isLow ? 0.08 : 0.2);
    const beamCenter = makeBeam(0xfff4e0, [0.25, 4.15, 0.35], 0.06, -0.05, isLow ? 0.1 : 0.18);

    // Overhead Softbox Light Bars
    const stripGeo = new THREE.BoxGeometry(8.2, 0.06, 0.34);
    const stripMat = new THREE.MeshBasicMaterial({ color: 0xf4f8ff });
    [-1.65, 1.65].forEach((zPos) => {
      const strip = new THREE.Mesh(stripGeo, stripMat);
      strip.position.set(0, 4.9, zPos);
      scene.add(strip);
    });

    // Subtle Accent Neon Wall Bar in Background
    const horizonBarGeo = new THREE.BoxGeometry(22, 0.05, 0.05);
    const horizonBarMat = new THREE.MeshBasicMaterial({
      color: 0xff3b1f,
      transparent: true,
      opacity: 0.72,
    });
    const horizonBar = new THREE.Mesh(horizonBarGeo, horizonBarMat);
    horizonBar.position.set(-1.5, 0.18, -9.5);
    scene.add(horizonBar);

    // Drifting Studio Dust / Fine Mist Motes (skipped on Low quality)
    let dustPoints: THREE.Points | null = null;
    let dustGeo: THREE.BufferGeometry | null = null;
    let dustMat: THREE.PointsMaterial | null = null;
    if (!isLow) {
      const count = isHigh ? 220 : 110;
      const positions = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        positions[i * 3] = (Math.random() - 0.5) * 14;
        positions[i * 3 + 1] = 0.2 + Math.random() * 5.2;
        positions[i * 3 + 2] = (Math.random() - 0.5) * 12;
      }
      dustGeo = new THREE.BufferGeometry();
      dustGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      dustMat = new THREE.PointsMaterial({
        color: 0xffe4cf,
        size: isHigh ? 0.045 : 0.05,
        transparent: true,
        opacity: 0.48,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      dustPoints = new THREE.Points(dustGeo, dustMat);
      scene.add(dustPoints);
    }

    // Current Car Rig
    let carRig: FormulaCarRig | null = null;
    const disposeObject = (root: THREE.Object3D) => {
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => {
              if (!m.userData?.sharedCached) m.dispose();
            });
          } else if (!obj.material.userData?.sharedCached) {
            obj.material.dispose();
          }
        }
      });
    };

    const mountCar = (id: string) => {
      if (carRig) {
        turntableGroup.remove(carRig.group);
        disposeObject(carRig.group);
      }
      const car = getCarById(id);
      const carAniso = clampAnisotropy(
        renderer.capabilities.getMaxAnisotropy(),
        isMobileScreen,
        graphicsQuality
      );
      carRig = buildFormulaCar(car, {
        castShadow: enableShadows,
        helmetColorOverride: car.design.isAuroraSignature ? '#F5F2EA' : helmetColorRef.current,
        driverLabel: car.design.isAuroraSignature ? 'NR' : undefined,
        carNumberOverride: car.design.isAuroraSignature ? 27 : undefined,
        quality: graphicsQuality,
        anisotropy: carAniso,
        carbonFinish: carbonFinishRef.current,
      });
      carRig.group.position.y = discTopY + carRig.groundOffset;
      turntableGroup.add(carRig.group);
    };
    mountCar(carIdRef.current);
    rebuildCarRef.current = mountCar;

    // Interactive Drag-to-Orbit in Garage (with zoom & vertical pitch in Material Inspector)
    let isDragging = false;
    let lastPointerX = 0;
    let lastPointerY = 0;
    let manualYawOffset = 0;
    let inspectorPitchOffset = 0;
    let inspectorZoomScale = 1.0;
    let parallaxTargetX = 0;
    let parallaxTargetY = 0;
    let parallaxX = 0;
    let parallaxY = 0;
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const onPointerDown = (e: PointerEvent) => {
      if (screenRef.current !== 'garage') return;
      isDragging = true;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!isDragging && !isMobileScreen && !prefersReducedMotion) {
        const vw = window.innerWidth || 1;
        const vh = window.innerHeight || 1;
        parallaxTargetX = THREE.MathUtils.clamp((e.clientX / vw - 0.5) * 2, -1, 1);
        parallaxTargetY = THREE.MathUtils.clamp((e.clientY / vh - 0.5) * 2, -1, 1);
      }
      if (!isDragging) return;
      const dx = e.clientX - lastPointerX;
      const dy = e.clientY - lastPointerY;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      manualYawOffset += dx * 0.0085;
      if (inspectorModeRef.current) {
        inspectorPitchOffset = THREE.MathUtils.clamp(inspectorPitchOffset + dy * 0.005, -0.35, 0.75);
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (screenRef.current !== 'garage' || !inspectorModeRef.current) return;
      e.preventDefault();
      inspectorZoomScale = THREE.MathUtils.clamp(inspectorZoomScale + e.deltaY * 0.0008, 0.45, 1.5);
    };

    const onPointerUp = () => {
      isDragging = false;
    };

    let shakeTimer = 0;
    let shakeStrength = 0;
    const onPosterShake = (e: Event) => {
      if (prefersReducedMotion) return;
      const custom = e as CustomEvent<{ intensity?: number }>;
      shakeTimer = 0.16;
      shakeStrength = custom.detail?.intensity ?? 1.0;
    };

    const dom = renderer.domElement;
    dom.style.touchAction = 'none';
    dom.addEventListener('pointerdown', onPointerDown);
    dom.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    window.addEventListener('iv-poster-shake', onPosterShake);

    const onResize = () => {
      if (!container) return;
      syncAppHeightVar();
      const w = container.clientWidth || window.visualViewport?.width || window.innerWidth;
      const h = container.clientHeight || window.visualViewport?.height || window.innerHeight;
      camera.fov = w < h ? 50 : 36;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    window.visualViewport?.addEventListener('resize', onResize);

    // Animation loop
    let animId = 0;
    let lastTime = performance.now();
    let elapsed = 0;
    let introProgress = prefersReducedMotion ? 1 : 0;
    let autoYaw = 3.72;
    let studioMix = screenRef.current === 'garage' ? 1 : 0;
    const heroColor = new THREE.Color();
    const heroSecondary = new THREE.Color();
    const neonAccentColor = new THREE.Color();
    const targetCamPos = new THREE.Vector3();
    const targetLookAt = new THREE.Vector3();
    const currentLookAt = new THREE.Vector3(0.0, 0.36, 0.0);
    if (!prefersReducedMotion) {
      camera.position.set(4.8, 2.15, 6.2);
    }

    const animate = (now: number) => {
      animId = requestAnimationFrame(animate);
      if (document.hidden) {
        lastTime = now;
        return;
      }

      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      elapsed += dt;
      if (introProgress < 1) {
        introProgress = Math.min(1, introProgress + dt / 0.85);
      }
      const introEase = 1 - Math.pow(1 - introProgress, 3);

      const mode = screenRef.current;
      const isHomeMode = mode === 'home';
      const targetMix = mode === 'garage' ? 1 : 0;
      studioMix = THREE.MathUtils.lerp(studioMix, targetMix, Math.min(1, dt * 6));

      if (isHomeMode) {
        scene.background = null;
        scene.fog = null;
      } else {
        if (!(scene.background instanceof THREE.Color)) {
          scene.background = darkBg.clone();
        }
        (scene.background as THREE.Color).copy(darkBg).lerp(garageBg, studioMix);
        darkFog.color.copy(scene.background as THREE.Color);
        darkFog.density = THREE.MathUtils.lerp(0.03, 0.024, studioMix);
        scene.fog = darkFog;
      }

      floor.visible = !isHomeMode;
      grid.visible = mode === 'garage';
      disc.visible = !isHomeMode;
      bezel.visible = !isHomeMode;
      redRing.visible = !isHomeMode;
      glowRing.visible = !isHomeMode;
      horizonBar.visible = !isHomeMode;
      shadowCatcher.visible = !isHomeMode;
      hardShadowMesh.visible = isHomeMode;
      beamLeft.mesh.visible = !isHomeMode;
      beamRight.mesh.visible = !isHomeMode;
      beamCenter.mesh.visible = !isHomeMode;
      if (dustPoints) dustPoints.visible = !isHomeMode;

      floorMat.color.copy(darkFloor).lerp(garageFloor, studioMix);
      discMat.color.copy(darkDisc).lerp(garageDisc, studioMix);

      ambient.intensity = THREE.MathUtils.lerp(isHomeMode ? 0.42 : 0.18, 0.25, studioMix);
      hemi.intensity = THREE.MathUtils.lerp(
        isHomeMode ? 0.95 : isMobileScreen ? 0.72 : 0.48,
        isMobileScreen ? 0.86 : 0.58,
        studioMix
      );

      // Dynamic context color taken from the selected car's livery
      const activeCarDef = getCarById(carIdRef.current);
      const carTheme = getCarHeroColor(activeCarDef);
      heroColor.set(carTheme.hero);
      heroSecondary.set(carTheme.secondary);
      neonAccentColor.set(carTheme.neon);

      redRingMat.color.copy(heroColor);
      glowRingMat.color.copy(heroSecondary);
      beamLeft.mat.color.copy(heroColor);
      beamRight.mat.color.copy(neonAccentColor);
      horizonBarMat.color.copy(heroColor);
      keyLight.intensity = THREE.MathUtils.lerp(2.9, 3.1, studioMix);
      rimLight.color.copy(heroColor);
      rimLight.intensity = THREE.MathUtils.lerp(36, 40, studioMix);
      fillLight.color.copy(neonAccentColor);
      fillLight.intensity = THREE.MathUtils.lerp(20, 24, studioMix);
      frontBounceLight.intensity = THREE.MathUtils.lerp(14, 19, studioMix);

      // Moving stage light beams (static on Low graphics or reduced-motion)
      if (!isLow && !prefersReducedMotion) {
        beamLeft.mesh.rotation.z = beamLeft.baseRotZ + Math.sin(elapsed * 0.55) * 0.14;
        beamLeft.mesh.position.x = beamLeft.basePos[0] + Math.sin(elapsed * 0.4) * 0.42;
        beamRight.mesh.rotation.z = beamRight.baseRotZ - Math.sin(elapsed * 0.48 + 0.8) * 0.14;
        beamRight.mesh.position.x = beamRight.basePos[0] - Math.sin(elapsed * 0.36) * 0.38;
        beamCenter.mesh.rotation.x = beamCenter.baseRotX + Math.sin(elapsed * 0.6) * 0.08;
      }

      if (!isDragging && !inspectorModeRef.current) {
        autoYaw += dt * (mode === 'garage' ? 0.2 : 0.14);
      }

      turntableGroup.rotation.y = autoYaw + manualYawOffset;

      if (dustPoints) {
        dustPoints.rotation.y = elapsed * 0.025;
        dustPoints.position.y = Math.sin(elapsed * 0.35) * 0.12;
      }

      if (carRig && mode === 'home') {
        carRig.wheels.forEach((w) => {
          w.rotation.x -= dt * 1.1;
        });
      }

      const parallaxDamp = 1 - Math.exp(-5 * dt);
      parallaxX = THREE.MathUtils.lerp(parallaxX, parallaxTargetX, parallaxDamp);
      parallaxY = THREE.MathUtils.lerp(parallaxY, parallaxTargetY, parallaxDamp);

      if (mode === 'home') {
        const swayX = prefersReducedMotion ? 0 : Math.sin(elapsed * 0.35) * 0.2;
        const swayY = prefersReducedMotion ? 0 : Math.cos(elapsed * 0.26) * 0.04;
        if (compactRef.current) {
          if (portraitRef.current) {
            targetCamPos.set(4.35 + swayX * 0.3, 1.58 + swayY, 5.35);
            targetLookAt.set(0.0, -0.22, 0.0);
          } else {
            targetCamPos.set(4.55 + swayX * 0.35, 1.48 + swayY, 5.45);
            targetLookAt.set(0.0, 0.34, 0.0);
          }
        } else {
          // Centered hero car sized to fit cleanly between the left & right floating glass windows
          const introOffsetX = (1 - introEase) * 1.1;
          const introOffsetY = (1 - introEase) * 0.65;
          const introOffsetZ = (1 - introEase) * 1.35;
          targetCamPos.set(
            5.1 + swayX + parallaxX * 0.34 + introOffsetX,
            1.62 + swayY - parallaxY * 0.1 + introOffsetY,
            6.25 + introOffsetZ
          );
          targetLookAt.set(0.0 + parallaxX * 0.06, 0.34, 0.0);
        }
      } else if (mode === 'garage') {
        if (inspectorModeRef.current) {
          const tMode = inspectorTargetRef.current;
          const z = inspectorZoomScale;
          if (tMode === 'front-wing') {
            targetCamPos.set(1.6 * z, 0.85 + inspectorPitchOffset * 1.1, 2.2 * z);
            targetLookAt.set(0.0, 0.22, -1.85);
          } else if (tMode === 'cockpit') {
            targetCamPos.set(1.25 * z, 1.35 + inspectorPitchOffset * 0.9, 0.9 * z);
            targetLookAt.set(0.0, 0.72, -0.15);
          } else if (tMode === 'wheel') {
            targetCamPos.set(2.15 * z, 0.65 + inspectorPitchOffset * 0.9, 1.35 * z);
            targetLookAt.set(0.85, 0.36, -1.45);
          } else if (tMode === 'diffuser') {
            targetCamPos.set(1.55 * z, 0.75 + inspectorPitchOffset * 0.9, -2.35 * z);
            targetLookAt.set(0.0, 0.28, 1.85);
          } else {
            targetCamPos.set(3.2 * z, 1.35 + inspectorPitchOffset * 1.4, 3.5 * z);
            targetLookAt.set(0.0, 0.44, 0.0);
          }
        } else if (compactRef.current) {
          if (portraitRef.current) {
            targetCamPos.set(4.4, 1.85, 5.3);
            targetLookAt.set(0.0, -0.55, 0.0);
          } else {
            targetCamPos.set(5.0, 1.68, 5.2);
            targetLookAt.set(1.78, 0.45, 0.0);
          }
        } else {
          targetCamPos.set(4.1, 1.55, 4.4);
          targetLookAt.set(-0.35, 0.48, 0.0);
        }
      } else if (mode === 'play') {
        targetCamPos.set(4.9, 1.9, 5.4);
        targetLookAt.set(-0.9, 0.45, 0);
      } else {
        targetCamPos.set(5.6, 2.25, 6.2);
        targetLookAt.set(-0.8, 0.4, 0);
      }

      camera.position.lerp(targetCamPos, Math.min(1, dt * 4.5));
      currentLookAt.lerp(targetLookAt, Math.min(1, dt * 4.5));
      if (shakeTimer > 0) {
        shakeTimer = Math.max(0, shakeTimer - dt);
        const decay = shakeTimer / 0.16;
        const amp = 0.045 * shakeStrength * decay;
        camera.position.x += Math.sin(elapsed * 65) * amp;
        camera.position.y += Math.cos(elapsed * 82) * amp * 0.6;
      }
      camera.lookAt(currentLookAt);

      renderer.render(scene, camera);
    };

    animId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(animId);
      rebuildCarRef.current = null;
      dom.removeEventListener('pointerdown', onPointerDown);
      dom.removeEventListener('wheel', onWheel);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('iv-poster-shake', onPosterShake);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      window.visualViewport?.removeEventListener('resize', onResize);
      envRT?.dispose();
      catcherTex.dispose();
      hardShadowTex.dispose();
      floorRoughTex.dispose();
      beamTex.dispose();
      dustGeo?.dispose();
      dustMat?.dispose();
      renderer.dispose();
      if (dom.parentNode === container) {
        container.removeChild(dom);
      }
    };
  }, [graphicsQuality]);

  const isInteractive = activeScreen === 'garage';

  return (
    <div
      ref={containerRef}
      className={`fixed inset-0 ${
        activeScreen === 'home' ? 'z-10' : 'z-0'
      } ${isInteractive ? 'cursor-grab active:cursor-grabbing' : 'pointer-events-none'}`}
      aria-hidden="true"
    />
  );
};
