export interface ImposterWordPack {
  id: "indian-cafe" | "jaipur" | "college-life" | "gen-z";
  name: string;
  emoji: string;
  words: readonly string[];
}

export const IMPOSTER_WORD_PACKS: readonly ImposterWordPack[] = [
  {
    id: "indian-cafe",
    name: "Indian Cafe",
    emoji: "☕",
    words: [
      "Cold Coffee",
      "Tandoori Chai",
      "Butter Naan",
      "Paneer Tikka",
      "Peri Peri Fries",
      "Masala Maggi",
      "KitKat Shake",
      "Cheese Garlic Bread",
      "Kulhad Lassi",
      "Dal Makhani",
    ],
  },
  {
    id: "jaipur",
    name: "Jaipur Vibes",
    emoji: "🏰",
    words: [
      "Hawa Mahal",
      "Nahargarh Fort",
      "Amer Fort",
      "Jal Mahal",
      "Bapu Bazaar",
      "Patrika Gate",
      "Albert Hall",
      "Chokhi Dhani",
      "Jantar Mantar",
      "Tapri Central",
    ],
  },
  {
    id: "college-life",
    name: "College Life",
    emoji: "🎓",
    words: [
      "Hostel Maggi",
      "Proxy Attendance",
      "Last Bench",
      "Night Canteen",
      "Mass Bunk",
      "Viva Voce",
      "8 AM Lecture",
      "Fest Backstage",
      "Assignment Deadline",
      "Chai Tapri",
    ],
  },
  {
    id: "gen-z",
    name: "Gen Z Culture",
    emoji: "✨",
    words: [
      "Main Character",
      "Situationship",
      "Instagram Reel",
      "Spotify Blend",
      "Ghosting",
      "Photo Dump",
      "Delulu",
      "Lowkey",
      "POV Video",
      "BeReal",
    ],
  },
];

export type ImposterPackId = ImposterWordPack["id"] | "mix";

export interface ImposterRoundConfig {
  roundId: string;
  hostPeerId: string;
  playerIds: string[];
  imposterPeerId: string;
  packId: ImposterWordPack["id"];
  packName: string;
  secretWord: string;
  decoyChoices: string[];
}

export interface ImposterVoteResult {
  accusedPeerId: string | null;
  isTie: boolean;
  imposterCaught: boolean;
  tally: Record<string, number>;
}

export type ImposterWinnerSide = "crew" | "imposter";

export function normalizeWordGuess(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function canStartImposterRound(playerCount: number): boolean {
  return playerCount >= 3 && playerCount <= 6;
}

export function getWordPack(packId: ImposterPackId, rng: () => number = Math.random): ImposterWordPack {
  if (packId === "mix") {
    const idx = Math.floor(rng() * IMPOSTER_WORD_PACKS.length);
    return IMPOSTER_WORD_PACKS[idx] ?? IMPOSTER_WORD_PACKS[0];
  }
  return (
    IMPOSTER_WORD_PACKS.find((p) => p.id === packId) ?? IMPOSTER_WORD_PACKS[0]
  );
}

/**
 * Starts a 3-6 player Spyfall round with 1 secret imposter and a shared secret word.
 */
export function createImposterRound(params: {
  roundId: string;
  hostPeerId: string;
  playerIds: string[];
  packId: ImposterPackId;
  rng?: () => number;
}): ImposterRoundConfig {
  const rng = params.rng ?? Math.random;
  const uniquePlayers = Array.from(new Set(params.playerIds)).slice(0, 6);
  if (!canStartImposterRound(uniquePlayers.length)) {
    throw new Error("Imposter requires between 3 and 6 players.");
  }

  const pack = getWordPack(params.packId, rng);
  const imposterIdx = Math.floor(rng() * uniquePlayers.length);
  const wordIdx = Math.floor(rng() * pack.words.length);
  const secretWord = pack.words[wordIdx] ?? pack.words[0];

  // Deterministic/shuffled 8 choices including secretWord for Imposter's last-guess twist
  const others = pack.words.filter((w) => w !== secretWord);
  const shuffledOthers = [...others].sort(() => rng() - 0.5).slice(0, 7);
  const decoyChoices = [secretWord, ...shuffledOthers].sort(() => rng() - 0.5);

  return {
    roundId: params.roundId,
    hostPeerId: params.hostPeerId,
    playerIds: uniquePlayers,
    imposterPeerId: uniquePlayers[imposterIdx] ?? uniquePlayers[0],
    packId: pack.id,
    packName: pack.name,
    secretWord,
    decoyChoices,
  };
}

/**
 * Resolves live table votes. Ties mean the table failed to agree -> Imposter escapes.
 */
export function resolveImposterVotes(
  votes: Record<string, string>,
  playerIds: readonly string[],
  imposterPeerId: string,
): ImposterVoteResult {
  const validSet = new Set(playerIds);
  const tally: Record<string, number> = {};
  for (const id of playerIds) {
    tally[id] = 0;
  }

  for (const [voterId, targetId] of Object.entries(votes)) {
    if (!validSet.has(voterId) || !validSet.has(targetId)) continue;
    tally[targetId] = (tally[targetId] ?? 0) + 1;
  }

  let topVotes = 0;
  let leaders: string[] = [];
  for (const [candidateId, count] of Object.entries(tally)) {
    if (count > topVotes) {
      topVotes = count;
      leaders = [candidateId];
    } else if (count === topVotes && count > 0) {
      leaders.push(candidateId);
    }
  }

  if (topVotes === 0 || leaders.length !== 1) {
    return {
      accusedPeerId: null,
      isTie: true,
      imposterCaught: false,
      tally,
    };
  }

  const accusedPeerId = leaders[0];
  return {
    accusedPeerId,
    isTie: false,
    imposterCaught: accusedPeerId === imposterPeerId,
    tally,
  };
}

/**
 * Evaluates the caught Imposter's last-guess twist.
 * Correct guess steals victory for the Imposter!
 */
export function evaluateImposterLastGuess(
  secretWord: string,
  guessWord: string,
): { guessedCorrectly: boolean; winner: ImposterWinnerSide } {
  const guessedCorrectly =
    normalizeWordGuess(secretWord) === normalizeWordGuess(guessWord);
  return {
    guessedCorrectly,
    winner: guessedCorrectly ? "imposter" : "crew",
  };
}
