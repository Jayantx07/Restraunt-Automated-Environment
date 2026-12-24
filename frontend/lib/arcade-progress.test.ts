import { describe, expect, it } from "vitest";
import { mergeArcadeProgress } from "@/backend/domain/arcade";
import {
  applySyncedCloudProgress,
  applySyncedStoreCloudProgress,
  buildProgressSyncPayload,
  createDefaultArcadeStore,
  createDefaultLocalProgress,
  recordMatchResetStreak,
  recordPvpWin,
  recordSoloWin,
  recordStoreArcadeRun,
  recordStoreMultiplayerWin,
  recordStoreSoloWin,
  sanitizeLocalProgress,
} from "@/frontend/lib/arcade-progress";

describe("arcade progress localStorage -> cloud merge logic", () => {
  it("adopts all local guest progress when cloud profile has no prior game row", () => {
    const merged = mergeArcadeProgress(null, {
      currentLevel: 4,
      highestLevel: 5,
      bossesDefeated: 1,
      wins: 6,
      bestScore: 540,
      totalXp: 310,
      pendingXp: 310,
      pendingWins: 6,
    });

    expect(merged).toEqual({
      currentLevel: 4,
      highestLevel: 5,
      bossesDefeated: 1,
      wins: 6,
      bestScore: 540,
      totalXp: 310,
    });
  });

  it("merges offline local progress with existing cloud progress without losing XP or double-counting", () => {
    // Cloud already has 500 XP, Lv 6, 1 boss, 10 wins
    // Second device earned +120 pendingXp and +2 pendingWins offline
    const merged = mergeArcadeProgress(
      {
        currentLevel: 6,
        highestLevel: 6,
        bossesDefeated: 1,
        wins: 10,
        bestScore: 700,
        totalXp: 500,
      },
      {
        currentLevel: 3,
        highestLevel: 3,
        bossesDefeated: 0,
        wins: 2,
        bestScore: 420,
        totalXp: 120,
        pendingXp: 120,
        pendingWins: 2,
      },
    );

    expect(merged).toEqual({
      currentLevel: 6,
      highestLevel: 6,
      bossesDefeated: 1,
      wins: 12,
      bestScore: 700,
      totalXp: 620,
    });

    // Re-syncing once pending counters are cleared must be idempotent
    const localAfterSync = applySyncedCloudProgress(
      {
        ...createDefaultLocalProgress(),
        winStreak: 2,
        bestStreak: 3,
      },
      {
        id: "player-1",
        gamer_tag: "BoltAce",
        avatar_emoji: "⚡",
        total_xp: merged.totalXp,
      },
      {
        game_slug: "tic-tac-toe-bolt",
        current_level: merged.currentLevel,
        highest_level: merged.highestLevel,
        bosses_defeated: merged.bossesDefeated,
        wins: merged.wins,
        best_score: merged.bestScore,
      },
    );

    expect(localAfterSync.pendingXp).toBe(0);
    expect(localAfterSync.pendingWins).toBe(0);
    expect(localAfterSync.totalXp).toBe(620);
    expect(localAfterSync.highestLevel).toBe(6);

    const idempotentMerge = mergeArcadeProgress(
      {
        currentLevel: 6,
        highestLevel: 6,
        bossesDefeated: 1,
        wins: 12,
        bestScore: 700,
        totalXp: 620,
      },
      localAfterSync,
    );
    expect(idempotentMerge.totalXp).toBe(620);
    expect(idempotentMerge.wins).toBe(12);
  });

  it("tracks solo campaign wins, boss badges, PvP wins, streaks, and sanitizes corrupt local storage", () => {
    let local = createDefaultLocalProgress();
    local = recordSoloWin(local, {
      level: 5,
      isBoss: true,
      xpEarned: 150,
      score: 480,
    });
    expect(local.highestLevel).toBe(6);
    expect(local.bossesDefeated).toBe(1);
    expect(local.defeatedBossLevels).toEqual([5]);
    expect(local.winStreak).toBe(1);

    local = recordPvpWin(local, { xpEarned: 80, score: 250 });
    expect(local.winStreak).toBe(2);
    expect(local.bestStreak).toBe(2);
    expect(local.totalXp).toBe(230);

    local = recordMatchResetStreak(local);
    expect(local.winStreak).toBe(0);
    expect(local.bestStreak).toBe(2);

    const sanitized = sanitizeLocalProgress({
      currentLevel: 99,
      highestLevel: 3,
      totalXp: -50,
      defeatedBossLevels: [5, 999, 10],
    });
    expect(sanitized.highestLevel).toBe(3);
    expect(sanitized.currentLevel).toBe(3);
    expect(sanitized.totalXp).toBe(0);
    expect(sanitized.defeatedBossLevels).toEqual([5, 10]);
    expect(sanitized.bossesDefeated).toBe(2);
  });

  it("tracks multi-game store progress and syncs sequentially without double-counting XP", () => {
    let store = createDefaultArcadeStore();
    store = recordStoreSoloWin(store, "tic-tac-toe-bolt", {
      level: 1,
      isBoss: false,
      xpEarned: 50,
      score: 120,
    });
    store = recordStoreSoloWin(store, "chess-arena", {
      level: 6,
      maxLevel: 6,
      isBoss: true,
      xpEarned: 220,
      score: 980,
    });
    store = recordStoreMultiplayerWin(store, "imposter-spy", {
      xpEarned: 130,
      score: 350,
      isBoss: true,
    });
    store = recordStoreMultiplayerWin(store, "draw-guess", {
      xpEarned: 140,
      score: 400,
      isBoss: true,
    });
    store = recordStoreSoloWin(store, "cafe-merge", {
      level: 5,
      maxLevel: 5,
      isBoss: true,
      xpEarned: 200,
      score: 3750,
    });
    store = recordStoreSoloWin(store, "connect-four", {
      level: 6,
      maxLevel: 6,
      isBoss: true,
      xpEarned: 230,
      score: 910,
    });
    store = recordStoreArcadeRun(store, "neon-stack", {
      levelReached: 4,
      maxLevel: 10,
      bossesCleared: 2,
      won: true,
      xpEarned: 180,
      score: 640,
    });

    expect(store.totalXp).toBe(1150);
    expect(store.games["chess-arena"].bossesDefeated).toBe(1);
    expect(store.games["chess-arena"].defeatedBossLevels).toEqual([6]);
    expect(store.games["cafe-merge"].defeatedBossLevels).toEqual([5]);
    expect(store.games["connect-four"].defeatedBossLevels).toEqual([6]);
    expect(store.games["neon-stack"].bossesDefeated).toBe(2);

    // Sequential sync to a new cloud profile must sum to 1150 without double-counting
    let serverTotalXp = 0;
    for (const slug of [
      "tic-tac-toe-bolt",
      "chess-arena",
      "imposter-spy",
      "draw-guess",
      "cafe-merge",
      "connect-four",
      "neon-stack",
    ] as const) {
      const payload = buildProgressSyncPayload(store, slug);
      const merged = mergeArcadeProgress(
        {
          currentLevel: 1,
          highestLevel: 1,
          bossesDefeated: 0,
          wins: 0,
          bestScore: 0,
          totalXp: serverTotalXp,
        },
        {
          currentLevel: payload.currentLevel,
          highestLevel: payload.highestLevel,
          bossesDefeated: payload.bossesDefeated,
          wins: payload.wins,
          bestScore: payload.bestScore,
          totalXp: payload.localTotalXp,
          pendingXp: payload.pendingXp,
          pendingWins: payload.pendingWins,
        },
      );
      serverTotalXp = merged.totalXp;
      store = applySyncedStoreCloudProgress(
        store,
        slug,
        {
          id: "player-1",
          gamer_tag: "JaipurAce",
          avatar_emoji: "⚡",
          total_xp: serverTotalXp,
        },
        {
          game_slug: slug,
          current_level: merged.currentLevel,
          highest_level: merged.highestLevel,
          bosses_defeated: merged.bossesDefeated,
          wins: merged.wins,
          best_score: merged.bestScore,
        },
      );
    }

    expect(serverTotalXp).toBe(1150);
    expect(store.totalXp).toBe(1150);
    expect(store.syncedTotalXp).toBe(1150);
  });

  it("tracks chicken-jump and color-maze progress cleanly in ArcadeProgressStore", () => {
    let store = createDefaultArcadeStore();
    store = recordStoreArcadeRun(store, "chicken-jump", {
      levelReached: 3,
      maxLevel: 10,
      bossesCleared: 1,
      won: true,
      xpEarned: 110,
      score: 280,
    });
    store = recordStoreSoloWin(store, "color-maze", {
      level: 5,
      maxLevel: 10,
      isBoss: true,
      xpEarned: 80,
      score: 25,
    });
    expect(store.totalXp).toBe(190);
    expect(store.games["chicken-jump"].bestScore).toBe(280);
    expect(store.games["chicken-jump"].bossesDefeated).toBe(1);
    expect(store.games["color-maze"].defeatedBossLevels).toEqual([5]);
    expect(store.games["color-maze"].bestScore).toBe(25);
  });
});
