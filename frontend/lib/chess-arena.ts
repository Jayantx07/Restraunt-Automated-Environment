import {
  Chess,
  type Color,
  type Move,
  type PieceSymbol,
  type Square,
} from "chess.js";

export interface ChessCampaignLevel {
  level: number;
  name: string;
  subtitle: string;
  isBoss: boolean;
  bossBadge?: string;
  xpReward: number;
  depth: number;
  randomness: number;
  maxNodes: number;
  timeBudgetMs: number;
  aiColor: Color;
}

export const CHESS_CAMPAIGN_LEVELS: readonly ChessCampaignLevel[] = [
  {
    level: 1,
    name: "Chai Rookie",
    subtitle: "Relaxed opening moves · Great warm-up",
    isBoss: false,
    xpReward: 45,
    depth: 0,
    randomness: 90,
    maxNodes: 100,
    timeBudgetMs: 40,
    aiColor: "b",
  },
  {
    level: 2,
    name: "Tandoor Tactician",
    subtitle: "Spots free captures & quick checks",
    isBoss: false,
    xpReward: 65,
    depth: 1,
    randomness: 40,
    maxNodes: 200,
    timeBudgetMs: 60,
    aiColor: "b",
  },
  {
    level: 3,
    name: "Jaipur Knight",
    subtitle: "Fights for center control & forks",
    isBoss: false,
    xpReward: 85,
    depth: 1,
    randomness: 12,
    maxNodes: 250,
    timeBudgetMs: 80,
    aiColor: "b",
  },
  {
    level: 4,
    name: "Saffron Strategist",
    subtitle: "2-ply lookahead · Punishes blunders",
    isBoss: false,
    xpReward: 110,
    depth: 2,
    randomness: 6,
    maxNodes: 450,
    timeBudgetMs: 130,
    aiColor: "b",
  },
  {
    level: 5,
    name: "Royal Vizier",
    subtitle: "Sharp positional play · Endgame pressure",
    isBoss: false,
    xpReward: 140,
    depth: 2,
    randomness: 0,
    maxNodes: 700,
    timeBudgetMs: 180,
    aiColor: "b",
  },
  {
    level: 6,
    name: "Grandmaster Maharaja",
    subtitle: "3-ply alpha-beta boss · Plays Black or White",
    isBoss: true,
    bossBadge: "BOSS MATCH",
    xpReward: 220,
    depth: 3,
    randomness: 0,
    maxNodes: 1100,
    timeBudgetMs: 240,
    aiColor: "b",
  },
];

export function getChessCampaignLevel(level: number): ChessCampaignLevel {
  const clamped = Math.max(1, Math.min(CHESS_CAMPAIGN_LEVELS.length, level));
  return CHESS_CAMPAIGN_LEVELS[clamped - 1] ?? CHESS_CAMPAIGN_LEVELS[0];
}

export const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

// Piece-square bonus tables from White's perspective (rank 8 at index 0 -> rank 1 at index 7)
const PAWN_PST = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [50, 50, 50, 50, 50, 50, 50, 50],
  [10, 10, 20, 30, 30, 20, 10, 10],
  [5, 5, 10, 25, 25, 10, 5, 5],
  [0, 0, 0, 22, 22, 0, 0, 0],
  [5, -5, -10, 0, 0, -10, -5, 5],
  [5, 10, 10, -20, -20, 10, 10, 5],
  [0, 0, 0, 0, 0, 0, 0, 0],
];

const KNIGHT_PST = [
  [-50, -40, -30, -30, -30, -30, -40, -50],
  [-40, -20, 0, 0, 0, 0, -20, -40],
  [-30, 0, 10, 15, 15, 10, 0, -30],
  [-30, 5, 15, 20, 20, 15, 5, -30],
  [-30, 0, 15, 20, 20, 15, 0, -30],
  [-30, 5, 10, 15, 15, 10, 5, -30],
  [-40, -20, 0, 5, 5, 0, -20, -40],
  [-50, -40, -30, -30, -30, -30, -40, -50],
];

