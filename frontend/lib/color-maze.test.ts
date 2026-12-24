import { describe, expect, it } from "vitest";
import {
  getColorMazeCampaignTier,
  getColorMazeLevel,
  isColorMazeSolvable,
  slideBall,
} from "@/frontend/lib/color-maze";

describe("Color Maze level generator & solvability solver", () => {
  it("slides ball continuously until hitting a wall and records visited tiles", () => {
    const level = getColorMazeLevel(1);
    const res = slideBall(level.walls, level.start, "up");
    expect(res.moved).toBe(true);
    expect(res.to).toEqual({ row: 1, col: 1 });
    expect(res.path.length).toBe(6);
  });

  it("guarantees levels 1 through 150 are 100% solvable", () => {
    for (let lvl = 1; lvl <= 150; lvl += 1) {
      const level = getColorMazeLevel(lvl);
      expect(level.totalFloorTiles).toBeGreaterThanOrEqual(10);
      expect(
        isColorMazeSolvable(level.walls, level.start),
        `Level ${lvl} should be solvable`,
      ).toBe(true);
    }
  });

  it("maps maze levels to arcade campaign tiers cleanly", () => {
    expect(getColorMazeCampaignTier(1)).toBe(1);
    expect(getColorMazeCampaignTier(6)).toBe(2);
    expect(getColorMazeCampaignTier(28)).toBe(6);
    expect(getColorMazeCampaignTier(141)).toBe(10);
  });
});
