"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import Matter from "matter-js";
import { Crown, RotateCcw, Sparkles } from "lucide-react";
import type { Dictionary } from "@/frontend/i18n/types";
import { arcadeAudio } from "@/frontend/lib/arcade-audio";
import type { LocalBoltProgress } from "@/frontend/lib/arcade-progress";
import {
  CAFE_ARENA_HEIGHT,
  CAFE_ARENA_WIDTH,
  CAFE_DANGER_Y,
  CAFE_DROP_Y,
  CAFE_MERGE_LEVELS,
  CAFE_MERGE_TIERS,
  CAFE_WALL_THICKNESS,
  clampDropX,
  computeCafeRunBonusXp,
  evaluateCafeMergeMilestones,
  getCafeMergeTier,
  pickNextCafeSpawnTier,
  resolveCafeMergePair,
} from "@/frontend/lib/cafe-merge";

export interface CafeMergeGameProps {
  dict: Dictionary;
  muted: boolean;
  progress: LocalBoltProgress;
  paused?: boolean;
  restartSignal?: number;
  onLevelCleared: (params: {
    level: number;
    isBoss: boolean;
    xpEarned: number;
    score: number;
  }) => void;
  onRunFinished: (params: {
    levelReached: number;
    xpEarned: number;
    score: number;
  }) => void;
  onLiveScorePeak?: (score: number) => void;
}

interface TrackedFoodBody {
  body: Matter.Body;
  tierIndex: number;
  createdAt: number;
}

interface MergeBurst {
  x: number;
  y: number;
  radius: number;
  color: string;
  alpha: number;
}

