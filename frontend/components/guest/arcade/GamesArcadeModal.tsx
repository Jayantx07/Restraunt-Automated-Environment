"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Check,
  Pencil,
  Trophy,
  User,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import {
  ARCADE_GAME_SLUGS,
  type ArcadeGameSlug,
  type PlayerGameProgressDTO,
  type PlayerProfileDTO,
} from "@/backend/domain/arcade";
import type { Dictionary, Locale } from "@/frontend/i18n/types";
import {
  arcadeAudio,
  loadArcadeMuted,
  saveArcadeMuted,
} from "@/frontend/lib/arcade-audio";
import {
  applySyncedStoreCloudProgress,
  buildProgressSyncPayload,
  loadArcadeStore,
  recordStoreArcadeRun,
  recordStoreLossOrDraw,
  recordStoreMultiplayerWin,
  recordStoreSoloWin,
  recordStoreXpOnly,
  saveArcadeStore,
  type ArcadeProgressStore,
} from "@/frontend/lib/arcade-progress";
import { loadChickenRecords } from "@/frontend/lib/chicken-jump";
import { loadSavedColorMazeLevel } from "@/frontend/lib/color-maze";
import { writeLocalStorageString } from "@/frontend/lib/client-storage";
import { createSupabaseBrowserClient } from "@/frontend/lib/supabase/client";
import { LanguageSwitcher } from "@/frontend/components/ui/LanguageSwitcher";
import { FullScreenGameShell } from "@/frontend/components/guest/arcade/FullScreenGameShell";
import {
  GameCoverArt,
  type ArcadeCoverGameId,
} from "@/frontend/components/guest/arcade/GameCoverArt";
import { GameOptionsModal } from "@/frontend/components/guest/arcade/GameOptionsMenu";
import { GamerAccountModal } from "@/frontend/components/guest/arcade/GamerAccountModal";
import { useTableArcadeChannel } from "@/frontend/components/guest/arcade/useTableArcadeChannel";

const GUEST_NAME_STORAGE_KEY = "smart_dining_guest_name";

function GameLoadingFallback({ label }: { label: string }) {
  return (
    <div className="flex h-full min-h-64 w-full flex-col items-center justify-center p-6 text-center">
      <div className="h-10 w-10 animate-spin rounded-full border-[3px] border-[#F55905] border-t-transparent" />
      <p className="mt-3 text-[13px] font-bold opacity-80">{label}</p>
    </div>
  );
}

const LazyChickenJumpGame = dynamic(
  () =>
    import("@/frontend/components/guest/arcade/ChickenJumpGame").then(
      (mod) => mod.ChickenJumpGame,
    ),
  {
    ssr: false,
    loading: () => <GameLoadingFallback label="Loading Chicken Jump..." />,
  },
);

const LazyColorMazeGame = dynamic(
  () =>
    import("@/frontend/components/guest/arcade/ColorMazeGame").then(
      (mod) => mod.ColorMazeGame,
    ),
  {
    ssr: false,
    loading: () => <GameLoadingFallback label="Loading Color Maze..." />,
  },
);

const LazyTicTacToeBoltGame = dynamic(
  () =>
    import("@/frontend/components/guest/arcade/TicTacToeBoltGame").then(
      (mod) => mod.TicTacToeBoltGame,
    ),
  {
    ssr: false,
    loading: () => <GameLoadingFallback label="Loading Tic-Tac-Toe Bolt..." />,
  },
);

const LazyChessArenaGame = dynamic(
  () =>
    import("@/frontend/components/guest/arcade/ChessArenaGame").then(
      (mod) => mod.ChessArenaGame,
    ),
  {
    ssr: false,
    loading: () => <GameLoadingFallback label="Loading Chess Arena..." />,
  },
);

const LazyImposterSpyGame = dynamic(
  () =>
    import("@/frontend/components/guest/arcade/ImposterSpyGame").then(
      (mod) => mod.ImposterSpyGame,
    ),
  {
    ssr: false,
    loading: () => <GameLoadingFallback label="Loading Imposter..." />,
  },
);

const LazyDrawGuessGame = dynamic(
  () =>
    import("@/frontend/components/guest/arcade/DrawGuessGame").then(
      (mod) => mod.DrawGuessGame,
    ),
  {
    ssr: false,
    loading: () => <GameLoadingFallback label="Loading Draw & Guess..." />,
  },
);

const LazySpiceMatchGame = dynamic(
  () =>
    import("@/frontend/components/guest/arcade/SpiceMatchGame").then(
      (mod) => mod.SpiceMatchGame,
    ),
  {
    ssr: false,
    loading: () => <GameLoadingFallback label="Loading Spice Match..." />,
  },
);

const LazyCafeMergeGame = dynamic(
  () =>
    import("@/frontend/components/guest/arcade/CafeMergeGame").then(
      (mod) => mod.CafeMergeGame,
    ),
  {
    ssr: false,
    loading: () => <GameLoadingFallback label="Loading Cafe Merge..." />,
  },
);

const LazyConnectFourGame = dynamic(
  () =>
    import("@/frontend/components/guest/arcade/ConnectFourGame").then(
      (mod) => mod.ConnectFourGame,
    ),
  {
    ssr: false,
    loading: () => <GameLoadingFallback label="Loading Connect 4 Neon..." />,
  },
);

const LazyNeonStackGame = dynamic(
  () =>
    import("@/frontend/components/guest/arcade/NeonStackGame").then(
      (mod) => mod.NeonStackGame,
    ),
  {
    ssr: false,
    loading: () => <GameLoadingFallback label="Loading Neon Stack..." />,
  },
);

export interface GamesArcadeModalProps {
  dict: Dictionary;
  locale: Locale;
  onLocaleChange?: (next: Locale) => void;
  sessionId: string;
  tableLabel: string;
  guestDisplayName: string;
  onClose: () => void;
}

