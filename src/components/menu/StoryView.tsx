import React, { useState } from 'react';
import { Award, BookOpen, Check, Film, Flame, Lock, Play, ShieldAlert, Star, Trophy } from 'lucide-react';
import {
  getStoryRaceLaps,
  STORY_ACHIEVEMENTS,
  STORY_CAMPAIGN_CHAPTERS,
} from '../../data/story';
import { UNDERWORLD_TRIALS } from '../../data/trials';
import { getTrackById } from '../../data/tracks';
import {
  HADES_CHARACTER_PROFILE,
  NR_CHARACTER_PROFILE,
  RUCH_CHARACTER_PROFILE,
} from '../../data/characters';
import {
  FormulaCar,
  StoryAchievementId,
  StoryCampaignChapter,
  StoryChapter,
  StoryRaceLength,
} from '../../types/game';
import { StoryCampaignProgress, TrialsProgress } from '../../hooks/useGameConfig';
import { TrackPreviewSvg } from './TrackPreviewSvg';
import { StoryPortrait } from '../story/StoryPortrait';
import { soundEngine } from '../../audio/soundEngine';

interface StoryViewProps {
  selectedCar: FormulaCar;
  storyProgress: StoryCampaignProgress;
  trialsProgress: TrialsProgress;
  storyRaceLength: StoryRaceLength;
  isCompact?: boolean;
  isPortrait?: boolean;
  isStoryNodeUnlocked: (nodeId: string) => boolean;
  isTrialUnlocked: (trialId: string) => boolean;
  onStartStoryNode: (chapter: StoryCampaignChapter) => void;
  onReplayStoryNode: (chapter: StoryCampaignChapter) => void;
  onStartTrial: (trial: StoryChapter) => void;
  onShowTrialChampionCard: () => void;
}

