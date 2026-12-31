import React, { useState } from 'react';
import {
  ArrowUpCircle,
  Check,
  Coins,
  Lock,
  MoveHorizontal,
  RotateCcw,
  Wrench,
  Zap,
} from 'lucide-react';
import {
  FORMULA_CARS,
  UPGRADE_CATALOG,
  getCarUpgradeCosts,
  getUpgradedCarSpecs,
} from '../../data/cars';
import { HELMET_PRESETS, HELMET_STRIPE_STYLES, NR_CHARACTER_PROFILE } from '../../data/characters';
import { CarUpgrades, CarbonFinish, FormulaCar, HelmetConfig, UpgradeCategory } from '../../types/game';
import { InspectorTarget } from '../three/ShowroomScene';
import { HelmetBadgeSvg } from '../story/HelmetBadgeSvg';
import { AnimatedNumber, Button, Chip, Panel, StatBar, Tabs } from '../ui';
import { soundEngine } from '../../audio/soundEngine';

interface GarageViewProps {
  selectedCarId: string;
  previewCarId: string;
  credits: number;
  helmetConfig: HelmetConfig;
  brakeBias: number;
  carbonFinish?: CarbonFinish;
  inspectorMode?: boolean;
  inspectorTarget?: InspectorTarget;
  storyCh6Completed?: boolean;
  isCompact?: boolean;
  isPortrait?: boolean;
  isCarUnlocked: (carId: string) => boolean;
  getCarUpgrades: (carId: string) => CarUpgrades;
  onPreviewCar: (carId: string) => void;
  onSelectCar: (carId: string) => void;
  onUnlockCar: (carId: string) => boolean;
  onPurchaseUpgrade: (carId: string, category: UpgradeCategory) => boolean;
  onRefundUpgrades: (carId: string) => void;
  onUpdateHelmet: (patch: Partial<HelmetConfig>) => void;
  onUpdateBrakeBias: (bias: number) => void;
  onSetCarbonFinish?: (finish: CarbonFinish) => void;
  onSetInspectorMode?: (enabled: boolean) => void;
  onSetInspectorTarget?: (target: InspectorTarget) => void;
}

