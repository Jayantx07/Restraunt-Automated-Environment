"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Crown, Flame, RotateCcw, Sparkles, Zap } from "lucide-react";
import type { Dictionary } from "@/frontend/i18n/types";
import { arcadeAudio } from "@/frontend/lib/arcade-audio";
import type { LocalBoltProgress } from "@/frontend/lib/arcade-progress";
import {
  computeNeonStackXp,
  getNeonStackBossesCleared,
  getNeonStackHue,
  getNeonStackLevel,
  getNeonStackSweepSpeed,
  isBossSpeedWaveFloor,
  resolveStackDrop,
  STACK_BASE_WIDTH,
  STACK_BLOCK_HEIGHT,
  STACK_HEIGHT,
  STACK_WIDTH,
} from "@/frontend/lib/neon-stack";

export interface NeonStackGameProps {
  dict: Dictionary;
  muted: boolean;
  progress: LocalBoltProgress;
  paused?: boolean;
  restartSignal?: number;
  onRunFinished: (params: {
    floors: number;
    levelReached: number;
    bossesCleared: number;
    xpEarned: number;
    score: number;
  }) => void;
  onLiveScorePeak?: (score: number) => void;
}

interface PlacedBlock {
  x: number;
  y: number;
  width: number;
  hue: number;
  isBoss: boolean;
  perfectGlow: number;
}

interface FallingSlice {
  x: number;
  y: number;
  width: number;
  vy: number;
  vx: number;
  angle: number;
  vAngle: number;
  hue: number;
  alpha: number;
}

interface FloatingCallout {
  text: string;
  x: number;
  y: number;
  color: string;
  alpha: number;
}

const BASE_FLOOR_Y = STACK_HEIGHT - 46;

