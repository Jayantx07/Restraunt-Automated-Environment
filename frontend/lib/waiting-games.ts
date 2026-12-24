export type TicTacToeMark = "X" | "O";
export type TicTacToeCell = TicTacToeMark | null;
export type BoltGameMode = "bolt" | "classic";

const WINNING_LINES_3X3: ReadonlyArray<readonly number[]> = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

const WINNING_LINES_4X4: ReadonlyArray<readonly number[]> = [
  // Rows
  [0, 1, 2, 3],
  [4, 5, 6, 7],
  [8, 9, 10, 11],
  [12, 13, 14, 15],
  // Columns
  [0, 4, 8, 12],
  [1, 5, 9, 13],
  [2, 6, 10, 14],
  [3, 7, 11, 15],
  // Diagonals
  [0, 5, 10, 15],
  [3, 6, 9, 12],
];

export interface TicTacToeResult {
  winner: TicTacToeMark;
  line: readonly number[];
}

export function getWinningLines(
  gridSize: 3 | 4 = 3,
): ReadonlyArray<readonly number[]> {
  return gridSize === 4 ? WINNING_LINES_4X4 : WINNING_LINES_3X3;
}

/**
 * Checks 3x3 (or 4x4) win condition and returns winner + winning indices, or null.
 */
export function checkBoardWinner(
  board: ReadonlyArray<TicTacToeCell>,
  gridSize: 3 | 4 = board.length === 16 ? 4 : 3,
): TicTacToeResult | null {
  const lines = getWinningLines(gridSize);
  for (const line of lines) {
    const first = board[line[0]];
    if (!first) continue;
    let allMatch = true;
    for (let i = 1; i < line.length; i += 1) {
      if (board[line[i]] !== first) {
        allMatch = false;
        break;
      }
    }
    if (allMatch) {
      return { winner: first, line };
    }
  }
  return null;
}

/**
 * Backward-compatible 3x3 helper returning the winning mark and 3-cell line.
 */
export function checkTicTacToeWinner(
  board: ReadonlyArray<TicTacToeCell>,
): { winner: TicTacToeMark; line: readonly [number, number, number] } | null {
  const res = checkBoardWinner(board, 3);
  if (!res || res.line.length !== 3) return null;
  return {
    winner: res.winner,
    line: [res.line[0], res.line[1], res.line[2]],
  };
}

/**
 * Returns true when all cells are filled and there is no winner (classic mode).
 */
export function isTicTacToeDraw(board: ReadonlyArray<TicTacToeCell>): boolean {
  const gridSize: 3 | 4 = board.length === 16 ? 4 : 3;
  return board.every((cell) => cell !== null) && !checkBoardWinner(board, gridSize);
}

// ============================================================================
// Tic-Tac-Toe Bolt Engine (3-mark FIFO expiry on 3x3, 4-mark on 4x4 Boss)
// ============================================================================

export interface BoltGameState {
  gridSize: 3 | 4;
  mode: BoltGameMode;
  maxMarksPerPlayer: number;
  board: TicTacToeCell[];
  queues: {
    X: number[];
    O: number[];
  };
  turn: TicTacToeMark;
  winner: TicTacToeMark | null;
  winningLine: readonly number[] | null;
  isDraw: boolean;
  moveCount: number;
  lastPlacedCell: number | null;
  lastExpiredCell: number | null;
}

export function createBoltGame(options?: {
  gridSize?: 3 | 4;
  mode?: BoltGameMode;
  starter?: TicTacToeMark;
}): BoltGameState {
  const gridSize = options?.gridSize ?? 3;
  const mode = options?.mode ?? "bolt";
  const starter = options?.starter ?? "X";
  const cellCount = gridSize * gridSize;

  return {
    gridSize,
    mode,
    maxMarksPerPlayer:
      mode === "classic" ? cellCount : gridSize === 4 ? 4 : 3,
    board: Array<TicTacToeCell>(cellCount).fill(null),
    queues: { X: [], O: [] },
    turn: starter,
    winner: null,
    winningLine: null,
    isDraw: false,
    moveCount: 0,
    lastPlacedCell: null,
    lastExpiredCell: null,
  };
}

