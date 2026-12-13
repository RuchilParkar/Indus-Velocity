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
import { CarUpgrades, FormulaCar, HelmetConfig, UpgradeCategory } from '../../types/game';
import { HelmetBadgeSvg } from '../story/HelmetBadgeSvg';
import { soundEngine } from '../../audio/soundEngine';

interface GarageViewProps {
  selectedCarId: string;
  previewCarId: string;
  credits: number;
  helmetConfig: HelmetConfig;
  brakeBias: number;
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
}

interface StatBarProps {
  label: string;
  baseValue: number;
  effectiveValue: number;
}

const StatBar: React.FC<StatBarProps> = ({ label, baseValue, effectiveValue }) => {
  const bonus = effectiveValue - baseValue;
  return (
    <div>
      <div className="flex items-center justify-between text-xs mb-1.5">
        <span className="text-[#A1A7B3]">{label}</span>
        <span className="font-mono-tech font-medium text-[#F4F5F7]">
          {effectiveValue}
          <span className="text-[#6E7685]">/100</span>
          {bonus > 0 && <span className="ml-1.5 text-emerald-400">+{bonus}</span>}
        </span>
      </div>
      <div className="h-1.5 rounded-sm bg-[#1F232D] overflow-hidden flex">
        <div
          className="h-full bg-[#E10600] transition-colors"
          style={{ width: `${baseValue}%` }}
        />
        {bonus > 0 && (
          <div
            className="h-full bg-emerald-400 transition-colors"
            style={{ width: `${bonus}%` }}
          />
        )}
      </div>
    </div>
  );
};