export function NeonStackGame({
  muted,
  progress,
  paused = false,
  restartSignal = 0,
  onRunFinished,
  onLiveScorePeak,
}: NeonStackGameProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [floors, setFloors] = useState(0);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [gameOver, setGameOver] = useState(false);
  const [runSeed, setRunSeed] = useState(0);

  const pausedRef = useRef(paused);
  const mutedRef = useRef(muted);
  const bestScoreRef = useRef(progress.bestScore);
  const onRunFinishedRef = useRef(onRunFinished);
  const onLiveScorePeakRef = useRef(onLiveScorePeak);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    bestScoreRef.current = progress.bestScore;
  }, [progress.bestScore]);

  useEffect(() => {
    onRunFinishedRef.current = onRunFinished;
  }, [onRunFinished]);

  useEffect(() => {
    onLiveScorePeakRef.current = onLiveScorePeak;
  }, [onLiveScorePeak]);

  const gameStateRef = useRef<{
    blocks: PlacedBlock[];
    falling: FallingSlice[];
    callouts: FloatingCallout[];
    moverX: number;
    moverWidth: number;
    moverDir: 1 | -1;
    cameraOffsetY: number;
    targetCameraOffsetY: number;
    floors: number;
    score: number;
    combo: number;
    maxCombo: number;
    gameOver: boolean;
    submitted: boolean;
  }>({
    blocks: [],
    falling: [],
    callouts: [],
    moverX: 0,
    moverWidth: STACK_BASE_WIDTH,
    moverDir: 1,
    cameraOffsetY: 0,
    targetCameraOffsetY: 0,
    floors: 0,
    score: 0,
    combo: 0,
    maxCombo: 0,
    gameOver: false,
    submitted: false,
  });

  const initEngineState = useCallback(() => {
    const baseX = (STACK_WIDTH - STACK_BASE_WIDTH) / 2;
    gameStateRef.current = {
      blocks: [
        {
          x: baseX,
          y: BASE_FLOOR_Y,
          width: STACK_BASE_WIDTH,
          hue: getNeonStackHue(0),
          isBoss: false,
          perfectGlow: 0,
        },
      ],
      falling: [],
      callouts: [],
      moverX: 16,
      moverWidth: STACK_BASE_WIDTH,
      moverDir: 1,
      cameraOffsetY: 0,
      targetCameraOffsetY: 0,
      floors: 0,
      score: 0,
      combo: 0,
      maxCombo: 0,
      gameOver: false,
      submitted: false,
    };
  }, []);

  useEffect(() => {
    initEngineState();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = STACK_WIDTH * dpr;
    canvas.height = STACK_HEIGHT * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    let rafId: number | null = null;
    let lastTime = performance.now();

    const frame = (now: number) => {
      const dt = pausedRef.current
        ? 0
        : Math.min(0.04, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const s = gameStateRef.current;
      const nextFloorNum = s.floors + 1;
      const speed = getNeonStackSweepSpeed(nextFloorNum);

      // Update sliding block if active
      if (!s.gameOver && dt > 0) {
        s.moverX += s.moverDir * speed * dt;
        const minX = 8;
        const maxX = Math.max(minX + 10, STACK_WIDTH - 8 - s.moverWidth);
        if (s.moverX >= maxX) {
          s.moverX = maxX;
          s.moverDir = -1;
        } else if (s.moverX <= minX) {
          s.moverX = minX;
          s.moverDir = 1;
        }
      }

      // Smooth camera scroll
      if (dt > 0) {
        s.cameraOffsetY += (s.targetCameraOffsetY - s.cameraOffsetY) * 0.14;
      }

      // Clear background with deep 3D synthwave atmosphere
      ctx.clearRect(0, 0, STACK_WIDTH, STACK_HEIGHT);
      const bg = ctx.createLinearGradient(0, 0, 0, STACK_HEIGHT);
      const bossActive = isBossSpeedWaveFloor(nextFloorNum);
      bg.addColorStop(0, bossActive ? "#3B0D1D" : "#14162E");
      bg.addColorStop(0.55, bossActive ? "#260B17" : "#1B1E3D");
      bg.addColorStop(1, "#0B0C18");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, STACK_WIDTH, STACK_HEIGHT);

      // Twinkling parallax stars
      for (let st = 0; st < 18; st += 1) {
        const sx = (st * 67 + 23) % STACK_WIDTH;
        const sy =
          ((st * 53 + s.cameraOffsetY * 0.15) % STACK_HEIGHT + STACK_HEIGHT) %
          STACK_HEIGHT;
        ctx.fillStyle =
          st % 3 === 0
            ? "rgba(103, 232, 249, 0.35)"
            : "rgba(255, 255, 255, 0.25)";
        ctx.fillRect(sx, sy, 2, 2);
      }

      // Subtle background grid
      ctx.strokeStyle = bossActive
        ? "rgba(245, 89, 5, 0.14)"
        : "rgba(120, 145, 255, 0.08)";
      ctx.lineWidth = 1;
      for (let gx = 32; gx < STACK_WIDTH; gx += 32) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, STACK_HEIGHT);
        ctx.stroke();
      }

      ctx.save();
      ctx.translate(0, s.cameraOffsetY);

      // Draw stacked 3D extruded tower blocks
      const extrudeX = 7;
      const extrudeY = 6;
      for (let i = 0; i < s.blocks.length; i += 1) {
        const b = s.blocks[i];
        const screenY = b.y + s.cameraOffsetY;
        if (screenY > STACK_HEIGHT + 60 || screenY < -60) continue;

        const blockGrad = ctx.createLinearGradient(
          b.x,
          b.y,
          b.x + b.width,
          b.y + STACK_BLOCK_HEIGHT,
        );
        if (b.isBoss) {
          blockGrad.addColorStop(0, "#FB7185");
          blockGrad.addColorStop(1, "#F59E0B");
        } else {
          blockGrad.addColorStop(0, `hsl(${b.hue}, 94%, 64%)`);
          blockGrad.addColorStop(1, `hsl(${(b.hue + 28) % 360}, 88%, 50%)`);
        }

        // 3D right & bottom shadowed extrusion faces
        ctx.fillStyle = b.isBoss
          ? "#9F1239"
          : `hsl(${(b.hue + 14) % 360}, 75%, 28%)`;
        ctx.beginPath();
        ctx.moveTo(b.x + b.width, b.y);
        ctx.lineTo(b.x + b.width + extrudeX, b.y + extrudeY);
        ctx.lineTo(
          b.x + b.width + extrudeX,
          b.y + STACK_BLOCK_HEIGHT - 1 + extrudeY,
        );
        ctx.lineTo(b.x + extrudeX, b.y + STACK_BLOCK_HEIGHT - 1 + extrudeY);
        ctx.lineTo(b.x, b.y + STACK_BLOCK_HEIGHT - 1);
        ctx.closePath();
        ctx.fill();

        if (b.perfectGlow > 0.02) {
          ctx.save();
          ctx.shadowColor = b.isBoss ? "#FBBF24" : "#67E8F9";
          ctx.shadowBlur = 20 * b.perfectGlow;
          ctx.fillStyle = blockGrad;
          ctx.fillRect(b.x, b.y, b.width, STACK_BLOCK_HEIGHT - 1);
          ctx.restore();
          b.perfectGlow = Math.max(0, b.perfectGlow - dt * 1.8);
        } else {
          ctx.fillStyle = blockGrad;
          ctx.fillRect(b.x, b.y, b.width, STACK_BLOCK_HEIGHT - 1);
        }

        // Crisp 3D top specular highlight bevel
        ctx.fillStyle = "rgba(255, 255, 255, 0.36)";
        ctx.fillRect(b.x, b.y, b.width, 3.5);
      }

      // Draw current sweeping 3D block
      if (!s.gameOver) {
        const topBlock = s.blocks[s.blocks.length - 1];
        const activeY = topBlock.y - STACK_BLOCK_HEIGHT;
        const hue = getNeonStackHue(nextFloorNum);

        // 3D depth face on mover
        ctx.fillStyle = bossActive
          ? "#9F1239"
          : `hsl(${(hue + 14) % 360}, 75%, 30%)`;
        ctx.beginPath();
        ctx.moveTo(s.moverX + s.moverWidth, activeY);
        ctx.lineTo(s.moverX + s.moverWidth + extrudeX, activeY + extrudeY);
        ctx.lineTo(
          s.moverX + s.moverWidth + extrudeX,
          activeY + STACK_BLOCK_HEIGHT - 1 + extrudeY,
        );
        ctx.lineTo(
          s.moverX + extrudeX,
          activeY + STACK_BLOCK_HEIGHT - 1 + extrudeY,
        );
        ctx.lineTo(s.moverX, activeY + STACK_BLOCK_HEIGHT - 1);
        ctx.closePath();
        ctx.fill();

        ctx.save();
        ctx.shadowColor = bossActive
          ? "rgba(251, 113, 133, 0.85)"
          : `hsla(${hue}, 95%, 65%, 0.72)`;
        ctx.shadowBlur = 16;
        const activeGrad = ctx.createLinearGradient(
          s.moverX,
          activeY,
          s.moverX + s.moverWidth,
          activeY + STACK_BLOCK_HEIGHT,
        );
        if (bossActive) {
          activeGrad.addColorStop(0, "#FB7185");
          activeGrad.addColorStop(1, "#FBBF24");
        } else {
          activeGrad.addColorStop(0, `hsl(${hue}, 94%, 64%)`);
          activeGrad.addColorStop(1, `hsl(${(hue + 28) % 360}, 90%, 54%)`);
        }
        ctx.fillStyle = activeGrad;
        ctx.fillRect(
          s.moverX,
          activeY,
          s.moverWidth,
          STACK_BLOCK_HEIGHT - 1,
        );
        ctx.fillStyle = "rgba(255, 255, 255, 0.48)";
        ctx.fillRect(s.moverX, activeY, s.moverWidth, 3.5);
        ctx.restore();
      }

      // Draw & update sliced falling overhang pieces
      const nextFalling: FallingSlice[] = [];
      for (const f of s.falling) {
        f.vy += 880 * dt;
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        f.angle += f.vAngle * dt;
        f.alpha -= 1.25 * dt;

        if (f.alpha > 0.03 && f.y + s.cameraOffsetY < STACK_HEIGHT + 80) {
          ctx.save();
          ctx.globalAlpha = Math.max(0, f.alpha);
          ctx.translate(f.x + f.width / 2, f.y + STACK_BLOCK_HEIGHT / 2);
          ctx.rotate(f.angle);
          ctx.fillStyle = `hsl(${f.hue}, 85%, 56%)`;
          ctx.fillRect(
            -f.width / 2,
            -STACK_BLOCK_HEIGHT / 2,
            f.width,
            STACK_BLOCK_HEIGHT - 1,
          );
          ctx.restore();
          nextFalling.push(f);
        }
      }
      s.falling = nextFalling;

      // Floating callouts (PERFECT / BOSS WAVE)
      const nextCallouts: FloatingCallout[] = [];
      for (const c of s.callouts) {
        c.y -= 28 * dt;
        c.alpha -= 1.05 * dt;
        if (c.alpha > 0.04) {
          ctx.save();
          ctx.globalAlpha = Math.max(0, c.alpha);
          ctx.font = "700 13px sans-serif";
          ctx.textAlign = "center";
          ctx.fillStyle = c.color;
          ctx.fillText(c.text, c.x, c.y);
          ctx.restore();
          nextCallouts.push(c);
        }
      }
      s.callouts = nextCallouts;

      ctx.restore();

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);

    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [initEngineState, runSeed]);

  const finishRun = useCallback(() => {
    const s = gameStateRef.current;
    if (s.submitted) return;
    s.submitted = true;
    const bossesCleared = getNeonStackBossesCleared(s.floors);
    const levelReached = getNeonStackLevel(s.floors);
    const xpEarned = computeNeonStackXp({
      floorsPlaced: s.floors,
      bossesCleared,
      maxCombo: s.maxCombo,
    });
    onRunFinishedRef.current({
      floors: s.floors,
      levelReached,
      bossesCleared,
      xpEarned,
      score: s.score,
    });
  }, []);

  const handleRestart = useCallback(() => {
    if (!gameStateRef.current.submitted && gameStateRef.current.floors > 0) {
      finishRun();
    }
    arcadeAudio.tap(muted);
    setFloors(0);
    setScore(0);
    setCombo(0);
    setGameOver(false);
    setRunSeed((r) => r + 1);
  }, [finishRun, muted]);

  const prevRestartRef = useRef(restartSignal);
  useEffect(() => {
    if (restartSignal !== prevRestartRef.current) {
      prevRestartRef.current = restartSignal;
      handleRestart();
    }
  }, [handleRestart, restartSignal]);

  const handleTapDrop = () => {
    if (pausedRef.current) return;
    const s = gameStateRef.current;
    if (s.gameOver) return;

    const topBlock = s.blocks[s.blocks.length - 1];
    const nextFloorNum = s.floors + 1;
    const hue = getNeonStackHue(nextFloorNum);
    const dropY = topBlock.y - STACK_BLOCK_HEIGHT;

    const outcome = resolveStackDrop({
      targetX: topBlock.x,
      targetWidth: topBlock.width,
      moverX: s.moverX,
      moverWidth: s.moverWidth,
      combo: s.combo,
      nextFloorNumber: nextFloorNum,
    });

    if (outcome.overhang) {
      s.falling.push({
        x: outcome.overhang.x,
        y: dropY,
        width: outcome.overhang.width,
        vy: 15,
        vx: outcome.overhang.side === "left" ? -55 : 55,
        angle: 0,
        vAngle: outcome.overhang.side === "left" ? -2.4 : 2.4,
        hue,
        alpha: 0.95,
      });
    }

    if (outcome.missed) {
      s.gameOver = true;
      setGameOver(true);
      arcadeAudio.lose(mutedRef.current);
      finishRun();
      return;
    }

    s.blocks.push({
      x: outcome.placedX,
      y: dropY,
      width: outcome.placedWidth,
      hue,
      isBoss: outcome.isBossWave,
      perfectGlow: outcome.isPerfect ? 1 : 0,
    });

    s.floors = nextFloorNum;
    s.combo = outcome.nextCombo;
    s.maxCombo = Math.max(s.maxCombo, outcome.nextCombo);
    s.score += outcome.pointsEarned;
    s.moverWidth = outcome.placedWidth;

    // Alternate starting edge for next block
    const spawnLeft = nextFloorNum % 2 === 1;
    s.moverX = spawnLeft
      ? 10
      : Math.max(10, STACK_WIDTH - 10 - outcome.placedWidth);
    s.moverDir = spawnLeft ? 1 : -1;

    // Keep drop height around 55% down from top
    const desiredActiveScreenY = STACK_HEIGHT * 0.56;
    const nextScreenY = dropY - STACK_BLOCK_HEIGHT + s.targetCameraOffsetY;
    if (nextScreenY < desiredActiveScreenY) {
      s.targetCameraOffsetY += desiredActiveScreenY - nextScreenY;
    }

    if (outcome.isBossWave) {
      arcadeAudio.bossWave(mutedRef.current);
      s.callouts.push({
        text: `👑 BOSS FLOOR ${nextFloorNum}! +${outcome.pointsEarned}`,
        x: STACK_WIDTH / 2,
        y: dropY - 12,
        color: "#FDE047",
        alpha: 1,
      });
    } else if (outcome.isPerfect) {
      arcadeAudio.stackHit(mutedRef.current, outcome.nextCombo);
      s.callouts.push({
        text:
          outcome.nextCombo > 1
            ? `⚡ PERFECT ×${outcome.nextCombo}`
            : "⚡ PERFECT!",
        x: outcome.placedX + outcome.placedWidth / 2,
        y: dropY - 10,
        color: "#67E8F9",
        alpha: 1,
      });
    } else {
      arcadeAudio.stackHit(mutedRef.current, 0);
    }

    setFloors(s.floors);
    setScore(s.score);
    setCombo(s.combo);

    if (s.score > bestScoreRef.current) {
      onLiveScorePeakRef.current?.(s.score);
    }
  };

  const nextFloor = floors + 1;
  const isBossApproaching = isBossSpeedWaveFloor(nextFloor);
  const currentLevel = getNeonStackLevel(floors);
  const bossesCleared = getNeonStackBossesCleared(floors);

  return (
    <div className="space-y-2.5" data-testid="neon-stack-game">
      {/* HUD */}
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-3 py-2">
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-[#FFF2EA] px-2 py-0.5 text-[10px] font-bold text-[#F55905]">
            Lv {currentLevel}/10
          </span>
          <div>
            <p className="text-[12px] font-bold text-[#1E1E1E]">
              Floor{" "}
              <span className="tabular-nums text-[#F55905]">{floors}</span>
              {isBossApproaching && (
                <span className="ml-1.5 inline-flex items-center gap-0.5 rounded-full bg-rose-100 px-1.5 py-0.5 text-[9px] font-bold text-rose-700">
                  <Crown className="h-2.5 w-2.5" />
                  BOSS WAVE
                </span>
              )}
            </p>
            <p className="text-[10px] text-[#7A7A7A]">
              {combo > 0 ? `Combo ×${combo} active` : "Tap anywhere to drop"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 text-right">
          <div>
            <p className="text-[9px] font-semibold uppercase tracking-wider text-[#8C8C8C]">
              Score
            </p>
            <p className="tabular-nums text-[15px] font-bold text-[#F55905]">
              {score}
            </p>
          </div>
          <div>
            <p className="text-[9px] font-semibold uppercase tracking-wider text-[#8C8C8C]">
              Best
            </p>
            <p className="tabular-nums text-[13px] font-semibold text-[#1E1E1E]">
              {Math.max(progress.bestScore, score)}
            </p>
          </div>
          <button
            type="button"
            onClick={handleRestart}
            aria-label="Restart Neon Stack"
            className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full border border-[#E5E5E5] bg-white px-2.5 text-[10px] font-semibold text-[#1E1E1E] hover:bg-[#EFEFEF]"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* High-DPI 60fps 3D Canvas */}
      <div className="relative mx-auto w-full max-w-[380px] overflow-hidden rounded-[26px] border-2 border-[#3C4678] border-b-[6px] bg-[#0B0C18] shadow-[0_18px_40px_rgba(0,0,0,0.45)]">
        <canvas
          ref={canvasRef}
          aria-label="Neon Stack rhythm canvas"
          onPointerDown={(e) => {
            e.preventDefault();
            handleTapDrop();
          }}
          className="block aspect-[320/360] w-full cursor-pointer touch-none select-none"
          style={{ touchAction: "none" }}
        />

        {gameOver && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#1E1E1E]/85 p-5 text-center backdrop-blur-xs">
            <p className="text-[18px] font-bold text-white">Tower Complete!</p>
            <p className="mt-1 tabular-nums text-[13px] font-semibold text-[#FFB800]">
              Floor {floors} · Score {score}
            </p>
            {bossesCleared > 0 && (
              <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-[#FFF2EA]/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">
                <Crown className="h-3 w-3" />
                {bossesCleared} Boss Wave{bossesCleared > 1 ? "s" : ""} Cleared
              </p>
            )}
            <button
              type="button"
              onClick={handleRestart}
              className="mt-4 inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full bg-[#F55905] px-5 text-[12px] font-semibold text-white shadow-lg hover:bg-[#E04E00]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Stack Again</span>
            </button>
          </div>
        )}
      </div>

      {/* Footer stats */}
      <div className="grid grid-cols-3 gap-2 rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-3 py-2 text-center text-[11px]">
        <div className="flex items-center justify-center gap-1 text-[#5A5A5A]">
          <Flame className="h-3.5 w-3.5 text-[#F55905]" />
          <span>
            Combo <strong className="tabular-nums text-[#1E1E1E]">{combo}</strong>
          </span>
        </div>
        <div className="flex items-center justify-center gap-1 text-[#5A5A5A]">
          <Crown className="h-3.5 w-3.5 text-amber-500" />
          <span>
            Boss Waves{" "}
            <strong className="tabular-nums text-[#1E1E1E]">
              {progress.bossesDefeated}
            </strong>
          </span>
        </div>
        <div className="flex items-center justify-center gap-1 text-[#5A5A5A]">
          <Zap className="h-3.5 w-3.5 text-[#F55905]" />
          <span>
            Best{" "}
            <strong className="tabular-nums text-[#1E1E1E]">
              {Math.max(progress.bestScore, score)}
            </strong>
          </span>
        </div>
      </div>

      <p className="flex items-center justify-center gap-1 text-[10px] text-[#7A7A7A]">
        <Sparkles className="h-3 w-3 text-[#F55905]" />
        <span>Boss Speed Waves trigger every 10 floors · 5+ combos widen blocks</span>
      </p>
    </div>
  );
}