/**
 * Returns the cell index of the active player's oldest mark that will fade/vanish
 * immediately upon placing their next mark in Bolt mode, or null otherwise.
 */
export function getFadingCellIndex(state: BoltGameState): number | null {
  if (state.mode !== "bolt" || state.winner || state.isDraw) {
    return null;
  }
  const activeQueue = state.queues[state.turn];
  if (activeQueue.length >= state.maxMarksPerPlayer) {
    return activeQueue[0] ?? null;
  }
  return null;
}

/**
 * Applies a move in either Bolt (FIFO max-marks expiry) or Classic mode.
 * Returns null if the cell is occupied, out of range, or the game is already over.
 */
export function applyBoltMove(
  state: BoltGameState,
  cellIndex: number,
): BoltGameState | null {
  if (state.winner || state.isDraw) return null;
  if (cellIndex < 0 || cellIndex >= state.board.length) return null;
  if (state.board[cellIndex] !== null) return null;

  const nextBoard = [...state.board];
  const nextQueues = {
    X: [...state.queues.X],
    O: [...state.queues.O],
  };

  const activeQueue = nextQueues[state.turn];
  let expiredCell: number | null = null;

  if (
    state.mode === "bolt" &&
    activeQueue.length >= state.maxMarksPerPlayer
  ) {
    const oldest = activeQueue.shift();
    if (typeof oldest === "number") {
      nextBoard[oldest] = null;
      expiredCell = oldest;
    }
  }

  nextBoard[cellIndex] = state.turn;
  activeQueue.push(cellIndex);

  const win = checkBoardWinner(nextBoard, state.gridSize);
  const draw =
    !win &&
    state.mode === "classic" &&
    nextBoard.every((cell) => cell !== null);

  const nextTurn: TicTacToeMark =
    win || draw ? state.turn : state.turn === "X" ? "O" : "X";

  return {
    ...state,
    board: nextBoard,
    queues: nextQueues,
    turn: nextTurn,
    winner: win ? win.winner : null,
    winningLine: win ? win.line : null,
    isDraw: draw,
    moveCount: state.moveCount + 1,
    lastPlacedCell: cellIndex,
    lastExpiredCell: expiredCell,
  };
}

// ============================================================================
// 10-Level Solo Campaign & Smart Alpha-Beta AI (with Mini-Boss & 4x4 Grand Boss)
// ============================================================================

export interface BoltCampaignLevel {
  level: number;
  name: string;
  subtitle: string;
  gridSize: 3 | 4;
  isBoss: boolean;
  bossBadge: string | null;
  aiDepth: number;
  mistakeRate: number;
  aiStarts: boolean;
  xpReward: number;
}

export const BOLT_CAMPAIGN_LEVELS: ReadonlyArray<BoltCampaignLevel> = [
  {
    level: 1,
    name: "Rookie Bot",
    subtitle: "Warm up with 3-mark Bolt rules",
    gridSize: 3,
    isBoss: false,
    bossBadge: null,
    aiDepth: 1,
    mistakeRate: 0.45,
    aiStarts: false,
    xpReward: 30,
  },
  {
    level: 2,
    name: "Chai Challenger",
    subtitle: "Spots open lines & easy forks",
    gridSize: 3,
    isBoss: false,
    bossBadge: null,
    aiDepth: 2,
    mistakeRate: 0.3,
    aiStarts: false,
    xpReward: 40,
  },
  {
    level: 3,
    name: "Spice Seeker",
    subtitle: "Watches your fading 3rd mark",
    gridSize: 3,
    isBoss: false,
    bossBadge: null,
    aiDepth: 3,
    mistakeRate: 0.18,
    aiStarts: false,
    xpReward: 55,
  },
  {
    level: 4,
    name: "Tandoor Striker",
    subtitle: "Sharp defensive blocks",
    gridSize: 3,
    isBoss: false,
    bossBadge: null,
    aiDepth: 4,
    mistakeRate: 0.08,
    aiStarts: false,
    xpReward: 70,
  },
  {
    level: 5,
    name: "Tactician Warden",
    subtitle: "Mini-Boss · Deep Bolt lookahead",
    gridSize: 3,
    isBoss: true,
    bossBadge: "MINI-BOSS",
    aiDepth: 6,
    mistakeRate: 0,
    aiStarts: false,
    xpReward: 120,
  },
  {
    level: 6,
    name: "Pulse Striker",
    subtitle: "Opens first with center pressure",
    gridSize: 3,
    isBoss: false,
    bossBadge: null,
    aiDepth: 6,
    mistakeRate: 0.06,
    aiStarts: true,
    xpReward: 95,
  },
  {
    level: 7,
    name: "Saffron Oracle",
    subtitle: "Exploits expiring corners",
    gridSize: 3,
    isBoss: false,
    bossBadge: null,
    aiDepth: 7,
    mistakeRate: 0.03,
    aiStarts: false,
    xpReward: 115,
  },
  {
    level: 8,
    name: "Vortex Architect",
    subtitle: "Relentless dual-threat setups",
    gridSize: 3,
    isBoss: false,
    bossBadge: null,
    aiDepth: 8,
    mistakeRate: 0,
    aiStarts: true,
    xpReward: 140,
  },
  {
    level: 9,
    name: "Obsidian Master",
    subtitle: "Near-perfect 3×3 Bolt solver",
    gridSize: 3,
    isBoss: false,
    bossBadge: null,
    aiDepth: 9,
    mistakeRate: 0,
    aiStarts: false,
    xpReward: 170,
  },
  {
    level: 10,
    name: "Emperor Matrix",
    subtitle: "Grand Boss · 4×4 Arena (4-in-a-row)",
    gridSize: 4,
    isBoss: true,
    bossBadge: "GRAND BOSS",
    aiDepth: 4,
    mistakeRate: 0,
    aiStarts: false,
    xpReward: 250,
  },
];

