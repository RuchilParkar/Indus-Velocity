# Indus Velocity — 3D Formula Racing

Indus Velocity is a browser-based 3D Formula racing game built with **React**, **TypeScript**, **Three.js**, **Tailwind CSS**, and a procedural **Web Audio API** sound engine. It runs across **desktop keyboards**, **Xbox/PlayStation controllers (Web Gamepad API)**, and **mobile touch browsers** (portrait and landscape).

---

## Features

### 1. Racing Modes & World Story Campaign
- **Quick & Custom Race**: Choose any unlocked car, circuit, time of day (`Morning`, `Afternoon`, `Evening`), lap count (`1`, `3`, `5`, `10`), grid size (`2`–`8` cars), race category, and AI difficulty.
- **Story Mode (5-Chapter Career)**:
  1. **Chapter 01 — Rookie Shakedown** (*Buddh International Coast GP, India*): 2 Laps · Rookie · Finish P2 or better · `+Rs 45,000` bonus
  2. **Chapter 02 — Midnight in Tokyo** (*Tokyo Wangan Night GP, Japan*): 3 Laps · Pro · Evening · Finish P3 or better · `+Rs 75,000` bonus
  3. **Chapter 03 — Monza Slipstream** (*Monza Autodromo GP, Italy*): 4 Laps · Pro · Real Race · Finish P2 or better · `+Rs 120,000` bonus
  4. **Chapter 04 — Harbor Wall & Grit** (*Circuit de Monaco GP, Monaco*): 4 Laps · Ace · Real Race (Soft tyres) · Win P1 · `+Rs 200,000` bonus
  5. **Chapter 05 — The Diablo Showdown** (*Yas Desert Speedring, Abu Dhabi*): 5 Laps · Extreme · vs `#99 X-99 DIABLO` · Win P1 · `+Rs 450,000` bonus
- **Real Race Pit Strategy**: Adds live fuel burn, compound-dependent tyre grip/wear (`Soft`, `Medium`, `Hard`), and **7 trackside pit stations** with crew mechanics, wheel-gun sound effects, and compound switching during stops.
- **Podium Scoreboard & Driver Profile**: Prompts for your driver name on first launch, saves it locally on your device, tracks standings cleanly from grid launch to chequered flag, and celebrates top-3 finishes with a podium banner, Rs payout summary, and classification table.

### 2. Six True-to-Scale International Circuits
Each spline is scaled in 3D meters directly to its listed `lengthKm` (`3.34 km` to `5.89 km`) with smoothed multi-pass elevation transitions, braking distance boards (`150m` / `100m` / `50m`), Tecpro barriers, floodlights, grandstands, and perimeter crowds:

| Circuit | Location | Length | Corners | Characteristics |
| --- | --- | --- | --- | --- |
| **Buddh International Coast GP** | Mumbai Coastline, India | `5.14 km` | 15 | 1.1 km DRS straight, Turn 1 hairpin, technical coastal esses |
| **Tokyo Wangan Night GP** | Tokyo Bay, Japan | `4.18 km` | 16 | Floodlit skyscrapers, tight 90° harbor hairpins & chicanes |
| **Monza Autodromo GP** | Monza & Alps, Italy | `5.79 km` | 13 | High-speed straights, alpine crests, heavy braking chicanes |
| **Circuit de Monaco GP** | Monte Carlo, Monaco | `3.34 km` | 14 | Tight cliffside Riviera walls, slow hairpins, rapid elevation shifts |
| **Silverstone Parkland GP** | Northamptonshire, UK | `5.89 km` | 15 | High-G sweeping bends, off-camber chicanes, narrow hairpins |
| **Yas Desert Speedring** | Abu Dhabi, UAE | `5.28 km` | 16 | Fast desert straights, North Hairpin, and marina hotel complex |

### 3. Formula Fleet, Garage & `Rs` Economy
Inspect and orbit all 9 3D Formula cars in a bright white studio **Garage**, unlock new chassis with race winnings (`Rs 100,000` starting budget), and install up to **12 upgrade stages** per car (`Power Unit ECU`, `Aero Wing Package`, `Titanium Suspension`, `Carbon-Ceramic Brakes` at `[18,000 / 38,000 / 68,000] Rs`, with full refund support):

