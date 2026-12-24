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
} from "lucide-react";
import type { Dictionary } from "@/frontend/i18n/types";
import { arcadeAudio } from "@/frontend/lib/arcade-audio";
import type { LocalBoltProgress } from "@/frontend/lib/arcade-progress";
import {
  C4_COLS,
  C4_ROWS,
  checkConnectFourWinner,
  chooseConnectFourAiMove,
  CONNECT_FOUR_CAMPAIGN_LEVELS,
  createConnectFourBoard,
  dropConnectFourDisc,
  getAvailableDropRow,
  getConnectFourLevel,
  isConnectFourDraw,
  type ConnectFourCell,
  type ConnectFourColor,
} from "@/frontend/lib/connect-four";
import type {
  ActiveConnectFourMatch,
  IncomingConnectFourChallenge,
  LobbyPeer,
} from "@/frontend/components/guest/arcade/useTableArcadeChannel";

type ConnectFourTab = "solo" | "pvp" | "pass";

export interface ConnectFourGameProps {
  dict: Dictionary;
  muted: boolean;
  progress: LocalBoltProgress;
  restartSignal?: number;
  onSoloWin: (params: {
    level: number;
    maxLevel: number;
    isBoss: boolean;
    xpEarned: number;
    score: number;
  }) => void;
  onMultiplayerWin: (params: {
    xpEarned: number;
    score: number;
    isBoss?: boolean;
  }) => void;
  onLossOrDraw: () => void;
  lobby: {
    connected: boolean;
    peers: LobbyPeer[];
    incomingConnectFourChallenge: IncomingConnectFourChallenge | null;
    outgoingConnectFourToPeerId: string | null;
    activeConnectFourMatch: ActiveConnectFourMatch | null;
    lobbyNotice: string | null;
    clearNotice: () => void;
    sendConnectFourChallenge: (targetPeerId: string) => Promise<void>;
    acceptConnectFourChallenge: (
      challenge: IncomingConnectFourChallenge,
    ) => Promise<void>;
    declineConnectFourChallenge: (
      challenge: IncomingConnectFourChallenge,
    ) => Promise<void>;
    sendConnectFourMove: (col: number, moveNumber: number) => Promise<void>;
    requestConnectFourRematch: () => Promise<void>;
    leaveConnectFourMatch: () => Promise<void>;
  };
}

