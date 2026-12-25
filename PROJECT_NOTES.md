# Indus Velocity — Architecture & Code Notes

> Generated from inspecting `README.md`, `package.json`, and all 37 source files in `src/`. Where `README.md` differs from code, these notes reflect the actual implementation in `src/`.

---

## 1. Tech Stack & Project Constraints

- **Stack**: React `19.0.0`, TypeScript `~5.7.2`, Three.js `^0.172.0`, Tailwind CSS `^4.0.0` (`@tailwindcss/vite`), `lucide-react` `^0.475.0`, Vite `^6.1.0` (`overrides.rollup: 4.40.0`).
- **Build scripts** (`package.json`): `npm run dev`, `npm run build` (`tsc -b && vite build`), `npm run preview`.
- **Conventions for future work**:
  - Preserve all existing car, track, story, trial, achievement, and helmet IDs.
  - Preserve existing `localStorage` keys and backwards-compatible save migration.
  - Extend existing modules incrementally rather than rewriting them.
  - Use only original or permissively licensed assets (tracked in `CREDITS.md`); never use real F1 team names, sponsor brands, or trademarked logos.

---

## 2. How Tracks Work (`src/data/tracks.ts`, `src/engine/trackBuilder.ts`, `src/engine/trackEnvironment.ts`, `src/engine/meshBatcher.ts`)

- **Track Data (`CIRCUIT_TRACKS` in `src/data/tracks.ts`)**: 6 closed circuits (`indus-gp`, `lahore-marina`, `himalayan-ridge`, `gwadar-cliffs`, `islamabad-margalla`, `thar-speedring`) with original names/cities (`Buddh International Coast GP`, `Tokyo Wangan Night GP`, `Monza Autodromo GP`, `Circuit de Monaco GP`, `Silverstone Parkland GP`, `Yas Desert Speedring`), `lengthKm` (`3.34`–`6.45` km), `trackWidth` (`13.5`–`15.5` m), biome (`coastal`, `night-marina`, `alpine`, `cliffs`, `parkland`, `desert`), and 2D/3D `waypoints`. Story mode aliases 4 circuits via `STORY_TRACK_DISPLAY_NAMES` (`Ashford Park`, `Port Saline`, `Kirin Ring`, `Valdora Circuit`). Note legacy internal track IDs are intentionally retained for save compatibility.
- **Spline Scaling & Framing (`buildCircuitTrack` in `src/engine/trackBuilder.ts`)**:
  1. Constructs an initial closed centripetal `CatmullRomCurve3` (tension `0.5`) to measure unscaled 2D arc length, then computes `xzScale = (track.lengthKm * 1000) / rawLength` and `yScale = 1.6`.
  2. Rebuilds the scaled closed `CatmullRomCurve3` and resamples uniformly via `getSpacedPoints(sampleCount)` at ~`1.75 m` per sample (`>= 1200` samples).
  3. Flattens `Y` around start/finish (`flatHalfSpan` ~`85 m` cosine taper) and runs 12 circular 3-tap smoothing passes (`0.25 / 0.5 / 0.25`) so elevation has no steps.
  4. Computes parallel-transport normals around the closed loop, distributes total closing twist linearly across all samples so `normal[end] === normal[0]`, and adds smoothed curvature-based banking clamped to `±0.052 rad` (~`3°`, flat at the grid).
  5. Exposes `sampleAtArcLength(s)` using binary search over `arcLengths` + linear frame interpolation.
