import type { DecodeHintType as ZxingDecodeHintType } from "@zxing/library";

export interface LiveCameraAvailabilityInput {
  isSecureContext: boolean;
  hasMediaDevices: boolean;
  hasGetUserMedia: boolean;
}

export interface LiveCameraAvailabilityResult {
  supported: boolean;
  reason: "ok" | "insecure_http" | "unsupported_browser";
  message: string | null;
}

export interface CanvasSize {
  width: number;
  height: number;
}

export interface CropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

export interface PhotoScanRegion extends CropRect {
  maxDim: number;
  deep: boolean;
}

export type JsQrFn = (typeof import("jsqr"))["default"];

export interface ZxingQrModules {
  BinaryBitmap: (typeof import("@zxing/library"))["BinaryBitmap"];
  DecodeHintType: (typeof import("@zxing/library"))["DecodeHintType"];
  GlobalHistogramBinarizer: (typeof import("@zxing/library"))["GlobalHistogramBinarizer"];
  HybridBinarizer: (typeof import("@zxing/library"))["HybridBinarizer"];
  InvertedLuminanceSource: (typeof import("@zxing/library"))["InvertedLuminanceSource"];
  QRCodeReader: (typeof import("@zxing/library"))["QRCodeReader"];
  RGBLuminanceSource: (typeof import("@zxing/library"))["RGBLuminanceSource"];
}

export interface QrDecodeEngines {
  jsQR: JsQrFn;
  zxing?: ZxingQrModules | null;
}

const CAMERA_ERROR_MESSAGES: Record<string, string> = {
  NotAllowedError:
    "Camera permission was denied. Allow camera access in your browser settings, or tap 'Scan via Camera Photo' below.",
  PermissionDeniedError:
    "Camera permission was denied. Allow camera access in your browser settings, or tap 'Scan via Camera Photo' below.",
  NotFoundError:
    "No camera was detected on this device. Open this page on a phone with a camera and tap 'Scan via Camera Photo'.",
  DevicesNotFoundError:
    "No camera was detected on this device. Open this page on a phone with a camera and tap 'Scan via Camera Photo'.",
  NotReadableError:
    "Your camera is currently busy in another app or tab. Close the other camera app and try again, or tap 'Scan via Camera Photo' below.",
  TrackStartError:
    "Your camera is currently busy in another app or tab. Close the other camera app and try again, or tap 'Scan via Camera Photo' below.",
  OverconstrainedError:
    "Could not open the preferred rear camera mode. Retry live camera or tap 'Scan via Camera Photo' below.",
  SecurityError:
    "Live camera preview requires a secure HTTPS link. Tap 'Scan via Camera Photo' below to scan your table QR with your camera.",
};

/**
 * Extracts a safe normalized `/t/<slug>/<token>` route from a scanned QR value.
 */
