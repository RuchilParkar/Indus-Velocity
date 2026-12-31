import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_UPGRADES, FORMULA_CARS, getCarById, getCarUpgradeCosts } from '../data/cars';
import { DEFAULT_HELMET_CONFIG, HELMET_PRESETS, HELMET_STRIPE_STYLES } from '../data/characters';
import {
  STORY_CAMPAIGN_CHAPTERS,
  STORY_CHAPTERS,
  getStoryCampaignNodeById,
} from '../data/story';
import { UNDERWORLD_TRIALS, getTrialChapterById } from '../data/trials';
import { CIRCUIT_TRACKS } from '../data/tracks';
import {
  CarUpgrades,
  Difficulty,
  GameSettings,
  HelmetConfig,
  LapRecord,
  RaceCategory,
  RaceConfig,
  StoryAchievementId,
  StoryRaceLength,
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
const LEGACY_STORY_PROGRESS_KEY = 'indus_velocity_story_v1';
const STORY_CAMPAIGN_PROGRESS_KEY = 'indus_velocity_story_v2';
const TRIALS_PROGRESS_KEY = 'indus_velocity_trials_v1';
const HELMET_STORAGE_KEY = 'indus_velocity_helmet_v1';
const LAP_RECORDS_STORAGE_KEY = 'indus_velocity_lap_records_v2';
const LEGACY_LAP_RECORDS_STORAGE_KEY = 'indus_velocity_lap_records_v1';

/** Temporary override making every Formula car free to select & drive without clearing saved unlocks. */
export const FREE_ALL_CARS_TEMP = false;

interface DriverProfile {
  name: string;
  onboarded: boolean;
}

export interface StoryCampaignProgress {
  completedNodeIds: string[];
  bonusMetIds: string[];
  bestFinishByChapter: Record<string, number>;
  seenCutsceneKeys: string[];
  achievements: StoryAchievementId[];
  savedJunInCh4: boolean;
  trialsUnlocked: boolean;
}

export interface TrialsProgress {
  completedChapterIds: string[];
  bestFinishByChapter: Record<string, number>;
}

const DEFAULT_DRIVER_PROFILE: DriverProfile = {
  name: 'Racer',
  onboarded: false,
};

const DEFAULT_STORY_CAMPAIGN_PROGRESS: StoryCampaignProgress = {
  completedNodeIds: [],
  bonusMetIds: [],
  bestFinishByChapter: {},
  seenCutsceneKeys: [],
  achievements: [],
  savedJunInCh4: false,
  trialsUnlocked: false,
};

const DEFAULT_TRIALS_PROGRESS: TrialsProgress = {
  completedChapterIds: [],
  bestFinishByChapter: {},
};

const STORY_RACE_NODE_IDS = ['out-ch1', 'out-ch3', 'out-ch4', 'out-ch6'] as const;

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
    cameraMode: 'Cockpit',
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
    storyRaceLength: 'Compact',
    handlingPreset: 'Normal',
    transmissionMode: 'Automatic',
    absEnabled: true,
    brakeBias: 56,
    cosmeticDamageEnabled: true,
    smoothPerformance: true,
    cameraShake: true,
    steeringSensitivity: 100,
    cockpitFov: 100,
    headMotion: 'Normal',
    cockpitHud: 'Minimal',
    dashStyle: 'Wrap-around',
    speedUnit: 'kmh',
    weatherQuality: isTouch ? 'Low' : 'High',
    cloudResolution: 'Quarter',
    cloudSteps: 12,
    spatialTheme: 'Auto',
    reduceTransparency: isTouch,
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
  weather: 'Clear',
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
      graphicsQuality: (
        loaded.graphicsQuality === 'Low' ||
        loaded.graphicsQuality === 'Medium' ||
        loaded.graphicsQuality === 'High' ||
        loaded.graphicsQuality === 'Ultra'
          ? loaded.graphicsQuality
          : defaults.graphicsQuality
      ) as GameSettings['graphicsQuality'],
      skipStoryDialogue: Boolean(loaded.skipStoryDialogue),
      showHadesGhost: loaded.showHadesGhost !== false,
      storyRaceLength: (
        loaded.storyRaceLength === 'Medium' || loaded.storyRaceLength === 'Full'
          ? loaded.storyRaceLength
          : 'Compact'
      ) as StoryRaceLength,
      handlingPreset:
        loaded.handlingPreset === 'Beginner' || loaded.handlingPreset === 'Pro'
          ? loaded.handlingPreset
          : 'Normal',
      transmissionMode: loaded.transmissionMode === 'Manual' ? 'Manual' : 'Automatic',
      absEnabled: loaded.absEnabled !== false,
      brakeBias: Math.min(66, Math.max(48, Number(loaded.brakeBias) || 56)),
      cosmeticDamageEnabled: loaded.cosmeticDamageEnabled !== false,
      smoothPerformance: loaded.smoothPerformance !== false,
      cameraShake: loaded.cameraShake !== false,
      steeringSensitivity: Math.min(150, Math.max(50, Number(loaded.steeringSensitivity) || 100)),
      cockpitFov: Math.min(120, Math.max(80, Number(loaded.cockpitFov) || 100)),
      headMotion:
        loaded.headMotion === 'Off' || loaded.headMotion === 'Low' || loaded.headMotion === 'Normal'
          ? loaded.headMotion
          : 'Normal',
      cockpitHud: loaded.cockpitHud === 'Full' ? 'Full' : 'Minimal',
      dashStyle:
        loaded.dashStyle === 'Compact' || loaded.dashStyle === 'Minimal'
          ? loaded.dashStyle
          : 'Wrap-around',
      speedUnit: loaded.speedUnit === 'mph' ? 'mph' : 'kmh',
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
      carKnown &&
      (FREE_ALL_CARS_TEMP || loaded.carId === FORMULA_CARS[0].id || savedIds.includes(loaded.carId));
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

  const [lapRecords, setLapRecords] = useState<Record<string, LapRecord>>(() => {
    try {
      localStorage.removeItem(LEGACY_LAP_RECORDS_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    const loaded = loadFromStorage<Record<string, LapRecord>>(LAP_RECORDS_STORAGE_KEY, {});
    if (!loaded || typeof loaded !== 'object' || Array.isArray(loaded)) return {};
    const cleaned: Record<string, LapRecord> = {};
    for (const [key, rec] of Object.entries(loaded)) {
      if (
        rec &&
        typeof rec.bestLapMs === 'number' &&
        Number.isFinite(rec.bestLapMs) &&
        rec.bestLapMs > 1000 &&
        Array.isArray(rec.bestSectorsMs) &&
        rec.bestSectorsMs.length === 3
      ) {
        cleaned[key] = {
          bestLapMs: rec.bestLapMs,
          bestSectorsMs: [
            typeof rec.bestSectorsMs[0] === 'number' ? rec.bestSectorsMs[0] : null,
            typeof rec.bestSectorsMs[1] === 'number' ? rec.bestSectorsMs[1] : null,
            typeof rec.bestSectorsMs[2] === 'number' ? rec.bestSectorsMs[2] : null,
          ],
          sectorTraceMs: Array.isArray(rec.sectorTraceMs)
            ? rec.sectorTraceMs.filter((n): n is number => typeof n === 'number' && Number.isFinite(n))
            : undefined,
          updatedAt: typeof rec.updatedAt === 'number' ? rec.updatedAt : Date.now(),
        };
      }
    }
    return cleaned;
  });

  useEffect(() => {
    try {
      localStorage.setItem(LAP_RECORDS_STORAGE_KEY, JSON.stringify(lapRecords));
    } catch {
      // Ignore storage quota errors
    }
  }, [lapRecords]);

  const getLapRecord = useCallback(
    (trackId: string, carId: string): LapRecord | null => {
      return lapRecords[`${trackId}::${carId}`] ?? null;
    },
    [lapRecords]
  );

  const saveLapRecord = useCallback(
    (
      trackId: string,
      carId: string,
      lapMs: number,
      sectorsMs: [number | null, number | null, number | null],
      sectorTraceMs?: number[]
    ) => {
      if (!Number.isFinite(lapMs) || lapMs <= 1000) return;
      const key = `${trackId}::${carId}`;
      setLapRecords((prev) => {
        const existing = prev[key];
        const isNewBestLap = !existing || lapMs < existing.bestLapMs;
        const nextBestSectors: [number | null, number | null, number | null] = [
          sectorsMs[0] !== null && (!existing?.bestSectorsMs[0] || sectorsMs[0] < existing.bestSectorsMs[0])
            ? sectorsMs[0]
            : existing?.bestSectorsMs[0] ?? null,
          sectorsMs[1] !== null && (!existing?.bestSectorsMs[1] || sectorsMs[1] < existing.bestSectorsMs[1])
            ? sectorsMs[1]
            : existing?.bestSectorsMs[1] ?? null,
          sectorsMs[2] !== null && (!existing?.bestSectorsMs[2] || sectorsMs[2] < existing.bestSectorsMs[2])
            ? sectorsMs[2]
            : existing?.bestSectorsMs[2] ?? null,
        ];
        if (
          existing &&
          !isNewBestLap &&
          nextBestSectors[0] === existing.bestSectorsMs[0] &&
          nextBestSectors[1] === existing.bestSectorsMs[1] &&
          nextBestSectors[2] === existing.bestSectorsMs[2]
        ) {
          return prev;
        }
        return {
          ...prev,
          [key]: {
            bestLapMs: isNewBestLap ? lapMs : existing.bestLapMs,
            bestSectorsMs: nextBestSectors,
            sectorTraceMs: isNewBestLap && sectorTraceMs ? sectorTraceMs : existing?.sectorTraceMs,
            updatedAt: Date.now(),
          },
        };
      });
    },
    []
  );

  const [storyProgress, setStoryProgress] = useState<StoryCampaignProgress>(() => {
    const loaded = loadFromStorage(STORY_CAMPAIGN_PROGRESS_KEY, DEFAULT_STORY_CAMPAIGN_PROGRESS);
    const validIds = new Set(STORY_CAMPAIGN_CHAPTERS.map((c) => c.id));
    const validAchievements = new Set<StoryAchievementId>([
      'always-come-back',
      'kindness-is-fast',
      'outside-of-the-styx',
    ]);
    const completed = Array.isArray(loaded.completedNodeIds)
      ? loaded.completedNodeIds.filter((id): id is string => typeof id === 'string' && validIds.has(id))
      : [];
    const bonusMetIds = Array.isArray(loaded.bonusMetIds)
      ? loaded.bonusMetIds.filter((id): id is string => typeof id === 'string' && validIds.has(id))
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
    const achievements = Array.isArray(loaded.achievements)
      ? loaded.achievements.filter(
          (a): a is StoryAchievementId => typeof a === 'string' && validAchievements.has(a as StoryAchievementId)
        )
      : [];
    return {
      completedNodeIds: completed,
      bonusMetIds,
      bestFinishByChapter: bestMap,
      seenCutsceneKeys: seenCutscenes,
      achievements,
      savedJunInCh4: Boolean(loaded.savedJunInCh4),
      trialsUnlocked: Boolean(loaded.trialsUnlocked) || completed.includes('out-ch6'),
    };
  });

  const [trialsProgress, setTrialsProgress] = useState<TrialsProgress>(() => {
    const validTrialIds = new Set(UNDERWORLD_TRIALS.map((c) => c.id));
    let hasStoredTrials = false;
    try {
      hasStoredTrials = Boolean(localStorage.getItem(TRIALS_PROGRESS_KEY));
    } catch {
      hasStoredTrials = false;
    }
    if (hasStoredTrials) {
      const loaded = loadFromStorage(TRIALS_PROGRESS_KEY, DEFAULT_TRIALS_PROGRESS);
      return {
        completedChapterIds: Array.isArray(loaded.completedChapterIds)
          ? loaded.completedChapterIds.filter((id): id is string => typeof id === 'string' && validTrialIds.has(id))
          : [],
        bestFinishByChapter:
          loaded.bestFinishByChapter &&
          typeof loaded.bestFinishByChapter === 'object' &&
          !Array.isArray(loaded.bestFinishByChapter)
            ? loaded.bestFinishByChapter
            : {},
      };
    }
    // Migrate legacy v1 10-chapter story progress into Underworld Trials cleanly
    const legacy = loadFromStorage<{
      completedChapterIds?: string[];
      bestFinishByChapter?: Record<string, number>;
    }>(LEGACY_STORY_PROGRESS_KEY, {});
    const migratedCompleted = Array.isArray(legacy.completedChapterIds)
      ? legacy.completedChapterIds.filter((id): id is string => typeof id === 'string' && validTrialIds.has(id))
      : [];
    const migratedBest =
      legacy.bestFinishByChapter &&
      typeof legacy.bestFinishByChapter === 'object' &&
      !Array.isArray(legacy.bestFinishByChapter)
        ? legacy.bestFinishByChapter
        : {};
    return {
      completedChapterIds: migratedCompleted,
      bestFinishByChapter: migratedBest,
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

  const trialsProgressRef = useRef(trialsProgress);
  useEffect(() => {
    trialsProgressRef.current = trialsProgress;
  }, [trialsProgress]);

  useEffect(() => {
    try {
      localStorage.setItem(DRIVER_PROFILE_KEY, JSON.stringify(driverProfile));
    } catch {
      // Ignore storage quota errors
    }
  }, [driverProfile]);

  useEffect(() => {
    try {
      localStorage.setItem(STORY_CAMPAIGN_PROGRESS_KEY, JSON.stringify(storyProgress));
    } catch {
      // Ignore storage quota errors
    }
  }, [storyProgress]);

  useEffect(() => {
    try {
      localStorage.setItem(TRIALS_PROGRESS_KEY, JSON.stringify(trialsProgress));
    } catch {
      // Ignore storage quota errors
    }
  }, [trialsProgress]);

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

  const setMandatoryTwoCompoundRule = useCallback((mandatoryTwoCompoundRule: boolean) => {
    setRaceConfig((prev) => ({ ...prev, mandatoryTwoCompoundRule }));
  }, []);

  const setWeather = useCallback((weather: RaceConfig['weather']) => {
    setRaceConfig((prev) => ({ ...prev, weather }));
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
      if (FREE_ALL_CARS_TEMP) return FORMULA_CARS.some((c) => c.id === carId);
      const car = getCarById(carId);
      if (!car.priceCredits) return true;
      return garageProgress.unlockedCarIds.includes(carId);
    },
    [garageProgress.unlockedCarIds]
  );

  const unlockCar = useCallback((carId: string): boolean => {
    if (FREE_ALL_CARS_TEMP) return FORMULA_CARS.some((c) => c.id === carId);
    const car = getCarById(carId);
    const ch6Done = storyProgressRef.current.completedNodeIds.includes('out-ch6');
    const freeByStory = Boolean(car.design.isAuroraSignature && ch6Done);
    const price = freeByStory ? 0 : car.priceCredits ?? 0;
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

  const isStoryNodeUnlocked = useCallback(
    (nodeId: string): boolean => {
      const idx = STORY_CAMPAIGN_CHAPTERS.findIndex((c) => c.id === nodeId);
      if (idx <= 0) return true;
      const prevNode = STORY_CAMPAIGN_CHAPTERS[idx - 1];
      return storyProgress.completedNodeIds.includes(prevNode.id);
    },
    [storyProgress.completedNodeIds]
  );

  const isStoryNodeCompleted = useCallback(
    (nodeId: string): boolean => {
      return storyProgress.completedNodeIds.includes(nodeId);
    },
    [storyProgress.completedNodeIds]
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

  const completeStoryCutsceneNode = useCallback(
    (nodeId: string): { bonusRsAwarded: number; nextNodeId: string | null } => {
      const node = getStoryCampaignNodeById(nodeId);
      if (!node) return { bonusRsAwarded: 0, nextNodeId: null };
      const current = storyProgressRef.current;
      const alreadyDone = current.completedNodeIds.includes(nodeId);
      const bonusRsAwarded = !alreadyDone && node.bonusRs > 0 ? node.bonusRs : 0;

      setStoryProgress((prev) => {
        if (prev.completedNodeIds.includes(nodeId)) return prev;
        return {
          ...prev,
          completedNodeIds: [...prev.completedNodeIds, nodeId],
        };
      });

      if (bonusRsAwarded > 0) {
        awardCredits(bonusRsAwarded);
      }

      const idx = STORY_CHAPTERS.findIndex((c) => c.id === nodeId);
      const nextNode = idx >= 0 && idx + 1 < STORY_CHAPTERS.length ? STORY_CHAPTERS[idx + 1] : null;
      return { bonusRsAwarded, nextNodeId: nextNode ? nextNode.id : null };
    },
    [awardCredits]
  );

  const recordStoryRaceAttempt = useCallback(
    (
      chapterId: string,
      finishPosition: number,
      extra?: {
        ledLap?: boolean;
        scriptedCompleted?: boolean;
        savedJun?: boolean;
        hadesAhead?: boolean;
        photoFinishGapSec?: number | null;
        isStyxPassWin?: boolean;
        penaltyMs?: number;
      }
    ): StoryResultSummary | null => {
      const chapter = getStoryCampaignNodeById(chapterId);
      if (!chapter) return null;

      const current = storyProgressRef.current;
      let passed = false;
      let failureReason: string | undefined;

      if (chapter.scriptedEvent === 'ch3-port-saline-crash') {
        passed = Boolean(extra?.scriptedCompleted);
        if (!passed) {
          failureReason = 'Harbour Chicane incident incomplete.';
        }
      } else if (chapter.scriptedEvent === 'ch4-kirin-rescue') {
        passed = Boolean(extra?.scriptedCompleted && extra?.savedJun);
        if (!passed) {
          failureReason = 'You must stop safely to rescue Jun at Turn 9.';
        }
      } else if (chapter.id === 'out-ch6') {
        const isFirst = finishPosition === 1 && !extra?.hadesAhead;
        passed = isFirst;
        if (!passed) {
          failureReason = extra?.hadesAhead
            ? `Finished P${finishPosition} behind Hades (must beat Hades for the title)`
            : `Finished P${finishPosition} (must win Valdora to take the championship)`;
        }
      } else {
        const target = chapter.targetPosition ?? 3;
        passed = finishPosition <= target;
        if (!passed) {
          failureReason = `Finished P${finishPosition} (needed P${target} or better)`;
        }
      }

      if (!passed && failureReason && (extra?.penaltyMs ?? 0) > 0) {
        failureReason += ` (incl. +${((extra?.penaltyMs ?? 0) / 1000).toFixed(1)}s penalty)`;
      }

      const bonusObjectiveMet =
        chapter.id === 'out-ch1' ? Boolean(extra?.ledLap) : undefined;

      const alreadyCompleted = current.completedNodeIds.includes(chapterId);
      const bonusRsAwarded = passed && !alreadyCompleted ? chapter.bonusRs : 0;

      const nextCompletedPreview =
        passed && !current.completedNodeIds.includes(chapterId)
          ? [...current.completedNodeIds, chapterId]
          : current.completedNodeIds;
      const nextSavedJun = current.savedJunInCh4 || Boolean(chapter.id === 'out-ch4' && passed && extra?.savedJun);

      const newlyUnlockedAchievements: StoryAchievementId[] = [];
      const hasAch = (id: StoryAchievementId) =>
        current.achievements.includes(id) || newlyUnlockedAchievements.includes(id);

      if (!hasAch('always-come-back')) {
        const allRacesDone = STORY_RACE_NODE_IDS.every((rid) => nextCompletedPreview.includes(rid));
        if (allRacesDone) newlyUnlockedAchievements.push('always-come-back');
      }
      if (!hasAch('kindness-is-fast') && chapter.id === 'out-ch6' && passed && nextSavedJun) {
        newlyUnlockedAchievements.push('kindness-is-fast');
      }
      if (
        !hasAch('outside-of-the-styx') &&
        chapter.id === 'out-ch6' &&
        passed &&
        typeof extra?.photoFinishGapSec === 'number' &&
        extra.photoFinishGapSec < 0.01
      ) {
        newlyUnlockedAchievements.push('outside-of-the-styx');
      }

      setStoryProgress((prev) => {
        const prevBest = prev.bestFinishByChapter[chapterId];
        const nextBest =
          typeof prevBest === 'number' ? Math.min(prevBest, finishPosition) : finishPosition;
        const nextCompleted =
          passed && !prev.completedNodeIds.includes(chapterId)
            ? [...prev.completedNodeIds, chapterId]
            : prev.completedNodeIds;
        const nextBonusMet =
          bonusObjectiveMet && !prev.bonusMetIds.includes(chapterId)
            ? [...prev.bonusMetIds, chapterId]
            : prev.bonusMetIds;
        const combinedAch = Array.from(new Set([...prev.achievements, ...newlyUnlockedAchievements]));

        return {
          ...prev,
          completedNodeIds: nextCompleted,
          bonusMetIds: nextBonusMet,
          bestFinishByChapter: {
            ...prev.bestFinishByChapter,
            [chapterId]: nextBest,
          },
          achievements: combinedAch,
          savedJunInCh4: prev.savedJunInCh4 || Boolean(chapter.id === 'out-ch4' && passed && extra?.savedJun),
          trialsUnlocked: prev.trialsUnlocked || (passed && Boolean(chapter.unlocksTrials)),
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
        targetPosition: chapter.targetPosition ?? 1,
        finishPosition,
        passed,
        bonusRsAwarded,
        bonusObjectiveMet,
        nextChapterId: nextChapter ? nextChapter.id : null,
        unlockedCarId,
        unlockedCarName,
        unlockedTrials: passed && Boolean(chapter.unlocksTrials),
        newlyUnlockedAchievements,
        photoFinishGapSec: extra?.photoFinishGapSec ?? null,
        isStyxPassWin: extra?.isStyxPassWin,
        penaltyMs: extra?.penaltyMs,
        failureReason,
      };
    },
    [awardCredits, grantCarUnlock]
  );

  const isTrialUnlocked = useCallback(
    (trialId: string): boolean => {
      if (!storyProgress.trialsUnlocked) return false;
      const idx = UNDERWORLD_TRIALS.findIndex((c) => c.id === trialId);
      if (idx <= 0) return true;
      const prevTrial = UNDERWORLD_TRIALS[idx - 1];
      return trialsProgress.completedChapterIds.includes(prevTrial.id);
    },
    [storyProgress.trialsUnlocked, trialsProgress.completedChapterIds]
  );

  const isTrialCompleted = useCallback(
    (trialId: string): boolean => {
      return trialsProgress.completedChapterIds.includes(trialId);
    },
    [trialsProgress.completedChapterIds]
  );

  const recordTrialAttempt = useCallback(
    (
      trialId: string,
      finishPosition: number,
      beatGhost = false,
      extra?: {
        beatGhostLap?: boolean;
        playerBestLapMs?: number | null;
        ghostBestLapMs?: number | null;
        pitStopsDone?: number;
        penaltyMs?: number;
      }
    ): StoryResultSummary | null => {
      const trial = getTrialChapterById(trialId);
      if (!trial) return null;

      const current = trialsProgressRef.current;
      const posOk = finishPosition <= trial.targetPosition;
      const mandatoryPitMet =
        !trial.mandatoryPitStops || (extra?.pitStopsDone ?? 0) >= trial.mandatoryPitStops;
      const beatGhostLap = trial.requireBeatGhostLap ? Boolean(extra?.beatGhostLap) : true;
      const passed = posOk && mandatoryPitMet && beatGhostLap;

      let failureReason: string | undefined;
      if (!posOk) {
        failureReason = `Finished P${finishPosition} (needed P${trial.targetPosition} or better)`;
      } else if (!mandatoryPitMet) {
        failureReason = `Mandatory pit stop missed (${extra?.pitStopsDone ?? 0}/${trial.mandatoryPitStops})`;
      } else if (!beatGhostLap) {
        failureReason = 'Best lap slower than Hades ghost lap time';
      }

      if (!passed && failureReason && (extra?.penaltyMs ?? 0) > 0) {
        failureReason += ` (incl. +${((extra?.penaltyMs ?? 0) / 1000).toFixed(1)}s penalty)`;
      }

      const alreadyCompleted = current.completedChapterIds.includes(trialId);
      const bonusRsAwarded = passed && !alreadyCompleted ? trial.bonusRs : 0;

      setTrialsProgress((prev) => {
        const prevBest = prev.bestFinishByChapter[trialId];
        const nextBest =
          typeof prevBest === 'number' ? Math.min(prevBest, finishPosition) : finishPosition;
        const nextCompleted =
          passed && !prev.completedChapterIds.includes(trialId)
            ? [...prev.completedChapterIds, trialId]
            : prev.completedChapterIds;

        return {
          ...prev,
          completedChapterIds: nextCompleted,
          bestFinishByChapter: {
            ...prev.bestFinishByChapter,
            [trialId]: nextBest,
          },
        };
      });

      if (bonusRsAwarded > 0) {
        awardCredits(bonusRsAwarded);
      }

      const idx = UNDERWORLD_TRIALS.findIndex((c) => c.id === trialId);
      const nextTrial = idx >= 0 && idx + 1 < UNDERWORLD_TRIALS.length ? UNDERWORLD_TRIALS[idx + 1] : null;

      return {
        chapterId: trial.id,
        chapterNumber: trial.chapterNumber,
        chapterTitle: trial.title,
        targetPosition: trial.targetPosition,
        finishPosition,
        passed,
        bonusRsAwarded,
        nextChapterId: nextTrial ? nextTrial.id : null,
        beatGhost,
        beatGhostLap: trial.requireBeatGhostLap ? beatGhostLap : undefined,
        playerBestLapMs: extra?.playerBestLapMs,
        ghostBestLapMs: extra?.ghostBestLapMs,
        mandatoryPitMet: trial.mandatoryPitStops ? mandatoryPitMet : undefined,
        isTrial: true,
        penaltyMs: extra?.penaltyMs,
        failureReason,
      };
    },
    [awardCredits]
  );

  return {
    settings,
    helmetConfig,
    raceConfig,
    lapRecords,
    getLapRecord,
    saveLapRecord,
    credits: garageProgress.credits,
    driverName: driverProfile.name,
    hasCompletedOnboarding: driverProfile.onboarded,
    storyProgress,
    trialsProgress,
    setDriverName,
    updateHelmetConfig,
    isStoryChapterUnlocked: isStoryNodeUnlocked,
    isStoryChapterCompleted: isStoryNodeCompleted,
    isStoryNodeUnlocked,
    isStoryNodeCompleted,
    completeStoryCutsceneNode,
    recordStoryRaceAttempt,
    isTrialUnlocked,
    isTrialCompleted,
    recordTrialAttempt,
    markCutsceneSeen,
    hasSeenCutscene,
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
    setMandatoryTwoCompoundRule,
    setWeather,
    resetSettings,
  };
}