export const GarageView: React.FC<GarageViewProps> = ({
  selectedCarId,
  previewCarId,
  credits,
  helmetConfig,
  brakeBias,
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
}) => {
  const [rightTab, setRightTab] = useState<'specs' | 'upgrades'>('specs');

  const activePreview: FormulaCar =
    FORMULA_CARS.find((c) => c.id === previewCarId) ?? FORMULA_CARS[0];
  const isEquipped = activePreview.id === selectedCarId;
  const unlocked = isCarUnlocked(activePreview.id);
  const price = activePreview.priceCredits ?? 0;
  const isSignatureAurora = Boolean(activePreview.design.isAuroraSignature);
  const signatureEligible = !isSignatureAurora || storyCh6Completed || credits >= price;
  const canUnlock = !unlocked && signatureEligible && credits >= price;
  const currentUpgrades = getCarUpgrades(activePreview.id);
  const upgradedSpecs = getUpgradedCarSpecs(activePreview.specs, currentUpgrades);
  const totalUpgradeLevel =
    currentUpgrades.engine +
    currentUpgrades.aero +
    currentUpgrades.chassis +
    currentUpgrades.brakes;

  return (
    <div
      data-testid={isCompact ? 'garage-mobile-layout' : 'garage-desktop-layout'}
      className={`relative z-10 flex-1 flex flex-col justify-between pointer-events-none min-h-0 overflow-hidden ${
        isCompact ? 'px-2.5 py-2' : 'px-3.5 sm:px-6 md:px-8 py-3 sm:py-5'
      }`}
    >
      <div
        className={`max-w-7xl w-full mx-auto flex-1 flex min-h-0 items-stretch ${
          isCompact
            ? isPortrait
              ? 'flex-col justify-between gap-2'
              : 'flex-row justify-between gap-2.5'
            : 'flex-col lg:flex-row justify-between gap-3 sm:gap-6'
        }`}
      >
        {/* Car List + Open 3D Orbit Stage */}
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
              isCompact
                ? 'w-full'
                : 'w-full lg:w-72 lg:shrink lg:max-h-[72vh]'
            }`}
          >
            {!isCompact && (
              <div className="text-xs font-medium text-[#A1A7B3] mb-1.5 sm:mb-2 shrink-0 flex items-center justify-between">
                <span>Formula cars ({FORMULA_CARS.length})</span>
                <span className="lg:hidden text-[11px] text-[#6E7685]">Swipe car list · Drag car to orbit</span>
              </div>
            )}
            <div
              className={`flex ${
                isCompact
                  ? 'flex-row overflow-x-auto scroll-panel pb-1 gap-2'
                  : 'flex-row lg:flex-col overflow-x-auto lg:overflow-y-auto custom-scroll pb-1 lg:pb-0 lg:pr-1 gap-2 lg:gap-0 lg:space-y-2'
              }`}
            >
              {FORMULA_CARS.map((car) => {
                const isSelected = car.id === selectedCarId;
                const isInspected = car.id === previewCarId;
                const carUnlocked = isCarUnlocked(car.id);
                const upg = getCarUpgrades(car.id);
                const stageSum = upg.engine + upg.aero + upg.chassis + upg.brakes;

                return (
                  <button
                    key={car.id}
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      onPreviewCar(car.id);
                    }}
                    onMouseEnter={() => soundEngine.playHover()}
                    className={`shrink-0 rounded-md border text-left transition-colors cursor-pointer ${
                      isCompact
                        ? 'w-44 px-3 py-2 min-h-[48px]'
                        : 'w-56 sm:w-60 lg:w-full px-3.5 py-2.5 lg:py-3'
                    } ${
                      car.design.isAuroraSignature
                        ? isInspected
                          ? 'bg-[#1D1910] border-[#C9A227] shadow-[0_0_18px_rgba(201,162,39,0.2)]'
                          : 'bg-[#161410]/95 border-[#C9A227]/45 hover:border-[#C9A227]'
                        : isInspected
                          ? 'bg-[#181B22] border-[#E10600]'
                          : 'bg-[#12141A]/90 border-white/[0.07] hover:border-white/[0.16]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-1 h-6 rounded-sm shrink-0"
                          style={{
                            backgroundColor: car.design.isAuroraSignature
                              ? '#C9A227'
                              : car.design.isHadesPrototype
                                ? '#FF5A1F'
                                : car.design.isHyperPrototype
                                  ? '#D90400'
                                  : car.livery.primary,
                          }}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1">
                            <span className="text-xs sm:text-sm font-semibold text-[#F4F5F7] truncate">
                              {car.name}
                            </span>
                            {car.design.isAuroraSignature && (
                              <span
                                data-testid="garage-signature-badge"
                                className="px-1 py-0.5 rounded bg-[#C9A227] text-[#111216] text-[8px] font-mono-tech font-bold uppercase shrink-0"
                              >
                                Sig
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-[#8E95A3] truncate">
                            {isSelected ? (
                              <span className="text-[#E10600] font-medium">Active</span>
                            ) : !carUnlocked ? (
                              <span className="text-[#D4AF37] font-mono-tech">
                                Rs {(car.priceCredits ?? 0).toLocaleString()}
                              </span>
                            ) : (
                              car.team
                            )}
                            {stageSum > 0 && (
                              <span className="ml-1 text-emerald-400 font-mono-tech">+{stageSum}</span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Open 3D Stage & Orbit Hint */}
          <div className="flex-1 min-h-[60px] flex flex-col items-center justify-end pb-1 pointer-events-none">
            <div className="hidden lg:flex items-center gap-2 px-3.5 py-2 rounded-md bg-[#12141A]/85 border border-white/[0.08] text-xs text-[#A1A7B3]">
              <MoveHorizontal className="w-4 h-4 text-[#6E7685]" strokeWidth={1.5} />
              <span>Drag viewport to orbit chassis</span>
            </div>
            {isCompact && (
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#12141A]/75 border border-white/[0.08] text-[10px] text-[#A1A7B3]">
                <MoveHorizontal className="w-3 h-3 text-[#8E95A3]" />
                <span>Drag to orbit</span>
              </div>
            )}
          </div>
        </div>

        {/* Right / Bottom Inspector Panel with Inner Scroll & Docked 56px CTA */}
        <div
          className={`pointer-events-auto paddock-panel flex flex-col shrink-0 min-h-0 ${
            isCompact
              ? isPortrait
                ? 'w-full flex-1 p-3.5'
                : 'w-[48%] max-w-[390px] h-full p-3'
              : 'w-full lg:w-96 p-4 sm:p-5 self-start max-h-[45dvh] lg:max-h-[76vh]'
          } ${isSignatureAurora ? 'border border-[#C9A227]/60' : ''}`}
        >
          <div className="flex items-start justify-between gap-3 pb-3.5 border-b border-white/[0.07] shrink-0">
            <div>
              <div className="font-mono-tech text-xs text-[#6E7685] flex items-center gap-2">
                <span>
                  {activePreview.chassis} · #{activePreview.number}
                </span>
                {isSignatureAurora && (
                  <span className="px-1.5 py-0.5 rounded bg-[#C9A227]/20 border border-[#C9A227]/60 text-[#C9A227] text-[9px] font-bold uppercase">
                    Signature Edition
                  </span>
                )}
              </div>
              <h2 className="font-display text-2xl font-semibold text-[#F4F5F7] mt-0.5">
                {activePreview.name}
              </h2>
            </div>

            <div className="text-right shrink-0 flex items-center gap-2">
              {isSignatureAurora && (
                <HelmetBadgeSvg helmet={NR_CHARACTER_PROFILE.helmet} variant="nr" className="w-8 h-8" />
              )}
              <div>
                <div className="text-[11px] text-[#6E7685]">Budget</div>
                <div className="font-mono-tech text-xs font-medium text-[#F4F5F7] flex items-center gap-1 justify-end mt-0.5">
                  <Coins className="w-3.5 h-3.5 text-[#6E7685]" strokeWidth={1.5} />
                  Rs {credits.toLocaleString()}
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 mt-3.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                setRightTab('specs');
              }}
              className={`h-9 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                rightTab === 'specs'
                  ? 'bg-[#1F232D] border-white/[0.2] text-[#F4F5F7]'
                  : 'bg-[#12141A] border-white/[0.07] text-[#A1A7B3] hover:text-[#F4F5F7]'
              }`}
            >
              Specifications
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                setRightTab('upgrades');
              }}
              className={`h-9 rounded-md text-xs font-medium border flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                rightTab === 'upgrades'
                  ? 'bg-[#1F232D] border-white/[0.2] text-[#F4F5F7]'
                  : 'bg-[#12141A] border-white/[0.07] text-[#A1A7B3] hover:text-[#F4F5F7]'
              }`}
            >
              <Wrench className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>Upgrades ({totalUpgradeLevel}/12)</span>
            </button>
          </div>

          <div className="mt-3 flex-1 min-h-0 scroll-panel custom-scroll pr-1">
            {rightTab === 'specs' ? (
              <>
                <p className="text-xs text-[#A1A7B3] leading-relaxed">{activePreview.tagline}</p>

                <div className="mt-3 flex flex-wrap gap-1.5">
                  <span className="px-2 py-0.5 rounded bg-[#181B22] border border-white/[0.06] text-[11px] font-mono-tech text-[#A1A7B3]">
                    {activePreview.design.noseStyle} nose
                  </span>
                  <span className="px-2 py-0.5 rounded bg-[#181B22] border border-white/[0.06] text-[11px] font-mono-tech text-[#A1A7B3]">
                    {activePreview.design.sidepodStyle} pods
                  </span>
                  <span className="px-2 py-0.5 rounded bg-[#181B22] border border-white/[0.06] text-[11px] font-mono-tech text-[#A1A7B3]">
                    {activePreview.design.rearWingStyle} wing
                  </span>
                </div>

                <div className="mt-4 space-y-3">
                  <StatBar
                    label="Top speed"
                    baseValue={activePreview.specs.topSpeed}
                    effectiveValue={upgradedSpecs.topSpeed}
                  />
                  <StatBar
                    label="Acceleration"
                    baseValue={activePreview.specs.acceleration}
                    effectiveValue={upgradedSpecs.acceleration}
                  />
                  <StatBar
                    label="Handling"
                    baseValue={activePreview.specs.handling}
                    effectiveValue={upgradedSpecs.handling}
                  />
                  <StatBar
                    label="Braking"
                    baseValue={activePreview.specs.braking}
                    effectiveValue={upgradedSpecs.braking}
                  />
                  <StatBar
                    label="Downforce"
                    baseValue={activePreview.specs.downforce}
                    effectiveValue={upgradedSpecs.downforce}
                  />
                </div>

                <div className="mt-4 pt-3.5 border-t border-white/[0.07] grid grid-cols-2 gap-y-3 gap-x-4 text-xs">
                  <div>
                    <div className="text-[#6E7685]">Max velocity</div>
                    <div className="font-mono-tech font-medium text-[#F4F5F7] mt-0.5">
                      {upgradedSpecs.maxSpeedKmh} km/h
                    </div>
                  </div>
                  <div>
                    <div className="text-[#6E7685]">0–100 km/h</div>
                    <div className="font-mono-tech font-medium text-[#F4F5F7] mt-0.5">
                      {upgradedSpecs.zeroToHundredSec} s
                    </div>
                  </div>
                  <div>
                    <div className="text-[#6E7685]">Output</div>
                    <div className="font-mono-tech font-medium text-[#F4F5F7] mt-0.5">
                      {upgradedSpecs.horsepower} HP
                    </div>
                  </div>
                  <div>
                    <div className="text-[#6E7685]">Min weight</div>
                    <div className="font-mono-tech font-medium text-[#F4F5F7] mt-0.5">
                      {upgradedSpecs.weightKg} kg
                    </div>
                  </div>
                  <div className="col-span-2">
                    <div className="text-[#6E7685]">Power unit</div>
                    <div className="text-[#F4F5F7] flex items-center gap-1.5 mt-0.5">
                      <Zap className="w-3.5 h-3.5 text-[#6E7685]" strokeWidth={1.5} />
                      <span>{activePreview.specs.powerUnit}</span>
                    </div>
                  </div>
                </div>

                {/* Brake Bias Tuning Slider */}
                <div className="mt-4 pt-3.5 border-t border-white/[0.07] space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#F4F5F7]">Brake bias</span>
                    <span className="font-mono-tech font-medium text-[#A1A7B3]">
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
                  <div className="flex justify-between text-[10px] text-[#6E7685]">
                    <span>48% Rear bite (eager turn-in)</span>
                    <span>66% Front stable</span>
                  </div>
                </div>

                {/* Compact Driver Helmet Customisation */}
                <div
                  data-testid="garage-helmet-section"
                  className="mt-4 pt-3.5 border-t border-white/[0.07] space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#F4F5F7]">Driver helmet</span>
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
                              ? 'border-white scale-110 ring-2 ring-[#E10600]'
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
                          className={`h-7 rounded border text-[11px] font-medium transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#1D202A] border-[#E10600] text-[#F4F5F7]'
                              : 'bg-[#14171E] border-white/[0.07] text-[#A1A7B3] hover:text-[#F4F5F7]'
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
                      className="p-3.5 rounded-md bg-[#14171E] border border-white/[0.07] space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-sm font-semibold text-[#F4F5F7]">{item.name}</div>
                          <div className="text-xs text-[#6E7685] mt-0.5">{item.subtitle}</div>
                          <div className="text-[11px] font-medium text-emerald-400 mt-1">
                            {item.effectText}
                          </div>
                        </div>
                        <span className="font-mono-tech text-xs text-[#A1A7B3] shrink-0">
                          {level}/3
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-1.5">
                        {[1, 2, 3].map((s) => (
                          <div
                            key={s}
                            className={`h-1 rounded-sm ${
                              s <= level ? 'bg-[#E10600]' : 'bg-[#232732]'
                            }`}
                          />
                        ))}
                      </div>

                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={!unlocked || isMax || !canAfford}
                          onClick={() => {
                            soundEngine.playClick();
                            onPurchaseUpgrade(activePreview.id, item.key);
                          }}
                          className={`flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium border transition-colors ${
                            !unlocked
                              ? 'bg-[#181B22] border-white/[0.07] text-[#6E7685] cursor-not-allowed'
                              : isMax
                                ? 'bg-[#17211A] border-emerald-500/30 text-emerald-400 cursor-default'
                                : canAfford
                                  ? 'bg-[#E10600] hover:bg-[#C90600] border-[#E10600] text-[#F4F5F7] cursor-pointer'
                                  : 'bg-[#181B22] border-white/[0.07] text-[#6E7685] cursor-not-allowed'
                          }`}
                        >
                          <ArrowUpCircle className="w-3.5 h-3.5" strokeWidth={1.5} />
                          <span>
                            {!unlocked
                              ? 'Unlock car first'
                              : isMax
                                ? 'Max stage'
                                : `Install (Rs ${nextCost.toLocaleString()})`}
                          </span>
                        </button>
                      </div>
                    </div>
                  );
                })}

                {totalUpgradeLevel > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      onRefundUpgrades(activePreview.id);
                    }}
                    className="w-full h-9 px-3 rounded-md bg-[#14171E] hover:bg-[#1C2029] border border-white/[0.08] text-xs font-medium text-[#A1A7B3] hover:text-[#F4F5F7] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.5} />
                    <span>Refund upgrades</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {!unlocked ? (
            <div className="mt-4 space-y-2 shrink-0">
              {isSignatureAurora && !signatureEligible && (
                <div
                  data-testid="aurora-locked-message"
                  className="px-3 py-2 rounded-md bg-[#1C1810] border border-[#C9A227]/45 text-[11px] text-[#FDE68A]"
                >
                  Locked — Finish Story Chapter 6 (Valdora) or accumulate Rs {price.toLocaleString()} to unlock Solaris Aurora NR-27.
                </div>
              )}
              <button
                type="button"
                disabled={!canUnlock}
                onClick={() => {
                  soundEngine.playClick();
                  if (onUnlockCar(activePreview.id)) {
                    onSelectCar(activePreview.id);
                  }
                }}
                className={`w-full rounded-md text-sm font-semibold flex items-center justify-center gap-2 transition-colors ${
                  isCompact ? 'min-h-[56px]' : 'h-10'
                } ${
                  canUnlock
                    ? 'bg-[#C9A227] hover:bg-[#B8921F] text-[#0A0B0E] cursor-pointer'
                    : 'bg-[#181B22] border border-white/[0.08] text-[#8E95A3] cursor-not-allowed'
                }`}
              >
                <Lock className="w-4 h-4" strokeWidth={1.5} />
                <span>
                  {canUnlock
                    ? `Unlock for Rs ${price.toLocaleString()}`
                    : !signatureEligible
                      ? 'Clear Story Ch6 or reach Rs 5,000,000'
                      : `Need Rs ${(price - credits).toLocaleString()} more (Rs ${price.toLocaleString()})`}
                </span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={isEquipped}
              onClick={() => {
                soundEngine.playClick();
                onSelectCar(activePreview.id);
              }}
              className={`mt-3 w-full rounded-md text-sm font-semibold flex items-center justify-center gap-2 transition-colors shrink-0 ${
                isCompact ? 'min-h-[56px]' : 'h-10'
              } ${
                isEquipped
                  ? 'bg-[#17211A] text-emerald-400 border border-emerald-500/30 cursor-default'
                  : 'bg-[#E10600] hover:bg-[#C90600] text-[#F4F5F7] cursor-pointer'
              }`}
            >
              {isEquipped ? (
                <>
                  <Check className="w-4 h-4" strokeWidth={1.5} />
                  <span>Selected car</span>
                </>
              ) : (
                <span>Select car</span>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
