import fs from "node:fs";
import path from "node:path";
import {
  BinaryBitmap,
  DecodeHintType,
  GlobalHistogramBinarizer,
  HybridBinarizer,
  InvertedLuminanceSource,
  QRCodeReader,
  RGBLuminanceSource,
} from "@zxing/library";
import jsQR from "jsqr";
import QRCode from "qrcode";
import { describe, expect, it } from "vitest";
import {
  classifyCameraStartError,
  decodeQrFromRgbaBuffer,
  descreenLuminance,
  diagnoseLiveCameraAvailability,
  getCenterCropRect,
  getPhotoScanRegions,
  getQrScanCanvasSize,
  parseTableDestination,
  rgbaToLuminance,
  stretchLuminanceContrast,
} from "@/frontend/lib/qr-scanner";

function renderQrRgba(
  text: string,
  options?: {
    scale?: number;
    quietModules?: number;
    dark?: number;
    light?: number;
    glareAndMoire?: boolean;
  },
): { rgba: Uint8ClampedArray; width: number; height: number } {
  const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
  const modules = qr.modules.size;
  const scale = options?.scale ?? 6;
  const quiet = options?.quietModules ?? 4;
  const total = (modules + quiet * 2) * scale;
  const rgba = new Uint8ClampedArray(total * total * 4);
  const darkBase = options?.dark ?? 0;
  const lightBase = options?.light ?? 255;

  for (let y = 0; y < total; y++) {
    const my = Math.floor(y / scale) - quiet;
    for (let x = 0; x < total; x++) {
      const mx = Math.floor(x / scale) - quiet;
      const inMatrix = mx >= 0 && my >= 0 && mx < modules && my < modules;
      const isDark = inMatrix ? qr.modules.get(my, mx) === 1 : false;
      let v = isDark ? darkBase : lightBase;

      if (options?.glareAndMoire) {
        // Simulate laptop LCD subpixel striping + uneven screen glare gradient
        const glare = Math.round(((x + y) / (total * 2)) * 55);
        const moire = (y % 2 === 0 ? 1 : -1) * 14 + (x % 3 === 0 ? 8 : -4);
        v = Math.max(0, Math.min(255, v + glare + moire));
      }

      const idx = (y * total + x) * 4;
      rgba[idx] = v;
      rgba[idx + 1] = v;
      rgba[idx + 2] = v;
      rgba[idx + 3] = 255;
    }
  }

  return { rgba, width: total, height: total };
}

const TEST_ENGINES = {
  jsQR,
  zxing: {
    BinaryBitmap,
    DecodeHintType,
    GlobalHistogramBinarizer,
    HybridBinarizer,
    InvertedLuminanceSource,
    QRCodeReader,
    RGBLuminanceSource,
  },
};

describe("parseTableDestination", () => {
  it("parses full https and http LAN QR URLs with /t/<slug>/<token>", () => {
    expect(
      parseTableDestination("https://dining.example.com/t/marigold-mint/tbl-01"),
    ).toBe("/t/marigold-mint/tbl-01");
    expect(
      parseTableDestination("http://192.168.5.196:3000/t/marigold-mint/tbl-02/?src=qr#top"),
    ).toBe("/t/marigold-mint/tbl-02");
  });

  it("parses shorthand <slug>/<token> inputs and trims whitespace or trailing queries", () => {
    expect(parseTableDestination("  marigold-mint/tbl-03  ")).toBe(
      "/t/marigold-mint/tbl-03",
    );
    expect(parseTableDestination("marigold-mint/tbl-04/?ref=standee")).toBe(
      "/t/marigold-mint/tbl-04",
    );
  });

  it("rejects empty or non-table URLs", () => {
    expect(parseTableDestination("")).toBeNull();
    expect(parseTableDestination("   ")).toBeNull();
    expect(parseTableDestination("https://example.com/login")).toBeNull();
    expect(parseTableDestination("only-one-segment")).toBeNull();
  });
});

describe("diagnoseLiveCameraAvailability", () => {
  it("reports ok when secure context and getUserMedia are available", () => {
    expect(
      diagnoseLiveCameraAvailability({
        isSecureContext: true,
        hasMediaDevices: true,
        hasGetUserMedia: true,
      }),
    ).toEqual({
      supported: true,
      reason: "ok",
      message: null,
    });
  });

  it("explains HTTPS requirement and photo fallback when opened over insecure LAN HTTP", () => {
    const result = diagnoseLiveCameraAvailability({
      isSecureContext: false,
      hasMediaDevices: false,
      hasGetUserMedia: false,
    });

    expect(result.supported).toBe(false);
    expect(result.reason).toBe("insecure_http");
    expect(result.message).toContain("HTTPS");
    expect(result.message).toContain("Scan via Camera Photo");
    expect(result.message?.toLowerCase()).not.toContain("paste");
  });

  it("guides users to Scan via Camera Photo when mediaDevices is missing in a secure context", () => {
    const result = diagnoseLiveCameraAvailability({
      isSecureContext: true,
      hasMediaDevices: false,
      hasGetUserMedia: false,
    });

    expect(result.supported).toBe(false);
    expect(result.reason).toBe("unsupported_browser");
    expect(result.message).toContain("Scan via Camera Photo");
    expect(result.message?.toLowerCase()).not.toContain("paste");
  });
});

