import React, { useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Check,
  Compass,
  Gamepad2,
  Keyboard,
  Maximize2,
  Minimize2,
  Monitor,
  Music,
  RotateCcw,
  Smartphone,
  User,
  Volume2,
} from 'lucide-react';
import {
  CameraMode,
  GameSettings,
  GraphicsQuality,
  TouchControlSize,
  TouchControlsMode,
  TouchSteeringMode,
} from '../../types/game';
import { soundEngine } from '../../audio/soundEngine';
import { runTimingSelfTest, TimingSelfTestResult } from '../../engine/timingSelfTest';
import { runWeatherSelfTest, WeatherSelfTestReport } from '../../engine/weatherSelfTest';
import { useConnectedGamepad } from '../../input/gamepad';
import {
  canUseFullscreenApi,
  detectPrimaryTouchDevice,
  isDocumentFullscreen,
  isIosSafariBrowser,
  toggleFullscreenSafe,
} from '../../utils/device';

interface SettingsViewProps {
  driverName: string;
  settings: GameSettings;
  isCompact?: boolean;
  onBack?: () => void;
  onSetDriverName: (name: string) => void;
  onUpdateSettings: (patch: Partial<GameSettings>) => void;
  onResetSettings: () => void;
}

const GRAPHICS_OPTIONS: Array<{ id: GraphicsQuality; desc: string }> = [
  { id: 'Low', desc: '1.0x render scale, shadows off for integrated/mobile GPUs' },
  { id: 'Medium', desc: 'Sky IBL reflections, 1024px shadows, tuned for 60 FPS' },
  { id: 'High', desc: 'HDRI lighting, PBR asphalt/kerbs, bloom & speed motion blur' },
  { id: 'Ultra', desc: 'HDRI skies & IBL, cascaded shadows, GTAO, bloom & motion blur (Monza)' },
];

const CAMERA_MODES: Array<{ id: CameraMode; desc: string }> = [
  { id: 'Chase', desc: 'Rear pursuit angle' },
  { id: 'Cockpit', desc: 'Driver eye-line over halo' },
  { id: 'TV Pod', desc: 'Overhead airbox cam' },
  { id: 'Far Chase', desc: 'Wide pack view' },
];

const KEYBOARD_CONTROLS = [
  { action: 'Throttle', keys: 'W / ↑' },
  { action: 'Brake and reverse', keys: 'S / ↓' },
  { action: 'Steer left / right', keys: 'A / D or ← / →' },
  { action: 'Manual shift up / down', keys: 'E / Q' },
  { action: 'DRS boost', keys: 'Space' },
  { action: 'Enter pit box (Real Race)', keys: 'B' },
  { action: 'Driver view / Cycle cam', keys: '1 / C' },
  { action: 'Look left / right / back', keys: 'J / L / V' },
  { action: 'Reset to track', keys: 'R' },
  { action: 'Pause race', keys: 'Esc / P' },
];

const GAMEPAD_CONTROLS = [
  { action: 'Throttle', keys: 'RT / R2 or A / Cross' },
  { action: 'Brake and reverse', keys: 'LT / L2 or X / Square' },
  { action: 'Steer left / right', keys: 'Left Stick or D-Pad ◀ / ▶' },
  { action: 'DRS boost', keys: 'B / Circle or RB / R1' },
  { action: 'Enter pit box (Real Race)', keys: 'LB / L1' },
  { action: 'Switch camera', keys: 'Y / Triangle' },
  { action: 'Look left / right / back', keys: 'Right Stick / R3' },
  { action: 'Reset to track', keys: 'Back / Share' },
  { action: 'Pause & menus', keys: 'Start · D-Pad + A / B' },
];

const TOUCH_CONTROLS = [
  { action: 'Throttle', keys: 'Hold GAS pedal (Bottom Right)' },
  { action: 'Brake and reverse', keys: 'Hold BRAKE pedal beside Gas' },
  { action: 'Steer (Buttons / Slide / Tilt)', keys: 'Left thumb zone or device tilt' },
  { action: 'DRS boost', keys: 'Hold round DRS above pedals' },
  { action: 'Enter pit box (Real Race)', keys: 'Tap pulsing PIT button above DRS' },
  { action: 'Switch cam / Look back', keys: 'CAM / REAR buttons above pedals' },
  { action: 'Reset car / Fullscreen', keys: 'Inside Pause menu (top-right)' },
];

const TOUCH_MODES: Array<{ id: TouchControlsMode; label: string }> = [
  { id: 'Auto', label: 'Auto (touch)' },
  { id: 'On', label: 'Always On' },
  { id: 'Off', label: 'Off' },
];