export function ConnectFourGame({
  dict,
  muted,
  progress,
  restartSignal = 0,
  onSoloWin,
  onMultiplayerWin,
  onLossOrDraw,
  lobby,
}: ConnectFourGameProps) {
  const [playTab, setPlayTab] = useState<ConnectFourTab>("solo");
  const [selectedLevelNum, setSelectedLevelNum] = useState<number>(() =>
    Math.min(6, Math.max(1, progress.currentLevel)),
  );

  // Solo state
  const levelConfig = useMemo(
    () => getConnectFourLevel(selectedLevelNum),
    [selectedLevelNum],
  );
  const humanColor: ConnectFourColor = "R";
  const aiColor: ConnectFourColor = "Y";

  const [soloBoard, setSoloBoard] = useState<ConnectFourCell[][]>(() =>
    createConnectFourBoard(),
  );
  const [soloTurn, setSoloTurn] = useState<ConnectFourColor>("R");
  const [soloMoves, setSoloMoves] = useState(0);
  const [soloLastDrop, setSoloLastDrop] = useState<{
    row: number;
    col: number;
  } | null>(null);
  const [soloBanner, setSoloBanner] = useState<string | null>(null);
  const soloOutcomeRecordedRef = useRef(false);

  // Pass & Play state
  const [passBoard, setPassBoard] = useState<ConnectFourCell[][]>(() =>
    createConnectFourBoard(),
  );
  const [passTurn, setPassTurn] = useState<ConnectFourColor>("R");
  const [passLastDrop, setPassLastDrop] = useState<{
    row: number;
    col: number;
  } | null>(null);

  const soloWin = useMemo(() => checkConnectFourWinner(soloBoard), [soloBoard]);
  const soloDraw = useMemo(
    () => !soloWin && isConnectFourDraw(soloBoard),
    [soloBoard, soloWin],
  );

  const passWin = useMemo(() => checkConnectFourWinner(passBoard), [passBoard]);
  const passDraw = useMemo(
    () => !passWin && isConnectFourDraw(passBoard),
    [passBoard, passWin],
  );

  const resetSoloBoard = () => {
    soloOutcomeRecordedRef.current = false;
    setSoloBoard(createConnectFourBoard());
    setSoloTurn("R");
    setSoloMoves(0);
    setSoloLastDrop(null);
    setSoloBanner(null);
  };

  const prevRestartRef = useRef(restartSignal);
  useEffect(() => {
    if (restartSignal !== prevRestartRef.current) {
      prevRestartRef.current = restartSignal;
      soloOutcomeRecordedRef.current = false;
      setSoloBoard(createConnectFourBoard());
      setSoloTurn("R");
      setSoloMoves(0);
      setSoloLastDrop(null);
      setSoloBanner(null);
      setPassBoard(createConnectFourBoard());
      setPassTurn("R");
      setPassLastDrop(null);
    }
  }, [restartSignal]);

  const handleSelectLevel = (lvl: number) => {
    if (lvl > Math.min(6, Math.max(progress.highestLevel, 1))) return;
    arcadeAudio.tap(muted);
    setSelectedLevelNum(lvl);
    resetSoloBoard();
  };

  // Deferred AI drop in Solo Campaign
  useEffect(() => {
    if (playTab !== "solo" || lobby.activeConnectFourMatch) return;
    if (soloWin || soloDraw || soloTurn !== aiColor) return;

    const timer = window.setTimeout(() => {
      const col = chooseConnectFourAiMove(soloBoard, levelConfig, aiColor);
      if (col === null) return;
      const dropped = dropConnectFourDisc(soloBoard, col, aiColor);
      if (!dropped) return;

      setSoloBoard(dropped.board);
      setSoloLastDrop({ row: dropped.row, col: dropped.col });
      setSoloMoves((m) => m + 1);
      setSoloTurn(humanColor);
      arcadeAudio.dropDisc(muted);

      const aiWinCheck = checkConnectFourWinner(dropped.board);
      const drawCheck = !aiWinCheck && isConnectFourDraw(dropped.board);
      if ((aiWinCheck || drawCheck) && !soloOutcomeRecordedRef.current) {
        soloOutcomeRecordedRef.current = true;
        arcadeAudio.lose(muted);
        onLossOrDraw();
      }
    }, 240);

    return () => window.clearTimeout(timer);
  }, [
    aiColor,
    humanColor,
    levelConfig,
    lobby.activeConnectFourMatch,
    muted,
    onLossOrDraw,
    playTab,
    soloBoard,
    soloDraw,
    soloTurn,
    soloWin,
  ]);

  const handleSoloColumnTap = (col: number) => {
    if (soloWin || soloDraw || soloTurn !== humanColor) return;
    const dropped = dropConnectFourDisc(soloBoard, col, humanColor);
    if (!dropped) return;

    arcadeAudio.dropDisc(muted);
    const nextMoves = soloMoves + 1;
    setSoloBoard(dropped.board);
    setSoloLastDrop({ row: dropped.row, col: dropped.col });
    setSoloMoves(nextMoves);

    const winRes = checkConnectFourWinner(dropped.board);
    if (winRes?.winner === humanColor && !soloOutcomeRecordedRef.current) {
      soloOutcomeRecordedRef.current = true;
      const speedBonus = Math.max(15, 160 - nextMoves * 4);
      const score = levelConfig.xpReward * 3 + speedBonus;
      const xpEarned = levelConfig.xpReward;
      arcadeAudio.win(muted, levelConfig.isBoss);
      setSoloBanner(`+${xpEarned} XP · Score ${score}`);
      onSoloWin({
        level: levelConfig.level,
        maxLevel: 6,
        isBoss: levelConfig.isBoss,
        xpEarned,
        score,
      });
      return;
    }

    if (isConnectFourDraw(dropped.board) && !soloOutcomeRecordedRef.current) {
      soloOutcomeRecordedRef.current = true;
      arcadeAudio.lose(muted);
      onLossOrDraw();
      return;
    }

    setSoloTurn(aiColor);
  };

  const handlePassColumnTap = (col: number) => {
    if (passWin || passDraw) return;
    const dropped = dropConnectFourDisc(passBoard, col, passTurn);
    if (!dropped) return;
    arcadeAudio.dropDisc(muted);
    setPassBoard(dropped.board);
    setPassLastDrop({ row: dropped.row, col: dropped.col });
    if (checkConnectFourWinner(dropped.board)) {
      arcadeAudio.win(muted, false);
    } else if (isConnectFourDraw(dropped.board)) {
      arcadeAudio.lose(muted);
    } else {
      setPassTurn((t) => (t === "R" ? "Y" : "R"));
    }
  };

  const effectiveTab: ConnectFourTab = lobby.activeConnectFourMatch
    ? "pvp"
    : playTab;

  return (
    <div className="space-y-2.5" data-testid="connect-four-game">
      {/* Sub-mode switcher */}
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
              disabled={Boolean(
                lobby.activeConnectFourMatch && tab.id !== "pvp",
              )}
              onClick={() => {
                arcadeAudio.tap(muted);
                setPlayTab(tab.id);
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

      {/* Incoming Connect 4 1v1 Challenge */}
      {lobby.incomingConnectFourChallenge && !lobby.activeConnectFourMatch && (
        <motion.div
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#F55905]/30 bg-[#FFF2EA] px-3 py-2 text-[#1E1E1E]"
        >
          <div className="flex items-center gap-2 text-[12px]">
            <span className="text-lg">
              {lobby.incomingConnectFourChallenge.fromAvatar}
            </span>
            <p className="font-semibold">
              {lobby.incomingConnectFourChallenge.fromName} challenged you to
              Connect 4!
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                void lobby.acceptConnectFourChallenge(
                  lobby.incomingConnectFourChallenge!,
                )
              }
              className="cursor-pointer rounded-full bg-[#1E1E1E] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#333333]"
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
          {/* Unified Level + Opponent + Turn HUD */}
          <div className="space-y-2 rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] p-2.5">
            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {CONNECT_FOUR_CAMPAIGN_LEVELS.map((lvl) => {
                const unlocked =
                  lvl.level <= Math.min(6, Math.max(1, progress.highestLevel));
                const active = lvl.level === selectedLevelNum;
                const bossCleared =
                  lvl.isBoss && progress.defeatedBossLevels.includes(lvl.level);
                return (
                  <button
                    key={lvl.level}
                    type="button"
                    disabled={!unlocked}
                    onClick={() => handleSelectLevel(lvl.level)}
                    className={`relative flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-full border px-2.5 text-[10px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                      active
                        ? lvl.isBoss
                          ? "border-[#F55905] bg-[#F55905] text-white shadow-xs"
                          : "border-[#1E1E1E] bg-[#1E1E1E] text-white shadow-xs"
                        : unlocked
                          ? "border-[#E5E5E5] bg-white text-[#5A5A5A] hover:border-[#CCCCCC]"
                          : "border-[#EFEFEF] bg-[#F2F2F2] text-[#A0A0A0]"
                    }`}
                  >
                    {!unlocked ? (
                      <Lock className="h-2.5 w-2.5" />
                    ) : lvl.isBoss ? (
                      <Crown
                        className={`h-2.5 w-2.5 ${
                          bossCleared ? "text-amber-300" : "text-amber-200"
                        }`}
                      />
                    ) : null}
                    <span>{lvl.isBoss ? "Boss" : `Lv ${lvl.level}`}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[12px] font-bold text-[#1E1E1E]">
                    Lv {levelConfig.level}: {levelConfig.name}
                  </span>
                  {levelConfig.isBoss && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#F55905] px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white">
                      <ShieldAlert className="h-2.5 w-2.5" />
                      {levelConfig.bossBadge}
                    </span>
                  )}
                </div>
                <p className="text-[10px] text-[#7A7A7A]">
                  {levelConfig.subtitle} · +{levelConfig.xpReward} XP
                </p>
              </div>

              <div className="flex items-center gap-2">
                {soloBanner ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700">
                    <Sparkles className="h-3 w-3" />
                    {soloBanner}
                  </span>
                ) : (
                  <span className="text-[11px] font-semibold">
                    {soloWin ? (
                      soloWin.winner === humanColor ? (
                        <span className="text-emerald-700">You Win!</span>
                      ) : (
                        <span className="text-amber-700">AI Wins!</span>
                      )
                    ) : soloDraw ? (
                      <span className="text-[#5A5A5A]">Draw!</span>
                    ) : soloTurn === aiColor ? (
                      <span className="text-[#F55905]">AI thinking...</span>
                    ) : (
                      <span className="text-[#1E1E1E]">Your drop (Saffron)</span>
                    )}
                  </span>
                )}

                <button
                  type="button"
                  onClick={() => {
                    arcadeAudio.tap(muted);
                    resetSoloBoard();
                  }}
                  aria-label="Restart Connect 4"
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#E5E5E5] bg-white px-2.5 py-1 text-[10px] font-semibold text-[#1E1E1E] hover:bg-[#EFEFEF]"
                >
                  <RotateCcw className="h-2.5 w-2.5" />
                  <span>Reset</span>
                </button>
              </div>
            </div>
          </div>

          <ConnectFourNeonBoard
            board={soloBoard}
            winLine={soloWin?.line ?? null}
            lastDrop={soloLastDrop}
            disabled={
              Boolean(soloWin) || soloDraw || soloTurn !== humanColor
            }
            onColumnTap={handleSoloColumnTap}
          />
        </div>
      )}

      {/* TABLE 1v1 MULTIPLAYER */}
      {effectiveTab === "pvp" && (
        <div className="space-y-2.5">
          {lobby.activeConnectFourMatch ? (
            <LiveConnectFourBoard
              key={`${lobby.activeConnectFourMatch.matchId}-${lobby.activeConnectFourMatch.rematchCounter}`}
              match={lobby.activeConnectFourMatch}
              dict={dict}
              muted={muted}
              onSendMove={lobby.sendConnectFourMove}
              onRequestRematch={lobby.requestConnectFourRematch}
              onLeaveMatch={lobby.leaveConnectFourMatch}
              onMultiplayerWin={onMultiplayerWin}
              onLossOrDraw={onLossOrDraw}
            />
          ) : (
            <div className="space-y-2.5 rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] p-3.5">
              <div className="flex items-center gap-2 text-[12px]">
                <span
                  className={`h-2.5 w-2.5 rounded-full ${
                    lobby.connected
                      ? "bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.6)]"
                      : "bg-[#B0B0B0]"
                  }`}
                />
                <span className="font-semibold text-[#1E1E1E]">
                  Connect 4 Neon Lobby
                </span>
                <span className="text-[11px] text-[#7A7A7A]">
                  ({lobby.peers.length} online)
                </span>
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
                    Waiting for tablemates to join Arcade
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-[#7A7A7A]">
                    Challenge anyone at your table to a live 7×6 Connect 4 duel.
                  </p>
                </div>
              ) : (
                <ul className="space-y-2">
                  {lobby.peers.map((peer) => {
                    const waiting =
                      lobby.outgoingConnectFourToPeerId === peer.peerId;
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
                                : "Ready to drop"}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={waiting || peer.status === "in_match"}
                          onClick={() => {
                            arcadeAudio.tap(muted);
                            void lobby.sendConnectFourChallenge(peer.peerId);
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
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-3 py-2 text-[12px]">
            <div>
              {passWin ? (
                <span className="font-semibold text-emerald-700">
                  {passWin.winner === "R" ? "Saffron" : "Gold"} {dict.ticTacToeWinsSuffix}
                </span>
              ) : passDraw ? (
                <span className="font-semibold text-[#5A5A5A]">
                  {dict.ticTacToeDraw}
                </span>
              ) : (
                <span className="font-semibold text-[#1E1E1E]">
                  {dict.ticTacToeTurnPrefix}{" "}
                  <span
                    className={
                      passTurn === "R" ? "text-[#F55905]" : "text-amber-600"
                    }
                  >
                    {passTurn === "R" ? "Saffron" : "Gold"}
                  </span>
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                arcadeAudio.tap(muted);
                setPassBoard(createConnectFourBoard());
                setPassTurn("R");
                setPassLastDrop(null);
              }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#E5E5E5] bg-white px-2.5 py-1 text-[10px] font-semibold text-[#1E1E1E] hover:bg-[#EFEFEF]"
            >
              <RotateCcw className="h-3 w-3" />
              <span>{dict.playAgain}</span>
            </button>
          </div>

          <ConnectFourNeonBoard
            board={passBoard}
            winLine={passWin?.line ?? null}
            lastDrop={passLastDrop}
            disabled={Boolean(passWin) || passDraw}
            onColumnTap={handlePassColumnTap}
          />
        </div>
      )}

      {/* Footer stats */}
      <div className="grid grid-cols-3 gap-2 rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-3 py-2 text-center text-[11px]">
        <div className="flex items-center justify-center gap-1 text-[#5A5A5A]">
          <Flame className="h-3.5 w-3.5 text-[#F55905]" />
          <span>
            Streak{" "}
            <strong className="tabular-nums text-[#1E1E1E]">
              {progress.winStreak}
            </strong>
          </span>
        </div>
        <div className="flex items-center justify-center gap-1 text-[#5A5A5A]">
          <Crown className="h-3.5 w-3.5 text-amber-500" />
          <span>
            Boss{" "}
            <strong className="tabular-nums text-[#1E1E1E]">
              {progress.bossesDefeated}/1
            </strong>
          </span>
        </div>
        <div className="flex items-center justify-center gap-1 text-[#5A5A5A]">
          <Sparkles className="h-3.5 w-3.5 text-[#F55905]" />
          <span>
            Wins{" "}
            <strong className="tabular-nums text-[#1E1E1E]">{progress.wins}</strong>
          </span>
        </div>
      </div>
    </div>
  );
}

function ConnectFourNeonBoard({
  board,
  winLine,
  lastDrop,
  disabled,
  onColumnTap,
}: {
  board: ReadonlyArray<ReadonlyArray<ConnectFourCell>>;
  winLine: Array<[number, number]> | null;
  lastDrop: { row: number; col: number } | null;
  disabled: boolean;
  onColumnTap: (col: number) => void;
}) {
  const winSet = useMemo(() => {
    const s = new Set<string>();
    if (winLine) {
      for (const [r, c] of winLine) {
        s.add(`${r}:${c}`);
      }
    }
    return s;
  }, [winLine]);

  return (
    <div
      className="mx-auto w-full max-w-[368px] rounded-[28px] border-2 border-[#3B82F6] border-b-[8px] bg-gradient-to-b from-[#1D4ED8] via-[#1E40AF] to-[#172554] p-3 shadow-[0_20px_44px_rgba(0,0,0,0.45)]"
      role="grid"
      aria-label="Connect 4 Neon board"
    >
      <div className="grid grid-cols-7 gap-1.5">
        {Array.from({ length: C4_COLS }, (_, colIdx) => {
          const canDrop = !disabled && getAvailableDropRow(board, colIdx) !== -1;
          return (
            <button
              key={colIdx}
              type="button"
              disabled={!canDrop}
              onClick={() => onColumnTap(colIdx)}
              aria-label={`Drop column ${colIdx + 1}`}
              className="group flex cursor-pointer flex-col gap-1.5 rounded-2xl p-0.5 transition hover:bg-white/[0.12] active:scale-[0.98] disabled:cursor-default disabled:hover:bg-transparent"
            >
              {Array.from({ length: C4_ROWS }, (_, rowIdx) => {
                const cell = board[rowIdx]?.[colIdx] ?? null;
                const isWinningCell = winSet.has(`${rowIdx}:${colIdx}`);
                const isNewDrop =
                  lastDrop?.row === rowIdx && lastDrop?.col === colIdx;

                return (
                  <div
                    key={rowIdx}
                    className={`relative aspect-square w-full overflow-hidden rounded-full border-2 p-0.5 transition ${
                      isWinningCell
                        ? "border-white bg-white/30 shadow-[0_0_16px_rgba(255,255,255,0.95)]"
                        : "border-[#0B1740] bg-[#0B1536] shadow-[inset_0_3px_6px_rgba(0,0,0,0.65)]"
                    }`}
                  >
                    {cell && (
                      <motion.div
                        initial={
                          isNewDrop
                            ? { y: -(rowIdx + 1.3) * 44, scale: 0.92 }
                            : false
                        }
                        animate={{ y: 0, scale: 1 }}
                        transition={{
                          type: "spring",
                          stiffness: 460,
                          damping: 26,
                        }}
                        className={`relative h-full w-full rounded-full ${
                          cell === "R"
                            ? "bg-gradient-to-br from-[#FF8B47] via-[#F55905] to-[#B83200] shadow-[inset_0_2px_5px_rgba(255,255,255,0.55),0_2px_4px_rgba(0,0,0,0.4)]"
                            : "bg-gradient-to-br from-[#FFF078] via-[#FFB800] to-[#C47C00] shadow-[inset_0_2px_5px_rgba(255,255,255,0.7),0_2px_4px_rgba(0,0,0,0.4)]"
                        } ${isWinningCell ? "animate-pulse" : ""}`}
                      >
                        <span className="pointer-events-none absolute left-[18%] top-[16%] h-[24%] w-[42%] -rotate-12 rounded-full bg-white/55" />
                      </motion.div>
                    )}
                  </div>
                );
              })}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function LiveConnectFourBoard({
  match,
  dict,
  muted,
  onSendMove,
  onRequestRematch,
  onLeaveMatch,
  onMultiplayerWin,
  onLossOrDraw,
}: {
  match: ActiveConnectFourMatch;
  dict: Dictionary;
  muted: boolean;
  onSendMove: (col: number, moveNumber: number) => Promise<void>;
  onRequestRematch: () => Promise<void>;
  onLeaveMatch: () => Promise<void>;
  onMultiplayerWin: (params: { xpEarned: number; score: number }) => void;
  onLossOrDraw: () => void;
}) {
  const [localMoves, setLocalMoves] = useState<
    Array<{ col: number; moveNumber: number }>
  >([]);
  const awardedOutcomeRef = useRef(false);

  const { board, turn, moveCount, lastDrop, winRes, isDraw } = useMemo(() => {
    const combined = [...localMoves, ...match.remoteMoves].sort(
      (a, b) => a.moveNumber - b.moveNumber,
    );
    let currentBoard = createConnectFourBoard();
    let currentTurn: ConnectFourColor = match.starterColor;
    let count = 0;
    let last: { row: number; col: number } | null = null;

    for (const mv of combined) {
      const dropped = dropConnectFourDisc(currentBoard, mv.col, currentTurn);
      if (dropped) {
        currentBoard = dropped.board;
        last = { row: dropped.row, col: dropped.col };
        count += 1;
        currentTurn = currentTurn === "R" ? "Y" : "R";
      }
    }

    const win = checkConnectFourWinner(currentBoard);
    const draw = !win && isConnectFourDraw(currentBoard);

    return {
      board: currentBoard,
      turn: currentTurn,
      moveCount: count,
      lastDrop: last,
      winRes: win,
      isDraw: draw,
    };
  }, [localMoves, match.remoteMoves, match.starterColor]);

  useEffect(() => {
    if (awardedOutcomeRef.current) return;
    if (winRes?.winner === match.myColor) {
      awardedOutcomeRef.current = true;
      arcadeAudio.win(muted, false);
      onMultiplayerWin({ xpEarned: 95, score: 310 });
    } else if (winRes || isDraw) {
      awardedOutcomeRef.current = true;
      arcadeAudio.lose(muted);
      onLossOrDraw();
    }
  }, [
    isDraw,
    match.myColor,
    muted,
    onLossOrDraw,
    onMultiplayerWin,
    winRes,
  ]);

  const isMyTurn =
    !winRes && !isDraw && !match.opponentLeft && turn === match.myColor;

  const handleColTap = (col: number) => {
    if (!isMyTurn) return;
    if (getAvailableDropRow(board, col) === -1) return;
    arcadeAudio.dropDisc(muted);
    const nextMoveNum = moveCount + 1;
    setLocalMoves((prev) => [...prev, { col, moveNumber: nextMoveNum }]);
    void onSendMove(col, nextMoveNum);
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-3 py-2 text-[12px]">
        <div className="flex items-center gap-2">
          <span className="text-lg">{match.opponent.avatarEmoji}</span>
          <div>
            <p className="font-semibold text-[#1E1E1E]">
              vs {match.opponent.displayName}
            </p>
            <p className="text-[10px] text-[#7A7A7A]">
              You are{" "}
              <strong>{match.myColor === "R" ? "Saffron" : "Gold"}</strong>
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
        ) : winRes?.winner === match.myColor ? (
          <span className="font-semibold text-emerald-700">
            You win! (+95 XP)
          </span>
        ) : winRes ? (
          <span className="font-semibold text-rose-600">
            {match.opponent.displayName} wins!
          </span>
        ) : isDraw ? (
          <span className="font-semibold text-[#5A5A5A]">
            {dict.ticTacToeDraw}
          </span>
        ) : isMyTurn ? (
          <span className="font-semibold text-[#F55905]">
            Your drop ({match.myColor === "R" ? "Saffron" : "Gold"})
          </span>
        ) : (
          <span className="text-[#7A7A7A]">
            Waiting for {match.opponent.displayName}...
          </span>
        )}

        {(winRes || isDraw) && !match.opponentLeft && (
          <button
            type="button"
            onClick={() => {
              arcadeAudio.tap(muted);
              void onRequestRematch();
            }}
            className="cursor-pointer rounded-full bg-[#1E1E1E] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#333333]"
          >
            Rematch
          </button>
        )}
      </div>

      <ConnectFourNeonBoard
        board={board}
        winLine={winRes?.line ?? null}
        lastDrop={lastDrop}
        disabled={!isMyTurn}
        onColumnTap={handleColTap}
      />
    </div>
  );
}
