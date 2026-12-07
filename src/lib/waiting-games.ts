export type TicTacToeMark = "X" | "O";
export type TicTacToeCell = TicTacToeMark | null;

const WINNING_LINES: ReadonlyArray<readonly [number, number, number]> = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

export interface TicTacToeResult {
  winner: TicTacToeMark;
  line: readonly [number, number, number];
}

/**
 * Returns the winning mark and 3-cell line for a Tic-Tac-Toe board, or null.
 */
export function checkTicTacToeWinner(
  board: ReadonlyArray<TicTacToeCell>,
): TicTacToeResult | null {
  for (const line of WINNING_LINES) {
    const [a, b, c] = line;
    const first = board[a];
    if (first && first === board[b] && first === board[c]) {
      return { winner: first, line };
    }
  }
  return null;
}

/**
 * Returns true when all 9 cells are filled and there is no winner.
 */
export function isTicTacToeDraw(board: ReadonlyArray<TicTacToeCell>): boolean {
  return board.every((cell) => cell !== null) && !checkTicTacToeWinner(board);
}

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