- **Layered Continuous Track Mesh (`createRibbonGeometry`, `ROAD_SURFACE_OFFSET = 0.03`)**:
  - Single indexed ribbons with welded seam normals so corners/start-finish have no cracks or seams:
    - Terrain plane (`groundY = min(-0.35, minSampleY - 0.55)`) + coastal ocean ring (`coastal`/`cliffs`) + embankment banks (`-halfWidth - 4.35` to `-halfWidth - 7.8`).
    - Run-off aprons with vertex-color edge feathering and `polygonOffsetFactor: 1`.
    - Matte asphalt road surface (`MeshStandardMaterial`, `metalness: 0`, `roughness: 0.92`, `envMapIntensity: 0.18`) using procedural tiled aggregate albedo/normal/roughness maps (`1024x1024` desktop / `512x512` Low) multiplied in `onBeforeCompile` (`aMacroUv`, ~`50 m` repeat) with soft racing-line rubber grooves, outer marbles, and faint tar seams.
    - 3D raised kerbs, continuous worn off-white edge lines, concrete/rail barrier walls (`createBarrierWallGeometry`), optional racing line, merged grid boxes, floodlights, Tecpro corner stacks, `150/100/50` braking boards, overhead bridge, lit paddock garages, 7 trackside pit stations (`pitFractions`, `pitStations`), and start/finish gantry with 5 lights.
- **Crowd & Biome Scenery (`buildTrackEnvironment` in `src/engine/trackEnvironment.ts`, `src/engine/meshBatcher.ts`)**:
  - Builds spatially radial chunks (`buildSpatialChunkedGroup`) merged per material so chunk visibility can be distance-culled every frame.
  - Spectators (`High`: 6,000, `Medium`: 2,500, `Low`: 800) rendered with a single `InstancedMesh` (`createMergedSpectatorGeometry`) animated via vertex shader (`onBeforeCompile`) on `Medium`/`High` (team color blocks, proximity excitement, start flares, Mexican wave within 65m of main straight, final-lap bounce, podium confetti), plus a Grandstand C marker for **Ruch** (`ruchSpectatorGroup`).
  - Biome props (Tokyo neon towers & light cones, Italian Alpine peaks & villas + cypress trees, Monaco yachts & lit tunnel arches, Abu Dhabi dunes & towers, UK hedgerows & trees, India skyline & palms) and instanced tree/billboard LODs, 2 animated Jumbotrons, and 6 marshal posts.
  - Wet mode (`weather === 'wet'`) adds reflective straight-line puddles + `puddleZones` on `High` and darker weather lighting.
- **Surface Classification**: `classifySurface(sIdx, lateralSigned)` returns `'asphalt'`, `'kerb'`, `'gravel'` (outer turn exits flagged in `gravelSampleMask`), `'runoff'`, or `'grass'`.

---

## 3. How Cars Work (`src/data/cars.ts`, `src/engine/carBuilder.ts`, `src/data/characters.ts`)

- **Roster (`FORMULA_CARS` in `src/data/cars.ts`)**: 11 cars (not 9 as listed in `README.md`):
  1. `indus-v10r` — Apex V10-R (starter owned)
  2. `monsoon-apex` — Monaco GP-07 (`Rs 85,000`)
  3. `karakoram-rs9` — Tokyo Akagi RS-9 (`Rs 145,000`)
  4. `deccan-volt` — Deccan Volt EF-1 (`Rs 220,000`)
  5. `sindh-aero-x1` — Scuderia Monza X1 (`Rs 320,000`)
  6. `gwadar-trident` — Riviera Trident F1 (`Rs 440,000`)
  7. `ravi-silver-arrow` — Silverstone Arrow 44 (`Rs 580,000`)
  8. `k2-apex-carbon` — Suzuka Apex Carbon (`Rs 760,000`)
  9. `indus-apex-x99` — Diablo X-99 Prototype (`Rs 1,000,000`, `isHyperPrototype`)
  10. `hades-underworld-gt` — Hades Underworld GT (`Rs 1,350,000`, `isHadesPrototype`, custom upgrade costs `[0, 35000, 75000, 140000]`)
  11. `solaris-aurora-nr27` — Solaris Aurora NR-27 (`Rs 5,000,000`, `isAuroraSignature`, custom upgrade costs `[0, 95000, 195000, 380000]`, `aurora-turbine` audio profile)