describe("classifyCameraStartError", () => {
  it("maps permission, missing camera, busy camera, constraint, and security errors without mentioning link pasting", () => {
    const samples = [
      classifyCameraStartError({ name: "NotAllowedError" }),
      classifyCameraStartError({ name: "NotFoundError" }),
      classifyCameraStartError({ name: "NotReadableError" }),
      classifyCameraStartError({ name: "OverconstrainedError" }),
      classifyCameraStartError({ name: "SecurityError" }),
      classifyCameraStartError(new Error("unknown")),
    ];

    expect(samples[0]).toContain("permission was denied");
    expect(samples[1]).toContain("No camera was detected");
    expect(samples[2]).toContain("busy in another app");
    expect(samples[3]).toContain("rear camera mode");
    expect(samples[4]).toContain("HTTPS");
    expect(samples[5]).toContain("Scan via Camera Photo");

    for (const msg of samples) {
      expect(msg.toLowerCase()).not.toContain("paste");
    }
  });
});

describe("QR scan canvas sizing, crop grid, and image enhancement", () => {
  it("preserves small frames and scales high-DPI frames proportionally", () => {
    expect(getQrScanCanvasSize(640, 480, 720)).toEqual({ width: 640, height: 480 });
    expect(getQrScanCanvasSize(4000, 3000, 1200)).toEqual({
      width: 1200,
      height: 900,
    });
    expect(getQrScanCanvasSize(1080, 1920, 720)).toEqual({
      width: 405,
      height: 720,
    });
    expect(getQrScanCanvasSize(0, 100, 720)).toEqual({ width: 0, height: 0 });
  });

  it("generates full-frame, center, and 4 overlapping quadrant scan regions", () => {
    expect(getCenterCropRect(1000, 1000, 0.6)).toEqual({
      sx: 200,
      sy: 200,
      sw: 600,
      sh: 600,
    });

    const regions = getPhotoScanRegions(4000, 3000);
    expect(regions.length).toBeGreaterThanOrEqual(7);
    // Includes full frame + top-left & bottom-right overlapping quadrants
    expect(regions[0]).toMatchObject({ sx: 0, sy: 0, sw: 4000, sh: 3000 });
    expect(regions.some((r) => r.sx === 0 && r.sy === 0 && r.sw < 4000)).toBe(true);
    expect(regions.some((r) => r.sx > 0 && r.sy > 0)).toBe(true);
  });

  it("stretches low-contrast luminance and smooths LCD moire via descreenLuminance", () => {
    const dim = new Uint8ClampedArray([90, 95, 140, 145, 92, 142]);
    const stretched = stretchLuminanceContrast(dim);
    expect(Math.min(...stretched)).toBe(0);
    expect(Math.max(...stretched)).toBe(255);

    const striped = new Uint8ClampedArray([
      255, 0, 255, 255, 0, 255, 255, 0, 255,
    ]);
    const smoothed = descreenLuminance(striped, 3, 3);
    expect(smoothed[4]).toBeGreaterThan(0);
    expect(smoothed[4]).toBeLessThan(255);

    const luma = rgbaToLuminance(new Uint8ClampedArray([0, 0, 0, 255, 255, 255, 255, 255]), 2, 1);
    expect(luma[0]).toBe(0);
    expect(luma[1]).toBe(255);
  });

  it("decodes crisp, low-contrast glare/moire screen photos, and dark-inverted QR images", () => {
    const url = "http://192.168.5.196:3000/t/marigold-jaipur/t1-8f3c9a2e7b1d4056a9c8e1f2d3b4a567";

    const clean = renderQrRgba(url, { scale: 6 });
    expect(decodeQrFromRgbaBuffer(clean.rgba, clean.width, clean.height, TEST_ENGINES)).toBe(url);

    const washedOutScreen = renderQrRgba(url, {
      scale: 7,
      dark: 95,
      light: 145,
      glareAndMoire: true,
    });
    expect(
      decodeQrFromRgbaBuffer(
        washedOutScreen.rgba,
        washedOutScreen.width,
        washedOutScreen.height,
        TEST_ENGINES,
        { deep: true },
      ),
    ).toBe(url);

    const inverted = renderQrRgba(url, {
      scale: 6,
      dark: 235,
      light: 25,
    });
    expect(
      decodeQrFromRgbaBuffer(
        inverted.rgba,
        inverted.width,
        inverted.height,
        TEST_ENGINES,
        { deep: true },
      ),
    ).toBe(url);
  });
});

describe("QrScannerView scanner-only & cross-browser wiring", () => {
  it("keeps manual table-link entry permanently removed and wires dual lazy decoders", () => {
    expect(typeof jsQR).toBe("function");
    expect(typeof QRCodeReader).toBe("function");

    const source = fs.readFileSync(
      path.resolve(process.cwd(), "frontend/components/scan/QrScannerView.tsx"),
      "utf8",
    );

    expect(source).toContain("window.isSecureContext");
    expect(source).toContain('import("jsqr")');
    expect(source).toContain('import("@zxing/library")');
    expect(source).not.toMatch(/^import\s+.*\s+from\s+["'](jsqr|@zxing\/library)["']/m);
    expect(source).toContain('capture="environment"');
    expect(source).toContain("video: true");

    expect(source).not.toContain("manualInput");
    expect(source).not.toContain("Enter Table QR Link Manually");
    expect(source.toLowerCase()).not.toContain("paste");
  });
});
