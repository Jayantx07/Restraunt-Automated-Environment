import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import {
  gamerProfileUpsertSchema,
  gamerProgressSyncSchema,
} from "@/backend/domain/schemas";
import {
  GET as getProfileRoute,
  POST as postProfileRoute,
} from "@/backend/api/arcade/profile/route";
import { POST as postProgressRoute } from "@/backend/api/arcade/progress/route";

describe("Gamer profile & progress Zod schemas and API auth guards", () => {
  it("validates valid gamer profiles and rejects invalid gamer tags or avatars", () => {
    expect(
      gamerProfileUpsertSchema.safeParse({
        gamerTag: "Jaipur_Ace 01",
        avatarEmoji: "⚡",
      }).success,
    ).toBe(true);

    expect(
      gamerProfileUpsertSchema.safeParse({
        gamerTag: "A",
        avatarEmoji: "⚡",
      }).success,
    ).toBe(false);

    expect(
      gamerProfileUpsertSchema.safeParse({
        gamerTag: "bad<script>tag",
        avatarEmoji: "⚡",
      }).success,
    ).toBe(false);

    expect(
      gamerProfileUpsertSchema.safeParse({
        gamerTag: "ValidTag",
        avatarEmoji: "   ",
      }).success,
    ).toBe(false);
  });

  it("validates game progress payloads and rejects inconsistent or out-of-range metrics", () => {
    expect(
      gamerProgressSyncSchema.safeParse({
        gameSlug: "tic-tac-toe-bolt",
        currentLevel: 5,
        highestLevel: 6,
        bossesDefeated: 1,
        wins: 9,
        bestScore: 540,
        localTotalXp: 350,
        pendingXp: 120,
        pendingWins: 1,
      }).success,
    ).toBe(true);

    // All Phase 1, Phase 2, Phase 3 & New Arcade game slugs validate cleanly
    for (const slug of [
      "tic-tac-toe-bolt",
      "chess-arena",
      "imposter-spy",
      "draw-guess",
      "cafe-merge",
      "connect-four",
      "neon-stack",
      "chicken-jump",
      "color-maze",
    ] as const) {
      expect(
        gamerProgressSyncSchema.safeParse({
          gameSlug: slug,
          currentLevel: 2,
          highestLevel: 3,
          bossesDefeated: 0,
          wins: 4,
          bestScore: 220,
          localTotalXp: 180,
          pendingXp: 60,
          pendingWins: 1,
        }).success,
      ).toBe(true);
    }

    // Unknown game slug
    expect(
      gamerProgressSyncSchema.safeParse({
        gameSlug: "unknown-game",
        currentLevel: 1,
        highestLevel: 1,
        bossesDefeated: 0,
        wins: 0,
        bestScore: 0,
        localTotalXp: 0,
      }).success,
    ).toBe(false);

    // currentLevel cannot exceed highestLevel
    expect(
      gamerProgressSyncSchema.safeParse({
        gameSlug: "tic-tac-toe-bolt",
        currentLevel: 7,
        highestLevel: 5,
        bossesDefeated: 0,
        wins: 2,
        bestScore: 100,
        localTotalXp: 80,
      }).success,
    ).toBe(false);

    // Negative XP rejected
    expect(
      gamerProgressSyncSchema.safeParse({
        gameSlug: "tic-tac-toe-bolt",
        currentLevel: 1,
        highestLevel: 1,
        bossesDefeated: 0,
        wins: 0,
        bestScore: 0,
        localTotalXp: -10,
      }).success,
    ).toBe(false);
  });

  it("returns 401 when gamer profile/progress routes are called without a Bearer token", async () => {
    if (
      !process.env.NEXT_PUBLIC_SUPABASE_URL ||
      !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    ) {
      return;
    }

    const getRes = await getProfileRoute(
      new NextRequest("http://localhost/api/arcade/profile"),
    );
    expect(getRes.status).toBe(401);

    const postProfRes = await postProfileRoute(
      new NextRequest("http://localhost/api/arcade/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gamerTag: "TestAce", avatarEmoji: "⚡" }),
      }),
    );
    expect(postProfRes.status).toBe(401);

    const postProgRes = await postProgressRoute(
      new NextRequest("http://localhost/api/arcade/progress", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          gameSlug: "tic-tac-toe-bolt",
          currentLevel: 1,
          highestLevel: 1,
          bossesDefeated: 0,
          wins: 0,
          bestScore: 0,
          localTotalXp: 0,
        }),
      }),
    );
    expect(postProgRes.status).toBe(401);
  });
});