type ArcadeGameTab = ArcadeCoverGameId;
type ArcadeCategoryFilter = "all" | "multiplayer" | "solo" | "kids";

export function GamesArcadeModal({
  dict,
  locale,
  onLocaleChange,
  sessionId,
  tableLabel,
  guestDisplayName,
  onClose,
}: GamesArcadeModalProps) {
  const [selectedGame, setSelectedGame] = useState<ArcadeGameTab | null>(null);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [restartCounter, setRestartCounter] = useState(0);
  const [categoryFilter, setCategoryFilter] =
    useState<ArcadeCategoryFilter>("all");
  const [muted, setMuted] = useState<boolean>(() => loadArcadeMuted());
  const [arcadeStore, setArcadeStore] = useState<ArcadeProgressStore>(() =>
    loadArcadeStore(),
  );
  const [liveMergePeak, setLiveMergePeak] = useState(0);
  const [liveStackPeak, setLiveStackPeak] = useState(0);
  const [liveChickenPeak, setLiveChickenPeak] = useState(
    () => loadChickenRecords().bestMeters,
  );
  const [colorMazeLevel, setColorMazeLevel] = useState(() =>
    loadSavedColorMazeLevel(),
  );
  const [accountOpen, setAccountOpen] = useState(false);

  // Editable & persisted Guest Name shown prominently at top-left of listing
  const [customPlayerName, setCustomPlayerName] = useState<string>(() => {
    const clean = guestDisplayName.trim();
    return clean && clean !== dict.guestDefaultName ? clean : "";
  });
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState("");

  // Optional Supabase Auth Gamer Profile state
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [profile, setProfile] = useState<PlayerProfileDTO | null>(null);

  const displayName =
    profile?.gamer_tag ||
    customPlayerName.trim() ||
    guestDisplayName ||
    dict.guestDefaultName;
  const displayAvatar = profile?.avatar_emoji || "⚡";

  const totalWinsAcrossGames = useMemo(
    () =>
      Object.values(arcadeStore.games).reduce((sum, g) => sum + g.wins, 0),
    [arcadeStore.games],
  );

  const scoreSnapshot = useMemo(
    () => ({
      totalXp: arcadeStore.totalXp,
      cafeMergeBest: Math.max(
        arcadeStore.games["cafe-merge"].bestScore,
        liveMergePeak,
      ),
      neonStackBest: Math.max(
        arcadeStore.games["neon-stack"].bestScore,
        liveStackPeak,
      ),
      totalWins: totalWinsAcrossGames,
    }),
    [
      arcadeStore.games,
      arcadeStore.totalXp,
      liveMergePeak,
      liveStackPeak,
      totalWinsAcrossGames,
    ],
  );

  const lobby = useTableArcadeChannel({
    sessionId,
    displayName,
    avatarEmoji: displayAvatar,
    scoreSnapshot,
  });

  // Auto-open full-screen stage if a live 1v1 match becomes active
  const effectiveGame: ArcadeGameTab | null = lobby.activeMatch
    ? "bolt"
    : lobby.activeChessMatch
      ? "chess"
      : lobby.activeConnectFourMatch
        ? "connect4"
        : selectedGame;

  const isMultiplayerGameActive = Boolean(
    lobby.activeMatch ||
      lobby.activeChessMatch ||
      lobby.activeConnectFourMatch ||
      effectiveGame === "imposter" ||
      effectiveGame === "draw",
  );

  const syncGameToCloud = useCallback(
    async (
      token: string,
      snapshot: ArcadeProgressStore,
      slug: ArcadeGameSlug,
    ) => {
      try {
        const res = await fetch("/api/arcade/progress", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(buildProgressSyncPayload(snapshot, slug)),
        });
        if (!res.ok) return null;
        const json = (await res.json()) as {
          profile?: PlayerProfileDTO;
          progress?: PlayerGameProgressDTO;
        };
        if (json.profile) {
          setProfile(json.profile);
          setArcadeStore((curr) => {
            const merged = applySyncedStoreCloudProgress(
              curr,
              slug,
              json.profile ?? null,
              json.progress ?? null,
            );
            saveArcadeStore(merged);
            return merged;
          });
        }
        return json;
      } catch {
        return null;
      }
    },
    [],
  );

  useEffect(() => {
    let active = true;
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;

    void (async () => {
      try {
        const { data } = await supabase.auth.getSession();
        const session = data.session;
        if (!active || !session?.access_token) return;

        setAccessToken(session.access_token);
        setUserEmail(session.user?.email ?? null);

        const profRes = await fetch("/api/arcade/profile", {
          headers: { Authorization: `Bearer ${session.access_token}` },
        });
        if (!active || !profRes.ok) return;

        const profJson = (await profRes.json()) as {
          profile?: PlayerProfileDTO | null;
          progress?: PlayerGameProgressDTO[];
        };
        if (!active || !profJson.profile) return;

        setProfile(profJson.profile);
        let runningStore = loadArcadeStore();

        for (const slug of ARCADE_GAME_SLUGS) {
          const row =
            profJson.progress?.find((p) => p.game_slug === slug) ?? null;
          const gameLocal = runningStore.games[slug];
          if (gameLocal.pendingXp > 0 || gameLocal.pendingWins > 0) {
            const synced = await syncGameToCloud(
              session.access_token,
              runningStore,
              slug,
            );
            if (!active) return;
            if (synced?.profile) {
              runningStore = applySyncedStoreCloudProgress(
                runningStore,
                slug,
                synced.profile,
                synced.progress ?? null,
              );
            }
          } else if (row || profJson.profile) {
            runningStore = applySyncedStoreCloudProgress(
              runningStore,
              slug,
              profJson.profile,
              row,
            );
          }
        }

        if (active) {
          saveArcadeStore(runningStore);
          setArcadeStore(runningStore);
        }
      } catch {
        // Silent fallback to localStorage
      }
    })();

    return () => {
      active = false;
    };
  }, [syncGameToCloud]);

  const toggleMute = () => {
    setMuted((prev) => {
      const next = !prev;
      saveArcadeMuted(next);
      if (!next) arcadeAudio.tap(false);
      return next;
    });
  };

  const handleSaveCustomName = () => {
    const clean = draftName.trim().slice(0, 32);
    if (clean) {
      setCustomPlayerName(clean);
      writeLocalStorageString(GUEST_NAME_STORAGE_KEY, clean);
    }
    setEditingName(false);
    arcadeAudio.tap(muted);
  };

  const commitStoreUpdate = useCallback(
    (
      slug: ArcadeGameSlug,
      updater: (prev: ArcadeProgressStore) => ArcadeProgressStore,
      shouldSyncCloud: boolean,
    ) => {
      setArcadeStore((prev) => {
        const next = updater(prev);
        saveArcadeStore(next);
        if (shouldSyncCloud && accessToken && profile?.gamer_tag) {
          void syncGameToCloud(accessToken, next, slug);
        }
        return next;
      });
    },
    [accessToken, profile?.gamer_tag, syncGameToCloud],
  );

  // Chicken Jump handlers
  const handleChickenRunFinished = useCallback(
    (params: {
      meters: number;
      levelReached: number;
      bossesCleared: number;
      xpEarned: number;
      score: number;
    }) => {
      setLiveChickenPeak((p) => Math.max(p, params.meters));
      commitStoreUpdate(
        "chicken-jump",
        (prev) =>
          recordStoreArcadeRun(prev, "chicken-jump", {
            levelReached: params.levelReached,
            maxLevel: 10,
            bossesCleared: params.bossesCleared,
            won: params.meters >= 100,
            xpEarned: params.xpEarned,
            score: params.score,
          }),
        true,
      );
    },
    [commitStoreUpdate],
  );

  // Color Maze handlers
  const handleColorMazeCleared = useCallback(
    (params: {
      mazeLevel: number;
      campaignTier: number;
      isBoss: boolean;
      xpEarned: number;
      score: number;
    }) => {
      setColorMazeLevel(params.mazeLevel + 1);
      commitStoreUpdate(
        "color-maze",
        (prev) =>
          recordStoreSoloWin(prev, "color-maze", {
            level: params.campaignTier,
            maxLevel: 10,
            isBoss: params.isBoss,
            xpEarned: params.xpEarned,
            score: params.score,
          }),
        true,
      );
    },
    [commitStoreUpdate],
  );

  // Bolt handlers
  const handleBoltSoloWin = useCallback(
    (params: {
      level: number;
      isBoss: boolean;
      xpEarned: number;
      score: number;
    }) => {
      commitStoreUpdate(
        "tic-tac-toe-bolt",
        (prev) => recordStoreSoloWin(prev, "tic-tac-toe-bolt", params),
        true,
      );
    },
    [commitStoreUpdate],
  );

  const handleBoltPvpWin = useCallback(
    (params: { xpEarned: number; score: number }) => {
      commitStoreUpdate(
        "tic-tac-toe-bolt",
        (prev) => recordStoreMultiplayerWin(prev, "tic-tac-toe-bolt", params),
        true,
      );
    },
    [commitStoreUpdate],
  );

  const handleBoltLossOrDraw = useCallback(() => {
    commitStoreUpdate(
      "tic-tac-toe-bolt",
      (prev) => recordStoreLossOrDraw(prev, "tic-tac-toe-bolt"),
      false,
    );
  }, [commitStoreUpdate]);

  // Chess Arena handlers
  const handleChessSoloWin = useCallback(
    (params: {
      level: number;
      maxLevel: number;
      isBoss: boolean;
      xpEarned: number;
      score: number;
    }) => {
      commitStoreUpdate(
        "chess-arena",
        (prev) => recordStoreSoloWin(prev, "chess-arena", params),
        true,
      );
    },
    [commitStoreUpdate],
  );

  const handleChessMultiplayerWin = useCallback(
    (params: { xpEarned: number; score: number; isBoss?: boolean }) => {
      commitStoreUpdate(
        "chess-arena",
        (prev) => recordStoreMultiplayerWin(prev, "chess-arena", params),
        true,
      );
    },
    [commitStoreUpdate],
  );

  const handleChessLossOrDraw = useCallback(() => {
    commitStoreUpdate(
      "chess-arena",
      (prev) => recordStoreLossOrDraw(prev, "chess-arena"),
      false,
    );
  }, [commitStoreUpdate]);

  // Imposter handlers
  const handleImposterOutcome = useCallback(
    (params: {
      won: boolean;
      xpEarned: number;
      score: number;
      isClutchImposterWin?: boolean;
    }) => {
      commitStoreUpdate(
        "imposter-spy",
        (prev) => {
          if (params.won) {
            return recordStoreMultiplayerWin(prev, "imposter-spy", {
              xpEarned: params.xpEarned,
              score: params.score,
              isBoss: params.isClutchImposterWin,
            });
          }
          const reset = recordStoreLossOrDraw(prev, "imposter-spy");
          return recordStoreXpOnly(reset, "imposter-spy", {
            xpEarned: params.xpEarned,
            score: params.score,
          });
        },
        true,
      );
    },
    [commitStoreUpdate],
  );

  // Draw & Guess handlers
  const handleDrawResult = useCallback(
    (params: {
      won: boolean;
      xpEarned: number;
      score: number;
      clearedSpeedBoss?: boolean;
    }) => {
      commitStoreUpdate(
        "draw-guess",
        (prev) => {
          if (params.won) {
            return recordStoreMultiplayerWin(prev, "draw-guess", {
              xpEarned: params.xpEarned,
              score: params.score,
              isBoss: params.clearedSpeedBoss,
            });
          }
          const reset = recordStoreLossOrDraw(prev, "draw-guess");
          return recordStoreXpOnly(reset, "draw-guess", {
            xpEarned: params.xpEarned,
            score: params.score,
          });
        },
        true,
      );
    },
    [commitStoreUpdate],
  );

  // Cafe Merge handlers
  const handleCafeMergeLevelCleared = useCallback(
    (params: {
      level: number;
      isBoss: boolean;
      xpEarned: number;
      score: number;
    }) => {
      setLiveMergePeak((p) => Math.max(p, params.score));
      commitStoreUpdate(
        "cafe-merge",
        (prev) =>
          recordStoreSoloWin(prev, "cafe-merge", {
            level: params.level,
            maxLevel: 5,
            isBoss: params.isBoss,
            xpEarned: params.xpEarned,
            score: params.score,
          }),
        true,
      );
    },
    [commitStoreUpdate],
  );

  const handleCafeMergeRunFinished = useCallback(
    (params: { levelReached: number; xpEarned: number; score: number }) => {
      setLiveMergePeak((p) => Math.max(p, params.score));
      commitStoreUpdate(
        "cafe-merge",
        (prev) =>
          recordStoreArcadeRun(prev, "cafe-merge", {
            levelReached: params.levelReached,
            maxLevel: 5,
            bossesCleared: 0,
            won: false,
            xpEarned: params.xpEarned,
            score: params.score,
          }),
        true,
      );
    },
    [commitStoreUpdate],
  );

  // Connect 4 Neon handlers
  const handleConnectFourSoloWin = useCallback(
    (params: {
      level: number;
      maxLevel: number;
      isBoss: boolean;
      xpEarned: number;
      score: number;
    }) => {
      commitStoreUpdate(
        "connect-four",
        (prev) => recordStoreSoloWin(prev, "connect-four", params),
        true,
      );
    },
    [commitStoreUpdate],
  );

  const handleConnectFourMultiplayerWin = useCallback(
    (params: { xpEarned: number; score: number; isBoss?: boolean }) => {
      commitStoreUpdate(
        "connect-four",
        (prev) => recordStoreMultiplayerWin(prev, "connect-four", params),
        true,
      );
    },
    [commitStoreUpdate],
  );

  const handleConnectFourLossOrDraw = useCallback(() => {
    commitStoreUpdate(
      "connect-four",
      (prev) => recordStoreLossOrDraw(prev, "connect-four"),
      false,
    );
  }, [commitStoreUpdate]);

  // Neon Stack handlers
  const handleNeonStackRunFinished = useCallback(
    (params: {
      floors: number;
      levelReached: number;
      bossesCleared: number;
      xpEarned: number;
      score: number;
    }) => {
      setLiveStackPeak((p) => Math.max(p, params.score));
      commitStoreUpdate(
        "neon-stack",
        (prev) =>
          recordStoreArcadeRun(prev, "neon-stack", {
            levelReached: params.levelReached,
            maxLevel: 10,
            bossesCleared: params.bossesCleared,
            won: params.floors >= 5,
            xpEarned: params.xpEarned,
            score: params.score,
          }),
        true,
      );
    },
    [commitStoreUpdate],
  );

  const boltProg = arcadeStore.games["tic-tac-toe-bolt"];
  const chessProg = arcadeStore.games["chess-arena"];
  const imposterProg = arcadeStore.games["imposter-spy"];
  const drawProg = arcadeStore.games["draw-guess"];
  const cafeMergeProg = arcadeStore.games["cafe-merge"];
  const connectFourProg = arcadeStore.games["connect-four"];
  const neonStackProg = arcadeStore.games["neon-stack"];
  const chickenProg = arcadeStore.games["chicken-jump"];
  const colorMazeProg = arcadeStore.games["color-maze"];

  const shelfItems = useMemo(
    () => [
      {
        id: "chicken-jump" as const,
        label: dict.gameChickenJump,
        categories: ["solo", "kids"] as const,
        statBadge:
          Math.max(chickenProg.bestScore, liveChickenPeak) > 0
            ? `Best ${Math.max(chickenProg.bestScore, liveChickenPeak)}m`
            : "Jump & Climb",
        bossCount: chickenProg.bossesDefeated,
      },
      {
        id: "color-maze" as const,
        label: dict.gameColorMaze,
        categories: ["solo", "kids"] as const,
        statBadge: `${dict.levelLabel} ${Math.max(colorMazeProg.bestScore, colorMazeLevel)}`,
        bossCount: colorMazeProg.bossesDefeated,
      },
      {
        id: "bolt" as const,
        label: dict.gameBoltName,
        categories: ["multiplayer", "solo"] as const,
        statBadge: `Lv ${boltProg.highestLevel}/10`,
        bossCount: boltProg.bossesDefeated,
      },
      {
        id: "cafe-merge" as const,
        label: dict.gameCafeMerge,
        categories: ["solo", "kids"] as const,
        statBadge:
          cafeMergeProg.bestScore > 0
            ? `Best ${cafeMergeProg.bestScore}`
            : `Lv ${Math.min(5, cafeMergeProg.highestLevel)}/5`,
        bossCount: cafeMergeProg.bossesDefeated,
      },
      {
        id: "connect4" as const,
        label: dict.gameConnectFour,
        categories: ["multiplayer", "solo", "kids"] as const,
        statBadge: `Lv ${Math.min(6, connectFourProg.highestLevel)}/6`,
        bossCount: connectFourProg.bossesDefeated,
      },
      {
        id: "neon-stack" as const,
        label: dict.gameNeonStack,
        categories: ["solo", "kids"] as const,
        statBadge:
          neonStackProg.bestScore > 0
            ? `Best ${neonStackProg.bestScore}`
            : `Lv ${neonStackProg.highestLevel}/10`,
        bossCount: neonStackProg.bossesDefeated,
      },
      {
        id: "chess" as const,
        label: dict.gameChessArena,
        categories: ["multiplayer", "solo"] as const,
        statBadge: `Lv ${Math.min(6, chessProg.highestLevel)}/6`,
        bossCount: chessProg.bossesDefeated,
      },
      {
        id: "imposter" as const,
        label: dict.gameImposterSpy,
        categories: ["multiplayer"] as const,
        statBadge:
          imposterProg.wins > 0 ? `${imposterProg.wins}W` : "3+ Party",
        bossCount: imposterProg.bossesDefeated,
        roomBadge:
          lobby.imposterMembers.length > 0
            ? lobby.imposterMembers.length
            : undefined,
      },
      {
        id: "draw" as const,
        label: dict.gameDrawGuess,
        categories: ["multiplayer", "kids"] as const,
        statBadge:
          drawProg.bestScore > 0 ? `Best ${drawProg.bestScore}` : "Sketch",
        bossCount: drawProg.bossesDefeated,
        roomBadge:
          lobby.drawMembers.length > 0 ? lobby.drawMembers.length : undefined,
      },
      {
        id: "memory" as const,
        label: dict.gameMemoryMatch,
        categories: ["kids"] as const,
        statBadge: "4×3 Cards",
        bossCount: 0,
      },
    ],
    [
      boltProg.bossesDefeated,
      boltProg.highestLevel,
      cafeMergeProg.bestScore,
      cafeMergeProg.bossesDefeated,
      cafeMergeProg.highestLevel,
      chessProg.bossesDefeated,
      chessProg.highestLevel,
      chickenProg.bestScore,
      chickenProg.bossesDefeated,
      colorMazeLevel,
      colorMazeProg.bestScore,
      colorMazeProg.bossesDefeated,
      connectFourProg.bossesDefeated,
      connectFourProg.highestLevel,
      dict,
      drawProg.bestScore,
      drawProg.bossesDefeated,
      imposterProg.bossesDefeated,
      imposterProg.wins,
      liveChickenPeak,
      lobby.drawMembers.length,
      lobby.imposterMembers.length,
      neonStackProg.bestScore,
      neonStackProg.bossesDefeated,
      neonStackProg.highestLevel,
    ],
  );

  const visibleShelfItems = useMemo(() => {
    if (categoryFilter === "all") return shelfItems;
    return shelfItems.filter((item) =>
      (item.categories as readonly string[]).includes(categoryFilter),
    );
  }, [categoryFilter, shelfItems]);

  const activeGameTitle = useMemo(() => {
    if (!effectiveGame) return dict.arcadeCardTitle;
    return (
      shelfItems.find((item) => item.id === effectiveGame)?.label ??
      dict.arcadeCardTitle
    );
  }, [dict.arcadeCardTitle, effectiveGame, shelfItems]);

  const handleExitCurrentGame = async () => {
    arcadeAudio.tap(muted);
    setOptionsOpen(false);
    if (lobby.activeMatch) {
      await lobby.leaveMatch();
    }
    if (lobby.activeChessMatch) {
      await lobby.leaveChessMatch();
    }
    if (lobby.activeConnectFourMatch) {
      await lobby.leaveConnectFourMatch();
    }
    setSelectedGame(null);
  };

  const handleRestartCurrentGame = () => {
    arcadeAudio.tap(muted);
    setOptionsOpen(false);
    setRestartCounter((c) => c + 1);
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-[#FCF7EA] text-[#1E1E1E]"
      role="dialog"
      aria-modal="true"
      aria-label={dict.arcadeCardTitle}
      data-testid="games-arcade-modal"
    >
      {/* FULL-SCREEN ACTIVE GAME VIEW */}
      {effectiveGame ? (
        <div
          className="relative flex h-full w-full flex-col overflow-hidden"
          data-testid="arcade-fullscreen-stage"
        >
          {effectiveGame === "chicken-jump" && (
            <LazyChickenJumpGame
              dict={dict}
              muted={muted}
              progress={chickenProg}
              paused={optionsOpen}
              restartSignal={restartCounter}
              onOpenOptions={() => setOptionsOpen(true)}
              onRunFinished={handleChickenRunFinished}
              onLiveScorePeak={(peak) =>
                setLiveChickenPeak((prev) => Math.max(prev, peak))
              }
            />
          )}

          {effectiveGame === "color-maze" && (
            <LazyColorMazeGame
              dict={dict}
              muted={muted}
              progress={colorMazeProg}
              paused={optionsOpen}
              restartSignal={restartCounter}
              onOpenOptions={() => setOptionsOpen(true)}
              onLevelCleared={handleColorMazeCleared}
            />
          )}

          {effectiveGame === "bolt" && (
            <FullScreenGameShell
              theme="cyber"
              optionLabel={dict.optionButton}
              title={dict.gameBoltName}
              subtitle={`${displayName} · Lv ${boltProg.highestLevel}/10`}
              onOpenOptions={() => setOptionsOpen(true)}
            >
              <LazyTicTacToeBoltGame
                dict={dict}
                muted={muted}
                progress={boltProg}
                restartSignal={restartCounter}
                onSoloWin={handleBoltSoloWin}
                onPvpWin={handleBoltPvpWin}
                onMatchLossOrDraw={handleBoltLossOrDraw}
                lobby={lobby}
              />
            </FullScreenGameShell>
          )}

          {effectiveGame === "cafe-merge" && (
            <FullScreenGameShell
              theme="cafe"
              optionLabel={dict.optionButton}
              title={dict.gameCafeMerge}
              subtitle={`${displayName} · Best ${Math.max(cafeMergeProg.bestScore, liveMergePeak)}`}
              onOpenOptions={() => setOptionsOpen(true)}
            >
              <LazyCafeMergeGame
                dict={dict}
                muted={muted}
                progress={cafeMergeProg}
                paused={optionsOpen}
                restartSignal={restartCounter}
                onLevelCleared={handleCafeMergeLevelCleared}
                onRunFinished={handleCafeMergeRunFinished}
                onLiveScorePeak={(peak) =>
                  setLiveMergePeak((prev) => Math.max(prev, peak))
                }
              />
            </FullScreenGameShell>
          )}

          {effectiveGame === "connect4" && (
            <FullScreenGameShell
              theme="cobalt"
              optionLabel={dict.optionButton}
              title={dict.gameConnectFour}
              subtitle={`${displayName} · Lv ${Math.min(6, connectFourProg.highestLevel)}/6`}
              onOpenOptions={() => setOptionsOpen(true)}
            >
              <LazyConnectFourGame
                dict={dict}
                muted={muted}
                progress={connectFourProg}
                restartSignal={restartCounter}
                onSoloWin={handleConnectFourSoloWin}
                onMultiplayerWin={handleConnectFourMultiplayerWin}
                onLossOrDraw={handleConnectFourLossOrDraw}
                lobby={lobby}
              />
            </FullScreenGameShell>
          )}

          {effectiveGame === "neon-stack" && (
            <FullScreenGameShell
              theme="cyber"
              optionLabel={dict.optionButton}
              title={dict.gameNeonStack}
              subtitle={`${displayName} · Best ${Math.max(neonStackProg.bestScore, liveStackPeak)}`}
              onOpenOptions={() => setOptionsOpen(true)}
            >
              <LazyNeonStackGame
                dict={dict}
                muted={muted}
                progress={neonStackProg}
                paused={optionsOpen}
                restartSignal={restartCounter}
                onRunFinished={handleNeonStackRunFinished}
                onLiveScorePeak={(peak) =>
                  setLiveStackPeak((prev) => Math.max(prev, peak))
                }
              />
            </FullScreenGameShell>
          )}

          {effectiveGame === "chess" && (
            <FullScreenGameShell
              theme="walnut"
              optionLabel={dict.optionButton}
              title={dict.gameChessArena}
              subtitle={`${displayName} · Lv ${Math.min(6, chessProg.highestLevel)}/6`}
              onOpenOptions={() => setOptionsOpen(true)}
            >
              <LazyChessArenaGame
                dict={dict}
                muted={muted}
                progress={chessProg}
                restartSignal={restartCounter}
                onSoloWin={handleChessSoloWin}
                onMultiplayerWin={handleChessMultiplayerWin}
                onLossOrDraw={handleChessLossOrDraw}
                lobby={lobby}
              />
            </FullScreenGameShell>
          )}

          {effectiveGame === "imposter" && (
            <FullScreenGameShell
              theme="spy"
              optionLabel={dict.optionButton}
              title={dict.gameImposterSpy}
              subtitle={`${displayName} · ${tableLabel}`}
              onOpenOptions={() => setOptionsOpen(true)}
            >
              <LazyImposterSpyGame
                dict={dict}
                muted={muted}
                tableLabel={tableLabel}
                progress={imposterProg}
                restartSignal={restartCounter}
                onOutcome={handleImposterOutcome}
                lobby={lobby}
              />
            </FullScreenGameShell>
          )}

          {effectiveGame === "draw" && (
            <FullScreenGameShell
              theme="studio"
              optionLabel={dict.optionButton}
              title={dict.gameDrawGuess}
              subtitle={`${displayName} · ${tableLabel}`}
              onOpenOptions={() => setOptionsOpen(true)}
            >
              <LazyDrawGuessGame
                dict={dict}
                muted={muted}
                tableLabel={tableLabel}
                progress={drawProg}
                restartSignal={restartCounter}
                onSaveResult={handleDrawResult}
                lobby={lobby}
              />
            </FullScreenGameShell>
          )}

          {effectiveGame === "memory" && (
            <FullScreenGameShell
              theme="spice"
              optionLabel={dict.optionButton}
              title={dict.gameMemoryMatch}
              subtitle={displayName}
              onOpenOptions={() => setOptionsOpen(true)}
            >
              <LazySpiceMatchGame
                dict={dict}
                muted={muted}
                restartSignal={restartCounter}
              />
            </FullScreenGameShell>
          )}

          {/* Universal Hamburger Option Menu Overlay */}
          <GameOptionsModal
            open={optionsOpen}
            dict={dict}
            locale={locale}
            onLocaleChange={onLocaleChange}
            gameTitle={activeGameTitle}
            playerName={displayName}
            isMultiplayerRoom={isMultiplayerGameActive}
            canRestart={
              !lobby.activeMatch &&
              !lobby.activeChessMatch &&
              !lobby.activeConnectFourMatch
            }
            muted={muted}
            onToggleMute={toggleMute}
            onResume={() => {
              arcadeAudio.tap(muted);
              setOptionsOpen(false);
            }}
            onRestart={handleRestartCurrentGame}
            onExit={() => void handleExitCurrentGame()}
          />
        </div>
      ) : (
        /* GAME LISTING PAGE (Screenshot 3 Tactile Card Grid + Top-Left Saved User Name Heading) */
        <div className="flex h-full w-full flex-col overflow-hidden">
          {/* Top Bar: User's Name Prominent Heading at Top-Left + Controls */}
          <header className="relative z-20 flex shrink-0 items-center justify-between gap-2 border-b border-[#EFE3C6] bg-white/90 px-4 py-3 backdrop-blur-xs sm:px-6">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border-2 border-[#F5D29A] bg-[#FFF2EA] text-xl shadow-2xs">
                {displayAvatar}
              </div>

              <div className="min-w-0">
                {editingName ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleSaveCustomName();
                    }}
                    className="flex items-center gap-1"
                  >
                    <input
                      type="text"
                      autoFocus
                      maxLength={32}
                      value={draftName}
                      onChange={(e) => setDraftName(e.target.value)}
                      placeholder={dict.yourNamePlaceholder}
                      className="h-8 w-36 rounded-xl border border-[#F55905] bg-white px-2.5 text-[13px] font-bold text-[#1E1E1E] focus:outline-none"
                    />
                    <button
                      type="submit"
                      aria-label={dict.saveNameLabel}
                      className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl bg-[#1E1E1E] text-white"
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>
                  </form>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <h2
                      data-testid="arcade-user-heading"
                      className="truncate text-[17px] font-extrabold tracking-tight text-[#1E1E1E]"
                    >
                      {displayName}
                    </h2>
                    {!profile?.gamer_tag && (
                      <button
                        type="button"
                        onClick={() => {
                          setDraftName(customPlayerName || guestDisplayName);
                          setEditingName(true);
                        }}
                        aria-label={dict.editNameLabel}
                        title={dict.editNameLabel}
                        className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#F7F1E3] text-[#7A5B2B] hover:bg-[#EFE2C3]"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                )}

                <div className="mt-0.5 flex items-center gap-1.5 text-[11px] font-semibold text-[#7A6A52]">
                  <span className="rounded-full bg-[#FFF2EA] px-2 py-0.5 text-[10px] font-bold text-[#F55905]">
                    {tableLabel}
                  </span>
                  <span className="tabular-nums font-bold text-[#F55905]">
                    {arcadeStore.totalXp} XP
                  </span>
                  <span className="hidden min-[380px]:inline">
                    · {dict.arcadeCardTitle}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {onLocaleChange && (
                <LanguageSwitcher
                  locale={locale}
                  onChange={onLocaleChange}
                  variant="circle"
                />
              )}

              <button
                type="button"
                onClick={() => {
                  arcadeAudio.tap(muted);
                  setAccountOpen(true);
                }}
                data-testid="gamer-profile-trigger"
                aria-label={dict.gamerProfile}
                className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-full border border-[#E7D8B6] bg-[#FFF9EA] px-2.5 text-[11px] font-bold text-[#4E2E18] transition hover:border-[#F55905]/50"
              >
                <User className="h-3.5 w-3.5 text-[#F55905]" />
                <span className="hidden sm:inline">
                  {accessToken && profile?.gamer_tag
                    ? dict.gamerProfile
                    : dict.saveProgress}
                </span>
              </button>

              <button
                type="button"
                onClick={toggleMute}
                aria-label={muted ? dict.soundOff : dict.soundOn}
                title={muted ? dict.soundOff : dict.soundOn}
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[#E7D8B6] bg-[#FFF9EA] text-[#4E2E18] transition hover:bg-[#F5E8C8]"
              >
                {muted ? (
                  <VolumeX className="h-4 w-4 text-[#8C8C8C]" />
                ) : (
                  <Volume2 className="h-4 w-4 text-[#F55905]" />
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  arcadeAudio.tap(muted);
                  onClose();
                }}
                aria-label={dict.closeGames}
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-[#1E1E1E] text-white transition hover:bg-[#333333]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </header>

          {/* Compact Live Table Leaderboard Strip */}
          <div
            className="relative flex shrink-0 items-center gap-2 border-b border-[#EFE3C6] bg-white/70 px-4 py-2 sm:px-6"
            data-testid="live-table-leaderboard"
          >
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#FFF2EA] px-2.5 py-0.5 text-[10px] font-bold text-[#F55905]">
              <Trophy className="h-3 w-3" />
              <span>{dict.tableLeaderboardLabel}</span>
            </span>
            <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto">
              {lobby.leaderboardEntries.map((entry, idx) => (
                <div
                  key={entry.peerId}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                    entry.isSelf
                      ? "border-[#F55905]/35 bg-[#FFF2EA] text-[#1E1E1E]"
                      : "border-[#E8DEC8] bg-white text-[#5A5A5A]"
                  }`}
                >
                  <span className="font-bold text-[#F55905]">#{idx + 1}</span>
                  <span>{entry.avatarEmoji}</span>
                  <span className="max-w-24 truncate font-bold">
                    {entry.displayName}
                  </span>
                  <span className="tabular-nums text-[#5A5A5A]">
                    {entry.totalXp} XP
                  </span>
                  {entry.cafeMergeBest > 0 && (
                    <span className="tabular-nums rounded bg-amber-100 px-1 text-[9px] font-bold text-amber-800">
                      M:{entry.cafeMergeBest}
                    </span>
                  )}
                  {entry.neonStackBest > 0 && (
                    <span className="tabular-nums rounded bg-emerald-100 px-1 text-[9px] font-bold text-emerald-800">
                      S:{entry.neonStackBest}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Scrollable Card Grid Body */}
          <div className="flex-1 overflow-y-auto px-4 pb-8 pt-3.5 sm:px-6">
            <div className="mx-auto w-full max-w-5xl space-y-3.5">
              {/* Incoming Live 1v1 Challenge Banners */}
              {lobby.incomingChallenge && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#F55905]/30 bg-[#FFF2EA] px-3.5 py-2.5 text-[#1E1E1E]">
                  <div className="flex items-center gap-2 text-[12px]">
                    <span className="text-lg">
                      {lobby.incomingChallenge.fromAvatar}
                    </span>
                    <p className="font-bold">
                      {lobby.incomingChallenge.fromName} challenged you to{" "}
                      {dict.gameBoltName}!
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedGame("bolt");
                        void lobby.acceptChallenge(lobby.incomingChallenge!);
                      }}
                      className="cursor-pointer rounded-full bg-[#1E1E1E] px-3.5 py-1 text-[11px] font-bold text-white"
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void lobby.declineChallenge(lobby.incomingChallenge!)
                      }
                      className="cursor-pointer rounded-full border border-[#E5E5E5] bg-white px-3 py-1 text-[11px] font-semibold text-[#5A5A5A]"
                    >
                      Decline
                    </button>
                  </div>
                </div>
              )}

              {lobby.incomingChessChallenge && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-[#1E1E1E]">
                  <div className="flex items-center gap-2 text-[12px]">
                    <span className="text-lg">
                      {lobby.incomingChessChallenge.fromAvatar}
                    </span>
                    <p className="font-bold">
                      {lobby.incomingChessChallenge.fromName} challenged you to
                      Chess!
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedGame("chess");
                        void lobby.acceptChessChallenge(
                          lobby.incomingChessChallenge!,
                        );
                      }}
                      className="cursor-pointer rounded-full bg-[#1E1E1E] px-3.5 py-1 text-[11px] font-bold text-white"
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void lobby.declineChessChallenge(
                          lobby.incomingChessChallenge!,
                        )
                      }
                      className="cursor-pointer rounded-full border border-[#E5E5E5] bg-white px-3 py-1 text-[11px] font-semibold text-[#5A5A5A]"
                    >
                      Decline
                    </button>
                  </div>
                </div>
              )}

              {lobby.incomingConnectFourChallenge && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#F55905]/30 bg-[#FFF2EA] px-3.5 py-2.5 text-[#1E1E1E]">
                  <div className="flex items-center gap-2 text-[12px]">
                    <span className="text-lg">
                      {lobby.incomingConnectFourChallenge.fromAvatar}
                    </span>
                    <p className="font-bold">
                      {lobby.incomingConnectFourChallenge.fromName} challenged you
                      to Connect 4 Neon!
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedGame("connect4");
                        void lobby.acceptConnectFourChallenge(
                          lobby.incomingConnectFourChallenge!,
                        );
                      }}
                      className="cursor-pointer rounded-full bg-[#1E1E1E] px-3.5 py-1 text-[11px] font-bold text-white"
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void lobby.declineConnectFourChallenge(
                          lobby.incomingConnectFourChallenge!,
                        )
                      }
                      className="cursor-pointer rounded-full border border-[#E5E5E5] bg-white px-3 py-1 text-[11px] font-semibold text-[#5A5A5A]"
                    >
                      Decline
                    </button>
                  </div>
                </div>
              )}

              {/* Category Filter Pills */}
              <div
                className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-0.5"
                role="group"
                aria-label="Game categories"
                data-testid="arcade-category-pills"
              >
                {(
                  [
                    { id: "all" as const, label: dict.arcadeCategoryAll },
                    {
                      id: "multiplayer" as const,
                      label: dict.arcadeCategoryMultiplayer,
                    },
                    { id: "solo" as const, label: dict.arcadeCategorySolo },
                    { id: "kids" as const, label: dict.arcadeCategoryKids },
                  ] as const
                ).map((cat) => {
                  const selected = categoryFilter === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        arcadeAudio.tap(muted);
                        setCategoryFilter(cat.id);
                      }}
                      className={`min-h-8 shrink-0 cursor-pointer rounded-full border px-3.5 text-[12px] font-bold transition ${
                        selected
                          ? "border-[#1E1E1E] bg-[#1E1E1E] text-white shadow-xs"
                          : "border-[#E8DAC0] bg-white text-[#5A4B35] hover:border-[#F55905]/50 hover:text-[#1E1E1E]"
                      }`}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>

              {/* Screenshot 3 Tactile Cover Card Grid */}
              <div
                className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4"
                data-testid="arcade-game-cards-grid"
              >
                {visibleShelfItems.map((card) => (
                  <motion.button
                    key={card.id}
                    type="button"
                    whileHover={{ y: -3 }}
                    whileTap={{ scale: 0.97 }}
                    onClick={() => {
                      arcadeAudio.tap(muted);
                      setOptionsOpen(false);
                      setSelectedGame(card.id);
                    }}
                    data-testid={`game-card-${card.id}`}
                    className="group flex cursor-pointer flex-col overflow-hidden rounded-[22px] border-2 border-[#EFE0BF] border-b-[5px] bg-[#FFF9EB] p-2.5 text-center shadow-[0_8px_18px_rgba(120,85,20,0.08)] transition hover:border-[#F55905]/55 hover:bg-white"
                  >
                    {/* Game Cover Poster */}
                    <div className="relative aspect-[16/10] w-full overflow-hidden rounded-[14px] border border-black/10 bg-[#1E1E1E] shadow-inner">
                      <GameCoverArt gameId={card.id} />

                      {card.roomBadge ? (
                        <span className="absolute right-1.5 top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-emerald-500 px-1.5 text-[10px] font-extrabold text-white shadow-sm">
                          {card.roomBadge}
                        </span>
                      ) : null}

                      {card.bossCount > 0 && (
                        <span className="absolute left-1.5 top-1.5 inline-flex items-center gap-0.5 rounded-full bg-[#1E1E1E]/80 px-1.5 py-0.5 text-[9px] font-bold text-amber-300 backdrop-blur-xs">
                          👑 {card.bossCount}
                        </span>
                      )}
                    </div>

                    {/* Clean Centered Title & Badge (Screenshot 3 style) */}
                    <div className="mt-2 flex flex-col items-center px-1 pb-0.5">
                      <h3 className="line-clamp-1 text-[13px] font-extrabold tracking-tight text-[#3B2A1A] sm:text-[14px]">
                        {card.label}
                      </h3>
                      <span className="mt-0.5 text-[10px] font-bold text-[#9A7948]">
                        {card.statBadge}
                      </span>
                    </div>
                  </motion.button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      <AnimatePresence>
        {accountOpen && (
          <GamerAccountModal
            arcadeStore={arcadeStore}
            profile={profile}
            accessToken={accessToken}
            userEmail={userEmail}
            onClose={() => setAccountOpen(false)}
            onAuthSynced={({
              accessToken: tok,
              email,
              profile: prof,
              progressRows,
            }) => {
              setAccessToken(tok);
              setUserEmail(email);
              setProfile(prof);
              setArcadeStore((curr) => {
                let next = curr;
                for (const slug of ARCADE_GAME_SLUGS) {
                  const row =
                    progressRows.find((r) => r.game_slug === slug) ?? null;
                  next = applySyncedStoreCloudProgress(next, slug, prof, row);
                }
                saveArcadeStore(next);
                return next;
              });
            }}
            onSignedOut={() => {
              setAccessToken(null);
              setUserEmail(null);
              setProfile(null);
            }}
          />
        )}
      </AnimatePresence>
    </motion.div>
  );
}
