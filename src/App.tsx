import { useCallback, useEffect, useMemo, useState } from 'react';
import { getCarById } from './data/cars';
import { getHelmetColors, NR_CHARACTER_PROFILE } from './data/characters';
import {
  STORY_CAMPAIGN_CHAPTERS,
  getStoryCampaignNodeById,
  getStoryRaceLaps,
} from './data/story';
import { getTrialChapterById } from './data/trials';
import { getTrackById } from './data/tracks';
import { useGameConfig } from './hooks/useGameConfig';
import { soundEngine } from './audio/soundEngine';
import { useMenuGamepadNavigation } from './input/gamepad';
import {
  CameraMode,
  CarbonFinish,
  GraphicsQuality,
  MenuScreen,
  RaceConfig,
  StoryCampaignChapter,
  StoryChapter,
} from './types/game';
import { ShowroomScene, InspectorTarget } from './components/three/ShowroomScene';
import { RaceScene } from './components/three/RaceScene';
import { TopBar } from './components/menu/TopBar';
import { HomeMenu } from './components/menu/HomeMenu';
import { PlayView } from './components/menu/PlayView';
import { StoryView } from './components/menu/StoryView';
import { GarageView } from './components/menu/GarageView';
import { TrackSelectionView } from './components/menu/TrackSelectionView';
import { SettingsView } from './components/menu/SettingsView';
import { DriverNameModal } from './components/menu/DriverNameModal';
import { StoryCutsceneModal } from './components/story/StoryCutsceneModal';
import {
  getCarHeroColor,
  getTrackHeroColor,
  hexToRgbCss,
  resolveSpatialTheme,
} from './components/ui';
import { SpatialShowcase } from './components/ui/SpatialShowcase';
import {
  requestImmersiveRaceMode,
  syncAppHeightVar,
  tryHideAddressBar,
  useDeviceMode,
} from './utils/device';

