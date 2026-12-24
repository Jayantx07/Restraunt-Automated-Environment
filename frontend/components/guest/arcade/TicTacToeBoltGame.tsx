"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  Bot,
  Crown,
  Flame,
  Lock,
  Radio,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Swords,
  Users,
  Zap,
} from "lucide-react";
import type { Dictionary } from "@/frontend/i18n/types";
import { arcadeAudio } from "@/frontend/lib/arcade-audio";
import {
  type LocalBoltProgress,
} from "@/frontend/lib/arcade-progress";
import {
  applyBoltMove,
  BOLT_CAMPAIGN_LEVELS,
  chooseBoltAiMove,
  createBoltGame,
  getCampaignLevel,
  getFadingCellIndex,
  type BoltGameMode,
  type BoltGameState,
  type TicTacToeMark,
} from "@/frontend/lib/waiting-games";
import type {
  ActivePvpMatch,
  BoltPlayVariant,
  IncomingChallenge,
  LobbyPeer,
} from "@/frontend/components/guest/arcade/useTableArcadeChannel";

export type PlayCategory = "solo" | "pvp" | "pass";

interface TicTacToeBoltGameProps {
  dict: Dictionary;
  muted: boolean;
  progress: LocalBoltProgress;
  restartSignal?: number;
  onSoloWin: (params: {
    level: number;
    isBoss: boolean;
    xpEarned: number;
    score: number;
  }) => void;
  onPvpWin: (params: { xpEarned: number; score: number }) => void;
  onMatchLossOrDraw: () => void;
  lobby: {
    connected: boolean;
    peers: LobbyPeer[];
    incomingChallenge: IncomingChallenge | null;
    outgoingToPeerId: string | null;
    activeMatch: ActivePvpMatch | null;
    lobbyNotice: string | null;
    clearNotice: () => void;
    sendChallenge: (targetPeerId: string, mode: BoltPlayVariant) => Promise<void>;
    acceptChallenge: (challenge: IncomingChallenge) => Promise<void>;
    declineChallenge: (challenge: IncomingChallenge) => Promise<void>;
    sendMove: (cellIndex: number, moveNumber: number) => Promise<void>;
    requestRematch: () => Promise<void>;
    leaveMatch: () => Promise<void>;
  };
}

