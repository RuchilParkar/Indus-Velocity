import React, { useEffect, useState } from 'react';
import { ArrowRight, FastForward, Trophy } from 'lucide-react';
import { HADES_CHARACTER_PROFILE, NR_CHARACTER_PROFILE } from '../../data/characters';
import { HelmetConfig, StoryDialogueLine } from '../../types/game';
import { HelmetBadgeSvg } from './HelmetBadgeSvg';
import { StoryPortrait } from './StoryPortrait';
import { soundEngine } from '../../audio/soundEngine';

interface StoryCutsceneModalProps {
  title: string;
  subtitle?: string;
  lines: StoryDialogueLine[];
  variant?: 'intro' | 'win' | 'fail' | 'epilogue';
  unlockBanner?: string;
  confirmLabel?: string;
  helmetConfig?: HelmetConfig;
  onComplete: () => void;
  onSkip: () => void;
}

export const StoryCutsceneModal: React.FC<StoryCutsceneModalProps> = ({
  title,
  subtitle,
  lines,
  variant = 'intro',
  unlockBanner,
  confirmLabel = 'Continue',
  helmetConfig,
  onComplete,
  onSkip,
}) => {
  const safeLines = lines.length > 0 ? lines : [{ speaker: 'NR' as const, text: '' }];
  const [lineIndex, setLineIndex] = useState(0);
  const [typedCount, setTypedCount] = useState(0);

  const currentLine = safeLines[Math.min(lineIndex, safeLines.length - 1)];
  const isFinishedTyping = typedCount >= currentLine.text.length;
  const isLastLine = lineIndex >= safeLines.length - 1;

  // Reset cursor when opening a new cutscene or advancing a line
  useEffect(() => {
    setLineIndex(0);
    setTypedCount(0);
  }, [lines, variant, title]);

  useEffect(() => {
    if (typedCount >= currentLine.text.length) return;
    const timer = window.setTimeout(() => {
      setTypedCount((c) => Math.min(currentLine.text.length, c + 1));
    }, 22);
    return () => window.clearTimeout(timer);
  }, [typedCount, currentLine.text]);

  const handleAdvance = () => {
    soundEngine.unlock();
    soundEngine.playClick();
    if (!isFinishedTyping) {
      setTypedCount(currentLine.text.length);
      return;
    }
    if (!isLastLine) {
      setLineIndex((idx) => idx + 1);
      setTypedCount(0);
      return;
    }
    onComplete();
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        handleAdvance();
      } else if (e.code === 'Escape') {
        e.preventDefault();
        soundEngine.playClick();
        onSkip();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const isNr = currentLine.speaker === 'NR';
  const isPitWall = currentLine.speaker === 'PIT WALL';
  const isEpilogue = variant === 'epilogue';
  const accentText = isPitWall
    ? 'text-[#2DD4BF]'
    : isNr
      ? 'text-[#2DD4BF]'
      : 'text-[#FB923C]';
  const accentBadge = isPitWall
    ? 'bg-[#0F172A] border-[#14B8A6]/40 text-[#5EEAD4]'
    : isNr
      ? 'bg-[#14B8A6]/15 border-[#14B8A6]/45 text-[#5EEAD4]'
      : 'bg-[#F97316]/15 border-[#F97316]/45 text-[#FDBA74]';

  // Epilogue highlights Nr's teal helmet; otherwise applies player's custom helmet on Nr's speaker badge when customized
  const activeHelmet = isNr
    ? isEpilogue
      ? NR_CHARACTER_PROFILE.helmet
      : helmetConfig ?? NR_CHARACTER_PROFILE.helmet
    : HADES_CHARACTER_PROFILE.helmet;

  return (
    <div
      data-testid="story-cutscene-modal"
      style={{
        paddingTop: 'max(10px, env(safe-area-inset-top))',
        paddingRight: 'max(14px, env(safe-area-inset-right))',
        paddingBottom: 'max(10px, env(safe-area-inset-bottom))',
        paddingLeft: 'max(14px, env(safe-area-inset-left))',
      }}
      className={`fixed inset-0 z-50 flex flex-col justify-between ${
        isEpilogue
          ? 'bg-[radial-gradient(ellipse_at_top,rgba(20,184,166,0.18),rgba(250,204,21,0.12)_35%,rgba(10,11,14,0.97)_68%)]'
          : 'bg-[#07080B]/92 backdrop-blur-md'
      }`}
    >
      {/* Top Bar: Chapter Header + Skip */}
      <div className="max-w-4xl w-full mx-auto flex items-center justify-between gap-3 shrink-0">
        <div className="min-w-0">
          <div className="text-[11px] font-mono-tech uppercase tracking-wider text-[#9CA3AF] truncate">
            {title}
          </div>
          {subtitle && (
            <div className="text-xs text-[#6E7685] truncate hidden sm:block">{subtitle}</div>
          )}
        </div>

        <button
          type="button"
          data-testid="story-cutscene-skip"
          onClick={() => {
            soundEngine.playClick();
            onSkip();
          }}
          className="touch-control min-h-[44px] min-w-[84px] px-4 rounded-lg bg-[#14171E] hover:bg-[#1E222D] border border-white/15 text-xs font-semibold text-[#D1D5DB] flex items-center justify-center gap-1.5 cursor-pointer shrink-0 active:scale-95"
        >
          <span>Skip</span>
          <FastForward className="w-3.5 h-3.5" strokeWidth={1.8} />
        </button>
      </div>

      {/* Center Podium Crest for Ch6 Epilogue */}
      <div className="max-w-4xl w-full mx-auto flex-1 flex flex-col justify-center min-h-0 py-2">
        {isEpilogue && (
          <div className="mb-2 sm:mb-4 flex items-center justify-center gap-3">
            <div className="px-4 py-1.5 rounded-full bg-[#211A0E]/90 border border-[#FACC15]/45 flex items-center gap-2.5 shadow-[0_0_24px_rgba(250,204,21,0.2)]">
              <Trophy className="w-4 h-4 text-[#FACC15]" strokeWidth={1.8} />
              <span className="font-display text-xs sm:text-sm font-semibold tracking-wide text-[#FEF08A]">
                Tokyo Night GP P1 · World Championship Podium
              </span>
              <HelmetBadgeSvg helmet={NR_CHARACTER_PROFILE.helmet} className="w-6 h-6" />
            </div>
          </div>
        )}

        {unlockBanner && (
          <div className="mb-2 sm:mb-3 mx-auto px-4 py-1.5 rounded-lg bg-[#1C140F] border border-[#F97316]/50 text-xs font-semibold text-[#FDBA74] text-center">
            {unlockBanner}
          </div>
        )}

        {/* Landscape-friendly Dialogue Panel */}
        <div
          onClick={handleAdvance}
          className="paddock-panel border border-white/15 p-3.5 sm:p-6 flex items-center gap-4 sm:gap-6 cursor-pointer select-none shadow-[0_20px_50px_rgba(0,0,0,0.65)]"
        >
          <StoryPortrait
            speaker={currentLine.speaker}
            expression={currentLine.expression}
            helmetConfig={isEpilogue ? NR_CHARACTER_PROFILE.helmet : helmetConfig}
            size="lg"
          />

          <div className="flex-1 min-w-0 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className={`px-2.5 py-0.5 rounded border text-[11px] font-mono-tech font-bold uppercase tracking-wider ${accentBadge}`}
                >
                  {isPitWall
                    ? 'Pit Wall'
                    : isNr
                      ? NR_CHARACTER_PROFILE.name
                      : HADES_CHARACTER_PROFILE.name}
                </span>
                {!isPitWall && <HelmetBadgeSvg helmet={activeHelmet} className="w-6 h-6" />}
              </div>

              <div className="flex items-center gap-1.5">
                {safeLines.map((_, idx) => (
                  <span
                    key={idx}
                    className={`h-1.5 rounded-full transition-all ${
                      idx === lineIndex
                        ? `w-4 ${isPitWall ? 'bg-[#2DD4BF]' : isNr ? 'bg-[#14B8A6]' : 'bg-[#F97316]'}`
                        : idx < lineIndex
                          ? 'w-1.5 bg-white/40'
                          : 'w-1.5 bg-white/15'
                    }`}
                  />
                ))}
              </div>
            </div>

            <p
              data-testid="story-cutscene-text"
              className="font-display text-base sm:text-xl font-medium leading-snug text-[#F4F5F7] min-h-[3.2rem] sm:min-h-[4rem]"
            >
              &ldquo;{currentLine.text.slice(0, typedCount)}
              {!isFinishedTyping && (
                <span
                  className={`inline-block w-0.5 h-4 sm:h-5 ml-0.5 align-middle animate-pulse ${accentText} bg-current`}
                />
              )}
              {isFinishedTyping && '\u201D'}
            </p>

            <div className="flex items-center justify-between gap-3 pt-1">
              <span className="text-[11px] text-[#6E7685] hidden sm:inline">
                {isFinishedTyping ? 'Tap or press Next to continue' : 'Tap to reveal'}
              </span>

              <button
                type="button"
                data-testid="story-cutscene-next"
                onClick={(e) => {
                  e.stopPropagation();
                  handleAdvance();
                }}
                className="touch-control ml-auto min-h-[48px] px-5 sm:px-6 rounded-lg bg-[#E10600] hover:bg-[#C90600] text-white text-xs sm:text-sm font-semibold flex items-center gap-2 cursor-pointer active:scale-95"
              >
                <span>
                  {!isFinishedTyping ? 'Reveal' : isLastLine ? confirmLabel : 'Next'}
                </span>
                <ArrowRight className="w-4 h-4" strokeWidth={1.8} />
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="h-1 shrink-0" />
    </div>
  );
};