export function App() {
  const {
    settings,
    helmetConfig,
    raceConfig,
    getLapRecord,
    saveLapRecord,
    credits,
    driverName,
    hasCompletedOnboarding,
    storyProgress,
    trialsProgress,
    setDriverName,
    updateHelmetConfig,
    isStoryNodeUnlocked,
    isTrialUnlocked,
    completeStoryCutsceneNode,
    recordStoryRaceAttempt,
    recordTrialAttempt,
    markCutsceneSeen,
    isCarUnlocked,
    unlockCar,
    getCarUpgrades,
    purchaseUpgrade,
    refundCarUpgrades,
    awardCredits,
    updateSettings,
    selectCar,
    selectTrack,
    setLaps,
    setDifficulty,
    setAiCount,
    setTimeOfDay,
    setWeather,
    setRaceCategory,
    setStartingTyre,
    setMandatoryTwoCompoundRule,
    resetSettings,
  } = useGameConfig();

  const [activeScreen, setActiveScreen] = useState<MenuScreen>('home');
  const [isRacing, setIsRacing] = useState(false);
  const [activeStoryChapter, setActiveStoryChapter] = useState<StoryCampaignChapter | null>(null);
  const [activeTrialChapter, setActiveTrialChapter] = useState<StoryChapter | null>(null);
  const [activeCutsceneNode, setActiveCutsceneNode] = useState<{
    node: StoryCampaignChapter;
    isReplay?: boolean;
  } | null>(null);
  const [showTrialChampionCard, setShowTrialChampionCard] = useState(false);
  const [garagePreviewCarId, setGaragePreviewCarId] = useState<string>(raceConfig.carId);
  const [carbonFinish, setCarbonFinish] = useState<CarbonFinish>('Gloss');
  const [inspectorMode, setInspectorMode] = useState(false);
  const [inspectorTarget, setInspectorTarget] = useState<InspectorTarget>('overview');

  const selectedCar = getCarById(raceConfig.carId);
  const selectedTrack = getTrackById(raceConfig.trackId);
  const { isTouchDevice, isCompactUi, isPortrait } = useDeviceMode();

  useEffect(() => {
    syncAppHeightVar();
    tryHideAddressBar();
  }, []);

  useMenuGamepadNavigation(!isRacing && !activeCutsceneNode && !showTrialChampionCard);

  const effectiveRaceConfig: RaceConfig = useMemo(() => {
    if (activeStoryChapter) {
      return {
        carId: raceConfig.carId,
        trackId: activeStoryChapter.trackId,
        laps: getStoryRaceLaps(activeStoryChapter, settings.storyRaceLength ?? 'Compact'),
        difficulty: activeStoryChapter.difficulty,
        aiCount: activeStoryChapter.aiCount,
        timeOfDay: activeStoryChapter.timeOfDay,
        raceCategory: activeStoryChapter.raceCategory,
        startingTyre: activeStoryChapter.startingTyre,
      };
    }
    if (activeTrialChapter) {
      return {
        carId: raceConfig.carId,
        trackId: activeTrialChapter.trackId,
        laps: activeTrialChapter.laps,
        difficulty: activeTrialChapter.difficulty,
        aiCount: activeTrialChapter.aiCount,
        timeOfDay: activeTrialChapter.timeOfDay,
        raceCategory: activeTrialChapter.raceCategory,
        startingTyre: activeTrialChapter.startingTyre,
      };
    }
    return raceConfig;
  }, [activeStoryChapter, activeTrialChapter, raceConfig, settings.storyRaceLength]);

  useEffect(() => {
    const handleFirstInteraction = () => {
      soundEngine.unlock();
      soundEngine.setVolumes(settings.soundVolume, settings.musicVolume);
      if (!isRacing) {
        soundEngine.startMenuMusic();
      }
    };
    window.addEventListener('pointerdown', handleFirstInteraction, { once: true });
    window.addEventListener('touchstart', handleFirstInteraction, { once: true });
    window.addEventListener('keydown', handleFirstInteraction, { once: true });
    return () => {
      window.removeEventListener('pointerdown', handleFirstInteraction);
      window.removeEventListener('touchstart', handleFirstInteraction);
      window.removeEventListener('keydown', handleFirstInteraction);
    };
  }, [isRacing, settings.soundVolume, settings.musicVolume]);

  useEffect(() => {
    if (!isRacing && !activeCutsceneNode && !showTrialChampionCard) {
      soundEngine.startMenuMusic();
    } else {
      soundEngine.stopMenuMusic();
    }
  }, [isRacing, activeCutsceneNode, showTrialChampionCard]);

  const handleNavigate = (screen: MenuScreen) => {
    if (screen !== activeScreen) {
      soundEngine.playWhoosh();
    }
    if (screen === 'garage') {
      setGaragePreviewCarId(raceConfig.carId);
    }
    setActiveScreen(screen);
  };

  const handleToggleMute = () => {
    const currentlyMuted = settings.soundVolume === 0 && settings.musicVolume === 0;
    if (currentlyMuted) {
      updateSettings({ soundVolume: 75, musicVolume: 45 });
    } else {
      updateSettings({ soundVolume: 0, musicVolume: 0 });
    }
  };

  const handleUpdateCameraMode = useCallback(
    (mode: CameraMode) => {
      updateSettings({ cameraMode: mode });
    },
    [updateSettings]
  );

  const handleUpdateQuality = useCallback(
    (quality: GraphicsQuality) => {
      updateSettings({ graphicsQuality: quality });
    },
    [updateSettings]
  );

  const handleLaunchStoryNode = (node: StoryCampaignChapter, isReplay = false) => {
    setShowTrialChampionCard(false);
    if (node.kind === 'race' && !isReplay) {
      if (settings.skipStoryDialogue) {
        if (isTouchDevice) void requestImmersiveRaceMode();
        markCutsceneSeen(`${node.id}-intro`);
        setActiveCutsceneNode(null);
        setActiveTrialChapter(null);
        setActiveStoryChapter(node);
        setIsRacing(true);
        return;
      }
      setActiveCutsceneNode({ node, isReplay: false });
      return;
    }
    setActiveCutsceneNode({ node, isReplay });
  };

  const handleLaunchTrial = (trial: StoryChapter) => {
    if (isTouchDevice) void requestImmersiveRaceMode();
    setActiveCutsceneNode(null);
    setActiveStoryChapter(null);
    setActiveTrialChapter(trial);
    setIsRacing(true);
  };

  const nextStoryNode = useMemo(
    () =>
      STORY_CAMPAIGN_CHAPTERS.find(
        (ch) => !storyProgress.completedNodeIds.includes(ch.id) && isStoryNodeUnlocked(ch.id)
      ) ?? null,
    [storyProgress.completedNodeIds, isStoryNodeUnlocked]
  );

  if (isRacing) {
    return (
      <RaceScene
        raceConfig={effectiveRaceConfig}
        carUpgrades={getCarUpgrades(raceConfig.carId)}
        settings={settings}
        driverName={driverName}
        storyChapter={activeStoryChapter}
        trialChapter={activeTrialChapter}
        helmetConfig={helmetConfig}
        initialLapRecord={getLapRecord(effectiveRaceConfig.trackId, effectiveRaceConfig.carId)}
        onSaveLapRecord={saveLapRecord}
        onUpdateCameraMode={handleUpdateCameraMode}
        onAutoDowngradeQuality={handleUpdateQuality}
        onRaceComplete={awardCredits}
        onStoryComplete={recordStoryRaceAttempt}
        onTrialComplete={recordTrialAttempt}
        onMarkCutsceneSeen={markCutsceneSeen}
        onLaunchStoryChapter={(nextId) => {
          const nextCampaign = getStoryCampaignNodeById(nextId);
          if (nextCampaign) {
            setIsRacing(false);
            setActiveStoryChapter(null);
            setActiveTrialChapter(null);
            handleLaunchStoryNode(nextCampaign, false);
            return;
          }
          const nextTrial = getTrialChapterById(nextId);
          if (nextTrial) {
            setActiveStoryChapter(null);
            setActiveTrialChapter(nextTrial);
          }
        }}
        onOpenGarageCar={(carId) => {
          selectCar(carId);
          setGaragePreviewCarId(carId);
          setIsRacing(false);
          setActiveStoryChapter(null);
          setActiveTrialChapter(null);
          setActiveScreen('garage');
        }}
        onExitToMenu={() => {
          const wasStoryOrTrial = Boolean(activeStoryChapter || activeTrialChapter);
          setIsRacing(false);
          setActiveScreen(wasStoryOrTrial ? 'story' : 'home');
          setActiveStoryChapter(null);
          setActiveTrialChapter(null);
        }}
      />
    );
  }

  const showroomCarId = activeScreen === 'garage' ? garagePreviewCarId : raceConfig.carId;
  const activeContextCar = getCarById(showroomCarId);
  const isMuted = settings.soundVolume === 0 && settings.musicVolume === 0;
  const driverLevel = Math.max(
    1,
    1 + storyProgress.completedNodeIds.length + Math.floor(credits / 250000)
  );

  const activeLapRecord = getLapRecord(raceConfig.trackId, raceConfig.carId);

  const carTheme = getCarHeroColor(activeContextCar);
  const trackTheme = getTrackHeroColor(selectedTrack);
  const heroHex = activeScreen === 'tracks' ? trackTheme.hero : carTheme.hero;
  const heroInk = activeScreen === 'tracks' ? trackTheme.heroInk : carTheme.heroInk;
  const secondaryHex = activeScreen === 'tracks' ? trackTheme.neon : carTheme.secondary;
  const neonHex = activeScreen === 'tracks' ? trackTheme.neon : carTheme.neon;
  const spatialThemeMode = resolveSpatialTheme(settings.spatialTheme, raceConfig.timeOfDay);
  const reduceTransparency = Boolean(
    settings.reduceTransparency || settings.graphicsQuality === 'Low' || isCompactUi
  );
  const showDesignSystem =
    Boolean((import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV) &&
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).has('design-system');

  const themeShellStyle = {
    height: 'var(--app-height, 100dvh)',
    '--sp-tint-rgb': hexToRgbCss(heroHex),
    '--mp-hero': heroHex,
    '--mp-hero-ink': heroInk,
    '--mp-hero-rgb': hexToRgbCss(heroHex),
    '--mp-secondary': secondaryHex,
    '--mp-neon': neonHex,
    '--rc-hero': heroHex,
    '--rc-hero-ink': heroInk,
    '--rc-hero-rgb': hexToRgbCss(heroHex),
    '--rc-secondary': secondaryHex,
    '--rc-neon': neonHex,
  } as React.CSSProperties;

  return (
    <div
      style={themeShellStyle}
      data-spatial-theme={spatialThemeMode}
      data-reduce-transparency={reduceTransparency ? 'true' : 'false'}
      className="fixed inset-0 w-full flex flex-col bg-[var(--sp-bg)] text-[var(--sp-ink)] overflow-hidden safe-area-shell"
    >
      {showDesignSystem && <SpatialShowcase />}
      <ShowroomScene
        carId={showroomCarId}
        activeScreen={activeScreen}
        graphicsQuality={settings.graphicsQuality}
        helmetColor={getHelmetColors(helmetConfig).shell}
        carbonFinish={carbonFinish}
        inspectorMode={activeScreen === 'garage' && inspectorMode}
        inspectorTarget={inspectorTarget}
        isCompact={isCompactUi}
        isPortrait={isPortrait}
      />

      {activeScreen !== 'garage' && activeScreen !== 'home' && (
        <div
          className="pointer-events-none fixed inset-0 z-[1] bg-[radial-gradient(circle_at_50%_40%,rgba(9,11,16,0.45),rgba(9,11,16,0.78))]"
          aria-hidden="true"
        />
      )}

      <TopBar
        activeScreen={activeScreen}
        driverName={driverName}
        driverLevel={driverLevel}
        selectedCar={selectedCar}
        selectedTrack={selectedTrack}
        credits={credits}
        isMuted={isMuted}
        isCompact={isCompactUi}
        isTouchDevice={isTouchDevice}
        onNavigate={handleNavigate}
        onToggleMute={handleToggleMute}
      />

      {activeScreen === 'home' && (
        <HomeMenu
          driverName={driverName}
          driverLevel={driverLevel}
          selectedCar={selectedCar}
          selectedTrack={selectedTrack}
          raceConfig={raceConfig}
          bestLapMs={activeLapRecord?.bestLapMs ?? null}
          nextStoryNode={nextStoryNode}
          storyClearedCount={storyProgress.completedNodeIds.length}
          storyTotalCount={STORY_CAMPAIGN_CHAPTERS.length}
          isCompact={isCompactUi}
          isPortrait={isPortrait}
          isTouchDevice={isTouchDevice}
          onNavigate={handleNavigate}
          onQuickStartRace={() => {
            if (isTouchDevice) void requestImmersiveRaceMode();
            setActiveStoryChapter(null);
            setActiveTrialChapter(null);
            setIsRacing(true);
          }}
        />
      )}

      {activeScreen === 'story' && (
        <StoryView
          selectedCar={selectedCar}
          storyProgress={storyProgress}
          trialsProgress={trialsProgress}
          storyRaceLength={settings.storyRaceLength ?? 'Compact'}
          isCompact={isCompactUi}
          isPortrait={isPortrait}
          isStoryNodeUnlocked={isStoryNodeUnlocked}
          isTrialUnlocked={isTrialUnlocked}
          onStartStoryNode={(node) => handleLaunchStoryNode(node, false)}
          onReplayStoryNode={(node) => handleLaunchStoryNode(node, true)}
          onStartTrial={handleLaunchTrial}
          onShowTrialChampionCard={() => setShowTrialChampionCard(true)}
        />
      )}

      {activeScreen === 'play' && (
        <PlayView
          selectedCar={selectedCar}
          carUpgrades={getCarUpgrades(selectedCar.id)}
          selectedTrack={selectedTrack}
          raceConfig={raceConfig}
          isCompact={isCompactUi}
          isPortrait={isPortrait}
          onSetLaps={setLaps}
          onSetDifficulty={setDifficulty}
          onSetAiCount={setAiCount}
          onSetTimeOfDay={setTimeOfDay}
          onSetWeather={setWeather}
          onSetRaceCategory={setRaceCategory}
          onSetStartingTyre={setStartingTyre}
          onSetMandatoryTwoCompoundRule={setMandatoryTwoCompoundRule}
          onNavigate={handleNavigate}
          onStartRace={() => {
            if (isTouchDevice) void requestImmersiveRaceMode();
            setActiveStoryChapter(null);
            setActiveTrialChapter(null);
            setIsRacing(true);
          }}
        />
      )}

      {activeScreen === 'garage' && (
        <GarageView
          selectedCarId={raceConfig.carId}
          previewCarId={garagePreviewCarId}
          credits={credits}
          helmetConfig={helmetConfig}
          brakeBias={settings.brakeBias ?? 56}
          carbonFinish={carbonFinish}
          inspectorMode={inspectorMode}
          inspectorTarget={inspectorTarget}
          storyCh6Completed={storyProgress.completedNodeIds.includes('out-ch6')}
          onSetCarbonFinish={setCarbonFinish}
          onSetInspectorMode={setInspectorMode}
          onSetInspectorTarget={setInspectorTarget}
          isCompact={isCompactUi}
          isPortrait={isPortrait}
          isCarUnlocked={isCarUnlocked}
          getCarUpgrades={getCarUpgrades}
          onPreviewCar={setGaragePreviewCarId}
          onSelectCar={(carId) => {
            selectCar(carId);
            setGaragePreviewCarId(carId);
          }}
          onUnlockCar={unlockCar}
          onPurchaseUpgrade={purchaseUpgrade}
          onRefundUpgrades={refundCarUpgrades}
          onUpdateHelmet={updateHelmetConfig}
          onUpdateBrakeBias={(bias) => updateSettings({ brakeBias: bias })}
        />
      )}

      {activeScreen === 'tracks' && (
        <TrackSelectionView
          selectedTrackId={raceConfig.trackId}
          isCompact={isCompactUi}
          isPortrait={isPortrait}
          onSelectTrack={selectTrack}
        />
      )}

      {activeScreen === 'settings' && (
        <SettingsView
          driverName={driverName}
          settings={settings}
          isCompact={isCompactUi}
          onBack={() => handleNavigate('home')}
          onSetDriverName={setDriverName}
          onUpdateSettings={updateSettings}
          onResetSettings={resetSettings}
        />
      )}

      {!hasCompletedOnboarding && (
        <DriverNameModal initialName={driverName} onSaveName={setDriverName} />
      )}

      {activeCutsceneNode && (() => {
        const { node, isReplay } = activeCutsceneNode;
        const finishCutsceneFlow = () => {
          markCutsceneSeen(`${node.id}-intro`);
          if (isReplay) {
            setActiveCutsceneNode(null);
            return;
          }
          if (node.kind === 'race') {
            if (isTouchDevice) void requestImmersiveRaceMode();
            setActiveCutsceneNode(null);
            setActiveTrialChapter(null);
            setActiveStoryChapter(node);
            setIsRacing(true);
            return;
          }
          completeStoryCutsceneNode(node.id);
          if (node.id === 'out-epilogue') {
            const post = getStoryCampaignNodeById('out-post-credits');
            if (post) {
              setActiveCutsceneNode({ node: post, isReplay: false });
              return;
            }
          }
          setActiveCutsceneNode(null);
        };

        return (
          <StoryCutsceneModal
            title={`${node.code} · ${node.title}`}
            subtitle={node.subtitle}
            lines={node.introLines}
            variant={
              node.kind === 'epilogue'
                ? 'epilogue'
                : node.kind === 'post-credits'
                  ? 'post-credits'
                  : 'intro'
            }
            helmetConfig={NR_CHARACTER_PROFILE.helmet}
            graphicsQuality={settings.graphicsQuality}
            musicMood={node.musicMood}
            skipDialogueRecap={settings.skipStoryDialogue ? node.briefing : undefined}
            choicePrompt={node.choicePrompt}
            explorableSections={node.explorableSections}
            confirmLabel={
              isReplay
                ? 'Close'
                : node.kind === 'race'
                  ? 'Start race'
                  : node.id === 'out-epilogue'
                    ? 'Post-Credits'
                    : 'Continue'
            }
            onComplete={finishCutsceneFlow}
            onSkip={
              isReplay
                ? () => setActiveCutsceneNode(null)
                : node.kind === 'choice'
                  ? () => {}
                  : finishCutsceneFlow
            }
          />
        );
      })()}

      {showTrialChampionCard && (
        <StoryCutsceneModal
          title="Underworld Trials · Complete"
          subtitle="All 10 Challenge Rounds Cleared"
          lines={[
            {
              speaker: 'TITLE',
              text: 'NEXT SEASON: THE CHAMPION DEFENDS.',
              sceneMood: 'black',
            },
          ]}
          variant="trial-end"
          graphicsQuality={settings.graphicsQuality}
          confirmLabel="Back to Paddock"
          onComplete={() => setShowTrialChampionCard(false)}
          onSkip={() => setShowTrialChampionCard(false)}
        />
      )}
    </div>
  );
}

export default App;
