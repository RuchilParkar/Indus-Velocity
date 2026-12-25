import React, { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, FastForward, MapPin, Phone, Radio, Sparkles, Trophy } from 'lucide-react';
import { getSpeakerVisualMeta, NR_CHARACTER_PROFILE } from '../../data/characters';
import {
  GraphicsQuality,
  HelmetConfig,
  StoryChoiceOption,
  StoryDialogueLine,
  StoryExplorableSection,
  StoryMood,
} from '../../types/game';
import { HelmetBadgeSvg } from './HelmetBadgeSvg';
import { StoryPortrait } from './StoryPortrait';
import { soundEngine } from '../../audio/soundEngine';

interface StoryCutsceneModalProps {
  title: string;
  subtitle?: string;
  lines: StoryDialogueLine[];
  variant?: 'intro' | 'event' | 'win' | 'fail' | 'epilogue' | 'post-credits' | 'trial-end';
  unlockBanner?: string;
  confirmLabel?: string;
  helmetConfig?: HelmetConfig;
  graphicsQuality?: GraphicsQuality;
  musicMood?: StoryMood;
  skipDialogueRecap?: string;
  choicePrompt?: {
    prompt: string;
    options: StoryChoiceOption[];
  };
  explorableSections?: StoryExplorableSection[];
  onComplete: () => void;
  onSkip: () => void;
}

const SCENE_BACKDROPS: Record<NonNullable<StoryDialogueLine['sceneMood']>, string> = {
  storm: 'radial-gradient(ellipse at 50% 15%, rgba(56, 189, 248, 0.16), rgba(8, 12, 20, 0.96) 70%)',
  podium: 'radial-gradient(ellipse at 50% 10%, rgba(201, 162, 39, 0.24), rgba(245, 242, 234, 0.06) 34%, rgba(9, 10, 14, 0.97) 72%)',
  garage: 'radial-gradient(ellipse at 25% 20%, rgba(201, 162, 39, 0.16), rgba(14, 16, 22, 0.96) 70%)',
  grid: 'radial-gradient(ellipse at 70% 15%, rgba(179, 38, 30, 0.20), rgba(10, 11, 15, 0.96) 68%)',
  motorhome: 'radial-gradient(ellipse at 75% 20%, rgba(148, 163, 184, 0.14), rgba(9, 10, 13, 0.97) 70%)',
  balcony: 'radial-gradient(ellipse at 40% 20%, rgba(62, 92, 118, 0.22), rgba(10, 12, 18, 0.96) 72%)',
  street: 'radial-gradient(ellipse at 55% 20%, rgba(56, 189, 248, 0.14), rgba(11, 13, 18, 0.96) 72%)',
  medical: 'radial-gradient(ellipse at 50% 18%, rgba(226, 232, 240, 0.12), rgba(11, 14, 19, 0.96) 70%)',
  hotel: 'radial-gradient(ellipse at 45% 20%, rgba(201, 162, 39, 0.16), rgba(12, 13, 18, 0.96) 70%)',
  corridor: 'radial-gradient(ellipse at 50% 25%, rgba(179, 38, 30, 0.15), rgba(6, 7, 10, 0.98) 72%)',
  black: 'linear-gradient(180deg, #040406 0%, #090A0D 100%)',
};

