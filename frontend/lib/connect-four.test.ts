import { describe, expect, it } from "vitest";
import {
  C4_COLS,
  C4_ROWS,
  checkConnectFourWinner,
  chooseConnectFourAiMove,
  createConnectFourBoard,
  dropConnectFourDisc,
  getConnectFourLevel,
  isConnectFourDraw,
} from "@/frontend/lib/connect-four";

describe("Connect 4 Neon gravity, win detection, and Alpha-Beta AI", () => {
  it("drops discs to the lowest available row and rejects full or out-of-range columns", () => {
    let board = createConnectFourBoard();
    expect(board.length).toBe(C4_ROWS);
    expect(board[0].length).toBe(C4_COLS);

    for (let i = 0; i < C4_ROWS; i += 1) {
      const res = dropConnectFourDisc(board, 3, i % 2 === 0 ? "R" : "Y");
      expect(res).not.toBeNull();
      expect(res?.row).toBe(C4_ROWS - 1 - i);
      board = res!.board;
    }

    expect(dropConnectFourDisc(board, 3, "R")).toBeNull();
    expect(dropConnectFourDisc(board, -1, "R")).toBeNull();
    expect(dropConnectFourDisc(board, 7, "R")).toBeNull();
  });

  it("detects horizontal, vertical, and both diagonal 4-in-a-row wins", () => {
    // Horizontal
    let b = createConnectFourBoard();
    for (const c of [1, 2, 3, 4]) {
      b = dropConnectFourDisc(b, c, "R")!.board;
    }
    const hWin = checkConnectFourWinner(b);
    expect(hWin?.winner).toBe("R");
    expect(hWin?.line).toHaveLength(4);

    // Vertical
    b = createConnectFourBoard();
    for (let i = 0; i < 4; i += 1) {
      b = dropConnectFourDisc(b, 5, "Y")!.board;
    }
    expect(checkConnectFourWinner(b)?.winner).toBe("Y");

    // Diagonal /
    b = createConnectFourBoard();
    // Build stairs: (5,0)=R, (4,1)=R, (3,2)=R, (2,3)=R
    b = dropConnectFourDisc(b, 0, "R")!.board;
    b = dropConnectFourDisc(b, 1, "Y")!.board;
    b = dropConnectFourDisc(b, 1, "R")!.board;
    b = dropConnectFourDisc(b, 2, "Y")!.board;
    b = dropConnectFourDisc(b, 2, "Y")!.board;
    b = dropConnectFourDisc(b, 2, "R")!.board;
    b = dropConnectFourDisc(b, 3, "Y")!.board;
    b = dropConnectFourDisc(b, 3, "Y")!.board;
    b = dropConnectFourDisc(b, 3, "Y")!.board;
    b = dropConnectFourDisc(b, 3, "R")!.board;
    expect(checkConnectFourWinner(b)?.winner).toBe("R");
  });

  it("detects a full-board draw with no 4-in-a-row", () => {
    const pattern: Array<Array<"R" | "Y">> = [
      ["R", "R", "Y", "R", "R", "Y", "R"],
      ["Y", "Y", "R", "Y", "Y", "R", "Y"],
      ["R", "R", "Y", "R", "R", "Y", "R"],
      ["Y", "Y", "R", "Y", "Y", "R", "Y"],
      ["R", "R", "Y", "R", "R", "Y", "R"],
      ["Y", "Y", "R", "Y", "Y", "R", "Y"],
    ];
    // Fix column-wise: actually verify no winner in crafted draw board
    const board = pattern.map((row) => [...row]);
    expect(checkConnectFourWinner(board)).toBeNull();
    expect(isConnectFourDraw(board)).toBe(true);
  });

  it("AI takes immediate wins, blocks threats, and keeps Level 6 Boss fast", () => {
    // Immediate win
    let winBoard = createConnectFourBoard();
    for (const c of [0, 1, 2]) {
      winBoard = dropConnectFourDisc(winBoard, c, "Y")!.board;
    }
    const boss = getConnectFourLevel(6);
    expect(chooseConnectFourAiMove(winBoard, boss, "Y")).toBe(3);

    // Block opponent immediate win
    let blockBoard = createConnectFourBoard();
    for (const c of [2, 3, 4]) {
      blockBoard = dropConnectFourDisc(blockBoard, c, "R")!.board;
    }
    const move = chooseConnectFourAiMove(blockBoard, boss, "Y");
    expect([1, 5]).toContain(move);

    // Speed check on mid-game board at Level 6 Boss
    let mid = createConnectFourBoard();
    mid = dropConnectFourDisc(mid, 3, "R")!.board;
    mid = dropConnectFourDisc(mid, 3, "Y")!.board;
    mid = dropConnectFourDisc(mid, 2, "R")!.board;
    const start = Date.now();
    const bossMove = chooseConnectFourAiMove(mid, boss, "Y");
    const elapsed = Date.now() - start;
    expect(bossMove).not.toBeNull();
    expect(elapsed).toBeLessThan(120);
  });
});