| Car | Team | Chassis | Unlock Price |
| --- | --- | --- | --- |
| **Apex V10-R** | Apex India Factory | `AV-26 EVO` | Starter (Owned) |
| **Monaco GP-07** | Monte Carlo Works Aero | `MC-07 AERO` | `Rs 85,000` |
| **Tokyo Akagi RS-9** | Akagi Velocity Tokyo | `TA-09 LOW-DRAG` | `Rs 145,000` |
| **Deccan Volt EF-1** | Deccan Motorsport Lab | `DV-22 TORQUE` | `Rs 220,000` |
| **Scuderia Monza X1** | Scuderia Milano Italy | `SM-14 CORSA` | `Rs 320,000` |
| **Riviera Trident F1** | Monaco Trident Works | `RT-55 MARINE` | `Rs 440,000` |
| **Silverstone Arrow 44** | Albion Engineering UK | `SA-44 LIGHT` | `Rs 580,000` |
| **Suzuka Apex Carbon** | Tokyo Shinkansen Lab | `SZ-88 CARBON` | `Rs 760,000` |
| **Diablo X-99 Prototype** | Scuderia Skunkworks Italy | `X-99 DIABLO` | `Rs 1,000,000` |

### 4. AI Difficulty Levels
- **Rookie** (`74% pace`, `1.0x` Rs multiplier)
- **Pro** (`86% pace`, `1.25x` Rs multiplier)
- **Ace** (`96% pace`, `1.6x` Rs multiplier)
- **Extreme** (`104% pace`, faster corner carry/turn-in, `2.1x` Rs multiplier, `#99 X-99 DIABLO` P1 rival)

### 5. Procedural Sound & Graphics Scaling
- **Web Audio Synth Engine** (`src/audio/soundEngine.ts`): 6 distinct car sound profiles (`v6-hybrid`, `v6-high-downforce`, `v10-screamer`, `electric-formula`, `twin-exhaust-gt`, `hyper-v12`), nearby rival Doppler pass-by hum, dynamic stadium crowd roar, gear shifts, starting beeps, wheel guns, and podium fanfare.
- **Graphics Presets**: `Low` (1.0x scale, shadows off for integrated/mobile GPUs), `Medium` (antialiased balanced scale), and `High` (dynamic directional shadow tracking).

---

## Controls

### Keyboard
| Action | Keys |
| --- | --- |
| Throttle | `W` / `↑` |
| Brake & Reverse | `S` / `↓` |
| Steer Left / Right | `A` / `D` or `←` / `→` |
| DRS Boost | `Space` |
| Enter Pit Box *(Real Race)* | `B` (or `1` / `2` / `3` while pitting to swap compounds) |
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
Touch controls enable automatically on touch devices (configurable in **Settings → Mobile touch controls**: `Auto`, `On`, `Off`):
- **Bottom-Left**: Multi-touch `◀` / `▶` steering pads
- **Bottom-Right**: `GAS`, `BRAKE`, `DRS`, and contextual `PIT NOW` button
- **Top-Right**: Dedicated `Reset`, `Camera`, `Pause`, and `Menu` icons
- **Garage**: Swipe horizontal car list above the open 3D car viewport, drag with one finger to orbit the car

---

## Tech Stack & Project Structure

- **Frontend**: React 19, TypeScript 5.7, Tailwind CSS v4, Lucide Icons
- **3D Engine**: Three.js (`CatmullRomCurve3`, instanced grandstands/crowds/trees/barriers, procedural canvas textures, lofted F1 & hyper-prototype chassis)
- **Bundler**: Vite 6

```text
src/
├── audio/
│   └── soundEngine.ts          # Procedural F1 engines, rival hum, crowd roar & SFX
├── components/
│   ├── menu/                   # DriverNameModal, HomeMenu, PlayView, StoryView,
│   │                           # GarageView, TrackSelectionView, TrackPreviewSvg,
│   │                           # SettingsView, TopBar
│   ├── race/                   # RaceHUD, MobileControls
│   └── three/                  # ShowroomScene (white studio Garage), RaceScene (3D race)
├── data/
│   ├── cars.ts                 # 9 Formula cars, tyre compounds, Rs costs & upgrades
│   ├── story.ts                # 5-chapter Story Mode campaign
│   └── tracks.ts               # 6 global circuits with elevation waypoints
├── engine/
│   ├── carBuilder.ts           # Standard F1 rig + X-99 Diablo stealth hyper-prototype
│   └── trackBuilder.ts         # True-scale road/kerbs, pit stations, crowds & biomes
├── hooks/
│   └── useGameConfig.ts        # Persistent localStorage state for profile, cars, story, settings
├── input/
│   └── gamepad.ts              # Analog Gamepad API reader, dual-rumble & menu navigation
├── types/
│   └── game.ts                 # Core TypeScript interfaces
└── utils/
    └── formatTime.ts           # Lap/race timestamp formatter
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
