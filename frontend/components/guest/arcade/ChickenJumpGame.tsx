"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Crown, RotateCcw, Sparkles, Trophy, X } from "lucide-react";
import type { Dictionary } from "@/frontend/i18n/types";
import { arcadeAudio } from "@/frontend/lib/arcade-audio";
import type { LocalBoltProgress } from "@/frontend/lib/arcade-progress";
import {
  CHICKEN_GRAVITY,
  CHICKEN_JUMP_VELOCITY,
  CHICKEN_PLATFORM_HEIGHT,
  CHICKEN_SPRING_VELOCITY,
  CHICKEN_WORLD_WIDTH,
  computeChickenJumpXp,
  generateChickenPlatformsAbove,
  getChickenBossesCleared,
  getChickenLevel,
  getChickenMilestoneName,
  loadChickenRecords,
  metersFromClimb,
  recordChickenRun,
  type ChickenPlatform,
  type ChickenRecordsStore,
} from "@/frontend/lib/chicken-jump";
import { GameOptionButton } from "@/frontend/components/guest/arcade/GameOptionsMenu";

export interface ChickenJumpGameProps {
  dict: Dictionary;
  muted: boolean;
  progress: LocalBoltProgress;
  paused?: boolean;
  restartSignal?: number;
  onOpenOptions: () => void;
  onRunFinished: (params: {
    meters: number;
    levelReached: number;
    bossesCleared: number;
    xpEarned: number;
    score: number;
  }) => void;
  onLiveScorePeak?: (score: number) => void;
}

type ChickenScreen = "menu" | "playing" | "gameover";

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
}

interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  alpha: number;
}

