export const STACK_WIDTH = 320;
export const STACK_HEIGHT = 360;
export const STACK_BASE_WIDTH = 172;
export const STACK_BLOCK_HEIGHT = 24;
export const STACK_PERFECT_TOLERANCE = 5;

export interface StackDropInput {
  targetX: number;
  targetWidth: number;
  moverX: number;
  moverWidth: number;
  combo: number;
  nextFloorNumber: number;
}

export interface StackDropOutcome {
  missed: boolean;
  isPerfect: boolean;
  nextCombo: number;
  placedX: number;
  placedWidth: number;
  overhang: {
    x: number;
    width: number;
    side: "left" | "right";
  } | null;
  pointsEarned: number;
  isBossWave: boolean;
}

export function isBossSpeedWaveFloor(floorNumber: number): boolean {
  return floorNumber > 0 && floorNumber % 10 === 0;
}

export function getNeonStackSweepSpeed(floorNumber: number): number {
  const base = 136 + Math.min(210, Math.max(0, floorNumber - 1) * 7.5);
  return isBossSpeedWaveFloor(floorNumber) ? base + 42 : base;
}

export function resolveStackDrop(input: StackDropInput): StackDropOutcome {
  const {
    targetX,
    targetWidth,
    moverX,
    moverWidth,
    combo,
    nextFloorNumber,
  } = input;
  const bossWave = isBossSpeedWaveFloor(nextFloorNumber);

  const delta = moverX - targetX;
  if (Math.abs(delta) <= STACK_PERFECT_TOLERANCE) {
    const nextCombo = combo + 1;
    // Reward a 5+ perfect streak by gently reclaiming +6px width up to base width
    const bonusWidth =
      nextCombo >= 5
        ? Math.min(STACK_BASE_WIDTH, targetWidth + 6)
        : targetWidth;
    const widthDelta = bonusWidth - targetWidth;
    const placedX = targetX - widthDelta / 2;
    const pointsEarned = 20 + nextCombo * 10 + (bossWave ? 40 : 0);

    return {
      missed: false,
      isPerfect: true,
      nextCombo,
      placedX,
      placedWidth: bonusWidth,
      overhang: null,
      pointsEarned,
      isBossWave: bossWave,
    };
  }

  const overlapLeft = Math.max(targetX, moverX);
  const overlapRight = Math.min(
    targetX + targetWidth,
    moverX + moverWidth,
  );
  const overlapWidth = overlapRight - overlapLeft;

  if (overlapWidth <= 1) {
    return {
      missed: true,
      isPerfect: false,
      nextCombo: 0,
      placedX: moverX,
      placedWidth: 0,
      overhang: {
        x: moverX,
        width: moverWidth,
        side: delta < 0 ? "left" : "right",
      },
      pointsEarned: 0,
      isBossWave: bossWave,
    };
  }

  const overhang =
    delta < 0
      ? {
          x: moverX,
          width: targetX - moverX,
          side: "left" as const,
        }
      : {
          x: overlapRight,
          width: moverX + moverWidth - overlapRight,
          side: "right" as const,
        };

  return {
    missed: false,
    isPerfect: false,
    nextCombo: 0,
    placedX: overlapLeft,
    placedWidth: overlapWidth,
    overhang: overhang.width > 0.5 ? overhang : null,
    pointsEarned: 12 + (bossWave ? 35 : 0),
    isBossWave: bossWave,
  };
}

export function getNeonStackLevel(floorsPlaced: number): number {
  return Math.min(10, Math.max(1, 1 + Math.floor(Math.max(0, floorsPlaced) / 5)));
}

export function getNeonStackBossesCleared(floorsPlaced: number): number {
  return Math.floor(Math.max(0, floorsPlaced) / 10);
}

export function computeNeonStackXp(params: {
  floorsPlaced: number;
  bossesCleared: number;
  maxCombo: number;
}): number {
  if (params.floorsPlaced <= 0) return 0;
  return Math.min(
    360,
    params.floorsPlaced * 4 +
      params.bossesCleared * 45 +
      Math.floor(params.maxCombo * 2),
  );
}

export function getNeonStackHue(floorIndex: number): number {
  return (185 + floorIndex * 18) % 360;
}
