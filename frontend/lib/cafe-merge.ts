export interface CafeMergeTier {
  index: number;
  id: string;
  name: string;
  shortLabel: string;
  radius: number;
  points: number;
  fill: string;
  rim: string;
  accent: string;
}

export const CAFE_ARENA_WIDTH = 320;
export const CAFE_ARENA_HEIGHT = 390;
export const CAFE_WALL_THICKNESS = 14;
export const CAFE_DROP_Y = 38;
export const CAFE_DANGER_Y = 78;

export const CAFE_MERGE_TIERS: readonly CafeMergeTier[] = [
  {
    index: 0,
    id: "chai",
    name: "Cutting Chai",
    shortLabel: "Chai",
    radius: 16,
    points: 10,
    fill: "#B45309",
    rim: "#FDE68A",
    accent: "#F59E0B",
  },
  {
    index: 1,
    id: "samosa",
    name: "Samosa",
    shortLabel: "Samosa",
    radius: 21,
    points: 25,
    fill: "#D97706",
    rim: "#FEF08A",
    accent: "#FBBF24",
  },
  {
    index: 2,
    id: "cold-coffee",
    name: "Cold Coffee",
    shortLabel: "Coffee",
    radius: 27,
    points: 55,
    fill: "#6D28D9",
    rim: "#DDD6FE",
    accent: "#A78BFA",
  },
  {
    index: 3,
    id: "burger",
    name: "Cafe Burger",
    shortLabel: "Burger",
    radius: 33,
    points: 110,
    fill: "#EA580C",
    rim: "#FED7AA",
    accent: "#FB923C",
  },
  {
    index: 4,
    id: "pizza",
    name: "Tandoori Pizza",
    shortLabel: "Pizza",
    radius: 40,
    points: 220,
    fill: "#DC2626",
    rim: "#FECACA",
    accent: "#F87171",
  },
  {
    index: 5,
    id: "paneer-platter",
    name: "Paneer Platter",
    shortLabel: "Platter",
    radius: 47,
    points: 380,
    fill: "#059669",
    rim: "#A7F3D0",
    accent: "#34D399",
  },
  {
    index: 6,
    id: "grand-thali",
    name: "Grand Thali",
    shortLabel: "Thali",
    radius: 56,
    points: 650,
    fill: "#CA8A04",
    rim: "#FEF08A",
    accent: "#FACC15",
  },
];

export const CAFE_SPAWN_WEIGHTS: ReadonlyArray<{
  tierIndex: number;
  weight: number;
}> = [
  { tierIndex: 0, weight: 42 },
  { tierIndex: 1, weight: 30 },
  { tierIndex: 2, weight: 18 },
  { tierIndex: 3, weight: 10 },
];

export interface CafeMergeLevel {
  level: number;
  name: string;
  targetScore: number;
  requiresGrandThali?: boolean;
  isBoss: boolean;
  bossBadge?: string;
  xpReward: number;
}

export const CAFE_MERGE_LEVELS: readonly CafeMergeLevel[] = [
  {
    level: 1,
    name: "Chai Counter",
    targetScore: 250,
    isBoss: false,
    xpReward: 40,
  },
  {
    level: 2,
    name: "Samosa Rush",
    targetScore: 700,
    isBoss: false,
    xpReward: 60,
  },
  {
    level: 3,
    name: "Brew & Bite",
    targetScore: 1400,
    isBoss: false,
    xpReward: 85,
  },
  {
    level: 4,
    name: "Platter Chef",
    targetScore: 2400,
    isBoss: false,
    xpReward: 115,
  },
  {
    level: 5,
    name: "Grand Thali Boss",
    targetScore: 3600,
    requiresGrandThali: true,
    isBoss: true,
    bossBadge: "GRAND THALI BOSS",
    xpReward: 200,
  },
];

export function getCafeMergeTier(index: number): CafeMergeTier {
  const clamped = Math.max(0, Math.min(CAFE_MERGE_TIERS.length - 1, index));
  return CAFE_MERGE_TIERS[clamped];
}

