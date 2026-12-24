import { describe, expect, it } from "vitest";
import {
  canStartImposterRound,
  createImposterRound,
  evaluateImposterLastGuess,
  IMPOSTER_WORD_PACKS,
  resolveImposterVotes,
} from "@/frontend/lib/imposter-spy";

describe("Who is the Imposter? (Spyfall 3-6 players)", () => {
  it("enforces 3 to 6 player bounds", () => {
    expect(canStartImposterRound(0)).toBe(false);
    expect(canStartImposterRound(2)).toBe(false);
    expect(canStartImposterRound(3)).toBe(true);
    expect(canStartImposterRound(6)).toBe(true);
    expect(canStartImposterRound(7)).toBe(false);

    expect(() =>
      createImposterRound({
        roundId: "r-low",
        hostPeerId: "p1",
        playerIds: ["p1", "p2"],
        packId: "indian-cafe",
      }),
    ).toThrow();
  });

  it("assigns exactly one imposter and a secret word with 8 decoy choices", () => {
    const players = ["p1", "p2", "p3", "p4"];
    const round = createImposterRound({
      roundId: "r-1",
      hostPeerId: "p1",
      playerIds: players,
      packId: "jaipur",
      rng: () => 0.4,
    });

    expect(round.playerIds).toEqual(players);
    expect(players).toContain(round.imposterPeerId);
    expect(round.packId).toBe("jaipur");
    const jaipurWords =
      IMPOSTER_WORD_PACKS.find((p) => p.id === "jaipur")?.words ?? [];
    expect(jaipurWords).toContain(round.secretWord);
    expect(round.decoyChoices).toHaveLength(8);
    expect(round.decoyChoices).toContain(round.secretWord);
  });

  it("resolves majority catch, wrong accusation, and vote ties", () => {
    const players = ["p1", "p2", "p3", "p4"];

    // Majority catches p3 (the imposter)
    const caught = resolveImposterVotes(
      { p1: "p3", p2: "p3", p3: "p1", p4: "p3" },
      players,
      "p3",
    );
    expect(caught.imposterCaught).toBe(true);
    expect(caught.isTie).toBe(false);
    expect(caught.accusedPeerId).toBe("p3");

    // Wrong accusation lets imposter escape
    const fooled = resolveImposterVotes(
      { p1: "p2", p2: "p1", p3: "p2", p4: "p2" },
      players,
      "p3",
    );
    expect(fooled.imposterCaught).toBe(false);
    expect(fooled.isTie).toBe(false);
    expect(fooled.accusedPeerId).toBe("p2");

    // 2-2 tie lets imposter escape
    const tied = resolveImposterVotes(
      { p1: "p3", p2: "p3", p3: "p1", p4: "p1" },
      players,
      "p3",
    );
    expect(tied.isTie).toBe(true);
    expect(tied.imposterCaught).toBe(false);
    expect(tied.accusedPeerId).toBeNull();
  });

  it("supports the caught Imposter's last-guess twist", () => {
    const steal = evaluateImposterLastGuess("Cold Coffee", "  cold  coffee! ");
    expect(steal.guessedCorrectly).toBe(true);
    expect(steal.winner).toBe("imposter");

    const crewWin = evaluateImposterLastGuess("Cold Coffee", "Tandoori Chai");
    expect(crewWin.guessedCorrectly).toBe(false);
    expect(crewWin.winner).toBe("crew");
  });
});
