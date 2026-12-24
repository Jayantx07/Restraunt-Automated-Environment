"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, RotateCcw, Sparkles } from "lucide-react";
import type { Dictionary } from "@/frontend/i18n/types";
import { arcadeAudio } from "@/frontend/lib/arcade-audio";
import type { LocalBoltProgress } from "@/frontend/lib/arcade-progress";
import {
  getColorMazeCampaignTier,
  getColorMazeLevel,
  loadSavedColorMazeLevel,
  saveColorMazeLevel,
  slideBall,
  type ColorMazeLevel,
  type MazeDirection,
} from "@/frontend/lib/color-maze";
import { GameOptionButton } from "@/frontend/components/guest/arcade/GameOptionsMenu";

export interface ColorMazeGameProps {
  dict: Dictionary;
  muted: boolean;
  progress: LocalBoltProgress;
  paused?: boolean;
  restartSignal?: number;
  onOpenOptions: () => void;
  onLevelCleared: (params: {
    mazeLevel: number;
    campaignTier: number;
    isBoss: boolean;
    xpEarned: number;
    score: number;
  }) => void;
  onLiveScorePeak?: (score: number) => void;
}

interface PaintParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  alpha: number;
}

interface ConfettiPiece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  rot: number;
  vRot: number;
  color: string;
  alpha: number;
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

function createMazeSimState(lvl: ColorMazeLevel) {
  const painted = lvl.walls.map((row) => row.map(() => false));
  const tileScale = lvl.walls.map((row) => row.map(() => 0));
  painted[lvl.start.row][lvl.start.col] = true;
  tileScale[lvl.start.row][lvl.start.col] = 1;

  return {
    level: lvl,
    painted,
    tileScale,
    ballRow: lvl.start.row,
    ballCol: lvl.start.col,
    ballVisX: lvl.start.col + 0.5,
    ballVisY: lvl.start.row + 0.5,
    animating: false,
    animFrom: lvl.start,
    animTo: lvl.start,
    animProgress: 0,
    animDuration: 0.14,
    animDir: null as MazeDirection | null,
    queuedDir: null as MazeDirection | null,
    squashX: 1,
    squashY: 1,
    shakeX: 0,
    shakeY: 0,
    particles: [] as PaintParticle[],
    confetti: [] as ConfettiPiece[],
    cleared: false,
    paintedCount: 1,
    moves: 0,
  };
}

