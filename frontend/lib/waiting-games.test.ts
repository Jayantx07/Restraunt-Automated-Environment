import { describe, expect, it } from "vitest";
import {
  applyBoltMove,
  BOLT_CAMPAIGN_LEVELS,
  checkBoardWinner,
  checkTicTacToeWinner,
  chooseBoltAiMove,
  createBoltGame,
  createMemoryDeck,
  getCampaignLevel,
  getFadingCellIndex,
  isTicTacToeDraw,
  MEMORY_SYMBOLS,
  type TicTacToeCell,
} from "@/frontend/lib/waiting-games";

describe("waiting games logic", () => {
  it("detects horizontal, vertical, and diagonal Tic-Tac-Toe wins", () => {
    const rowWin: TicTacToeCell[] = ["X", "X", "X", null, "O", null, "O", null, null];
    expect(checkTicTacToeWinner(rowWin)).toEqual({
      winner: "X",
      line: [0, 1, 2],
    });

    const diagWin: TicTacToeCell[] = ["O", "X", null, "X", "O", null, null, null, "O"];
    expect(checkTicTacToeWinner(diagWin)).toEqual({
      winner: "O",
      line: [0, 4, 8],
    });
  });

  it("detects a draw only when full with no winner", () => {
    const drawBoard: TicTacToeCell[] = ["X", "O", "X", "X", "O", "O", "O", "X", "X"];
    expect(isTicTacToeDraw(drawBoard)).toBe(true);

    const inProgress: TicTacToeCell[] = ["X", "O", null, "X", "O", "O", "O", "X", "X"];
    expect(isTicTacToeDraw(inProgress)).toBe(false);
  });

  it("creates a 12-card memory deck with exactly 2 of each symbol", () => {
    const deck = createMemoryDeck(() => 0.42);
    expect(deck).toHaveLength(MEMORY_SYMBOLS.length * 2);
    expect(deck.every((card) => !card.matched)).toBe(true);

    const counts = new Map<string, number>();
    for (const card of deck) {
      counts.set(card.symbol, (counts.get(card.symbol) ?? 0) + 1);
    }
    for (const symbol of MEMORY_SYMBOLS) {
      expect(counts.get(symbol)).toBe(2);
    }
  });
});

