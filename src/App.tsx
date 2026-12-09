import { useCallback, useEffect, useMemo, useState } from 'react';
import { getCarById } from './data/cars';
import { STORY_CHAPTERS, getStoryChapterById } from './data/story';
import { getTrackById } from './data/tracks';
import { useGameConfig } from './hooks/useGameConfig';
import { soundEngine } from './audio/soundEngine';
import { useMenuGamepadNavigation } from './input/gamepad';
import { CameraMode, GraphicsQuality, MenuScreen, RaceConfig, StoryChapter } from './types/game';
import { ShowroomScene } from './components/three/ShowroomScene';
import { RaceScene } from './components/three/RaceScene';
import { TopBar } from './components/menu/TopBar';
import { HomeMenu } from './components/menu/HomeMenu';
import { PlayView } from './components/menu/PlayView';
import { StoryView } from './components/menu/StoryView';
import { GarageView } from './components/menu/GarageView';
import { TrackSelectionView } from './components/menu/TrackSelectionView';
import { SettingsView } from './components/menu/SettingsView';
import { DriverNameModal } from './components/menu/DriverNameModal';

export function App() {
  const {
    settings,
    raceConfig,
    credits,
    driverName,
    hasCompletedOnboarding,
    storyProgress,
    setDriverName,
    isStoryChapterUnlocked,
    recordStoryAttempt,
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
    setRaceCategory,
    setStartingTyre,
    resetSettings,
  } = useGameConfig();

  const [activeScreen, setActiveScreen] = useState<MenuScreen>('home');
  const [isRacing, setIsRacing] = useState(false);
  const [activeStoryChapter, setActiveStoryChapter] = useState<StoryChapter | null>(null);
  const [garagePreviewCarId, setGaragePreviewCarId] = useState<string>(raceConfig.carId);

  const selectedCar = getCarById(raceConfig.carId);
  const selectedTrack = getTrackById(raceConfig.trackId);

  useMenuGamepadNavigation(!isRacing);

  const effectiveRaceConfig: RaceConfig = useMemo(() => {
    if (!activeStoryChapter) return raceConfig;
    return {
      carId: raceConfig.carId,
      trackId: activeStoryChapter.trackId,
      laps: activeStoryChapter.laps,
      difficulty: activeStoryChapter.difficulty,
      aiCount: activeStoryChapter.aiCount,
      timeOfDay: activeStoryChapter.timeOfDay,
      raceCategory: activeStoryChapter.raceCategory,
      startingTyre: activeStoryChapter.startingTyre,
    };
  }, [activeStoryChapter, raceConfig]);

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
    if (!isRacing) {
      soundEngine.startMenuMusic();
    } else {
      soundEngine.stopMenuMusic();
    }
  }, [isRacing]);

  const handleNavigate = (screen: MenuScreen) => {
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

  const handleLaunchStoryChapter = (chapter: StoryChapter) => {
    setActiveStoryChapter(chapter);
    setIsRacing(true);
  };

  if (isRacing) {
    return (
      <RaceScene
        raceConfig={effectiveRaceConfig}
        carUpgrades={getCarUpgrades(raceConfig.carId)}
        settings={settings}
        driverName={driverName}
        storyChapter={activeStoryChapter}
        onUpdateCameraMode={handleUpdateCameraMode}
        onAutoDowngradeQuality={handleUpdateQuality}
        onRaceComplete={awardCredits}
        onStoryComplete={recordStoryAttempt}
        onLaunchStoryChapter={(nextId) => {
          const nextChapter = getStoryChapterById(nextId);
          if (nextChapter) {
            setActiveStoryChapter(nextChapter);
          }
        }}
        onExitToMenu={() => {
          setIsRacing(false);
          setActiveScreen(activeStoryChapter ? 'story' : 'home');
          setActiveStoryChapter(null);
        }}
      />
    );
  }

  const showroomCarId = activeScreen === 'garage' ? garagePreviewCarId : raceConfig.carId;
  const isMuted = settings.soundVolume === 0 && settings.musicVolume === 0;

  return (
    <div className="relative w-full h-full flex flex-col bg-[#090A0C] text-white overflow-hidden">
      <div className="rotate-device-overlay" role="status" aria-live="polite">
        <div className="rotate-device-phone" aria-hidden="true">↻</div>
        <strong>Rotate your device</strong>
        <span>Landscape view gives you the best menu and garage experience.</span>
      </div>

      <ShowroomScene
        carId={showroomCarId}
        activeScreen={activeScreen}
        graphicsQuality={settings.graphicsQuality}
      />

      <div
        className={`pointer-events-none fixed inset-0 z-[1] transition-opacity duration-300 ${
          activeScreen === 'garage'
            ? 'opacity-0'
            : activeScreen === 'home'
              ? 'bg-gradient-to-r from-[#0A0B0E]/92 via-[#0A0B0E]/45 to-transparent'
              : 'bg-[#0A0B0E]/75'
        }`}
        aria-hidden="true"
      />

      <TopBar
        activeScreen={activeScreen}
        driverName={driverName}
        selectedCar={selectedCar}
        selectedTrack={selectedTrack}
        credits={credits}
        isMuted={isMuted}
        onNavigate={handleNavigate}
        onToggleMute={handleToggleMute}
      />

      {activeScreen === 'home' && (
        <HomeMenu
          driverName={driverName}
          selectedCar={selectedCar}
          selectedTrack={selectedTrack}
          raceConfig={raceConfig}
          storyClearedCount={storyProgress.completedChapterIds.length}
          storyTotalCount={STORY_CHAPTERS.length}
          onNavigate={handleNavigate}
          onQuickStartRace={() => {
            setActiveStoryChapter(null);
            setIsRacing(true);
          }}
        />
      )}

      {activeScreen === 'story' && (
        <StoryView
          driverName={driverName}
          selectedCar={selectedCar}
          completedChapterIds={storyProgress.completedChapterIds}
          bestFinishByChapter={storyProgress.bestFinishByChapter}
          isChapterUnlocked={isStoryChapterUnlocked}
          onStartChapter={handleLaunchStoryChapter}
        />
      )}

      {activeScreen === 'play' && (
        <PlayView
          selectedCar={selectedCar}
          carUpgrades={getCarUpgrades(selectedCar.id)}
          selectedTrack={selectedTrack}
          raceConfig={raceConfig}
          onSetLaps={setLaps}
          onSetDifficulty={setDifficulty}
          onSetAiCount={setAiCount}
          onSetTimeOfDay={setTimeOfDay}
          onSetRaceCategory={setRaceCategory}
          onSetStartingTyre={setStartingTyre}
          onNavigate={handleNavigate}
          onStartRace={() => {
            setActiveStoryChapter(null);
            setIsRacing(true);
          }}
        />
      )}

      {activeScreen === 'garage' && (
        <GarageView
          selectedCarId={raceConfig.carId}
          previewCarId={garagePreviewCarId}
          credits={credits}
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
        />
      )}

      {activeScreen === 'tracks' && (
        <TrackSelectionView
          selectedTrackId={raceConfig.trackId}
          onSelectTrack={selectTrack}
        />
      )}

      {activeScreen === 'settings' && (
        <SettingsView
          driverName={driverName}
          settings={settings}
          onSetDriverName={setDriverName}
          onUpdateSettings={updateSettings}
          onResetSettings={resetSettings}
        />
      )}

      {!hasCompletedOnboarding && (
        <DriverNameModal initialName={driverName} onSaveName={setDriverName} />
      )}
    </div>
  );
}

export default App;
