import { describe, expect, it } from "vitest";
import {
  computeDrawRoundRewards,
  hashDrawWord,
  isCloseDrawGuess,
  isExactDrawGuess,
  maskDrawWord,
  normalizeDrawGuess,
  pickThreeDrawWords,
} from "@/frontend/lib/draw-guess";

describe("Draw & Guess word picking, matching & Speed Boss scoring", () => {
  it("picks 3 distinct prompts avoiding previously used words", () => {
    const used = ["Cold Coffee", "Samosa", "Butter Naan"];
    const choices = pickThreeDrawWords(used, () => 0.3);
    expect(choices).toHaveLength(3);
    expect(new Set(choices).size).toBe(3);
    for (const c of choices) {
      expect(used).not.toContain(c);
    }
  });

  it("normalizes guesses, verifies hashed secret words, and detects close guesses", () => {
    expect(normalizeDrawGuess("  Auto-Rickshaw!! ")).toBe("auto rickshaw");
    expect(maskDrawWord("Cold Coffee")).toBe("C___  C_____");

    const hash = hashDrawWord("Tandoori Chai");
    expect(isExactDrawGuess("tandoori chai!", hash)).toBe(true);
    expect(isExactDrawGuess("Butter Naan", hash)).toBe(false);

    expect(isCloseDrawGuess("Samossa", "Samosa")).toBe(true);
    expect(isCloseDrawGuess("Samosa", "Samosa")).toBe(false);
  });

  it("doubles XP and points in the Speed Boss Round", () => {
    const normal = computeDrawRoundRewards({
      isSpeedBossRound: false,
      secondsRemaining: 30,
      roundSeconds: 45,
      guessRank: 0,
    });
    const boss = computeDrawRoundRewards({
      isSpeedBossRound: true,
      secondsRemaining: 30,
      roundSeconds: 45,
      guessRank: 0,
    });

    expect(normal.multiplier).toBe(1);
    expect(boss.multiplier).toBe(2);
    expect(boss.guesserXp).toBe(normal.guesserXp * 2);
    expect(boss.drawerXp).toBe(normal.drawerXp * 2);
    expect(boss.guesserScore).toBe(normal.guesserScore * 2);
    expect(boss.drawerScore).toBe(normal.drawerScore * 2);
  });
});