const BISHOP_PST = [
  [-20, -10, -10, -10, -10, -10, -10, -20],
  [-10, 0, 0, 0, 0, 0, 0, -10],
  [-10, 0, 8, 12, 12, 8, 0, -10],
  [-10, 5, 5, 12, 12, 5, 5, -10],
  [-10, 0, 10, 12, 12, 10, 0, -10],
  [-10, 10, 10, 10, 10, 10, 10, -10],
  [-10, 6, 0, 0, 0, 0, 6, -10],
  [-20, -10, -10, -10, -10, -10, -10, -20],
];

const ROOK_PST = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [5, 10, 10, 10, 10, 10, 10, 5],
  [-5, 0, 0, 0, 0, 0, 0, -5],
  [-5, 0, 0, 0, 0, 0, 0, -5],
  [-5, 0, 0, 0, 0, 0, 0, -5],
  [-5, 0, 0, 0, 0, 0, 0, -5],
  [-5, 0, 0, 0, 0, 0, 0, -5],
  [0, 0, 0, 6, 6, 0, 0, 0],
];

const QUEEN_PST = [
  [-20, -10, -10, -5, -5, -10, -10, -20],
  [-10, 0, 0, 0, 0, 0, 0, -10],
  [-10, 0, 5, 5, 5, 5, 0, -10],
  [-5, 0, 5, 5, 5, 5, 0, -5],
  [0, 0, 5, 5, 5, 5, 0, -5],
  [-10, 5, 5, 5, 5, 5, 0, -10],
  [-10, 0, 5, 0, 0, 0, 0, -10],
  [-20, -10, -10, -5, -5, -10, -10, -20],
];

const KING_PST = [
  [-30, -40, -40, -50, -50, -40, -40, -30],
  [-30, -40, -40, -50, -50, -40, -40, -30],
  [-30, -40, -40, -50, -50, -40, -40, -30],
  [-30, -40, -40, -50, -50, -40, -40, -30],
  [-20, -30, -30, -40, -40, -30, -30, -20],
  [-10, -20, -20, -20, -20, -20, -20, -10],
  [20, 20, 0, 0, 0, 0, 20, 20],
  [20, 30, 10, 0, 0, 10, 30, 20],
];

function getPstValue(
  type: PieceSymbol,
  color: Color,
  row: number,
  col: number,
): number {
  const r = color === "w" ? row : 7 - row;
  switch (type) {
    case "p":
      return PAWN_PST[r]?.[col] ?? 0;
    case "n":
      return KNIGHT_PST[r]?.[col] ?? 0;
    case "b":
      return BISHOP_PST[r]?.[col] ?? 0;
    case "r":
      return ROOK_PST[r]?.[col] ?? 0;
    case "q":
      return QUEEN_PST[r]?.[col] ?? 0;
    case "k":
      return KING_PST[r]?.[col] ?? 0;
  }
}

/**
 * Evaluates a board position in centipawns from `perspective` color's view.
 */
export function evaluateChessPosition(chess: Chess, perspective: Color): number {
  if (chess.isCheckmate()) {
    return chess.turn() === perspective ? -100_000 : 100_000;
  }
  if (chess.isDraw()) {
    return 0;
  }

  let whiteScore = 0;
  const board = chess.board();
  for (let row = 0; row < 8; row += 1) {
    for (let col = 0; col < 8; col += 1) {
      const piece = board[row]?.[col];
      if (!piece) continue;
      const val =
        PIECE_VALUES[piece.type] +
        getPstValue(piece.type, piece.color, row, col);
      if (piece.color === "w") {
        whiteScore += val;
      } else {
        whiteScore -= val;
      }
    }
  }

  if (chess.isCheck()) {
    whiteScore += chess.turn() === "w" ? -28 : 28;
  }

  return perspective === "w" ? whiteScore : -whiteScore;
}

function orderMoves(moves: Move[]): Move[] {
  return [...moves].sort((a, b) => {
    const scoreA = moveHeuristic(a);
    const scoreB = moveHeuristic(b);
    return scoreB - scoreA;
  });
}