- **Upgrades**: 4 categories (`engine`, `aero`, `chassis`, `brakes`), stages `0..3` (12 total), default costs `[0, 18000, 38000, 68000]`, full refund supported (`refundCarUpgrades`). `getUpgradedCarSpecs` updates UI ratings (`maxSpeedKmh`, `horsepower`, `weightKg`, etc.) while `stepCarDynamics` directly applies multipliers from `CarUpgrades`.
- **3D Car Rigging (`buildFormulaCar` in `src/engine/carBuilder.ts`)**:
  - Dispatches between standard lofted F1 (`buildFormulaCar`), X-99 (`buildHyperPrototypeCar`), Hades (`buildHadesCar`), and NR's signature crane car (`buildAuroraCar`).
  - **Ground Contact Normalization (`finalizeCarGroundContact`)**: Measures world-space bounding boxes of the 4 `LatheGeometry` tyres, shifts `bodyPivot` and each wheel pivot downward so tyre bottoms sit at local `y = 0`, merges static parts per material (`mergeStaticChildMeshes`), and returns `bodyPivot` (for sprung pitch/roll/bounce) separate from `wheelPivots` (steering/spin) so suspension motion never lifts wheels off the asphalt.
  - Supports `liveryOverride`, `helmetColorOverride`, `driverLabel`, `carNumberOverride`, `cockpitCraneColor` (blue/gold origami crane taped beside wheel), `tyreCompound` ring/sidewall decals, glowing brake rotors (`brakeGlowMats`), and translucent ember ghost mode (`ghost: true`).

---

## 4. How Physics Works (`src/engine/carPhysics.ts`, `src/components/three/RaceScene.tsx`)

- **Fixed-Timestep Simulation (`RaceScene.tsx`)**: Accumulates `physDt = frameDt * activeTimeScale` (`0.28` during Chapter 6 Styx slow-motion) in fixed `1/120s` (`FIXED_DT`) steps (capped at 10 sub-steps per frame) and interpolates render transform (`alpha`) between `prevPos`/`prevHeading`/`prevRoadNormal` and current state.
- **Steering Shaping (`shapeSteeringInput` in `src/engine/carPhysics.ts`)**: Applies gamepad deadzone (`0.06`, `1.35` exponent), `steeringSensitivity` scaling (`50%`–`150%`), mode-dependent ramp-up and return-to-center rates (`keyboard`, `touch-buttons`, `touch-analog`, `gamepad`), plus speed-sensitive max steer angle (`0.42 rad` at low speed down to `0.165 rad` at top speed).
- **Vehicle Dynamics (`stepCarDynamics` in `src/engine/carPhysics.ts`)**:
  - **Weight & Upgrades**: Computes `mass = dryMass + fuelKg` (`35 kg` in Grand Prix; `0..75 kg` in Real Race), downforce/power/grip/brake scaling from `upgrades`, and Story handicap multipliers (`powerMultiplier`, `steeringMultiplier`).
  - **Aero**: Dynamic pressure $q = 0.5 \cdot 1.225 \cdot v^2$; DRS (allowed `> 24 m/s`) scales downforce (`0.84x`) and drag (`0.78x`); slipstream (`2.5–15 m` behind another car) scales drag (`0.8x`).
  - **Surface, Weather & Tyres**: Combines `baseTyreGrip`, `SURFACE_PROPERTIES` (`asphalt: 1.0`, `kerb: 0.9`, `runoff: 0.8`, `gravel: 0.4` with `6.2x` drag, `grass: 0.5`), wet penalty (`0.8x` minus puddle factor), compound grip/wear (`TYRE_COMPOUNDS`: Soft `1.08x`/1.4x wear, Medium `1.0x`, Hard `0.94x`/0.65x wear), Real Race wear (`0.72..1.0`), and tyre thermal curve (`80–108°C` optimal window, `45–130°C` clamped).
  - **Engine & Gearbox**: Supports `Automatic` (upshift `> 91%` RPM, downshift `< 48%`) and `Manual` (`KeyE`/`KeyQ`), 8 forward gears + reverse, RPM torque band + rev limiter cut (`> 98.5%` RPM), engine braking off-throttle, and preset Traction Control (`Beginner: 0.9`, `Normal: 0.52`, `Pro: 0.0`).
  - **Braking**: Configurable front/rear brake bias (`48%–66%`), optional ABS (`0.96x` traction lock prevention; without ABS locks drop force to `0.84F / 0.82R`).
  - **Lateral Grip (Pacejka-lite)**: Computes front/rear slip angles, friction-circle longitudinal/lateral interaction (`oversteerTendency`), `pacejkaLateralNorm(slipRad)` (`B=6.35, C=1.28, E=-0.18`), self-aligning torque, yaw stability damping, and counter-steer assist.
  - **Track Placement & Wall Collisions (`RaceScene.tsx`)**: Moves `(x, z)` by `getWorldVelocity`, projects onto `builtTrack` spline (`projectRacerOnSpline`), clamps radial lateral excursion at `halfWidth + 2.85 m` with `0.8x` speed scrub and smoothed heading realignment, and sets `pos.y` directly from `computeRoadSurfaceY(frame, lateralSigned, surfaceOffset, groundOffset)` + road normal alignment (`applyCarSurfaceOrientation`).
  - **Real Race Pit Stops**: Scaled fuel burn and tyre wear per track distance; 7 pit stations (`pitStations`) auto-trigger on close slow pass (`< 5.8 m`, `< 55 m/s`, `fuel < 94 || tyre < 94`) or via `B` / `LB` / touch `PIT` button within `pitQuickSamples` (`80 m`) for a `3.0 s` compound change & refuel.