export const StoryView: React.FC<StoryViewProps> = ({
  storyProgress,
  trialsProgress,
  storyRaceLength,
  isCompact = false,
  isPortrait = false,
  isStoryNodeUnlocked,
  isTrialUnlocked,
  onStartStoryNode,
  onReplayStoryNode,
  onStartTrial,
  onShowTrialChampionCard,
}) => {
  const [activeTab, setActiveTab] = useState<'campaign' | 'achievements' | 'trials'>('campaign');

  const firstUnfinished =
    STORY_CAMPAIGN_CHAPTERS.find(
      (ch) => isStoryNodeUnlocked(ch.id) && !storyProgress.completedNodeIds.includes(ch.id)
    ) ?? STORY_CAMPAIGN_CHAPTERS[0];

  const [selectedNodeId, setSelectedNodeId] = useState<string>(firstUnfinished.id);
  const activeNode =
    STORY_CAMPAIGN_CHAPTERS.find((c) => c.id === selectedNodeId) ?? STORY_CAMPAIGN_CHAPTERS[0];

  const firstUnfinishedTrial =
    UNDERWORLD_TRIALS.find(
      (t) => isTrialUnlocked(t.id) && !trialsProgress.completedChapterIds.includes(t.id)
    ) ?? UNDERWORLD_TRIALS[0];
  const [selectedTrialId, setSelectedTrialId] = useState<string>(firstUnfinishedTrial.id);
  const activeTrial =
    UNDERWORLD_TRIALS.find((t) => t.id === selectedTrialId) ?? UNDERWORLD_TRIALS[0];

  const nodeUnlocked = isStoryNodeUnlocked(activeNode.id);
  const nodeDone = storyProgress.completedNodeIds.includes(activeNode.id);
  const nodeBonusMet = storyProgress.bonusMetIds.includes(activeNode.id);
  const nodeBest = storyProgress.bestFinishByChapter[activeNode.id];
  const nodeTrack = getTrackById(activeNode.trackId);
  const scaledLaps = getStoryRaceLaps(activeNode, storyRaceLength);

  const trialsFinalCleared = trialsProgress.completedChapterIds.includes('ch-10-finale');

  const nodeActionLabel =
    activeNode.kind === 'race'
      ? `Race · ${activeNode.trackDisplayName}`
      : activeNode.kind === 'choice'
        ? 'Enter Contract Scene'
        : activeNode.kind === 'explorable'
          ? 'Enter Night Before'
          : activeNode.kind === 'prologue'
            ? 'Watch Prologue'
            : activeNode.kind === 'epilogue'
              ? 'Watch Epilogue'
              : 'Watch Post-Credits';

  return (
    <div
      data-testid="story-campaign-screen"
      className={`relative z-10 flex-1 min-h-0 flex flex-col overflow-hidden ${
        isCompact ? 'px-2.5 py-2' : 'px-3 sm:px-6 md:px-8 py-3 sm:py-5 overflow-y-auto custom-scroll'
      }`}
    >
      <div
        className={`max-w-7xl w-full mx-auto flex flex-col ${
          isCompact ? 'flex-1 min-h-0 gap-2' : 'space-y-3 sm:space-y-4'
        }`}
      >
        {/* Top Sub-Navigation */}
        <div
          className={`flex flex-wrap items-center justify-between gap-2 iv-glass-panel-strong border-l-2 border-l-[#f5b942] shrink-0 ${
            isCompact ? 'px-2.5 py-2' : 'px-4 py-3 sm:px-5'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <BookOpen className="w-4.5 h-4.5 text-[#f5b942] shrink-0" strokeWidth={1.8} />
            <div className="min-w-0">
              <div className="text-[10px] font-display font-bold uppercase tracking-[0.2em] text-[#ff9d6b] truncate">
                Formula Narrative Campaign
              </div>
              <div className="font-hero italic font-black text-sm sm:text-base text-[#F5F2EA] truncate">
                Out of the Underworld — NR vs Hades
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              data-testid="story-tab-campaign"
              onClick={() => {
                soundEngine.playClick();
                setActiveTab('campaign');
              }}
              className={`min-h-[38px] px-3 rounded-md border text-xs font-semibold cursor-pointer transition-colors ${
                activeTab === 'campaign'
                  ? 'bg-[#C9A227] text-[#111216] border-[#C9A227]'
                  : 'bg-[#14171E] text-[#D1D5DB] border-white/10 hover:border-white/25'
              }`}
            >
              Story ({storyProgress.completedNodeIds.length}/{STORY_CAMPAIGN_CHAPTERS.length})
            </button>

            <button
              type="button"
              data-testid="story-tab-achievements"
              onClick={() => {
                soundEngine.playClick();
                setActiveTab('achievements');
              }}
              className={`min-h-[38px] px-3 rounded-md border text-xs font-semibold cursor-pointer transition-colors flex items-center gap-1.5 ${
                activeTab === 'achievements'
                  ? 'bg-[#C9A227] text-[#111216] border-[#C9A227]'
                  : 'bg-[#14171E] text-[#D1D5DB] border-white/10 hover:border-white/25'
              }`}
            >
              <Award className="w-3.5 h-3.5" />
              <span>
                Trophies ({storyProgress.achievements.length}/{STORY_ACHIEVEMENTS.length})
              </span>
            </button>

            <button
              type="button"
              data-testid="story-tab-trials"
              onClick={() => {
                soundEngine.playClick();
                setActiveTab('trials');
              }}
              className={`min-h-[38px] px-3 rounded-md border text-xs font-semibold cursor-pointer transition-colors flex items-center gap-1.5 ${
                activeTab === 'trials'
                  ? 'bg-[#B3261E] text-white border-[#B3261E]'
                  : 'bg-[#14171E] text-[#D1D5DB] border-white/10 hover:border-white/25'
              }`}
            >
              {!storyProgress.trialsUnlocked && <Lock className="w-3 h-3 text-[#8E95A3]" />}
              <Flame className="w-3.5 h-3.5" />
              <span>
                Underworld Trials ({trialsProgress.completedChapterIds.length}/{UNDERWORLD_TRIALS.length})
              </span>
            </button>
          </div>
        </div>

        {/* CAMPAIGN TAB */}
        {activeTab === 'campaign' && (
          <div
            className={
              isCompact
                ? `flex-1 min-h-0 flex ${isPortrait ? 'flex-col gap-2' : 'flex-row gap-2.5'}`
                : 'grid grid-cols-1 md:grid-cols-12 gap-3 sm:gap-5 items-start'
            }
          >
            {/* Chapter Progression List */}
            <div
              className={
                isCompact
                  ? isPortrait
                    ? 'max-h-[32%] scroll-panel custom-scroll space-y-1.5 shrink-0 pr-0.5'
                    : 'w-[42%] h-full min-h-0 scroll-panel custom-scroll space-y-1.5 shrink-0 pr-1'
                  : 'md:col-span-5 space-y-1.5'
              }
            >
              {STORY_CAMPAIGN_CHAPTERS.map((node) => {
                const unlocked = isStoryNodeUnlocked(node.id);
                const done = storyProgress.completedNodeIds.includes(node.id);
                const bonusMet = storyProgress.bonusMetIds.includes(node.id);
                const best = storyProgress.bestFinishByChapter[node.id];
                const isSelected = node.id === activeNode.id;

                return (
                  <button
                    key={node.id}
                    type="button"
                    data-testid={`story-node-${node.id}`}
                    onClick={() => {
                      soundEngine.playClick();
                      setSelectedNodeId(node.id);
                    }}
                    className={`w-full px-3 py-2.5 rounded-md border text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#181B22] border-[#C9A227]'
                        : unlocked
                          ? 'bg-[#12141A]/90 border-white/[0.07] hover:border-white/[0.18]'
                          : 'bg-[#101218]/70 border-white/[0.04] opacity-70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex items-center gap-2">
                        <span
                          className={`text-[10px] font-mono-tech px-1.5 py-0.5 rounded shrink-0 ${
                            isSelected
                              ? 'bg-[#C9A227] text-[#111216] font-bold'
                              : 'bg-white/[0.06] text-[#9CA3AF]'
                          }`}
                        >
                          {node.code}
                        </span>
                        <span className="text-xs sm:text-sm font-semibold text-[#F5F2EA] truncate">
                          {node.title}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {bonusMet && (
                          <span title="Bonus achieved" className="text-[#C9A227]">
                            <Star className="w-3.5 h-3.5 fill-[#C9A227]" />
                          </span>
                        )}
                        {typeof best === 'number' && (
                          <span className="text-[10px] font-mono-tech text-[#C9A227]">
                            Best P{best}
                          </span>
                        )}
                        {done ? (
                          <span className="w-4 h-4 rounded-full bg-[#10B981]/20 border border-[#10B981] flex items-center justify-center text-[#34D399]">
                            <Check className="w-2.5 h-2.5" strokeWidth={2.5} />
                          </span>
                        ) : !unlocked ? (
                          <Lock className="w-3.5 h-3.5 text-[#6E7685]" />
                        ) : null}
                      </div>
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-[#8E95A3]">
                      <span className="truncate">{node.trackDisplayName}</span>
                      {node.bonusRs > 0 && (
                        <span className="font-mono-tech text-[#C9A227] shrink-0">
                          Rs {node.bonusRs.toLocaleString()}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Active Story Node Detail */}
            <div
              className={`paddock-panel flex flex-col justify-between ${
                isCompact
                  ? 'flex-1 min-h-0 h-full p-3 gap-2'
                  : 'md:col-span-7 p-4 sm:p-5 space-y-4'
              }`}
            >
              <div className="flex items-start justify-between gap-3 shrink-0">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[11px] font-mono-tech uppercase tracking-wider text-[#C9A227]">
                      {activeNode.code} · {activeNode.subtitle}
                    </span>
                    {nodeDone && (
                      <span className="text-[10px] font-mono-tech uppercase px-2 py-0.5 rounded bg-[#10B981]/15 border border-[#10B981]/40 text-[#34D399]">
                        Cleared
                      </span>
                    )}
                  </div>
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-[#F5F2EA] mt-0.5">
                    {activeNode.title}
                  </h2>
                </div>

                {/* Character Cast Duo Preview */}
                <div className="flex items-center gap-2 shrink-0">
                  <StoryPortrait
                    speaker="NR"
                    expression={activeNode.id === 'out-epilogue' ? 'tearful-smile' : 'warm'}
                    attire={activeNode.kind === 'choice' || activeNode.kind === 'explorable' ? 'offtrack' : 'track'}
                    size="sm"
                  />
                  <StoryPortrait
                    speaker="HADES"
                    expression={activeNode.id === 'out-epilogue' || activeNode.id === 'out-post-credits' ? 'epilogue-smile' : 'blank'}
                    attire={activeNode.kind === 'explorable' || activeNode.kind === 'post-credits' ? 'offtrack' : 'track'}
                    size="sm"
                  />
                </div>
              </div>

              <div className={isCompact ? 'flex-1 min-h-0 scroll-panel custom-scroll space-y-2.5 pr-0.5' : 'space-y-4'}>
              <p className="text-xs sm:text-sm text-[#D1D5DB] leading-relaxed">
                {activeNode.briefing}
              </p>

              {activeNode.kind === 'race' && (
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center p-3 rounded-lg bg-[#12151D] border border-white/[0.08]">
                  <div className={`sm:col-span-4 justify-center ${isCompact ? 'hidden sm:flex' : 'flex'}`}>
                    <TrackPreviewSvg track={nodeTrack} className="w-full max-w-[140px] h-20" />
                  </div>
                  <div className="sm:col-span-8 grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <div className="text-[10px] text-[#6E7685] uppercase">Circuit</div>
                      <div className="font-semibold text-[#F5F2EA]">{activeNode.trackDisplayName}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#6E7685] uppercase">Distance ({storyRaceLength})</div>
                      <div className="font-semibold text-[#F5F2EA]">
                        {scaledLaps} Laps {storyRaceLength !== 'Full' ? `(Script ${activeNode.scriptLaps})` : ''}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#6E7685] uppercase">Objective</div>
                      <div className="font-semibold text-[#C9A227]">{activeNode.objectiveSummary}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#6E7685] uppercase">Reward</div>
                      <div className="font-semibold text-[#34D399]">
                        Rs {activeNode.bonusRs.toLocaleString()}
                      </div>
                    </div>
                    {activeNode.bonusObjectiveLabel && (
                      <div className="col-span-2 pt-1 border-t border-white/[0.06] flex items-center gap-1.5 text-[11px] text-[#C9A227]">
                        <Star className={`w-3.5 h-3.5 ${nodeBonusMet ? 'fill-[#C9A227]' : ''}`} />
                        <span>
                          Bonus: {activeNode.bonusObjectiveLabel}
                          {nodeBonusMet ? ' (Achieved)' : ''}
                        </span>
                      </div>
                    )}
                    {typeof nodeBest === 'number' && (
                      <div className="col-span-2 text-[11px] text-[#9CA3AF]">
                        Best classification finish: <strong className="text-[#F5F2EA]">P{nodeBest}</strong>
                      </div>
                    )}
                  </div>
                </div>
              )}
              </div>

              {/* Actions */}
              <div className="flex flex-wrap items-center gap-2.5 pt-1 shrink-0">
                <button
                  type="button"
                  data-testid="story-launch-btn"
                  disabled={!nodeUnlocked}
                  onClick={() => {
                    soundEngine.playClick();
                    onStartStoryNode(activeNode);
                  }}
                  className={`${isCompact ? 'min-h-[56px] flex-1 justify-center' : 'min-h-[46px]'} px-5 rounded-lg text-xs sm:text-sm font-bold flex items-center gap-2 cursor-pointer transition-colors ${
                    nodeUnlocked
                      ? 'bg-[#C9A227] hover:bg-[#B8921F] text-[#111216]'
                      : 'bg-[#1D202A] text-[#6E7685] cursor-not-allowed'
                  }`}
                >
                  {nodeUnlocked ? <Play className="w-4 h-4 fill-current" /> : <Lock className="w-4 h-4" />}
                  <span>{nodeUnlocked ? nodeActionLabel : 'Complete previous chapter first'}</span>
                </button>

                {nodeUnlocked && activeNode.kind === 'race' && (
                  <button
                    type="button"
                    data-testid="story-replay-cutscene-btn"
                    onClick={() => {
                      soundEngine.playClick();
                      onReplayStoryNode(activeNode);
                    }}
                    className={`${isCompact ? 'min-h-[56px]' : 'min-h-[46px]'} px-4 rounded-lg bg-[#151821] hover:bg-[#1E222E] border border-white/15 text-xs font-semibold text-[#D1D5DB] flex items-center gap-2 cursor-pointer`}
                  >
                    <Film className="w-4 h-4 text-[#C9A227]" />
                    <span>Replay Cutscene</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ACHIEVEMENTS & CAST PROFILES TAB */}
        {activeTab === 'achievements' && (
          <div className={isCompact ? 'flex-1 min-h-0 scroll-panel custom-scroll pr-0.5 grid grid-cols-1 md:grid-cols-12 gap-3' : 'grid grid-cols-1 md:grid-cols-12 gap-4'}>
            <div className="md:col-span-7 space-y-2.5">
              {STORY_ACHIEVEMENTS.map((ach) => {
                const unlocked = storyProgress.achievements.includes(ach.id as StoryAchievementId);
                return (
                  <div
                    key={ach.id}
                    data-testid={`achievement-${ach.id}`}
                    className={`paddock-panel p-4 flex items-center justify-between gap-3 border ${
                      unlocked ? 'border-[#C9A227]/60 bg-[#1B1810]' : 'border-white/[0.07]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                          unlocked
                            ? 'bg-[#C9A227] text-[#111216]'
                            : 'bg-white/[0.05] text-[#6E7685]'
                        }`}
                      >
                        <Trophy className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-display text-sm sm:text-base font-bold text-[#F5F2EA]">
                          {ach.title}
                        </div>
                        <div className="text-xs text-[#9CA3AF]">{ach.description}</div>
                      </div>
                    </div>
                    <span
                      className={`text-[10px] font-mono-tech uppercase px-2.5 py-1 rounded shrink-0 ${
                        unlocked
                          ? 'bg-[#10B981]/20 border border-[#10B981]/45 text-[#34D399]'
                          : 'bg-white/[0.05] text-[#6E7685]'
                      }`}
                    >
                      {unlocked ? 'Unlocked' : 'Locked'}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="md:col-span-5 paddock-panel p-4 space-y-3">
              <div className="text-xs font-mono-tech uppercase tracking-wider text-[#C9A227]">
                Lead Cast Designs
              </div>
              {[
                { speaker: 'NR' as const, prof: NR_CHARACTER_PROFILE, sub: 'Solaris Racing · Pearl & Gold' },
                { speaker: 'HADES' as const, prof: HADES_CHARACTER_PROFILE, sub: 'Erebus Motorsport · Obsidian & Ember' },
                { speaker: 'RUCH' as const, prof: RUCH_CHARACTER_PROFILE, sub: 'Grandstand C · Denim & Cream' },
              ].map((item) => (
                <div key={item.speaker} className="flex items-center gap-3 p-2.5 rounded-lg bg-[#12151C] border border-white/[0.06]">
                  <StoryPortrait speaker={item.speaker} size="sm" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#F5F2EA]">{item.prof.name}</div>
                    <div className="text-[11px] text-[#C9A227]">{item.sub}</div>
                    <div className="text-[11px] text-[#8E95A3] line-clamp-2">{item.prof.subtitle}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* UNDERWORLD TRIALS TAB (Legacy 10-Chapter Hard Challenge Mode) */}
        {activeTab === 'trials' && (
          <div
            data-testid="underworld-trials-panel"
            className={isCompact ? 'flex-1 min-h-0 scroll-panel custom-scroll space-y-3 pr-0.5' : 'space-y-3'}
          >
            {!storyProgress.trialsUnlocked ? (
              <div className="paddock-panel p-6 sm:p-8 text-center max-w-2xl mx-auto space-y-3 border border-[#B3261E]/40">
                <Lock className="w-8 h-8 text-[#B3261E] mx-auto" />
                <h2 className="font-display text-xl font-bold text-[#F5F2EA]">
                  Underworld Trials Locked
                </h2>
                <p className="text-xs sm:text-sm text-[#9CA3AF]">
                  Complete Chapter 6 (&ldquo;Valdora&rdquo;) of Out of the Underworld to unlock the
                  10-round Underworld Trials gauntlet against the Hades ghost car.
                  {trialsProgress.completedChapterIds.length > 0 &&
                    ` Your ${trialsProgress.completedChapterIds.length} previously cleared Trials are safely preserved and ready once unlocked.`}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 sm:gap-5 items-start">
                <div className="md:col-span-5 space-y-1.5">
                  {UNDERWORLD_TRIALS.map((trial) => {
                    const tUnlocked = isTrialUnlocked(trial.id);
                    const tDone = trialsProgress.completedChapterIds.includes(trial.id);
                    const tBest = trialsProgress.bestFinishByChapter[trial.id];
                    const selected = trial.id === activeTrial.id;

                    return (
                      <button
                        key={trial.id}
                        type="button"
                        data-testid={`trial-node-${trial.id}`}
                        onClick={() => {
                          soundEngine.playClick();
                          setSelectedTrialId(trial.id);
                        }}
                        className={`w-full px-3 py-2 rounded-md border text-left cursor-pointer transition-colors ${
                          selected
                            ? 'bg-[#1B1316] border-[#B3261E]'
                            : tUnlocked
                              ? 'bg-[#12141A] border-white/[0.07] hover:border-white/20'
                              : 'bg-[#101218]/65 border-white/[0.04] opacity-70'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0 flex items-center gap-2">
                            <span className="text-[10px] font-mono-tech px-1.5 py-0.5 rounded bg-white/[0.06] text-[#F5F2EA]">
                              T{String(trial.chapterNumber).padStart(2, '0')}
                            </span>
                            <span className="text-xs font-semibold text-[#F5F2EA] truncate">
                              {trial.title}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {trial.hardAi && (
                              <span className="text-[9px] font-mono-tech uppercase px-1.5 py-0.5 rounded bg-[#B3261E]/25 text-[#FCA5A5]">
                                Story Hard
                              </span>
                            )}
                            {typeof tBest === 'number' && (
                              <span className="text-[10px] font-mono-tech text-[#C9A227]">P{tBest}</span>
                            )}
                            {tDone ? (
                              <Check className="w-3.5 h-3.5 text-[#34D399]" />
                            ) : !tUnlocked ? (
                              <Lock className="w-3.5 h-3.5 text-[#6E7685]" />
                            ) : null}
                          </div>
                        </div>
                        {trial.conditionBadge && (
                          <div className="text-[10px] text-[#9CA3AF] mt-0.5 truncate">
                            {trial.conditionBadge}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>

                <div className="md:col-span-7 paddock-panel p-4 sm:p-5 space-y-4 border border-[#B3261E]/35">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-mono-tech uppercase tracking-wider text-[#FCA5A5]">
                        Trial {String(activeTrial.chapterNumber).padStart(2, '0')} · {activeTrial.subtitle}
                      </div>
                      <h2 className="font-display text-xl sm:text-2xl font-bold text-[#F5F2EA]">
                        {activeTrial.title}
                      </h2>
                    </div>
                    {activeTrial.hardAi && (
                      <span className="px-2.5 py-1 rounded bg-[#B3261E]/20 border border-[#B3261E]/50 text-[10px] font-mono-tech uppercase text-[#FCA5A5] flex items-center gap-1">
                        <ShieldAlert className="w-3.5 h-3.5" />
                        Story Hard
                      </span>
                    )}
                  </div>

                  {activeTrial.conditionBadge && (
                    <div className="px-3 py-1.5 rounded bg-[#1B1214] border border-[#B3261E]/40 text-xs text-[#FDBA74]">
                      Condition: {activeTrial.conditionBadge}
                    </div>
                  )}

                  <p className="text-xs sm:text-sm text-[#D1D5DB]">{activeTrial.briefing}</p>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 p-3 rounded-lg bg-[#12151C] border border-white/[0.06] text-xs">
                    <div>
                      <div className="text-[10px] text-[#6E7685] uppercase">Target</div>
                      <div className="font-semibold text-[#F5F2EA]">
                        P{activeTrial.targetPosition} or better
                        {activeTrial.requireBeatGhostLap ? ' + Beat Ghost Lap' : ''}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#6E7685] uppercase">Distance</div>
                      <div className="font-semibold text-[#F5F2EA]">{activeTrial.laps} Laps</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#6E7685] uppercase">Bonus Payout</div>
                      <div className="font-semibold text-[#C9A227]">
                        Rs {activeTrial.bonusRs.toLocaleString()}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      data-testid="trial-launch-btn"
                      disabled={!isTrialUnlocked(activeTrial.id)}
                      onClick={() => {
                        soundEngine.playClick();
                        onStartTrial(activeTrial);
                      }}
                      className={`min-h-[46px] px-5 rounded-lg text-xs sm:text-sm font-bold flex items-center gap-2 cursor-pointer ${
                        isTrialUnlocked(activeTrial.id)
                          ? 'bg-[#B3261E] hover:bg-[#991B1B] text-white'
                          : 'bg-[#1D202A] text-[#6E7685] cursor-not-allowed'
                      }`}
                    >
                      <Play className="w-4 h-4 fill-current" />
                      <span>
                        {isTrialUnlocked(activeTrial.id) ? 'Launch Trial' : 'Complete previous trial'}
                      </span>
                    </button>

                    {trialsFinalCleared && (
                      <button
                        type="button"
                        data-testid="trial-champion-card-btn"
                        onClick={() => {
                          soundEngine.playClick();
                          onShowTrialChampionCard();
                        }}
                        className="min-h-[46px] px-4 rounded-lg bg-[#171820] border border-[#C9A227]/50 text-xs font-semibold text-[#C9A227] cursor-pointer"
                      >
                        View Finale Card
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
