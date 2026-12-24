import { describe, expect, it } from "vitest";
import {
  computeNeonStackXp,
  getNeonStackBossesCleared,
  getNeonStackLevel,
  getNeonStackSweepSpeed,
  isBossSpeedWaveFloor,
  resolveStackDrop,
  STACK_BASE_WIDTH,
} from "@/frontend/lib/neon-stack";

describe("Neon Stack slicing, combos, Boss Speed Waves, and XP progression", () => {
  it("snaps perfect drops, increments combo streak, and widens block after 5+ streak", () => {
    const perfect1 = resolveStackDrop({
      targetX: 80,
      targetWidth: 140,
      moverX: 83,
      moverWidth: 140,
      combo: 0,
      nextFloorNumber: 1,
    });
    expect(perfect1.missed).toBe(false);
    expect(perfect1.isPerfect).toBe(true);
    expect(perfect1.nextCombo).toBe(1);
    expect(perfect1.placedX).toBe(80);
    expect(perfect1.placedWidth).toBe(140);
    expect(perfect1.overhang).toBeNull();

    const streak5 = resolveStackDrop({
      targetX: 80,
      targetWidth: 140,
      moverX: 78,
      moverWidth: 140,
      combo: 4,
      nextFloorNumber: 6,
    });
    expect(streak5.isPerfect).toBe(true);
    expect(streak5.nextCombo).toBe(5);
    expect(streak5.placedWidth).toBe(146);
    expect(streak5.placedWidth).toBeLessThanOrEqual(STACK_BASE_WIDTH);
  });

  it("slices left and right overhangs accurately and detects full misses", () => {
    const rightCut = resolveStackDrop({
      targetX: 100,
      targetWidth: 120,
      moverX: 130,
      moverWidth: 120,
      combo: 3,
      nextFloorNumber: 4,
    });
    expect(rightCut.missed).toBe(false);
    expect(rightCut.isPerfect).toBe(false);
    expect(rightCut.nextCombo).toBe(0);
    expect(rightCut.placedX).toBe(130);
    expect(rightCut.placedWidth).toBe(90);
    expect(rightCut.overhang).toEqual({ x: 220, width: 30, side: "right" });

    const leftCut = resolveStackDrop({
      targetX: 100,
      targetWidth: 120,
      moverX: 75,
      moverWidth: 120,
      combo: 2,
      nextFloorNumber: 5,
    });
    expect(leftCut.placedX).toBe(100);
    expect(leftCut.placedWidth).toBe(95);
    expect(leftCut.overhang).toEqual({ x: 75, width: 25, side: "left" });

    const missed = resolveStackDrop({
      targetX: 100,
      targetWidth: 80,
      moverX: 200,
      moverWidth: 80,
      combo: 2,
      nextFloorNumber: 7,
    });
    expect(missed.missed).toBe(true);
    expect(missed.placedWidth).toBe(0);
  });

  it("activates Boss Speed Waves every 10 floors and computes level/XP", () => {
    expect(isBossSpeedWaveFloor(9)).toBe(false);
    expect(isBossSpeedWaveFloor(10)).toBe(true);
    expect(isBossSpeedWaveFloor(20)).toBe(true);
    expect(getNeonStackSweepSpeed(10)).toBeGreaterThan(
      getNeonStackSweepSpeed(9) + 30,
    );

    const bossDrop = resolveStackDrop({
      targetX: 90,
      targetWidth: 100,
      moverX: 91,
      moverWidth: 100,
      combo: 2,
      nextFloorNumber: 10,
    });
    expect(bossDrop.isBossWave).toBe(true);
    expect(bossDrop.pointsEarned).toBeGreaterThan(70);

    expect(getNeonStackLevel(0)).toBe(1);
    expect(getNeonStackLevel(10)).toBe(3);
    expect(getNeonStackLevel(60)).toBe(10);
    expect(getNeonStackBossesCleared(23)).toBe(2);
    expect(
      computeNeonStackXp({ floorsPlaced: 23, bossesCleared: 2, maxCombo: 6 }),
    ).toBeGreaterThan(150);
  });
});