export const StoryCutsceneModal: React.FC<StoryCutsceneModalProps> = ({
  title,
  subtitle,
  lines,
  variant = 'intro',
  unlockBanner,
  confirmLabel = 'Continue',
  helmetConfig,
  graphicsQuality = 'Medium',
  musicMood,
  skipDialogueRecap,
  choicePrompt,
  explorableSections,
  onComplete,
  onSkip,
}) => {
  const hasExplorables = Boolean(explorableSections && explorableSections.length > 0);
  const [phase, setPhase] = useState<'dialogue' | 'choice' | 'nightmare' | 'declined' | 'explorable' | 'recap'>(
    skipDialogueRecap && !choicePrompt && !hasExplorables
      ? 'recap'
      : hasExplorables && lines.length === 0
        ? 'explorable'
        : 'dialogue'
  );
  const [activeLines, setActiveLines] = useState<StoryDialogueLine[]>(
    lines.length > 0
      ? lines
      : hasExplorables && explorableSections
        ? explorableSections[0].lines
        : [{ speaker: 'NARRATOR', text: subtitle || title }]
  );
  const [lineIndex, setLineIndex] = useState(0);
  const [typedCount, setTypedCount] = useState(0);
  const [selectedChoiceIdx, setSelectedChoiceIdx] = useState<0 | 1>(1); // default focus on DECLINE
  const [nightmareSeen, setNightmareSeen] = useState(false);
  const [explorableIdx, setExplorableIdx] = useState(0);
  const [visitedExplorables, setVisitedExplorables] = useState<string[]>(() =>
    explorableSections && explorableSections.length > 0 ? [explorableSections[0].id] : []
  );

  // Sync fresh props when cutscene switches
  useEffect(() => {
    if (skipDialogueRecap && !choicePrompt && !hasExplorables) {
      setPhase('recap');
    } else if (hasExplorables && explorableSections && lines.length === 0) {
      setPhase('explorable');
      setExplorableIdx(0);
      setActiveLines(explorableSections[0].lines);
      setVisitedExplorables([explorableSections[0].id]);
    } else {
      setPhase('dialogue');
      setActiveLines(lines.length > 0 ? lines : [{ speaker: 'NARRATOR', text: subtitle || title }]);
    }
    setLineIndex(0);
    setTypedCount(0);
    setNightmareSeen(false);
    setSelectedChoiceIdx(1);
  }, [title, subtitle, lines, variant, choicePrompt, explorableSections, hasExplorables, skipDialogueRecap]);

  // Procedural story mood music & stings
  useEffect(() => {
    if (musicMood) {
      soundEngine.startStoryMusic(musicMood);
    }
    if (variant === 'epilogue') {
      soundEngine.playStorySting('podium');
    }
    return () => {
      if (musicMood) {
        soundEngine.stopStoryMusic();
      }
    };
  }, [musicMood, variant]);

  const safeLines = activeLines.length > 0 ? activeLines : [{ speaker: 'NR' as const, text: '' }];
  const currentLine = safeLines[Math.min(lineIndex, safeLines.length - 1)];
  const isFinishedTyping = typedCount >= currentLine.text.length;
  const isLastLine = lineIndex >= safeLines.length - 1;

  useEffect(() => {
    if (phase === 'choice' || phase === 'recap') return;
    if (typedCount >= currentLine.text.length) return;
    const timer = window.setTimeout(() => {
      setTypedCount((c) => Math.min(currentLine.text.length, c + 1));
    }, 18);
    return () => window.clearTimeout(timer);
  }, [typedCount, currentLine.text, phase]);

  const handleChooseOption = (option: StoryChoiceOption) => {
    soundEngine.unlock();
    soundEngine.playClick();
    setActiveLines(option.lines);
    setLineIndex(0);
    setTypedCount(0);
    if (option.returnsToChoice) {
      soundEngine.playStorySting('crash');
      setPhase('nightmare');
    } else {
      setPhase('declined');
    }
  };

  const handleSelectExplorable = (idx: number) => {
    if (!explorableSections || !explorableSections[idx]) return;
    soundEngine.unlock();
    soundEngine.playClick();
    const sec = explorableSections[idx];
    setExplorableIdx(idx);
    setActiveLines(sec.lines);
    setLineIndex(0);
    setTypedCount(0);
    setVisitedExplorables((prev) => (prev.includes(sec.id) ? prev : [...prev, sec.id]));
  };

  const handleAdvance = () => {
    soundEngine.unlock();
    soundEngine.playClick();

    if (phase === 'recap') {
      onComplete();
      return;
    }

    if (phase === 'choice') {
      if (choicePrompt) {
        handleChooseOption(choicePrompt.options[selectedChoiceIdx]);
      }
      return;
    }

    if (!isFinishedTyping) {
      setTypedCount(currentLine.text.length);
      return;
    }

    if (!isLastLine) {
      setLineIndex((idx) => idx + 1);
      setTypedCount(0);
      return;
    }

    // End of current line list
    if (phase === 'dialogue' && choicePrompt) {
      setPhase('choice');
      return;
    }
    if (phase === 'nightmare') {
      setNightmareSeen(true);
      setPhase('choice');
      return;
    }
    if (phase === 'explorable' && explorableSections) {
      if (explorableIdx + 1 < explorableSections.length) {
        handleSelectExplorable(explorableIdx + 1);
        return;
      }
    }

    onComplete();
  };

  const handleSkipPress = () => {
    soundEngine.unlock();
    soundEngine.playClick();
    if (phase === 'dialogue' && choicePrompt) {
      setPhase('choice');
      return;
    }
    if (phase === 'nightmare') {
      setNightmareSeen(true);
      setPhase('choice');
      return;
    }
    if (phase === 'choice') {
      return;
    }
    onSkip();
  };

  // Keyboard navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'ArrowUp') {
        if (phase === 'choice') {
          e.preventDefault();
          setSelectedChoiceIdx(0);
        } else if (phase === 'explorable' && explorableSections && explorableIdx > 0) {
          e.preventDefault();
          handleSelectExplorable(explorableIdx - 1);
        }
      } else if (e.code === 'ArrowRight' || e.code === 'ArrowDown') {
        if (phase === 'choice') {
          e.preventDefault();
          setSelectedChoiceIdx(1);
        } else if (phase === 'explorable' && explorableSections && explorableIdx + 1 < explorableSections.length) {
          e.preventDefault();
          handleSelectExplorable(explorableIdx + 1);
        }
      } else if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        handleAdvance();
      } else if (e.code === 'Escape') {
        e.preventDefault();
        handleSkipPress();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  // Gamepad polling (A = Next/Select, B = Skip, D-pad Left/Right = switch choice/scene)
  useEffect(() => {
    let lastButtons: Record<number, boolean> = {};
    let raf = 0;
    const poll = () => {
      const pads = typeof navigator.getGamepads === 'function' ? navigator.getGamepads() : [];
      const pad = pads?.[0];
      if (pad) {
        const edge = (idx: number) => {
          const pressed = Boolean(pad.buttons[idx]?.pressed);
          const triggered = pressed && !lastButtons[idx];
          lastButtons[idx] = pressed;
          return triggered;
        };
        if (edge(0) || edge(9)) handleAdvance();
        if (edge(1)) handleSkipPress();
        if (edge(14) || edge(12)) {
          if (phase === 'choice') setSelectedChoiceIdx(0);
          else if (phase === 'explorable' && explorableSections && explorableIdx > 0) {
            handleSelectExplorable(explorableIdx - 1);
          }
        }
        if (edge(15) || edge(13)) {
          if (phase === 'choice') setSelectedChoiceIdx(1);
          else if (phase === 'explorable' && explorableSections && explorableIdx + 1 < explorableSections.length) {
            handleSelectExplorable(explorableIdx + 1);
          }
        }
      }
      raf = requestAnimationFrame(poll);
    };
    raf = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(raf);
  });

  const isLow = graphicsQuality === 'Low';
  const isTitleCard = currentLine.speaker === 'TITLE';
  const isNarrator = currentLine.speaker === 'NARRATOR';
  const speakerMeta = getSpeakerVisualMeta(currentLine.speaker);
  const backdropStyle =
    SCENE_BACKDROPS[currentLine.sceneMood ?? (variant === 'epilogue' ? 'podium' : 'garage')];
  const isEpilogue = variant === 'epilogue';

  return (
    <div
      data-testid="story-cutscene-modal"
      style={{
        height: 'var(--app-height, 100dvh)',
        background: backdropStyle,
        paddingTop: 'max(6px, env(safe-area-inset-top))',
        paddingRight: 'max(14px, env(safe-area-inset-right))',
        paddingBottom: 'max(6px, env(safe-area-inset-bottom))',
        paddingLeft: 'max(14px, env(safe-area-inset-left))',
      }}
      className="fixed inset-0 z-50 flex flex-col justify-between backdrop-blur-md overflow-hidden"
    >
      {/* Animated atmospheric sheen on Medium/High only */}
      {!isLow && variant !== 'post-credits' && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 opacity-25 transition-opacity duration-1000"
          style={{
            background:
              currentLine.sceneMood === 'storm'
                ? 'repeating-linear-gradient(115deg, rgba(186,230,253,0.08) 0px, rgba(186,230,253,0.08) 1px, transparent 1px, transparent 22px)'
                : 'radial-gradient(circle at 80% 25%, rgba(201,162,39,0.12), transparent 45%)',
          }}
        />
      )}

      {/* Letterbox Top Bar + Chapter Header + Skip */}
      <div className="relative z-10 w-full border-b border-white/[0.08] bg-black/55 px-3 py-1.5 sm:py-2.5">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-2">
          <div className="min-w-0 flex items-center gap-2.5">
            {currentLine.sceneLabel && (
              <span className="hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/[0.06] border border-white/10 text-[10px] font-mono-tech uppercase tracking-wider text-[#C9A227] shrink-0">
                <MapPin className="w-3 h-3" />
                {currentLine.sceneLabel}
              </span>
            )}
            <div className="min-w-0">
              <div className="text-[11px] sm:text-xs font-mono-tech uppercase tracking-wider text-[#F5F2EA] truncate">
                {title}
              </div>
              {subtitle && (
                <div className="text-[11px] text-[#8E95A3] truncate hidden sm:block">{subtitle}</div>
              )}
            </div>
          </div>

          {phase !== 'choice' && (
            <button
              type="button"
              data-testid="story-cutscene-skip"
              onClick={handleSkipPress}
              className="touch-control min-h-[40px] sm:min-h-[44px] min-w-[78px] px-3.5 rounded-lg bg-[#14171E] hover:bg-[#1E222D] border border-white/15 text-xs font-semibold text-[#D1D5DB] flex items-center justify-center gap-1.5 cursor-pointer shrink-0 active:scale-95"
            >
              <span>{choicePrompt && phase === 'dialogue' ? 'To choice' : 'Skip'}</span>
              <FastForward className="w-3.5 h-3.5" strokeWidth={1.8} />
            </button>
          )}
        </div>
      </div>

      {/* Main Content Stage */}
      <div className="relative z-10 max-w-5xl w-full mx-auto flex-1 flex flex-col justify-center min-h-0 overflow-y-auto scroll-panel py-1.5 sm:py-3 gap-2">
        {/* Chapter 5 Explorable Scene Tabs */}
        {phase === 'explorable' && explorableSections && (
          <div className="flex items-center justify-center gap-2 flex-wrap shrink-0">
            {explorableSections.map((sec, idx) => {
              const active = idx === explorableIdx;
              const visited = visitedExplorables.includes(sec.id);
              return (
                <button
                  key={sec.id}
                  type="button"
                  data-testid={`story-explorable-${sec.id}`}
                  onClick={() => handleSelectExplorable(idx)}
                  className={`min-h-[40px] px-3 py-1.5 rounded-lg border text-left transition-colors cursor-pointer flex items-center gap-2 ${
                    active
                      ? 'bg-[#C9A227]/18 border-[#C9A227] text-[#F5F2EA]'
                      : 'bg-[#12151D]/90 border-white/10 text-[#9CA3AF] hover:border-white/25'
                  }`}
                >
                  <span className="text-[10px] font-mono-tech uppercase tracking-wider text-[#C9A227]">
                    {sec.badge}
                  </span>
                  <span className="text-xs font-semibold">{sec.title}</span>
                  {visited && <CheckCircle2 className="w-3.5 h-3.5 text-[#C9A227]" />}
                </button>
              );
            })}
          </div>
        )}

        {/* Epilogue Podium Header with NR's Pearl-Gold Crane Helmet */}
        {isEpilogue && (
          <div className="flex items-center justify-center shrink-0">
            <div className="px-3.5 py-1 rounded-full bg-[#1C1810]/90 border border-[#C9A227]/55 flex items-center gap-2 shadow-[0_0_24px_rgba(201,162,39,0.2)]">
              <Trophy className="w-4 h-4 text-[#C9A227]" strokeWidth={1.8} />
              <span className="font-display text-xs sm:text-sm font-semibold tracking-wide text-[#F5F2EA]">
                Valdora Night GP · #27 NR World Champion
              </span>
              <HelmetBadgeSvg helmet={NR_CHARACTER_PROFILE.helmet} variant="nr" className="w-6 h-6" />
            </div>
          </div>
        )}

        {unlockBanner && (
          <div className="mx-auto px-3.5 py-1 rounded-lg bg-[#1C1110] border border-[#B3261E]/60 text-xs font-semibold text-[#FCA5A5] text-center flex items-center gap-2 shrink-0">
            <Sparkles className="w-3.5 h-3.5 text-[#C9A227]" />
            <span>{unlockBanner}</span>
          </div>
        )}

        {/* Recap Mode ("Skip story dialogue" enabled) */}
        {phase === 'recap' ? (
          <div className="paddock-panel border border-white/15 p-4 sm:p-6 max-w-2xl mx-auto w-full flex flex-col gap-4">
            <div className="text-[11px] font-mono-tech uppercase tracking-wider text-[#C9A227]">
              Story Recap (Dialogue Skipped)
            </div>
            <p className="text-sm sm:text-base text-[#E5E7EB] leading-relaxed">
              {skipDialogueRecap}
            </p>
            <div className="flex justify-end">
              <button
                type="button"
                data-testid="story-cutscene-next"
                onClick={handleAdvance}
                className="min-h-[48px] px-6 rounded-lg bg-[#C9A227] hover:bg-[#B8921F] text-[#111216] text-sm font-bold flex items-center gap-2 cursor-pointer"
              >
                <span>{confirmLabel}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        ) : phase === 'choice' && choicePrompt ? (
          /* Chapter 2 Loyalty Choice: SIGN / DECLINE */
          <div
            data-testid="story-choice-panel"
            className="paddock-panel border border-white/15 p-4 sm:p-6 max-w-3xl mx-auto w-full flex flex-col gap-4"
          >
            <div>
              <div className="text-[11px] font-mono-tech uppercase tracking-wider text-[#C9A227]">
                Erebus Motorhome · Contract Decision
              </div>
              <p className="font-display text-base sm:text-xl font-semibold text-[#F5F2EA] mt-1">
                {choicePrompt.prompt}
              </p>
              {nightmareSeen && (
                <p className="mt-1.5 text-xs text-[#FCA5A5]">
                  You woke from the nightmare. The contract is still on the table.
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {choicePrompt.options.map((opt, idx) => {
                const isDecline = opt.id === 'DECLINE';
                const focused = selectedChoiceIdx === idx;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`story-choice-${opt.id}`}
                    onClick={() => handleChooseOption(opt)}
                    onMouseEnter={() => setSelectedChoiceIdx(idx as 0 | 1)}
                    className={`touch-control min-h-[76px] p-4 rounded-xl border text-left transition-all cursor-pointer active:scale-[0.98] ${
                      isDecline
                        ? focused
                          ? 'bg-[#C9A227]/20 border-[#C9A227] shadow-[0_0_24px_rgba(201,162,39,0.22)]'
                          : 'bg-[#171920] border-[#C9A227]/40 hover:border-[#C9A227]'
                        : focused
                          ? 'bg-[#B3261E]/22 border-[#B3261E] shadow-[0_0_24px_rgba(179,38,30,0.25)]'
                          : 'bg-[#14151B] border-white/15 hover:border-[#B3261E]/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-sm sm:text-base font-bold text-[#F5F2EA]">
                        {opt.label}
                      </span>
                      <span
                        className={`text-[10px] font-mono-tech uppercase px-2 py-0.5 rounded ${
                          isDecline ? 'bg-[#C9A227] text-[#111216]' : 'bg-[#B3261E] text-white'
                        }`}
                      >
                        {opt.id}
                      </span>
                    </div>
                    <p className="text-xs text-[#A1A7B3] mt-1">{opt.sublabel}</p>
                  </button>
                );
              })}
            </div>
          </div>
        ) : isTitleCard ? (
          /* Smash-cut Title Card */
          <div
            onClick={handleAdvance}
            className="flex-1 flex flex-col items-center justify-center text-center px-4 cursor-pointer select-none"
          >
            <h2
              data-testid="story-cutscene-text"
              className="font-display text-2xl sm:text-5xl font-bold tracking-[0.12em] uppercase text-[#F5F2EA] drop-shadow-[0_6px_30px_rgba(201,162,39,0.28)]"
            >
              {currentLine.text.slice(0, typedCount)}
            </h2>
            <button
              type="button"
              data-testid="story-cutscene-next"
              onClick={(e) => {
                e.stopPropagation();
                handleAdvance();
              }}
              className="touch-control mt-6 min-h-[48px] px-6 rounded-lg bg-[#C9A227] hover:bg-[#B8921F] text-[#111216] text-xs sm:text-sm font-bold flex items-center gap-2 cursor-pointer"
            >
              <span>{isLastLine ? confirmLabel : 'Continue'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        ) : (
          /* Dialogue / Narrator Frame (Compact & Landscape-phone friendly) */
          <div
            onClick={handleAdvance}
            className="paddock-panel border border-white/15 p-3 sm:p-5 flex items-center gap-3.5 sm:gap-6 cursor-pointer select-none shadow-[0_20px_50px_rgba(0,0,0,0.68)]"
          >
            {!isNarrator && (
              <StoryPortrait
                speaker={currentLine.speaker}
                expression={currentLine.expression}
                attire={currentLine.attire}
                showHelmet={currentLine.speaker === 'NR' && variant === 'epilogue'}
                helmetFlare={currentLine.helmetFlare}
                craneTouch={currentLine.craneTouch}
                isPhone={currentLine.phone}
                playerHelmet={
                  currentLine.speaker === 'NR'
                    ? variant === 'epilogue'
                      ? NR_CHARACTER_PROFILE.helmet
                      : helmetConfig
                    : undefined
                }
                size="lg"
              />
            )}

            <div className="flex-1 min-w-0 flex flex-col justify-between gap-2 sm:gap-3">
              {/* Speaker header + step indicator */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="px-2.5 py-0.5 rounded border text-[11px] font-mono-tech font-bold uppercase tracking-wider flex items-center gap-1.5 truncate"
                    style={{
                      backgroundColor: speakerMeta.bg,
                      borderColor: `${speakerMeta.accent}66`,
                      color: speakerMeta.accent,
                    }}
                  >
                    {currentLine.radio && <Radio className="w-3 h-3 shrink-0" />}
                    {currentLine.phone && <Phone className="w-3 h-3 shrink-0" />}
                    <span className="truncate">
                      {isNarrator ? currentLine.sceneLabel || 'Scene' : speakerMeta.label}
                    </span>
                  </span>
                  {currentLine.radio && (
                    <span className="text-[10px] font-mono-tech uppercase text-[#9CA3AF] hidden sm:inline">
                      Radio
                    </span>
                  )}
                  {currentLine.speaker === 'NR' && (
                    <HelmetBadgeSvg
                      helmet={isEpilogue ? NR_CHARACTER_PROFILE.helmet : helmetConfig ?? NR_CHARACTER_PROFILE.helmet}
                      variant={isEpilogue ? 'nr' : 'auto'}
                      className="w-5 h-5 hidden sm:block"
                    />
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {safeLines.map((_, idx) => (
                    <span
                      key={idx}
                      className={`h-1.5 rounded-full transition-all ${
                        idx === lineIndex
                          ? 'w-3.5'
                          : idx < lineIndex
                            ? 'w-1.5 bg-white/40'
                            : 'w-1.5 bg-white/15'
                      }`}
                      style={idx === lineIndex ? { backgroundColor: speakerMeta.accent } : undefined}
                    />
                  ))}
                </div>
              </div>

              {/* Optional concise stage note */}
              {currentLine.stage && !isNarrator && (
                <div className="text-[11px] sm:text-xs italic text-[#9CA3AF] truncate">
                  {currentLine.stage}
                </div>
              )}

              {/* Verbatim text */}
              <p
                data-testid="story-cutscene-text"
                className={`font-display leading-snug min-h-[2.8rem] sm:min-h-[3.8rem] ${
                  isNarrator
                    ? 'text-sm sm:text-lg italic text-[#E5E7EB]'
                    : 'text-base sm:text-xl font-medium text-[#F5F2EA]'
                }`}
              >
                {!isNarrator && '\u201C'}
                {currentLine.text.slice(0, typedCount)}
                {!isFinishedTyping && (
                  <span
                    className="inline-block w-0.5 h-4 sm:h-5 ml-0.5 align-middle animate-pulse"
                    style={{ backgroundColor: speakerMeta.accent }}
                  />
                )}
                {!isNarrator && isFinishedTyping && '\u201D'}
              </p>

              {/* Controls Row */}
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <span className="text-[11px] text-[#6E7685] hidden sm:inline">
                  {isFinishedTyping ? 'Tap, Enter or A button to continue' : 'Tap to reveal'}
                </span>

                <button
                  type="button"
                  data-testid="story-cutscene-next"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleAdvance();
                  }}
                  className="touch-control ml-auto min-h-[52px] sm:min-h-[48px] px-5 sm:px-6 rounded-lg bg-[#C9A227] hover:bg-[#B8921F] text-[#111216] text-xs sm:text-sm font-bold flex items-center gap-2 cursor-pointer active:scale-95"
                >
                  <span>
                    {!isFinishedTyping
                      ? 'Reveal'
                      : !isLastLine
                        ? 'Next'
                        : phase === 'dialogue' && choicePrompt
                          ? 'Decision'
                          : phase === 'nightmare'
                            ? 'Wake up'
                            : phase === 'explorable' &&
                                explorableSections &&
                                explorableIdx + 1 < explorableSections.length
                              ? 'Next scene'
                              : confirmLabel}
                  </span>
                  <ArrowRight className="w-4 h-4" strokeWidth={2} />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Letterbox Trim */}
      <div className="relative z-10 h-2 sm:h-4 border-t border-white/[0.08] bg-black/55 shrink-0" />
    </div>
  );
};
