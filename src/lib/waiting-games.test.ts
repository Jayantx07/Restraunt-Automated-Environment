import { describe, expect, it } from "vitest";
import {
  checkTicTacToeWinner,
  createMemoryDeck,
  isTicTacToeDraw,
  MEMORY_SYMBOLS,
  type TicTacToeCell,
} from "@/lib/waiting-games";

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
