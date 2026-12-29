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
  { action: 'Switch camera', keys: 'C' },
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
  { action: 'Reset to track', keys: 'Back / Share' },
  { action: 'Pause & menus', keys: 'Start · D-Pad + A / B' },
];

const TOUCH_CONTROLS = [
  { action: 'Throttle', keys: 'Hold GAS pedal (Bottom Right)' },
  { action: 'Brake and reverse', keys: 'Hold BRAKE pedal beside Gas' },
  { action: 'Steer (Buttons / Slide / Tilt)', keys: 'Left thumb zone or device tilt' },
  { action: 'DRS boost', keys: 'Hold round DRS above pedals' },
  { action: 'Enter pit box (Real Race)', keys: 'Tap pulsing PIT button above DRS' },
  { action: 'Reset car / Fullscreen', keys: 'Inside Pause menu (top-right)' },
  { action: 'Garage 3D orbit', keys: 'Swipe car showcase' },
];

const TOUCH_MODES: Array<{ id: TouchControlsMode; label: string }> = [
  { id: 'Auto', label: 'Auto (touch devices)' },
  { id: 'On', label: 'Always On' },
  { id: 'Off', label: 'Off' },
];

const STEERING_MODES: Array<{ id: TouchSteeringMode; label: string }> = [
  { id: 'Buttons', label: 'Buttons' },
  { id: 'Slide', label: 'Slide' },
  { id: 'Tilt', label: 'Tilt' },
];

