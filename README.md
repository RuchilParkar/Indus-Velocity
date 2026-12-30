# Indus Velocity — 3D Formula Racing

> **Precision. Speed. Dominance.**

**Indus Velocity** is a browser-based 3D Formula racing simulator built with **React**, **TypeScript**, **Three.js**, **Tailwind CSS**, and a procedural **Web Audio API** sound engine. It supports **desktop keyboards**, **Xbox/PlayStation controllers (Web Gamepad API)**, and **mobile touch browsers** in both portrait and landscape orientations.

---

## Features

### 1. Game Modes & Narrative Campaign
- **Quick & Custom Race (`Grand Prix` & `Real Race`)**: Pick any unlocked car, circuit, time of day (`Morning`, `Afternoon`, `Evening`), weather (`Clear`, `Cloudy`, `Overcast`, `Light Drizzle`, `Rain`, `Heavy Rain`, `Thunderstorm`, `Fog`, `Night Rain`, `Random`, or `Dynamic`), lap count (`1`, `3`, `5`, `10`), grid size (`2`–`8` cars), AI difficulty, and starting tyre compound (`Super Soft`, `Soft`, `Medium`, `Hard`, `Endurance Hard`, `Intermediate`, `Full Wet`).
- **Story Mode — *Out of the Underworld*** (`9` nodes): Follow `#27 NR` (Solaris Racing) against `#1 Hades` across scripted narrative races, team-offer decisions, wet-weather rescues, pit strategy calls, and the Styx finale:
  - **Prologue — *The Gate*** (`Valdora Circuit`): `+Rs 25,000`
  - **Chapter 1 — *Lights Out*** (`Ashford Park`): Podium target + lead-a-lap bonus · `+Rs 85,000`
  - **Chapter 2 — *The Offer*** (`Solaris Motorhome`): Narrative choice · `+Rs 140,000`
  - **Chapter 3 — *Port Saline*** (`Harbour Streets`): Scripted chicane event · `+Rs 220,000`
  - **Chapter 4 — *Kirin Ring*** (`Wet Night Circuit`): Rescue teammate Jun Sato · `+Rs 320,000`
  - **Chapter 5 — *The Night Before*** (`Valdora`): Pre-finale exploration · `+Rs 450,000`
  - **Chapter 6 — *Valdora*** (`Championship Finale`): Styx outside overtake + unlocks `Hades Underworld GT` · `+Rs 1,250,000`
  - **Epilogue — *Above Ground*** & **Post-Credits Scene**
- **Underworld Trials** (`10` challenge rounds unlocked after clearing the Story campaign): Escalating time/grid challenges against clean-line Hades Ghost runs and solid Hades AI.
- **Real Race Pit Strategy**: Adds live fuel burn, 7-compound tyre thermodynamics (surface/core temp, blistering, degradation cliff, flat spots, punctures), optional mandatory two-compound rule, and **7 trackside pit stations** with crew mechanics, wheel-gun sound effects, slow-stop risk, and live compound switching.
- **Dynamic Weather & Track Wetness**: Multi-minute transitions with HUD forecast, 32-section track wetness (drying faster on the racing line), standing-water puddles/aquaplaning, rain-scaled braking, spray wake downforce loss, wind-angled rain streaks, thunderstorm lightning + thunder, clearing rainbows, and lens raindrops.
- **Graphics & Weather Quality (`F3` Debug Overlay)**: Configurable `Low`–`Ultra` graphics presets plus `Weather quality` (`Off`, `Low`, `High`). Press `F3` in-race to toggle the live simulation clock, track wetness, rain intensity, track temperature, and 4-wheel tyre temperature overlay.
- **High-Resolution Lap & Sector Timing**: Wall-clock sector splits (`S1`/`S2`/`S3`), sub-step finish-line crossing interpolation, live delta-to-best traces, and saved per-track/per-car records.
- **Podium Scoreboard & Driver Profile**: Onboarding license registration on first launch, local `localStorage` career persistence, driver level progression, helmet livery customization, and classification/payout results.

### 2. Six International Circuits (`src/data/tracks.ts`)
Each closed spline is scaled in 3D meters directly to its `lengthKm`, with smoothed multi-pass elevation changes, banking, continuous safety barriers, `150m` / `100m` / `50m` braking boards, grandstands, floodlights, and crowds:

| Circuit | Location | Length | Corners | Lap Record | Characteristics |
| --- | --- | --- | --- | --- | --- |
| **Buddh International Coast GP** | Mumbai Coastline, India | `5.14 km` | 15 | `1:27.249` | 1.1 km DRS straight, Turn 1 hairpin, coastal esses |
| **Tokyo Wangan Night GP** | Tokyo Bay, Japan | `4.18 km` | 16 | `1:14.205` | Floodlit night skyline, tight 90° harbor corners & chicanes |
| **Monza Autodromo GP** | Monza & Alps, Italy | `5.79 km` | 11 | `1:20.901` | High-speed straights, alpine backdrops, heavy-braking chicanes |
| **Circuit de Monaco GP** | Monte Carlo, Monaco | `3.34 km` | 14 | `1:12.909` | Tight Riviera street barriers, low-speed hairpins, elevation drops |
| **Silverstone Parkland GP** | Northamptonshire, UK | `5.89 km` | 15 | `1:27.097` | High-G sweeping bends, parkland borders, long fast sections |
| **Yas Desert Speedring** | Abu Dhabi, UAE | `5.28 km` | 16 | `1:25.637` | Long desert straights, North Hairpin, marina hotel complex |

### 3. Formula Fleet (`17` Cars), Upgrades & Economy (`src/data/cars.ts`)
Inspect and orbit **17 Formula & prototype chassis** in the 3D Showroom **Garage**, unlock new cars using race winnings (`Rs 100,000` starting budget), and install up to **12 upgrade stages** per car (`Power Unit ECU`, `Aero Wing Package`, `Titanium Suspension`, `Carbon-Ceramic Brakes`, with full refund support):

| Car | Team | Chassis | Unlock Price |
| --- | --- | --- | --- |
| **Apex V10-R** | Apex India Factory | `AV-26 EVO` | Starter (Owned) |
| **Monaco GP-07** | Monte Carlo Works Aero | `MC-07 AERO` | `Rs 85,000` |
| **Verdant BRG-10** | Verdant Albion GP | `VB-10 EMERALD` | `Rs 115,000` |
| **Tokyo Akagi RS-9** | Akagi Velocity Tokyo | `TA-09 LOW-DRAG` | `Rs 145,000` |
| **Mirage Sahara SR-18** | Saffron Mirage F1 | `MS-18 DESERT` | `Rs 185,000` |
| **Deccan Volt EF-1** | Deccan Motorsport Lab | `DV-22 TORQUE` | `Rs 220,000` |
| **Cryo Volt Z-31** | Nordic Cryo Works | `CZ-31 FLUX` | `Rs 275,000` |
| **Scuderia Monza X1** | Scuderia Milano Italy | `SM-14 CORSA` | `Rs 320,000` |
| **Fujin Apex K-64** | Kyoto Fujin Racing | `FK-64 SCREAMER` | `Rs 385,000` |
| **Riviera Trident F1** | Monaco Trident Works | `RT-55 MARINE` | `Rs 440,000` |
| **Corsaro Veloce B-24** | Bologna Corsaro Reparto | `CB-24 MONZA` | `Rs 515,000` |
| **Silverstone Arrow 44** | Albion Engineering UK | `SA-44 LIGHT` | `Rs 580,000` |
| **Suzuka Apex Carbon** | Tokyo Shinkansen Lab | `SZ-88 CARBON` | `Rs 760,000` |
| **Nocturne Styx-77** | Yas Nocturne Lab | `NS-77 AMETHYST` | `Rs 880,000` |
| **Diablo X-99 Prototype** | Scuderia Skunkworks Italy | `X-99 DIABLO` | `Rs 1,000,000` |
| **Hades Underworld GT** | Chthonic Works Motorsport | `HD-01 STYX` | `Rs 1,350,000` |
| **Scorpian NR20** | Solaris Racing | `SA-27 CRANE` | `Rs 5,000,000` |

### 4. Physics, Handling & AI Difficulty
- **Vehicle Dynamics (`src/engine/carPhysics.ts`)**: Pacejka-lite lateral/longitudinal tyre forces, load transfer, aero downforce & drag, DRS/slipstream boost, wet-surface & puddle aquaplaning grip scaling, `Beginner` / `Normal` / `Pro` handling presets, `Automatic` / `Manual` gearbox, ABS toggle, front brake-bias slider, and steering sensitivity tuning.
- **Curvature-Based AI & Difficulty**:
  - **Rookie** (`80%` base pace, `1.0x` Rs payout)
  - **Pro** (`90%` base pace, `1.25x` Rs payout)
  - **Ace** (`95%` base pace, `1.6x` Rs payout)
  - **Extreme** (`99%` base pace, `2.1x` Rs payout, `Diablo X-99 Prototype` rival)