export function getCampaignLevel(levelNum: number): BoltCampaignLevel {
  const clamped = Math.max(1, Math.min(10, Math.floor(levelNum)));
  return BOLT_CAMPAIGN_LEVELS[clamped - 1] ?? BOLT_CAMPAIGN_LEVELS[0];
}

function getPreferredCellOrder(gridSize: 3 | 4): number[] {
  return gridSize === 4
    ? [5, 6, 9, 10, 0, 3, 12, 15, 1, 2, 4, 7, 8, 11, 13, 14]
    : [4, 0, 2, 6, 8, 1, 3, 5, 7];
}

function evaluateBoardHeuristic(
  state: BoltGameState,
  aiMark: TicTacToeMark,
): number {
  const humanMark: TicTacToeMark = aiMark === "X" ? "O" : "X";
  if (state.winner === aiMark) return 10_000;
  if (state.winner === humanMark) return -10_000;

  let score = 0;
  const lines = getWinningLines(state.gridSize);

  for (const line of lines) {
    let aiCount = 0;
    let humanCount = 0;
    for (const idx of line) {
      if (state.board[idx] === aiMark) aiCount += 1;
      else if (state.board[idx] === humanMark) humanCount += 1;
    }

    if (aiCount > 0 && humanCount === 0) {
      score += aiCount === 3 ? 120 : aiCount === 2 ? 22 : 4;
    } else if (humanCount > 0 && aiCount === 0) {
      score -= humanCount === 3 ? 140 : humanCount === 2 ? 25 : 4;
    }
  }

  // Slight center preference
  const centers = state.gridSize === 4 ? [5, 6, 9, 10] : [4];
  for (const c of centers) {
    if (state.board[c] === aiMark) score += 6;
    else if (state.board[c] === humanMark) score -= 6;
  }

  return score;
}

