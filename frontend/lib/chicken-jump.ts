export const CHICKEN_WORLD_WIDTH = 360;
export const CHICKEN_GRAVITY = 1320;
export const CHICKEN_JUMP_VELOCITY = -630;
export const CHICKEN_SPRING_VELOCITY = -980;
export const CHICKEN_PLATFORM_WIDTH = 66;
export const CHICKEN_PLATFORM_HEIGHT = 14;
export const CHICKEN_PIXELS_PER_METER = 12;

export type ChickenPlatformKind =
  | "normal"
  | "moving"
  | "breakable"
  | "spring";

export interface ChickenPlatform {
  id: number;
  x: number;
  y: number;
  width: number;
  height: number;
  kind: ChickenPlatformKind;
  vx: number;
  broken: boolean;
  bounceAnim: number;
  hasCorn: boolean;
  cornCollected: boolean;
}

export interface ChickenRunRecord {
  meters: number;
  coins: number;
  dateIso: string;
}

export interface ChickenRecordsStore {
  bestMeters: number;
  bestCoins: number;
  topRuns: ChickenRunRecord[];
}

export const CHICKEN_RECORDS_KEY = "smart_dining_chicken_jump_records_v1";

export function metersFromClimb(climbPx: number): number {
  return Math.max(0, Math.floor(climbPx / CHICKEN_PIXELS_PER_METER));
}

export function getChickenLevel(meters: number): number {
  return Math.min(10, Math.max(1, 1 + Math.floor(Math.max(0, meters) / 100)));
}

export function getChickenBossesCleared(meters: number): number {
  return Math.floor(Math.max(0, meters) / 250);
}

export function getChickenMilestoneName(meters: number): string {
  if (meters >= 1000) return "Sky Crown";
  if (meters >= 750) return "Cloud Coop";
  if (meters >= 500) return "Windmill Peak";
  if (meters >= 250) return "Barn Loft";
  return "Sunny Meadow";
}

export function computeChickenJumpXp(params: {
  meters: number;
  coins: number;
  bossesCleared: number;
}): number {
  if (params.meters < 10) return 0;
  return Math.min(
    360,
    Math.floor(params.meters / 5) +
      params.coins * 3 +
      params.bossesCleared * 45,
  );
}

/**
 * Generates reachable platforms upward from `startY` down to `targetTopY`.
 * Every platform gap stays comfortably below the chicken's max jump apex (~150px).
 */
export function generateChickenPlatformsAbove(params: {
  startY: number;
  targetTopY: number;
  startId: number;
  currentMeters: number;
  rng?: () => number;
}): { platforms: ChickenPlatform[]; nextId: number } {
  const rng = params.rng ?? Math.random;
  const platforms: ChickenPlatform[] = [];
  let y = params.startY;
  let id = params.startId;

  while (y > params.targetTopY) {
    const difficulty = Math.min(1, Math.max(0, params.currentMeters / 650));
    const minGap = 48 + difficulty * 14;
    const maxGap = 86 + difficulty * 22; // Max gap <= 108px << 150px apex
    const gap = minGap + rng() * (maxGap - minGap);
    y -= gap;

    const width = Math.max(54, Math.round(CHICKEN_PLATFORM_WIDTH - difficulty * 10));
    const x = 14 + rng() * (CHICKEN_WORLD_WIDTH - width - 28);

    const roll = rng();
    let kind: ChickenPlatformKind = "normal";
    if (roll < 0.13) {
      kind = "spring";
    } else if (params.currentMeters >= 60 && roll < 0.34 + difficulty * 0.18) {
      kind = "moving";
    } else if (params.currentMeters >= 140 && roll < 0.48 + difficulty * 0.15) {
      kind = "breakable";
    }

    const vx =
      kind === "moving"
        ? (rng() < 0.5 ? -1 : 1) * (62 + difficulty * 68)
        : 0;

    platforms.push({
      id: id++,
      x,
      y,
      width,
      height: CHICKEN_PLATFORM_HEIGHT,
      kind,
      vx,
      broken: false,
      bounceAnim: 0,
      hasCorn: kind !== "breakable" && rng() < 0.22,
      cornCollected: false,
    });

    // If we spawned a breakable platform, ensure a safe sturdy landing nearby
    if (kind === "breakable") {
      const safeX =
        x > CHICKEN_WORLD_WIDTH / 2
          ? 16 + rng() * (CHICKEN_WORLD_WIDTH / 2 - width - 10)
          : CHICKEN_WORLD_WIDTH / 2 + rng() * (CHICKEN_WORLD_WIDTH / 2 - width - 16);
      platforms.push({
        id: id++,
        x: Math.max(12, Math.min(CHICKEN_WORLD_WIDTH - width - 12, safeX)),
        y: y - (10 + rng() * 18),
        width,
        height: CHICKEN_PLATFORM_HEIGHT,
        kind: "normal",
        vx: 0,
        broken: false,
        bounceAnim: 0,
        hasCorn: false,
        cornCollected: false,
      });
    }
  }

  return { platforms, nextId: id };
}

export function loadChickenRecords(): ChickenRecordsStore {
  if (typeof window === "undefined") {
    return { bestMeters: 0, bestCoins: 0, topRuns: [] };
  }
  try {
    const raw = window.localStorage.getItem(CHICKEN_RECORDS_KEY);
    if (!raw) return { bestMeters: 0, bestCoins: 0, topRuns: [] };
    const parsed = JSON.parse(raw) as Partial<ChickenRecordsStore>;
    return {
      bestMeters: Math.max(0, Math.floor(Number(parsed.bestMeters ?? 0) || 0)),
      bestCoins: Math.max(0, Math.floor(Number(parsed.bestCoins ?? 0) || 0)),
      topRuns: Array.isArray(parsed.topRuns)
        ? parsed.topRuns.slice(0, 5)
        : [],
    };
  } catch {
    return { bestMeters: 0, bestCoins: 0, topRuns: [] };
  }
}

export function recordChickenRun(
  meters: number,
  coins: number,
): ChickenRecordsStore {
  const prev = loadChickenRecords();
  const next: ChickenRecordsStore = {
    bestMeters: Math.max(prev.bestMeters, meters),
    bestCoins: Math.max(prev.bestCoins, coins),
    topRuns: [
      { meters, coins, dateIso: new Date().toISOString() },
      ...prev.topRuns,
    ]
      .sort((a, b) => b.meters - a.meters)
      .slice(0, 5),
  };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(CHICKEN_RECORDS_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}
