import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_UPGRADES, FORMULA_CARS, getCarById, getCarUpgradeCosts } from '../data/cars';
import { DEFAULT_HELMET_CONFIG, HELMET_PRESETS, HELMET_STRIPE_STYLES } from '../data/characters';
import { STORY_CHAPTERS, getStoryChapterById } from '../data/story';
import { CIRCUIT_TRACKS } from '../data/tracks';
import {
  CarUpgrades,
  Difficulty,
  GameSettings,
  HelmetConfig,
  RaceCategory,
  RaceConfig,
  StoryResultSummary,
  TimeOfDay,
  TyreCompound,
  UpgradeCategory,
} from '../types/game';
import { soundEngine } from '../audio/soundEngine';

const SETTINGS_STORAGE_KEY = 'indus_velocity_settings_v1';
const RACE_CONFIG_STORAGE_KEY = 'indus_velocity_race_config_v1';
const GARAGE_PROGRESS_KEY = 'indus_velocity_garage_v2';
const DRIVER_PROFILE_KEY = 'indus_velocity_driver_v1';
const STORY_PROGRESS_KEY = 'indus_velocity_story_v1';
const HELMET_STORAGE_KEY = 'indus_velocity_helmet_v1';

interface DriverProfile {
  name: string;
  onboarded: boolean;
}

interface StoryProgress {
  completedChapterIds: string[];
  bestFinishByChapter: Record<string, number>;
  seenCutsceneKeys: string[];
}

const DEFAULT_DRIVER_PROFILE: DriverProfile = {
  name: 'Racer',
  onboarded: false,
};

const DEFAULT_STORY_PROGRESS: StoryProgress = {
  completedChapterIds: [],
  bestFinishByChapter: {},
  seenCutsceneKeys: [],
};

function detectIsTouchDevice(): boolean {
  return (
    typeof window !== 'undefined' &&
    ('ontouchstart' in window || navigator.maxTouchPoints > 0)
  );
}

function getDefaultSettings(): GameSettings {
  const isTouch = detectIsTouchDevice();
  return {
    graphicsQuality: isTouch ? 'Low' : 'Medium',
    soundVolume: 75,
    musicVolume: 45,
    cameraMode: 'Chase',
    showMinimap: true,
    showRacingLine: true,
    touchControls: 'Auto',
    touchSteeringMode: 'Buttons',
    touchControlSize: 'M',
    touchControlOpacity: 45,
    touchLeftHanded: false,
    touchHaptics: true,
    skipStoryDialogue: false,
    showHadesGhost: true,
    handlingPreset: 'Normal',
    transmissionMode: 'Automatic',
    absEnabled: true,
    brakeBias: 56,
    cosmeticDamageEnabled: true,
  };
}

const DEFAULT_RACE_CONFIG: RaceConfig = {
  carId: FORMULA_CARS[0].id,
  trackId: CIRCUIT_TRACKS[0].id,
  laps: 3,
  difficulty: 'Pro',
  aiCount: 5,
  timeOfDay: 'Evening',
  raceCategory: 'Grand Prix',
  startingTyre: 'Medium',
};

interface GarageProgress {
  credits: number;
  upgradesByCar: Record<string, CarUpgrades>;
  unlockedCarIds: string[];
}

const DEFAULT_GARAGE_PROGRESS: GarageProgress = {
  credits: 100000,
  upgradesByCar: {},
  unlockedCarIds: [FORMULA_CARS[0].id],
};

function loadFromStorage<T extends object>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return fallback;
    return { ...fallback, ...(parsed as Partial<T>) };
  } catch {
    return fallback;
  }
}

const VALID_DIFFICULTIES: Difficulty[] = ['Rookie', 'Pro', 'Ace', 'Extreme'];

