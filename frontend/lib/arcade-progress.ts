import {
  ARCADE_GAME_SLUGS,
  mergeArcadeProgress,
  type ArcadeGameSlug,
  type PlayerGameProgressDTO,
  type PlayerProfileDTO,
} from "@/backend/domain/arcade";

export const LOCAL_ARCADE_STORAGE_KEY = "smart_dining_arcade_progress_v1";
export const LOCAL_ARCADE_STORE_KEY = "smart_dining_arcade_store_v2";

export interface LocalBoltProgress {
  currentLevel: number;
  highestLevel: number;
  bossesDefeated: number;
  defeatedBossLevels: number[];
  wins: number;
  winStreak: number;
  bestStreak: number;
  bestScore: number;
  totalXp: number;
  pendingXp: number;
  pendingWins: number;
}

export interface ArcadeProgressStore {
  syncedTotalXp: number;
  totalXp: number;
  games: Record<ArcadeGameSlug, LocalBoltProgress>;
}

const DEFAULT_BOSS_LEVELS = [5, 10] as const;

export function getAllowedBossLevels(slug: ArcadeGameSlug): readonly number[] {
  if (slug === "chess-arena" || slug === "connect-four") return [6];
  if (slug === "cafe-merge") return [5];
  if (
    slug === "neon-stack" ||
    slug === "draw-guess" ||
    slug === "imposter-spy" ||
    slug === "chicken-jump" ||
    slug === "color-maze"
  ) {
    return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  }
  return DEFAULT_BOSS_LEVELS;
}

export function createDefaultLocalProgress(): LocalBoltProgress {
  return {
    currentLevel: 1,
    highestLevel: 1,
    bossesDefeated: 0,
    defeatedBossLevels: [],
    wins: 0,
    winStreak: 0,
    bestStreak: 0,
    bestScore: 0,
    totalXp: 0,
    pendingXp: 0,
    pendingWins: 0,
  };
}

export function createDefaultArcadeStore(): ArcadeProgressStore {
  return {
    syncedTotalXp: 0,
    totalXp: 0,
    games: {
      "tic-tac-toe-bolt": createDefaultLocalProgress(),
      "chess-arena": createDefaultLocalProgress(),
      "imposter-spy": createDefaultLocalProgress(),
      "draw-guess": createDefaultLocalProgress(),
      "cafe-merge": createDefaultLocalProgress(),
      "connect-four": createDefaultLocalProgress(),
      "neon-stack": createDefaultLocalProgress(),
      "chicken-jump": createDefaultLocalProgress(),
      "color-maze": createDefaultLocalProgress(),
    },
  };
}

export function sanitizeLocalProgress(
  raw: Partial<LocalBoltProgress> | null | undefined,
  allowedBossLevels: readonly number[] = DEFAULT_BOSS_LEVELS,
): LocalBoltProgress {
  const base = createDefaultLocalProgress();
  if (!raw || typeof raw !== "object") return base;

  const highestLevel = Math.max(
    1,
    Math.min(10, Math.floor(Number(raw.highestLevel ?? 1) || 1)),
  );
  const currentLevel = Math.max(
    1,
    Math.min(highestLevel, Math.floor(Number(raw.currentLevel ?? 1) || 1)),
  );
  const allowedSet = new Set(allowedBossLevels);
  const defeatedBossLevels = Array.isArray(raw.defeatedBossLevels)
    ? Array.from(
        new Set(
          raw.defeatedBossLevels
            .map((v) => Math.floor(Number(v)))
            .filter((v) => allowedSet.has(v)),
        ),
      ).sort((a, b) => a - b)
    : [];
  const bossesDefeated = Math.max(
    defeatedBossLevels.length,
    Math.max(0, Math.floor(Number(raw.bossesDefeated ?? 0) || 0)),
  );

  const wins = Math.max(0, Math.floor(Number(raw.wins ?? 0) || 0));
  const winStreak = Math.max(0, Math.floor(Number(raw.winStreak ?? 0) || 0));
  const bestStreak = Math.max(
    winStreak,
    Math.max(0, Math.floor(Number(raw.bestStreak ?? 0) || 0)),
  );
  const bestScore = Math.max(0, Math.floor(Number(raw.bestScore ?? 0) || 0));
  const totalXp = Math.max(0, Math.floor(Number(raw.totalXp ?? 0) || 0));
  const pendingXp = Math.max(0, Math.floor(Number(raw.pendingXp ?? 0) || 0));
  const pendingWins = Math.max(
    0,
    Math.floor(Number(raw.pendingWins ?? 0) || 0),
  );

  return {
    currentLevel,
    highestLevel,
    bossesDefeated,
    defeatedBossLevels,
    wins,
    winStreak,
    bestStreak,
    bestScore,
    totalXp,
    pendingXp,
    pendingWins,
  };
}

