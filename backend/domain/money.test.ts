import { describe, expect, it } from "vitest";
import {
  calculateLineTotalPaise,
  formatIndianInteger,
  formatRupeesFromPaise,
} from "@/backend/domain/money";

describe("formatIndianInteger", () => {
  it("formats numbers up to 3 digits without commas", () => {
    expect(formatIndianInteger(0)).toBe("0");
    expect(formatIndianInteger(999)).toBe("999");
  });

  it("formats thousands, lakhs, and crores with Indian grouping", () => {
    expect(formatIndianInteger(1000)).toBe("1,000");
    expect(formatIndianInteger(12345)).toBe("12,345");
    expect(formatIndianInteger(123456)).toBe("1,23,456");
    expect(formatIndianInteger(1234567)).toBe("12,34,567");
    expect(formatIndianInteger(12345678)).toBe("1,23,45,678");
  });
});

describe("formatRupeesFromPaise", () => {
  it("formats whole rupee amounts without decimals by default", () => {
    expect(formatRupeesFromPaise(0)).toBe("₹0");
    expect(formatRupeesFromPaise(25000)).toBe("₹250");
    expect(formatRupeesFromPaise(123456700)).toBe("₹12,34,567");
  });

  it("formats fractional paise with two decimals", () => {
    expect(formatRupeesFromPaise(12550)).toBe("₹125.50");
    expect(formatRupeesFromPaise(105)).toBe("₹1.05");
    expect(formatRupeesFromPaise(50)).toBe("₹0.50");
  });

  it("supports negative amounts and options", () => {
    expect(formatRupeesFromPaise(-5000)).toBe("-₹50");
    expect(formatRupeesFromPaise(-12550)).toBe("-₹125.50");
    expect(formatRupeesFromPaise(25000, { forceDecimals: true })).toBe("₹250.00");
    expect(formatRupeesFromPaise(25000, { symbol: false })).toBe("250");
  });

  it("rejects non-integer paise", () => {
    expect(() => formatRupeesFromPaise(12.5)).toThrow();
    expect(() => formatRupeesFromPaise(Number.NaN)).toThrow();
  });
});

describe("calculateLineTotalPaise", () => {
  it("computes integer paise total for unit price + addons * qty", () => {
    expect(calculateLineTotalPaise(24000, 3000, 2)).toBe(54000);
    expect(calculateLineTotalPaise(18000, 0, 1)).toBe(18000);
    expect(calculateLineTotalPaise(18000, 0, 0)).toBe(0);
  });

  it("rejects invalid quantities or non-integer prices", () => {
    expect(() => calculateLineTotalPaise(100, 0, -1)).toThrow();
    expect(() => calculateLineTotalPaise(100.5, 0, 1)).toThrow();
  });
});