---

## 5. How AI & Ghost Cars Work (`src/components/three/RaceScene.tsx`)

- **Grid Order**: Player starts P2 beside P1 Hades in Story Chapters 1 & 6 (`out-ch1`, `out-ch6`), P3 in Story Ch3 & Ch4, back of the grid (`aiCount + 1`) on Trial `startAtBack`, or behind all AI in Quick Race.
- **Target Speed & Cornering**: Each AI receives `aiTargetSpeedFactor` from difficulty (`Rookie: 0.74`, `Pro: 0.86`, `Ace: 0.96`, `Extreme: 1.04`) plus slot offsets (with extra pace for lead Hades/boss cars). Every `FIXED_DT`, each AI measures forward curvature (`curTan.dot(farTan)` across ~`95 m`), scales target speed via `cornerMultiplier` (higher corner carry & tighter turn limits when `aggressiveAi`), and accelerates or brakes toward `aiTopSpeed`.
- **Path Following & Defense**: Steers toward spline look-ahead (~`36 m` ahead) offset laterally by `laneOffset`. In Hard Story / Story Ch1 & Ch6 (`isHardStoryAi`), AI cars within ~`26 m` ahead of the player actively shift `laneOffset` toward `playerLatNow` (`±2.6 m`) to defend the inside line. Note AI racers do not pit or use `stepCarDynamics`.
- **Car-to-Car Separation**: Simple pairwise XZ minimum-separation push (`minSep = 2.45 m`) with `0.96x` speed damping once cars exceed `1.5 m/s`.
- **Hades Ghost Car (Underworld Trials 1–9)**: Translucent copy of `hades-underworld-gt` following centerline spline at `ghostPaceFactor`, excluded from collisions and classification. Pre-simulates one expected lap at race start (`expectedLapMs`) and tracks live gap (`ghostGapSec`) and lap time. Removed from the `Out of the Underworld` campaign (replaced by solid #1 Hades AI).

---

## 6. How Story & Underworld Trials Work (`src/data/story.ts`, `src/data/trials.ts`, `src/components/story/*`, `src/components/menu/StoryView.tsx`)

- **Main Campaign (`Out of the Underworld` in `src/data/story.ts`)**:
  - 9 sequential nodes (`STORY_CAMPAIGN_CHAPTERS`):
    - `out-prologue` (*Prologue — The Gate*): Cutscene at wet Valdora 10 years ago.
    - `out-ch1` (*Chapter 1 — Lights Out*, `islamabad-margalla` / Ashford Park): Race; P3 podium target + bonus for leading a lap; P2 triggers verbatim script ending (`p2WinLines`), other podiums use `genericWinLines`.
    - `out-ch2` (*Chapter 2 — The Offer*): Loyalty choice (`SIGN` triggers nightmare sequence and loops back; `DECLINE` advances).
    - `out-ch3` (*Chapter 3 — Port Saline*, `gwadar-cliffs` / Port Saline): Scripted Harbour Chicane crash at `80%` race distance (`ch3-port-saline-crash`), breaks front wing, plays garage/media-pen/Leo cutscenes.
    - `out-ch4` (*Chapter 4 — Kirin Ring*, `lahore-marina` / Kirin Ring, wet): Spawns static wrecked #2 Jun Sato car near `92.2%`; at `41/45` triggers persistent `"Hold to Stop"` rescue prompt (`ch4-kirin-rescue`), rejoins player P9 to finish, then plays podium/medical-centre/Teo standings cutscenes.
    - `out-ch5` (*Chapter 5 — The Night Before*): 3 explorable scenes (`family-call`, `gold-crane`, `midnight-garage`).
    - `out-ch6` (*Chapter 6 — Valdora*, `thar-speedring` / Valdora Circuit, night): Real Race finale; mid-race strategy choice (`45%`: undercut vs overcut), Lap 48 (`48/55`) ERS fault limiting player to 1 boost charge, and final-corner `"The Styx"` `0.28x` slow-motion QTE (within `52 m` of Hades: hold outside line then hit Deploy). Winning with Hades behind unlocks `hades-underworld-gt` and `Underworld Trials`.
    - `out-epilogue` (*Epilogue — Above Ground*) & `out-post-credits` (*Post-Credits Scene* -> `NEXT SEASON: THE CHAMPION DEFENDS.` card).
  - Race length scales via `getStoryRaceLaps` (`Compact`: 3–5L, `Medium`: 10–18L, `Full`: 30–55L) while preserving fractional event triggers.
  - **Achievements (`STORY_ACHIEVEMENTS`)**: `always-come-back`, `kindness-is-fast`, `outside-of-the-styx`.
- **Underworld Trials (`UNDERWORLD_TRIALS` in `src/data/trials.ts`)**: Preserves the older 10-round challenge ladder (T1–T10) unlocked after clearing `out-ch6`, featuring `hardAi`, `powerMultiplier` (`0.9` in T6), `steeringMultiplier` + `startAtBack` (T7), wet `mandatoryPitStops: 1` (T8), `requireBeatGhostLap` (T9), and solid Hades + `restartPenaltyAfterLap1Sec: 5` (T10).

---

## 7. How Rendering, Audio & Mobile Fit Work (`ShowroomScene.tsx`, `RaceScene.tsx`, `proceduralTextures.ts`, `smokeParticles.ts`, `soundEngine.ts`, `device.ts`)

- **Procedural Cached Textures (`src/engine/proceduralTextures.ts`)**: Shared `TEXTURE_CACHE` (`userData.sharedCached = true`) generates car paint flake normals, carbon weave, tyre rubber + tread normal, tyre sidewall compound decals, sponsor plates, biome grass/gravel, concrete barriers, tyre walls, catch fences, sponsor banners, crowd torso atlas, vegetation billboards, Tokyo lit towers, and equirectangular gradient skies per track/time/weather. Texture dimensions scale by preset (`High`: up to 2048/1024/512; `Medium`: up to 1024; `Low`: up to 512) with anisotropy clamped (`Low`/mobile `<= 4`, `Medium <= 8`, `High <= 16`).
- **Smoke Particles (`src/engine/smokeParticles.ts`)**: Pre-allocated pooled `THREE.Points` soft-particle system (`High: 400`, `Medium: 200`, `Low: 80`) using a 2x2 radial cloud atlas in a custom shader; spawns at tyre contact patches strictly above slip threshold (`> ~11.5–11.8°`) or lockup/wheelspin/off-road dust, tinted by surface and scene sun.
- **Lighting & Performance Guards**:
  - `ACESFilmicToneMapping`, `SRGBColorSpace`, single `DirectionalLight` sun tracking the car on `Medium`/`High` desktop (shadows & PMREM sky reflections disabled on `Low` and mobile touch/narrow screens).
  - DPR capped (`1.5` on primary touch devices; `1.0` on Low; `1.3–1.85` desktop Med/High) with runtime dynamic resolution scaler (`0.70–1.00` when frame times exceed `20.5 ms` for `2s`) and a `40 FPS` quality auto-downgrade watchdog (`3s` streak).
  - Shaders pre-compiled via `renderer.compile(scene, camera)` before the start countdown finishes.
- **Mobile & Responsive Shell (`src/utils/device.ts`, `src/index.css`, `src/components/menu/*`, `src/components/race/*`)**:
  - `detectPrimaryTouchDevice()` checks `(pointer: coarse)` or `maxTouchPoints > 0` without `(pointer: fine)`, keeping touch-capable desktop laptops on desktop UI.
  - Locks `html`, `body`, `#root` to `var(--app-height, 100dvh)` with `overflow: hidden`, `overscroll-behavior: none`, `env(safe-area-inset-*)`, internal `.scroll-panel` containers, fullscreen/landscape triggers (`requestImmersiveRaceMode`), and `.rotate-device-overlay` scoped strictly to active `.race-hud` on portrait phones.
- **Procedural Web Audio (`src/audio/soundEngine.ts`)**: Synthesizes 7 engine profiles (`aurora-turbine`, `hyper-v12`, etc.), nearby rival pass-by hum, pink-noise tyre squeal / wind rush / kerb rumble, stadium crowd roar, gear shifts, countdown beeps, pit wheel guns, procedural menu loop, story mood music (`warm`, `tense`, `quiet`, `driving`, `calm`), and story stings (`crash`, `rescue`, `styx-slowmo`, `photo-finish`, `podium`).

---

## 8. How Save Data Works (`src/hooks/useGameConfig.ts` & `src/components/race/RaceHUD.tsx`)

All client persistence uses `localStorage` with defensive JSON parsing and field validation:

| Key | Contents |
| --- | --- |
| `indus_velocity_settings_v1` | `GameSettings` (quality preset, sound/music volume, camera, minimap, racing line, touch settings, story length/skip/ghost, handling preset, gearbox, ABS, brake bias, steering sensitivity, dynamic resolution toggle) |
| `indus_velocity_race_config_v1` | Last Quick Race setup (`carId`, `trackId`, `laps`, `difficulty`, `aiCount`, `timeOfDay`, `raceCategory`, `startingTyre`), validated against owned cars & known tracks/difficulties |
| `indus_velocity_garage_v2` | `credits` (starts `Rs 100,000`), `upgradesByCar`, `unlockedCarIds` (always ensures `FORMULA_CARS[0].id` / `indus-v10r` is unlocked) |
| `indus_velocity_driver_v1` | `DriverProfile` (`name` max 18 chars, `onboarded` boolean from `DriverNameModal`) |
| `indus_velocity_story_v2` | `StoryCampaignProgress` (`completedNodeIds`, `bonusMetIds`, `bestFinishByChapter`, `seenCutsceneKeys`, `achievements`, `savedJunInCh4`, `trialsUnlocked`) |
| `indus_velocity_story_v1` | Legacy 10-chapter progress key; auto-migrated read-only into `indus_velocity_trials_v1` if `v1` Trials key is absent |
| `indus_velocity_trials_v1` | `TrialsProgress` (`completedChapterIds`, `bestFinishByChapter`) |
| `indus_velocity_helmet_v1` | Custom driver helmet (`presetId`, `stripeStyle`) |
| `indus_velocity_touch_tutorial_v1` | `'seen'` flag for the 2-second mobile race control hint (`RaceHUD.tsx`) |

---

## 9. Bugs & Discrepancies Identified

1. **Solaris Aurora NR-27 Unlock Logic Mismatch (`src/hooks/useGameConfig.ts`, `src/components/menu/GarageView.tsx`)**:
   - `GarageView.tsx` (lines 104–105, 586) tells the player to *"Finish Story Chapter 6 (Valdora) or accumulate Rs 5,000,000 to unlock Solaris Aurora NR-27."*
   - However, `canUnlock` still enforces `credits >= price` even when `storyCh6Completed` is true, and `unlockCar` (`useGameConfig.ts:510-526`) always deducts `Rs 5,000,000` (`grantCarUnlock` is never called by Chapter 6 for Aurora).
2. **Manual Transmission Unreachable on Touch & Gamepad (`src/components/race/MobileControls.tsx`, `src/input/gamepad.ts`, `src/components/three/RaceScene.tsx`)**:
   - Manual shifting (`gearUpPressed` / `gearDownPressed` in `carPhysics.ts:258-270`) is only wired to `KeyE` / `KeyQ` in `RaceScene.tsx:966-970`. Neither `MobileControls.tsx` nor `gamepad.ts` provides shift inputs, leaving players stuck in Gear 1 if `transmissionMode === 'Manual'` is enabled on phone or controller.
3. **Hardcoded Tyre Stack Offset Side Bug (`src/engine/trackEnvironment.ts:295-297`)**:
   - In `trackEnvironment.ts`, `tyreStacks` looks up `gravelSampleMask` using `Math.floor((i / stackCount) * sampleCount)` instead of the actual spline sample index that produced `gravelTrapSpots[...]`. On left-side corner gravel traps (`mask === 2`), `mask` evaluates to `0` at unrelated sample indices and falls back to `|| 1`, placing tyre stacks on the opposite (`+right`) side of the track.
4. **Skipped Hedgerows Render at World Origin `(0, 0, 0)` (`src/engine/trackEnvironment.ts:1159-1174`)**:
   - `parkland` (`Silverstone Parkland GP`) allocates `hedgeCount` instances on `InstancedMesh` and executes `if (!isClearOfTrack(...)) continue;` inside the placement loop. Unwritten instance matrices stay identity `(0, 0, 0)`, stacking unpositioned hedge boxes near the start/finish straight.
5. **Story Chapter 4 Wrecked Car Lookup Falls Back & Story Hades Car Override (`src/components/three/RaceScene.tsx`)**:
   - `RaceScene.tsx:787` searches for `c.id === 'erebus-v10'` to spawn Jun Sato's wrecked car in Chapter 4; no car has that ID in `cars.ts`, so it falls back to `standardAiPool[1]` or `playerCar`.
   - `RaceScene.tsx:695` skips giving the AI boss Hades his `Hades Underworld GT` if the player selected `hades-underworld-gt` (`hadesBossCar.id !== playerCar.id`), causing Hades to spawn in a standard AI car instead.
6. **Chapter 6 Styx QTE Overwrites Race Classification Time (`src/components/three/RaceScene.tsx:2427-2441`)**:
   - Completing the slow-motion Styx outside + Deploy QTE sets `ch6StyxPassWin = true` and unconditionally overrides `timedEntries` so Player is P1 and Hades is P2 at `+0.004s`, even if the player actually finished behind on the road or far ahead.
7. **Post-Race Gamepad Listener Conflict (`src/components/three/RaceScene.tsx:265` & `src/components/story/StoryCutsceneModal.tsx:261-293`)**:
   - Inside `RaceHUD.tsx`, post-race story cutscenes mount `StoryCutsceneModal` (which runs its own RAF gamepad polling loop for A/B buttons) while `RaceScene.tsx` keeps `useMenuGamepadNavigation(isPaused || Boolean(results))` active simultaneously, causing double-triggering on A/B presses.
8. **Accidental Pit Entry While Hugging Track Edge (`src/components/three/RaceScene.tsx:1586-1589`)**:
   - All 7 pit stations sit at `halfWidth + 2.45 m`, inside the playable barrier boundary (`maxLateral = halfWidth + 2.85 m`), and auto-pit triggers at `dist < 5.8` while `Math.abs(speed) < 55` m/s (`~198 km/h`). Cornering near the outer edge below `198 km/h` with `< 94%` fuel or tyre life can trigger an unwanted pit stop.
9. **Menu Music Stays Silent After Replaying Cutscenes (`src/App.tsx:144-150` & `src/components/story/StoryCutsceneModal.tsx:110-121`)**:
   - `StoryCutsceneModal` stops menu music when playing `startStoryMusic` and stops story music on close, but `App.tsx` only restarts menu music when `isRacing` changes, leaving menus silent after replaying a Story cutscene or finishing the Epilogue/Post-Credits.
10. **Minor Rendering & UI Details**:
    - `RaceScene.tsx` (`trackBuilder.ts:922`) creates `sunHalo` (`THREE.Sprite`), which is skipped during cleanup because `trackBuilder.dispose` only traverses `THREE.Mesh`, leaking one `SpriteMaterial`.
    - `trackEnvironment.ts:731-733` assigns `getSponsorBannerTexture(0, ...)` to `farStrip` (`crowdLodMat`) instead of a crowd texture.
    - `carBuilder.ts` (`buildAuroraCar`) omits `enableShadows` on sidepods, front/rear wings, floor, and tyres (only enabling it on `monocoque`), and omits `polygonOffset` on its `sidewallMat` (present on the other 3 builders).
    - `trackEnvironment.ts:1124, 1145` places desert dunes/towers at fixed `y = 42` / `y = 70` rather than relative to `groundY`.
    - `HomeMenu.tsx:154` (desktop subtitle) and `README.md` still state *"9 tunable cars"* instead of **11** cars, and `README.md` still documents the removed 5-chapter career structure and omits `carPhysics.ts`, `proceduralTextures.ts`, `smokeParticles.ts`, `trackEnvironment.ts`, `meshBatcher.ts`, `trials.ts`, `characters.ts`, `components/story/`, `utils/device.ts`, and `public/manifest.webmanifest`.
    - `StoryView.tsx` tab buttons in compact mode use `min-h-[38px]` instead of `56px`, and `SettingsView.tsx` driver name draft state only initializes on mount.

---

## 10. Build & Verification Baseline

Verified cleanly after inspection (zero source files modified):
- **`npm install`**: `up to date in 6s` (exit code `0`)
- **`npx tsc --noEmit`**: exited with code `0` (`TSC_EXIT=0`, zero TypeScript errors)
- **`npm run build` (`tsc -b && vite build`)**: exited with code `0` (`1626 modules transformed`, built in `7.80s` -> `dist/index.html` `1.45 kB`, `dist/assets/index-cRFP7b25.css` `66.73 kB`, `dist/assets/react-vendor-E2JxZTiD.js` `35.85 kB`, `dist/assets/three-M5lacy97.js` `529.05 kB`, `dist/assets/index-BO0MwB0y.js` `676.61 kB`)