function alphaBetaBolt(
  state: BoltGameState,
  depth: number,
  alpha: number,
  beta: number,
  maximizing: boolean,
  aiMark: TicTacToeMark,
  budget: { nodes: number; maxNodes: number },
): number {
  budget.nodes += 1;
  const humanMark: TicTacToeMark = aiMark === "X" ? "O" : "X";

  if (state.winner === aiMark) return 10_000 + depth * 50;
  if (state.winner === humanMark) return -10_000 - depth * 50;
  if (state.isDraw) return 0;
  if (depth <= 0 || budget.nodes >= budget.maxNodes) {
    return evaluateBoardHeuristic(state, aiMark);
  }

  const order = getPreferredCellOrder(state.gridSize);
  const emptyCells = order.filter((idx) => state.board[idx] === null);
  if (emptyCells.length === 0) return 0;

  if (maximizing) {
    let best = -Infinity;
    for (const cell of emptyCells) {
      const next = applyBoltMove(state, cell);
      if (!next) continue;
      const val = alphaBetaBolt(
        next,
        depth - 1,
        alpha,
        beta,
        false,
        aiMark,
        budget,
      );
      if (val > best) best = val;
      if (best > alpha) alpha = best;
      if (beta <= alpha || budget.nodes >= budget.maxNodes) break;
    }
    return best;
  }

  let best = Infinity;
  for (const cell of emptyCells) {
    const next = applyBoltMove(state, cell);
    if (!next) continue;
    const val = alphaBetaBolt(
      next,
      depth - 1,
      alpha,
      beta,
      true,
      aiMark,
      budget,
    );
    if (val < best) best = val;
    if (best < beta) beta = best;
    if (beta <= alpha || budget.nodes >= budget.maxNodes) break;
  }
  return best;
}

/**
 * Selects the AI's next move for a given Bolt/Classic game state & campaign level.
 * Always prioritizes immediate winning moves when mistakeRate is low, and uses
 * alpha-beta minimax for tactical & Boss battles (including 4x4 Grand Boss).
 */
export function chooseBoltAiMove(
  state: BoltGameState,
  levelConfig: Pick<BoltCampaignLevel, "aiDepth" | "mistakeRate">,
  aiMark: TicTacToeMark = state.turn,
  randomFn: () => number = Math.random,
): number | null {
  if (state.winner || state.isDraw || state.turn !== aiMark) return null;

  const order = getPreferredCellOrder(state.gridSize);
  const emptyCells = order.filter((idx) => state.board[idx] === null);
  if (emptyCells.length === 0) return null;

  // 1. Always take an immediate winning move if available (except on high-mistake Level 1 sometimes)
  for (const cell of emptyCells) {
    const next = applyBoltMove(state, cell);
    if (next?.winner === aiMark) {
      if (levelConfig.mistakeRate >= 0.4 && randomFn() < 0.35) {
        break;
      }
      return cell;
    }
  }

  // 2. Deliberate rookie imperfection on lower campaign levels
  if (levelConfig.mistakeRate > 0 && randomFn() < levelConfig.mistakeRate) {
    const pick = Math.floor(randomFn() * emptyCells.length);
    return emptyCells[pick] ?? emptyCells[0];
  }

  // 3. Alpha-Beta Minimax evaluation
  let bestScore = -Infinity;
  let bestMoves: number[] = [];
  const budget = {
    nodes: 0,
    maxNodes: state.gridSize === 4 ? 7500 : 12000,
  };

  for (const cell of emptyCells) {
    const next = applyBoltMove(state, cell);
    if (!next) continue;
    const score = alphaBetaBolt(
      next,
      Math.max(0, levelConfig.aiDepth - 1),
      -Infinity,
      Infinity,
      false,
      aiMark,
      budget,
    );
    if (score > bestScore) {
      bestScore = score;
      bestMoves = [cell];
    } else if (score === bestScore) {
      bestMoves.push(cell);
    }
  }

  if (bestMoves.length === 0) return emptyCells[0];
  const tieIdx = Math.floor(randomFn() * bestMoves.length);
  return bestMoves[tieIdx] ?? bestMoves[0];
}

// ============================================================================
// Spice Memory Match (kept for secondary classic slot)
// ============================================================================

export const MEMORY_SYMBOLS = ["🫓", "🍛", "🍚", "🥭", "🥟", "🍵"] as const;

export interface MemoryCard {
  id: number;
  symbol: string;
  matched: boolean;
}

/**
 * Creates a shuffled 12-card (6-pair) deck for the table memory match game.
 */
export function createMemoryDeck(
  randomFn: () => number = Math.random,
): MemoryCard[] {
  const doubled = [...MEMORY_SYMBOLS, ...MEMORY_SYMBOLS];
  for (let i = doubled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(randomFn() * (i + 1));
    const tmp = doubled[i];
    doubled[i] = doubled[j];
    doubled[j] = tmp;
  }
  return doubled.map((symbol, idx) => ({
    id: idx,
    symbol,
    matched: false,
  }));
}