export const GarageView: React.FC<GarageViewProps> = ({
  selectedCarId,
  previewCarId,
  credits,
  helmetConfig,
  brakeBias,
  carbonFinish = 'Gloss',
  inspectorMode = false,
  inspectorTarget = 'overview',
  storyCh6Completed = false,
  isCompact = false,
  isPortrait = false,
  isCarUnlocked,
  getCarUpgrades,
  onPreviewCar,
  onSelectCar,
  onUnlockCar,
  onPurchaseUpgrade,
  onRefundUpgrades,
  onUpdateHelmet,
  onUpdateBrakeBias,
  onSetCarbonFinish,
  onSetInspectorMode,
  onSetInspectorTarget,
}) => {
  const [rightTab, setRightTab] = useState<'specs' | 'upgrades'>('specs');

  const activePreview: FormulaCar =
    FORMULA_CARS.find((c) => c.id === previewCarId) ?? FORMULA_CARS[0];
  const equippedCar: FormulaCar =
    FORMULA_CARS.find((c) => c.id === selectedCarId) ?? FORMULA_CARS[0];
  const equippedSpecs = getUpgradedCarSpecs(
    equippedCar.specs,
    getCarUpgrades(equippedCar.id)
  );

  const isEquipped = activePreview.id === selectedCarId;
  const unlocked = isCarUnlocked(activePreview.id);
  const price = activePreview.priceCredits ?? 0;
  const isSignatureAurora = Boolean(activePreview.design.isAuroraSignature);
  const freeByStory = isSignatureAurora && storyCh6Completed;
  const signatureEligible = !isSignatureAurora || storyCh6Completed || credits >= price;
  const canUnlock = !unlocked && (freeByStory || (signatureEligible && credits >= price));
  const currentUpgrades = getCarUpgrades(activePreview.id);
  const upgradedSpecs = getUpgradedCarSpecs(activePreview.specs, currentUpgrades);
  const totalUpgradeLevel =
    currentUpgrades.engine +
    currentUpgrades.aero +
    currentUpgrades.chassis +
    currentUpgrades.brakes;

  const diffFromEquipped = (val: number, eqVal: number) => (isEquipped ? 0 : val - eqVal);

  return (
    <div
      data-testid={isCompact ? 'garage-mobile-layout' : 'garage-desktop-layout'}
      className={`relative z-10 flex-1 flex flex-col justify-between pointer-events-none min-h-0 overflow-hidden ${
        isCompact ? 'px-2.5 py-2' : 'px-4 sm:px-7 md:px-10 py-4'
      }`}
    >
      <div
        className={`max-w-[1440px] w-full mx-auto flex-1 flex min-h-0 items-stretch ${
          isCompact
            ? isPortrait
              ? 'flex-col justify-between gap-2'
              : 'flex-row justify-between gap-2.5'
            : 'flex-col lg:flex-row justify-between gap-4 sm:gap-6'
        }`}
      >
        {/* Left Car Selector + Open 3D Orbit Viewport */}
        <div
          className={
            isCompact
              ? isPortrait
                ? 'flex flex-col justify-between h-[36%] min-h-[140px] shrink-0'
                : 'flex-1 min-w-0 flex flex-col justify-between min-h-0'
              : 'contents'
          }
        >
          <div
            className={`pointer-events-auto flex flex-col min-h-0 shrink-0 ${
              isCompact ? 'w-full' : 'w-full lg:w-[296px] lg:shrink lg:max-h-[78vh]'
            }`}
          >
            {!isCompact && (
              <div className="flex items-center justify-between mb-2.5 shrink-0">
                <span className="text-[11px] font-display font-bold uppercase tracking-[0.18em] text-[#9aa6bc]">
                  Fleet ({FORMULA_CARS.length})
                </span>
                <span className="hidden lg:inline text-[10px] font-mono-tech text-[#6c778f]">
                  SELECT CHASSIS
                </span>
              </div>
            )}

            <div
              className={`flex ${
                isCompact
                  ? 'flex-row overflow-x-auto scroll-panel pb-1 gap-2'
                  : 'flex-row lg:flex-col overflow-x-auto lg:overflow-y-auto custom-scroll pb-1 lg:pb-0 lg:pr-1 gap-2'
              }`}
            >
              {FORMULA_CARS.map((car) => {
                const isSelected = car.id === selectedCarId;
                const isInspected = car.id === previewCarId;
                const carUnlocked = isCarUnlocked(car.id);
                const upg = getCarUpgrades(car.id);
                const stageSum = upg.engine + upg.aero + upg.chassis + upg.brakes;
                const stripColor = car.design.isAuroraSignature
                  ? '#f5b942'
                  : car.design.isHadesPrototype
                    ? '#ff5a1f'
                    : car.design.isHyperPrototype
                      ? '#ff1e1e'
                      : car.livery.primary;

                return (
                  <button
                    key={car.id}
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      onPreviewCar(car.id);
                    }}
                    onMouseEnter={() => soundEngine.playHover()}
                    className={`group shrink-0 relative rounded-xl border text-left transition-all duration-200 cursor-pointer overflow-hidden backdrop-blur-md ${
                      isCompact
                        ? 'w-44 px-3 py-2 min-h-[50px]'
                        : 'w-56 sm:w-60 lg:w-full px-3.5 py-3'
                    } ${
                      car.design.isAuroraSignature
                        ? isInspected
                          ? 'bg-[linear-gradient(145deg,rgba(42,32,14,0.92),rgba(18,14,8,0.88))] border-[#f5b942] shadow-[0_0_24px_rgba(245,185,66,0.22)]'
                          : 'bg-[linear-gradient(145deg,rgba(28,22,12,0.82),rgba(12,11,9,0.78))] border-[#f5b942]/40 hover:border-[#f5b942]/80'
                        : isInspected
                          ? 'bg-[linear-gradient(145deg,rgba(32,20,24,0.92),rgba(14,16,24,0.88))] border-[#ff451f] shadow-[0_0_22px_rgba(255,58,24,0.22)]'
                          : 'bg-[linear-gradient(145deg,rgba(16,20,30,0.8),rgba(9,11,17,0.74))] border-white/10 hover:border-white/25 hover:translate-x-0.5'
                    }`}
                  >
                    {/* Top team color sheen strip */}
                    <span
                      className="absolute inset-y-0 left-0 w-1"
                      style={{ backgroundColor: stripColor }}
                    />
                    <span
                      className="pointer-events-none absolute -right-4 -top-6 w-20 h-20 rounded-full opacity-18 blur-xl"
                      style={{ backgroundColor: stripColor }}
                    />

                    <div className="relative pl-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-display text-xs sm:text-sm font-bold text-white truncate">
                            {car.name}
                          </span>
                          {car.design.isAuroraSignature && (
                            <span
                              data-testid="garage-signature-badge"
                              className="px-1 py-0.5 rounded bg-[#f5b942] text-[#111216] text-[8px] font-mono-tech font-bold uppercase shrink-0"
                            >
                              Sig
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] mt-0.5 flex items-center gap-1.5 truncate">
                          {isSelected ? (
                            <span className="text-[#4ade80] font-semibold font-display">Equipped</span>
                          ) : !carUnlocked ? (
                            <span className="text-[#fbd87f] font-mono-tech">
                              Rs {(car.priceCredits ?? 0).toLocaleString()}
                            </span>
                          ) : (
                            <span className="text-[#8e9ab0] truncate">{car.team}</span>
                          )}
                          {stageSum > 0 && (
                            <span className="text-[#7eeeff] font-mono-tech text-[10px]">+{stageSum}</span>
                          )}
                        </div>
                      </div>

                      <span className="font-hero italic font-black text-sm text-white/35 group-hover:text-white/60 shrink-0">
                        {car.number}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Open 3D Stage & Material Inspector Controls */}
          <div className="flex-1 min-h-[50px] flex flex-col items-center justify-end pb-1 gap-2 pointer-events-none">
            {onSetInspectorMode && (
              <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 px-3 py-1.5 rounded-full bg-black/55 border border-white/15 backdrop-blur-md">
                <button
                  type="button"
                  data-testid="garage-inspector-toggle"
                  onClick={() => {
                    soundEngine.playClick();
                    onSetInspectorMode(!inspectorMode);
                  }}
                  className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                    inspectorMode
                      ? 'bg-[#38bdf8] text-[#07121b]'
                      : 'bg-white/10 text-white/85 hover:bg-white/20'
                  }`}
                >
                  {inspectorMode ? 'Material Inspector: On' : 'Material Inspector'}
                </button>
                {inspectorMode && onSetInspectorTarget && (
                  <>
                    {(
                      [
                        ['overview', 'Overview'],
                        ['front-wing', 'Wing'],
                        ['cockpit', 'Visor'],
                        ['wheel', 'Wheel'],
                        ['diffuser', 'Diffuser'],
                      ] as Array<[InspectorTarget, string]>
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          soundEngine.playClick();
                          onSetInspectorTarget(id);
                        }}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-medium cursor-pointer ${
                          inspectorTarget === id
                            ? 'bg-white text-[#0b0c10]'
                            : 'text-white/75 hover:bg-white/10'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </>
                )}
                {onSetCarbonFinish && (
                  <div className="flex items-center gap-1 pl-2 border-l border-white/15">
                    {(['Gloss', 'Matte', 'Forged', 'Naked'] as CarbonFinish[]).map((cf) => (
                      <button
                        key={cf}
                        type="button"
                        onClick={() => {
                          soundEngine.playClick();
                          onSetCarbonFinish(cf);
                        }}
                        className={`px-2 py-0.5 rounded-full text-[10px] font-medium cursor-pointer ${
                          carbonFinish === cf
                            ? 'bg-[#fbbf24] text-[#0b0c10]'
                            : 'text-white/70 hover:bg-white/10'
                        }`}
                      >
                        {cf}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            <Chip
              tone="neutral"
              icon={<MoveHorizontal className="w-3.5 h-3.5 text-[#22d3ee]" />}
              className="opacity-85"
            >
              {inspectorMode
                ? 'Drag to orbit & tilt · Scroll to zoom'
                : isCompact
                  ? 'Drag to orbit'
                  : 'Drag showroom to orbit chassis'}
            </Chip>
          </div>
        </div>

        {/* Right / Bottom Inspector Glass Panel */}
        <Panel
          strong
          accent={isSignatureAurora ? 'gold' : 'red'}
          className={`pointer-events-auto flex flex-col shrink-0 min-h-0 iv-anim-right ${
            isCompact
              ? isPortrait
                ? 'w-full flex-1 p-3.5'
                : 'w-[49%] max-w-[400px] h-full p-3'
              : 'w-full lg:w-[400px] p-5 self-start max-h-[48dvh] lg:max-h-[80vh]'
          }`}
        >
          <div className="flex items-start justify-between gap-3 pb-3.5 border-b border-white/10 shrink-0">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-mono-tech text-[11px] text-[#8d99b0]">
                  {activePreview.chassis} · #{activePreview.number}
                </span>
                {isSignatureAurora && (
                  <Chip tone="gold" className="py-0.5 text-[9px]">
                    Signature Edition
                  </Chip>
                )}
              </div>
              <h2 className="font-hero italic font-black text-xl sm:text-2xl text-white mt-0.5 tracking-wide truncate">
                {activePreview.name}
              </h2>
            </div>

            <div className="text-right shrink-0 flex items-center gap-2">
              {isSignatureAurora && (
                <HelmetBadgeSvg helmet={NR_CHARACTER_PROFILE.helmet} variant="nr" className="w-8 h-8" />
              )}
              <div>
                <div className="text-[9px] uppercase tracking-widest text-[#7f8ba3]">Budget</div>
                <div className="font-mono-tech text-xs font-bold text-[#ffe29b] flex items-center gap-1 justify-end mt-0.5">
                  <Coins className="w-3.5 h-3.5 text-[#f5b942]" strokeWidth={1.8} />
                  <AnimatedNumber value={credits} prefix="Rs " />
                </div>
              </div>
            </div>
          </div>

          <div className="mt-3.5 shrink-0">
            <Tabs
              value={rightTab}
              onChange={setRightTab}
              options={[
                { value: 'specs', label: 'Specifications' },
                { value: 'upgrades', label: 'Upgrades', badge: `${totalUpgradeLevel}/12` },
              ]}
              className="w-full grid grid-cols-2"
            />
          </div>

          <div className="mt-3.5 flex-1 min-h-0 scroll-panel custom-scroll pr-1">
            {rightTab === 'specs' ? (
              <>
                <p className="text-xs text-[#aab5c9] leading-relaxed">{activePreview.tagline}</p>

                <div className="mt-3 flex flex-wrap gap-1.5">
                  <Chip tone="neutral" className="py-0.5 text-[10px]">
                    {activePreview.design.noseStyle} nose
                  </Chip>
                  <Chip tone="neutral" className="py-0.5 text-[10px]">
                    {activePreview.design.sidepodStyle} pods
                  </Chip>
                  <Chip tone="neutral" className="py-0.5 text-[10px]">
                    {activePreview.design.rearWingStyle} wing
                  </Chip>
                </div>

                {/* Segmented animated gauges with delta comparison vs equipped car */}
                <div className="mt-4 space-y-3">
                  <StatBar
                    label="Top Speed"
                    value={upgradedSpecs.topSpeed}
                    delta={diffFromEquipped(upgradedSpecs.topSpeed, equippedSpecs.topSpeed)}
                    color="accent"
                  />
                  <StatBar
                    label="Acceleration"
                    value={upgradedSpecs.acceleration}
                    delta={diffFromEquipped(upgradedSpecs.acceleration, equippedSpecs.acceleration)}
                    color="cyan"
                  />
                  <StatBar
                    label="Handling"
                    value={upgradedSpecs.handling}
                    delta={diffFromEquipped(upgradedSpecs.handling, equippedSpecs.handling)}
                    color="emerald"
                  />
                  <StatBar
                    label="Braking"
                    value={upgradedSpecs.braking}
                    delta={diffFromEquipped(upgradedSpecs.braking, equippedSpecs.braking)}
                    color="gold"
                  />
                  <StatBar
                    label="Downforce"
                    value={upgradedSpecs.downforce}
                    delta={diffFromEquipped(upgradedSpecs.downforce, equippedSpecs.downforce)}
                    color="cyan"
                  />
                </div>

                <div className="mt-4 pt-3.5 border-t border-white/10 grid grid-cols-2 gap-2.5 text-xs">
                  <div className="p-2.5 rounded-lg bg-white/[0.04] border border-white/8">
                    <div className="text-[10px] text-[#7f8ba3] uppercase tracking-wider">Max Speed</div>
                    <div className="font-mono-tech font-bold text-white mt-0.5">
                      {upgradedSpecs.maxSpeedKmh} km/h
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-white/[0.04] border border-white/8">
                    <div className="text-[10px] text-[#7f8ba3] uppercase tracking-wider">0–100 km/h</div>
                    <div className="font-mono-tech font-bold text-white mt-0.5">
                      {upgradedSpecs.zeroToHundredSec} s
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-white/[0.04] border border-white/8">
                    <div className="text-[10px] text-[#7f8ba3] uppercase tracking-wider">Output</div>
                    <div className="font-mono-tech font-bold text-white mt-0.5">
                      {upgradedSpecs.horsepower} HP
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-white/[0.04] border border-white/8">
                    <div className="text-[10px] text-[#7f8ba3] uppercase tracking-wider">Min Weight</div>
                    <div className="font-mono-tech font-bold text-white mt-0.5">
                      {upgradedSpecs.weightKg} kg
                    </div>
                  </div>
                  <div className="col-span-2 p-2.5 rounded-lg bg-white/[0.03] border border-white/8 flex items-center gap-2">
                    <Zap className="w-3.5 h-3.5 text-[#f5b942] shrink-0" />
                    <span className="text-[#d6dceb] truncate">{activePreview.specs.powerUnit}</span>
                  </div>
                </div>

                {/* Brake Bias Tuning Slider */}
                <div className="mt-4 pt-3.5 border-t border-white/10 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-display font-bold text-white">Brake Bias</span>
                    <span className="font-mono-tech font-semibold text-[#7eeeff]">
                      {brakeBias}% F / {100 - brakeBias}% R
                    </span>
                  </div>
                  <input
                    type="range"
                    min={48}
                    max={66}
                    value={brakeBias}
                    onChange={(e) => onUpdateBrakeBias(Number(e.target.value))}
                    className="racing-slider w-full"
                    aria-label="Brake bias percentage"
                    data-testid="garage-brake-bias-slider"
                  />
                  <div className="flex justify-between text-[10px] text-[#7d889f]">
                    <span>48% Rear bite</span>
                    <span>66% Front stable</span>
                  </div>
                </div>

                {/* Driver Helmet Customisation */}
                <div
                  data-testid="garage-helmet-section"
                  className="mt-4 pt-3.5 border-t border-white/10 space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-display font-bold text-xs text-white">Driver Helmet</span>
                    <HelmetBadgeSvg helmet={helmetConfig} className="w-7 h-7" />
                  </div>

                  <div className="flex items-center gap-2">
                    {HELMET_PRESETS.map((preset) => {
                      const active = helmetConfig.presetId === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          data-testid={`helmet-preset-${preset.id}`}
                          aria-label={`Helmet colour ${preset.label}`}
                          onClick={() => {
                            soundEngine.playClick();
                            onUpdateHelmet({ presetId: preset.id });
                          }}
                          style={{ backgroundColor: preset.shell }}
                          className={`w-7 h-7 rounded-full border-2 transition-transform cursor-pointer ${
                            active
                              ? 'border-white scale-110 ring-2 ring-[#ff451f]'
                              : 'border-white/25 hover:scale-105'
                          }`}
                          title={preset.label}
                        />
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-4 gap-1.5">
                    {HELMET_STRIPE_STYLES.map((st) => {
                      const active = helmetConfig.stripeStyle === st.id;
                      return (
                        <button
                          key={st.id}
                          type="button"
                          data-testid={`helmet-stripe-${st.id}`}
                          onClick={() => {
                            soundEngine.playClick();
                            onUpdateHelmet({ stripeStyle: st.id });
                          }}
                          className={`h-7 rounded-lg border text-[11px] font-display font-semibold transition-all cursor-pointer ${
                            active
                              ? 'bg-[#ff3b1f]/20 border-[#ff5a1f] text-white'
                              : 'bg-white/[0.04] border-white/10 text-[#9aa6bc] hover:text-white'
                          }`}
                        >
                          {st.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            ) : (
              <div className="space-y-3">
                {UPGRADE_CATALOG.map((item) => {
                  const level = currentUpgrades[item.key];
                  const isMax = level >= 3;
                  const carCosts = getCarUpgradeCosts(activePreview.id);
                  const nextCost = isMax ? 0 : carCosts[level + 1];
                  const canAfford = !isMax && credits >= nextCost;

                  return (
                    <div
                      key={item.key}
                      className="p-3.5 rounded-xl bg-black/35 border border-white/10 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-display text-sm font-bold text-white flex items-center gap-1.5">
                            <Wrench className="w-3.5 h-3.5 text-[#ff5a1f]" />
                            {item.name}
                          </div>
                          <div className="text-xs text-[#8995ab] mt-0.5">{item.subtitle}</div>
                          <div className="text-[11px] font-semibold text-emerald-400 mt-1">
                            {item.effectText}
                          </div>
                        </div>
                        <span className="font-mono-tech text-xs text-[#7eeeff] font-bold shrink-0">
                          {level}/3
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-1.5">
                        {[1, 2, 3].map((s) => (
                          <div
                            key={s}
                            className={`h-1.5 rounded-full transition-all ${
                              s <= level
                                ? 'bg-[linear-gradient(90deg,#ff1e1e,#ff801f)] shadow-[0_0_8px_rgba(255,75,31,0.45)]'
                                : 'bg-white/[0.1]'
                            }`}
                          />
                        ))}
                      </div>

                      <div className="flex justify-end">
                        <Button
                          size="sm"
                          variant={!unlocked || isMax ? 'secondary' : canAfford ? 'cta' : 'secondary'}
                          disabled={!unlocked || isMax || !canAfford}
                          leftIcon={<ArrowUpCircle className="w-3.5 h-3.5" />}
                          onClick={() => onPurchaseUpgrade(activePreview.id, item.key)}
                        >
                          {!unlocked
                            ? 'Unlock car first'
                            : isMax
                              ? 'Max stage'
                              : `Install (Rs ${nextCost.toLocaleString()})`}
                        </Button>
                      </div>
                    </div>
                  );
                })}

                {totalUpgradeLevel > 0 && (
                  <Button
                    variant="secondary"
                    fullWidth
                    size="sm"
                    leftIcon={<RotateCcw className="w-3.5 h-3.5" />}
                    onClick={() => onRefundUpgrades(activePreview.id)}
                  >
                    Refund upgrades
                  </Button>
                )}
              </div>
            )}
          </div>

          {!unlocked ? (
            <div className="mt-4 space-y-2 shrink-0">
              {isSignatureAurora && !signatureEligible && (
                <div
                  data-testid="aurora-locked-message"
                  className="px-3 py-2 rounded-lg bg-[#241b0c] border border-[#f5b942]/45 text-[11px] text-[#fde68a]"
                >
                  Locked — Finish Story Chapter 6 (Valdora) or reach Rs {price.toLocaleString()} to unlock Scorpian NR20.
                </div>
              )}
              <Button
                variant={canUnlock ? 'gold' : 'secondary'}
                fullWidth
                disabled={!canUnlock}
                leftIcon={<Lock className="w-4 h-4" />}
                onClick={() => {
                  if (onUnlockCar(activePreview.id)) {
                    onSelectCar(activePreview.id);
                  }
                }}
                className={isCompact ? 'min-h-[56px]' : 'h-11'}
              >
                {freeByStory
                  ? 'Unlock (Story Ch6 Reward)'
                  : canUnlock
                    ? `Unlock for Rs ${price.toLocaleString()}`
                    : !signatureEligible
                      ? 'Clear Story Ch6 or Rs 5,000,000'
                      : `Need Rs ${(price - credits).toLocaleString()} more`}
              </Button>
            </div>
          ) : (
            <Button
              variant={isEquipped ? 'secondary' : 'cta'}
              fullWidth
              disabled={isEquipped}
              leftIcon={isEquipped ? <Check className="w-4 h-4 text-emerald-400" /> : undefined}
              onClick={() => onSelectCar(activePreview.id)}
              className={`mt-3 shrink-0 ${isCompact ? 'min-h-[56px]' : 'h-11'} ${
                isEquipped ? 'border-emerald-500/40 text-emerald-300 opacity-100' : ''
              }`}
            >
              {isEquipped ? 'Equipped Car' : 'Equip Car'}
            </Button>
          )}
        </Panel>
      </div>
    </div>
  );
};
