import { describe, expect, it } from "vitest";
import {
  CAFE_ARENA_WIDTH,
  CAFE_MERGE_TIERS,
  CAFE_WALL_THICKNESS,
  clampDropX,
  computeCafeRunBonusXp,
  evaluateCafeMergeMilestones,
  getCafeMergeTier,
  pickNextCafeSpawnTier,
  resolveCafeMergePair,
} from "@/frontend/lib/cafe-merge";

describe("Cafe Merge tier, merge, spawn, and milestone rules", () => {
  it("merges identical tiers upward and triggers Royal Feast on two Grand Thalis", () => {
    const chaiMerge = resolveCafeMergePair(0, 0);
    expect(chaiMerge.merged).toBe(true);
    expect(chaiMerge.nextTierIndex).toBe(1);
    expect(chaiMerge.scoreGain).toBe(CAFE_MERGE_TIERS[1].points);
    expect(chaiMerge.craftedGrandThali).toBe(false);

    const platterMerge = resolveCafeMergePair(5, 5);
    expect(platterMerge.merged).toBe(true);
    expect(platterMerge.nextTierIndex).toBe(6);
    expect(platterMerge.craftedGrandThali).toBe(true);
    expect(platterMerge.feastCleared).toBe(false);

    const doubleThali = resolveCafeMergePair(6, 6);
    expect(doubleThali.merged).toBe(true);
    expect(doubleThali.nextTierIndex).toBeNull();
    expect(doubleThali.scoreGain).toBe(1000);
    expect(doubleThali.feastCleared).toBe(true);

    expect(resolveCafeMergePair(1, 2).merged).toBe(false);
    expect(resolveCafeMergePair(-1, -1).merged).toBe(false);
  });

  it("spawns only lower-tier cafe items (0..3) and clamps drop X inside jar walls", () => {
    for (const sample of [0, 0.2, 0.5, 0.75, 0.99]) {
      const tier = pickNextCafeSpawnTier(sample);
      expect(tier).toBeGreaterThanOrEqual(0);
      expect(tier).toBeLessThanOrEqual(3);
    }

    const burger = getCafeMergeTier(3);
    expect(clampDropX(0, 3)).toBeGreaterThanOrEqual(
      CAFE_WALL_THICKNESS + burger.radius,
    );
    expect(clampDropX(999, 3)).toBeLessThanOrEqual(
      CAFE_ARENA_WIDTH - CAFE_WALL_THICKNESS - burger.radius,
    );
  });

  it("evaluates Levels 1-5 progression and clears Level 5 Boss upon crafting Grand Thali", () => {
    const mid = evaluateCafeMergeMilestones({
      score: 750,
      maxTierCrafted: 3,
      clearedLevels: [],
    });
    expect(mid.newlyCleared.map((l) => l.level)).toEqual([1, 2]);
    expect(mid.activeLevel.level).toBe(3);
    expect(mid.allLevelsCleared).toBe(false);

    const bossCleared = evaluateCafeMergeMilestones({
      score: 2600,
      maxTierCrafted: 6,
      clearedLevels: [1, 2, 3],
    });
    expect(bossCleared.newlyCleared.map((l) => l.level)).toEqual([4, 5]);
    expect(bossCleared.newlyCleared[1].isBoss).toBe(true);
    expect(bossCleared.allLevelsCleared).toBe(true);
    expect(computeCafeRunBonusXp(1200, 100)).toBeGreaterThanOrEqual(0);
  });
});
