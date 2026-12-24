"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { motion } from "framer-motion";
import { Camera, CameraOff, ChevronLeft, QrCode } from "lucide-react";
import { IconCircleButton } from "@/frontend/components/ui/IconCircleButton";
import { SplitActionPill } from "@/frontend/components/ui/SplitActionPill";
import { TwoToneHeading } from "@/frontend/components/ui/TwoToneHeading";
import {
  classifyCameraStartError,
  decodeQrFromRgbaBuffer,
  diagnoseLiveCameraAvailability,
  getPhotoScanRegions,
  getQrScanCanvasSize,
  parseTableDestination,
  type JsQrFn,
  type QrDecodeEngines,
  type ZxingQrModules,
} from "@/frontend/lib/qr-scanner";

interface BarcodeDetectorLike {
  detect: (
    source: HTMLVideoElement | HTMLImageElement | ImageBitmap | HTMLCanvasElement,
  ) => Promise<Array<{ rawValue?: string }>>;
}

const QUIET_ZONE_PAD = 24;

let cachedEnginesPromise: Promise<QrDecodeEngines> | null = null;

async function loadQrDecodeEngines(): Promise<QrDecodeEngines> {
  if (!cachedEnginesPromise) {
    cachedEnginesPromise = Promise.all([
      import("jsqr"),
      import("@zxing/library").catch(() => null),
    ]).then(([jsQrMod, zxingMod]) => {
      const jsQR = (jsQrMod.default ?? jsQrMod) as unknown as JsQrFn;
      const zxing: ZxingQrModules | null = zxingMod
        ? {
            BinaryBitmap: zxingMod.BinaryBitmap,
            DecodeHintType: zxingMod.DecodeHintType,
            GlobalHistogramBinarizer: zxingMod.GlobalHistogramBinarizer,
            HybridBinarizer: zxingMod.HybridBinarizer,
            InvertedLuminanceSource: zxingMod.InvertedLuminanceSource,
            QRCodeReader: zxingMod.QRCodeReader,
            RGBLuminanceSource: zxingMod.RGBLuminanceSource,
          }
        : null;
      return { jsQR, zxing };
    });
  }
  return cachedEnginesPromise;
}

function drawRegionWithQuietZone(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  source: HTMLVideoElement | HTMLImageElement | ImageBitmap,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  targetWidth: number,
  targetHeight: number,
): ImageData | null {
  if (targetWidth <= 0 || targetHeight <= 0 || sw <= 0 || sh <= 0) {
    return null;
  }
  const paddedWidth = targetWidth + QUIET_ZONE_PAD * 2;
  const paddedHeight = targetHeight + QUIET_ZONE_PAD * 2;
  if (canvas.width !== paddedWidth || canvas.height !== paddedHeight) {
    canvas.width = paddedWidth;
    canvas.height = paddedHeight;
  }
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, paddedWidth, paddedHeight);
  ctx.drawImage(
    source,
    sx,
    sy,
    sw,
    sh,
    QUIET_ZONE_PAD,
    QUIET_ZONE_PAD,
    targetWidth,
    targetHeight,
  );
  return ctx.getImageData(0, 0, paddedWidth, paddedHeight);
}