export function parseTableDestination(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Match full URL or path containing /t/<slug>/<token>
  const pathMatch = trimmed.match(/\/t\/([^/?#\s]+)\/([^/?#\s]+)/);
  if (pathMatch?.[1] && pathMatch[2]) {
    try {
      return `/t/${encodeURIComponent(decodeURIComponent(pathMatch[1]))}/${encodeURIComponent(decodeURIComponent(pathMatch[2]))}`;
    } catch {
      return `/t/${encodeURIComponent(pathMatch[1])}/${encodeURIComponent(pathMatch[2])}`;
    }
  }

  // Match shorthand "<slug>/<token>" while ignoring trailing slashes or query strings
  const cleaned = trimmed.split(/[?#]/)[0]?.replace(/^\/+|\/+$/g, "") ?? "";
  const slashParts = cleaned.split("/").filter(Boolean);
  if (slashParts.length === 2 && slashParts[0] && slashParts[1]) {
    return `/t/${encodeURIComponent(slashParts[0])}/${encodeURIComponent(slashParts[1])}`;
  }

  return null;
}

/**
 * Distinguishes insecure HTTP origins (where mobile browsers hide `navigator.mediaDevices`)
 * from genuinely unsupported browser contexts so diners are guided straight to camera photo scanning.
 */
export function diagnoseLiveCameraAvailability(
  input: LiveCameraAvailabilityInput,
): LiveCameraAvailabilityResult {
  if (!input.isSecureContext) {
    return {
      supported: false,
      reason: "insecure_http",
      message:
        "Live camera video requires an HTTPS URL on mobile browsers (local http:// Wi-Fi links block live video). Tap 'Scan via Camera Photo' below to scan your table QR using your phone camera.",
    };
  }

  if (!input.hasMediaDevices || !input.hasGetUserMedia) {
    return {
      supported: false,
      reason: "unsupported_browser",
      message:
        "Live camera streaming is unavailable in this browser. Tap 'Scan via Camera Photo' below to scan your table QR.",
    };
  }

  return {
    supported: true,
    reason: "ok",
    message: null,
  };
}

/**
 * Maps WebRTC/MediaDevices errors to clear user-facing recovery instructions.
 */
export function classifyCameraStartError(err: unknown): string {
  if (err && typeof err === "object" && "name" in err) {
    const errorName = (err as { name?: unknown }).name;
    if (typeof errorName === "string" && CAMERA_ERROR_MESSAGES[errorName]) {
      return CAMERA_ERROR_MESSAGES[errorName];
    }
  }

  return "Could not start live camera. Check camera permissions or tap 'Scan via Camera Photo' below to scan your table QR.";
}

/**
 * Computes aspect-preserving canvas dimensions capped at `maxDim` pixels
 * so high-resolution video/photo frames decode smoothly without memory spikes.
 */
export function getQrScanCanvasSize(
  width: number,
  height: number,
  maxDim = 720,
): CanvasSize {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    !Number.isFinite(maxDim) ||
    width <= 0 ||
    height <= 0 ||
    maxDim <= 0
  ) {
    return { width: 0, height: 0 };
  }

  const longest = Math.max(width, height);
  if (longest <= maxDim) {
    return {
      width: Math.max(1, Math.round(width)),
      height: Math.max(1, Math.round(height)),
    };
  }

  const scale = maxDim / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * Returns a centered proportional crop rectangle used when isolating QR codes
 * inside wide mobile camera photos.
 */
export function getCenterCropRect(
  width: number,
  height: number,
  ratio = 0.65,
): CropRect {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    !Number.isFinite(ratio) ||
    width <= 0 ||
    height <= 0 ||
    ratio <= 0
  ) {
    return { sx: 0, sy: 0, sw: 0, sh: 0 };
  }

  const clampedRatio = Math.min(1, ratio);
  const sw = Math.max(1, Math.round(width * clampedRatio));
  const sh = Math.max(1, Math.round(height * clampedRatio));
  const sx = Math.max(0, Math.floor((width - sw) / 2));
  const sy = Math.max(0, Math.floor((height - sh) / 2));

  return { sx, sy, sw, sh };
}

/**
 * Builds an ordered list of full-frame, center, and overlapping quadrant crop regions
 * so off-center or grid-layout QRs (such as a photo of an Admin screen) still isolate cleanly.
 */
export function getPhotoScanRegions(
  width: number,
  height: number,
): PhotoScanRegion[] {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return [];
  }

  const w = Math.round(width);
  const h = Math.round(height);
  const center = getCenterCropRect(w, h, 0.64);
  const tightCenter = getCenterCropRect(w, h, 0.42);
  const quadW = Math.max(1, Math.round(w * 0.58));
  const quadH = Math.max(1, Math.round(h * 0.58));
  const rightX = Math.max(0, w - quadW);
  const bottomY = Math.max(0, h - quadH);

  const candidates: PhotoScanRegion[] = [
    { sx: 0, sy: 0, sw: w, sh: h, maxDim: 1600, deep: true },
    { ...center, maxDim: 1200, deep: true },
    { sx: 0, sy: 0, sw: w, sh: h, maxDim: 880, deep: true },
    { sx: 0, sy: 0, sw: quadW, sh: quadH, maxDim: 1100, deep: true },
    { sx: rightX, sy: 0, sw: quadW, sh: quadH, maxDim: 1100, deep: true },
    { sx: 0, sy: bottomY, sw: quadW, sh: quadH, maxDim: 1100, deep: true },
    { sx: rightX, sy: bottomY, sw: quadW, sh: quadH, maxDim: 1100, deep: true },
    { ...tightCenter, maxDim: 1100, deep: true },
  ];

  // Deduplicate identical regions for tiny images
  const seen = new Set<string>();
  return candidates.filter((r) => {
    const key = `${r.sx}:${r.sy}:${r.sw}:${r.sh}:${r.maxDim}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Converts RGBA pixel bytes to an 8-bit Rec.601 grayscale luminance array.
 */
export function rgbaToLuminance(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): Uint8ClampedArray {
  const count = Math.max(0, width * height);
  const luma = new Uint8ClampedArray(count);
  for (let i = 0; i < count; i++) {
    const offset = i * 4;
    const r = rgba[offset] ?? 255;
    const g = rgba[offset + 1] ?? 255;
    const b = rgba[offset + 2] ?? 255;
    luma[i] = (77 * r + 150 * g + 29 * b) >> 8;
  }
  return luma;
}

/**
 * Applies a 2nd–98th percentile contrast stretch to luminance bytes,
 * rescuing dim, low-contrast, or glare-washed photos of screens and stands.
 */
export function stretchLuminanceContrast(
  luma: Uint8ClampedArray,
): Uint8ClampedArray {
  const count = luma.length;
  if (count === 0) return new Uint8ClampedArray(0);

  const hist = new Uint32Array(256);
  for (let i = 0; i < count; i++) {
    hist[luma[i]] += 1;
  }

  const edgeTarget = Math.max(1, Math.floor(count * 0.02));

  let accLow = 0;
  let minVal = 0;
  for (let i = 0; i < 256; i++) {
    accLow += hist[i];
    if (accLow >= edgeTarget) {
      minVal = i;
      break;
    }
  }

  let accHigh = 0;
  let maxVal = 255;
  for (let i = 255; i >= 0; i--) {
    accHigh += hist[i];
    if (accHigh >= edgeTarget) {
      maxVal = i;
      break;
    }
  }

  const span = maxVal - minVal;
  if (span < 12) {
    return new Uint8ClampedArray(luma);
  }

  const out = new Uint8ClampedArray(count);
  const scale = 255 / span;
  for (let i = 0; i < count; i++) {
    const v = Math.round((luma[i] - minVal) * scale);
    out[i] = v < 0 ? 0 : v > 255 ? 255 : v;
  }
  return out;
}

/**
 * Applies a lightweight 3x3 Gaussian-like smoothing pass (`[1 2 1; 2 4 2; 1 2 1] / 16`)
 * to suppress laptop/monitor LCD pixel-grid moire while keeping QR blocks readable.
 */
export function descreenLuminance(
  luma: Uint8ClampedArray,
  width: number,
  height: number,
): Uint8ClampedArray {
  if (width < 3 || height < 3 || luma.length < width * height) {
    return new Uint8ClampedArray(luma);
  }

  const out = new Uint8ClampedArray(luma);
  for (let y = 1; y < height - 1; y++) {
    const rowUp = (y - 1) * width;
    const rowMid = y * width;
    const rowDown = (y + 1) * width;
    for (let x = 1; x < width - 1; x++) {
      const val =
        (luma[rowUp + x - 1] +
          2 * luma[rowUp + x] +
          luma[rowUp + x + 1] +
          2 * luma[rowMid + x - 1] +
          4 * luma[rowMid + x] +
          2 * luma[rowMid + x + 1] +
          luma[rowDown + x - 1] +
          2 * luma[rowDown + x] +
          luma[rowDown + x + 1]) >>
        4;
      out[rowMid + x] = val;
    }
  }
  return out;
}

/**
 * Expands 8-bit grayscale luminance back to opaque RGBA bytes for `jsQR`.
 */
export function luminanceToRgba(luma: Uint8ClampedArray): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(luma.length * 4);
  for (let i = 0; i < luma.length; i++) {
    const v = luma[i];
    const base = i * 4;
    rgba[base] = v;
    rgba[base + 1] = v;
    rgba[base + 2] = v;
    rgba[base + 3] = 255;
  }
  return rgba;
}

function tryZxingDecode(
  luma: Uint8ClampedArray,
  width: number,
  height: number,
  zxing: ZxingQrModules,
  mode: "hybrid" | "histogram" | "inverted",
): string | null {
  try {
    const baseSource = new zxing.RGBLuminanceSource(luma, width, height);
    const source =
      mode === "inverted"
        ? new zxing.InvertedLuminanceSource(baseSource)
        : baseSource;
    const binarizer =
      mode === "histogram"
        ? new zxing.GlobalHistogramBinarizer(source)
        : new zxing.HybridBinarizer(source);
    const bitmap = new zxing.BinaryBitmap(binarizer);
    const reader = new zxing.QRCodeReader();
    const hints = new Map<ZxingDecodeHintType, unknown>();
    hints.set(zxing.DecodeHintType.TRY_HARDER, true);
    const result = reader.decode(bitmap, hints);
    return result.getText() || null;
  } catch {
    return null;
  }
}

/**
 * Attempts multi-engine, glare/moire-tolerant QR decoding against an RGBA buffer.
 * Combines fast `jsQR` with ZXing `HybridBinarizer`/`GlobalHistogramBinarizer` and
 * contrast-stretched + descreened passes for mobile photos of laptop screens or dim tables.
 */
export function decodeQrFromRgbaBuffer(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  engines: QrDecodeEngines,
  options?: { deep?: boolean },
): string | null {
  if (width <= 0 || height <= 0 || rgba.length < width * height * 4) {
    return null;
  }

  // 1. Fast native jsQR pass on raw image bytes
  const fastJsQr = engines.jsQR(rgba, width, height, {
    inversionAttempts: "attemptBoth",
  });
  if (fastJsQr?.data) return fastJsQr.data;

  const luma = rgbaToLuminance(rgba, width, height);
  const zxing = engines.zxing ?? null;

  // 2. ZXing adaptive HybridBinarizer handles glare, uneven shadows & tilted photos
  if (zxing) {
    const hybridRaw = tryZxingDecode(luma, width, height, zxing, "hybrid");
    if (hybridRaw) return hybridRaw;
  }

  if (!options?.deep) {
    return null;
  }

  // 3. Contrast-stretched luminance rescues dim or washed-out screen photos
  const stretched = stretchLuminanceContrast(luma);
  if (zxing) {
    const hybridStretched = tryZxingDecode(
      stretched,
      width,
      height,
      zxing,
      "hybrid",
    );
    if (hybridStretched) return hybridStretched;

    const histogramStretched = tryZxingDecode(
      stretched,
      width,
      height,
      zxing,
      "histogram",
    );
    if (histogramStretched) return histogramStretched;
  }

  const stretchedRgba = luminanceToRgba(stretched);
  const jsQrStretched = engines.jsQR(stretchedRgba, width, height, {
    inversionAttempts: "attemptBoth",
  });
  if (jsQrStretched?.data) return jsQrStretched.data;

  // 4. Descreened smoothing suppresses laptop/monitor LCD pixel-grid moire
  const descreened = descreenLuminance(stretched, width, height);
  if (zxing) {
    const hybridDescreened = tryZxingDecode(
      descreened,
      width,
      height,
      zxing,
      "hybrid",
    );
    if (hybridDescreened) return hybridDescreened;
  }

  const descreenedRgba = luminanceToRgba(descreened);
  const jsQrDescreened = engines.jsQR(descreenedRgba, width, height, {
    inversionAttempts: "attemptBoth",
  });
  if (jsQrDescreened?.data) return jsQrDescreened.data;

  // 5. Explicit inverted luminance fallback for glare-inverted or dark-theme screens
  if (zxing) {
    const inverted = tryZxingDecode(
      stretched,
      width,
      height,
      zxing,
      "inverted",
    );
    if (inverted) return inverted;
  }

  return null;
}
