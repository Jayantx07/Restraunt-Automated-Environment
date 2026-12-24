import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("Guest OfflineBanner & Rating screen checks (Items 9 & 10)", () => {
  it("renders OfflineBanner on both the main guest view and the paid rating screen (Item 9)", () => {
    const guestApp = fs.readFileSync(
      path.join(process.cwd(), "frontend/components/guest/GuestApp.tsx"),
      "utf8",
    );
    const matches = guestApp.match(/<OfflineBanner\s+variant="guest"\s*\/>/g) ?? [];
    expect(matches.length).toBeGreaterThanOrEqual(2);

    const offlineBanner = fs.readFileSync(
      path.join(process.cwd(), "frontend/components/OfflineBanner.tsx"),
      "utf8",
    );
    expect(offlineBanner).toContain("You are offline.");
  });

  it("shows the Google review link to every guest regardless of star rating and without rewards (Item 10)", () => {
    const guestApp = fs.readFileSync(
      path.join(process.cwd(), "frontend/components/guest/GuestApp.tsx"),
      "utf8",
    );
    const paidIdx = guestApp.indexOf('if (tableState === "paid")');
    expect(paidIdx).toBeGreaterThan(-1);
    const paidSection = guestApp.slice(paidIdx, paidIdx + 4500);

    expect(paidSection).toContain("data.settings.google_review_url");
    expect(paidSection).toContain("dict.googleReviewCta");
    const paidSectionNoComments = paidSection
      .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
      .replace(/\/\/.*$/gm, "");
    // Must not gate the Google review link on star threshold or ratingSubmitted
    expect(paidSectionNoComments).not.toMatch(
      /stars\s*>=?\s*[345][\s\S]*google_review_url/,
    );
    expect(paidSectionNoComments.toLowerCase()).not.toContain("reward");
    expect(paidSectionNoComments.toLowerCase()).not.toContain("coupon");
  });

  it("gates cooking animation strictly to in_kitchen while keeping Games Arcade available until paid/empty", () => {
    const guestApp = fs.readFileSync(
      path.join(process.cwd(), "frontend/components/guest/GuestApp.tsx"),
      "utf8",
    );
    expect(guestApp).toContain('data.guestStatus === "in_kitchen"');
    expect(guestApp).toContain("canGuestAccessArcade(tableState)");
    expect(guestApp).toContain("data.settings.kitchen_queue_eta_enabled");
    expect(guestApp).toContain("order-ready-banner");
    expect(guestApp).toContain("rounded-[25px]");
    expect(guestApp).toContain("bg-emerald-600 text-white");
    expect(guestApp).toContain("dict.okButton");
    expect(guestApp).toContain("next/dynamic");
    expect(guestApp).toContain("ssr: false");

    // Paid screen returns before rendering Arcade triggers or modal
    const paidIdx = guestApp.indexOf('if (tableState === "paid")');
    const arcadeTriggerIdx = guestApp.indexOf("arcade-header-button");
    expect(paidIdx).toBeGreaterThan(-1);
    expect(arcadeTriggerIdx).toBeGreaterThan(paidIdx);

    const channelHook = fs.readFileSync(
      path.join(
        process.cwd(),
        "frontend/components/guest/arcade/useTableArcadeChannel.ts",
      ),
      "utf8",
    );
    expect(channelHook).toContain("`game:session:${sessionId}`");
    expect(channelHook).toContain("supabase.removeChannel(channel)");

    const accountModal = fs.readFileSync(
      path.join(
        process.cwd(),
        "frontend/components/guest/arcade/GamerAccountModal.tsx",
      ),
      "utf8",
    );
    expect(accountModal).toContain("Ordering food never requires an account");
    expect(accountModal).toContain("never tied to food");
  });

  it("individually lazy-loads Phase 2 & Phase 3 games with ssr:false and preserves mobile touch & cleanup safeguards", () => {
    const arcadeModal = fs.readFileSync(
      path.join(
        process.cwd(),
        "frontend/components/guest/arcade/GamesArcadeModal.tsx",
      ),
      "utf8",
    );
    expect(arcadeModal).toContain('import("@/frontend/components/guest/arcade/ChickenJumpGame")');
    expect(arcadeModal).toContain('import("@/frontend/components/guest/arcade/ColorMazeGame")');
    expect(arcadeModal).toContain('import("@/frontend/components/guest/arcade/ChessArenaGame")');
    expect(arcadeModal).toContain('import("@/frontend/components/guest/arcade/ImposterSpyGame")');
    expect(arcadeModal).toContain('import("@/frontend/components/guest/arcade/DrawGuessGame")');
    expect(arcadeModal).toContain('import("@/frontend/components/guest/arcade/CafeMergeGame")');
    expect(arcadeModal).toContain('import("@/frontend/components/guest/arcade/ConnectFourGame")');
    expect(arcadeModal).toContain('import("@/frontend/components/guest/arcade/NeonStackGame")');
    expect(arcadeModal).toContain("GameOptionsModal");
    expect(arcadeModal).not.toContain("matter-js");
    expect((arcadeModal.match(/ssr:\s*false/g) ?? []).length).toBeGreaterThanOrEqual(10);

    const chickenGame = fs.readFileSync(
      path.join(
        process.cwd(),
        "frontend/components/guest/arcade/ChickenJumpGame.tsx",
      ),
      "utf8",
    );
    expect(chickenGame).toContain("touch-none");
    expect(chickenGame).toContain("cancelAnimationFrame");

    const colorMazeGame = fs.readFileSync(
      path.join(
        process.cwd(),
        "frontend/components/guest/arcade/ColorMazeGame.tsx",
      ),
      "utf8",
    );
    expect(colorMazeGame).toContain("touch-none");
    expect(colorMazeGame).toContain("cancelAnimationFrame");

    const guestApp = fs.readFileSync(
      path.join(process.cwd(), "frontend/components/guest/GuestApp.tsx"),
      "utf8",
    );
    expect(guestApp).not.toContain("matter-js");

    const cafeMergeLib = fs.readFileSync(
      path.join(process.cwd(), "frontend/lib/cafe-merge.ts"),
      "utf8",
    );
    expect(cafeMergeLib).not.toContain("matter-js");

    const cafeMergeGame = fs.readFileSync(
      path.join(
        process.cwd(),
        "frontend/components/guest/arcade/CafeMergeGame.tsx",
      ),
      "utf8",
    );
    expect(cafeMergeGame).toContain("touch-none");
    expect(cafeMergeGame).toContain("mergedIdsThisTick");
    expect(cafeMergeGame).toContain("Engine.clear");
    expect(cafeMergeGame).toContain("Runner.stop");
    expect(cafeMergeGame).toContain("cancelAnimationFrame");

    const neonStackGame = fs.readFileSync(
      path.join(
        process.cwd(),
        "frontend/components/guest/arcade/NeonStackGame.tsx",
      ),
      "utf8",
    );
    expect(neonStackGame).toContain("touch-none");
    expect(neonStackGame).toContain("cancelAnimationFrame");

    const drawGame = fs.readFileSync(
      path.join(
        process.cwd(),
        "frontend/components/guest/arcade/DrawGuessGame.tsx",
      ),
      "utf8",
    );
    expect(drawGame).toContain("touch-none");
    expect(drawGame).toContain('touchAction: "none"');

    const imposterGame = fs.readFileSync(
      path.join(
        process.cwd(),
        "frontend/components/guest/arcade/ImposterSpyGame.tsx",
      ),
      "utf8",
    );
    expect(imposterGame).toContain("Waiting for 3+ tablemates on this table");
  });
});