function drawFoodVector(
  ctx: CanvasRenderingContext2D,
  tierIndex: number,
  radius: number,
  angle: number,
) {
  const tier = getCafeMergeTier(tierIndex);
  ctx.save();
  ctx.rotate(angle);

  // Outer glowing dish disc
  const grad = ctx.createRadialGradient(
    -radius * 0.25,
    -radius * 0.25,
    radius * 0.15,
    0,
    0,
    radius,
  );
  grad.addColorStop(0, tier.accent);
  grad.addColorStop(1, tier.fill);

  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.lineWidth = Math.max(2, radius * 0.08);
  ctx.strokeStyle = tier.rim;
  ctx.stroke();

  // Tier-specific cute cafe / dhaba artwork
  if (tierIndex === 0) {
    // Cutting Chai glass
    const w = radius * 0.72;
    const h = radius * 0.85;
    ctx.fillStyle = "#FFFBEB";
    ctx.beginPath();
    ctx.moveTo(-w * 0.6, -h * 0.45);
    ctx.lineTo(w * 0.6, -h * 0.45);
    ctx.lineTo(w * 0.42, h * 0.55);
    ctx.lineTo(-w * 0.42, h * 0.55);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#D97706";
    ctx.fillRect(-w * 0.44, -h * 0.12, w * 0.88, h * 0.55);
  } else if (tierIndex === 1) {
    // Golden Samosa triangle
    ctx.fillStyle = "#FEF3C7";
    ctx.beginPath();
    ctx.moveTo(0, -radius * 0.62);
    ctx.lineTo(radius * 0.62, radius * 0.46);
    ctx.lineTo(-radius * 0.62, radius * 0.46);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#92400E";
    ctx.lineWidth = 1.6;
    ctx.stroke();
  } else if (tierIndex === 2) {
    // Cold Coffee with whipped top & straw
    ctx.strokeStyle = "#F472B6";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(radius * 0.15, -radius * 0.15);
    ctx.lineTo(radius * 0.38, -radius * 0.72);
    ctx.stroke();

    ctx.fillStyle = "#F5F3FF";
    ctx.beginPath();
    ctx.arc(0, -radius * 0.16, radius * 0.44, Math.PI, 0);
    ctx.fill();

    ctx.fillStyle = "#4C1D95";
    ctx.fillRect(-radius * 0.36, -radius * 0.14, radius * 0.72, radius * 0.62);
  } else if (tierIndex === 3) {
    // Cafe Burger layers
    ctx.fillStyle = "#FDBA74";
    ctx.beginPath();
    ctx.arc(0, -radius * 0.1, radius * 0.55, Math.PI, 0);
    ctx.fill();

    ctx.fillStyle = "#22C55E";
    ctx.fillRect(-radius * 0.58, -radius * 0.08, radius * 1.16, radius * 0.14);

    ctx.fillStyle = "#7C2D12";
    ctx.fillRect(-radius * 0.54, radius * 0.06, radius * 1.08, radius * 0.22);

    ctx.fillStyle = "#FDBA74";
    ctx.fillRect(-radius * 0.5, radius * 0.28, radius * 1.0, radius * 0.2);
  } else if (tierIndex === 4) {
    // Tandoori Pizza slices & toppings
    ctx.fillStyle = "#FEF08A";
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.66, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "#DC2626";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-radius * 0.64, 0);
    ctx.lineTo(radius * 0.64, 0);
    ctx.moveTo(0, -radius * 0.64);
    ctx.lineTo(0, radius * 0.64);
    ctx.stroke();

    for (const [dx, dy] of [
      [-0.28, -0.26],
      [0.26, -0.24],
      [-0.24, 0.28],
      [0.28, 0.26],
    ]) {
      ctx.fillStyle = "#EA580C";
      ctx.beginPath();
      ctx.arc(dx * radius, dy * radius, radius * 0.12, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (tierIndex === 5) {
    // Paneer Platter with golden cubes & mint garnish
    ctx.fillStyle = "#ECFDF5";
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.68, 0, Math.PI * 2);
    ctx.fill();

    const cubes = [
      [-0.32, -0.22],
      [0.14, -0.26],
      [-0.18, 0.16],
      [0.22, 0.16],
    ];
    for (const [cx, cy] of cubes) {
      ctx.fillStyle = "#F59E0B";
      ctx.fillRect(
        cx * radius,
        cy * radius,
        radius * 0.26,
        radius * 0.26,
      );
    }
    ctx.fillStyle = "#10B981";
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.16, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Grand Thali Royal Boss Tray
    ctx.fillStyle = "#FEF9C3";
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.72, 0, Math.PI * 2);
    ctx.fill();

    const katoris = [
      [0, -0.38, "#EF4444"],
      [0.36, -0.1, "#F59E0B"],
      [0.22, 0.34, "#10B981"],
      [-0.22, 0.34, "#8B5CF6"],
      [-0.36, -0.1, "#EC4899"],
    ] as const;

    for (const [kx, ky, col] of katoris) {
      ctx.fillStyle = "#FFFFFF";
      ctx.beginPath();
      ctx.arc(kx * radius, ky * radius, radius * 0.19, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(kx * radius, ky * radius, radius * 0.13, 0, Math.PI * 2);
      ctx.fill();
    }

    // Center naan / rice jewel
    ctx.fillStyle = "#FDE68A";
    ctx.beginPath();
    ctx.arc(0, 0.04 * radius, radius * 0.22, 0, Math.PI * 2);
    ctx.fill();
  }

  // Specular 3D crescent highlight on each food sphere
  ctx.save();
  ctx.rotate(-angle);
  ctx.fillStyle = "rgba(255, 255, 255, 0.36)";
  ctx.beginPath();
  ctx.ellipse(-radius * 0.28, -radius * 0.36, radius * 0.34, radius * 0.16, -0.45, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.restore();
}

export function CafeMergeGame({
  muted,
  progress,
  paused = false,
  restartSignal = 0,
  onLevelCleared,
  onRunFinished,
  onLiveScorePeak,
}: CafeMergeGameProps) {
  const pausedRef = useRef(paused);
  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<Matter.Engine | null>(null);
  const runnerRef = useRef<Matter.Runner | null>(null);
  const bodyMapRef = useRef<Map<number, TrackedFoodBody>>(new Map());
  const burstsRef = useRef<MergeBurst[]>([]);

  const [score, setScore] = useState(0);
  const [currentTier, setCurrentTier] = useState<number>(() =>
    pickNextCafeSpawnTier(),
  );
  const [nextTier, setNextTier] = useState<number>(() =>
    pickNextCafeSpawnTier(),
  );
  const [maxTierCrafted, setMaxTierCrafted] = useState(0);
  const [clearedLevels, setClearedLevels] = useState<number[]>(() => {
    const unlocked = Math.max(1, progress.highestLevel);
    const list: number[] = [];
    for (let l = 1; l < unlocked && l <= CAFE_MERGE_LEVELS.length; l += 1) {
      list.push(l);
    }
    return list;
  });
  const [banner, setBanner] = useState<string | null>(null);
  const [gameOver, setGameOver] = useState(false);
  const [runSeed, setRunSeed] = useState(0);

  const scoreRef = useRef(0);
  const maxTierRef = useRef(0);
  const clearedLevelsRef = useRef<number[]>(clearedLevels);
  const awardedLevelXpRef = useRef(0);
  const runSubmittedRef = useRef(false);
  const aimXRef = useRef<number>(CAFE_ARENA_WIDTH / 2);
  const currentTierRef = useRef<number>(currentTier);
  const nextTierRef = useRef<number>(nextTier);
  const lastDropAtRef = useRef<number>(0);
  const dangerTimerMsRef = useRef<number>(0);
  const gameOverRef = useRef<boolean>(false);
  const mutedRef = useRef<boolean>(muted);
  const bestScoreRef = useRef<number>(progress.bestScore);
  const onLiveScorePeakRef = useRef(onLiveScorePeak);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    bestScoreRef.current = progress.bestScore;
  }, [progress.bestScore]);

  useEffect(() => {
    onLiveScorePeakRef.current = onLiveScorePeak;
  }, [onLiveScorePeak]);

  useEffect(() => {
    currentTierRef.current = currentTier;
  }, [currentTier]);

  useEffect(() => {
    nextTierRef.current = nextTier;
  }, [nextTier]);

  const milestoneState = useMemo(
    () =>
      evaluateCafeMergeMilestones({
        score,
        maxTierCrafted,
        clearedLevels,
      }),
    [clearedLevels, maxTierCrafted, score],
  );

  const processMilestones = useCallback(
    (nextScore: number, nextMaxTier: number) => {
      const evaluated = evaluateCafeMergeMilestones({
        score: nextScore,
        maxTierCrafted: nextMaxTier,
        clearedLevels: clearedLevelsRef.current,
      });

      if (evaluated.newlyCleared.length > 0) {
        const updatedCleared = [
          ...clearedLevelsRef.current,
          ...evaluated.newlyCleared.map((l) => l.level),
        ];
        clearedLevelsRef.current = updatedCleared;
        setClearedLevels(updatedCleared);

        for (const lvl of evaluated.newlyCleared) {
          awardedLevelXpRef.current += lvl.xpReward;
          arcadeAudio.win(mutedRef.current, lvl.isBoss);
          setBanner(
            lvl.isBoss
              ? `👑 ${lvl.bossBadge}! +${lvl.xpReward} XP`
              : `Lv ${lvl.level} Cleared! +${lvl.xpReward} XP`,
          );
          onLevelCleared({
            level: lvl.level,
            isBoss: lvl.isBoss,
            xpEarned: lvl.xpReward,
            score: nextScore,
          });
        }
      }
    },
    [onLevelCleared],
  );

  const finalizeRun = useCallback(() => {
    if (runSubmittedRef.current) return;
    runSubmittedRef.current = true;
    const bonusXp = computeCafeRunBonusXp(
      scoreRef.current,
      awardedLevelXpRef.current,
    );
    const highestCleared =
      clearedLevelsRef.current.length > 0
        ? Math.max(...clearedLevelsRef.current)
        : 1;
    onRunFinished({
      levelReached: Math.min(CAFE_MERGE_LEVELS.length, highestCleared),
      xpEarned: bonusXp,
      score: scoreRef.current,
    });
  }, [onRunFinished]);

  const finalizeRunRef = useRef(finalizeRun);
  const processMilestonesRef = useRef(processMilestones);

  useEffect(() => {
    finalizeRunRef.current = finalizeRun;
  }, [finalizeRun]);

  useEffect(() => {
    processMilestonesRef.current = processMilestones;
  }, [processMilestones]);

  // Setup Matter.js physics engine & High-DPI render loop with strict cleanup
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = CAFE_ARENA_WIDTH * dpr;
    canvas.height = CAFE_ARENA_HEIGHT * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const { Engine, Runner, Bodies, Composite, Events } = Matter;

    const engine = Engine.create({
      gravity: { x: 0, y: 1.05, scale: 0.001 },
    });
    const runner = Runner.create();
    engineRef.current = engine;
    runnerRef.current = runner;

    const bodyMap = bodyMapRef.current;
    bodyMap.clear();
    burstsRef.current = [];
    dangerTimerMsRef.current = 0;

    // Static jar walls
    const wallOptions: Matter.IChamferableBodyDefinition = {
      isStatic: true,
      friction: 0.45,
      restitution: 0.1,
      label: "wall",
    };

    const leftWall = Bodies.rectangle(
      CAFE_WALL_THICKNESS / 2,
      CAFE_ARENA_HEIGHT / 2,
      CAFE_WALL_THICKNESS,
      CAFE_ARENA_HEIGHT,
      wallOptions,
    );
    const rightWall = Bodies.rectangle(
      CAFE_ARENA_WIDTH - CAFE_WALL_THICKNESS / 2,
      CAFE_ARENA_HEIGHT / 2,
      CAFE_WALL_THICKNESS,
      CAFE_ARENA_HEIGHT,
      wallOptions,
    );
    const floorWall = Bodies.rectangle(
      CAFE_ARENA_WIDTH / 2,
      CAFE_ARENA_HEIGHT - CAFE_WALL_THICKNESS / 2,
      CAFE_ARENA_WIDTH,
      CAFE_WALL_THICKNESS,
      wallOptions,
    );

    Composite.add(engine.world, [leftWall, rightWall, floorWall]);

    // Safeguard 2: Double-merge guard per physics collision tick
    const handleCollisionStart = (
      event: Matter.IEventCollision<Matter.Engine>,
    ) => {
      if (gameOverRef.current) return;
      const mergedIdsThisTick = new Set<number>();
      const worldBodies = new Set(Composite.allBodies(engine.world));

      for (const pair of event.pairs) {
        const { bodyA, bodyB } = pair;
        if (
          mergedIdsThisTick.has(bodyA.id) ||
          mergedIdsThisTick.has(bodyB.id)
        ) {
          continue;
        }
        if (!worldBodies.has(bodyA) || !worldBodies.has(bodyB)) {
          continue;
        }

        const trackedA = bodyMap.get(bodyA.id);
        const trackedB = bodyMap.get(bodyB.id);
        if (!trackedA || !trackedB) continue;

        const outcome = resolveCafeMergePair(
          trackedA.tierIndex,
          trackedB.tierIndex,
        );
        if (!outcome.merged) continue;

        mergedIdsThisTick.add(bodyA.id);
        mergedIdsThisTick.add(bodyB.id);
        bodyMap.delete(bodyA.id);
        bodyMap.delete(bodyB.id);
        Composite.remove(engine.world, bodyA);
        Composite.remove(engine.world, bodyB);

        const midX = (bodyA.position.x + bodyB.position.x) / 2;
        const midY = (bodyA.position.y + bodyB.position.y) / 2;

        if (outcome.nextTierIndex !== null) {
          const nextTierCfg = getCafeMergeTier(outcome.nextTierIndex);
          const clampedX = clampDropX(midX, outcome.nextTierIndex);
          const mergedBody = Bodies.circle(
            clampedX,
            Math.max(CAFE_DANGER_Y + nextTierCfg.radius, midY),
            nextTierCfg.radius,
            {
              restitution: 0.16,
              friction: 0.34,
              frictionAir: 0.012,
              density: 0.0018 + outcome.nextTierIndex * 0.00025,
              label: `tier:${outcome.nextTierIndex}`,
            },
          );
          bodyMap.set(mergedBody.id, {
            body: mergedBody,
            tierIndex: outcome.nextTierIndex,
            createdAt: Date.now(),
          });
          Composite.add(engine.world, mergedBody);

          burstsRef.current.push({
            x: clampedX,
            y: midY,
            radius: nextTierCfg.radius * 0.8,
            color: nextTierCfg.rim,
            alpha: 0.95,
          });
          arcadeAudio.mergePop(mutedRef.current, outcome.nextTierIndex);

          if (outcome.nextTierIndex > maxTierRef.current) {
            maxTierRef.current = outcome.nextTierIndex;
            setMaxTierCrafted(outcome.nextTierIndex);
          }
        } else {
          // Two Grand Thalis combined -> Royal Feast pop
          burstsRef.current.push({
            x: midX,
            y: midY,
            radius: 42,
            color: "#FDE047",
            alpha: 1,
          });
          arcadeAudio.win(mutedRef.current, true);
          setBanner("✨ Royal Grand Thali Feast! +1000 pts");
        }

        const nextScore = scoreRef.current + outcome.scoreGain;
        scoreRef.current = nextScore;
        setScore(nextScore);
        if (nextScore > bestScoreRef.current) {
          onLiveScorePeakRef.current?.(nextScore);
        }
        processMilestonesRef.current(nextScore, maxTierRef.current);
      }
    };

    Events.on(engine, "collisionStart", handleCollisionStart);
    Runner.run(runner, engine);

    let rafId: number | null = null;
    let lastFrameAt = performance.now();

    const renderFrame = (now: number) => {
      const dt = pausedRef.current ? 0 : Math.min(48, now - lastFrameAt);
      lastFrameAt = now;
      if (runnerRef.current) {
        runnerRef.current.enabled = !pausedRef.current;
      }

      // Clear & draw warm cafe counter background
      ctx.clearRect(0, 0, CAFE_ARENA_WIDTH, CAFE_ARENA_HEIGHT);
      const bgGrad = ctx.createLinearGradient(0, 0, 0, CAFE_ARENA_HEIGHT);
      bgGrad.addColorStop(0, "#FFFDF9");
      bgGrad.addColorStop(1, "#FFF2E6");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, CAFE_ARENA_WIDTH, CAFE_ARENA_HEIGHT);

      // Check danger overflow
      let dangerActive = false;
      const wallTime = Date.now();
      for (const item of bodyMap.values()) {
        const tier = getCafeMergeTier(item.tierIndex);
        if (
          wallTime - item.createdAt > 1400 &&
          item.body.position.y - tier.radius < CAFE_DANGER_Y &&
          Math.abs(item.body.velocity.y) < 1.3
        ) {
          dangerActive = true;
          break;
        }
      }

      if (!gameOverRef.current) {
        if (dangerActive) {
          dangerTimerMsRef.current += dt;
          if (dangerTimerMsRef.current >= 1500) {
            gameOverRef.current = true;
            setGameOver(true);
            arcadeAudio.lose(mutedRef.current);
            finalizeRunRef.current();
          }
        } else {
          dangerTimerMsRef.current = Math.max(
            0,
            dangerTimerMsRef.current - dt * 1.5,
          );
        }
      }

      // Danger dashed line
      ctx.save();
      ctx.setLineDash([6, 6]);
      ctx.lineWidth = dangerActive ? 2 : 1.25;
      ctx.strokeStyle = dangerActive
        ? "rgba(225, 29, 72, 0.9)"
        : "rgba(245, 89, 5, 0.35)";
      ctx.beginPath();
      ctx.moveTo(CAFE_WALL_THICKNESS, CAFE_DANGER_Y);
      ctx.lineTo(CAFE_ARENA_WIDTH - CAFE_WALL_THICKNESS, CAFE_DANGER_Y);
      ctx.stroke();
      ctx.restore();

      // Aiming dropper preview
      if (!gameOverRef.current) {
        const previewTier = getCafeMergeTier(currentTierRef.current);
        const clampedAim = clampDropX(aimXRef.current, currentTierRef.current);
        aimXRef.current = clampedAim;

        ctx.save();
        ctx.setLineDash([4, 5]);
        ctx.strokeStyle = "rgba(30, 30, 30, 0.16)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(clampedAim, CAFE_DROP_Y + previewTier.radius);
        ctx.lineTo(clampedAim, CAFE_ARENA_HEIGHT - CAFE_WALL_THICKNESS);
        ctx.stroke();
        ctx.restore();

        ctx.save();
        ctx.translate(clampedAim, CAFE_DROP_Y);
        ctx.globalAlpha = 0.92;
        drawFoodVector(ctx, currentTierRef.current, previewTier.radius, 0);
        ctx.restore();
      }

      // Render physics dishes with crisp tactile drop shadow
      for (const item of bodyMap.values()) {
        const tier = getCafeMergeTier(item.tierIndex);
        ctx.save();
        ctx.shadowColor = "rgba(30, 30, 30, 0.14)";
        ctx.shadowBlur = 5;
        ctx.shadowOffsetY = 2;
        ctx.translate(item.body.position.x, item.body.position.y);
        drawFoodVector(ctx, item.tierIndex, tier.radius, item.body.angle);
        ctx.restore();
      }

      // Merge burst animations
      const nextBursts: MergeBurst[] = [];
      for (const b of burstsRef.current) {
        ctx.save();
        ctx.globalAlpha = b.alpha;
        ctx.strokeStyle = b.color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        b.radius += 2.2;
        b.alpha -= 0.065;
        if (b.alpha > 0.04) nextBursts.push(b);
      }
      burstsRef.current = nextBursts;

      // Warm Glass Jar Borders
      ctx.fillStyle = "rgba(214, 184, 156, 0.55)";
      ctx.fillRect(0, 0, CAFE_WALL_THICKNESS, CAFE_ARENA_HEIGHT);
      ctx.fillRect(
        CAFE_ARENA_WIDTH - CAFE_WALL_THICKNESS,
        0,
        CAFE_WALL_THICKNESS,
        CAFE_ARENA_HEIGHT,
      );
      ctx.fillRect(
        0,
        CAFE_ARENA_HEIGHT - CAFE_WALL_THICKNESS,
        CAFE_ARENA_WIDTH,
        CAFE_WALL_THICKNESS,
      );

      rafId = window.requestAnimationFrame(renderFrame);
    };

    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      Events.off(engine, "collisionStart", handleCollisionStart);
      Runner.stop(runner);
      Composite.clear(engine.world, false);
      Engine.clear(engine);
      bodyMap.clear();
      engineRef.current = null;
      runnerRef.current = null;
    };
  }, [runSeed]);

  const updateAimFromPointer = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0) return;
    const rawX = ((e.clientX - rect.left) / rect.width) * CAFE_ARENA_WIDTH;
    aimXRef.current = clampDropX(rawX, currentTierRef.current);
  };

  const dropCurrentDish = () => {
    if (pausedRef.current || gameOverRef.current) return;
    const now = Date.now();
    if (now - lastDropAtRef.current < 320) return;

    const engine = engineRef.current;
    if (!engine) return;

    lastDropAtRef.current = now;
    const tierIndex = currentTierRef.current;
    const tier = getCafeMergeTier(tierIndex);
    const x = clampDropX(aimXRef.current, tierIndex);

    const body = Matter.Bodies.circle(x, CAFE_DROP_Y, tier.radius, {
      restitution: 0.16,
      friction: 0.34,
      frictionAir: 0.012,
      density: 0.0018 + tierIndex * 0.00025,
      label: `tier:${tierIndex}`,
    });

    bodyMapRef.current.set(body.id, {
      body,
      tierIndex,
      createdAt: now,
    });
    Matter.Composite.add(engine.world, body);
    arcadeAudio.place(muted, false);

    const upcoming = nextTierRef.current;
    const afterUpcoming = pickNextCafeSpawnTier();
    currentTierRef.current = upcoming;
    nextTierRef.current = afterUpcoming;
    setCurrentTier(upcoming);
    setNextTier(afterUpcoming);
  };

  const handleRestart = useCallback(() => {
    if (!runSubmittedRef.current && scoreRef.current >= 80) {
      finalizeRun();
    }
    arcadeAudio.tap(muted);
    scoreRef.current = 0;
    maxTierRef.current = 0;
    awardedLevelXpRef.current = 0;
    runSubmittedRef.current = false;
    gameOverRef.current = false;
    dangerTimerMsRef.current = 0;
    setScore(0);
    setMaxTierCrafted(0);
    setBanner(null);
    setGameOver(false);
    const first = pickNextCafeSpawnTier();
    const second = pickNextCafeSpawnTier();
    setCurrentTier(first);
    setNextTier(second);
    setRunSeed((s) => s + 1);
  }, [finalizeRun, muted]);

  const prevRestartRef = useRef(restartSignal);
  useEffect(() => {
    if (restartSignal !== prevRestartRef.current) {
      prevRestartRef.current = restartSignal;
      handleRestart();
    }
  }, [handleRestart, restartSignal]);

  const activeLvl = milestoneState.activeLevel;
  const pct = Math.min(
    100,
    Math.round((score / Math.max(1, activeLvl.targetScore)) * 100),
  );
  const nextTierObj = getCafeMergeTier(nextTier);

  return (
    <div className="space-y-2.5" data-testid="cafe-merge-game">
      {/* Level & Score HUD */}
      <div className="rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] p-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="rounded-full bg-[#FFF2EA] px-2 py-0.5 text-[10px] font-bold text-[#F55905]">
                Lv {activeLvl.level}/5
              </span>
              <span className="truncate text-[12px] font-bold text-[#1E1E1E]">
                {activeLvl.name}
              </span>
              {activeLvl.isBoss && (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-[#1E1E1E] px-1.5 py-0.5 text-[9px] font-bold text-amber-300">
                  <Crown className="h-2.5 w-2.5" />
                  BOSS
                </span>
              )}
            </div>
            <p className="mt-0.5 text-[10px] text-[#7A7A7A]">
              {activeLvl.requiresGrandThali
                ? `Reach ${activeLvl.targetScore} or craft Grand Thali`
                : `Target: ${activeLvl.targetScore} pts (+${activeLvl.xpReward} XP)`}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2.5 text-right">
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
          </div>
        </div>

        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#E6E6E6]">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#F55905] to-[#FFB800] transition-all duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {/* Controls & Next Drop Strip */}
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-3 py-1.5 text-[11px]">
        <div className="flex items-center gap-1.5">
          <span className="text-[#7A7A7A]">Next:</span>
          <span
            className="inline-flex items-center gap-1 rounded-full border border-[#E5E5E5] px-2 py-0.5 font-semibold text-[#1E1E1E]"
            style={{ backgroundColor: `${nextTierObj.rim}` }}
          >
            {nextTierObj.shortLabel}
          </span>
        </div>

        {banner ? (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
            <Sparkles className="h-3.5 w-3.5" />
            {banner}
          </span>
        ) : (
          <span className="text-[10px] text-[#7A7A7A]">
            Drag to aim · Release to drop
          </span>
        )}

        <button
          type="button"
          onClick={handleRestart}
          aria-label="Restart Cafe Merge"
          className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#E5E5E5] bg-white px-2.5 py-1 text-[10px] font-semibold text-[#1E1E1E] transition hover:bg-[#EFEFEF]"
        >
          <RotateCcw className="h-3 w-3" />
          <span>Reset</span>
        </button>
      </div>

      {/* Responsive High-DPI 3D Physics Canvas */}
      <div className="relative mx-auto w-full max-w-[380px] overflow-hidden rounded-[26px] border-2 border-[#D4A77A] border-b-[6px] bg-[#FFFDF9] shadow-[0_18px_40px_rgba(120,65,0,0.18)]">
        <canvas
          ref={canvasRef}
          aria-label="Cafe Merge physics canvas"
          onPointerDown={(e) => {
            updateAimFromPointer(e);
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // Ignore synthetic pointer events
            }
          }}
          onPointerMove={(e) => {
            if (e.buttons > 0 || e.pointerType === "mouse") {
              updateAimFromPointer(e);
            }
          }}
          onPointerUp={(e) => {
            updateAimFromPointer(e);
            dropCurrentDish();
          }}
          className="block aspect-[320/390] w-full cursor-crosshair touch-none select-none"
          style={{ touchAction: "none" }}
        />

        {gameOver && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#1E1E1E]/80 p-5 text-center backdrop-blur-xs">
            <p className="text-[18px] font-bold text-white">Kitchen Overflow!</p>
            <p className="mt-1 tabular-nums text-[13px] font-semibold text-[#FFB800]">
              Final Score: {score}
            </p>
            <button
              type="button"
              onClick={handleRestart}
              className="mt-4 inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full bg-[#F55905] px-5 text-[12px] font-semibold text-white shadow-lg hover:bg-[#E04E00]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Play Again</span>
            </button>
          </div>
        )}
      </div>

      {/* Cute Cafe Tier Ladder */}
      <div className="flex flex-wrap items-center justify-center gap-1 text-[10px]">
        {CAFE_MERGE_TIERS.map((tier, idx) => (
          <span
            key={tier.id}
            className={`rounded-full border px-2 py-0.5 font-medium ${
              idx <= maxTierCrafted
                ? "border-[#F55905]/30 bg-[#FFF2EA] text-[#8A2F07]"
                : "border-[#EBEBEB] bg-[#F7F7F7] text-[#8C8C8C]"
            }`}
          >
            {tier.shortLabel}
          </span>
        ))}
      </div>
    </div>
  );
}