export function TicTacToeBoltGame({
  dict,
  muted,
  progress,
  restartSignal = 0,
  onSoloWin,
  onPvpWin,
  onMatchLossOrDraw,
  lobby,
}: TicTacToeBoltGameProps) {
  const [playCategory, setPlayCategory] = useState<PlayCategory>("solo");
  const [selectedMode, setSelectedMode] = useState<BoltGameMode>("bolt");
  const [selectedLevelNum, setSelectedLevelNum] = useState<number>(
    progress.currentLevel,
  );
  const [pvpChallengeMode, setPvpChallengeMode] =
    useState<BoltPlayVariant>("bolt");

  // Solo state
  const levelConfig = useMemo(
    () => getCampaignLevel(selectedLevelNum),
    [selectedLevelNum],
  );
  const humanMark: TicTacToeMark = levelConfig.aiStarts ? "O" : "X";
  const aiMark: TicTacToeMark = humanMark === "X" ? "O" : "X";

  const [soloState, setSoloState] = useState<BoltGameState>(() =>
    createBoltGame({
      gridSize: getCampaignLevel(progress.currentLevel).gridSize,
      mode: getCampaignLevel(progress.currentLevel).isBoss
        ? "bolt"
        : selectedMode,
      starter: "X",
    }),
  );
  const [soloXpBanner, setSoloXpBanner] = useState<string | null>(null);
  const soloHandledEndRef = useRef<number>(0);

  // Pass & Play state
  const [passState, setPassState] = useState<BoltGameState>(() =>
    createBoltGame({ gridSize: 3, mode: "bolt", starter: "X" }),
  );

  const prevRestartRef = useRef(restartSignal);
  useEffect(() => {
    if (restartSignal !== prevRestartRef.current) {
      prevRestartRef.current = restartSignal;
      const cfg = getCampaignLevel(selectedLevelNum);
      const effectiveMode: BoltGameMode = cfg.isBoss ? "bolt" : selectedMode;
      soloHandledEndRef.current = 0;
      setSoloXpBanner(null);
      setSoloState(
        createBoltGame({
          gridSize: cfg.gridSize,
          mode: effectiveMode,
          starter: "X",
        }),
      );
      setPassState(
        createBoltGame({ gridSize: 3, mode: selectedMode, starter: "X" }),
      );
    }
  }, [restartSignal, selectedLevelNum, selectedMode]);

  // Reset solo board cleanly when level or mode changes
  const resetSoloBoard = (
    nextLevelNum: number = selectedLevelNum,
    nextMode: BoltGameMode = selectedMode,
  ) => {
    const cfg = getCampaignLevel(nextLevelNum);
    const effectiveMode: BoltGameMode = cfg.isBoss ? "bolt" : nextMode;
    soloHandledEndRef.current = 0;
    setSoloXpBanner(null);
    setSoloState(
      createBoltGame({
        gridSize: cfg.gridSize,
        mode: effectiveMode,
        starter: "X",
      }),
    );
  };

  const handleSelectLevel = (lvl: number) => {
    if (lvl > progress.highestLevel) return;
    arcadeAudio.tap(muted);
    setSelectedLevelNum(lvl);
    resetSoloBoard(lvl, selectedMode);
  };

  const handleModeChange = (nextMode: BoltGameMode) => {
    arcadeAudio.tap(muted);
    setSelectedMode(nextMode);
    if (playCategory === "solo") {
      resetSoloBoard(selectedLevelNum, nextMode);
    } else if (playCategory === "pass") {
      setPassState(createBoltGame({ gridSize: 3, mode: nextMode, starter: "X" }));
    }
  };

  // Trigger AI move asynchronously when it's AI's turn in Solo mode
  useEffect(() => {
    if (playCategory !== "solo" || lobby.activeMatch) return;
    if (soloState.winner || soloState.isDraw) return;
    if (soloState.turn !== aiMark) return;

    const timer = window.setTimeout(() => {
      const aiMove = chooseBoltAiMove(soloState, levelConfig, aiMark);
      if (aiMove === null) return;
      const next = applyBoltMove(soloState, aiMove);
      if (!next) return;

      if (next.lastExpiredCell !== null) {
        arcadeAudio.expire(muted);
      } else {
        arcadeAudio.place(muted, next.mode === "bolt");
      }
      setSoloState(next);

      if (next.winner === aiMark || next.isDraw) {
        arcadeAudio.lose(muted);
        onMatchLossOrDraw();
      }
    }, 340);

    return () => window.clearTimeout(timer);
  }, [
    aiMark,
    levelConfig,
    lobby.activeMatch,
    muted,
    onMatchLossOrDraw,
    playCategory,
    soloState,
  ]);

  const handleSoloCellTap = (idx: number) => {
    if (soloState.winner || soloState.isDraw || soloState.turn !== humanMark) {
      return;
    }
    const next = applyBoltMove(soloState, idx);
    if (!next) return;

    if (next.lastExpiredCell !== null) {
      arcadeAudio.expire(muted);
    } else {
      arcadeAudio.place(muted, next.mode === "bolt");
    }
    setSoloState(next);

    if (next.winner === humanMark && soloHandledEndRef.current !== next.moveCount) {
      soloHandledEndRef.current = next.moveCount;
      const speedBonus = Math.max(10, 120 - next.moveCount * 6);
      const score = levelConfig.xpReward * 3 + speedBonus;
      const xpEarned = levelConfig.xpReward + (levelConfig.isBoss ? 30 : 0);
      arcadeAudio.win(muted, levelConfig.isBoss);
      setSoloXpBanner(`+${xpEarned} XP · Score ${score}`);
      onSoloWin({
        level: levelConfig.level,
        isBoss: levelConfig.isBoss,
        xpEarned,
        score,
      });
    } else if (next.isDraw) {
      arcadeAudio.lose(muted);
      onMatchLossOrDraw();
    }
  };

  const handlePassCellTap = (idx: number) => {
    if (passState.winner || passState.isDraw) return;
    const next = applyBoltMove(passState, idx);
    if (!next) return;
    if (next.lastExpiredCell !== null) {
      arcadeAudio.expire(muted);
    } else {
      arcadeAudio.place(muted, next.mode === "bolt");
    }
    if (next.winner) {
      arcadeAudio.win(muted, false);
    }
    setPassState(next);
  };

  // If a live 1v1 match is active, surface it immediately in the Table 1v1 tab
  const effectiveTab: PlayCategory = lobby.activeMatch ? "pvp" : playCategory;

  return (
    <div className="space-y-2.5">
      {/* Sub-mode switcher: Solo Campaign | Table 1v1 | Pass & Play */}
      <div className="grid grid-cols-3 gap-1 rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] p-1">
        {(
          [
            {
              id: "solo" as const,
              label: dict.soloCampaign,
              icon: <Bot className="hidden h-3.5 w-3.5 shrink-0 min-[390px]:inline" />,
            },
            {
              id: "pvp" as const,
              label: dict.tableMultiplayer,
              icon: <Users className="hidden h-3.5 w-3.5 shrink-0 min-[390px]:inline" />,
              badge: lobby.peers.length > 0 ? lobby.peers.length : undefined,
            },
            {
              id: "pass" as const,
              label: dict.passAndPlay,
              icon: <Swords className="hidden h-3.5 w-3.5 shrink-0 min-[390px]:inline" />,
            },
          ] as const
        ).map((tab) => {
          const active = effectiveTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              disabled={Boolean(lobby.activeMatch && tab.id !== "pvp")}
              onClick={() => {
                arcadeAudio.tap(muted);
                setPlayCategory(tab.id);
              }}
              className={`relative flex min-h-8 cursor-pointer items-center justify-center gap-1 rounded-xl px-1.5 text-[11px] font-semibold whitespace-nowrap transition disabled:opacity-40 ${
                active
                  ? "bg-[#1E1E1E] text-white shadow-xs"
                  : "text-[#5A5A5A] hover:bg-white hover:text-[#1E1E1E]"
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
              {"badge" in tab && tab.badge ? (
                <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-[#F55905] px-1 text-[9px] font-bold text-white">
                  {tab.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* Incoming Table 1v1 Challenge Toast (visible in any sub-tab) */}
      {lobby.incomingChallenge && !lobby.activeMatch && (
        <motion.div
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#F55905]/30 bg-[#FFF2EA] px-3 py-2 text-[#1E1E1E]"
        >
          <div className="flex items-center gap-2 text-[12px]">
            <span className="text-lg">{lobby.incomingChallenge.fromAvatar}</span>
            <div>
              <p className="font-semibold">
                {lobby.incomingChallenge.fromName} challenged you!
              </p>
              <p className="text-[11px] text-[#7A7A7A]">
                Mode:{" "}
                {lobby.incomingChallenge.mode === "bolt"
                  ? "Bolt (3-Mark)"
                  : "Classic 3×3"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void lobby.acceptChallenge(lobby.incomingChallenge!)}
              className="cursor-pointer rounded-full bg-[#1E1E1E] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#333333]"
            >
              Accept
            </button>
            <button
              type="button"
              onClick={() =>
                void lobby.declineChallenge(lobby.incomingChallenge!)
              }
              className="cursor-pointer rounded-full border border-[#E5E5E5] bg-white px-3 py-1 text-[11px] font-semibold text-[#5A5A5A] hover:bg-[#F7F7F7]"
            >
              Decline
            </button>
          </div>
        </motion.div>
      )}

      {/* SOLO CAMPAIGN */}
      {effectiveTab === "solo" && (
        <div className="space-y-2.5">
          {/* Unified Campaign + Opponent + Turn HUD */}
          <div className="space-y-2 rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] p-2.5">
            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {BOLT_CAMPAIGN_LEVELS.map((lvl) => {
                const unlocked = lvl.level <= progress.highestLevel;
                const cleared =
                  lvl.level < progress.highestLevel ||
                  (lvl.level === 10 && progress.defeatedBossLevels.includes(10));
                const active = lvl.level === selectedLevelNum;

                return (
                  <button
                    key={lvl.level}
                    type="button"
                    disabled={!unlocked}
                    onClick={() => handleSelectLevel(lvl.level)}
                    className={`flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-full border px-2.5 text-[10px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-45 ${
                      active
                        ? lvl.isBoss
                          ? "border-[#F55905] bg-[#F55905] text-white shadow-xs"
                          : "border-[#1E1E1E] bg-[#1E1E1E] text-white shadow-xs"
                        : cleared
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                          : "border-[#E5E5E5] bg-white text-[#5A5A5A] hover:border-[#CCCCCC]"
                    }`}
                  >
                    {!unlocked ? (
                      <Lock className="h-2.5 w-2.5" />
                    ) : lvl.isBoss ? (
                      <Crown className="h-2.5 w-2.5 text-amber-300" />
                    ) : null}
                    <span>Lv {lvl.level}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  {levelConfig.isBoss && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#F55905] px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white">
                      <ShieldAlert className="h-2.5 w-2.5" />
                      {levelConfig.bossBadge}
                    </span>
                  )}
                  <p className="truncate text-[12px] font-bold text-[#1E1E1E]">
                    Lv {levelConfig.level}: {levelConfig.name}
                  </p>
                </div>
                <p className="text-[10px] text-[#7A7A7A]">
                  {levelConfig.subtitle} · +{levelConfig.xpReward} XP
                </p>
              </div>

              {!levelConfig.isBoss && (
                <ModePillToggle
                  mode={selectedMode}
                  boltLabel={dict.gameBoltMode}
                  classicLabel={dict.gameClassicMode}
                  onChange={handleModeChange}
                />
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E6E6E6] pt-2 text-[11px]">
              {soloState.winner === humanMark ? (
                <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                  <Sparkles className="h-3.5 w-3.5" />
                  Victory! {soloXpBanner ?? ""}
                </span>
              ) : soloState.winner === aiMark ? (
                <span className="font-semibold text-rose-600">
                  {levelConfig.name} won — rematch!
                </span>
              ) : soloState.isDraw ? (
                <span className="font-semibold text-[#5A5A5A]">
                  {dict.ticTacToeDraw}
                </span>
              ) : soloState.turn === humanMark ? (
                <span className="flex items-center gap-1 font-semibold text-[#1E1E1E]">
                  <Zap className="h-3.5 w-3.5 text-[#F55905]" />
                  Your turn ({humanMark})
                  {soloState.mode === "bolt" &&
                    getFadingCellIndex(soloState) !== null && (
                      <span className="ml-1 rounded-full bg-[#FFF2EA] px-2 py-0.5 text-[9px] font-semibold text-[#F55905]">
                        Oldest fades
                      </span>
                    )}
                </span>
              ) : (
                <span className="animate-pulse font-medium text-[#7A7A7A]">
                  {levelConfig.name} is thinking...
                </span>
              )}

              <div className="flex items-center gap-1.5">
                {soloState.winner === humanMark &&
                  levelConfig.level < 10 &&
                  levelConfig.level + 1 <= progress.highestLevel && (
                    <button
                      type="button"
                      onClick={() => handleSelectLevel(levelConfig.level + 1)}
                      className="cursor-pointer rounded-full bg-emerald-600 px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-emerald-700"
                    >
                      Next Lv {levelConfig.level + 1} →
                    </button>
                  )}
                <button
                  type="button"
                  onClick={() => {
                    arcadeAudio.tap(muted);
                    resetSoloBoard();
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#E5E5E5] bg-white px-2.5 py-1 text-[10px] font-semibold text-[#1E1E1E] hover:bg-[#EFEFEF]"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>{dict.playAgain}</span>
                </button>
              </div>
            </div>
          </div>

          <BoltVectorBoard
            state={soloState}
            disabled={
              soloState.turn !== humanMark ||
              Boolean(soloState.winner) ||
              soloState.isDraw
            }
            onCellTap={handleSoloCellTap}
          />
        </div>
      )}

      {/* TABLE 1v1 MULTIPLAYER */}
      {effectiveTab === "pvp" && (
        <div className="space-y-3">
          {lobby.activeMatch ? (
            <LivePvpBoard
              key={`${lobby.activeMatch.matchId}-${lobby.activeMatch.rematchCounter}`}
              match={lobby.activeMatch}
              dict={dict}
              muted={muted}
              onSendMove={lobby.sendMove}
              onRequestRematch={lobby.requestRematch}
              onLeaveMatch={lobby.leaveMatch}
              onPvpWin={onPvpWin}
              onMatchLossOrDraw={onMatchLossOrDraw}
            />
          ) : (
            <div className="space-y-2.5 rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[12px]">
                  <span
                    className={`h-2.5 w-2.5 rounded-full ${
                      lobby.connected
                        ? "bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.6)]"
                        : "bg-[#B0B0B0]"
                    }`}
                  />
                  <span className="font-semibold text-[#1E1E1E]">
                    Live Table Lobby
                  </span>
                  <span className="text-[11px] text-[#7A7A7A]">
                    ({lobby.peers.length} online)
                  </span>
                </div>

                <ModePillToggle
                  mode={pvpChallengeMode}
                  boltLabel={dict.gameBoltMode}
                  classicLabel={dict.gameClassicMode}
                  onChange={(m) => {
                    arcadeAudio.tap(muted);
                    setPvpChallengeMode(m);
                  }}
                />
              </div>

              {lobby.lobbyNotice && (
                <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
                  <span>{lobby.lobbyNotice}</span>
                  <button
                    type="button"
                    onClick={lobby.clearNotice}
                    className="cursor-pointer font-semibold underline"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {lobby.peers.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#D8D8D8] bg-white px-4 py-5 text-center">
                  <Radio className="mx-auto h-5 w-5 text-[#F55905]" />
                  <p className="mt-1.5 text-[12px] font-semibold text-[#1E1E1E]">
                    Waiting for tablemates to open Arcade
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-[#7A7A7A]">
                    Anyone at your table who scans the QR and opens Games Arcade
                    appears here instantly for zero-lag 1v1 matches.
                  </p>
                </div>
              ) : (
                <ul className="space-y-2">
                  {lobby.peers.map((peer) => {
                    const waiting = lobby.outgoingToPeerId === peer.peerId;
                    return (
                      <li
                        key={peer.peerId}
                        className="flex items-center justify-between gap-2 rounded-2xl border border-[#EBEBEB] bg-white px-3 py-2"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#FFF2EA] text-base">
                            {peer.avatarEmoji}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-[12px] font-semibold text-[#1E1E1E]">
                              {peer.displayName}
                            </p>
                            <p className="text-[10px] text-[#7A7A7A]">
                              {peer.status === "in_match"
                                ? "In a match"
                                : "Ready to play"}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={waiting || peer.status === "in_match"}
                          onClick={() => {
                            arcadeAudio.tap(muted);
                            void lobby.sendChallenge(peer.peerId, pvpChallengeMode);
                          }}
                          className="shrink-0 cursor-pointer rounded-full bg-[#1E1E1E] px-3.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-[#333333] disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {waiting ? "Invited..." : "Challenge"}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </div>
      )}

      {/* PASS & PLAY */}
      {effectiveTab === "pass" && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-3 py-2">
            <div className="text-[12px] font-semibold text-[#1E1E1E]">
              {passState.winner ? (
                <span className="text-emerald-700">
                  {passState.winner} {dict.ticTacToeWinsSuffix}
                </span>
              ) : passState.isDraw ? (
                <span className="text-[#5A5A5A]">{dict.ticTacToeDraw}</span>
              ) : (
                <span>
                  {dict.ticTacToeTurnPrefix}{" "}
                  <span
                    className={
                      passState.turn === "X"
                        ? "font-bold text-[#F55905]"
                        : "font-bold text-sky-600"
                    }
                  >
                    {passState.turn}
                  </span>
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <ModePillToggle
                mode={selectedMode}
                boltLabel={dict.gameBoltMode}
                classicLabel={dict.gameClassicMode}
                onChange={handleModeChange}
              />
              <button
                type="button"
                onClick={() => {
                  arcadeAudio.tap(muted);
                  setPassState(
                    createBoltGame({
                      gridSize: 3,
                      mode: selectedMode,
                      starter: "X",
                    }),
                  );
                }}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#E5E5E5] bg-white px-2.5 py-1 text-[10px] font-semibold text-[#1E1E1E] hover:bg-[#EFEFEF]"
              >
                <RotateCcw className="h-3 w-3" />
                <span>{dict.playAgain}</span>
              </button>
            </div>
          </div>

          <BoltVectorBoard
            state={passState}
            disabled={Boolean(passState.winner) || passState.isDraw}
            onCellTap={handlePassCellTap}
          />
        </div>
      )}

      {/* Streak & Boss Badges Footer */}
      <div className="grid grid-cols-3 gap-2 rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-3 py-2 text-center text-[11px]">
        <div className="flex items-center justify-center gap-1 text-[#5A5A5A]">
          <Flame className="h-3.5 w-3.5 text-[#F55905]" />
          <span>
            Streak <strong className="tabular-nums text-[#1E1E1E]">{progress.winStreak}</strong>
          </span>
        </div>
        <div className="flex items-center justify-center gap-1 text-[#5A5A5A]">
          <Crown className="h-3.5 w-3.5 text-amber-500" />
          <span>
            Bosses{" "}
            <strong className="tabular-nums text-[#1E1E1E]">
              {progress.bossesDefeated}/2
            </strong>
          </span>
        </div>
        <div className="flex items-center justify-center gap-1 text-[#5A5A5A]">
          <Zap className="h-3.5 w-3.5 text-[#F55905]" />
          <span>
            Wins <strong className="tabular-nums text-[#1E1E1E]">{progress.wins}</strong>
          </span>
        </div>
      </div>
    </div>
  );
}

function LivePvpBoard({
  match,
  dict,
  muted,
  onSendMove,
  onRequestRematch,
  onLeaveMatch,
  onPvpWin,
  onMatchLossOrDraw,
}: {
  match: ActivePvpMatch;
  dict: Dictionary;
  muted: boolean;
  onSendMove: (cellIndex: number, moveNumber: number) => Promise<void>;
  onRequestRematch: () => Promise<void>;
  onLeaveMatch: () => Promise<void>;
  onPvpWin: (params: { xpEarned: number; score: number }) => void;
  onMatchLossOrDraw: () => void;
}) {
  const [localMoves, setLocalMoves] = useState<
    Array<{ cellIndex: number; moveNumber: number }>
  >([]);
  const awardedOutcomeRef = useRef(false);

  const gameState = useMemo(() => {
    const combined = [...localMoves, ...match.remoteMoves].sort(
      (a, b) => a.moveNumber - b.moveNumber,
    );
    let current = createBoltGame({
      gridSize: 3,
      mode: match.mode,
      starter: match.starterMark,
    });
    for (const mv of combined) {
      const next = applyBoltMove(current, mv.cellIndex);
      if (next) current = next;
    }
    return current;
  }, [localMoves, match.mode, match.remoteMoves, match.starterMark]);

  useEffect(() => {
    if (awardedOutcomeRef.current) return;
    if (gameState.winner === match.myMark) {
      awardedOutcomeRef.current = true;
      arcadeAudio.win(muted, false);
      onPvpWin({ xpEarned: 80, score: 250 });
    } else if (gameState.winner || gameState.isDraw) {
      awardedOutcomeRef.current = true;
      arcadeAudio.lose(muted);
      onMatchLossOrDraw();
    }
  }, [
    gameState.isDraw,
    gameState.winner,
    match.myMark,
    muted,
    onMatchLossOrDraw,
    onPvpWin,
  ]);

  const isMyTurn =
    !gameState.winner &&
    !gameState.isDraw &&
    !match.opponentLeft &&
    gameState.turn === match.myMark;

  const handleTap = (cellIndex: number) => {
    if (!isMyTurn) return;
    const next = applyBoltMove(gameState, cellIndex);
    if (!next) return;
    if (next.lastExpiredCell !== null) {
      arcadeAudio.expire(muted);
    } else {
      arcadeAudio.place(muted, next.mode === "bolt");
    }
    const moveNumber = gameState.moveCount + 1;
    setLocalMoves((prev) => [...prev, { cellIndex, moveNumber }]);
    void onSendMove(cellIndex, moveNumber);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-3 py-2 text-[12px]">
        <div className="flex items-center gap-2">
          <span className="text-lg">{match.opponent.avatarEmoji}</span>
          <div>
            <p className="font-semibold text-[#1E1E1E]">
              vs {match.opponent.displayName}
            </p>
            <p className="text-[10px] text-[#7A7A7A]">
              You are <strong>{match.myMark}</strong> ·{" "}
              {match.mode === "bolt" ? "Bolt (3-Mark)" : "Classic 3×3"}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void onLeaveMatch()}
          className="cursor-pointer rounded-full border border-[#E5E5E5] bg-white px-3 py-1 text-[11px] font-semibold text-[#1E1E1E] hover:bg-[#EFEFEF]"
        >
          Leave
        </button>
      </div>

      <div className="flex items-center justify-between rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-3 py-2 text-[12px]">
        {match.opponentLeft ? (
          <span className="font-semibold text-amber-700">
            {match.opponent.displayName} left the match.
          </span>
        ) : gameState.winner === match.myMark ? (
          <span className="font-semibold text-emerald-700">
            You won! +80 XP
          </span>
        ) : gameState.winner ? (
          <span className="font-semibold text-rose-600">
            {match.opponent.displayName} won!
          </span>
        ) : gameState.isDraw ? (
          <span className="font-semibold text-[#5A5A5A]">
            {dict.ticTacToeDraw}
          </span>
        ) : isMyTurn ? (
          <span className="font-semibold text-[#F55905]">
            Your turn ({match.myMark})
          </span>
        ) : (
          <span className="animate-pulse font-medium text-[#7A7A7A]">
            Waiting for {match.opponent.displayName}...
          </span>
        )}

        {(gameState.winner || gameState.isDraw) && !match.opponentLeft && (
          <button
            type="button"
            onClick={() => {
              arcadeAudio.tap(muted);
              void onRequestRematch();
            }}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#1E1E1E] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#333333]"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Rematch</span>
          </button>
        )}
      </div>

      <BoltVectorBoard
        state={gameState}
        disabled={!isMyTurn}
        onCellTap={handleTap}
      />
    </div>
  );
}

function ModePillToggle({
  mode,
  boltLabel,
  classicLabel,
  onChange,
}: {
  mode: BoltGameMode;
  boltLabel: string;
  classicLabel: string;
  onChange: (mode: BoltGameMode) => void;
}) {
  return (
    <div className="inline-flex rounded-full border border-[#E5E5E5] bg-white p-0.5 text-[10px] font-semibold">
      <button
        type="button"
        onClick={() => onChange("bolt")}
        className={`cursor-pointer rounded-full px-2.5 py-0.5 transition ${
          mode === "bolt"
            ? "bg-[#F55905] text-white"
            : "text-[#7A7A7A] hover:text-[#1E1E1E]"
        }`}
      >
        {boltLabel}
      </button>
      <button
        type="button"
        onClick={() => onChange("classic")}
        className={`cursor-pointer rounded-full px-2.5 py-0.5 transition ${
          mode === "classic"
            ? "bg-[#1E1E1E] text-white"
            : "text-[#7A7A7A] hover:text-[#1E1E1E]"
        }`}
      >
        {classicLabel}
      </button>
    </div>
  );
}

function BoltVectorBoard({
  state,
  disabled,
  onCellTap,
}: {
  state: BoltGameState;
  disabled: boolean;
  onCellTap: (index: number) => void;
}) {
  const fadingCell = getFadingCellIndex(state);
  const winSet = new Set(state.winningLine ?? []);
  const gridCols =
    state.gridSize === 4
      ? "grid-cols-4 max-w-[330px]"
      : "grid-cols-3 max-w-[310px]";
  const cellHeight = state.gridSize === 4 ? "h-[70px]" : "h-[92px]";

  return (
    <div
      className={`mx-auto grid w-full gap-2.5 rounded-[28px] border-2 border-[#3C4678] border-b-[7px] bg-gradient-to-b from-[#202646] to-[#151930] p-3.5 shadow-[0_18px_40px_rgba(0,0,0,0.45)] ${gridCols}`}
    >
      {state.board.map((cell, idx) => {
        const isWinning = winSet.has(idx);
        const isFading = fadingCell === idx;

        return (
          <motion.button
            key={idx}
            type="button"
            whileTap={{ scale: 0.92 }}
            onClick={() => onCellTap(idx)}
            disabled={disabled || cell !== null}
            aria-label={`Cell ${idx + 1}${cell ? `: ${cell}` : ""}${isFading ? " (fading next)" : ""}`}
            className={`relative flex cursor-pointer items-center justify-center rounded-2xl border-2 border-b-[5px] transition ${cellHeight} ${
              isWinning
                ? "border-emerald-400 bg-gradient-to-b from-emerald-500/30 to-emerald-700/30 shadow-[0_0_20px_rgba(16,185,129,0.55)]"
                : isFading
                  ? "border-dashed border-[#F55905] bg-[#3B1E18] shadow-[inset_0_0_16px_rgba(245,89,5,0.3)]"
                  : cell !== null
                    ? "border-[#4A5590] bg-gradient-to-b from-[#2D3663] to-[#22284B] shadow-[inset_0_2px_4px_rgba(255,255,255,0.12)]"
                    : "border-[#394270] bg-gradient-to-b from-[#262E54] to-[#1D2342] hover:border-[#F55905]/70 hover:from-[#2E3764]"
            }`}
          >
            {cell === "X" && <VectorMarkX faded={isFading} />}
            {cell === "O" && <VectorMarkO faded={isFading} />}

            {isFading && (
              <span className="absolute bottom-1 rounded-full bg-[#F55905]/30 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider text-[#FFB488]">
                Fading
              </span>
            )}
          </motion.button>
        );
      })}
    </div>
  );
}

function VectorMarkX({ faded }: { faded: boolean }) {
  return (
    <motion.svg
      initial={{ scale: 0.5, opacity: 0 }}
      animate={{ scale: 1, opacity: faded ? 0.45 : 1 }}
      transition={{ type: "spring", stiffness: 520, damping: 28 }}
      viewBox="0 0 36 36"
      className="h-8 w-8"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="bolt-x-grad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#F55905" />
          <stop offset="100%" stopColor="#FB923C" />
        </linearGradient>
      </defs>
      <path
        d="M8 8 L28 28 M28 8 L8 28"
        stroke="url(#bolt-x-grad)"
        strokeWidth="4.4"
        strokeLinecap="round"
        fill="none"
      />
    </motion.svg>
  );
}

function VectorMarkO({ faded }: { faded: boolean }) {
  return (
    <motion.svg
      initial={{ scale: 0.5, opacity: 0 }}
      animate={{ scale: 1, opacity: faded ? 0.45 : 1 }}
      transition={{ type: "spring", stiffness: 520, damping: 28 }}
      viewBox="0 0 36 36"
      className="h-8 w-8"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="bolt-o-grad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#0284C7" />
          <stop offset="100%" stopColor="#38BDF8" />
        </linearGradient>
      </defs>
      <circle
        cx="18"
        cy="18"
        r="10"
        stroke="url(#bolt-o-grad)"
        strokeWidth="4.4"
        fill="none"
      />
    </motion.svg>
  );
}