function sumPendingXp(games: Record<ArcadeGameSlug, LocalBoltProgress>): number {
  return ARCADE_GAME_SLUGS.reduce(
    (sum, slug) => sum + Math.max(0, games[slug]?.pendingXp ?? 0),
    0,
  );
}

export function sanitizeArcadeStore(
  raw: Partial<ArcadeProgressStore> | null | undefined,
): ArcadeProgressStore {
  const base = createDefaultArcadeStore();
  if (!raw || typeof raw !== "object") return base;

  const games = { ...base.games };
  for (const slug of ARCADE_GAME_SLUGS) {
    games[slug] = sanitizeLocalProgress(
      raw.games?.[slug],
      getAllowedBossLevels(slug),
    );
  }

  const pendingSum = sumPendingXp(games);
  const rawSynced = Math.max(
    0,
    Math.floor(Number(raw.syncedTotalXp ?? 0) || 0),
  );
  const rawTotal = Math.max(0, Math.floor(Number(raw.totalXp ?? 0) || 0));
  const syncedTotalXp = Math.max(rawSynced, Math.max(0, rawTotal - pendingSum));
  const totalXp = Math.max(rawTotal, syncedTotalXp + pendingSum);

  return {
    syncedTotalXp,
    totalXp,
    games,
  };
}

export function loadLocalArcadeProgress(): LocalBoltProgress {
  if (typeof window === "undefined") return createDefaultLocalProgress();
  try {
    const raw = window.localStorage.getItem(LOCAL_ARCADE_STORAGE_KEY);
    if (!raw) return createDefaultLocalProgress();
    return sanitizeLocalProgress(JSON.parse(raw) as Partial<LocalBoltProgress>);
  } catch {
    return createDefaultLocalProgress();
  }
}

export function saveLocalArcadeProgress(state: LocalBoltProgress): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      LOCAL_ARCADE_STORAGE_KEY,
      JSON.stringify(state),
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function loadArcadeStore(): ArcadeProgressStore {
  if (typeof window === "undefined") return createDefaultArcadeStore();
  try {
    const rawStore = window.localStorage.getItem(LOCAL_ARCADE_STORE_KEY);
    if (rawStore) {
      return sanitizeArcadeStore(
        JSON.parse(rawStore) as Partial<ArcadeProgressStore>,
      );
    }

    // Migrate Phase 1 v1 local progress seamlessly
    const v1 = loadLocalArcadeProgress();
    const store = createDefaultArcadeStore();
    store.games["tic-tac-toe-bolt"] = v1;
    store.syncedTotalXp = Math.max(0, v1.totalXp - v1.pendingXp);
    store.totalXp = v1.totalXp;
    return store;
  } catch {
    return createDefaultArcadeStore();
  }
}

export function saveArcadeStore(store: ArcadeProgressStore): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LOCAL_ARCADE_STORE_KEY, JSON.stringify(store));
    // Keep v1 mirror updated with global totalXp + bolt progress for compatibility
    saveLocalArcadeProgress({
      ...store.games["tic-tac-toe-bolt"],
      totalXp: store.totalXp,
    });
  } catch {
    // Ignore storage quota errors
  }
}

export function recordSoloWin(
  prev: LocalBoltProgress,
  params: {
    level: number;
    maxLevel?: number;
    isBoss: boolean;
    xpEarned: number;
    score: number;
  },
): LocalBoltProgress {
  const capLevel = Math.max(1, Math.min(10, params.maxLevel ?? 10));
  const nextStreak = prev.winStreak + 1;
  const highestLevel = Math.min(
    capLevel,
    Math.max(prev.highestLevel, params.level + 1),
  );
  const nextLevel = Math.min(
    capLevel,
    Math.max(prev.currentLevel, params.level + 1),
  );
  const defeatedBossLevels = params.isBoss
    ? Array.from(new Set([...prev.defeatedBossLevels, params.level])).sort(
        (a, b) => a - b,
      )
    : prev.defeatedBossLevels;
  const bossesDefeated = Math.max(
    prev.bossesDefeated,
    defeatedBossLevels.length,
  );

  return {
    currentLevel: Math.min(highestLevel, nextLevel),
    highestLevel,
    bossesDefeated,
    defeatedBossLevels,
    wins: prev.wins + 1,
    winStreak: nextStreak,
    bestStreak: Math.max(prev.bestStreak, nextStreak),
    bestScore: Math.max(prev.bestScore, params.score),
    totalXp: prev.totalXp + params.xpEarned,
    pendingXp: prev.pendingXp + params.xpEarned,
    pendingWins: prev.pendingWins + 1,
  };
}

