import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { getCarById } from '../../data/cars';
import { buildFormulaCar, FormulaCarRig } from '../../engine/carBuilder';
import { clampAnisotropy } from '../../engine/proceduralTextures';
import { GraphicsQuality, MenuScreen } from '../../types/game';
import { detectPrimaryTouchDevice, syncAppHeightVar } from '../../utils/device';

interface ShowroomSceneProps {
  carId: string;
  activeScreen: MenuScreen;
  graphicsQuality: GraphicsQuality;
  helmetColor?: string;
  isCompact?: boolean;
  isPortrait?: boolean;
}

export const ShowroomScene: React.FC<ShowroomSceneProps> = ({
  carId,
  activeScreen,
  graphicsQuality,
  helmetColor,
  isCompact = false,
  isPortrait = false,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const screenRef = useRef<MenuScreen>(activeScreen);
  const carIdRef = useRef<string>(carId);
  const helmetColorRef = useRef<string | undefined>(helmetColor);
  const compactRef = useRef<boolean>(isCompact);
  const portraitRef = useRef<boolean>(isPortrait);
  const rebuildCarRef = useRef<((nextCarId: string) => void) | null>(null);

  useEffect(() => {
    screenRef.current = activeScreen;
    compactRef.current = isCompact;
    portraitRef.current = isPortrait;
  }, [activeScreen, isCompact, isPortrait]);

  useEffect(() => {
    carIdRef.current = carId;
    helmetColorRef.current = helmetColor;
    rebuildCarRef.current?.(carId);
  }, [carId, helmetColor]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const darkBg = new THREE.Color(0x090a0c);
    const whiteBg = new THREE.Color(0xedf0f5);
    const darkFloor = new THREE.Color(0x0b0d11);
    const whiteFloor = new THREE.Color(0xe3e7ef);
    const darkDisc = new THREE.Color(0x13161d);
    const whiteDisc = new THREE.Color(0xd5dbe6);
    const redRimColor = new THREE.Color(0xe10600);
    const goldRimColor = new THREE.Color(0xc9a227);
    const whiteRimColor = new THREE.Color(0xffffff);

    const scene = new THREE.Scene();
    scene.background = darkBg.clone();
    scene.fog = new THREE.FogExp2(0x090a0c, 0.036);

    const camera = new THREE.PerspectiveCamera(width < height ? 54 : 40, width / height, 0.1, 100);
    camera.position.set(4.5, 1.8, 5.2);

    const isHigh = graphicsQuality === 'High' || graphicsQuality === 'Ultra';
    const isLow = graphicsQuality === 'Low';
    const isTouchPrimary = detectPrimaryTouchDevice();
    const isMobileScreen = width < 768 || isTouchPrimary;
    const enableShadows = !isLow && !isMobileScreen;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isLow,
      powerPreference: 'high-performance',
    });
    const maxDpr = isTouchPrimary ? 1.5 : isLow ? 1 : isMobileScreen ? 1.5 : isHigh ? 2 : 1.35;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.96;
    if (enableShadows) {
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }

    container.appendChild(renderer.domElement);

    // Subtle Studio Sky Environment Map (desktop; mobile uses HemisphereLight directly for speed)
    let envRT: THREE.WebGLRenderTarget | null = null;
    if (!isMobileScreen) {
      const envCanvas = document.createElement('canvas');
      envCanvas.width = 64;
      envCanvas.height = 64;
      const eCtx = envCanvas.getContext('2d');
      if (eCtx) {
        const grad = eCtx.createLinearGradient(0, 0, 0, 64);
        grad.addColorStop(0, '#eef3fb');
        grad.addColorStop(0.5, '#b8c3d4');
        grad.addColorStop(1, '#2a2e38');
        eCtx.fillStyle = grad;
        eCtx.fillRect(0, 0, 64, 64);
      }
      const studioEnvSource = new THREE.CanvasTexture(envCanvas);
      studioEnvSource.colorSpace = THREE.SRGBColorSpace;
      studioEnvSource.mapping = THREE.EquirectangularReflectionMapping;
      const pmrem = new THREE.PMREMGenerator(renderer);
      pmrem.compileEquirectangularShader();
      envRT = pmrem.fromEquirectangular(studioEnvSource);
      scene.environment = envRT.texture;
      scene.environmentIntensity = 0.24;
      pmrem.dispose();
      studioEnvSource.dispose();
    }

    // Studio Lighting Rig (reduced ambient, balanced hemisphere + warm key directional shadows)
    const ambient = new THREE.AmbientLight(0xffffff, 0.14);
    scene.add(ambient);

    const hemi = new THREE.HemisphereLight(0xf1f5fc, 0x1e222b, isMobileScreen ? 0.55 : 0.32);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff5e8, 2.2);
    keyLight.position.set(6, 9, 5);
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

    const rimLight = new THREE.PointLight(0xe10600, 18, 22);
    rimLight.position.set(-4.5, 2.8, -3.5);
    scene.add(rimLight);

    const fillLight = new THREE.PointLight(0xdbeafe, 10, 22);
    fillLight.position.set(5, 3.4, -4);
    scene.add(fillLight);

    const frontBounceLight = new THREE.PointLight(0xffffff, 0, 20);
    frontBounceLight.position.set(2.5, 2.4, 5.2);
    scene.add(frontBounceLight);

    // Studio Floor & Turntable Disc
    const floorGeo = new THREE.PlaneGeometry(70, 70);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshStandardMaterial({
      color: darkFloor.clone(),
      roughness: 0.42,
      metalness: 0.25,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.receiveShadow = enableShadows;
    scene.add(floor);

    const grid = new THREE.GridHelper(48, 36, 0x262b36, 0x14171f);
    grid.position.y = 0.006;
    scene.add(grid);

    const turntableGroup = new THREE.Group();
    const discTopY = 0.08;
    const discGeo = new THREE.CylinderGeometry(3.15, 3.3, discTopY, 48);
    const discMat = new THREE.MeshStandardMaterial({
      color: darkDisc.clone(),
      metalness: 0.22,
      roughness: 0.62,
    });
    const disc = new THREE.Mesh(discGeo, discMat);
    disc.position.y = discTopY * 0.5;
    disc.receiveShadow = enableShadows;
    turntableGroup.add(disc);

    // Soft Showroom Floor Contact Shadow Catcher under the car & tyres
    const catcherCanvas = document.createElement('canvas');
    catcherCanvas.width = 128;
    catcherCanvas.height = 256;
    const cCtx = catcherCanvas.getContext('2d');
    if (cCtx) {
      const grad = cCtx.createRadialGradient(64, 128, 12, 64, 128, 62);
      grad.addColorStop(0, 'rgba(0, 0, 0, 0.56)');
      grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.24)');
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
    const shadowCatcher = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 6.0), catcherMat);
    shadowCatcher.rotation.x = -Math.PI / 2;
    shadowCatcher.position.set(0, discTopY + 0.001, -0.05);
    turntableGroup.add(shadowCatcher);

    const redRingGeo = new THREE.RingGeometry(3.18, 3.25, 64);
    redRingGeo.rotateX(-Math.PI / 2);
    const redRingMat = new THREE.MeshBasicMaterial({
      color: 0xe10600,
      transparent: true,
      opacity: 0.85,
    });
    const redRing = new THREE.Mesh(redRingGeo, redRingMat);
    redRing.position.y = 0.085;
    turntableGroup.add(redRing);

    scene.add(turntableGroup);

    // Overhead Softbox Light Bars
    const stripGeo = new THREE.BoxGeometry(7.5, 0.06, 0.4);
    const stripMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    [-1.4, 1.4].forEach((zPos) => {
      const strip = new THREE.Mesh(stripGeo, stripMat);
      strip.position.set(0, 4.4, zPos);
      scene.add(strip);
    });

    // Current Car Rig
    let carRig: FormulaCarRig | null = null;
    const disposeObject = (root: THREE.Object3D) => {
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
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
      });
      carRig.group.position.y = discTopY + carRig.groundOffset;
      turntableGroup.add(carRig.group);
    };
    mountCar(carIdRef.current);
    rebuildCarRef.current = mountCar;

    // Interactive Drag-to-Orbit in Garage
    let isDragging = false;
    let lastPointerX = 0;
    let manualYawOffset = 0;

    const onPointerDown = (e: PointerEvent) => {
      if (screenRef.current !== 'garage') return;
      isDragging = true;
      lastPointerX = e.clientX;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!isDragging) return;
      const dx = e.clientX - lastPointerX;
      lastPointerX = e.clientX;
      manualYawOffset += dx * 0.0085;
    };

    const onPointerUp = () => {
      isDragging = false;
    };

    const dom = renderer.domElement;
    dom.style.touchAction = 'none';
    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);

    const onResize = () => {
      if (!container) return;
      syncAppHeightVar();
      const w = container.clientWidth || window.visualViewport?.width || window.innerWidth;
      const h = container.clientHeight || window.visualViewport?.height || window.innerHeight;
      camera.fov = w < h ? 54 : 40;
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
    let autoYaw = 0.45;
    let studioMix = screenRef.current === 'garage' ? 1 : 0;
    const targetCamPos = new THREE.Vector3();
    const targetLookAt = new THREE.Vector3();
    const currentLookAt = new THREE.Vector3(0, 0.5, 0);

    const animate = (now: number) => {
      animId = requestAnimationFrame(animate);
      if (document.hidden) {
        lastTime = now;
        return;
      }

      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const mode = screenRef.current;
      const targetMix = mode === 'garage' ? 1 : 0;
      studioMix = THREE.MathUtils.lerp(studioMix, targetMix, Math.min(1, dt * 6));

      // Blend smoothly between dark paddock (menus) and bright white studio (Garage)
      (scene.background as THREE.Color).copy(darkBg).lerp(whiteBg, studioMix);
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.copy(scene.background as THREE.Color);
        scene.fog.density = THREE.MathUtils.lerp(0.036, 0.018, studioMix);
      }

      floorMat.color.copy(darkFloor).lerp(whiteFloor, studioMix);
      discMat.color.copy(darkDisc).lerp(whiteDisc, studioMix);
      grid.visible = studioMix < 0.5;

      ambient.intensity = THREE.MathUtils.lerp(0.14, 0.38, studioMix);
      hemi.intensity = THREE.MathUtils.lerp(
        isMobileScreen ? 0.5 : 0.32,
        isMobileScreen ? 0.95 : 0.72,
        studioMix
      );
      const isAurora = carIdRef.current === 'solaris-aurora-nr27';
      redRingMat.color.copy(isAurora ? goldRimColor : redRimColor);
      keyLight.intensity = THREE.MathUtils.lerp(2.1, 2.45, studioMix);
      rimLight.color.copy(isAurora ? goldRimColor : redRimColor).lerp(isAurora ? goldRimColor : whiteRimColor, studioMix);
      rimLight.intensity = THREE.MathUtils.lerp(isAurora ? 20 : 14, isAurora ? 26 : 22, studioMix);
      fillLight.intensity = THREE.MathUtils.lerp(8, 18, studioMix);
      frontBounceLight.intensity = THREE.MathUtils.lerp(0, 14, studioMix);

      if (!isDragging) {
        autoYaw += dt * (isAurora ? 0.16 : mode === 'garage' ? 0.22 : 0.14);
      }

      turntableGroup.rotation.y = autoYaw + manualYawOffset;

      if (carRig && mode === 'home') {
        carRig.wheels.forEach((w) => {
          w.rotation.x -= dt * 1.4;
        });
      }

      if (mode === 'home') {
        targetCamPos.set(3.2, 1.35, 5.15);
        targetLookAt.set(-1.15, 0.45, 0.1);
      } else if (mode === 'garage') {
        if (compactRef.current) {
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

      camera.position.lerp(targetCamPos, Math.min(1, dt * 4.2));
      currentLookAt.lerp(targetLookAt, Math.min(1, dt * 4.2));
      camera.lookAt(currentLookAt);

      renderer.render(scene, camera);
    };

    animId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(animId);
      rebuildCarRef.current = null;
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      window.visualViewport?.removeEventListener('resize', onResize);
      envRT?.dispose();
      catcherTex.dispose();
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
      className={`fixed inset-0 z-0 ${isInteractive ? 'cursor-grab active:cursor-grabbing' : 'pointer-events-none'}`}
      aria-hidden="true"
    />
  );
};
