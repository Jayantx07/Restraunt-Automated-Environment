import { Chess } from "chess.js";
import { describe, expect, it } from "vitest";
import {
  CHESS_CAMPAIGN_LEVELS,
  chooseChessAiMove,
  evaluateChessPosition,
  getBoardDisplaySquares,
  getCapturedPiecesSummary,
  getChessCampaignLevel,
  getKingInCheckSquare,
  isLightSquare,
} from "@/frontend/lib/chess-arena";

describe("Chess Arena logic, campaign levels & AI", () => {
  it("defines 6 progressive campaign levels with Boss Match at Level 6", () => {
    expect(CHESS_CAMPAIGN_LEVELS).toHaveLength(6);
    const boss = getChessCampaignLevel(6);
    expect(boss.isBoss).toBe(true);
    expect(boss.bossBadge).toBe("BOSS MATCH");
    expect(boss.depth).toBeGreaterThanOrEqual(3);
    expect(getChessCampaignLevel(99).level).toBe(6);
  });

  it("detects check square, captured material, and square colors/orientations", () => {
    // Fool's mate check position (White king in checkmate on e1)
    const mateFen = "rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3";
    const chess = new Chess(mateFen);
    expect(chess.isCheckmate()).toBe(true);
    expect(getKingInCheckSquare(chess)).toBe("e1");
    expect(evaluateChessPosition(chess, "w")).toBe(-100_000);
    expect(evaluateChessPosition(chess, "b")).toBe(100_000);

    // Position where Black is missing a Queen and White is missing a Knight
    const capFen = "rnb1kbnr/pppppppp/8/8/8/8/PPPPPPPP/R1BQKBNR w KQkq - 0 1";
    const cap = getCapturedPiecesSummary(capFen);
    expect(cap.capturedBlack).toContain("q");
    expect(cap.capturedWhite).toContain("n");
    expect(cap.materialDiffWhite).toBeGreaterThan(0);

    const whiteView = getBoardDisplaySquares("w");
    const blackView = getBoardDisplaySquares("b");
    expect(whiteView[0]).toBe("a8");
    expect(whiteView[63]).toBe("h1");
    expect(blackView[0]).toBe("h1");
    expect(blackView[63]).toBe("a8");

    expect(isLightSquare("a1")).toBe(false);
    expect(isLightSquare("h1")).toBe(true);
    expect(isLightSquare("a8")).toBe(true);
  });

  it("Boss AI and tactical AI find immediate mate-in-1 and free queen captures quickly", () => {
    // Black to move has mate in 1 with Qh4#
    const mateInOneFen =
      "rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2";
    const boss = getChessCampaignLevel(6);
    const t0 = Date.now();
    const mateMove = chooseChessAiMove(mateInOneFen, boss, () => 0.5);
    const elapsedMs = Date.now() - t0;

    expect(mateMove).not.toBeNull();
    expect(mateMove?.to).toBe("h4");
    expect(mateMove?.san).toContain("#");
    expect(elapsedMs).toBeLessThan(2000);

    // Level 4 captures undefended white queen on d5
    const hangingQueenFen =
      "rnbqkbnr/ppp1pppp/8/3Q4/8/8/PPPPPPPP/RNB1KBNR b KQkq - 0 1";
    const lvl4 = getChessCampaignLevel(4);
    const captureMove = chooseChessAiMove(hangingQueenFen, lvl4, () => 0.5);
    expect(captureMove).not.toBeNull();
    expect(captureMove?.to).toBe("d5");
    expect(captureMove?.captured).toBe("q");
  });

  it("Level 1 AI always returns a valid legal move from starting position", () => {
    const startFen = new Chess().fen();
    const mv = chooseChessAiMove(startFen, getChessCampaignLevel(1), () => 0.25);
    expect(mv).not.toBeNull();
    const probe = new Chess(startFen);
    expect(() =>
      probe.move({ from: mv!.from, to: mv!.to, promotion: mv!.promotion }),
    ).not.toThrow();
  });
});