export function recordPvpWin(
  prev: LocalBoltProgress,
  params: { xpEarned: number; score: number; isBoss?: boolean },
): LocalBoltProgress {
  const nextStreak = prev.winStreak + 1;
  return {
    ...prev,
    bossesDefeated: prev.bossesDefeated + (params.isBoss ? 1 : 0),
    wins: prev.wins + 1,
    winStreak: nextStreak,
    bestStreak: Math.max(prev.bestStreak, nextStreak),
    bestScore: Math.max(prev.bestScore, params.score),
    totalXp: prev.totalXp + params.xpEarned,
    pendingXp: prev.pendingXp + params.xpEarned,
    pendingWins: prev.pendingWins + 1,
  };
}

export function recordMatchResetStreak(
  prev: LocalBoltProgress,
): LocalBoltProgress {
  return {
    ...prev,
    winStreak: 0,
  };
}

export function recordStoreSoloWin(
  store: ArcadeProgressStore,
  slug: ArcadeGameSlug,
  params: {
    level: number;
    maxLevel?: number;
    isBoss: boolean;
    xpEarned: number;
    score: number;
  },
): ArcadeProgressStore {
  const updatedGame = recordSoloWin(store.games[slug], params);
  const games = { ...store.games, [slug]: updatedGame };
  return {
    syncedTotalXp: store.syncedTotalXp,
    totalXp: store.syncedTotalXp + sumPendingXp(games),
    games,
  };
}

export function recordStoreMultiplayerWin(
  store: ArcadeProgressStore,
  slug: ArcadeGameSlug,
  params: { xpEarned: number; score: number; isBoss?: boolean },
): ArcadeProgressStore {
  const updatedGame = recordPvpWin(store.games[slug], params);
  const games = { ...store.games, [slug]: updatedGame };
  return {
    syncedTotalXp: store.syncedTotalXp,
    totalXp: store.syncedTotalXp + sumPendingXp(games),
    games,
  };
}

export function recordStoreXpOnly(
  store: ArcadeProgressStore,
  slug: ArcadeGameSlug,
  params: { xpEarned: number; score: number },
): ArcadeProgressStore {
  const prev = store.games[slug];
  const updatedGame: LocalBoltProgress = {
    ...prev,
    bestScore: Math.max(prev.bestScore, params.score),
    totalXp: prev.totalXp + params.xpEarned,
    pendingXp: prev.pendingXp + params.xpEarned,
  };
  const games = { ...store.games, [slug]: updatedGame };
  return {
    syncedTotalXp: store.syncedTotalXp,
    totalXp: store.syncedTotalXp + sumPendingXp(games),
    games,
  };
}

export function recordStoreArcadeRun(
  store: ArcadeProgressStore,
  slug: ArcadeGameSlug,
  params: {
    levelReached: number;
    maxLevel?: number;
    bossesCleared?: number;
    won?: boolean;
    xpEarned: number;
    score: number;
  },
): ArcadeProgressStore {
  const prev = store.games[slug];
  const capLevel = Math.max(1, Math.min(10, params.maxLevel ?? 10));
  const targetLevel = Math.max(1, Math.min(capLevel, Math.floor(params.levelReached)));
  const highestLevel = Math.max(prev.highestLevel, targetLevel);
  const currentLevel = Math.min(highestLevel, Math.max(prev.currentLevel, targetLevel));
  const bossDelta = Math.max(0, Math.floor(params.bossesCleared ?? 0));
  const winsDelta = params.won ? 1 : 0;
  const xpDelta = Math.max(0, Math.floor(params.xpEarned));
  const nextStreak = params.won ? prev.winStreak + 1 : prev.winStreak;

  const updatedGame: LocalBoltProgress = {
    ...prev,
    currentLevel,
    highestLevel,
    bossesDefeated: prev.bossesDefeated + bossDelta,
    wins: prev.wins + winsDelta,
    winStreak: nextStreak,
    bestStreak: Math.max(prev.bestStreak, nextStreak),
    bestScore: Math.max(prev.bestScore, Math.max(0, Math.floor(params.score))),
    totalXp: prev.totalXp + xpDelta,
    pendingXp: prev.pendingXp + xpDelta,
    pendingWins: prev.pendingWins + winsDelta,
  };
  const games = { ...store.games, [slug]: updatedGame };
  return {
    syncedTotalXp: store.syncedTotalXp,
    totalXp: store.syncedTotalXp + sumPendingXp(games),
    games,
  };
}