function moveHeuristic(move: Move): number {
  let score = 0;
  if (move.promotion) {
    score += PIECE_VALUES[move.promotion];
  }
  if (move.captured) {
    score += 10 * PIECE_VALUES[move.captured] - PIECE_VALUES[move.piece];
  }
  if (move.san.includes("+")) {
    score += 45;
  }
  if (move.san.includes("#")) {
    score += 50_000;
  }
  if (
    move.to === "d4" ||
    move.to === "d5" ||
    move.to === "e4" ||
    move.to === "e5"
  ) {
    score += 18;
  }
  return score;
}

/**
 * Fast, iterative-deepening, time-budgeted alpha-beta search so mobile UI never freezes.
 */
export function chooseChessAiMove(
  fen: string,
  level: ChessCampaignLevel,
  rng: () => number = Math.random,
): Move | null {
  const chess = new Chess(fen);
  const legalMoves = orderMoves(chess.moves({ verbose: true }));
  if (legalMoves.length === 0) return null;

  // Immediate checkmate-in-1 shortcut
  const immediateMate = legalMoves.find((m) => m.san.includes("#"));
  if (immediateMate) return immediateMate;

  const aiColor = chess.turn();

  // Level 1: relaxed moves with mild capture bias
  if (level.depth === 0) {
    const captures = legalMoves.filter((m) => m.captured);
    if (captures.length > 0 && rng() < 0.45) {
      return captures[Math.floor(rng() * captures.length)] ?? legalMoves[0];
    }
    const pool = legalMoves.slice(0, Math.min(8, legalMoves.length));
    return pool[Math.floor(rng() * pool.length)] ?? legalMoves[0];
  }

  let nodesVisited = 0;
  const maxNodes = level.maxNodes;
  const deadline = Date.now() + level.timeBudgetMs;
  let timedOut = false;

  function negamax(
    depth: number,
    alpha: number,
    beta: number,
    ply: number,
  ): number {
    nodesVisited += 1;
    if (nodesVisited >= maxNodes || (nodesVisited % 16 === 0 && Date.now() >= deadline)) {
      timedOut = true;
      return evaluateChessPosition(chess, chess.turn());
    }
    if (chess.isCheckmate()) {
      return -100_000 + ply;
    }
    if (chess.isDraw()) {
      return 0;
    }
    if (depth <= 0) {
      return evaluateChessPosition(chess, chess.turn());
    }

    const moves = orderMoves(chess.moves({ verbose: true }));
    let best = -Infinity;

    for (const mv of moves) {
      chess.move(mv);
      const score = -negamax(depth - 1, -beta, -alpha, ply + 1);
      chess.undo();

      if (timedOut) return best > -Infinity ? best : score;
      if (score > best) best = score;
      if (score > alpha) alpha = score;
      if (alpha >= beta) break;
    }
    return best;
  }

  // Depth 1 pass across all root moves (fast full tactical scan)
  const scoredRootMoves: Array<{ move: Move; score: number }> = [];
  for (const mv of legalMoves) {
    chess.move(mv);
    const score = chess.isCheckmate()
      ? 100_000
      : evaluateChessPosition(chess, aiColor) +
        (level.randomness > 0 ? (rng() - 0.5) * level.randomness : 0);
    chess.undo();
    scoredRootMoves.push({ move: mv, score });
  }
  scoredRootMoves.sort((a, b) => b.score - a.score);

  let bestMove = scoredRootMoves[0]?.move ?? legalMoves[0];
  if (level.depth === 1) {
    return bestMove;
  }

  // Iterative deepening from depth 2..level.depth within strict time/node budget
  let orderedCandidates = scoredRootMoves.map((r) => r.move);
  for (let targetDepth = 2; targetDepth <= level.depth; targetDepth += 1) {
    if (Date.now() >= deadline || nodesVisited >= maxNodes) break;
    let passBestMove = orderedCandidates[0];
    let passBestScore = -Infinity;
    const passScores: Array<{ move: Move; score: number }> = [];

    for (const mv of orderedCandidates) {
      if (Date.now() >= deadline || nodesVisited >= maxNodes) {
        timedOut = true;
        break;
      }
      chess.move(mv);
      let score: number;
      if (chess.isCheckmate()) {
        score = 100_000;
      } else {
        score = -negamax(targetDepth - 1, -120_000, 120_000, 1);
      }
      chess.undo();

      if (timedOut) break;
      if (level.randomness > 0) {
        score += (rng() - 0.5) * level.randomness;
      }
      passScores.push({ move: mv, score });
      if (score > passBestScore) {
        passBestScore = score;
        passBestMove = mv;
      }
    }

    if (!timedOut && passScores.length > 0) {
      bestMove = passBestMove;
      passScores.sort((a, b) => b.score - a.score);
      orderedCandidates = passScores.map((p) => p.move);
    } else {
      break;
    }
  }

  return bestMove;
}

