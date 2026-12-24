import { describe, expect, it } from "vitest";
import {
  CHICKEN_JUMP_VELOCITY,
  CHICKEN_GRAVITY,
  computeChickenJumpXp,
  generateChickenPlatformsAbove,
  getChickenBossesCleared,
  getChickenLevel,
  metersFromClimb,
} from "@/frontend/lib/chicken-jump";

describe("Chicken Jump engine", () => {
  it("generates platforms with reachable vertical gaps well within jump apex", () => {
    const maxApex =
      (CHICKEN_JUMP_VELOCITY * CHICKEN_JUMP_VELOCITY) / (2 * CHICKEN_GRAVITY);
    const { platforms } = generateChickenPlatformsAbove({
      startY: 500,
      targetTopY: -1200,
      startId: 1,
      currentMeters: 300,
      rng: () => 0.5,
    });

    const sturdy = platforms
      .filter((p) => p.kind !== "breakable")
      .sort((a, b) => b.y - a.y);
    expect(sturdy.length).toBeGreaterThan(10);

    for (let i = 1; i < sturdy.length; i += 1) {
      const verticalGap = sturdy[i - 1].y - sturdy[i].y;
      expect(verticalGap).toBeLessThan(maxApex * 0.85);
    }
  });

  it("computes altitude meters, levels, bosses, and XP deterministically", () => {
    expect(metersFromClimb(1200)).toBe(100);
    expect(getChickenLevel(0)).toBe(1);
    expect(getChickenLevel(250)).toBe(3);
    expect(getChickenBossesCleared(510)).toBe(2);
    expect(
      computeChickenJumpXp({ meters: 260, coins: 8, bossesCleared: 1 }),
    ).toBe(260 / 5 + 24 + 45);
  });
});
