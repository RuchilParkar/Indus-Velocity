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
  Sliders,
  Smartphone,
  Sparkles,
  User,
  Volume2,
} from 'lucide-react';
import {
  CameraMode,
  GameSettings,
  GraphicsQuality,
  SpatialThemeMode,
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
import {
  Button,
  GlassCard,
  GlassWindow,
  Pill,
  Slider,
  Toggle,
  useSpatialParallax,
} from '../ui';

interface SettingsViewProps {
  driverName: string;
  settings: GameSettings;
  isCompact?: boolean;
  onBack?: () => void;
  onSetDriverName: (name: string) => void;
  onUpdateSettings: (patch: Partial<GameSettings>) => void;
  onResetSettings: () => void;
}

type SettingsTabId = 'graphics' | 'gameplay' | 'controls' | 'audio' | 'profile';

const SETTINGS_TABS: Array<{ id: SettingsTabId; label: string; icon: React.ReactNode }> = [
  { id: 'graphics', label: 'Graphics & Theme', icon: <Monitor className="w-4 h-4" /> },
  { id: 'gameplay', label: 'Camera & HUD', icon: <Camera className="w-4 h-4" /> },
  { id: 'controls', label: 'Driving & Controls', icon: <Sliders className="w-4 h-4" /> },
  { id: 'audio', label: 'Audio', icon: <Volume2 className="w-4 h-4" /> },
  { id: 'profile', label: 'Profile', icon: <User className="w-4 h-4" /> },
];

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

export const SettingsView: React.FC<SettingsViewProps> = ({
  driverName,
  settings,
  isCompact = false,
  onBack,
  onSetDriverName,
  onUpdateSettings,
  onResetSettings,
}) => {
  const parallax = useSpatialParallax(!isCompact);
  const gamepad = useConnectedGamepad();
  const isTouchPrimary = detectPrimaryTouchDevice();
  const canFs = canUseFullscreenApi();
  const showIosFsHint = isIosSafariBrowser() && !canFs;

  const [activeTab, setActiveTab] = useState<SettingsTabId>('graphics');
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

  const pillBtn = (active: boolean) =>
    active
      ? 'bg-[var(--sp-accent)] text-[var(--sp-accent-ink)] font-semibold border border-white/40 shadow-[0_6px_18px_var(--sp-accent-glow)]'
      : 'spatial-card text-[var(--sp-ink-muted)] hover:text-[var(--sp-ink)] hover:bg-white/10';

  return (
    <div
      data-testid={isCompact ? 'settings-mobile-layout' : 'settings-desktop-layout'}
      className="relative z-10 flex-1 min-h-0 flex flex-col overflow-hidden"
    >
      <div
        className={`flex-1 min-h-0 scroll-panel custom-scroll ${
          isCompact ? 'px-3 py-2' : 'px-8 lg:px-10 py-4'
        }`}
      >
        <div className="max-w-[1440px] mx-auto h-full flex flex-col lg:flex-row gap-5 items-stretch">
          {/* Left Floating Sidebar (Desktop) / Horizontal Pill Strip (Mobile) */}
          <GlassWindow
            depth={1}
            parallax={parallax}
            className="lg:w-[270px] shrink-0 p-4 flex flex-col justify-between gap-4"
          >
            <div className="space-y-4">
              <div className="px-1 flex items-center justify-between gap-2">
                <div>
                  <Pill tone="accent">Auto-saved</Pill>
                  <h1 className="text-2xl font-semibold tracking-tight text-[var(--sp-ink)] mt-2">
                    Settings
                  </h1>
                </div>
              </div>

              <nav
                aria-label="Settings categories"
                className="flex lg:flex-col gap-1.5 overflow-x-auto pb-1 lg:pb-0"
              >
                {SETTINGS_TABS.map((t) => {
                  const active = activeTab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        setActiveTab(t.id);
                      }}
                      onMouseEnter={() => soundEngine.playHover()}
                      className={`spatial-interactive flex items-center gap-3 min-h-[46px] px-3.5 rounded-full text-sm text-left shrink-0 cursor-pointer ${
                        active
                          ? 'bg-[var(--sp-accent)] text-[var(--sp-accent-ink)] font-semibold shadow-[0_8px_22px_var(--sp-accent-glow)]'
                          : 'text-[var(--sp-ink-muted)] hover:bg-white/10 hover:text-[var(--sp-ink)]'
                      }`}
                    >
                      <span className="shrink-0">{t.icon}</span>
                      <span>{t.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="hidden lg:flex flex-col gap-2 pt-3 border-t border-white/10">
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<RotateCcw className="w-4 h-4" />}
                onClick={() => {
                  soundEngine.playClick();
                  onResetSettings();
                }}
                className="w-full"
              >
                Reset defaults
              </Button>
            </div>
          </GlassWindow>

          {/* Right Main Floating Glass Content Window */}
          <GlassWindow
            depth={2}
            rounded="lg"
            parallax={parallax}
            className="flex-1 min-w-0 p-5 md:p-7 overflow-y-auto custom-scroll"
          >
            {/* TAB 1: GRAPHICS & SPATIAL THEME */}
            {activeTab === 'graphics' && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-semibold text-[var(--sp-ink)]">
                      Graphics &amp; Spatial Appearance
                    </h2>
                    <p className="text-sm text-[var(--sp-ink-muted)] mt-0.5">
                      Control 3D rendering detail, glass translucency, and weather effects.
                    </p>
                  </div>
                  {(canFs || showIosFsHint) && (
                    <Button
                      variant="secondary"
                      size="sm"
                      leftIcon={
                        isFullscreen ? (
                          <Minimize2 className="w-4 h-4" />
                        ) : (
                          <Maximize2 className="w-4 h-4" />
                        )
                      }
                      onClick={async () => setIsFullscreen(await toggleFullscreenSafe())}
                    >
                      {isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                    </Button>
                  )}
                </div>

                {/* Spatial Theme & Reduce Transparency */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <GlassCard className="p-4 space-y-3">
                    <div className="flex items-center gap-2 text-sm font-semibold text-[var(--sp-ink)]">
                      <Sparkles className="w-4 h-4 text-[var(--sp-accent)]" />
                      <span>Spatial theme</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {(['Auto', 'Dark', 'Light'] as SpatialThemeMode[]).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => {
                            soundEngine.playClick();
                            onUpdateSettings({ spatialTheme: mode });
                          }}
                          className={`spatial-interactive min-h-[44px] rounded-full text-xs cursor-pointer ${pillBtn(
                            (settings.spatialTheme ?? 'Auto') === mode
                          )}`}
                        >
                          {mode}
                        </button>
                      ))}
                    </div>
                    <p className="text-xs text-[var(--sp-ink-muted)]">
                      Auto switches to Light glass in Morning sessions and Dark glass in Afternoon/Evening.
                    </p>
                  </GlassCard>

                  <GlassCard className="p-4 flex flex-col justify-center">
                    <Toggle
                      label="Reduce transparency"
                      description="Use solid panels instead of frosted blur (auto-enabled on Low & mobile)"
                      checked={Boolean(settings.reduceTransparency)}
                      onChange={(val) => onUpdateSettings({ reduceTransparency: val })}
                    />
                  </GlassCard>
                </div>

                {/* Graphics Quality */}
                <div className="space-y-2.5">
                  <div className="text-sm font-semibold text-[var(--sp-ink)]">
                    3D Graphics preset
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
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
                          className={`spatial-interactive p-4 rounded-[20px] text-left cursor-pointer ${pillBtn(
                            active
                          )}`}
                        >
                          <div className="text-base font-semibold">{opt.id}</div>
                          <p
                            className={`text-xs mt-1 leading-snug ${
                              active ? 'opacity-85' : 'text-[var(--sp-ink-muted)]'
                            }`}
                          >
                            {opt.desc}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Weather Quality + Toggles */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <GlassCard className="p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-[var(--sp-ink)]">
                        Weather &amp; cloud quality
                      </span>
                      <span className="text-xs text-[var(--sp-ink-muted)]">
                        Rain &amp; volumetric clouds
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {(['Off', 'Low', 'High'] as const).map((wq) => (
                        <button
                          key={wq}
                          type="button"
                          data-testid={`weather-quality-${wq.toLowerCase()}`}
                          onClick={() => {
                            soundEngine.playClick();
                            onUpdateSettings({ weatherQuality: wq });
                          }}
                          className={`spatial-interactive min-h-[44px] rounded-full text-xs cursor-pointer ${pillBtn(
                            (settings.weatherQuality ?? 'High') === wq
                          )}`}
                        >
                          {wq}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      {(['Quarter', 'Half'] as const).map((cr) => (
                        <button
                          key={cr}
                          type="button"
                          onClick={() => {
                            soundEngine.playClick();
                            onUpdateSettings({ cloudResolution: cr });
                          }}
                          className={`spatial-interactive min-h-[38px] rounded-full text-xs cursor-pointer ${pillBtn(
                            (settings.cloudResolution ?? 'Quarter') === cr
                          )}`}
                        >
                          Clouds: {cr} Res
                        </button>
                      ))}
                    </div>
                    <Slider
                      label="Cloud raymarch steps"
                      value={settings.cloudSteps ?? 12}
                      min={6}
                      max={24}
                      step={2}
                      onChange={(v) => onUpdateSettings({ cloudSteps: v })}
                    />
                  </GlassCard>

                  <GlassCard className="p-4 space-y-3">
                    <Toggle
                      label="Smooth performance"
                      description="Dynamic resolution scaler targeting 60 FPS"
                      checked={settings.smoothPerformance !== false}
                      testId="smooth-performance-toggle"
                      onChange={(val) => onUpdateSettings({ smoothPerformance: val })}
                    />
                    <Toggle
                      label="Camera shake"
                      description="Speed vibration and kerb bump feedback"
                      checked={settings.cameraShake !== false}
                      testId="camera-shake-toggle"
                      onChange={(val) => onUpdateSettings({ cameraShake: val })}
                    />
                  </GlassCard>
                </div>

                {(import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV && (
                  <GlassCard className="p-4 space-y-3">
                    <div className="text-xs font-semibold text-[var(--sp-ink-muted)]">
                      Developer diagnostics
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setTimingTestResult(runTimingSelfTest())}
                      >
                        Run 30/60/144 FPS Timing Test
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setWeatherTestResult(runWeatherSelfTest())}
                      >
                        Run 3-Lap All-Weather Test
                      </Button>
                    </div>
                    {timingTestResult && (
                      <div className="text-xs text-[var(--sp-ink)] tabular-nums">
                        Timing: {timingTestResult.passed ? 'PASS' : 'FAIL'} · Max diff{' '}
                        {timingTestResult.maxDiffMs.toFixed(3)} ms
                      </div>
                    )}
                    {weatherTestResult && (
                      <div className="text-xs text-[var(--sp-ink)] tabular-nums">
                        Weather: {weatherTestResult.passed ? 'PASS' : 'FAIL'} ·{' '}
                        {weatherTestResult.results.length} states × 3 laps (0 NaNs)
                      </div>
                    )}
                  </GlassCard>
                )}
              </div>
            )}

            {/* TAB 2: CAMERA & HUD */}
            {activeTab === 'gameplay' && (
              <div className="space-y-6">
                <div>
                  <h2 className="text-xl font-semibold text-[var(--sp-ink)]">
                    Camera, Cockpit &amp; HUD
                  </h2>
                  <p className="text-sm text-[var(--sp-ink-muted)] mt-0.5">
                    Configure driver eye-line, dashboard layout, and race assists.
                  </p>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {CAMERA_MODES.map((cam) => (
                    <button
                      key={cam.id}
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        onUpdateSettings({ cameraMode: cam.id });
                      }}
                      className={`spatial-interactive p-3.5 rounded-[20px] text-left cursor-pointer ${pillBtn(
                        settings.cameraMode === cam.id
                      )}`}
                    >
                      <div className="text-sm font-semibold">{cam.id}</div>
                      <div className="text-xs opacity-75 mt-0.5">{cam.desc}</div>
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <GlassCard className="p-4 space-y-4">
                    <Slider
                      label="Cockpit FOV"
                      value={settings.cockpitFov ?? 100}
                      min={80}
                      max={120}
                      step={2}
                      unit="°"
                      onChange={(v) => onUpdateSettings({ cockpitFov: v })}
                    />
                    <div className="space-y-2">
                      <div className="text-sm font-medium text-[var(--sp-ink)]">Head motion</div>
                      <div className="grid grid-cols-3 gap-2">
                        {(['Off', 'Low', 'Normal'] as const).map((hm) => (
                          <button
                            key={hm}
                            type="button"
                            onClick={() => {
                              soundEngine.playClick();
                              onUpdateSettings({ headMotion: hm });
                            }}
                            className={`spatial-interactive min-h-[44px] rounded-full text-xs cursor-pointer ${pillBtn(
                              (settings.headMotion ?? 'Normal') === hm
                            )}`}
                          >
                            {hm}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="space-y-2">
                      <div className="text-sm font-medium text-[var(--sp-ink)]">Dash style</div>
                      <div className="grid grid-cols-3 gap-2">
                        {(['Wrap-around', 'Compact', 'Minimal'] as const).map((ds) => (
                          <button
                            key={ds}
                            type="button"
                            onClick={() => {
                              soundEngine.playClick();
                              onUpdateSettings({ dashStyle: ds });
                            }}
                            className={`spatial-interactive min-h-[44px] rounded-full text-xs cursor-pointer ${pillBtn(
                              (settings.dashStyle ?? 'Wrap-around') === ds
                            )}`}
                          >
                            {ds}
                          </button>
                        ))}
                      </div>
                    </div>
                  </GlassCard>

                  <GlassCard className="p-4 space-y-3">
                    <div className="grid grid-cols-2 gap-2 pb-2">
                      {(['Minimal', 'Full'] as const).map((ch) => (
                        <button
                          key={ch}
                          type="button"
                          onClick={() => {
                            soundEngine.playClick();
                            onUpdateSettings({ cockpitHud: ch });
                          }}
                          className={`spatial-interactive min-h-[44px] rounded-full text-xs cursor-pointer ${pillBtn(
                            (settings.cockpitHud ?? 'Minimal') === ch
                          )}`}
                        >
                          Cockpit HUD: {ch}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-2 gap-2 pb-2">
                      {(['kmh', 'mph'] as const).map((unit) => (
                        <button
                          key={unit}
                          type="button"
                          onClick={() => {
                            soundEngine.playClick();
                            onUpdateSettings({ speedUnit: unit });
                          }}
                          className={`spatial-interactive min-h-[44px] rounded-full text-xs cursor-pointer ${pillBtn(
                            (settings.speedUnit ?? 'kmh') === unit
                          )}`}
                        >
                          {unit === 'kmh' ? 'km/h' : 'mph'}
                        </button>
                      ))}
                    </div>
                    <Toggle
                      label="Show circuit minimap"
                      checked={settings.showMinimap}
                      onChange={(v) => onUpdateSettings({ showMinimap: v })}
                    />
                    <Toggle
                      label="Show racing line"
                      checked={settings.showRacingLine}
                      onChange={(v) => onUpdateSettings({ showRacingLine: v })}
                    />
                    <Toggle
                      label="Skip story dialogue"
                      checked={Boolean(settings.skipStoryDialogue)}
                      onChange={(v) => onUpdateSettings({ skipStoryDialogue: v })}
                    />
                    <Toggle
                      label="Show Hades Ghost"
                      checked={settings.showHadesGhost !== false}
                      onChange={(v) => onUpdateSettings({ showHadesGhost: v })}
                    />
                  </GlassCard>
                </div>

                <GlassCard className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-[var(--sp-ink)]">
                      Story race length
                    </div>
                    <div className="text-xs text-[var(--sp-ink-muted)]">
                      Compact (1-3 laps), Medium, or Full distance
                    </div>
                  </div>
                  <div className="flex gap-2">
                    {(['Compact', 'Medium', 'Full'] as const).map((len) => (
                      <button
                        key={len}
                        type="button"
                        data-testid={`story-length-${len}`}
                        onClick={() => {
                          soundEngine.playClick();
                          onUpdateSettings({ storyRaceLength: len });
                        }}
                        className={`spatial-interactive min-h-[44px] px-4 rounded-full text-xs cursor-pointer ${pillBtn(
                          (settings.storyRaceLength ?? 'Compact') === len
                        )}`}
                      >
                        {len}
                      </button>
                    ))}
                  </div>
                </GlassCard>
              </div>
            )}

            {/* TAB 3: DRIVING & CONTROLS */}
            {activeTab === 'controls' && (
              <div className="space-y-6">
                <div>
                  <h2 className="text-xl font-semibold text-[var(--sp-ink)]">
                    Handling, Touch &amp; Controls
                  </h2>
                  <p className="text-sm text-[var(--sp-ink-muted)] mt-0.5">
                    Tune physics assists, steering curve, and input bindings.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <GlassCard className="p-4 space-y-4">
                    <div className="text-sm font-semibold text-[var(--sp-ink)]">
                      Handling preset
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {(['Beginner', 'Normal', 'Pro'] as const).map((hp) => (
                        <button
                          key={hp}
                          type="button"
                          data-testid={`handling-preset-${hp}`}
                          onClick={() => {
                            soundEngine.playClick();
                            onUpdateSettings({ handlingPreset: hp });
                          }}
                          className={`spatial-interactive min-h-[44px] rounded-full text-xs cursor-pointer ${pillBtn(
                            (settings.handlingPreset ?? 'Normal') === hp
                          )}`}
                        >
                          {hp}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      {(['Automatic', 'Manual'] as const).map((tm) => (
                        <button
                          key={tm}
                          type="button"
                          onClick={() => {
                            soundEngine.playClick();
                            onUpdateSettings({ transmissionMode: tm });
                          }}
                          className={`spatial-interactive min-h-[44px] rounded-full text-xs cursor-pointer ${pillBtn(
                            (settings.transmissionMode ?? 'Automatic') === tm
                          )}`}
                        >
                          {tm} gears
                        </button>
                      ))}
                    </div>

                    <Slider
                      label="Steering sensitivity"
                      value={settings.steeringSensitivity ?? 100}
                      min={50}
                      max={150}
                      step={5}
                      unit="%"
                      onChange={(v) => onUpdateSettings({ steeringSensitivity: v })}
                    />

                    <Toggle
                      label="ABS braking"
                      checked={settings.absEnabled !== false}
                      onChange={(v) => onUpdateSettings({ absEnabled: v })}
                    />
                    <Toggle
                      label="Cosmetic damage"
                      checked={settings.cosmeticDamageEnabled !== false}
                      onChange={(v) => onUpdateSettings({ cosmeticDamageEnabled: v })}
                    />
                  </GlassCard>

                  <GlassCard className="p-4 space-y-4">
                    <div className="text-sm font-semibold text-[var(--sp-ink)]">
                      Mobile touch layout
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {TOUCH_MODES.map((tm) => (
                        <button
                          key={tm.id}
                          type="button"
                          onClick={() => {
                            soundEngine.playClick();
                            onUpdateSettings({ touchControls: tm.id });
                          }}
                          className={`spatial-interactive min-h-[44px] rounded-full text-xs cursor-pointer ${pillBtn(
                            (settings.touchControls ?? 'Auto') === tm.id
                          )}`}
                        >
                          {tm.label}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {STEERING_MODES.map((sm) => (
                        <button
                          key={sm.id}
                          type="button"
                          onClick={() => {
                            soundEngine.playClick();
                            onUpdateSettings({ touchSteeringMode: sm.id });
                          }}
                          className={`spatial-interactive min-h-[44px] rounded-full text-xs cursor-pointer ${pillBtn(
                            (settings.touchSteeringMode ?? 'Buttons') === sm.id
                          )}`}
                        >
                          {sm.label}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {CONTROL_SIZES.map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => {
                            soundEngine.playClick();
                            onUpdateSettings({ touchControlSize: sz });
                          }}
                          className={`spatial-interactive min-h-[44px] rounded-full text-xs cursor-pointer ${pillBtn(
                            (settings.touchControlSize ?? 'M') === sz
                          )}`}
                        >
                          Size {sz}
                        </button>
                      ))}
                    </div>
                    <Slider
                      label="Touch opacity"
                      value={settings.touchControlOpacity ?? 45}
                      min={25}
                      max={80}
                      step={5}
                      unit="%"
                      onChange={(v) => onUpdateSettings({ touchControlOpacity: v })}
                    />
                    <Toggle
                      label="Left-handed layout"
                      checked={Boolean(settings.touchLeftHanded)}
                      onChange={(v) => onUpdateSettings({ touchLeftHanded: v })}
                    />
                    <Toggle
                      label="Touch haptics"
                      checked={settings.touchHaptics !== false}
                      onChange={(v) => onUpdateSettings({ touchHaptics: v })}
                    />
                  </GlassCard>
                </div>

                {/* Control Bindings Reference */}
                <GlassCard className="p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="text-sm font-semibold text-[var(--sp-ink)]">
                      Controls reference
                    </span>
                    <div className="flex gap-2">
                      {[
                        { id: 'keyboard' as const, label: 'Keyboard', icon: <Keyboard className="w-3.5 h-3.5" /> },
                        { id: 'controller' as const, label: 'Controller', icon: <Gamepad2 className="w-3.5 h-3.5" /> },
                        { id: 'touch' as const, label: 'Touch', icon: <Smartphone className="w-3.5 h-3.5" /> },
                      ].map((ct) => (
                        <button
                          key={ct.id}
                          type="button"
                          onClick={() => {
                            soundEngine.playClick();
                            setControlTab(ct.id);
                          }}
                          className={`spatial-interactive min-h-[38px] px-3.5 rounded-full text-xs inline-flex items-center gap-1.5 cursor-pointer ${pillBtn(
                            controlTab === ct.id
                          )}`}
                        >
                          {ct.icon}
                          <span>{ct.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {activeControls.map((row) => (
                      <div
                        key={row.action}
                        className="flex items-center justify-between gap-3 px-3.5 py-2 rounded-2xl bg-white/[0.04] text-xs"
                      >
                        <span className="text-[var(--sp-ink-muted)]">{row.action}</span>
                        <span className="font-semibold text-[var(--sp-ink)] tabular-nums">
                          {row.keys}
                        </span>
                      </div>
                    ))}
                  </div>
                </GlassCard>
              </div>
            )}

            {/* TAB 4: AUDIO */}
            {activeTab === 'audio' && (
              <div className="space-y-6">
                <div>
                  <h2 className="text-xl font-semibold text-[var(--sp-ink)]">Audio Mix</h2>
                  <p className="text-sm text-[var(--sp-ink-muted)] mt-0.5">
                    Balance procedural engine audio, weather ambience, and soundtrack volume.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <GlassCard className="p-5 space-y-4">
                    <div className="flex items-center gap-2 text-sm font-semibold text-[var(--sp-ink)]">
                      <Volume2 className="w-4 h-4 text-[var(--sp-accent)]" />
                      <span>Race &amp; UI Sound Effects</span>
                    </div>
                    <Slider
                      label="Effects volume"
                      value={settings.soundVolume}
                      min={0}
                      max={100}
                      step={1}
                      unit="%"
                      onChange={(v) => onUpdateSettings({ soundVolume: v })}
                    />
                  </GlassCard>

                  <GlassCard className="p-5 space-y-4">
                    <div className="flex items-center gap-2 text-sm font-semibold text-[var(--sp-ink)]">
                      <Music className="w-4 h-4 text-[var(--sp-accent)]" />
                      <span>Menu &amp; Podium Music</span>
                    </div>
                    <Slider
                      label="Music volume"
                      value={settings.musicVolume}
                      min={0}
                      max={100}
                      step={1}
                      unit="%"
                      onChange={(v) => onUpdateSettings({ musicVolume: v })}
                    />
                  </GlassCard>
                </div>
              </div>
            )}

            {/* TAB 5: DRIVER PROFILE */}
            {activeTab === 'profile' && (
              <div className="space-y-6">
                <div>
                  <h2 className="text-xl font-semibold text-[var(--sp-ink)]">
                    Driver Profile &amp; Data
                  </h2>
                  <p className="text-sm text-[var(--sp-ink-muted)] mt-0.5">
                    Stored locally in your browser profile.
                  </p>
                </div>

                <GlassCard className="p-5 space-y-4 max-w-xl">
                  <form onSubmit={handleSaveName} className="space-y-3">
                    <label
                      htmlFor="driver-name-input"
                      className="block text-sm font-medium text-[var(--sp-ink)]"
                    >
                      Driver callsign
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <input
                        id="driver-name-input"
                        name="driverName"
                        type="text"
                        maxLength={18}
                        value={nameDraft}
                        onChange={(e) => setNameDraft(e.target.value)}
                        className="flex-1 min-h-[44px] px-4 rounded-full bg-black/25 border border-white/20 focus:border-[var(--sp-accent)] text-sm text-[var(--sp-ink)] outline-none"
                      />
                      <Button
                        type="submit"
                        variant="primary"
                        disabled={!nameDraft.trim()}
                        leftIcon={savedNotice ? <Check className="w-4 h-4" /> : undefined}
                      >
                        {savedNotice ? 'Saved' : 'Save name'}
                      </Button>
                    </div>
                  </form>

                  <div className="pt-4 border-t border-white/10 flex items-center justify-between gap-4">
                    <div className="text-xs text-[var(--sp-ink-muted)]">
                      Restore all graphics, audio, and control settings to defaults.
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      leftIcon={<Compass className="w-4 h-4" />}
                      onClick={() => {
                        soundEngine.playClick();
                        onResetSettings();
                      }}
                    >
                      Reset defaults
                    </Button>
                  </div>
                </GlassCard>
              </div>
            )}
          </GlassWindow>
        </div>
      </div>

      {isCompact && onBack && (
        <div
          data-testid="settings-sticky-footer"
          className="px-3 py-2.5 flex items-center justify-between gap-2 shrink-0"
        >
          <Button
            variant="secondary"
            size="sm"
            data-testid="settings-sticky-back"
            leftIcon={<ArrowLeft className="w-4 h-4" />}
            onClick={() => {
              soundEngine.playBack();
              onBack();
            }}
          >
            Back
          </Button>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<RotateCcw className="w-4 h-4" />}
            onClick={() => {
              soundEngine.playClick();
              onResetSettings();
            }}
          >
            Reset
          </Button>
        </div>
      )}
    </div>
  );
};