export function getCafeMergeLevel(level: number): CafeMergeLevel {
  const clamped = Math.max(1, Math.min(CAFE_MERGE_LEVELS.length, level));
  return CAFE_MERGE_LEVELS[clamped - 1];
}

export function pickNextCafeSpawnTier(randomValue: number = Math.random()): number {
  const total = CAFE_SPAWN_WEIGHTS.reduce((sum, w) => sum + w.weight, 0);
  const clampedRand = Math.max(0, Math.min(0.999999, randomValue));
  let cursor = clampedRand * total;
  for (const entry of CAFE_SPAWN_WEIGHTS) {
    cursor -= entry.weight;
    if (cursor < 0) return entry.tierIndex;
  }
  return 0;
}

export function clampDropX(x: number, tierIndex: number): number {
  const tier = getCafeMergeTier(tierIndex);
  const minX = CAFE_WALL_THICKNESS + tier.radius + 4;
  const maxX = CAFE_ARENA_WIDTH - CAFE_WALL_THICKNESS - tier.radius - 4;
  return Math.max(minX, Math.min(maxX, x));
}

export interface CafeMergeOutcome {
  merged: boolean;
  nextTierIndex: number | null;
  scoreGain: number;
  craftedGrandThali: boolean;
  feastCleared: boolean;
}

/**
 * Pure merge rule between two colliding tier indices.
 * Tiers 0..5 combine into tier + 1; two Grand Thalis (6) trigger a Feast Bonus pop.
 */
export function resolveCafeMergePair(
  tierA: number,
  tierB: number,
): CafeMergeOutcome {
  if (
    tierA !== tierB ||
    tierA < 0 ||
    tierA >= CAFE_MERGE_TIERS.length
  ) {
    return {
      merged: false,
      nextTierIndex: null,
      scoreGain: 0,
      craftedGrandThali: false,
      feastCleared: false,
    };
  }

  const maxTier = CAFE_MERGE_TIERS.length - 1;
  if (tierA >= maxTier) {
    return {
      merged: true,
      nextTierIndex: null,
      scoreGain: 1000,
      craftedGrandThali: true,
      feastCleared: true,
    };
  }

  const nextTierIndex = tierA + 1;
  const nextTier = CAFE_MERGE_TIERS[nextTierIndex];
  return {
    merged: true,
    nextTierIndex,
    scoreGain: nextTier.points,
    craftedGrandThali: nextTierIndex === maxTier,
    feastCleared: false,
  };
}

export function isCafeLevelSatisfied(
  level: CafeMergeLevel,
  score: number,
  maxTierCrafted: number,
): boolean {
  if (level.requiresGrandThali && maxTierCrafted >= CAFE_MERGE_TIERS.length - 1) {
    return true;
  }
  return score >= level.targetScore;
}

export function evaluateCafeMergeMilestones(params: {
  score: number;
  maxTierCrafted: number;
  clearedLevels: ReadonlyArray<number>;
}): {
  newlyCleared: CafeMergeLevel[];
  activeLevel: CafeMergeLevel;
  allLevelsCleared: boolean;
} {
  const already = new Set(params.clearedLevels);
  const newlyCleared: CafeMergeLevel[] = [];

  for (const lvl of CAFE_MERGE_LEVELS) {
    if (!already.has(lvl.level) && isCafeLevelSatisfied(lvl, params.score, params.maxTierCrafted)) {
      newlyCleared.push(lvl);
      already.add(lvl.level);
    }
  }

  const nextPending = CAFE_MERGE_LEVELS.find((lvl) => !already.has(lvl.level));
  return {
    newlyCleared,
    activeLevel: nextPending ?? CAFE_MERGE_LEVELS[CAFE_MERGE_LEVELS.length - 1],
    allLevelsCleared: !nextPending,
  };
}

export function computeCafeRunBonusXp(
  score: number,
  awardedLevelXp: number,
): number {
  if (score < 80) return 0;
  const raw = Math.min(80, Math.floor(score / 90));
  return Math.max(0, raw - Math.floor(awardedLevelXp * 0.15));
}