export function useGameConfig() {
  const [settings, setSettings] = useState<GameSettings>(() => {
    const defaults = getDefaultSettings();
    const loaded = loadFromStorage(SETTINGS_STORAGE_KEY, defaults);
    return {
      ...defaults,
      ...loaded,
      touchControlOpacity: Math.min(80, Math.max(25, Number(loaded.touchControlOpacity) || 45)),
      skipStoryDialogue: Boolean(loaded.skipStoryDialogue),
      showHadesGhost: loaded.showHadesGhost !== false,
      handlingPreset:
        loaded.handlingPreset === 'Beginner' || loaded.handlingPreset === 'Pro'
          ? loaded.handlingPreset
          : 'Normal',
      transmissionMode: loaded.transmissionMode === 'Manual' ? 'Manual' : 'Automatic',
      absEnabled: loaded.absEnabled !== false,
      brakeBias: Math.min(66, Math.max(48, Number(loaded.brakeBias) || 56)),
      cosmeticDamageEnabled: loaded.cosmeticDamageEnabled !== false,
    };
  });

  const [garageProgress, setGarageProgress] = useState<GarageProgress>(() => {
    const loaded = loadFromStorage(GARAGE_PROGRESS_KEY, DEFAULT_GARAGE_PROGRESS);
    const rawIds = Array.isArray(loaded.unlockedCarIds) ? loaded.unlockedCarIds : [];
    const unlockedSet = new Set(rawIds.filter((id): id is string => typeof id === 'string'));
    unlockedSet.add(FORMULA_CARS[0].id);
    const credits =
      typeof loaded.credits === 'number' && Number.isFinite(loaded.credits) && loaded.credits >= 0
        ? Math.floor(loaded.credits)
        : DEFAULT_GARAGE_PROGRESS.credits;
    const upgradesByCar =
      loaded.upgradesByCar && typeof loaded.upgradesByCar === 'object' && !Array.isArray(loaded.upgradesByCar)
        ? loaded.upgradesByCar
        : {};
    return {
      credits,
      upgradesByCar,
      unlockedCarIds: Array.from(unlockedSet),
    };
  });

  const [raceConfig, setRaceConfig] = useState<RaceConfig>(() => {
    const loaded = loadFromStorage(RACE_CONFIG_STORAGE_KEY, DEFAULT_RACE_CONFIG);
    const savedProgress = loadFromStorage(GARAGE_PROGRESS_KEY, DEFAULT_GARAGE_PROGRESS);
    const savedIds = Array.isArray(savedProgress.unlockedCarIds) ? savedProgress.unlockedCarIds : [];
    const carKnown = FORMULA_CARS.some((c) => c.id === loaded.carId);
    const carUnlocked =
      carKnown && (loaded.carId === FORMULA_CARS[0].id || savedIds.includes(loaded.carId));
    const trackKnown = CIRCUIT_TRACKS.some((t) => t.id === loaded.trackId);
    const difficulty = VALID_DIFFICULTIES.includes(loaded.difficulty)
      ? loaded.difficulty
      : DEFAULT_RACE_CONFIG.difficulty;
    return {
      ...loaded,
      carId: carUnlocked ? loaded.carId : FORMULA_CARS[0].id,
      trackId: trackKnown ? loaded.trackId : CIRCUIT_TRACKS[0].id,
      difficulty,
    };
  });

  const [driverProfile, setDriverProfile] = useState<DriverProfile>(() => {
    const loaded = loadFromStorage(DRIVER_PROFILE_KEY, DEFAULT_DRIVER_PROFILE);
    const cleanedName =
      typeof loaded.name === 'string' && loaded.name.trim().length > 0
        ? loaded.name.trim().slice(0, 18)
        : DEFAULT_DRIVER_PROFILE.name;
    return {
      name: cleanedName,
      onboarded: Boolean(loaded.onboarded) && cleanedName.length > 0,
    };
  });

  const [storyProgress, setStoryProgress] = useState<StoryProgress>(() => {
    const loaded = loadFromStorage(STORY_PROGRESS_KEY, DEFAULT_STORY_PROGRESS);
    const validIds = new Set(STORY_CHAPTERS.map((c) => c.id));
    const completed = Array.isArray(loaded.completedChapterIds)
      ? loaded.completedChapterIds.filter((id): id is string => typeof id === 'string' && validIds.has(id))
      : [];
    const bestMap =
      loaded.bestFinishByChapter &&
      typeof loaded.bestFinishByChapter === 'object' &&
      !Array.isArray(loaded.bestFinishByChapter)
        ? loaded.bestFinishByChapter
        : {};
    const seenCutscenes = Array.isArray(loaded.seenCutsceneKeys)
      ? loaded.seenCutsceneKeys.filter((k): k is string => typeof k === 'string')
      : [];
    return {
      completedChapterIds: completed,
      bestFinishByChapter: bestMap,
      seenCutsceneKeys: seenCutscenes,
    };
  });

  const [helmetConfig, setHelmetConfig] = useState<HelmetConfig>(() => {
    const loaded = loadFromStorage(HELMET_STORAGE_KEY, DEFAULT_HELMET_CONFIG);
    const validPreset = HELMET_PRESETS.some((p) => p.id === loaded.presetId)
      ? loaded.presetId
      : DEFAULT_HELMET_CONFIG.presetId;
    const validStripe = HELMET_STRIPE_STYLES.some((s) => s.id === loaded.stripeStyle)
      ? loaded.stripeStyle
      : DEFAULT_HELMET_CONFIG.stripeStyle;
    return { presetId: validPreset, stripeStyle: validStripe };
  });

  useEffect(() => {
    try {
      localStorage.setItem(HELMET_STORAGE_KEY, JSON.stringify(helmetConfig));
    } catch {
      // Ignore storage quota errors
    }
  }, [helmetConfig]);

  const updateHelmetConfig = useCallback((patch: Partial<HelmetConfig>) => {
    setHelmetConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const garageProgressRef = useRef(garageProgress);
  useEffect(() => {
    garageProgressRef.current = garageProgress;
  }, [garageProgress]);

  const storyProgressRef = useRef(storyProgress);
  useEffect(() => {
    storyProgressRef.current = storyProgress;
  }, [storyProgress]);

  useEffect(() => {
    try {
      localStorage.setItem(DRIVER_PROFILE_KEY, JSON.stringify(driverProfile));
    } catch {
      // Ignore storage quota errors
    }
  }, [driverProfile]);

  useEffect(() => {
    try {
      localStorage.setItem(STORY_PROGRESS_KEY, JSON.stringify(storyProgress));
    } catch {
      // Ignore storage quota errors
    }
  }, [storyProgress]);

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage quota errors
    }
    soundEngine.setVolumes(settings.soundVolume, settings.musicVolume);
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(RACE_CONFIG_STORAGE_KEY, JSON.stringify(raceConfig));
    } catch {
      // Ignore storage quota errors
    }
  }, [raceConfig]);

  useEffect(() => {
    try {
      localStorage.setItem(GARAGE_PROGRESS_KEY, JSON.stringify(garageProgress));
    } catch {
      // Ignore storage quota errors
    }
  }, [garageProgress]);

  const updateSettings = useCallback((patch: Partial<GameSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const selectCar = useCallback((carId: string) => {
    setRaceConfig((prev) => ({ ...prev, carId }));
  }, []);

  const selectTrack = useCallback((trackId: string) => {
    setRaceConfig((prev) => ({ ...prev, trackId }));
  }, []);

  const setLaps = useCallback((laps: number) => {
    setRaceConfig((prev) => ({ ...prev, laps }));
  }, []);

  const setDifficulty = useCallback((difficulty: Difficulty) => {
    setRaceConfig((prev) => ({ ...prev, difficulty }));
  }, []);

  const setAiCount = useCallback((aiCount: number) => {
    setRaceConfig((prev) => ({ ...prev, aiCount }));
  }, []);

  const setTimeOfDay = useCallback((timeOfDay: TimeOfDay) => {
    setRaceConfig((prev) => ({ ...prev, timeOfDay }));
  }, []);

  const setRaceCategory = useCallback((raceCategory: RaceCategory) => {
    setRaceConfig((prev) => ({ ...prev, raceCategory }));
  }, []);

  const setStartingTyre = useCallback((startingTyre: TyreCompound) => {
    setRaceConfig((prev) => ({ ...prev, startingTyre }));
  }, []);

  const getCarUpgrades = useCallback(
    (carId: string): CarUpgrades => {
      return garageProgress.upgradesByCar[carId] ?? DEFAULT_UPGRADES;
    },
    [garageProgress.upgradesByCar]
  );

  const purchaseUpgrade = useCallback((carId: string, category: UpgradeCategory): boolean => {
    const snap = garageProgressRef.current;
    const snapCurrent = snap.upgradesByCar[carId] ?? DEFAULT_UPGRADES;
    const snapLevel = snapCurrent[category];
    if (snapLevel >= 3) return false;
    const costs = getCarUpgradeCosts(carId);
    const snapCost = costs[snapLevel + 1];
    if (snap.credits < snapCost) return false;

    setGarageProgress((prev) => {
      const current = prev.upgradesByCar[carId] ?? { ...DEFAULT_UPGRADES };
      const level = current[category];
      if (level >= 3) return prev;
      const cost = getCarUpgradeCosts(carId)[level + 1];
      if (prev.credits < cost) return prev;

      return {
        ...prev,
        credits: prev.credits - cost,
        upgradesByCar: {
          ...prev.upgradesByCar,
          [carId]: {
            ...current,
            [category]: level + 1,
          },
        },
      };
    });
    return true;
  }, []);

  const refundCarUpgrades = useCallback((carId: string) => {
    setGarageProgress((prev) => {
      const current = prev.upgradesByCar[carId];
      if (!current) return prev;
      let refunded = 0;
      const costs = getCarUpgradeCosts(carId);
      (['engine', 'aero', 'chassis', 'brakes'] as UpgradeCategory[]).forEach((cat) => {
        for (let lvl = 1; lvl <= current[cat]; lvl++) {
          refunded += costs[lvl];
        }
      });
      if (refunded === 0) return prev;
      const nextMap = { ...prev.upgradesByCar };
      delete nextMap[carId];
      return {
        ...prev,
        credits: prev.credits + refunded,
        upgradesByCar: nextMap,
      };
    });
  }, []);

  const awardCredits = useCallback((amount: number) => {
    if (amount <= 0) return;
    setGarageProgress((prev) => ({
      ...prev,
      credits: prev.credits + amount,
    }));
  }, []);

  const isCarUnlocked = useCallback(
    (carId: string): boolean => {
      const car = getCarById(carId);
      if (!car.priceCredits) return true;
      return garageProgress.unlockedCarIds.includes(carId);
    },
    [garageProgress.unlockedCarIds]
  );

  const unlockCar = useCallback((carId: string): boolean => {
    const car = getCarById(carId);
    const price = car.priceCredits ?? 0;
    const snap = garageProgressRef.current;
    if (snap.unlockedCarIds.includes(carId)) return true;
    if (snap.credits < price) return false;

    setGarageProgress((prev) => {
      if (prev.unlockedCarIds.includes(carId)) return prev;
      if (prev.credits < price) return prev;
      return {
        ...prev,
        credits: prev.credits - price,
        unlockedCarIds: [...prev.unlockedCarIds, carId],
      };
    });
    return true;
  }, []);

  const resetSettings = useCallback(() => {
    setSettings(getDefaultSettings());
  }, []);

  const setDriverName = useCallback((rawName: string) => {
    const trimmed = rawName.trim().slice(0, 18);
    if (!trimmed) return;
    setDriverProfile({
      name: trimmed,
      onboarded: true,
    });
  }, []);

  const isStoryChapterUnlocked = useCallback(
    (chapterId: string): boolean => {
      const idx = STORY_CHAPTERS.findIndex((c) => c.id === chapterId);
      if (idx <= 0) return true;
      const prevChapter = STORY_CHAPTERS[idx - 1];
      return storyProgress.completedChapterIds.includes(prevChapter.id);
    },
    [storyProgress.completedChapterIds]
  );

  const isStoryChapterCompleted = useCallback(
    (chapterId: string): boolean => {
      return storyProgress.completedChapterIds.includes(chapterId);
    },
    [storyProgress.completedChapterIds]
  );

  const grantCarUnlock = useCallback((carId: string) => {
    setGarageProgress((prev) => {
      if (prev.unlockedCarIds.includes(carId)) return prev;
      return {
        ...prev,
        unlockedCarIds: [...prev.unlockedCarIds, carId],
      };
    });
  }, []);

  const markCutsceneSeen = useCallback((key: string) => {
    if (!key) return;
    setStoryProgress((prev) => {
      if (prev.seenCutsceneKeys.includes(key)) return prev;
      return {
        ...prev,
        seenCutsceneKeys: [...prev.seenCutsceneKeys, key],
      };
    });
  }, []);

  const hasSeenCutscene = useCallback(
    (key: string): boolean => storyProgress.seenCutsceneKeys.includes(key),
    [storyProgress.seenCutsceneKeys]
  );

  const recordStoryAttempt = useCallback(
    (
      chapterId: string,
      finishPosition: number,
      beatGhost = false,
      extra?: {
        beatGhostLap?: boolean;
        playerBestLapMs?: number | null;
        ghostBestLapMs?: number | null;
        pitStopsDone?: number;
      }
    ): StoryResultSummary | null => {
      const chapter = getStoryChapterById(chapterId);
      if (!chapter) return null;

      const current = storyProgressRef.current;
      const posOk = finishPosition <= chapter.targetPosition;
      const mandatoryPitMet =
        !chapter.mandatoryPitStops || (extra?.pitStopsDone ?? 0) >= chapter.mandatoryPitStops;
      const beatGhostLap = chapter.requireBeatGhostLap ? Boolean(extra?.beatGhostLap) : true;
      const passed = posOk && mandatoryPitMet && beatGhostLap;

      let failureReason: string | undefined;
      if (!posOk) {
        failureReason = `Finished P${finishPosition} (needed P${chapter.targetPosition} or better)`;
      } else if (!mandatoryPitMet) {
        failureReason = `Mandatory pit stop missed (${extra?.pitStopsDone ?? 0}/${chapter.mandatoryPitStops})`;
      } else if (!beatGhostLap) {
        failureReason = 'Best lap slower than Hades ghost lap time';
      }

      const alreadyCompleted = current.completedChapterIds.includes(chapterId);
      const bonusRsAwarded = passed && !alreadyCompleted ? chapter.bonusRs : 0;

      setStoryProgress((prev) => {
        const prevBest = prev.bestFinishByChapter[chapterId];
        const nextBest =
          typeof prevBest === 'number' ? Math.min(prevBest, finishPosition) : finishPosition;
        const nextCompleted =
          passed && !prev.completedChapterIds.includes(chapterId)
            ? [...prev.completedChapterIds, chapterId]
            : prev.completedChapterIds;

        return {
          ...prev,
          completedChapterIds: nextCompleted,
          bestFinishByChapter: {
            ...prev.bestFinishByChapter,
            [chapterId]: nextBest,
          },
        };
      });

      if (bonusRsAwarded > 0) {
        awardCredits(bonusRsAwarded);
      }

      let unlockedCarId: string | undefined;
      let unlockedCarName: string | undefined;
      if (passed && chapter.unlocksCarId) {
        grantCarUnlock(chapter.unlocksCarId);
        unlockedCarId = chapter.unlocksCarId;
        unlockedCarName = getCarById(chapter.unlocksCarId).name;
      }

      const idx = STORY_CHAPTERS.findIndex((c) => c.id === chapterId);
      const nextChapter = idx >= 0 && idx + 1 < STORY_CHAPTERS.length ? STORY_CHAPTERS[idx + 1] : null;

      return {
        chapterId: chapter.id,
        chapterNumber: chapter.chapterNumber,
        chapterTitle: chapter.title,
        targetPosition: chapter.targetPosition,
        passed,
        bonusRsAwarded,
        nextChapterId: nextChapter ? nextChapter.id : null,
        unlockedCarId,
        unlockedCarName,
        beatGhost,
        beatGhostLap: chapter.requireBeatGhostLap ? beatGhostLap : undefined,
        playerBestLapMs: extra?.playerBestLapMs,
        ghostBestLapMs: extra?.ghostBestLapMs,
        mandatoryPitMet: chapter.mandatoryPitStops ? mandatoryPitMet : undefined,
        failureReason,
      };
    },
    [awardCredits, grantCarUnlock]
  );

  return {
    settings,
    helmetConfig,
    raceConfig,
    credits: garageProgress.credits,
    driverName: driverProfile.name,
    hasCompletedOnboarding: driverProfile.onboarded,
    storyProgress,
    setDriverName,
    updateHelmetConfig,
    isStoryChapterUnlocked,
    isStoryChapterCompleted,
    markCutsceneSeen,
    hasSeenCutscene,
    recordStoryAttempt,
    isCarUnlocked,
    unlockCar,
    grantCarUnlock,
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
  };
}
