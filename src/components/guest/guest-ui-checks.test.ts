import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("Guest OfflineBanner & Rating screen checks (Items 9 & 10)", () => {
  it("renders OfflineBanner on both the main guest view and the paid rating screen (Item 9)", () => {
    const guestApp = fs.readFileSync(
      path.join(process.cwd(), "src/components/guest/GuestApp.tsx"),
      "utf8",
    );
    const matches = guestApp.match(/<OfflineBanner\s+variant="guest"\s*\/>/g) ?? [];
    expect(matches.length).toBeGreaterThanOrEqual(2);

    const offlineBanner = fs.readFileSync(
      path.join(process.cwd(), "src/components/OfflineBanner.tsx"),
      "utf8",
    );
    expect(offlineBanner).toContain("You are offline.");
  });

  it("shows the Google review link to every guest regardless of star rating and without rewards (Item 10)", () => {
    const guestApp = fs.readFileSync(
      path.join(process.cwd(), "src/components/guest/GuestApp.tsx"),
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
});