### 5. Procedural Audio & Graphics Presets
- **Web Audio Synth Engine (`src/audio/soundEngine.ts`)**: 7 car audio profiles (`v6-hybrid`, `v6-high-downforce`, `v10-screamer`, `electric-formula`, `twin-exhaust-gt`, `hyper-v12`, `aurora-turbine`), nearby rival hum, tyre squeal, wind rush, kerb rumble, stadium crowd audio, pit wheel guns, UI navigation ticks/whooshes, and story/podium music.
- **Graphics Presets**: `Low` (1.0x scale, shadows off), `Medium` (sky IBL reflections, 1024px shadows), `High` (HDRI skies, metallic flake clearcoat, PBR textures, emissive maps, soft smoke sprites, bloom & speed motion blur), and `Ultra` (Monza CC0 Poly Haven HDRI/scenery, ambientCG KTX2 PBR + POM surfaces, cascaded shadows, GTAO, half-res god rays & heat haze; see [CREDITS.md](./CREDITS.md)).

---

## Controls

### Keyboard
| Action | Keys |
| --- | --- |
| Throttle | `W` / `↑` |
| Brake & Reverse | `S` / `↓` |
| Steer Left / Right | `A` / `D` or `←` / `→` |
| Manual Shift Up / Down | `E` / `Q` |
| DRS Boost | `Space` |
| Enter Pit Box *(Real Race)* | `B` (`1` / `2` / `3` while pitting to swap compounds) |
| Switch Camera | `C` |
| Reset to Track | `R` |
| Pause / Resume | `Esc` / `P` |

### Controller (Xbox / PlayStation / Standard Gamepad)
| Action | Input |
| --- | --- |
| Throttle | `RT` / `R2` (analog) or `A` / `Cross` |
| Brake & Reverse | `LT` / `L2` (analog) or `X` / `Square` |
| Steer | `Left Stick` or `D-Pad ◀ / ▶` |
| DRS Boost | `B` / `Circle` or `RB` / `R1` |
| Enter Pit Box | `LB` / `L1` (`D-Pad` picks Soft/Medium/Hard while pitting) |
| Switch Camera | `Y` / `Triangle` |
| Reset to Track | `Back` / `Share` |
| Pause & Menu Navigation | `Start` · `D-Pad / Stick` + `A` (select) / `B` (back) |

### Mobile Browser Touch Controls
Touch controls enable automatically on touch devices (configurable in **Settings**: `Auto`, `On`, `Off`) with selectable `Buttons`, `Slide`, or `Tilt` steering, `S`/`M`/`L` sizing, opacity slider, left-handed layout flip, and haptics.

---

## Tech Stack & Project Structure

- **Frontend**: React `19.0`, TypeScript `5.7`, Tailwind CSS `v4`, Lucide Icons
- **3D Engine**: Three.js `0.172` (PBR/KTX2 materials, CSM shadows, EffectComposer post-processing, instanced scenery/crowds, lofted Formula chassis)
- **Bundler**: Vite `6.1`

```text
public/
├── assets/                   # CC0 Ultra PBR/KTX2 textures, Basis transcoder & Monza models
└── manifest.webmanifest      # Web app manifest

src/
├── audio/
│   └── soundEngine.ts        # Procedural engines, SFX, UI ticks, crowd & story music
├── components/
│   ├── menu/                 # DriverNameModal, HomeMenu, PlayView, StoryView, GarageView,
│   │                         # TrackSelectionView, TrackPreviewSvg, SettingsView, TopBar
│   ├── race/                 # RaceHUD, MobileControls
│   ├── story/                # HelmetBadgeSvg, StoryCutsceneModal, StoryPortrait
│   ├── three/                # ShowroomScene (3D garage/showroom), RaceScene (race loop)
│   └── ui/                   # Design tokens & shared kit (Button, Tile, Badge, Tabs, Bar, ...)
├── data/                     # cars.ts, characters.ts, monzaOsmWorld.ts, story.ts, tracks.ts, trials.ts
├── engine/                   # carBuilder.ts, carPhysics.ts, meshBatcher.ts, monzaComplex.ts,
│                             # proceduralTextures.ts, smokeParticles.ts, trackBuilder.ts,
│                             # trackEnvironment.ts, ultraAssets.ts, worldSurroundings.ts
├── hooks/
│   └── useGameConfig.ts      # Persistent localStorage state (settings, garage, story, records)
├── input/
│   └── gamepad.ts            # Analog Gamepad API reader, dual-rumble & menu navigation
├── types/
│   └── game.ts               # Core TypeScript interfaces
└── utils/                    # device.ts, formatTime.ts
```

---

## Getting Started

```bash
# Install dependencies
npm install

# Start development server
npm run dev

# Type-check cleanly
npx tsc --noEmit

# Build production bundle
npm run build

# Preview production build locally
npm run preview
```

To test on a phone over your local Wi-Fi network:

```bash
npm run dev -- --host
```

Then open the displayed Network URL (`http://<your-local-ip>:5173`) in Safari or Chrome on your mobile device.