const STARTING_COUNTS: Record<Exclude<PieceSymbol, "k">, number> = {
  q: 1,
  r: 2,
  b: 2,
  n: 2,
  p: 8,
};

const CAPTURE_ORDER: readonly Exclude<PieceSymbol, "k">[] = [
  "q",
  "r",
  "b",
  "n",
  "p",
];

export interface CapturedSummary {
  /** White pieces captured by Black */
  capturedWhite: Exclude<PieceSymbol, "k">[];
  /** Black pieces captured by White */
  capturedBlack: Exclude<PieceSymbol, "k">[];
  /** Positive means White leads in material; negative means Black leads */
  materialDiffWhite: number;
}

export function getCapturedPiecesSummary(fen: string): CapturedSummary {
  const chess = new Chess(fen);
  const board = chess.board();
  const presentWhite: Record<Exclude<PieceSymbol, "k">, number> = {
    q: 0,
    r: 0,
    b: 0,
    n: 0,
    p: 0,
  };
  const presentBlack: Record<Exclude<PieceSymbol, "k">, number> = {
    q: 0,
    r: 0,
    b: 0,
    n: 0,
    p: 0,
  };

  let whiteMaterial = 0;
  let blackMaterial = 0;

  for (const row of board) {
    for (const cell of row) {
      if (!cell || cell.type === "k") continue;
      if (cell.color === "w") {
        presentWhite[cell.type] += 1;
        whiteMaterial += PIECE_VALUES[cell.type];
      } else {
        presentBlack[cell.type] += 1;
        blackMaterial += PIECE_VALUES[cell.type];
      }
    }
  }

  const capturedWhite: Exclude<PieceSymbol, "k">[] = [];
  const capturedBlack: Exclude<PieceSymbol, "k">[] = [];

  for (const sym of CAPTURE_ORDER) {
    const missingW = Math.max(0, STARTING_COUNTS[sym] - presentWhite[sym]);
    for (let i = 0; i < missingW; i += 1) capturedWhite.push(sym);

    const missingB = Math.max(0, STARTING_COUNTS[sym] - presentBlack[sym]);
    for (let i = 0; i < missingB; i += 1) capturedBlack.push(sym);
  }

  return {
    capturedWhite,
    capturedBlack,
    materialDiffWhite: Math.round((whiteMaterial - blackMaterial) / 100),
  };
}

export function getKingInCheckSquare(chess: Chess): Square | null {
  if (!chess.isCheck()) return null;
  const kingSquares = chess.findPiece({ type: "k", color: chess.turn() });
  return kingSquares[0] ?? null;
}

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;
const RANKS = ["8", "7", "6", "5", "4", "3", "2", "1"] as const;

export function getBoardDisplaySquares(orientation: Color): Square[] {
  const squares: Square[] = [];
  const ranks = orientation === "w" ? RANKS : [...RANKS].reverse();
  const files = orientation === "w" ? FILES : [...FILES].reverse();
  for (const rank of ranks) {
    for (const file of files) {
      squares.push(`${file}${rank}` as Square);
    }
  }
  return squares;
}

export function isLightSquare(square: Square): boolean {
  const fileIdx = FILES.indexOf(square[0] as (typeof FILES)[number]);
  const rankNum = Number(square[1]);
  return (fileIdx + rankNum) % 2 === 0;
}