const STEERING_MODES: Array<{ id: TouchSteeringMode; label: string }> = [
  { id: 'Buttons', label: 'Buttons' },
  { id: 'Slide', label: 'Slide' },
  { id: 'Tilt', label: 'Tilt' },
];

const CONTROL_SIZES: TouchControlSize[] = ['S', 'M', 'L'];

const BRUTAL_PANEL =
  'bg-[#11131a] border-[3px] border-[#f2efe9]/25 shadow-[5px_5px_0_#000000]';
const BRUTAL_BTN_ACTIVE =
  'bg-[#ffe600] text-[#0b0c10] border-[3px] border-[#0b0c10] shadow-[3px_3px_0_#ff1f1f] font-bold';
const BRUTAL_BTN_IDLE =
  'bg-[#0b0c10] text-[#c4c9d4] border-2 border-white/20 hover:border-[#ffe600] hover:text-[#f2efe9]';

export const SettingsView: React.FC<SettingsViewProps> = ({
  driverName,
  settings,
  isCompact = false,
  onBack,
  onSetDriverName,
  onUpdateSettings,
  onResetSettings,
}) => {
  const gamepad = useConnectedGamepad();
  const isTouchPrimary = detectPrimaryTouchDevice();
  const canFs = canUseFullscreenApi();
  const showIosFsHint = isIosSafariBrowser() && !canFs;
  const [isFullscreen, setIsFullscreen] = useState(() => isDocumentFullscreen());
  const [controlTab, setControlTab] = useState<'keyboard' | 'controller' | 'touch'>(() =>
    gamepad.connected ? 'controller' : isTouchPrimary ? 'touch' : 'keyboard'
  );
  const [nameDraft, setNameDraft] = useState(driverName);
  const [savedNotice, setSavedNotice] = useState(false);
  const [timingTestResult, setTimingTestResult] = useState<TimingSelfTestResult | null>(null);
  const [weatherTestResult, setWeatherTestResult] = useState<WeatherSelfTestReport | null>(null);
  const activeControls =
    controlTab === 'controller'
      ? GAMEPAD_CONTROLS
      : controlTab === 'touch'
        ? TOUCH_CONTROLS
        : KEYBOARD_CONTROLS;

  const handleSaveName = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = nameDraft.trim();
    if (!cleaned) return;
    soundEngine.playClick();
    onSetDriverName(cleaned);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1800);
  };

  return (
    <div
      data-testid={isCompact ? 'settings-mobile-layout' : 'settings-desktop-layout'}
      className="relative z-10 flex-1 min-h-0 flex flex-col overflow-hidden"
    >
      <div
        className={`flex-1 min-h-0 scroll-panel custom-scroll ${
          isCompact ? 'px-3 py-3' : 'px-6 md:px-8 py-6'
        }`}
      >
        <div className="max-w-7xl mx-auto space-y-5">
          {/* Brutalist Poster Header */}
          <div className="flex flex-wrap items-end justify-between gap-4 border-b-[4px] border-[#ffe600] pb-3">
            <div>
              <span className="inline-block px-2.5 py-0.5 bg-[#ff1f1f] text-[#f2efe9] font-mono-tech text-[11px] font-bold uppercase tracking-widest mb-1">
                RACE CONTROL // CONFIG
              </span>
              <h1 className="font-poster font-black uppercase text-5xl sm:text-7xl leading-[0.85] tracking-tight text-[#f2efe9]">
                SETTINGS
              </h1>
            </div>
            <div className="flex items-center gap-3">
              <span className="px-2.5 py-1 bg-[#11131a] border-2 border-white/20 font-mono-tech text-[11px] uppercase text-[#c4c9d4]">
                AUTO-SAVED
              </span>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  onResetSettings();
                }}
                className="flex items-center gap-1.5 h-9 px-3.5 bg-[#0b0c10] hover:bg-[#ff1f1f] border-[3px] border-[#f2efe9] text-xs font-body font-bold uppercase text-[#f2efe9] shadow-[3px_3px_0_#000] cursor-pointer transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" strokeWidth={2} />
                <span>Reset defaults</span>
              </button>
            </div>
          </div>

          <div
            className={`grid grid-cols-1 lg:grid-cols-12 items-start ${
              isCompact ? 'gap-4' : 'gap-6'
            }`}
          >
            <div className="lg:col-span-7 space-y-5">
              {/* Driver Profile */}
              <form
                onSubmit={handleSaveName}
                className={`${BRUTAL_PANEL} p-5 border-l-[6px] border-l-[#ff1f1f]`}
              >
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2.5">
                    <User className="w-4 h-4 text-[#ffe600]" strokeWidth={2} />
                    <h2 className="font-poster text-2xl font-black uppercase tracking-wide text-[#f2efe9]">
                      Indus Velocity · Driver Profile
                    </h2>
                  </div>
                  <span className="font-mono-tech text-[11px] uppercase text-[#8e95a3]">
                    Local Save
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    id="driver-name-input"
                    name="driverName"
                    type="text"
                    maxLength={18}
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    aria-label="Driver name"
                    className="flex-1 h-10 px-3 bg-[#0b0c10] border-2 border-white/25 focus:border-[#ffe600] font-mono-tech text-sm text-[#f2efe9] outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!nameDraft.trim()}
                    className="h-10 px-5 bg-[#ff1f1f] hover:bg-[#ffe600] hover:text-[#0b0c10] disabled:bg-[#1a1d26] disabled:text-[#6e7685] border-[3px] border-[#0b0c10] shadow-[3px_3px_0_#000] text-[#f2efe9] text-xs font-body font-bold uppercase flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    {savedNotice && <Check className="w-3.5 h-3.5" strokeWidth={2.2} />}
                    <span>{savedNotice ? 'Saved' : 'Save name'}</span>
                  </button>
                </div>
              </form>

              {/* Graphics Quality */}
              <div className={`${BRUTAL_PANEL} p-5`}>
                <div className="flex items-center gap-2.5 mb-4">
                  <Monitor className="w-4 h-4 text-[#ffe600]" strokeWidth={2} />
                  <h2 className="font-poster text-2xl font-black uppercase tracking-wide text-[#f2efe9]">
                    Graphics Quality
                  </h2>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {GRAPHICS_OPTIONS.map((opt) => {
                    const active = settings.graphicsQuality === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          soundEngine.playClick();
                          onUpdateSettings({ graphicsQuality: opt.id });
                        }}
                        className={`p-3 text-left transition-colors cursor-pointer ${
                          active ? BRUTAL_BTN_ACTIVE : BRUTAL_BTN_IDLE
                        }`}
                      >
                        <div className="font-poster text-xl uppercase leading-none">{opt.id}</div>
                        <p
                          className={`text-[11px] mt-1.5 leading-snug ${
                            active ? 'text-[#0b0c10]/85 font-medium' : 'text-[#8e95a3]'
                          }`}
                        >
                          {opt.desc}
                        </p>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-4 pt-3 border-t-2 border-white/10 flex flex-wrap items-center justify-between gap-3">
                  <label className="flex items-center gap-2.5 text-xs font-body font-semibold text-[#f2efe9] cursor-pointer">
                    <input
                      type="checkbox"
                      data-testid="smooth-performance-toggle"
                      checked={settings.smoothPerformance !== false}
                      onChange={(e) => onUpdateSettings({ smoothPerformance: e.target.checked })}
                      className="accent-[#ffe600] w-4 h-4 cursor-pointer"
                    />
                    <span>Smooth performance (dynamic resolution scaling)</span>
                  </label>

                  <span className="font-mono-tech text-[11px] uppercase text-[#8e95a3]">
                    {settings.smoothPerformance !== false ? 'AUTO 60 FPS' : 'NATIVE RES'}
                  </span>
                </div>

                <div className="mt-3 pt-3 border-t-2 border-white/10 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-body font-bold uppercase text-[#f2efe9]">
                      Camera shake
                    </div>
                    <div className="text-[11px] text-[#8e95a3]">
                      Speed vibration and kerb bump feedback
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      data-testid="camera-shake-toggle"
                      onClick={() => {
                        soundEngine.playClick();
                        onUpdateSettings({ cameraShake: settings.cameraShake === false });
                      }}
                      className={`px-4 py-1.5 text-xs uppercase cursor-pointer transition-colors ${
                        settings.cameraShake !== false ? BRUTAL_BTN_ACTIVE : BRUTAL_BTN_IDLE
                      }`}
                    >
                      {settings.cameraShake !== false ? 'On' : 'Off'}
                    </button>
                  </div>
                </div>

                {/* Weather Quality */}
                <div className="mt-3 pt-3 border-t-2 border-white/10 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-body font-bold uppercase text-[#f2efe9]">
                      Weather quality
                    </div>
                    <div className="text-[11px] text-[#8e95a3]">
                      Rain streaks, spray density &amp; wet mirror resolution
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {(['Off', 'Low', 'High'] as const).map((wq) => {
                      const active = (settings.weatherQuality ?? 'High') === wq;
                      return (
                        <button
                          key={wq}
                          type="button"
                          data-testid={`weather-quality-${wq.toLowerCase()}`}
                          onClick={() => {
                            soundEngine.playClick();
                            onUpdateSettings({ weatherQuality: wq });
                          }}
                          className={`px-3 py-1.5 text-xs uppercase cursor-pointer transition-colors ${
                            active ? BRUTAL_BTN_ACTIVE : BRUTAL_BTN_IDLE
                          }`}
                        >
                          {wq}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {(import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV && (
                  <div className="mt-3 pt-3 border-t-2 border-white/10 space-y-2">
                    <button
                      type="button"
                      onClick={() => setTimingTestResult(runTimingSelfTest())}
                      className="px-3 py-1.5 bg-[#0b0c10] hover:bg-[#ffe600] hover:text-[#0b0c10] border-2 border-cyan-400 text-xs font-mono-tech font-bold uppercase text-cyan-300 cursor-pointer transition-colors"
                    >
                      Run 30/60/144 FPS Timing Self-Test
                    </button>
                    <button
                      type="button"
                      onClick={() => setWeatherTestResult(runWeatherSelfTest())}
                      className="ml-2 px-3 py-1.5 bg-[#0b0c10] hover:bg-[#ffe600] hover:text-[#0b0c10] border-2 border-emerald-400 text-xs font-mono-tech font-bold uppercase text-emerald-300 cursor-pointer transition-colors"
                    >
                      Run 3-Lap All-Weather Self-Test
                    </button>
                    {weatherTestResult && (
                      <div className="text-[11px] font-mono-tech text-[#f2efe9] bg-[#0b0c10] p-2 border-2 border-white/15">
                        <span
                          className={
                            weatherTestResult.passed ? 'text-emerald-400 font-bold' : 'text-red-400 font-bold'
                          }
                        >
                          {weatherTestResult.passed ? 'PASS' : 'FAIL'}
                        </span>{' '}
                        · {weatherTestResult.results.length} weather states × 3 laps verified (0 NaNs)
                      </div>
                    )}
                    {timingTestResult && (
                      <div className="text-[11px] font-mono-tech text-[#f2efe9] bg-[#0b0c10] p-2 border-2 border-white/15">
                        <span
                          className={
                            timingTestResult.passed ? 'text-emerald-400 font-bold' : 'text-red-400 font-bold'
                          }
                        >
                          {timingTestResult.passed ? 'PASS' : 'FAIL'}
                        </span>{' '}
                        · Max diff across 30/60/144 FPS: {timingTestResult.maxDiffMs.toFixed(3)} ms
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Audio Mix */}
              <div className={`${BRUTAL_PANEL} p-5 space-y-4`}>
                <div className="flex items-center gap-2.5">
                  <Volume2 className="w-4 h-4 text-[#ffe600]" strokeWidth={2} />
                  <h2 className="font-poster text-2xl font-black uppercase tracking-wide text-[#f2efe9]">
                    Audio Mix
                  </h2>
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs mb-2">
                    <span className="text-[#c4c9d4] font-semibold flex items-center gap-2">
                      <Volume2 className="w-3.5 h-3.5 text-[#8e95a3]" strokeWidth={1.8} />
                      Sound effects &amp; engine
                    </span>
                    <span className="font-mono-tech font-bold text-[#ffe600]">
                      {settings.soundVolume}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={settings.soundVolume}
                    onChange={(e) => onUpdateSettings({ soundVolume: Number(e.target.value) })}
                    className="racing-slider w-full"
                    aria-label="Sound effects volume"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs mb-2">
                    <span className="text-[#c4c9d4] font-semibold flex items-center gap-2">
                      <Music className="w-3.5 h-3.5 text-[#8e95a3]" strokeWidth={1.8} />
                      Menu music volume
                    </span>
                    <span className="font-mono-tech font-bold text-[#ffe600]">
                      {settings.musicVolume}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={settings.musicVolume}
                    onChange={(e) => onUpdateSettings({ musicVolume: Number(e.target.value) })}
                    className="racing-slider w-full"
                    aria-label="Menu music volume"
                  />
                </div>
              </div>

              {/* Camera & Gameplay */}
              <div className={`${BRUTAL_PANEL} p-5 space-y-4`}>
                <div className="flex items-center gap-2.5">
                  <Camera className="w-4 h-4 text-[#ffe600]" strokeWidth={2} />
                  <h2 className="font-poster text-2xl font-black uppercase tracking-wide text-[#f2efe9]">
                    Camera, HUD &amp; Gameplay
                  </h2>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {CAMERA_MODES.map((cam) => {
                    const active = settings.cameraMode === cam.id;
                    return (
                      <button
                        key={cam.id}
                        type="button"
                        onClick={() => {
                          soundEngine.playClick();
                          onUpdateSettings({ cameraMode: cam.id });
                        }}
                        className={`p-3 text-left transition-colors cursor-pointer ${
                          active ? BRUTAL_BTN_ACTIVE : BRUTAL_BTN_IDLE
                        }`}
                      >
                        <div className="font-poster text-lg uppercase leading-none">
                          {cam.id === 'Cockpit' ? 'Driver View' : cam.id}
                        </div>
                        <div
                          className={`text-[11px] mt-1 ${
                            active ? 'text-[#0b0c10]/80 font-medium' : 'text-[#8e95a3]'
                          }`}
                        >
                          {cam.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
                  <div className="bg-[#0b0c10] border-2 border-white/15 p-3 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold uppercase text-[#f2efe9]">Driver FOV</span>
                      <span className="font-mono-tech font-bold text-[#ffe600]">
                        {settings.cockpitFov ?? 100}°
                      </span>
                    </div>
                    <input
                      type="range"
                      min={80}
                      max={120}
                      step={1}
                      value={settings.cockpitFov ?? 100}
                      onChange={(e) => onUpdateSettings({ cockpitFov: Number(e.target.value) })}
                      className="w-full accent-[#ffe600] cursor-pointer"
                      aria-label="Driver view FOV"
                    />
                  </div>

                  <div className="bg-[#0b0c10] border-2 border-white/15 p-3 space-y-2">
                    <div className="text-xs font-bold uppercase text-[#f2efe9]">Head motion</div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['Off', 'Low', 'Normal'] as const).map((hm) => (
                        <button
                          key={hm}
                          type="button"
                          onClick={() => {
                            soundEngine.playClick();
                            onUpdateSettings({ headMotion: hm });
                          }}
                          className={`py-1.5 text-xs uppercase cursor-pointer ${
                            (settings.headMotion ?? 'Normal') === hm
                              ? BRUTAL_BTN_ACTIVE
                              : BRUTAL_BTN_IDLE
                          }`}
                        >
                          {hm}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="bg-[#0b0c10] border-2 border-white/15 p-3 space-y-2">
                    <div className="text-xs font-bold uppercase text-[#f2efe9]">Cockpit HUD</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(['Minimal', 'Full'] as const).map((ch) => (
                        <button
                          key={ch}
                          type="button"
                          onClick={() => {
                            soundEngine.playClick();
                            onUpdateSettings({ cockpitHud: ch });
                          }}
                          className={`py-1.5 text-xs uppercase cursor-pointer ${
                            (settings.cockpitHud ?? 'Minimal') === ch
                              ? BRUTAL_BTN_ACTIVE
                              : BRUTAL_BTN_IDLE
                          }`}
                        >
                          {ch}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                  <div className="bg-[#0b0c10] border-2 border-white/15 p-3 space-y-2">
                    <div className="text-xs font-bold uppercase text-[#f2efe9]">
                      Speedometer dash style
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['Wrap-around', 'Compact', 'Minimal'] as const).map((ds) => (
                        <button
                          key={ds}
                          type="button"
                          onClick={() => {
                            soundEngine.playClick();
                            onUpdateSettings({ dashStyle: ds });
                          }}
                          className={`py-1.5 text-xs uppercase cursor-pointer ${
                            (settings.dashStyle ?? 'Wrap-around') === ds
                              ? BRUTAL_BTN_ACTIVE
                              : BRUTAL_BTN_IDLE
                          }`}
                        >
                          {ds}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="bg-[#0b0c10] border-2 border-white/15 p-3 space-y-2">
                    <div className="text-xs font-bold uppercase text-[#f2efe9]">Speed unit</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(['kmh', 'mph'] as const).map((unit) => (
                        <button
                          key={unit}
                          type="button"
                          onClick={() => {
                            soundEngine.playClick();
                            onUpdateSettings({ speedUnit: unit });
                          }}
                          className={`py-1.5 text-xs uppercase cursor-pointer ${
                            (settings.speedUnit ?? 'kmh') === unit
                              ? BRUTAL_BTN_ACTIVE
                              : BRUTAL_BTN_IDLE
                          }`}
                        >
                          {unit === 'kmh' ? 'KM/H' : 'MPH'}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="pt-2 flex flex-wrap gap-5">
                  <label className="flex items-center gap-2 text-xs font-semibold text-[#c4c9d4] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settings.showMinimap}
                      onChange={(e) => onUpdateSettings({ showMinimap: e.target.checked })}
                      className="accent-[#ffe600] w-4 h-4 cursor-pointer"
                    />
                    <span>Show track minimap</span>
                  </label>

                  <label className="flex items-center gap-2 text-xs font-semibold text-[#c4c9d4] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settings.showRacingLine}
                      onChange={(e) => onUpdateSettings({ showRacingLine: e.target.checked })}
                      className="accent-[#ffe600] w-4 h-4 cursor-pointer"
                    />
                    <span>Show racing line</span>
                  </label>

                  <label className="flex items-center gap-2 text-xs font-semibold text-[#c4c9d4] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(settings.skipStoryDialogue)}
                      onChange={(e) => onUpdateSettings({ skipStoryDialogue: e.target.checked })}
                      className="accent-[#ffe600] w-4 h-4 cursor-pointer"
                    />
                    <span>Skip story dialogue</span>
                  </label>

                  <label className="flex items-center gap-2 text-xs font-semibold text-[#c4c9d4] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settings.showHadesGhost !== false}
                      onChange={(e) => onUpdateSettings({ showHadesGhost: e.target.checked })}
                      className="accent-[#ffe600] w-4 h-4 cursor-pointer"
                    />
                    <span>Show Hades ghost (Trials)</span>
                  </label>
                </div>

                <div className="pt-2">
                  <div className="text-xs font-bold uppercase text-[#c4c9d4] mb-1.5">
                    Story race distance
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'Compact', desc: '3–5 laps · Fast paced' },
                        { id: 'Medium', desc: '10–18 laps · Strategy' },
                        { id: 'Full', desc: '30–55 laps · Script GP' },
                      ] as const
                    ).map((lenOpt) => {
                      const active = (settings.storyRaceLength ?? 'Compact') === lenOpt.id;
                      return (
                        <button
                          key={lenOpt.id}
                          type="button"
                          data-testid={`story-length-${lenOpt.id}`}
                          onClick={() => {
                            soundEngine.playClick();
                            onUpdateSettings({ storyRaceLength: lenOpt.id });
                          }}
                          className={`p-2.5 text-left transition-colors cursor-pointer ${
                            active ? BRUTAL_BTN_ACTIVE : BRUTAL_BTN_IDLE
                          }`}
                        >
                          <div className="font-poster text-lg uppercase leading-none">{lenOpt.id}</div>
                          <div
                            className={`text-[10px] mt-1 ${
                              active ? 'text-[#0b0c10]/80 font-medium' : 'text-[#8e95a3]'
                            }`}
                          >
                            {lenOpt.desc}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Handling, Assists & Transmission */}
                <div className="pt-3 border-t-2 border-white/10 space-y-3">
                  <div>
                    <div className="text-xs font-bold uppercase text-[#c4c9d4] mb-2">
                      Handling assist preset
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          { id: 'Beginner', desc: 'High TC & stability' },
                          { id: 'Normal', desc: 'Balanced traction' },
                          { id: 'Pro', desc: 'Raw Pacejka grip' },
                        ] as const
                      ).map((hp) => {
                        const active = (settings.handlingPreset ?? 'Normal') === hp.id;
                        return (
                          <button
                            key={hp.id}
                            type="button"
                            data-testid={`handling-preset-${hp.id}`}
                            onClick={() => {
                              soundEngine.playClick();
                              onUpdateSettings({ handlingPreset: hp.id });
                            }}
                            className={`p-2.5 text-left transition-colors cursor-pointer ${
                              active ? BRUTAL_BTN_ACTIVE : BRUTAL_BTN_IDLE
                            }`}
                          >
                            <div className="font-poster text-lg uppercase leading-none">{hp.id}</div>
                            <div
                              className={`text-[10px] mt-1 ${
                                active ? 'text-[#0b0c10]/80 font-medium' : 'text-[#8e95a3]'
                              }`}
                            >
                              {hp.desc}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                    <div>
                      <div className="text-xs font-bold uppercase text-[#c4c9d4] mb-1.5">Gearbox</div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(['Automatic', 'Manual'] as const).map((tm) => {
                          const active = (settings.transmissionMode ?? 'Automatic') === tm;
                          return (
                            <button
                              key={tm}
                              type="button"
                              onClick={() => {
                                soundEngine.playClick();
                                onUpdateSettings({ transmissionMode: tm });
                              }}
                              className={`h-9 px-2 text-xs uppercase transition-colors cursor-pointer ${
                                active ? BRUTAL_BTN_ACTIVE : BRUTAL_BTN_IDLE
                              }`}
                            >
                              {tm}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-4 pt-3 sm:pt-5">
                      <label className="flex items-center gap-2 text-xs font-semibold text-[#c4c9d4] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={settings.absEnabled !== false}
                          onChange={(e) => onUpdateSettings({ absEnabled: e.target.checked })}
                          className="accent-[#ffe600] w-4 h-4 cursor-pointer"
                        />
                        <span>ABS braking</span>
                      </label>

                      <label className="flex items-center gap-2 text-xs font-semibold text-[#c4c9d4] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={settings.cosmeticDamageEnabled !== false}
                          onChange={(e) =>
                            onUpdateSettings({ cosmeticDamageEnabled: e.target.checked })
                          }
                          className="accent-[#ffe600] w-4 h-4 cursor-pointer"
                        />
                        <span>Cosmetic sparks</span>
                      </label>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="font-bold uppercase text-[#c4c9d4]">
                        Steering sensitivity
                      </span>
                      <span className="font-mono-tech font-bold text-[#ffe600]">
                        {settings.steeringSensitivity ?? 100}%
                      </span>
                    </div>
                    <input
                      type="range"
                      data-testid="steering-sensitivity-slider"
                      min={50}
                      max={150}
                      step={5}
                      value={settings.steeringSensitivity ?? 100}
                      onChange={(e) =>
                        onUpdateSettings({ steeringSensitivity: Number(e.target.value) })
                      }
                      className="racing-slider w-full"
                      aria-label="Steering sensitivity"
                    />
                  </div>
                </div>

                {/* Touch Controls */}
                <div className="pt-3 border-t-2 border-white/10 space-y-4">
                  <div>
                    <div className="text-xs font-bold uppercase text-[#c4c9d4] mb-2 flex items-center gap-2">
                      <Smartphone className="w-3.5 h-3.5 text-[#ffe600]" strokeWidth={2} />
                      <span>Mobile touch controls</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {TOUCH_MODES.map((tm) => {
                        const active = (settings.touchControls ?? 'Auto') === tm.id;
                        return (
                          <button
                            key={tm.id}
                            type="button"
                            onClick={() => {
                              soundEngine.playClick();
                              onUpdateSettings({ touchControls: tm.id });
                            }}
                            className={`h-9 px-2 text-xs uppercase transition-colors cursor-pointer ${
                              active ? BRUTAL_BTN_ACTIVE : BRUTAL_BTN_IDLE
                            }`}
                          >
                            {tm.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <div className="text-xs font-bold uppercase text-[#c4c9d4] mb-2">
                        Steering mode
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {STEERING_MODES.map((sm) => {
                          const active = (settings.touchSteeringMode ?? 'Buttons') === sm.id;
                          return (
                            <button
                              key={sm.id}
                              type="button"
                              onClick={async () => {
                                soundEngine.playClick();
                                if (sm.id === 'Tilt') {
                                  try {
                                    const devOri = window.DeviceOrientationEvent as unknown as {
                                      requestPermission?: () => Promise<'granted' | 'denied'>;
                                    };
                                    if (typeof devOri?.requestPermission === 'function') {
                                      await devOri.requestPermission();
                                    }
                                  } catch {
                                    // Ignore if unsupported
                                  }
                                }
                                onUpdateSettings({ touchSteeringMode: sm.id });
                              }}
                              className={`h-8 px-2 text-xs uppercase transition-colors cursor-pointer flex items-center justify-center gap-1 ${
                                active ? BRUTAL_BTN_ACTIVE : BRUTAL_BTN_IDLE
                              }`}
                            >
                              {sm.id === 'Tilt' && <Compass className="w-3 h-3" strokeWidth={1.8} />}
                              <span>{sm.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <div className="text-xs font-bold uppercase text-[#c4c9d4] mb-2">
                        Control size
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {CONTROL_SIZES.map((sz) => {
                          const active = (settings.touchControlSize ?? 'M') === sz;
                          return (
                            <button
                              key={sz}
                              type="button"
                              onClick={() => {
                                soundEngine.playClick();
                                onUpdateSettings({ touchControlSize: sz });
                              }}
                              className={`h-8 text-xs uppercase transition-colors cursor-pointer ${
                                active ? BRUTAL_BTN_ACTIVE : BRUTAL_BTN_IDLE
                              }`}
                            >
                              {sz}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-xs mb-2">
                      <span className="font-bold uppercase text-[#c4c9d4]">
                        Touch control opacity
                      </span>
                      <span className="font-mono-tech font-bold text-[#ffe600]">
                        {settings.touchControlOpacity ?? 45}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={25}
                      max={80}
                      value={settings.touchControlOpacity ?? 45}
                      onChange={(e) =>
                        onUpdateSettings({ touchControlOpacity: Number(e.target.value) })
                      }
                      className="racing-slider w-full"
                      aria-label="Touch control opacity"
                    />
                  </div>

                  <div className="flex flex-wrap gap-6 pt-1">
                    <label className="flex items-center gap-2 text-xs font-semibold text-[#c4c9d4] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(settings.touchLeftHanded)}
                        onChange={(e) => onUpdateSettings({ touchLeftHanded: e.target.checked })}
                        className="accent-[#ffe600] w-4 h-4 cursor-pointer"
                      />
                      <span>Left-handed layout</span>
                    </label>

                    <label className="flex items-center gap-2 text-xs font-semibold text-[#c4c9d4] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settings.touchHaptics ?? true}
                        onChange={(e) => onUpdateSettings({ touchHaptics: e.target.checked })}
                        className="accent-[#ffe600] w-4 h-4 cursor-pointer"
                      />
                      <span>Touch haptics</span>
                    </label>
                  </div>
                </div>
              </div>
            </div>

            {/* Right: Control Instructions */}
            <div className={`lg:col-span-5 ${BRUTAL_PANEL} p-5 space-y-4 border-t-[6px] border-t-[#ffe600]`}>
              <div className="flex items-center justify-between gap-2 pb-3 border-b-2 border-white/15">
                <div className="flex items-center gap-2.5">
                  {controlTab === 'controller' ? (
                    <Gamepad2 className="w-4 h-4 text-[#ffe600]" strokeWidth={2} />
                  ) : controlTab === 'touch' ? (
                    <Smartphone className="w-4 h-4 text-[#ffe600]" strokeWidth={2} />
                  ) : (
                    <Keyboard className="w-4 h-4 text-[#ffe600]" strokeWidth={2} />
                  )}
                  <h2 className="font-poster text-2xl font-black uppercase tracking-wide text-[#f2efe9]">
                    Control Bindings
                  </h2>
                </div>

                <span
                  className={`text-[11px] font-mono-tech font-bold uppercase px-2 py-0.5 border-2 ${
                    gamepad.connected
                      ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                      : 'bg-[#0b0c10] border-white/20 text-[#c4c9d4]'
                  }`}
                >
                  {gamepad.connected ? gamepad.name : 'PLUG & PLAY'}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    setControlTab('keyboard');
                  }}
                  className={`h-9 text-xs uppercase transition-colors cursor-pointer ${
                    controlTab === 'keyboard' ? BRUTAL_BTN_ACTIVE : BRUTAL_BTN_IDLE
                  }`}
                >
                  Keyboard
                </button>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    setControlTab('controller');
                  }}
                  className={`h-9 text-xs uppercase transition-colors cursor-pointer ${
                    controlTab === 'controller' ? BRUTAL_BTN_ACTIVE : BRUTAL_BTN_IDLE
                  }`}
                >
                  Controller
                </button>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    setControlTab('touch');
                  }}
                  className={`h-9 text-xs uppercase transition-colors cursor-pointer ${
                    controlTab === 'touch' ? BRUTAL_BTN_ACTIVE : BRUTAL_BTN_IDLE
                  }`}
                >
                  Touch
                </button>
              </div>

              <div className="divide-y-2 divide-white/[0.08]">
                {activeControls.map((item) => (
                  <div key={item.action} className="py-2.5 flex items-center justify-between gap-4">
                    <span className="text-sm font-medium text-[#c4c9d4]">{item.action}</span>
                    <kbd className="font-mono-tech text-xs font-bold px-2.5 py-1 bg-[#0b0c10] border-2 border-[#ffe600]/60 text-[#ffe600] shrink-0">
                      {item.keys}
                    </kbd>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Sticky Bottom Back + Fullscreen Bar on Touch/Narrow Mobile */}
      {isCompact && onBack && (
        <div
          data-testid="settings-sticky-footer"
          className="shrink-0 z-20 flex items-center justify-between gap-2.5 px-3 py-2 border-t-[3px] border-[#ffe600] bg-[#0b0c10]"
        >
          <button
            type="button"
            data-testid="settings-sticky-back"
            onClick={() => {
              soundEngine.playClick();
              onBack();
            }}
            className="flex-1 min-h-[52px] px-4 bg-[#ff1f1f] text-[#f2efe9] border-[3px] border-[#0b0c10] shadow-[3px_3px_0_#ffe600] text-sm font-poster uppercase tracking-wider font-black flex items-center justify-center gap-2 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" strokeWidth={2} />
            <span>Back to menu</span>
          </button>

          {canFs ? (
            <button
              type="button"
              onClick={async () => {
                soundEngine.playClick();
                setIsFullscreen(await toggleFullscreenSafe());
              }}
              className="min-h-[52px] px-4 bg-[#11131a] border-[3px] border-white/25 text-xs font-bold uppercase text-[#f2efe9] flex items-center justify-center gap-2 shrink-0 cursor-pointer"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              <span>{isFullscreen ? 'Exit' : 'Fullscreen'}</span>
            </button>
          ) : showIosFsHint ? (
            <div className="px-3 py-2 bg-[#11131a] border-2 border-white/20 text-[11px] text-[#c4c9d4] max-w-[170px] leading-tight">
              Add to Home Screen for fullscreen
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
};