interface Cloud {
  x: number;
  y: number;
  scale: number;
  speed: number;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawCartoonChicken(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  facing: 1 | -1,
  squashX: number,
  squashY: number,
  flapPhase: number,
  dizzy: boolean,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(facing * squashX, squashY);

  // Soft ground shadow aura
  ctx.fillStyle = "rgba(120, 62, 0, 0.14)";
  ctx.beginPath();
  ctx.ellipse(0, 21, 14, 4, 0, 0, Math.PI * 2);
  ctx.fill();

  // Little orange feet
  ctx.strokeStyle = "#4A2711";
  ctx.fillStyle = "#FF8C1A";
  ctx.lineWidth = 2;
  for (const fx of [-6, 6]) {
    ctx.beginPath();
    ctx.ellipse(fx, 18, 4.5, 2.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Red comb on top
  ctx.fillStyle = "#EB3323";
  ctx.strokeStyle = "#3F2110";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(-2, -19, 4.5, Math.PI * 0.7, Math.PI * 2);
  ctx.arc(3, -21, 5, Math.PI * 0.8, Math.PI * 2.1);
  ctx.arc(8, -17, 3.8, Math.PI * 0.7, Math.PI * 2.1);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Tail feathers on back
  ctx.fillStyle = "#FFFFFF";
  ctx.beginPath();
  ctx.moveTo(-13, 3);
  ctx.quadraticCurveTo(-22, -4, -18, 8);
  ctx.quadraticCurveTo(-21, 12, -12, 12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Plump rounded egg-shaped body
  const bodyGrad = ctx.createRadialGradient(-3, -4, 3, 0, 2, 21);
  bodyGrad.addColorStop(0, "#FFFFFF");
  bodyGrad.addColorStop(0.75, "#FFF9EE");
  bodyGrad.addColorStop(1, "#F3E4CE");
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.ellipse(0, 1, 16, 17, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = "#3F2110";
  ctx.stroke();

  // Cute wing flapping
  const wingTilt = Math.sin(flapPhase) * 0.45;
  ctx.save();
  ctx.translate(-8, 3);
  ctx.rotate(wingTilt);
  ctx.fillStyle = "#FFF7E8";
  ctx.beginPath();
  ctx.ellipse(0, 2, 6, 8.5, -0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Cheeky half-lidded eyes (matching Screenshot 2!)
  for (const ex of [2, 10]) {
    ctx.fillStyle = "#FFFFFF";
    ctx.beginPath();
    ctx.arc(ex, -5, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.stroke();

    if (dizzy) {
      ctx.beginPath();
      ctx.moveTo(ex - 2, -6.5);
      ctx.lineTo(ex + 2, -3.5);
      ctx.moveTo(ex + 2, -6.5);
      ctx.lineTo(ex - 2, -3.5);
      ctx.stroke();
    } else {
      ctx.fillStyle = "#2A1508";
      ctx.beginPath();
      ctx.arc(ex + 0.8, -4.5, 1.8, 0, Math.PI * 2);
      ctx.fill();
      // Heavy cheeky eyelid
      ctx.fillStyle = "#F4E4CC";
      ctx.beginPath();
      ctx.arc(ex, -5, 4.1, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(ex - 4.2, -5.2);
      ctx.lineTo(ex + 4.2, -5.2);
      ctx.stroke();
    }
  }

  // Red wattle under beak
  ctx.fillStyle = "#EB3323";
  ctx.beginPath();
  ctx.ellipse(6, 5, 3, 4.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Orange beak
  ctx.fillStyle = "#FFA11A";
  ctx.beginPath();
  ctx.moveTo(4, -1);
  ctx.lineTo(15, 1.5);
  ctx.lineTo(5, 4.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

export function ChickenJumpGame({
  dict,
  muted,
  progress,
  paused = false,
  restartSignal = 0,
  onOpenOptions,
  onRunFinished,
  onLiveScorePeak,
}: ChickenJumpGameProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [screen, setScreen] = useState<ChickenScreen>("menu");
  const [meters, setMeters] = useState(0);
  const [coins, setCoins] = useState(0);
  const [isNewRecord, setIsNewRecord] = useState(false);
  const [earnedXp, setEarnedXp] = useState(0);
  const [records, setRecords] = useState<ChickenRecordsStore>(() =>
    loadChickenRecords(),
  );
  const [recordsOpen, setRecordsOpen] = useState(false);
  const [howToOpen, setHowToOpen] = useState(false);
  const [runSeed, setRunSeed] = useState(0);

  const pausedRef = useRef(paused);
  const screenRef = useRef(screen);
  const mutedRef = useRef(muted);
  const bestMetersRef = useRef(Math.max(progress.bestScore, records.bestMeters));
  const onRunFinishedRef = useRef(onRunFinished);
  const onLiveScorePeakRef = useRef(onLiveScorePeak);

  useEffect(() => {
    pausedRef.current = paused || recordsOpen || howToOpen;
  }, [howToOpen, paused, recordsOpen]);

  useEffect(() => {
    screenRef.current = screen;
  }, [screen]);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    bestMetersRef.current = Math.max(progress.bestScore, records.bestMeters);
  }, [progress.bestScore, records.bestMeters]);

  useEffect(() => {
    onRunFinishedRef.current = onRunFinished;
  }, [onRunFinished]);

  useEffect(() => {
    onLiveScorePeakRef.current = onLiveScorePeak;
  }, [onLiveScorePeak]);

  const inputRef = useRef<{
    left: boolean;
    right: boolean;
    pointerActive: boolean;
    targetWorldX: number | null;
  }>({
    left: false,
    right: false,
    pointerActive: false,
    targetWorldX: null,
  });

  const simRef = useRef<{
    worldHeight: number;
    playerX: number;
    playerY: number;
    vx: number;
    vy: number;
    facing: 1 | -1;
    squashX: number;
    squashY: number;
    flapPhase: number;
    cameraY: number;
    startY: number;
    maxClimbPx: number;
    meters: number;
    coins: number;
    nextPlatformId: number;
    platforms: ChickenPlatform[];
    particles: Particle[];
    callouts: FloatingText[];
    clouds: Cloud[];
    lastMilestone: number;
    finished: boolean;
  }>({
    worldHeight: 640,
    playerX: CHICKEN_WORLD_WIDTH / 2,
    playerY: 540,
    vx: 0,
    vy: CHICKEN_JUMP_VELOCITY,
    facing: 1,
    squashX: 1,
    squashY: 1,
    flapPhase: 0,
    cameraY: 0,
    startY: 540,
    maxClimbPx: 0,
    meters: 0,
    coins: 0,
    nextPlatformId: 1,
    platforms: [],
    particles: [],
    callouts: [],
    clouds: [],
    lastMilestone: 0,
    finished: false,
  });

  const initWorld = useCallback((worldH: number) => {
    const floorY = worldH - 46;
    const starter: ChickenPlatform = {
      id: 1,
      x: CHICKEN_WORLD_WIDTH / 2 - 48,
      y: floorY - 12,
      width: 96,
      height: CHICKEN_PLATFORM_HEIGHT,
      kind: "normal",
      vx: 0,
      broken: false,
      bounceAnim: 0,
      hasCorn: false,
      cornCollected: false,
    };
    const { platforms, nextId } = generateChickenPlatformsAbove({
      startY: floorY - 12,
      targetTopY: -260,
      startId: 2,
      currentMeters: 0,
    });

    const clouds: Cloud[] = Array.from({ length: 7 }, (_, i) => ({
      x: (i * 75) % CHICKEN_WORLD_WIDTH,
      y: 60 + i * 95,
      scale: 0.75 + (i % 3) * 0.28,
      speed: 8 + (i % 3) * 5,
    }));

    simRef.current = {
      worldHeight: worldH,
      playerX: CHICKEN_WORLD_WIDTH / 2,
      playerY: floorY - 34,
      vx: 0,
      vy: CHICKEN_JUMP_VELOCITY,
      facing: 1,
      squashX: 1,
      squashY: 1,
      flapPhase: 0,
      cameraY: 0,
      startY: floorY - 34,
      maxClimbPx: 0,
      meters: 0,
      coins: 0,
      nextPlatformId: nextId,
      platforms: [starter, ...platforms],
      particles: [],
      callouts: [],
      clouds,
      lastMilestone: 0,
      finished: false,
    };
  }, []);

  const startNewRun = useCallback(() => {
    arcadeAudio.tap(muted);
    setMeters(0);
    setCoins(0);
    setIsNewRecord(false);
    setEarnedXp(0);
    setRecordsOpen(false);
    setHowToOpen(false);
    setScreen("playing");
    setRunSeed((s) => s + 1);
  }, [muted]);

  // Respond to parent Option -> Restart signal
  const prevRestartSignal = useRef(restartSignal);
  useEffect(() => {
    if (restartSignal !== prevRestartSignal.current) {
      prevRestartSignal.current = restartSignal;
      startNewRun();
    }
  }, [restartSignal, startNewRun]);

  // Keyboard controls
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
        inputRef.current.left = true;
      } else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
        inputRef.current.right = true;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
        inputRef.current.left = false;
      } else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
        inputRef.current.right = false;
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, []);

  // Main 60fps full-screen gameplay canvas loop
  useEffect(() => {
    if (screen !== "playing") return;
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const rect = container.getBoundingClientRect();
    const cssW = Math.max(300, Math.floor(rect.width));
    const cssH = Math.max(460, Math.floor(rect.height));
    const scale = cssW / CHICKEN_WORLD_WIDTH;
    const worldH = Math.max(500, Math.min(860, cssH / scale));
    const dpr = Math.min(2.5, window.devicePixelRatio || 1);

    canvas.width = Math.floor(cssW * dpr);
    canvas.height = Math.floor(cssH * dpr);

    initWorld(worldH);

    let rafId: number | null = null;
    let lastTime = performance.now();

    const frame = (now: number) => {
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = pausedRef.current
        ? 0
        : Math.min(0.035, Math.max(0.001, rawDt));

      const s = simRef.current;
      const actualWorldH = cssH / (cssW / CHICKEN_WORLD_WIDTH);
      s.worldHeight = actualWorldH;

      // 1. Physics step
      if (dt > 0 && !s.finished) {
        // Horizontal steering
        const inp = inputRef.current;
        if (inp.pointerActive && inp.targetWorldX !== null) {
          const diff = inp.targetWorldX - s.playerX;
          s.vx = Math.max(-380, Math.min(380, diff * 10));
        } else {
          const dir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
          const targetVx = dir * 315;
          s.vx += (targetVx - s.vx) * Math.min(1, dt * 14);
        }

        if (Math.abs(s.vx) > 12) {
          s.facing = s.vx >= 0 ? 1 : -1;
        }

        s.playerX += s.vx * dt;
        if (s.playerX < -16) s.playerX = CHICKEN_WORLD_WIDTH + 16;
        if (s.playerX > CHICKEN_WORLD_WIDTH + 16) s.playerX = -16;

        const prevY = s.playerY;
        s.vy += CHICKEN_GRAVITY * dt;
        s.playerY += s.vy * dt;

        // Wing flap & squash-stretch recovery
        s.flapPhase += dt * (s.vy < 0 ? 16 : 6);
        s.squashX += (1 - s.squashX) * Math.min(1, dt * 12);
        s.squashY += (1 - s.squashY) * Math.min(1, dt * 12);

        // Moving platforms update
        for (const p of s.platforms) {
          if (p.bounceAnim > 0) p.bounceAnim = Math.max(0, p.bounceAnim - dt * 5);
          if (p.kind === "moving" && !p.broken) {
            p.x += p.vx * dt;
            if (p.x <= 10) {
              p.x = 10;
              p.vx = Math.abs(p.vx);
            } else if (p.x + p.width >= CHICKEN_WORLD_WIDTH - 10) {
              p.x = CHICKEN_WORLD_WIDTH - 10 - p.width;
              p.vx = -Math.abs(p.vx);
            }
          }
        }

        // Collectible corn pickup
        for (const p of s.platforms) {
          if (p.hasCorn && !p.cornCollected) {
            const cx = p.x + p.width / 2;
            const cy = p.y - 18;
            const dx = s.playerX - cx;
            const dy = s.playerY - cy;
            if (dx * dx + dy * dy < 32 * 32) {
              p.cornCollected = true;
              s.coins += 1;
              setCoins(s.coins);
              arcadeAudio.chickenCollect(mutedRef.current);
              s.callouts.push({
                x: cx,
                y: cy - 6,
                text: "+1 🌽",
                color: "#7C2D12",
                alpha: 1,
              });
              for (let k = 0; k < 7; k += 1) {
                const ang = (Math.PI * 2 * k) / 7;
                s.particles.push({
                  x: cx,
                  y: cy,
                  vx: Math.cos(ang) * 75,
                  vy: Math.sin(ang) * 75 - 20,
                  size: 4,
                  color: "#FFFBEB",
                  alpha: 1,
                  life: 0.45,
                });
              }
            }
          }
        }

        // Landing collision (only while falling)
        if (s.vy > 0) {
          const prevFoot = prevY + 20;
          const nextFoot = s.playerY + 20;
          for (const p of s.platforms) {
            if (p.broken) continue;
            if (
              s.playerX + 12 >= p.x &&
              s.playerX - 12 <= p.x + p.width &&
              prevFoot <= p.y + 6 &&
              nextFoot >= p.y
            ) {
              if (p.kind === "breakable") {
                p.broken = true;
                arcadeAudio.expire(mutedRef.current);
                for (let k = 0; k < 8; k += 1) {
                  s.particles.push({
                    x: p.x + (k / 7) * p.width,
                    y: p.y + 6,
                    vx: (k - 3.5) * 28,
                    vy: 40 + Math.random() * 80,
                    size: 5,
                    color: "#D97706",
                    alpha: 1,
                    life: 0.5,
                  });
                }
                continue;
              }

              s.playerY = p.y - 20;
              p.bounceAnim = 1;
              if (p.kind === "spring") {
                s.vy = CHICKEN_SPRING_VELOCITY;
                s.squashX = 0.72;
                s.squashY = 1.35;
                arcadeAudio.chickenSpring(mutedRef.current);
                s.callouts.push({
                  x: s.playerX,
                  y: s.playerY - 22,
                  text: "SUPER HOP!",
                  color: "#D93800",
                  alpha: 1,
                });
              } else {
                s.vy = CHICKEN_JUMP_VELOCITY;
                s.squashX = 1.24;
                s.squashY = 0.78;
                arcadeAudio.chickenJump(mutedRef.current);
              }

              // Dust puffs
              for (let k = 0; k < 5; k += 1) {
                s.particles.push({
                  x: s.playerX + (k - 2) * 7,
                  y: p.y,
                  vx: (k - 2) * 32,
                  vy: -25 - Math.random() * 35,
                  size: 4.5,
                  color: "#FFFBEB",
                  alpha: 0.85,
                  life: 0.38,
                });
              }
              break;
            }
          }
        }

        // Camera follow upward smoothly
        const desiredCamY = s.playerY - actualWorldH * 0.44;
        if (desiredCamY < s.cameraY) {
          s.cameraY = desiredCamY;
        }

        const climbPx = Math.max(0, s.startY - s.playerY);
        if (climbPx > s.maxClimbPx) {
          s.maxClimbPx = climbPx;
          const nextMeters = metersFromClimb(climbPx);
          if (nextMeters !== s.meters) {
            s.meters = nextMeters;
            setMeters(nextMeters);
            if (nextMeters > bestMetersRef.current) {
              onLiveScorePeakRef.current?.(nextMeters);
            }
            const milestone = Math.floor(nextMeters / 100) * 100;
            if (milestone > 0 && milestone > s.lastMilestone) {
              s.lastMilestone = milestone;
              arcadeAudio.bossWave(mutedRef.current);
              s.callouts.push({
                x: CHICKEN_WORLD_WIDTH / 2,
                y: s.cameraY + 120,
                text: `${milestone}m · ${getChickenMilestoneName(milestone)}!`,
                color: "#9A3412",
                alpha: 1,
              });
            }
          }
        }

        // Generate platforms ahead & prune old ones below camera
        let minPlatY = Infinity;
        for (const p of s.platforms) {
          if (p.y < minPlatY) minPlatY = p.y;
        }
        if (minPlatY > s.cameraY - 240) {
          const gen = generateChickenPlatformsAbove({
            startY: minPlatY,
            targetTopY: s.cameraY - 420,
            startId: s.nextPlatformId,
            currentMeters: s.meters,
          });
          s.platforms.push(...gen.platforms);
          s.nextPlatformId = gen.nextId;
        }
        s.platforms = s.platforms.filter(
          (p) => p.y < s.cameraY + actualWorldH + 100,
        );

        // Clouds parallax drift
        for (const c of s.clouds) {
          c.x += c.speed * dt;
          if (c.x > CHICKEN_WORLD_WIDTH + 70) c.x = -70;
        }

        // Fall below bottom -> Game Over
        if (s.playerY - s.cameraY > actualWorldH + 45) {
          s.finished = true;
          arcadeAudio.lose(mutedRef.current);
          const prevBest = bestMetersRef.current;
          const updatedRecords = recordChickenRun(s.meters, s.coins);
          setRecords(updatedRecords);
          setIsNewRecord(s.meters > prevBest && s.meters > 0);
          const bosses = getChickenBossesCleared(s.meters);
          const levelReached = getChickenLevel(s.meters);
          const xp = computeChickenJumpXp({
            meters: s.meters,
            coins: s.coins,
            bossesCleared: bosses,
          });
          setEarnedXp(xp);
          onRunFinishedRef.current({
            meters: s.meters,
            levelReached,
            bossesCleared: bosses,
            xpEarned: xp,
            score: s.meters,
          });
          setScreen("gameover");
        }
      }

      // 2. Render frame matching Screenshot 2 sunny barn sky
      ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);

      const skyGrad = ctx.createLinearGradient(0, 0, 0, actualWorldH);
      skyGrad.addColorStop(0, "#FFB71B");
      skyGrad.addColorStop(0.55, "#FFCE3E");
      skyGrad.addColorStop(1, "#FFE47A");
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, CHICKEN_WORLD_WIDTH, actualWorldH);

      // Puffy warm clouds (parallax)
      for (const c of s.clouds) {
        const cy =
          ((c.y - s.cameraY * 0.25) % (actualWorldH + 140) +
            (actualWorldH + 140)) %
            (actualWorldH + 140) -
          70;
        ctx.save();
        ctx.translate(c.x, cy);
        ctx.scale(c.scale, c.scale);
        ctx.fillStyle = "rgba(255, 245, 175, 0.72)";
        ctx.beginPath();
        ctx.arc(-18, 4, 15, 0, Math.PI * 2);
        ctx.arc(0, -4, 21, 0, Math.PI * 2);
        ctx.arc(20, 4, 16, 0, Math.PI * 2);
        ctx.arc(0, 10, 18, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.save();
      ctx.translate(0, -s.cameraY);

      // Starting meadow + white picket fence (visible near ground level 0m)
      const groundY = s.startY + 42;
      if (groundY > s.cameraY - 120 && groundY < s.cameraY + actualWorldH + 120) {
        // Distant sunlit hills
        ctx.fillStyle = "#F7C948";
        ctx.beginPath();
        ctx.arc(85, groundY - 12, 85, Math.PI, 0);
        ctx.arc(275, groundY - 8, 95, Math.PI, 0);
        ctx.fill();

        // White picket fence matching Screenshot 2
        ctx.fillStyle = "#FFF7CC";
        ctx.strokeStyle = "#E5AE24";
        ctx.lineWidth = 1.6;
        ctx.fillRect(0, groundY - 30, CHICKEN_WORLD_WIDTH, 6);
        ctx.fillRect(0, groundY - 14, CHICKEN_WORLD_WIDTH, 6);
        for (let fx = 8; fx < CHICKEN_WORLD_WIDTH; fx += 22) {
          ctx.beginPath();
          ctx.moveTo(fx, groundY);
          ctx.lineTo(fx, groundY - 36);
          ctx.lineTo(fx + 6.5, groundY - 43);
          ctx.lineTo(fx + 13, groundY - 36);
          ctx.lineTo(fx + 13, groundY);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }

        // Meadow strip with tiny flowers
        ctx.fillStyle = "#FFCB36";
        ctx.fillRect(0, groundY - 4, CHICKEN_WORLD_WIDTH, 90);
        for (const flx of [36, 128, 224, 315]) {
          ctx.fillStyle = "#FFFDF2";
          ctx.beginPath();
          ctx.arc(flx, groundY + 14, 5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#F59E0B";
          ctx.beginPath();
          ctx.arc(flx, groundY + 14, 2, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Draw glossy 3D yellow/amber platforms
      for (const p of s.platforms) {
        if (p.broken) continue;
        if (p.y < s.cameraY - 40 || p.y > s.cameraY + actualWorldH + 40) continue;

        const bounceOffset = Math.sin(p.bounceAnim * Math.PI) * 5;
        const py = p.y + bounceOffset;

        // 3D drop shadow / bottom lip
        ctx.fillStyle =
          p.kind === "breakable"
            ? "#9A4A18"
            : p.kind === "moving"
              ? "#B45309"
              : "#D97706";
        drawRoundedRect(ctx, p.x, py + 4, p.width, p.height, 7);
        ctx.fill();

        // Main glossy platform bar
        const pGrad = ctx.createLinearGradient(p.x, py, p.x, py + p.height);
        if (p.kind === "breakable") {
          pGrad.addColorStop(0, "#FDBA74");
          pGrad.addColorStop(1, "#EA580C");
        } else if (p.kind === "moving") {
          pGrad.addColorStop(0, "#FFFBEB");
          pGrad.addColorStop(1, "#FCD34D");
        } else {
          pGrad.addColorStop(0, "#FFF57D");
          pGrad.addColorStop(1, "#FFC717");
        }
        ctx.fillStyle = pGrad;
        drawRoundedRect(ctx, p.x, py, p.width, p.height, 7);
        ctx.fill();

        ctx.lineWidth = 1.8;
        ctx.strokeStyle = "#C47000";
        ctx.stroke();

        // Specular top gloss
        ctx.fillStyle = "rgba(255, 255, 255, 0.55)";
        drawRoundedRect(ctx, p.x + 6, py + 2.5, p.width - 12, 3.5, 2);
        ctx.fill();

        // Cracks for breakable
        if (p.kind === "breakable") {
          ctx.strokeStyle = "#7C2D12";
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(p.x + p.width * 0.45, py + 1);
          ctx.lineTo(p.x + p.width * 0.52, py + 7);
          ctx.lineTo(p.x + p.width * 0.42, py + p.height - 1);
          ctx.stroke();
        }

        // Spring pad on spring platforms
        if (p.kind === "spring") {
          const sx = p.x + p.width / 2;
          ctx.fillStyle = "#E11D48";
          ctx.strokeStyle = "#4A2711";
          ctx.lineWidth = 1.6;
          drawRoundedRect(ctx, sx - 11, py - 8, 22, 8, 4);
          ctx.fill();
          ctx.stroke();
        }

        // Golden corn collectible
        if (p.hasCorn && !p.cornCollected) {
          const cx = p.x + p.width / 2;
          const cy = py - 18 + Math.sin(now * 0.006 + p.id) * 3;
          ctx.fillStyle = "#FFE066";
          ctx.strokeStyle = "#92400E";
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.ellipse(cx, cy, 6.5, 9, 0.25, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = "#22C55E";
          ctx.beginPath();
          ctx.ellipse(cx - 4, cy + 5, 3, 6, -0.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Particles
      const aliveParticles: Particle[] = [];
      for (const pt of s.particles) {
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vy += 320 * dt;
        pt.life -= dt;
        pt.alpha = Math.max(0, pt.life * 2);
        if (pt.life > 0) {
          ctx.save();
          ctx.globalAlpha = pt.alpha;
          ctx.fillStyle = pt.color;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          aliveParticles.push(pt);
        }
      }
      s.particles = aliveParticles;

      // Cartoon chicken
      drawCartoonChicken(
        ctx,
        s.playerX,
        s.playerY,
        s.facing,
        s.squashX,
        s.squashY,
        s.flapPhase,
        s.finished,
      );

      // Callouts
      const aliveCallouts: FloatingText[] = [];
      for (const c of s.callouts) {
        c.y -= 28 * dt;
        c.alpha -= 0.9 * dt;
        if (c.alpha > 0.05) {
          ctx.save();
          ctx.globalAlpha = c.alpha;
          ctx.font = "800 13px sans-serif";
          ctx.textAlign = "center";
          ctx.fillStyle = c.color;
          ctx.fillText(c.text, c.x, c.y);
          ctx.restore();
          aliveCallouts.push(c);
        }
      }
      s.callouts = aliveCallouts;

      ctx.restore();

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [initWorld, runSeed, screen]);

  const updatePointerSteering = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0) return;
    const worldX = ((e.clientX - rect.left) / rect.width) * CHICKEN_WORLD_WIDTH;
    inputRef.current.pointerActive = true;
    inputRef.current.targetWorldX = Math.max(
      12,
      Math.min(CHICKEN_WORLD_WIDTH - 12, worldX),
    );
  };

  return (
    <div
      ref={containerRef}
      data-testid="chicken-jump-game"
      className="relative flex h-full w-full flex-col overflow-hidden bg-gradient-to-b from-[#FFB71B] via-[#FFCE3E] to-[#FFE47A] select-none"
    >
      {/* Top HUD (Matches Screenshot 2 + Hamburger Option Button) */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-2 px-3.5 pt-3">
        <div className="pointer-events-auto">
          <GameOptionButton
            label={dict.optionButton}
            variant="gold"
            onClick={() => {
              arcadeAudio.tap(muted);
              onOpenOptions();
            }}
          />
        </div>

        {screen !== "menu" && (
          <div className="flex items-center gap-2">
            {coins > 0 && (
              <div className="rounded-full border-2 border-[#C87D00] bg-[#FFF5B8]/95 px-3 py-1 text-[13px] font-extrabold text-[#5E3208] shadow-sm">
                🌽 {coins}
              </div>
            )}
            <div
              data-testid="chicken-altitude-pill"
              className="rounded-full border-2 border-[#C87D00] bg-[#FFE67D]/95 px-4 py-1 text-[14px] font-extrabold text-[#4E2E18] shadow-sm"
            >
              <span className="tabular-nums">{meters} m</span>
            </div>
          </div>
        )}
      </div>

      {/* MENU / TITLE SCREEN (Exact Screenshot 2 Left Panel!) */}
      {screen === "menu" && (
        <div className="relative flex h-full w-full flex-col justify-between overflow-hidden">
          {/* Upper Golden Barn & Hay Bale Scene */}
          <div className="relative flex flex-1 flex-col items-center justify-end px-4 pt-14">
            {/* Soft clouds */}
            <div className="pointer-events-none absolute left-4 top-16 h-12 w-24 rounded-full bg-[#FFF2A6]/60 blur-[1px]" />
            <div className="pointer-events-none absolute right-6 top-24 h-10 w-20 rounded-full bg-[#FFF2A6]/60 blur-[1px]" />

            <h2 className="relative z-10 mb-1 text-center text-[28px] font-black tracking-tight text-[#4E2E18] drop-shadow-[0_2px_0_rgba(255,255,255,0.65)]">
              {dict.gameChickenJump}
            </h2>

            {/* Detailed Cartoon Hay Bale + Cheeky Chicken Illustration */}
            <svg
              viewBox="0 0 320 230"
              className="relative z-10 h-52 w-full max-w-[300px] sm:h-60"
              aria-hidden="true"
            >
              {/* Distant picket fence silhouette */}
              <path
                d="M10 185 H310 M24 185 V165 L32 158 L40 165 V185 M56 185 V165 L64 158 L72 165 V185 M248 185 V165 L256 158 L264 165 V185 M280 185 V165 L288 158 L296 165 V185"
                stroke="#E5A21B"
                strokeWidth="3"
                fill="#FFE06B"
              />
              {/* Round Golden Hay Bale */}
              <g>
                <rect
                  x="62"
                  y="38"
                  width="180"
                  height="146"
                  rx="24"
                  fill="#F6CA44"
                  stroke="#5E3512"
                  strokeWidth="3.5"
                />
                <ellipse
                  cx="222"
                  cy="111"
                  rx="28"
                  ry="72"
                  fill="#E8B229"
                  stroke="#5E3512"
                  strokeWidth="3.5"
                />
                <ellipse
                  cx="222"
                  cy="111"
                  rx="18"
                  ry="50"
                  fill="none"
                  stroke="#B87A14"
                  strokeWidth="2.5"
                />
                <ellipse
                  cx="222"
                  cy="111"
                  rx="9"
                  ry="24"
                  fill="none"
                  stroke="#B87A14"
                  strokeWidth="2.5"
                />
                <path
                  d="M78 65 H182 M74 96 H178 M76 126 H180 M84 154 H176"
                  stroke="#C98816"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
              </g>
              {/* Straw Bed Overhang */}
              <path
                d="M14 185 Q65 170 160 176 Q255 170 306 185 L296 206 Q240 218 160 212 Q80 218 24 206 Z"
                fill="#E39D20"
                stroke="#4E2E18"
                strokeWidth="3.5"
              />
              {/* Cheeky Hero White Chicken */}
              <g transform="translate(158, 126)">
                {/* Dust puffs */}
                <circle cx="-48" cy="48" r="10" fill="#FFF7DF" stroke="#4E2E18" strokeWidth="2.5" />
                <circle cx="52" cy="46" r="12" fill="#FFF7DF" stroke="#4E2E18" strokeWidth="2.5" />
                {/* Feet */}
                <ellipse cx="-18" cy="48" rx="11" ry="6" fill="#FF8C1A" stroke="#4E2E18" strokeWidth="3" />
                <ellipse cx="18" cy="48" rx="11" ry="6" fill="#FF8C1A" stroke="#4E2E18" strokeWidth="3" />
                {/* Red comb */}
                <path
                  d="M-6 -56 C-12 -74, 6 -78, 12 -64 C18 -78, 36 -70, 26 -50 Z"
                  fill="#E53935"
                  stroke="#4E2E18"
                  strokeWidth="3"
                />
                {/* Waving left wing */}
                <path
                  d="M-36 -8 Q-58 -30 -54 -6 Q-50 18 -34 14 Z"
                  fill="#FFFFFF"
                  stroke="#4E2E18"
                  strokeWidth="3"
                />
                {/* Main egg body */}
                <ellipse
                  cx="0"
                  cy="-2"
                  rx="42"
                  ry="47"
                  fill="#FFFFFF"
                  stroke="#4E2E18"
                  strokeWidth="3.5"
                />
                {/* Right wing tucked */}
                <path
                  d="M34 -6 Q52 4 42 26 Q28 24 26 8 Z"
                  fill="#FFF9EF"
                  stroke="#4E2E18"
                  strokeWidth="3"
                />
                {/* Expressive half-lidded eyes */}
                <circle cx="-11" cy="-18" r="10" fill="#FFFFFF" stroke="#4E2E18" strokeWidth="2.6" />
                <circle cx="14" cy="-18" r="10" fill="#FFFFFF" stroke="#4E2E18" strokeWidth="2.6" />
                <circle cx="-9" cy="-16" r="4" fill="#2A1508" />
                <circle cx="16" cy="-16" r="4" fill="#2A1508" />
                <path d="M-21 -20 H-1 M4 -20 H24" stroke="#4E2E18" strokeWidth="3" strokeLinecap="round" />
                {/* Red wattle */}
                <ellipse cx="3" cy="10" rx="7" ry="10" fill="#E53935" stroke="#4E2E18" strokeWidth="2.6" />
                {/* Beak */}
                <path
                  d="M-8 -4 L4 -12 L16 -4 L4 6 Z"
                  fill="#FFA726"
                  stroke="#4E2E18"
                  strokeWidth="2.8"
                />
              </g>
            </svg>
          </div>

          {/* Earthy Soil & Hanging Rope Yellow Pill Buttons (Exact Screenshot 2!) */}
          <div className="relative border-t-[6px] border-[#3B200F] bg-gradient-to-b from-[#59341B] to-[#3E2210] px-6 pb-8 pt-6 shadow-[inset_0_8px_20px_rgba(0,0,0,0.3)]">
            {/* Soil pebbles */}
            <div className="pointer-events-none absolute left-6 top-10 h-5 w-9 rounded-full bg-[#3A200E]/60" />
            <div className="pointer-events-none absolute right-8 bottom-12 h-6 w-12 rounded-full bg-[#3A200E]/60" />

            {/* Vertical ropes */}
            <div className="pointer-events-none mx-auto flex max-w-[230px] justify-between px-6">
              <div className="-mt-6 h-48 w-1.5 bg-[repeating-linear-gradient(180deg,#D99B38_0,#D99B38_6px,#8C5819_6px,#8C5819_9px)]" />
              <div className="-mt-6 h-48 w-1.5 bg-[repeating-linear-gradient(180deg,#D99B38_0,#D99B38_6px,#8C5819_6px,#8C5819_9px)]" />
            </div>

            <div className="relative -mt-44 mx-auto flex max-w-[260px] flex-col gap-3.5">
              <button
                type="button"
                onClick={startNewRun}
                data-testid="chicken-start-button"
                className="flex min-h-13 w-full cursor-pointer items-center justify-center rounded-full border-2 border-[#B36A00] border-b-[6px] bg-gradient-to-b from-[#FFF380] via-[#FFD524] to-[#FFB300] text-[22px] font-black tracking-wide text-white shadow-[0_6px_16px_rgba(0,0,0,0.35)] [text-shadow:0_2px_0_#A65E00] transition hover:brightness-105 active:translate-y-0.5"
              >
                {dict.startGame}
              </button>

              <button
                type="button"
                onClick={() => {
                  arcadeAudio.tap(muted);
                  setRecords(loadChickenRecords());
                  setRecordsOpen(true);
                }}
                className="flex min-h-12 w-full cursor-pointer items-center justify-center rounded-full border-2 border-[#B36A00] border-b-[5px] bg-gradient-to-b from-[#FFF380] via-[#FFD524] to-[#FFB300] text-[19px] font-black tracking-wide text-white shadow-[0_6px_14px_rgba(0,0,0,0.3)] [text-shadow:0_2px_0_#A65E00] transition hover:brightness-105 active:translate-y-0.5"
              >
                {dict.recordsLabel}
              </button>

              <button
                type="button"
                onClick={() => {
                  arcadeAudio.tap(muted);
                  setHowToOpen(true);
                }}
                className="flex min-h-12 w-full cursor-pointer items-center justify-center rounded-full border-2 border-[#B36A00] border-b-[5px] bg-gradient-to-b from-[#FFF380] via-[#FFD524] to-[#FFB300] text-[18px] font-black tracking-wide text-white shadow-[0_6px_14px_rgba(0,0,0,0.3)] [text-shadow:0_2px_0_#A65E00] transition hover:brightness-105 active:translate-y-0.5"
              >
                {dict.howToPlayLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ACTIVE GAMEPLAY CANVAS */}
      {screen !== "menu" && (
        <canvas
          ref={canvasRef}
          aria-label="Chicken Jump canvas"
          onPointerDown={(e) => {
            e.preventDefault();
            updatePointerSteering(e);
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // Ignore synthetic events
            }
          }}
          onPointerMove={(e) => {
            if (e.buttons > 0 || e.pointerType === "touch") {
              updatePointerSteering(e);
            }
          }}
          onPointerUp={() => {
            inputRef.current.pointerActive = false;
            inputRef.current.targetWorldX = null;
          }}
          onPointerCancel={() => {
            inputRef.current.pointerActive = false;
            inputRef.current.targetWorldX = null;
          }}
          className="block h-full w-full flex-1 cursor-ew-resize touch-none"
          style={{ touchAction: "none" }}
        />
      )}

      {/* GAME OVER OVERLAY */}
      <AnimatePresence>
        {screen === "gameover" && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 z-30 flex items-center justify-center bg-[#3E2210]/70 p-4 backdrop-blur-xs"
          >
            <motion.div
              initial={{ scale: 0.9, y: 18 }}
              animate={{ scale: 1, y: 0 }}
              className="w-full max-w-xs rounded-[28px] border-2 border-[#B36A00] border-b-[6px] bg-[#FFF8DC] p-5 text-center text-[#4E2E18] shadow-2xl"
            >
              {isNewRecord && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#F55905] px-3 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-white">
                  <Crown className="h-3.5 w-3.5" />
                  New Record!
                </span>
              )}
              <h3 className="mt-2 text-[24px] font-black">
                {meters} m
              </h3>
              <p className="mt-0.5 text-[12px] font-bold text-[#8A4D10]">
                {getChickenMilestoneName(meters)} · +{earnedXp} XP
              </p>

              <div className="mt-4 grid grid-cols-2 gap-2 rounded-2xl border border-[#E6C567] bg-white/80 p-2.5 text-[12px]">
                <div>
                  <p className="text-[10px] font-bold uppercase text-[#9A631B]">
                    Best
                  </p>
                  <p className="tabular-nums font-black text-[#4E2E18]">
                    {Math.max(records.bestMeters, progress.bestScore, meters)} m
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase text-[#9A631B]">
                    Corn 🌽
                  </p>
                  <p className="tabular-nums font-black text-[#4E2E18]">
                    {coins}
                  </p>
                </div>
              </div>

              <div className="mt-4 flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={startNewRun}
                  className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full border-2 border-[#B36A00] border-b-[5px] bg-gradient-to-b from-[#FFF380] to-[#FFC010] text-[16px] font-black text-[#4E2E18] shadow-md transition hover:brightness-105"
                >
                  <RotateCcw className="h-4 w-4 stroke-[2.5]" />
                  <span>{dict.playAgain}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setScreen("menu")}
                  className="flex min-h-10 w-full cursor-pointer items-center justify-center rounded-full border border-[#D4A74A] bg-white text-[13px] font-bold text-[#5E3512] hover:bg-[#FFFDF5]"
                >
                  Menu
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* RECORDS MODAL */}
      <AnimatePresence>
        {recordsOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setRecordsOpen(false)}
            className="absolute inset-0 z-40 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
          >
            <motion.div
              initial={{ scale: 0.92, y: 12 }}
              animate={{ scale: 1, y: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xs rounded-[28px] border-2 border-[#B36A00] border-b-[6px] bg-[#FFFDF4] p-5 text-[#4E2E18] shadow-2xl"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Trophy className="h-5 w-5 text-[#E07800]" />
                  <h3 className="text-[18px] font-black">
                    {dict.recordsLabel}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setRecordsOpen(false)}
                  aria-label="Close"
                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-[#F5E6B8] text-[#4E2E18]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-3 rounded-2xl border border-[#F0D68A] bg-[#FFF6D1] p-3 text-center">
                <p className="text-[11px] font-bold uppercase text-[#9A631B]">
                  All-Time Best Height
                </p>
                <p className="tabular-nums text-[26px] font-black text-[#D96500]">
                  {Math.max(records.bestMeters, progress.bestScore)} m
                </p>
              </div>

              <div className="mt-3 space-y-1.5">
                {records.topRuns.length === 0 ? (
                  <p className="py-4 text-center text-[12px] font-medium text-[#8A5A20]">
                    No flights yet — tap Start to jump!
                  </p>
                ) : (
                  records.topRuns.map((run, idx) => (
                    <div
                      key={`${run.dateIso}-${idx}`}
                      className="flex items-center justify-between rounded-xl border border-[#EFE2B8] bg-white px-3 py-2 text-[12px] font-bold"
                    >
                      <span>#{idx + 1} Climb</span>
                      <span className="tabular-nums text-[#D96500]">
                        {run.meters} m · 🌽 {run.coins}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* HOW TO PLAY MODAL */}
      <AnimatePresence>
        {howToOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setHowToOpen(false)}
            className="absolute inset-0 z-40 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
          >
            <motion.div
              initial={{ scale: 0.92, y: 12 }}
              animate={{ scale: 1, y: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xs rounded-[28px] border-2 border-[#B36A00] border-b-[6px] bg-[#FFFDF4] p-5 text-[#4E2E18] shadow-2xl"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-5 w-5 text-[#E07800]" />
                  <h3 className="text-[18px] font-black">
                    {dict.howToPlayLabel}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setHowToOpen(false)}
                  aria-label="Close"
                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-[#F5E6B8] text-[#4E2E18]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <ul className="mt-3 space-y-2 text-[12px] font-semibold leading-relaxed text-[#5E3512]">
                <li>• Drag left/right anywhere (or press Arrow/A-D keys) to steer your chicken!</li>
                <li>• Wrap off one side of the screen to appear on the opposite side.</li>
                <li>• Red spring pads give a super sky boost!</li>
                <li>• Watch out for cracked orange hay — it breaks after one bounce!</li>
              </ul>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