const CONTROL_SIZES: TouchControlSize[] = ['S', 'M', 'L'];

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
  const [isFullscreen, setIsFullscreen] = useState(() => isDocumentFullscreen());
  const canFs = canUseFullscreenApi();
  const showIosFsHint = !canFs && isIosSafariBrowser();
  const isTouchDevice = detectPrimaryTouchDevice();
  const [controlTab, setControlTab] = useState<'keyboard' | 'controller' | 'touch'>(
    gamepad.connected ? 'controller' : isTouchDevice ? 'touch' : 'keyboard'
  );
  const [nameDraft, setNameDraft] = useState(driverName);
  const [savedNotice, setSavedNotice] = useState(false);
  const [timingTestResult, setTimingTestResult] = useState<TimingSelfTestResult | null>(null);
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
        <div className={`max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 items-start ${isCompact ? 'gap-3.5' : 'gap-6'}`}>
        <div className="lg:col-span-7 space-y-5">
          {/* Driver Profile */}
          <form onSubmit={handleSaveName} className="paddock-panel p-6">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2.5">
                <User className="w-4 h-4 text-[#E10600]" strokeWidth={1.5} />
                <h2 className="font-display text-lg font-semibold text-[#F4F5F7]">
                  Indus Velocity · Driver profile
                </h2>
              </div>
              <span className="text-[11px] text-[#6E7685]">Saved on this device</span>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                maxLength={18}
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                aria-label="Driver name"
                className="flex-1 h-9 px-3 rounded-md bg-[#14171E] border border-white/[0.1] focus:border-[#E10600] text-sm text-[#F4F5F7] outline-none"
              />
              <button
                type="submit"
                disabled={!nameDraft.trim()}
                className="h-9 px-4 rounded-md bg-[#E10600] hover:bg-[#C90600] disabled:bg-[#181B22] disabled:text-[#6E7685] text-[#F4F5F7] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                {savedNotice && <Check className="w-3.5 h-3.5" strokeWidth={1.5} />}
                <span>{savedNotice ? 'Saved' : 'Save name'}</span>
              </button>
            </div>
          </form>

          {/* Graphics Quality */}
          <div className="paddock-panel p-6">
            <div className="flex items-center gap-2.5 mb-4">
              <Monitor className="w-4 h-4 text-[#6E7685]" strokeWidth={1.5} />
              <h2 className="font-display text-lg font-semibold text-[#F4F5F7]">
                Graphics quality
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
                    className={`p-3.5 rounded-md border text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#1D202A] border-[#E10600] text-[#F4F5F7]'
                        : 'bg-[#14171E] border-white/[0.07] text-[#A1A7B3] hover:border-white/[0.16]'
                    }`}
                  >
                    <div className="text-sm font-semibold text-[#F4F5F7]">{opt.id}</div>
                    <p className="text-xs text-[#6E7685] mt-1 leading-snug">{opt.desc}</p>
                  </button>
                );
              })}
            </div>

            <div className="mt-4 pt-3 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2.5 text-xs text-[#A1A7B3] cursor-pointer">
                <input
                  type="checkbox"
                  data-testid="smooth-performance-toggle"
                  checked={settings.smoothPerformance !== false}
                  onChange={(e) => onUpdateSettings({ smoothPerformance: e.target.checked })}
                  className="accent-[#E10600] w-4 h-4 cursor-pointer"
                />
                <span>
                  Smooth performance (dynamic resolution scale 0.70–1.00 when frame time spikes)
                </span>
              </label>

              <div className="flex items-center gap-2 text-xs text-[#A1A7B3]">
                <span>Camera shake:</span>
                <button
                  type="button"
                  data-testid="camera-shake-toggle"
                  onClick={() => {
                    soundEngine.playClick();
                    onUpdateSettings({ cameraShake: settings.cameraShake === false });
                  }}
                  className={`px-2.5 py-1 rounded border text-xs font-semibold transition-colors cursor-pointer ${
                    settings.cameraShake !== false
                      ? 'bg-[#1D202A] border-[#E10600] text-[#F4F5F7]'
                      : 'bg-[#14171E] border-white/[0.07] text-[#6E7685] hover:border-white/[0.16]'
                  }`}
                >
                  {settings.cameraShake !== false ? 'On' : 'Off'}
                </button>
              </div>
              {(import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV && (
                <div className="mt-3 pt-3 border-t border-white/[0.07] space-y-2">
                  <button
                    type="button"
                    onClick={() => setTimingTestResult(runTimingSelfTest())}
                    className="px-3 py-1.5 rounded bg-[#181B22] hover:bg-[#222631] border border-cyan-500/40 text-xs font-mono-tech text-cyan-300 cursor-pointer"
                  >
                    Run 30/60/144 FPS Timing Self-Test
                  </button>
                  {timingTestResult && (
                    <div className="text-[11px] font-mono-tech text-[#CBD5E1] bg-[#0B0D12] p-2 rounded border border-white/10">
                      <span className={timingTestResult.passed ? 'text-emerald-400' : 'text-red-400'}>
                        {timingTestResult.passed ? 'PASS' : 'FAIL'}
                      </span>{' '}
                      · Max diff across 30/60/144 FPS: {timingTestResult.maxDiffMs.toFixed(3)} ms
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Audio Mix */}
          <div className="paddock-panel p-6 space-y-5">
            <div className="flex items-center gap-2.5">
              <Volume2 className="w-4 h-4 text-[#6E7685]" strokeWidth={1.5} />
              <h2 className="font-display text-lg font-semibold text-[#F4F5F7]">Audio mix</h2>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-2">
                <span className="text-[#A1A7B3] flex items-center gap-2">
                  <Volume2 className="w-3.5 h-3.5 text-[#6E7685]" strokeWidth={1.5} />
                  Sound effects and engine
                </span>
                <span className="font-mono-tech font-medium text-[#F4F5F7]">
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
                aria-label="Sound volume"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-2">
                <span className="text-[#A1A7B3] flex items-center gap-2">
                  <Music className="w-3.5 h-3.5 text-[#6E7685]" strokeWidth={1.5} />
                  Menu music volume
                </span>
                <span className="font-mono-tech font-medium text-[#F4F5F7]">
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
                aria-label="Music volume"
              />
            </div>
          </div>

          {/* Camera Settings */}
          <div className="paddock-panel p-6 space-y-4">
            <div className="flex items-center gap-2.5">
              <Camera className="w-4 h-4 text-[#6E7685]" strokeWidth={1.5} />
              <h2 className="font-display text-lg font-semibold text-[#F4F5F7]">
                Camera settings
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
                    className={`p-3 rounded-md border text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#1D202A] border-[#E10600] text-[#F4F5F7]'
                        : 'bg-[#14171E] border-white/[0.07] text-[#A1A7B3] hover:border-white/[0.16]'
                    }`}
                  >
                    <div className="text-xs font-semibold text-[#F4F5F7]">
                      {cam.id === 'Cockpit' ? 'Driver View (Cockpit)' : cam.id}
                    </div>
                    <div className="text-[11px] text-[#6E7685] mt-1">{cam.desc}</div>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
              <div className="bg-[#14171E] border border-white/[0.07] rounded-md p-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#F4F5F7]">Driver view FOV</span>
                  <span className="font-mono-tech text-[#E10600]">{settings.cockpitFov ?? 100}°</span>
                </div>
                <input
                  type="range"
                  min={80}
                  max={120}
                  step={1}
                  value={settings.cockpitFov ?? 100}
                  onChange={(e) => onUpdateSettings({ cockpitFov: Number(e.target.value) })}
                  className="w-full accent-[#E10600] cursor-pointer"
                />
              </div>

              <div className="bg-[#14171E] border border-white/[0.07] rounded-md p-3 space-y-2">
                <div className="text-xs font-semibold text-[#F4F5F7]">Head motion</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['Off', 'Low', 'Normal'] as const).map((hm) => (
                    <button
                      key={hm}
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        onUpdateSettings({ headMotion: hm });
                      }}
                      className={`py-1.5 rounded text-xs font-semibold border cursor-pointer ${
                        (settings.headMotion ?? 'Normal') === hm
                          ? 'bg-[#1D202A] border-[#E10600] text-[#F4F5F7]'
                          : 'bg-[#101218] border-white/[0.07] text-[#A1A7B3]'
                      }`}
                    >
                      {hm}
                    </button>
                  ))}
                </div>
              </div>

              <div className="bg-[#14171E] border border-white/[0.07] rounded-md p-3 space-y-2">
                <div className="text-xs font-semibold text-[#F4F5F7]">Cockpit HUD</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['Minimal', 'Full'] as const).map((ch) => (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        onUpdateSettings({ cockpitHud: ch });
                      }}
                      className={`py-1.5 rounded text-xs font-semibold border cursor-pointer ${
                        (settings.cockpitHud ?? 'Minimal') === ch
                          ? 'bg-[#1D202A] border-[#E10600] text-[#F4F5F7]'
                          : 'bg-[#101218] border-white/[0.07] text-[#A1A7B3]'
                      }`}
                    >
                      {ch}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              <div className="bg-[#14171E] border border-white/[0.07] rounded-md p-3 space-y-2">
                <div className="text-xs font-semibold text-[#F4F5F7]">Speedometer dash style</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['Wrap-around', 'Compact', 'Minimal'] as const).map((ds) => (
                    <button
                      key={ds}
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        onUpdateSettings({ dashStyle: ds });
                      }}
                      className={`py-1.5 rounded text-xs font-semibold border cursor-pointer ${
                        (settings.dashStyle ?? 'Wrap-around') === ds
                          ? 'bg-[#1D202A] border-[#E10600] text-[#F4F5F7]'
                          : 'bg-[#101218] border-white/[0.07] text-[#A1A7B3]'
                      }`}
                    >
                      {ds}
                    </button>
                  ))}
                </div>
              </div>

              <div className="bg-[#14171E] border border-white/[0.07] rounded-md p-3 space-y-2">
                <div className="text-xs font-semibold text-[#F4F5F7]">Speed unit</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['kmh', 'mph'] as const).map((unit) => (
                    <button
                      key={unit}
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        onUpdateSettings({ speedUnit: unit });
                      }}
                      className={`py-1.5 rounded text-xs font-semibold border uppercase cursor-pointer ${
                        (settings.speedUnit ?? 'kmh') === unit
                          ? 'bg-[#1D202A] border-[#E10600] text-[#F4F5F7]'
                          : 'bg-[#101218] border-white/[0.07] text-[#A1A7B3]'
                      }`}
                    >
                      {unit === 'kmh' ? 'km/h' : 'mph'}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="pt-2 flex flex-wrap gap-6">
              <label className="flex items-center gap-2.5 text-xs text-[#A1A7B3] cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.showMinimap}
                  onChange={(e) => onUpdateSettings({ showMinimap: e.target.checked })}
                  className="accent-[#E10600] w-4 h-4 cursor-pointer"
                />
                <span>Show track radar minimap</span>
              </label>

              <label className="flex items-center gap-2.5 text-xs text-[#A1A7B3] cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.showRacingLine}
                  onChange={(e) => onUpdateSettings({ showRacingLine: e.target.checked })}
                  className="accent-[#E10600] w-4 h-4 cursor-pointer"
                />
                <span>Show racing line guide</span>
              </label>

              <label className="flex items-center gap-2.5 text-xs text-[#A1A7B3] cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(settings.skipStoryDialogue)}
                  onChange={(e) => onUpdateSettings({ skipStoryDialogue: e.target.checked })}
                  className="accent-[#E10600] w-4 h-4 cursor-pointer"
                />
                <span>Skip story dialogue</span>
              </label>

              <label className="flex items-center gap-2.5 text-xs text-[#A1A7B3] cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.showHadesGhost !== false}
                  onChange={(e) => onUpdateSettings({ showHadesGhost: e.target.checked })}
                  className="accent-[#E10600] w-4 h-4 cursor-pointer"
                />
                <span>Show Hades ghost (Trials)</span>
              </label>
            </div>

            <div className="pt-2">
              <div className="text-xs font-medium text-[#A1A7B3] mb-1.5">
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
                      className={`p-2 rounded-md border text-left transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#1D202A] border-[#C9A227] text-[#F4F5F7]'
                          : 'bg-[#14171E] border-white/[0.07] text-[#A1A7B3] hover:border-white/[0.16]'
                      }`}
                    >
                      <div className="text-xs font-semibold text-[#F4F5F7]">{lenOpt.id}</div>
                      <div className="text-[10px] text-[#6E7685]">{lenOpt.desc}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Handling, Assists & Transmission */}
            <div className="pt-3 border-t border-white/[0.06] space-y-3">
              <div>
                <div className="text-xs font-medium text-[#A1A7B3] mb-2">
                  Handling assist preset
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'Beginner', desc: 'High TC & stability assist' },
                      { id: 'Normal', desc: 'Balanced traction & slip' },
                      { id: 'Pro', desc: 'No assists · Raw Pacejka grip' },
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
                        className={`p-2.5 rounded-md border text-left transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#1D202A] border-[#E10600] text-[#F4F5F7]'
                            : 'bg-[#14171E] border-white/[0.07] text-[#A1A7B3] hover:border-white/[0.16]'
                        }`}
                      >
                        <div className="text-xs font-semibold text-[#F4F5F7]">{hp.id}</div>
                        <div className="text-[10px] text-[#6E7685] mt-0.5">{hp.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                <div>
                  <div className="text-xs font-medium text-[#A1A7B3] mb-1.5">Gearbox</div>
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
                          className={`h-8 px-2 rounded-md border text-xs font-medium transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#1D202A] border-[#E10600] text-[#F4F5F7]'
                              : 'bg-[#14171E] border-white/[0.07] text-[#A1A7B3] hover:border-white/[0.16]'
                          }`}
                        >
                          {tm}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-wrap gap-4 pt-3 sm:pt-5">
                  <label className="flex items-center gap-2 text-xs text-[#A1A7B3] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settings.absEnabled !== false}
                      onChange={(e) => onUpdateSettings({ absEnabled: e.target.checked })}
                      className="accent-[#E10600] w-4 h-4 cursor-pointer"
                    />
                    <span>ABS braking</span>
                  </label>

                  <label className="flex items-center gap-2 text-xs text-[#A1A7B3] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settings.cosmeticDamageEnabled !== false}
                      onChange={(e) => onUpdateSettings({ cosmeticDamageEnabled: e.target.checked })}
                      className="accent-[#E10600] w-4 h-4 cursor-pointer"
                    />
                    <span>Cosmetic sparks</span>
                  </label>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="text-[#A1A7B3]">Steering sensitivity</span>
                  <span className="font-mono-tech font-medium text-[#F4F5F7]">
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
                  onChange={(e) => onUpdateSettings({ steeringSensitivity: Number(e.target.value) })}
                  className="racing-slider w-full"
                  aria-label="Steering sensitivity"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-white/[0.06] space-y-4">
              <div>
                <div className="text-xs font-medium text-[#A1A7B3] mb-2 flex items-center gap-2">
                  <Smartphone className="w-3.5 h-3.5 text-[#6E7685]" strokeWidth={1.5} />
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
                        className={`h-9 px-2 rounded-md border text-xs font-medium transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#1D202A] border-[#E10600] text-[#F4F5F7]'
                            : 'bg-[#14171E] border-white/[0.07] text-[#A1A7B3] hover:border-white/[0.16]'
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
                  <div className="text-xs font-medium text-[#A1A7B3] mb-2">Steering mode</div>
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
                          className={`h-8 px-2 rounded-md border text-xs font-medium transition-colors cursor-pointer flex items-center justify-center gap-1 ${
                            active
                              ? 'bg-[#1D202A] border-[#E10600] text-[#F4F5F7]'
                              : 'bg-[#14171E] border-white/[0.07] text-[#A1A7B3] hover:border-white/[0.16]'
                          }`}
                        >
                          {sm.id === 'Tilt' && <Compass className="w-3 h-3" strokeWidth={1.6} />}
                          <span>{sm.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="text-xs font-medium text-[#A1A7B3] mb-2">Control size</div>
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
                          className={`h-8 rounded-md border text-xs font-semibold transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#1D202A] border-[#E10600] text-[#F4F5F7]'
                              : 'bg-[#14171E] border-white/[0.07] text-[#A1A7B3] hover:border-white/[0.16]'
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
                  <span className="text-[#A1A7B3]">Touch control opacity</span>
                  <span className="font-mono-tech font-medium text-[#F4F5F7]">
                    {settings.touchControlOpacity ?? 45}%
                  </span>
                </div>
                <input
                  type="range"
                  min={25}
                  max={80}
                  value={settings.touchControlOpacity ?? 45}
                  onChange={(e) => onUpdateSettings({ touchControlOpacity: Number(e.target.value) })}
                  className="racing-slider w-full"
                  aria-label="Touch control opacity"
                />
              </div>

              <div className="flex flex-wrap gap-6 pt-1">
                <label className="flex items-center gap-2.5 text-xs text-[#A1A7B3] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(settings.touchLeftHanded)}
                    onChange={(e) => onUpdateSettings({ touchLeftHanded: e.target.checked })}
                    className="accent-[#E10600] w-4 h-4 cursor-pointer"
                  />
                  <span>Left-handed layout (mirror controls)</span>
                </label>

                <label className="flex items-center gap-2.5 text-xs text-[#A1A7B3] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.touchHaptics ?? true}
                    onChange={(e) => onUpdateSettings({ touchHaptics: e.target.checked })}
                    className="accent-[#E10600] w-4 h-4 cursor-pointer"
                  />
                  <span>Touch haptics (brake &amp; DRS vibration)</span>
                </label>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Control Instructions */}
        <div className="lg:col-span-5 paddock-panel p-6 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/[0.07]">
            <div className="flex items-center gap-2.5">
              {controlTab === 'controller' ? (
                <Gamepad2 className="w-4 h-4 text-[#6E7685]" strokeWidth={1.5} />
              ) : controlTab === 'touch' ? (
                <Smartphone className="w-4 h-4 text-[#6E7685]" strokeWidth={1.5} />
              ) : (
                <Keyboard className="w-4 h-4 text-[#6E7685]" strokeWidth={1.5} />
              )}
              <h2 className="font-display text-lg font-semibold text-[#F4F5F7]">
                Control instructions
              </h2>
            </div>

            <span
              className={`text-[11px] font-mono-tech px-2 py-0.5 rounded border ${
                gamepad.connected
                  ? 'bg-[#17211A] border-emerald-500/30 text-emerald-400'
                  : 'bg-[#14171E] border-white/[0.07] text-[#8E95A3]'
              }`}
            >
              {gamepad.connected ? gamepad.name : 'Plug & play'}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                setControlTab('keyboard');
              }}
              className={`h-8 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                controlTab === 'keyboard'
                  ? 'bg-[#1F232D] border-white/[0.2] text-[#F4F5F7]'
                  : 'bg-[#14171E] border-white/[0.07] text-[#A1A7B3] hover:text-[#F4F5F7]'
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
              className={`h-8 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                controlTab === 'controller'
                  ? 'bg-[#1F232D] border-white/[0.2] text-[#F4F5F7]'
                  : 'bg-[#14171E] border-white/[0.07] text-[#A1A7B3] hover:text-[#F4F5F7]'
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
              className={`h-8 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                controlTab === 'touch'
                  ? 'bg-[#1F232D] border-white/[0.2] text-[#F4F5F7]'
                  : 'bg-[#14171E] border-white/[0.07] text-[#A1A7B3] hover:text-[#F4F5F7]'
              }`}
            >
              Mobile Touch
            </button>
          </div>

          <div className="divide-y divide-white/[0.06]">
            {activeControls.map((item) => (
              <div key={item.action} className="py-2.5 flex items-center justify-between gap-4">
                <span className="text-sm text-[#A1A7B3]">{item.action}</span>
                <kbd className="font-mono-tech text-xs px-2.5 py-1 rounded bg-[#14171E] border border-white/[0.1] text-[#F4F5F7] shrink-0">
                  {item.keys}
                </kbd>
              </div>
            ))}
          </div>

          <div className="pt-3 border-t border-white/[0.07] flex items-center justify-between">
            <span className="text-xs text-[#6E7685]">Preferences save automatically</span>
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                onResetSettings();
              }}
              className="flex items-center gap-1.5 h-8 px-3 rounded-md bg-[#14171E] hover:bg-[#1C2029] border border-white/[0.08] text-xs font-medium text-[#A1A7B3] hover:text-[#F4F5F7] cursor-pointer transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>Reset defaults</span>
            </button>
          </div>
        </div>
      </div>
      </div>

      {/* Sticky Bottom Back + Fullscreen Bar on Touch/Narrow Mobile */}
      {isCompact && onBack && (
        <div
          data-testid="settings-sticky-footer"
          className="shrink-0 z-20 flex items-center justify-between gap-2.5 px-3 py-2 border-t border-white/12 bg-[#07090f]/95 backdrop-blur-xl"
        >
          <button
            type="button"
            data-testid="settings-sticky-back"
            onClick={() => {
              soundEngine.playClick();
              onBack();
            }}
            className="flex-1 min-h-[56px] px-4 rounded-xl bg-[linear-gradient(115deg,#ff1e1e_0%,#ff6b1a_100%)] text-white text-sm font-display font-bold flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] shadow-[0_8px_22px_rgba(255,42,24,0.35)]"
          >
            <ArrowLeft className="w-4 h-4" strokeWidth={1.8} />
            <span>Back to menu</span>
          </button>

          {canFs ? (
            <button
              type="button"
              onClick={async () => {
                soundEngine.playClick();
                setIsFullscreen(await toggleFullscreenSafe());
              }}
              className="min-h-[56px] px-4 rounded-lg bg-[#14171E] border border-white/[0.12] text-xs font-semibold text-[#F4F5F7] flex items-center justify-center gap-2 shrink-0 cursor-pointer"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              <span>{isFullscreen ? 'Exit' : 'Fullscreen'}</span>
            </button>
          ) : showIosFsHint ? (
            <div className="px-3 py-2 rounded-lg bg-[#14171E] border border-white/10 text-[11px] text-[#A1A7B3] max-w-[170px] leading-tight">
              Add to Home Screen for fullscreen
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
};