export function ColorMazeGame({
  dict,
  muted,
  paused = false,
  restartSignal = 0,
  onOpenOptions,
  onLevelCleared,
  onLiveScorePeak,
}: ColorMazeGameProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [levelNumber, setLevelNumber] = useState<number>(() =>
    loadSavedColorMazeLevel(),
  );
  const [levelData, setLevelData] = useState<ColorMazeLevel>(() =>
    getColorMazeLevel(loadSavedColorMazeLevel()),
  );
  const [paintedCount, setPaintedCount] = useState(1);
  const [levelCleared, setLevelCleared] = useState(false);
  const [hasSwipedOnce, setHasSwipedOnce] = useState(false);

  const pausedRef = useRef(paused);
  const mutedRef = useRef(muted);
  const onLevelClearedRef = useRef(onLevelCleared);
  const onLiveScorePeakRef = useRef(onLiveScorePeak);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    onLevelClearedRef.current = onLevelCleared;
  }, [onLevelCleared]);

  useEffect(() => {
    onLiveScorePeakRef.current = onLiveScorePeak;
  }, [onLiveScorePeak]);

  const stateRef = useRef<ReturnType<typeof createMazeSimState>>(
    createMazeSimState(levelData),
  );

  const initLevelState = useCallback((lvl: ColorMazeLevel) => {
    stateRef.current = createMazeSimState(lvl);
    setPaintedCount(1);
    setLevelCleared(false);
  }, []);

  const loadLevel = useCallback(
    (num: number) => {
      const lvl = getColorMazeLevel(num);
      setLevelNumber(num);
      setLevelData(lvl);
      saveColorMazeLevel(num);
      initLevelState(lvl);
    },
    [initLevelState],
  );

  // Respond to parent Option -> Restart signal
  const prevRestartRef = useRef(restartSignal);
  useEffect(() => {
    if (restartSignal !== prevRestartRef.current) {
      prevRestartRef.current = restartSignal;
      queueMicrotask(() => initLevelState(levelData));
    }
  }, [initLevelState, levelData, restartSignal]);

  const triggerSlide = useCallback((dir: MazeDirection) => {
    const s = stateRef.current;
    if (pausedRef.current || s.cleared) return;

    if (s.animating) {
      s.queuedDir = dir;
      return;
    }

    const res = slideBall(
      s.level.walls,
      { row: s.ballRow, col: s.ballCol },
      dir,
    );
    if (!res.moved) {
      // Gentle bump feedback against wall
      arcadeAudio.colorWallThud(mutedRef.current);
      if (dir === "left" || dir === "right") {
        s.squashX = 0.78;
        s.squashY = 1.18;
      } else {
        s.squashX = 1.18;
        s.squashY = 0.78;
      }
      return;
    }

    setHasSwipedOnce(true);
    s.moves += 1;
    s.animating = true;
    s.animFrom = res.from;
    s.animTo = res.to;
    s.animProgress = 0;
    const dist = Math.max(
      1,
      Math.abs(res.to.row - res.from.row) + Math.abs(res.to.col - res.from.col),
    );
    s.animDuration = Math.min(0.24, 0.065 + dist * 0.024);
    s.animDir = dir;
    arcadeAudio.colorSlide(mutedRef.current);
  }, []);

  // Keyboard support
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") {
        e.preventDefault();
        triggerSlide("up");
      } else if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") {
        e.preventDefault();
        triggerSlide("down");
      } else if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
        e.preventDefault();
        triggerSlide("left");
      } else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
        e.preventDefault();
        triggerSlide("right");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [triggerSlide]);

  // High-DPI 60fps 3D Maze Render Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId: number | null = null;
    let lastTime = performance.now();

    const frame = (now: number) => {
      const dt = pausedRef.current
        ? 0
        : Math.min(0.035, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const rect = container.getBoundingClientRect();
      const cssW = Math.max(280, Math.floor(rect.width));
      const cssH = Math.max(340, Math.floor(rect.height));
      const dpr = Math.min(2.5, window.devicePixelRatio || 1);

      if (
        canvas.width !== Math.floor(cssW * dpr) ||
        canvas.height !== Math.floor(cssH * dpr)
      ) {
        canvas.width = Math.floor(cssW * dpr);
        canvas.height = Math.floor(cssH * dpr);
      }

      const s = stateRef.current;
      const lvl = s.level;
      const theme = lvl.theme;

      // Update ball slide interpolation & paint trail
      if (dt > 0 && s.animating) {
        s.animProgress = Math.min(1, s.animProgress + dt / s.animDuration);
        const t = 1 - Math.pow(1 - s.animProgress, 2.2); // smooth fast glide
        s.ballVisX =
          s.animFrom.col + 0.5 + (s.animTo.col - s.animFrom.col) * t;
        s.ballVisY =
          s.animFrom.row + 0.5 + (s.animTo.row - s.animFrom.row) * t;

        // Paint tile under current visual center
        const curR = Math.max(
          0,
          Math.min(lvl.rows - 1, Math.floor(s.ballVisY)),
        );
        const curC = Math.max(
          0,
          Math.min(lvl.cols - 1, Math.floor(s.ballVisX)),
        );
        if (!lvl.walls[curR]?.[curC] && !s.painted[curR]?.[curC]) {
          s.painted[curR][curC] = true;
          s.tileScale[curR][curC] = 0.25;
          s.paintedCount += 1;
          setPaintedCount(s.paintedCount);
        }

        // Emit vibrant paint trail particles!
        for (let i = 0; i < 3; i += 1) {
          s.particles.push({
            x: s.ballVisX + (Math.random() - 0.5) * 0.45,
            y: s.ballVisY + (Math.random() - 0.5) * 0.45,
            vx: (Math.random() - 0.5) * 1.4,
            vy: (Math.random() - 0.5) * 1.4,
            radius: 0.06 + Math.random() * 0.075,
            color: i === 0 ? theme.paintEnd : theme.particleColor,
            alpha: 0.95,
          });
        }

        if (s.animProgress >= 1) {
          s.animating = false;
          s.ballRow = s.animTo.row;
          s.ballCol = s.animTo.col;
          s.ballVisX = s.ballCol + 0.5;
          s.ballVisY = s.ballRow + 0.5;

          // Ensure final tile is painted
          if (!s.painted[s.ballRow][s.ballCol]) {
            s.painted[s.ballRow][s.ballCol] = true;
            s.tileScale[s.ballRow][s.ballCol] = 0.25;
            s.paintedCount += 1;
            setPaintedCount(s.paintedCount);
          }

          // Impact squash & micro screen nudge
          arcadeAudio.colorWallThud(mutedRef.current);
          if (s.animDir === "left" || s.animDir === "right") {
            s.squashX = 0.72;
            s.squashY = 1.24;
            s.shakeX = s.animDir === "right" ? 3.5 : -3.5;
          } else {
            s.squashX = 1.24;
            s.squashY = 0.72;
            s.shakeY = s.animDir === "down" ? 3.5 : -3.5;
          }

          // Check 100% completion!
          if (!s.cleared && s.paintedCount >= lvl.totalFloorTiles) {
            s.cleared = true;
            setLevelCleared(true);
            const isBoss = lvl.levelNumber % 5 === 0;
            arcadeAudio.win(mutedRef.current, isBoss);
            onLiveScorePeakRef.current?.(lvl.levelNumber);
            onLevelClearedRef.current({
              mazeLevel: lvl.levelNumber,
              campaignTier: getColorMazeCampaignTier(lvl.levelNumber),
              isBoss,
              xpEarned: isBoss ? 80 : 40,
              score: lvl.levelNumber,
            });

            // Confetti burst!
            const colors = [
              "#FF2A9D",
              "#FFD014",
              "#6E44FF",
              "#00C6FF",
              "#34D399",
            ];
            for (let k = 0; k < 55; k += 1) {
              s.confetti.push({
                x: cssW / 2 + (Math.random() - 0.5) * 140,
                y: cssH * 0.44 + (Math.random() - 0.5) * 80,
                vx: (Math.random() - 0.5) * 340,
                vy: -160 - Math.random() * 240,
                w: 7 + Math.random() * 6,
                h: 5 + Math.random() * 4,
                rot: Math.random() * Math.PI * 2,
                vRot: (Math.random() - 0.5) * 10,
                color: colors[k % colors.length],
                alpha: 1,
              });
            }
          } else if (s.queuedDir) {
            const nextDir = s.queuedDir;
            s.queuedDir = null;
            triggerSlide(nextDir);
          }
        }
      }

      // Recover squash & shake smoothly
      if (dt > 0) {
        s.squashX += (1 - s.squashX) * Math.min(1, dt * 15);
        s.squashY += (1 - s.squashY) * Math.min(1, dt * 15);
        s.shakeX *= Math.pow(0.001, dt);
        s.shakeY *= Math.pow(0.001, dt);
      }

      // Compute responsive square cell size maximizing viewport fill
      const padX = 24;
      const padY = 26;
      const cellSize = Math.floor(
        Math.min((cssW - padX * 2) / lvl.cols, (cssH - padY * 2) / lvl.rows),
      );
      const boardW = cellSize * lvl.cols;
      const boardH = cellSize * lvl.rows;
      const originX = Math.floor((cssW - boardW) / 2 + s.shakeX);
      const originY = Math.floor((cssH - boardH) / 2 + s.shakeY);
      const extrudeDepth = Math.max(6, Math.round(cellSize * 0.19));

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssW, cssH);

      // 1. Draw recessed dark slate floor tiles inside maze perimeter
      for (let r = 0; r < lvl.rows; r += 1) {
        for (let c = 0; c < lvl.cols; c += 1) {
          if (lvl.walls[r][c]) continue;
          const tx = originX + c * cellSize;
          const ty = originY + r * cellSize;

          ctx.fillStyle = theme.floorBg;
          ctx.fillRect(tx, ty, cellSize + 0.5, cellSize + 0.5);

          // Crisp tile grid border
          ctx.strokeStyle = theme.floorGrid;
          ctx.lineWidth = 1;
          ctx.strokeRect(tx, ty, cellSize, cellSize);

          // Painted vibrant neon tile with smooth pop-in scale!
          if (s.painted[r][c]) {
            if (s.tileScale[r][c] < 1) {
              s.tileScale[r][c] = Math.min(1, s.tileScale[r][c] + dt * 9);
            }
            const sc = s.tileScale[r][c];
            const pad = ((1 - sc) * cellSize) / 2;
            const pGrad = ctx.createLinearGradient(
              tx,
              ty,
              tx + cellSize,
              ty + cellSize,
            );
            pGrad.addColorStop(0, theme.paintStart);
            pGrad.addColorStop(1, theme.paintEnd);
            ctx.fillStyle = pGrad;
            ctx.fillRect(
              tx + pad,
              ty + pad,
              cellSize * sc + 0.6,
              cellSize * sc + 0.6,
            );

            ctx.strokeStyle = theme.paintTileLine;
            ctx.lineWidth = 1;
            ctx.strokeRect(tx, ty, cellSize, cellSize);
          }

          // Top inner ambient shadow cast by wall above
          if (r > 0 && lvl.walls[r - 1][c]) {
            const sh = ctx.createLinearGradient(tx, ty, tx, ty + extrudeDepth);
            sh.addColorStop(0, "rgba(18, 16, 40, 0.42)");
            sh.addColorStop(1, "rgba(18, 16, 40, 0)");
            ctx.fillStyle = sh;
            ctx.fillRect(tx, ty, cellSize, extrudeDepth);
          }
        }
      }

      // 2. Draw paint splash particles in grid space
      const nextParticles: PaintParticle[] = [];
      for (const pt of s.particles) {
        if (dt > 0) {
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.alpha -= dt * 2.2;
        }
        if (pt.alpha > 0.04) {
          ctx.save();
          ctx.globalAlpha = pt.alpha;
          ctx.fillStyle = pt.color;
          ctx.beginPath();
          ctx.arc(
            originX + pt.x * cellSize,
            originY + pt.y * cellSize,
            Math.max(2, pt.radius * cellSize),
            0,
            Math.PI * 2,
          );
          ctx.fill();
          ctx.restore();
          nextParticles.push(pt);
        }
      }
      s.particles = nextParticles;

      // 3. Draw 3D Extruded White Wall Blocks (drawn top-to-bottom for clean depth!)
      for (let r = 0; r < lvl.rows; r += 1) {
        for (let c = 0; c < lvl.cols; c += 1) {
          if (!lvl.walls[r][c]) continue;
          const wx = originX + c * cellSize;
          const wy = originY + r * cellSize;
          const wallBelow = r + 1 < lvl.rows && lvl.walls[r + 1][c];

          // 3D front face bevel where wall overlooks a floor tile below
          if (!wallBelow) {
            ctx.fillStyle = "rgba(25, 22, 52, 0.24)";
            drawRoundedRect(
              ctx,
              wx + 1,
              wy + extrudeDepth + 4,
              cellSize - 2,
              cellSize,
              6,
            );
            ctx.fill();

            ctx.fillStyle = theme.wallBevel;
            drawRoundedRect(
              ctx,
              wx,
              wy + extrudeDepth,
              cellSize + 0.5,
              cellSize,
              5,
            );
            ctx.fill();
          }

          // Top crisp white cap raised slightly upward
          ctx.fillStyle = theme.wallTop;
          const radius = wallBelow ? 2 : 6;
          drawRoundedRect(
            ctx,
            wx - 0.3,
            wy - extrudeDepth * 0.35,
            cellSize + 0.6,
            cellSize + (wallBelow ? extrudeDepth * 0.5 : 0.6),
            radius,
          );
          ctx.fill();
        }
      }

      // 4. Draw Level 1 tutorial chevron hints until first swipe
      if (lvl.levelNumber === 1 && !hasSwipedOnce && !s.cleared) {
        const pulse = (Math.sin(now * 0.008) + 1) * 0.5;
        ctx.save();
        ctx.strokeStyle = `rgba(255, 255, 255, ${0.45 + pulse * 0.5})`;
        ctx.lineWidth = 3;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        const hx = originX + (s.ballCol - 1) * cellSize + cellSize * 0.5;
        const hy = originY + s.ballRow * cellSize + cellSize * 0.5;
        ctx.beginPath();
        ctx.moveTo(hx + 4, hy - 6);
        ctx.lineTo(hx - 4, hy);
        ctx.lineTo(hx + 4, hy + 6);
        ctx.stroke();
        ctx.restore();
      }

      // 5. Draw Glossy 3D Golden Sphere (with contact shadow + specular shine)
      const bx = originX + s.ballVisX * cellSize;
      const by = originY + s.ballVisY * cellSize - extrudeDepth * 0.12;
      const br = cellSize * 0.38;

      // Ground contact shadow
      ctx.save();
      ctx.fillStyle = "rgba(15, 12, 35, 0.38)";
      ctx.beginPath();
      ctx.ellipse(
        bx,
        by + br * 0.72,
        br * 0.85 * s.squashX,
        br * 0.36,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();

      ctx.translate(bx, by);
      ctx.scale(s.squashX, s.squashY);

      const ballGrad = ctx.createRadialGradient(
        -br * 0.32,
        -br * 0.34,
        br * 0.12,
        0,
        0,
        br,
      );
      ballGrad.addColorStop(0, theme.ballLight);
      ballGrad.addColorStop(0.45, theme.ballMid);
      ballGrad.addColorStop(1, theme.ballDark);

      ctx.fillStyle = ballGrad;
      ctx.beginPath();
      ctx.arc(0, 0, br, 0, Math.PI * 2);
      ctx.fill();

      // Glossy top specular dot
      ctx.fillStyle = "rgba(255, 255, 255, 0.78)";
      ctx.beginPath();
      ctx.ellipse(-br * 0.3, -br * 0.32, br * 0.24, br * 0.14, -0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 6. Confetti Celebration Particles
      const nextConfetti: ConfettiPiece[] = [];
      for (const cf of s.confetti) {
        if (dt > 0) {
          cf.vy += 420 * dt;
          cf.x += cf.vx * dt;
          cf.y += cf.vy * dt;
          cf.rot += cf.vRot * dt;
          cf.alpha -= dt * 0.45;
        }
        if (cf.alpha > 0.03 && cf.y < cssH + 40) {
          ctx.save();
          ctx.globalAlpha = Math.max(0, cf.alpha);
          ctx.translate(cf.x, cf.y);
          ctx.rotate(cf.rot);
          ctx.fillStyle = cf.color;
          ctx.fillRect(-cf.w / 2, -cf.h / 2, cf.w, cf.h);
          ctx.restore();
          nextConfetti.push(cf);
        }
      }
      s.confetti = nextConfetti;

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [hasSwipedOnce, triggerSlide]);

  // Fast low-latency swipe detection
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);

  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    swipeStartRef.current = { x: e.clientX, y: e.clientY };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events
    }
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!swipeStartRef.current) return;
    const dx = e.clientX - swipeStartRef.current.x;
    const dy = e.clientY - swipeStartRef.current.y;
    const threshold = 22;
    if (Math.abs(dx) < threshold && Math.abs(dy) < threshold) return;

    if (Math.abs(dx) >= Math.abs(dy)) {
      triggerSlide(dx > 0 ? "right" : "left");
    } else {
      triggerSlide(dy > 0 ? "down" : "up");
    }
    // Reset origin so continuous fast zig-zag swipes without lifting finger feel awesome!
    swipeStartRef.current = { x: e.clientX, y: e.clientY };
  };

  const handlePointerUp = () => {
    swipeStartRef.current = null;
  };

  const pct = Math.min(
    100,
    Math.round((paintedCount / Math.max(1, levelData.totalFloorTiles)) * 100),
  );
  const theme = levelData.theme;

  return (
    <div
      data-testid="color-maze-game"
      className="relative flex h-full w-full flex-col overflow-hidden bg-[#FAF9FF] text-[#1E1E1E] select-none"
    >
      {/* Decorative soft corner circles matching Screenshot 4 */}
      <div
        className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full opacity-15"
        style={{ backgroundColor: theme.hudAccent }}
      />
      <div
        className="pointer-events-none absolute -bottom-16 -left-16 h-52 w-52 rounded-full opacity-15"
        style={{ backgroundColor: theme.hudAccent }}
      />

      {/* Exact Screenshot 4 Top Bar: Hamburger Option | Level Pill | Restart */}
      <div className="relative z-20 flex items-center justify-between gap-2 px-3.5 pt-3">
        <GameOptionButton
          label={dict.optionButton}
          variant="purple"
          onClick={() => {
            arcadeAudio.tap(muted);
            onOpenOptions();
          }}
        />

        <div className="flex flex-col items-center">
          <div
            data-testid="color-maze-level-pill"
            className="rounded-full px-5 py-1.5 text-[15px] font-extrabold shadow-2xs"
            style={{
              backgroundColor: theme.hudPillBg,
              color: theme.hudPillText,
            }}
          >
            {dict.levelLabel} {levelNumber}
          </div>
          <div className="mt-1 h-1.5 w-24 overflow-hidden rounded-full bg-[#E5E0F8]">
            <div
              className="h-full rounded-full transition-all duration-150"
              style={{
                width: `${pct}%`,
                backgroundColor: theme.paintStart,
              }}
            />
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            arcadeAudio.tap(muted);
            initLevelState(levelData);
          }}
          aria-label={dict.restartGame}
          className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border-2 border-[#4F2CD9] border-b-[4px] bg-gradient-to-b from-[#7E5BFF] to-[#623CEB] text-white shadow-md transition hover:brightness-105 active:translate-y-0.5"
        >
          <RotateCcw className="h-4 w-4 stroke-[2.5]" />
        </button>
      </div>

      {/* Swipeable Full-Screen 3D Maze Canvas */}
      <div ref={containerRef} className="relative z-10 flex-1 overflow-hidden">
        <canvas
          ref={canvasRef}
          aria-label="Color Maze 3D canvas"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="block h-full w-full touch-none select-none"
          style={{ touchAction: "none" }}
        />

        {!hasSwipedOnce && !levelCleared && (
          <p className="pointer-events-none absolute inset-x-0 bottom-4 text-center text-[12px] font-bold tracking-wide text-[#5B3FD9]/75">
            Swipe anywhere or use Arrow keys to paint every tile!
          </p>
        )}
      </div>

      {/* Level Complete Celebration Overlay */}
      <AnimatePresence>
        {levelCleared && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 z-30 flex items-end justify-center bg-[#1E1A36]/35 p-5 pb-10 backdrop-blur-[2px] sm:items-center"
          >
            <motion.div
              initial={{ scale: 0.9, y: 24 }}
              animate={{ scale: 1, y: 0 }}
              className="w-full max-w-xs rounded-[28px] border-2 border-[#6E44FF] border-b-[6px] bg-white p-5 text-center shadow-2xl"
            >
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EAE4FF] text-[#6E44FF]">
                <Sparkles className="h-6 w-6" />
              </div>
              <h3 className="mt-2 text-[22px] font-black text-[#1E1E1E]">
                {dict.levelLabel} {levelNumber} Cleared!
              </h3>
              <p className="mt-1 text-[12px] font-semibold text-[#6E44FF]">
                +{levelNumber % 5 === 0 ? 80 : 40} XP · 100% Painted
              </p>

              <button
                type="button"
                onClick={() => {
                  arcadeAudio.tap(muted);
                  loadLevel(levelNumber + 1);
                }}
                data-testid="color-maze-next-level"
                className="mt-4 flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full border-2 border-[#4F2CD9] border-b-[5px] bg-gradient-to-b from-[#7E5BFF] to-[#623CEB] px-5 text-[15px] font-black text-white shadow-md transition hover:brightness-105"
              >
                <span>Next {dict.levelLabel} {levelNumber + 1}</span>
                <ArrowRight className="h-4 w-4 stroke-[2.5]" />
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