export function recordStoreLossOrDraw(
  store: ArcadeProgressStore,
  slug: ArcadeGameSlug,
): ArcadeProgressStore {
  const games = {
    ...store.games,
    [slug]: recordMatchResetStreak(store.games[slug]),
  };
  return {
    ...store,
    games,
  };
}

export function buildProgressSyncPayload(
  store: ArcadeProgressStore,
  slug: ArcadeGameSlug,
) {
  const g = store.games[slug];
  return {
    gameSlug: slug,
    currentLevel: g.currentLevel,
    highestLevel: g.highestLevel,
    bossesDefeated: g.bossesDefeated,
    wins: g.wins,
    bestScore: g.bestScore,
    localTotalXp: store.syncedTotalXp + g.pendingXp,
    pendingXp: g.pendingXp,
    pendingWins: g.pendingWins,
  };
}

export function applySyncedCloudProgress(
  localState: LocalBoltProgress,
  profile: PlayerProfileDTO | null,
  progress: PlayerGameProgressDTO | null,
): LocalBoltProgress {
  if (!profile && !progress) return localState;

  const merged = mergeArcadeProgress(
    progress
      ? {
          currentLevel: progress.current_level,
          highestLevel: progress.highest_level,
          bossesDefeated: progress.bosses_defeated,
          wins: progress.wins,
          bestScore: progress.best_score,
          totalXp: profile?.total_xp ?? localState.totalXp,
        }
      : null,
    {
      currentLevel: localState.currentLevel,
      highestLevel: localState.highestLevel,
      bossesDefeated: localState.bossesDefeated,
      wins: localState.wins,
      bestScore: localState.bestScore,
      totalXp: localState.totalXp,
      pendingXp: 0,
      pendingWins: 0,
    },
  );

  const inferredBossLevels = new Set(localState.defeatedBossLevels);
  const slug = progress?.game_slug ?? "tic-tac-toe-bolt";
  if (slug === "tic-tac-toe-bolt") {
    if (merged.bossesDefeated >= 1 || merged.highestLevel >= 6) {
      inferredBossLevels.add(5);
    }
    if (merged.bossesDefeated >= 2) {
      inferredBossLevels.add(10);
    }
  } else if (
    (slug === "chess-arena" || slug === "connect-four") &&
    merged.bossesDefeated >= 1
  ) {
    inferredBossLevels.add(6);
  } else if (slug === "cafe-merge" && merged.bossesDefeated >= 1) {
    inferredBossLevels.add(5);
  }

  return {
    currentLevel: merged.currentLevel,
    highestLevel: merged.highestLevel,
    bossesDefeated: merged.bossesDefeated,
    defeatedBossLevels: Array.from(inferredBossLevels).sort((a, b) => a - b),
    wins: merged.wins,
    winStreak: localState.winStreak,
    bestStreak: localState.bestStreak,
    bestScore: merged.bestScore,
    totalXp: profile?.total_xp ?? merged.totalXp,
    pendingXp: 0,
    pendingWins: 0,
  };
}

export function applySyncedStoreCloudProgress(
  store: ArcadeProgressStore,
  slug: ArcadeGameSlug,
  profile: PlayerProfileDTO | null,
  progress: PlayerGameProgressDTO | null,
): ArcadeProgressStore {
  if (!profile && !progress) return store;

  const currentGame = store.games[slug];
  const mergedGame = applySyncedCloudProgress(currentGame, profile, progress);
  const games = { ...store.games, [slug]: mergedGame };
  const syncedTotalXp = Math.max(
    store.syncedTotalXp,
    profile?.total_xp ?? store.syncedTotalXp,
  );
  return {
    syncedTotalXp,
    totalXp: syncedTotalXp + sumPendingXp(games),
    games,
  };
}
