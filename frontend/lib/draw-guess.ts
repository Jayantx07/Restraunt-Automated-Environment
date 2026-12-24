export const DRAW_GUESS_PROMPTS: readonly string[] = [
  "Cold Coffee",
  "Samosa",
  "Butter Naan",
  "Pizza Slice",
  "Ice Cream",
  "Cricket Bat",
  "Auto Rickshaw",
  "Taj Mahal",
  "Bicycle",
  "Sunglasses",
  "Guitar",
  "Rocket",
  "Umbrella",
  "Birthday Cake",
  "Crown",
  "Rainbow",
  "Camera",
  "Headphones",
  "Elephant",
  "Butterfly",
  "Mango",
  "Coffee Cup",
  "Lotus",
  "Kite",
];

export const DRAW_COLORS = [
  "#F8FAFC",
  "#F55905",
  "#FBBF24",
  "#34D399",
  "#38BDF8",
  "#A78BFA",
  "#F43F5E",
] as const;

export const DRAW_BRUSH_SIZES = [3, 7, 14] as const;

export const NORMAL_ROUND_SECONDS = 45;
export const SPEED_BOSS_ROUND_SECONDS = 25;
export const TOTAL_DRAW_ROUNDS = 3;

export interface NormalizedStroke {
  id: string;
  color: string;
  width: number;
  points: Array<{ x: number; y: number }>;
}

export function normalizeDrawGuess(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function maskDrawWord(word: string): string {
  return word
    .split(" ")
    .map((part) => (part.length <= 1 ? "_" : `${part[0]}${"_".repeat(part.length - 1)}`))
    .join("  ");
}

export function pickThreeDrawWords(
  usedWords: readonly string[] = [],
  rng: () => number = Math.random,
): [string, string, string] {
  const usedSet = new Set(usedWords.map((w) => normalizeDrawGuess(w)));
  const pool = DRAW_GUESS_PROMPTS.filter(
    (w) => !usedSet.has(normalizeDrawGuess(w)),
  );
  const source = pool.length >= 3 ? [...pool] : [...DRAW_GUESS_PROMPTS];
  source.sort(() => rng() - 0.5);
  return [source[0], source[1], source[2]];
}

/**
 * Lightweight synchronous string digest so guess clients can verify answers
 * locally without exposing the plaintext secret word in render state.
 */
export function hashDrawWord(word: string): string {
  const normalized = normalizeDrawGuess(word);
  let hash = 2166136261;
  for (let i = 0; i < normalized.length; i += 1) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `dg-${(hash >>> 0).toString(16)}`;
}

export function isExactDrawGuess(guess: string, targetWordOrHash: string): boolean {
  const normalizedGuess = normalizeDrawGuess(guess);
  if (!normalizedGuess) return false;
  if (targetWordOrHash.startsWith("dg-")) {
    return hashDrawWord(normalizedGuess) === targetWordOrHash;
  }
  return normalizedGuess === normalizeDrawGuess(targetWordOrHash);
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(n + 1).fill(0),
  );
  for (let i = 0; i <= m; i += 1) dp[i][0] = i;
  for (let j = 0; j <= n; j += 1) dp[0][j] = j;

  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost,
      );
    }
  }
  return dp[m][n];
}

export function isCloseDrawGuess(guess: string, targetWord: string): boolean {
  const a = normalizeDrawGuess(guess);
  const b = normalizeDrawGuess(targetWord);
  if (!a || !b || a === b || b.length < 4) return false;
  return levenshtein(a, b) <= 2;
}

export function computeDrawRoundRewards(params: {
  isSpeedBossRound: boolean;
  secondsRemaining: number;
  roundSeconds: number;
  guessRank: number; // 0 for first guesser, 1 for second, etc.
}): {
  guesserScore: number;
  drawerScore: number;
  guesserXp: number;
  drawerXp: number;
  multiplier: 1 | 2;
} {
  const multiplier: 1 | 2 = params.isSpeedBossRound ? 2 : 1;
  const ratio =
    params.roundSeconds > 0
      ? Math.max(0, Math.min(1, params.secondsRemaining / params.roundSeconds))
      : 0;
  const baseGuesserScore = Math.max(
    60,
    100 + Math.round(ratio * 60) - params.guessRank * 15,
  );
  const baseDrawerScore = 55;
  const baseGuesserXp = 45 + Math.round(ratio * 25);
  const baseDrawerXp = 35;

  return {
    guesserScore: baseGuesserScore * multiplier,
    drawerScore: baseDrawerScore * multiplier,
    guesserXp: baseGuesserXp * multiplier,
    drawerXp: baseDrawerXp * multiplier,
    multiplier,
  };
}