export function QrScannerView() {
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [photoDecoding, setPhotoDecoding] = useState(false);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  useEffect(() => {
    if (!cameraActive) return;

    const videoEl = videoRef.current;
    const stream = streamRef.current;
    if (videoEl && stream && videoEl.srcObject !== stream) {
      videoEl.srcObject = stream;
      void videoEl.play().catch(() => {});
    }

    const DetectorCtor = (
      window as unknown as {
        BarcodeDetector?: new (opts: { formats: string[] }) => BarcodeDetectorLike;
      }
    ).BarcodeDetector;
    const detector = DetectorCtor ? new DetectorCtor({ formats: ["qr_code"] }) : null;

    let cancelled = false;
    let scanning = false;
    let tickCount = 0;
    const scanCanvas = document.createElement("canvas");
    const scanCtx = scanCanvas.getContext("2d", { willReadFrequently: true });

    const navigateIfValid = (raw: string): boolean => {
      const dest = parseTableDestination(raw);
      if (!dest) return false;
      cancelled = true;
      stopCamera();
      router.push(dest);
      return true;
    };

    const scanFrame = async () => {
      if (cancelled || scanning || !videoRef.current || videoRef.current.readyState < 2) {
        return;
      }
      scanning = true;
      tickCount += 1;

      try {
        const activeVideo = videoRef.current;

        if (detector) {
          try {
            const codes = await detector.detect(activeVideo);
            for (const code of codes) {
              if (code.rawValue && navigateIfValid(code.rawValue)) {
                return;
              }
            }
          } catch {
            // Fall through to universal multi-engine canvas decoding
          }
        }

        if (scanCtx && activeVideo.videoWidth > 0 && activeVideo.videoHeight > 0) {
          const target = getQrScanCanvasSize(
            activeVideo.videoWidth,
            activeVideo.videoHeight,
            800,
          );
          const imageData = drawRegionWithQuietZone(
            scanCtx,
            scanCanvas,
            activeVideo,
            0,
            0,
            activeVideo.videoWidth,
            activeVideo.videoHeight,
            target.width,
            target.height,
          );
          if (imageData) {
            const engines = await loadQrDecodeEngines();
            const raw = decodeQrFromRgbaBuffer(
              imageData.data,
              scanCanvas.width,
              scanCanvas.height,
              engines,
              { deep: tickCount % 3 === 0 },
            );
            if (raw && navigateIfValid(raw)) {
              return;
            }
          }
        }
      } catch {
        // Ignore transient camera frame errors
      } finally {
        scanning = false;
      }
    };

    const timer = window.setInterval(() => {
      void scanFrame();
    }, 240);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [cameraActive, router, stopCamera]);

  async function startCamera() {
    setCameraError(null);
    const availability = diagnoseLiveCameraAvailability({
      isSecureContext: window.isSecureContext,
      hasMediaDevices: Boolean(navigator.mediaDevices),
      hasGetUserMedia: typeof navigator.mediaDevices?.getUserMedia === "function",
    });

    if (!availability.supported) {
      setCameraError(
        availability.message ??
          "Live camera streaming is unavailable on this browser. Tap 'Scan via Camera Photo' below.",
      );
      return;
    }

    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
      } catch (primaryErr) {
        const errName =
          primaryErr && typeof primaryErr === "object" && "name" in primaryErr
            ? String((primaryErr as { name?: unknown }).name)
            : "";
        if (
          errName === "NotAllowedError" ||
          errName === "PermissionDeniedError" ||
          errName === "SecurityError"
        ) {
          throw primaryErr;
        }
        stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
      }

      streamRef.current = stream;
      setCameraActive(true);
    } catch (err) {
      setCameraError(classifyCameraStartError(err));
    }
  }

  async function handleQrPhotoFile(file: File | null) {
    if (!file) return;
    setCameraError(null);
    setPhotoDecoding(true);

    let bitmap: ImageBitmap | null = null;
    let objectUrl: string | null = null;

    try {
      let source: ImageBitmap | HTMLImageElement | null = null;
      let srcWidth = 0;
      let srcHeight = 0;

      if (typeof createImageBitmap === "function") {
        try {
          bitmap = await createImageBitmap(file);
          source = bitmap;
          srcWidth = bitmap.width;
          srcHeight = bitmap.height;
        } catch {
          bitmap = null;
        }
      }

      if (!source) {
        objectUrl = URL.createObjectURL(file);
        const loadedUrl = objectUrl;
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error("Image load failed"));
          el.src = loadedUrl;
        });
        source = img;
        srcWidth = img.naturalWidth || img.width;
        srcHeight = img.naturalHeight || img.height;
      }

      const DetectorCtor = (
        window as unknown as {
          BarcodeDetector?: new (opts: { formats: string[] }) => BarcodeDetectorLike;
        }
      ).BarcodeDetector;
      const detector = DetectorCtor ? new DetectorCtor({ formats: ["qr_code"] }) : null;

      let decodedRaw: string | null = null;
      let nonTableQrDetected = false;

      const considerDecoded = (raw: string | null): boolean => {
        if (!raw) return false;
        const dest = parseTableDestination(raw);
        if (dest) {
          decodedRaw = raw;
          return true;
        }
        nonTableQrDetected = true;
        return false;
      };

      // Native full-source BarcodeDetector pass when image dimensions are within safe bounds
      if (detector && Math.max(srcWidth, srcHeight) <= 2400) {
        try {
          const codes = await detector.detect(source);
          for (const code of codes) {
            if (considerDecoded(code.rawValue ?? null)) break;
          }
        } catch {
          // Continue with multi-region canvas decoding
        }
      }

      if (!decodedRaw && srcWidth > 0 && srcHeight > 0) {
        const engines = await loadQrDecodeEngines();
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        const regions = getPhotoScanRegions(srcWidth, srcHeight);

        if (ctx) {
          for (let i = 0; i < regions.length; i++) {
            const region = regions[i];
            const target = getQrScanCanvasSize(region.sw, region.sh, region.maxDim);
            const imageData = drawRegionWithQuietZone(
              ctx,
              canvas,
              source,
              region.sx,
              region.sy,
              region.sw,
              region.sh,
              target.width,
              target.height,
            );
            if (!imageData) continue;

            if (detector) {
              try {
                const codes = await detector.detect(canvas);
                for (const code of codes) {
                  if (considerDecoded(code.rawValue ?? null)) break;
                }
                if (decodedRaw) break;
              } catch {
                // Fall through to software decoders
              }
            }

            const raw = decodeQrFromRgbaBuffer(
              imageData.data,
              canvas.width,
              canvas.height,
              engines,
              { deep: region.deep },
            );
            if (considerDecoded(raw)) {
              break;
            }

            // Yield briefly between region passes so UI stays responsive on mobile
            if (i + 1 < regions.length) {
              await new Promise((resolve) => setTimeout(resolve, 0));
            }
          }
        }
      }

      if (!decodedRaw) {
        setCameraError(
          nonTableQrDetected
            ? "Scanned a QR code, but it is not a Smart Dining table QR code."
            : "No QR code found in that photo. Move closer so the square table QR fills the frame without glare, then tap 'Scan via Camera Photo' again.",
        );
        return;
      }

      const dest = parseTableDestination(decodedRaw);
      if (!dest) {
        setCameraError(
          "Scanned a QR code, but it is not a Smart Dining table QR code.",
        );
        return;
      }

      stopCamera();
      router.push(dest);
    } catch {
      setCameraError(
        "Could not read that photo. Keep the table QR centered in clear light and tap 'Scan via Camera Photo' again.",
      );
    } finally {
      bitmap?.close();
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
      setPhotoDecoding(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F7F7F7] px-4 py-6 text-[#1E1E1E] sm:px-6">
      <div className="mx-auto w-full max-w-md space-y-5 md:max-w-xl">
        {/* Top Bar */}
        <div className="flex items-center justify-between gap-3">
          <Link href="/">
            <IconCircleButton aria-label="Back to home" variant="light" size="sm">
              <ChevronLeft className="h-5 w-5" />
            </IconCircleButton>
          </Link>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#EBEBEB] bg-white px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#5A5A5A]">
            <QrCode className="h-3.5 w-3.5 text-[#F55905]" />
            Table Scanner
          </span>

          <div className="w-10" />
        </div>

        {/* Hero Heading */}
        <div className="px-1">
          <TwoToneHeading
            primary="Scan Table"
            secondary="QR & Order"
            size="xl"
          />
          <p className="mt-1.5 text-[13px] text-[#8C8C8C]">
            Scan the QR stand on your dining table to open the live menu
            immediately.
          </p>
        </div>

        {/* Scanner Viewfinder Card */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="shadow-card overflow-hidden rounded-[32px] border border-[#EFEFEF] bg-white p-5"
        >
          <div className="relative flex aspect-square max-h-[300px] w-full flex-col items-center justify-center overflow-hidden rounded-[24px] bg-[#1E1E1E] text-white">
            {cameraActive ? (
              <>
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="h-full w-full object-cover"
                />
                {/* Scanning frame overlay */}
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div className="relative h-48 w-48 rounded-3xl border-2 border-white/40">
                    <span className="absolute -left-0.5 -top-0.5 h-6 w-6 rounded-tl-2xl border-l-4 border-t-4 border-[#F55905]" />
                    <span className="absolute -right-0.5 -top-0.5 h-6 w-6 rounded-tr-2xl border-r-4 border-t-4 border-[#F55905]" />
                    <span className="absolute -bottom-0.5 -left-0.5 h-6 w-6 rounded-bl-2xl border-b-4 border-l-4 border-[#F55905]" />
                    <span className="absolute -bottom-0.5 -right-0.5 h-6 w-6 rounded-br-2xl border-b-4 border-r-4 border-[#F55905]" />
                    <motion.div
                      animate={{ y: [12, 168, 12] }}
                      transition={{
                        duration: 2.2,
                        repeat: Infinity,
                        ease: "easeInOut",
                      }}
                      className="mx-3 h-0.5 rounded-full bg-[#F55905] shadow-[0_0_12px_#F55905]"
                    />
                  </div>
                </div>
              </>
            ) : (
              <div className="flex flex-col items-center px-6 text-center">
                <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-white/10 text-[#F55905]">
                  <QrCode className="h-8 w-8" />
                </div>
                <p className="text-[15px] font-semibold">
                  Camera Scanner Ready
                </p>
                <p className="mt-1 text-[12px] text-white/65">
                  Start the live scanner or snap a quick photo of your table QR
                  code below.
                </p>
              </div>
            )}
          </div>

          {cameraError && (
            <p className="mt-3 rounded-2xl bg-[#FFF2EA] px-3.5 py-2.5 text-[12px] font-medium text-[#8A2F07]">
              {cameraError}
            </p>
          )}

          <div className="mt-4 space-y-2.5">
            {cameraActive ? (
              <SplitActionPill
                label="Stop Camera"
                variant="outline"
                onClick={stopCamera}
                rightIcon="custom"
                customRightNode={<CameraOff className="h-4 w-4" />}
              />
            ) : (
              <SplitActionPill
                label="Start QR Camera"
                variant="orange"
                onClick={() => void startCamera()}
                rightIcon="custom"
                customRightNode={<Camera className="h-4 w-4 text-[#F55905]" />}
              />
            )}

            <label
              htmlFor="qr-photo-capture"
              className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-full border border-[#E5E5E5] bg-[#F7F7F7] px-5 py-3 text-[13px] font-semibold text-[#1E1E1E] transition hover:border-[#F55905]/40 hover:bg-[#FFF2EA] active:scale-[0.99]"
            >
              <span className="min-w-0 truncate">
                {photoDecoding ? "Scanning QR photo…" : "Scan via Camera Photo"}
              </span>
              <span className="shrink-0 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#666666] shadow-xs">
                Take Photo
              </span>
              <input
                id="qr-photo-capture"
                type="file"
                accept="image/*"
                capture="environment"
                disabled={photoDecoding}
                className="sr-only"
                onChange={(event) => {
                  const file = event.target.files?.[0] ?? null;
                  event.target.value = "";
                  void handleQrPhotoFile(file);
                }}
              />
            </label>
          </div>

          <p className="mt-3.5 text-center text-[11px] text-[#8C8C8C]">
            Hold ~15–25 cm from the square QR code and avoid flash or screen
            glare.
          </p>
        </motion.section>
      </div>
    </div>
  );
}
