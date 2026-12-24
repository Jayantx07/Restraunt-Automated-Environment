export const C4_ROWS = 6;
export const C4_COLS = 7;

export type ConnectFourColor = "R" | "Y";
export type ConnectFourCell = ConnectFourColor | null;

export interface ConnectFourWinResult {
  winner: ConnectFourColor;
  line: Array<[number, number]>;
}

export interface ConnectFourCampaignLevel {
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
}

export const CENTER_FIRST_COLS: readonly number[] = [3, 2, 4, 1, 5, 0, 6];

export const CONNECT_FOUR_CAMPAIGN_LEVELS: readonly ConnectFourCampaignLevel[] = [
  {
    level: 1,
    name: "Chai Challenger",
    subtitle: "Casual drops · Warm-up match",
    isBoss: false,
    xpReward: 45,
    depth: 1,
    randomness: 55,
    maxNodes: 200,
    timeBudgetMs: 15,
  },
  {
    level: 2,
    name: "Samosa Striker",
    subtitle: "Blocks obvious 4-in-a-rows",
    isBoss: false,
    xpReward: 65,
    depth: 2,
    randomness: 22,
    maxNodes: 600,
    timeBudgetMs: 20,
  },
  {
    level: 3,
    name: "Neon Tactician",
    subtitle: "Builds double threats & center control",
    isBoss: false,
    xpReward: 90,
    depth: 3,
    randomness: 8,
    maxNodes: 1800,
    timeBudgetMs: 25,
  },
  {
    level: 4,
    name: "Tandoor Trapmaster",
    subtitle: "4-ply tactical lookahead",
    isBoss: false,
    xpReward: 115,
    depth: 4,
    randomness: 3,
    maxNodes: 4500,
    timeBudgetMs: 30,
  },
  {
    level: 5,
    name: "Cyber Strategist",
    subtitle: "5-ply sharp positional defense",
    isBoss: false,
    xpReward: 145,
    depth: 5,
    randomness: 0,
    maxNodes: 8500,
    timeBudgetMs: 35,
  },
  {
    level: 6,
    name: "Grand Neon Boss",
    subtitle: "6-ply Alpha-Beta Boss · Zero mercy",
    isBoss: true,
    bossBadge: "GRAND BOSS",
    xpReward: 230,
    depth: 6,
    randomness: 0,
    maxNodes: 12000,
    timeBudgetMs: 38,
  },
];

export function getConnectFourLevel(level: number): ConnectFourCampaignLevel {
  const clamped = Math.max(
    1,
    Math.min(CONNECT_FOUR_CAMPAIGN_LEVELS.length, level),
  );
  return CONNECT_FOUR_CAMPAIGN_LEVELS[clamped - 1];
}

export function createConnectFourBoard(): ConnectFourCell[][] {
  return Array.from({ length: C4_ROWS }, () =>
    Array.from({ length: C4_COLS }, () => null),
  );
}

export function getAvailableDropRow(
  board: ReadonlyArray<ReadonlyArray<ConnectFourCell>>,
  col: number,
): number {
  if (col < 0 || col >= C4_COLS) return -1;
  for (let r = C4_ROWS - 1; r >= 0; r -= 1) {
    if (board[r]?.[col] === null) return r;
  }
  return -1;
}

export function dropConnectFourDisc(
  board: ReadonlyArray<ReadonlyArray<ConnectFourCell>>,
  col: number,
  color: ConnectFourColor,
): { board: ConnectFourCell[][]; row: number; col: number } | null {
  const row = getAvailableDropRow(board, col);
  if (row === -1) return null;
  const next = board.map((r) => [...r]);
  next[row][col] = color;
  return { board: next, row, col };
}

const DIRECTIONS: ReadonlyArray<readonly [number, number]> = [
  [0, 1], // horizontal
  [1, 0], // vertical
  [1, 1], // diagonal down-right
  [1, -1], // diagonal down-left
];

export function checkConnectFourWinner(
  board: ReadonlyArray<ReadonlyArray<ConnectFourCell>>,
): ConnectFourWinResult | null {
  for (let r = 0; r < C4_ROWS; r += 1) {
    for (let c = 0; c < C4_COLS; c += 1) {
      const cell = board[r]?.[c];
      if (!cell) continue;
      for (const [dr, dc] of DIRECTIONS) {
        const endR = r + dr * 3;
        const endC = c + dc * 3;
        if (endR < 0 || endR >= C4_ROWS || endC < 0 || endC >= C4_COLS) {
          continue;
        }
        if (
          board[r + dr]?.[c + dc] === cell &&
          board[r + dr * 2]?.[c + dc * 2] === cell &&
          board[endR]?.[endC] === cell
        ) {
          return {
            winner: cell,
            line: [
              [r, c],
              [r + dr, c + dc],
              [r + dr * 2, c + dc * 2],
              [endR, endC],
            ],
          };
        }
      }
    }
  }
  return null;
}

