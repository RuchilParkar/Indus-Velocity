import React, { useState } from 'react';
import { BookOpen, Check, Film, Lock, Play, Radio, Trophy } from 'lucide-react';
import { STORY_CHAPTERS } from '../../data/story';
import { getTrackById } from '../../data/tracks';
import { FormulaCar, StoryChapter } from '../../types/game';
import { TrackPreviewSvg } from './TrackPreviewSvg';
import { StoryPortrait } from '../story/StoryPortrait';
import { soundEngine } from '../../audio/soundEngine';

interface StoryViewProps {
  selectedCar: FormulaCar;
  completedChapterIds: string[];
  bestFinishByChapter: Record<string, number>;
  seenCutsceneKeys: string[];
  isChapterUnlocked: (chapterId: string) => boolean;
  onStartChapter: (chapter: StoryChapter) => void;
  onReplayCutscene: (chapter: StoryChapter, mode: 'intro' | 'win' | 'epilogue') => void;
}

export const StoryView: React.FC<StoryViewProps> = ({
  selectedCar,
  completedChapterIds,
  bestFinishByChapter,
  seenCutsceneKeys,
  isChapterUnlocked,
  onStartChapter,
  onReplayCutscene,
}) => {
  const firstUnfinished =
    STORY_CHAPTERS.find(
      (ch) => isChapterUnlocked(ch.id) && !completedChapterIds.includes(ch.id)
    ) ?? STORY_CHAPTERS[0];

  const [selectedId, setSelectedId] = useState<string>(firstUnfinished.id);
  const activeChapter =
    STORY_CHAPTERS.find((c) => c.id === selectedId) ?? STORY_CHAPTERS[0];
  const track = getTrackById(activeChapter.trackId);
  const unlocked = isChapterUnlocked(activeChapter.id);
  const completed = completedChapterIds.includes(activeChapter.id);
  const bestFinish = bestFinishByChapter[activeChapter.id];

  const introSeen = seenCutsceneKeys.includes(`ch-${activeChapter.chapterNumber}-intro`);
  const winSeen = seenCutsceneKeys.includes(`ch-${activeChapter.chapterNumber}-win`);
  const canReplayIntro = unlocked || introSeen;

  return (
    <div className="relative z-10 flex-1 overflow-y-auto custom-scroll px-6 md:px-8 py-6">
      <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: 6-Chapter NR vs HADES Progression */}
        <div className="lg:col-span-5 space-y-3">
          <div className="paddock-panel p-4 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <BookOpen className="w-4 h-4 text-[#14B8A6]" strokeWidth={1.5} />
              <div>
                <div className="text-xs font-medium text-[#A1A7B3]">World Championship Campaign</div>
                <div className="text-sm font-semibold text-[#F4F5F7]">
                  Nr vs Hades — Season Story
                </div>
              </div>
            </div>
            <div className="font-mono-tech text-xs text-[#F4F5F7] px-2.5 py-1 rounded bg-[#14171E] border border-white/[0.08]">
              {completedChapterIds.length}/{STORY_CHAPTERS.length} cleared
            </div>
          </div>

          <div className="space-y-2">
            {STORY_CHAPTERS.map((chapter) => {
              const chUnlocked = isChapterUnlocked(chapter.id);
              const chDone = completedChapterIds.includes(chapter.id);
              const chBest = bestFinishByChapter[chapter.id];
              const isSelected = chapter.id === activeChapter.id;

              return (
                <button
                  key={chapter.id}
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    setSelectedId(chapter.id);
                  }}
                  onMouseEnter={() => soundEngine.playHover()}
                  className={`w-full p-3.5 rounded-md border text-left transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#181B22] border-[#E10600]'
                      : chUnlocked
                        ? 'bg-[#12141A]/90 border-white/[0.07] hover:border-white/[0.16]'
                        : 'bg-[#101218]/70 border-white/[0.05] opacity-75'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-mono-tech text-[11px] text-[#8E95A3] shrink-0">
                        Chapter {String(chapter.chapterNumber).padStart(2, '0')} · {chapter.difficulty}
                      </span>
                      {chapter.hardAi && (
                        <span className="px-1.5 py-0.5 rounded bg-[#E10600]/20 border border-[#E10600]/45 text-[#FCA5A5] text-[9px] font-mono-tech font-bold uppercase tracking-wider shrink-0">
                          Story Hard
                        </span>
                      )}
                    </div>

                    {chDone ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400">
                        <Check className="w-3.5 h-3.5" strokeWidth={1.5} />
                        Cleared{typeof chBest === 'number' ? ` (P${chBest})` : ''}
                      </span>
                    ) : !chUnlocked ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-mono-tech text-[#8E95A3]">
                        <Lock className="w-3 h-3" strokeWidth={1.5} />
                        Locked
                      </span>
                    ) : (
                      <span className="text-[11px] font-mono-tech text-[#E10600]">
                        Target P{chapter.targetPosition}
                      </span>
                    )}
                  </div>

                  <div className="text-sm font-semibold text-[#F4F5F7] mt-1">{chapter.title}</div>
                  <div className="text-xs text-[#8E95A3] mt-0.5">{chapter.subtitle}</div>
                  {chapter.conditionBadge && (
                    <div className="mt-1.5 inline-block max-w-full truncate px-2 py-0.5 rounded bg-[#1D202A] border border-amber-400/25 text-[10px] font-mono-tech text-amber-300">
                      {chapter.conditionBadge}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Active Chapter Briefing & Characters */}
        <div className="lg:col-span-7 paddock-panel p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-white/[0.07]">
            <div>
              <div className="flex flex-wrap items-center gap-2 font-mono-tech text-xs text-[#E10600]">
                <span>
                  Chapter {String(activeChapter.chapterNumber).padStart(2, '0')} · {activeChapter.raceCategory}
                </span>
                {activeChapter.hardAi && (
                  <span
                    data-testid="story-hard-badge"
                    className="px-2 py-0.5 rounded bg-[#E10600]/20 border border-[#E10600]/50 text-[#FCA5A5] text-[10px] font-bold uppercase tracking-wider"
                  >
                    Story Hard
                  </span>
                )}
              </div>
              <h2 className="font-display text-2xl font-semibold text-[#F4F5F7] mt-1">
                {activeChapter.title}
              </h2>
              <div className="text-xs text-[#8E95A3] mt-0.5">{activeChapter.subtitle}</div>
              {activeChapter.conditionBadge && (
                <div
                  data-testid="story-condition-badge"
                  className="mt-2 inline-flex items-center px-2.5 py-1 rounded bg-[#181B24] border border-amber-400/35 text-[11px] font-mono-tech text-amber-300"
                >
                  {activeChapter.conditionBadge}
                </div>
              )}
            </div>

            <div className="text-right">
              <div className="text-[11px] text-[#8E95A3]">Completion bonus</div>
              <div className="font-mono-tech text-sm font-semibold text-emerald-400 mt-0.5">
                {completed ? 'Bonus claimed' : `+Rs ${activeChapter.bonusRs.toLocaleString()}`}
              </div>
              {activeChapter.unlocksCarId && (
                <div className="text-[11px] text-[#FB923C] mt-0.5 font-medium">
                  Unlocks Hades Underworld GT
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
            <div className="sm:col-span-5 bg-[#0B0D11] border border-white/[0.06] rounded-md p-3 h-40">
              <TrackPreviewSvg track={track} />
            </div>

            <div className="sm:col-span-7 space-y-3">
              <div className="flex items-center gap-3">
                <StoryPortrait speaker="NR" size="sm" />
                <div className="text-xs font-mono-tech text-[#8E95A3]">VS</div>
                <StoryPortrait speaker="HADES" size="sm" />
                <div className="text-xs text-[#A1A7B3] leading-snug">
                  <span className="text-[#2DD4BF] font-semibold">Nr</span> takes on reigning champion{' '}
                  <span className="text-[#FB923C] font-semibold">Hades</span>
                </div>
              </div>

              <p className="text-sm text-[#D1D5DB] leading-relaxed">{activeChapter.briefing}</p>

              <div className="p-3 rounded-md bg-[#14171E] border border-white/[0.07] border-l-2 border-l-[#14B8A6]">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#A1A7B3]">
                  <Radio className="w-3.5 h-3.5 text-[#14B8A6]" strokeWidth={1.5} />
                  <span>Pit Wall to Nr</span>
                </div>
                <p className="text-xs text-[#F4F5F7] mt-1 italic">
                  &ldquo;{activeChapter.radioLines.start}&rdquo;
                </p>
              </div>
            </div>
          </div>

          {/* Chapter Specs Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-white/[0.07]">
            <div className="paddock-card p-3">
              <div className="text-[11px] text-[#6E7685]">Circuit</div>
              <div className="text-xs font-medium text-[#F4F5F7] mt-1 truncate">{track.name}</div>
            </div>
            <div className="paddock-card p-3">
              <div className="text-[11px] text-[#6E7685]">Conditions</div>
              <div className="font-mono-tech text-xs font-medium text-[#F4F5F7] mt-1">
                {activeChapter.laps}L · {activeChapter.timeOfDay}
                {activeChapter.weather === 'wet' ? ' · Wet' : ''}
              </div>
            </div>
            <div className="paddock-card p-3">
              <div className="text-[11px] text-[#6E7685]">Key rival</div>
              <div className="text-xs font-medium text-[#F4F5F7] mt-1 truncate">
                {activeChapter.rivalName}
              </div>
            </div>
            <div className="paddock-card p-3">
              <div className="flex items-center gap-1 text-[11px] text-[#6E7685]">
                <Trophy className="w-3 h-3 text-[#E10600]" strokeWidth={1.5} />
                <span>Objective</span>
              </div>
              <div className="font-mono-tech text-xs font-semibold text-[#F4F5F7] mt-1">
                {activeChapter.requireBeatGhostLap
                  ? `Top ${activeChapter.targetPosition} + Beat Ghost Lap`
                  : `Finish P${activeChapter.targetPosition} or better`}
              </div>
            </div>
          </div>

          {/* Footer Actions */}
          <div className="pt-4 border-t border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-[#8E95A3]">
              Active car: <span className="text-[#F4F5F7] font-medium">{selectedCar.name}</span>
              {typeof bestFinish === 'number' && (
                <span className="ml-2 font-mono-tech text-[#A1A7B3]">· Best: P{bestFinish}</span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {canReplayIntro && (
                <button
                  type="button"
                  data-testid="replay-cutscene-btn"
                  onClick={() => {
                    soundEngine.playClick();
                    onReplayCutscene(activeChapter, 'intro');
                  }}
                  className="flex items-center gap-1.5 h-10 px-4 rounded-md bg-[#181B22] hover:bg-[#20242E] border border-white/[0.1] text-[#D1D5DB] text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Film className="w-3.5 h-3.5 text-[#14B8A6]" strokeWidth={1.6} />
                  <span>Replay cutscene</span>
                </button>
              )}

              {(completed || winSeen) && (
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    onReplayCutscene(
                      activeChapter,
                      activeChapter.chapterNumber === 10 ? 'epilogue' : 'win'
                    );
                  }}
                  className="flex items-center gap-1.5 h-10 px-4 rounded-md bg-[#181B22] hover:bg-[#20242E] border border-white/[0.1] text-[#D1D5DB] text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Trophy className="w-3.5 h-3.5 text-[#F97316]" strokeWidth={1.6} />
                  <span>{activeChapter.chapterNumber === 10 ? 'Epilogue' : 'Win scene'}</span>
                </button>
              )}

              {unlocked ? (
                <button
                  type="button"
                  data-testid="launch-chapter-btn"
                  onClick={() => {
                    soundEngine.playClick();
                    onStartChapter(activeChapter);
                  }}
                  className="flex items-center gap-2 h-10 px-6 rounded-md bg-[#E10600] hover:bg-[#C90600] text-[#F4F5F7] text-sm font-semibold transition-colors cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" strokeWidth={1.5} />
                  <span>{completed ? 'Replay chapter' : 'Launch chapter'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled
                  className="flex items-center gap-2 h-10 px-5 rounded-md bg-[#181B22] border border-white/[0.08] text-[#8E95A3] text-sm font-medium cursor-not-allowed"
                >
                  <Lock className="w-4 h-4" strokeWidth={1.5} />
                  <span>Clear Chapter 0{activeChapter.chapterNumber - 1} first</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
