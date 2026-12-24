export const ARCADE_GAME_SLUGS = [
  "tic-tac-toe-bolt",
  "chess-arena",
  "imposter-spy",
  "draw-guess",
  "cafe-merge",
  "connect-four",
  "neon-stack",
  "chicken-jump",
  "color-maze",
] as const;
export type ArcadeGameSlug = (typeof ARCADE_GAME_SLUGS)[number];

export interface PlayerProfileDTO {
  id: string;
  gamer_tag: string;
  avatar_emoji: string;
  total_xp: number;
  created_at?: string;
}

export interface PlayerGameProgressDTO {
  id?: string;
  player_id?: string;
  game_slug: ArcadeGameSlug;
  current_level: number;
  highest_level: number;
  bosses_defeated: number;
  wins: number;
  best_score: number;
  updated_at?: string;
}

export interface GameProgressValues {
  currentLevel: number;
  highestLevel: number;
  bossesDefeated: number;
  wins: number;
  bestScore: number;
  totalXp: number;
  pendingXp?: number;
  pendingWins?: number;
}

/**
 * Pure deterministic merge between existing cloud progress and local guest progress.
 * - Never regresses highest_level, bosses_defeated, or best_score.
 * - Adds offline pendingXp / pendingWins once (idempotent once client clears pending deltas).
 */
export function mergeArcadeProgress(
  server: Omit<GameProgressValues, "pendingXp" | "pendingWins"> | null,
  local: GameProgressValues,
): Omit<GameProgressValues, "pendingXp" | "pendingWins"> {
  if (!server) {
    const highestLevel = Math.max(1, Math.min(10, local.highestLevel));
    return {
      highestLevel,
      currentLevel: Math.max(1, Math.min(highestLevel, local.currentLevel)),
      bossesDefeated: Math.max(0, local.bossesDefeated),
      wins: Math.max(0, local.wins),
      bestScore: Math.max(0, local.bestScore),
      totalXp: Math.max(0, local.totalXp),
    };
  }

  const highestLevel = Math.max(
    1,
    Math.min(10, Math.max(server.highestLevel, local.highestLevel)),
  );
  const currentLevel = Math.max(
    1,
    Math.min(highestLevel, Math.max(server.currentLevel, local.currentLevel)),
  );
  const pendingWins = Math.max(0, local.pendingWins ?? 0);
  const pendingXp = Math.max(0, local.pendingXp ?? 0);

  return {
    highestLevel,
    currentLevel,
    bossesDefeated: Math.max(server.bossesDefeated, local.bossesDefeated),
    wins: Math.max(server.wins + pendingWins, local.wins),
    bestScore: Math.max(server.bestScore, local.bestScore),
    totalXp: Math.max(server.totalXp + pendingXp, local.totalXp),
  };
}