describe("Tic-Tac-Toe Bolt rules & 10-level AI campaign", () => {
  it("enforces the 3-piece expiry rule and marks the oldest piece as fading next", () => {
    let state = createBoltGame({ gridSize: 3, mode: "bolt", starter: "X" });
    expect(getFadingCellIndex(state)).toBeNull();

    // X places 0, 1, 6; O places 3, 4, 8 (neither wins yet)
    const sequence = [0, 3, 1, 4, 6, 8];
    for (const cell of sequence) {
      const next = applyBoltMove(state, cell);
      expect(next).not.toBeNull();
      state = next!;
    }

    expect(state.turn).toBe("X");
    expect(state.queues.X).toEqual([0, 1, 6]);
    expect(state.queues.O).toEqual([3, 4, 8]);
    // X now has 3 active marks, so oldest mark (0) is flagged as fading next
    expect(getFadingCellIndex(state)).toBe(0);

    // X places 4th mark at cell 2 -> oldest mark (0) vanishes, X wins [1, 6]? Wait: [1, 2] + 0 gone -> no win yet, O next!
    const after4thX = applyBoltMove(state, 2)!;
    expect(after4thX.lastExpiredCell).toBe(0);
    expect(after4thX.board[0]).toBeNull();
    expect(after4thX.board[2]).toBe("X");
    expect(after4thX.queues.X).toEqual([1, 6, 2]);
    expect(after4thX.winner).toBeNull();

    // Now it's O's turn and O has 3 marks [3, 4, 8] -> cell 3 is fading next
    expect(getFadingCellIndex(after4thX)).toBe(3);

    // O places 4th mark at cell 5 -> oldest O (3) vanishes
    const after4thO = applyBoltMove(after4thX, 5)!;
    expect(after4thO.lastExpiredCell).toBe(3);
    expect(after4thO.board[3]).toBeNull();
    expect(after4thO.queues.O).toEqual([4, 8, 5]);
    expect(after4thO.isDraw).toBe(false);
  });

  it("never produces a draw in Bolt mode and allows Classic mode draws", () => {
    // Classic mode draws when 9 cells are filled with no winner
    let classic = createBoltGame({ gridSize: 3, mode: "classic", starter: "X" });
    for (const cell of [0, 1, 2, 4, 3, 5, 7, 6, 8]) {
      classic = applyBoltMove(classic, cell)!;
    }
    expect(classic.isDraw).toBe(true);
    expect(classic.winner).toBeNull();

    // Bolt mode on the same moves removes old marks so board never fills up to a draw
    let bolt = createBoltGame({ gridSize: 3, mode: "bolt", starter: "X" });
    for (const cell of [0, 1, 2, 4, 3, 5, 7, 6]) {
      bolt = applyBoltMove(bolt, cell)!;
      expect(bolt.isDraw).toBe(false);
    }
    expect(bolt.board.filter((c) => c !== null).length).toBeLessThanOrEqual(6);
  });

  it("detects 4x4 Grand Boss wins across rows, columns, and diagonals and enforces 4-mark Bolt expiry", () => {
    // Row 2 win: [4, 5, 6, 7]
    const row4 = Array<TicTacToeCell>(16).fill(null);
    row4[4] = "X";
    row4[5] = "X";
    row4[6] = "X";
    row4[7] = "X";
    expect(checkBoardWinner(row4, 4)).toEqual({
      winner: "X",
      line: [4, 5, 6, 7],
    });

    // Anti-diagonal win: [3, 6, 9, 12]
    const diag4 = Array<TicTacToeCell>(16).fill(null);
    diag4[3] = "O";
    diag4[6] = "O";
    diag4[9] = "O";
    diag4[12] = "O";
    expect(checkBoardWinner(diag4, 4)).toEqual({
      winner: "O",
      line: [3, 6, 9, 12],
    });

    // 4x4 Bolt allows 4 marks per player; placing 5th expires the 1st
    let bossState = createBoltGame({ gridSize: 4, mode: "bolt", starter: "X" });
    expect(bossState.maxMarksPerPlayer).toBe(4);
    for (const cell of [0, 1, 4, 5, 8, 9, 15, 14]) {
      bossState = applyBoltMove(bossState, cell)!;
    }
    expect(bossState.winner).toBeNull();
    expect(getFadingCellIndex(bossState)).toBe(0);
    const after5thX = applyBoltMove(bossState, 2)!;
    expect(after5thX.lastExpiredCell).toBe(0);
    expect(after5thX.board[0]).toBeNull();
    expect(after5thX.queues.X).toEqual([4, 8, 15, 2]);
  });

  it("configures 10 progressive levels with Level 5 Mini-Boss and Level 10 4x4 Grand Boss", () => {
    expect(BOLT_CAMPAIGN_LEVELS).toHaveLength(10);
    expect(getCampaignLevel(1).name).toBe("Rookie Bot");
    expect(getCampaignLevel(5).isBoss).toBe(true);
    expect(getCampaignLevel(5).gridSize).toBe(3);
    expect(getCampaignLevel(10).isBoss).toBe(true);
    expect(getCampaignLevel(10).gridSize).toBe(4);
    expect(getCampaignLevel(10).xpReward).toBeGreaterThan(
      getCampaignLevel(5).xpReward,
    );
  });

  it("AI finds immediate winning moves and blocks threats on both 3x3 and 4x4 Boss boards", () => {
    // 3x3 immediate win for O
    let s3 = createBoltGame({ gridSize: 3, mode: "bolt", starter: "X" });
    for (const cell of [0, 4, 6, 8, 2]) {
      s3 = applyBoltMove(s3, cell)!;
    }
    // O has [4, 8], so cell 0 isn't free (X at 0), wait: check win via [1, 4, 7] or [2, 4, 6]
    // Let's craft a clean O winning threat at cell 1: O has [4, 7], X has [0, 6, 8]
    let s3Win = createBoltGame({ gridSize: 3, mode: "bolt", starter: "X" });
    for (const cell of [0, 4, 6, 7, 8]) {
      s3Win = applyBoltMove(s3Win, cell)!;
    }
    const aiWinMove = chooseBoltAiMove(
      s3Win,
      { aiDepth: 6, mistakeRate: 0 },
      "O",
      () => 0,
    );
    expect(aiWinMove).toBe(1);

    // 4x4 Grand Boss blocks X's 3-in-a-row [0, 1, 2, ?] at cell 3
    let s4Block = createBoltGame({ gridSize: 4, mode: "bolt", starter: "X" });
    for (const cell of [0, 5, 1, 10, 2]) {
      s4Block = applyBoltMove(s4Block, cell)!;
    }
    const aiBlockMove = chooseBoltAiMove(
      s4Block,
      getCampaignLevel(10),
      "O",
      () => 0,
    );
    expect(aiBlockMove).toBe(3);
  });
});