export function isConnectFourDraw(
  board: ReadonlyArray<ReadonlyArray<ConnectFourCell>>,
): boolean {
  if (checkConnectFourWinner(board)) return false;
  for (let c = 0; c < C4_COLS; c += 1) {
    if (board[0]?.[c] === null) return false;
  }
  return true;
}

// ============================================================================
// Fast Flat-Array Alpha-Beta AI (Center-first ordering + <50ms time budget)
// ============================================================================

const WIN_SCORE = 100_000;

function checkFlatWin(grid: Int8Array, playerCode: number): boolean {
  // Horizontal
  for (let r = 0; r < C4_ROWS; r += 1) {
    const base = r * C4_COLS;
    for (let c = 0; c <= C4_COLS - 4; c += 1) {
      if (
        grid[base + c] === playerCode &&
        grid[base + c + 1] === playerCode &&
        grid[base + c + 2] === playerCode &&
        grid[base + c + 3] === playerCode
      ) {
        return true;
      }
    }
  }
  // Vertical
  for (let c = 0; c < C4_COLS; c += 1) {
    for (let r = 0; r <= C4_ROWS - 4; r += 1) {
      const idx = r * C4_COLS + c;
      if (
        grid[idx] === playerCode &&
        grid[idx + C4_COLS] === playerCode &&
        grid[idx + C4_COLS * 2] === playerCode &&
        grid[idx + C4_COLS * 3] === playerCode
      ) {
        return true;
      }
    }
  }
  // Diagonal \
  for (let r = 0; r <= C4_ROWS - 4; r += 1) {
    for (let c = 0; c <= C4_COLS - 4; c += 1) {
      const idx = r * C4_COLS + c;
      if (
        grid[idx] === playerCode &&
        grid[idx + C4_COLS + 1] === playerCode &&
        grid[idx + (C4_COLS + 1) * 2] === playerCode &&
        grid[idx + (C4_COLS + 1) * 3] === playerCode
      ) {
        return true;
      }
    }
  }
  // Diagonal /
  for (let r = 0; r <= C4_ROWS - 4; r += 1) {
    for (let c = 3; c < C4_COLS; c += 1) {
      const idx = r * C4_COLS + c;
      if (
        grid[idx] === playerCode &&
        grid[idx + C4_COLS - 1] === playerCode &&
        grid[idx + (C4_COLS - 1) * 2] === playerCode &&
        grid[idx + (C4_COLS - 1) * 3] === playerCode
      ) {
        return true;
      }
    }
  }
  return false;
}

function scoreWindow(
  a: number,
  b: number,
  c: number,
  d: number,
  aiCode: number,
  humanCode: number,
): number {
  let aiCount = 0;
  let humanCount = 0;
  let emptyCount = 0;

  for (const v of [a, b, c, d]) {
    if (v === aiCode) aiCount += 1;
    else if (v === humanCode) humanCount += 1;
    else emptyCount += 1;
  }

  if (aiCount === 4) return 5000;
  if (humanCount === 4) return -5000;
  if (aiCount === 3 && emptyCount === 1) return 45;
  if (aiCount === 2 && emptyCount === 2) return 8;
  if (humanCount === 3 && emptyCount === 1) return -56;
  if (humanCount === 2 && emptyCount === 2) return -9;
  return 0;
}

function evaluateFlatBoard(
  grid: Int8Array,
  aiCode: number,
  humanCode: number,
): number {
  let score = 0;

  // Center column preference
  for (let r = 0; r < C4_ROWS; r += 1) {
    const v = grid[r * C4_COLS + 3];
    if (v === aiCode) score += 5;
    else if (v === humanCode) score -= 5;
  }

  // Horizontal windows
  for (let r = 0; r < C4_ROWS; r += 1) {
    const base = r * C4_COLS;
    for (let c = 0; c <= C4_COLS - 4; c += 1) {
      score += scoreWindow(
        grid[base + c],
        grid[base + c + 1],
        grid[base + c + 2],
        grid[base + c + 3],
        aiCode,
        humanCode,
      );
    }
  }

  // Vertical windows
  for (let c = 0; c < C4_COLS; c += 1) {
    for (let r = 0; r <= C4_ROWS - 4; r += 1) {
      const idx = r * C4_COLS + c;
      score += scoreWindow(
        grid[idx],
        grid[idx + C4_COLS],
        grid[idx + C4_COLS * 2],
        grid[idx + C4_COLS * 3],
        aiCode,
        humanCode,
      );
    }
  }

  // Diagonal \ windows
  for (let r = 0; r <= C4_ROWS - 4; r += 1) {
    for (let c = 0; c <= C4_COLS - 4; c += 1) {
      const idx = r * C4_COLS + c;
      score += scoreWindow(
        grid[idx],
        grid[idx + C4_COLS + 1],
        grid[idx + (C4_COLS + 1) * 2],
        grid[idx + (C4_COLS + 1) * 3],
        aiCode,
        humanCode,
      );
    }
  }

  // Diagonal / windows
  for (let r = 0; r <= C4_ROWS - 4; r += 1) {
    for (let c = 3; c < C4_COLS; c += 1) {
      const idx = r * C4_COLS + c;
      score += scoreWindow(
        grid[idx],
        grid[idx + C4_COLS - 1],
        grid[idx + (C4_COLS - 1) * 2],
        grid[idx + (C4_COLS - 1) * 3],
        aiCode,
        humanCode,
      );
    }
  }

  return score;
}

export function chooseConnectFourAiMove(
  board: ReadonlyArray<ReadonlyArray<ConnectFourCell>>,
  levelConfig: ConnectFourCampaignLevel,
  aiColor: ConnectFourColor,
): number | null {
  const validCols: number[] = [];
  for (const col of CENTER_FIRST_COLS) {
    if (getAvailableDropRow(board, col) !== -1) {
      validCols.push(col);
    }
  }
  if (validCols.length === 0) return null;
  if (validCols.length === 1) return validCols[0];

  const aiCode = aiColor === "R" ? 1 : 2;
  const humanCode = aiColor === "R" ? 2 : 1;

  const grid = new Int8Array(C4_ROWS * C4_COLS);
  // nextFreeRow[col] = lowest empty row index (5..0) or -1 when full
  const nextFreeRow = new Int8Array(C4_COLS);
  nextFreeRow.fill(-1);

  for (let r = 0; r < C4_ROWS; r += 1) {
    for (let c = 0; c < C4_COLS; c += 1) {
      const cell = board[r]?.[c];
      grid[r * C4_COLS + c] = cell === "R" ? 1 : cell === "Y" ? 2 : 0;
      if (cell === null) {
        nextFreeRow[c] = r;
      }
    }
  }

  // Fast path 1: Immediate winning move
  for (const col of validCols) {
    const r = nextFreeRow[col];
    const idx = r * C4_COLS + col;
    grid[idx] = aiCode;
    const wins = checkFlatWin(grid, aiCode);
    grid[idx] = 0;
    if (wins) return col;
  }

  // Fast path 2: Must block opponent's immediate win (at Lv >= 2 or low randomness)
  if (levelConfig.level >= 2) {
    for (const col of validCols) {
      const r = nextFreeRow[col];
      const idx = r * C4_COLS + col;
      grid[idx] = humanCode;
      const oppWins = checkFlatWin(grid, humanCode);
      grid[idx] = 0;
      if (oppWins) return col;
    }
  }

  let nodes = 0;
  let aborted = false;
  const startedAt = Date.now();

  function negamax(
    depth: number,
    ply: number,
    alpha: number,
    beta: number,
    turnCode: number,
  ): number {
    nodes += 1;
    if (nodes >= levelConfig.maxNodes) {
      aborted = true;
      return evaluateFlatBoard(grid, aiCode, humanCode) * (turnCode === aiCode ? 1 : -1);
    }
    if ((nodes & 127) === 0 && Date.now() - startedAt >= levelConfig.timeBudgetMs) {
      aborted = true;
      return evaluateFlatBoard(grid, aiCode, humanCode) * (turnCode === aiCode ? 1 : -1);
    }

    const otherCode = turnCode === aiCode ? humanCode : aiCode;
    if (checkFlatWin(grid, otherCode)) {
      return -(WIN_SCORE - ply);
    }

    let anyValid = false;
    for (let i = 0; i < C4_COLS; i += 1) {
      if (nextFreeRow[i] >= 0) {
        anyValid = true;
        break;
      }
    }
    if (!anyValid) return 0;

    if (depth <= 0) {
      const raw = evaluateFlatBoard(grid, aiCode, humanCode);
      return turnCode === aiCode ? raw : -raw;
    }

    let best = -Infinity;
    for (const col of CENTER_FIRST_COLS) {
      const r = nextFreeRow[col];
      if (r < 0) continue;

      const idx = r * C4_COLS + col;
      grid[idx] = turnCode;
      nextFreeRow[col] = r - 1;

      const val = -negamax(depth - 1, ply + 1, -beta, -alpha, otherCode);

      nextFreeRow[col] = r;
      grid[idx] = 0;

      if (val > best) best = val;
      if (val > alpha) alpha = val;
      if (alpha >= beta || aborted) break;
    }
    return best;
  }

  const scored: Array<{ col: number; score: number }> = [];
  for (const col of validCols) {
    const r = nextFreeRow[col];
    const idx = r * C4_COLS + col;
    grid[idx] = aiCode;
    nextFreeRow[col] = r - 1;

    const val = -negamax(
      Math.max(0, levelConfig.depth - 1),
      1,
      -Infinity,
      Infinity,
      humanCode,
    );

    nextFreeRow[col] = r;
    grid[idx] = 0;

    const jitter =
      levelConfig.randomness > 0
        ? (Math.random() - 0.5) * 2 * levelConfig.randomness
        : 0;
    scored.push({ col, score: val + jitter });
    if (aborted) break;
  }

  scored.sort((a, b) => b.score - a.score);
  return scored[0]?.col ?? validCols[0];
}
