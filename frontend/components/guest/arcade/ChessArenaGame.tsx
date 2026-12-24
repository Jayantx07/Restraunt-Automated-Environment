"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Chess, type Color, type Move, type PieceSymbol, type Square } from "chess.js";
import {
  Bot,
  Crown,
  Flag,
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
  CHESS_CAMPAIGN_LEVELS,
  chooseChessAiMove,
  getBoardDisplaySquares,
  getCapturedPiecesSummary,
  getChessCampaignLevel,
  getKingInCheckSquare,
  isLightSquare,
} from "@/frontend/lib/chess-arena";
import type {
  ActiveChessMatch,
  ChessRemoteMove,
  IncomingChessChallenge,
  LobbyPeer,
} from "@/frontend/components/guest/arcade/useTableArcadeChannel";

type ChessTabMode = "solo" | "pvp" | "pass";

interface PendingPromotion {
  from: Square;
  to: Square;
}

export interface ChessArenaGameProps {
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
    incomingChessChallenge: IncomingChessChallenge | null;
    outgoingChessToPeerId: string | null;
    activeChessMatch: ActiveChessMatch | null;
    lobbyNotice: string | null;
    clearNotice: () => void;
    sendChessChallenge: (targetPeerId: string) => Promise<void>;
    acceptChessChallenge: (challenge: IncomingChessChallenge) => Promise<void>;
    declineChessChallenge: (challenge: IncomingChessChallenge) => Promise<void>;
    sendChessMove: (move: ChessRemoteMove) => Promise<void>;
    resignChessMatch: () => Promise<void>;
    requestChessRematch: () => Promise<void>;
    leaveChessMatch: () => Promise<void>;
  };
}

export function ChessArenaGame({
  dict,
  muted,
  progress,
  restartSignal = 0,
  onSoloWin,
  onMultiplayerWin,
  onLossOrDraw,
  lobby,
}: ChessArenaGameProps) {
  const [playTab, setPlayTab] = useState<ChessTabMode>("solo");
  const [selectedLevelNum, setSelectedLevelNum] = useState<number>(() =>
    Math.min(6, Math.max(1, progress.currentLevel)),
  );

  // Solo state
  const levelConfig = useMemo(
    () => getChessCampaignLevel(selectedLevelNum),
    [selectedLevelNum],
  );
  const [soloFen, setSoloFen] = useState<string>(() => new Chess().fen());
  const [soloLastMove, setSoloLastMove] = useState<{
    from: Square;
    to: Square;
  } | null>(null);
  const [soloSelected, setSoloSelected] = useState<Square | null>(null);
  const [soloPromo, setSoloPromo] = useState<PendingPromotion | null>(null);
  const [soloBanner, setSoloBanner] = useState<string | null>(null);
  const [soloResigned, setSoloResigned] = useState(false);
  const soloOutcomeRecordedRef = useRef(false);

  // Pass & Play state
  const [passFen, setPassFen] = useState<string>(() => new Chess().fen());
  const [passLastMove, setPassLastMove] = useState<{
    from: Square;
    to: Square;
  } | null>(null);
  const [passSelected, setPassSelected] = useState<Square | null>(null);
  const [passPromo, setPassPromo] = useState<PendingPromotion | null>(null);
  const [flipOnTurn, setFlipOnTurn] = useState(false);

  const soloChess = useMemo(() => new Chess(soloFen), [soloFen]);
  const passChess = useMemo(() => new Chess(passFen), [passFen]);

  const humanColor: Color = "w";
  const aiColor: Color = "b";

  const soloAiThinking =
    playTab === "solo" &&
    !lobby.activeChessMatch &&
    !soloResigned &&
    !soloChess.isGameOver() &&
    soloChess.turn() === aiColor;

  const resetSoloGame = useCallback(() => {
    soloOutcomeRecordedRef.current = false;
    setSoloFen(new Chess().fen());
    setSoloLastMove(null);
    setSoloSelected(null);
    setSoloPromo(null);
    setSoloBanner(null);
    setSoloResigned(false);
  }, []);

  const prevRestartRef = useRef(restartSignal);
  useEffect(() => {
    if (restartSignal !== prevRestartRef.current) {
      prevRestartRef.current = restartSignal;
      resetSoloGame();
      setPassFen(new Chess().fen());
      setPassLastMove(null);
      setPassSelected(null);
      setPassPromo(null);
    }
  }, [resetSoloGame, restartSignal]);

  const handleSelectLevel = (lvl: number) => {
    if (lvl > Math.min(6, Math.max(progress.highestLevel, 1))) return;
    arcadeAudio.tap(muted);
    setSelectedLevelNum(lvl);
    resetSoloGame();
  };

  // Non-blocking deferred AI move in Solo Campaign
  useEffect(() => {
    if (playTab !== "solo" || lobby.activeChessMatch) return;
    if (soloResigned || soloChess.isGameOver()) return;
    if (soloChess.turn() !== aiColor) return;

    const timer = window.setTimeout(() => {
      const move = chooseChessAiMove(soloFen, levelConfig);
      if (!move) return;
      const next = new Chess(soloFen);
      const executed = next.move({
        from: move.from,
        to: move.to,
        promotion: move.promotion,
      });

      setSoloFen(next.fen());
      setSoloLastMove({ from: executed.from, to: executed.to });

      if (next.isCheckmate()) {
        arcadeAudio.lose(muted);
        if (!soloOutcomeRecordedRef.current) {
          soloOutcomeRecordedRef.current = true;
          onLossOrDraw();
        }
      } else if (next.isDraw()) {
        arcadeAudio.lose(muted);
        if (!soloOutcomeRecordedRef.current) {
          soloOutcomeRecordedRef.current = true;
          onLossOrDraw();
        }
      } else if (next.isCheck()) {
        arcadeAudio.check(muted);
      } else if (executed.captured) {
        arcadeAudio.capture(muted);
      } else {
        arcadeAudio.place(muted, false);
      }
    }, 180);

    return () => {
      window.clearTimeout(timer);
    };
  }, [
    aiColor,
    levelConfig,
    lobby.activeChessMatch,
    muted,
    onLossOrDraw,
    playTab,
    soloChess,
    soloFen,
    soloResigned,
  ]);

  const executeSoloMove = useCallback(
    (from: Square, to: Square, promotion?: PieceSymbol) => {
      const next = new Chess(soloFen);
      try {
        const mv = next.move({ from, to, promotion });
        setSoloFen(next.fen());
        setSoloLastMove({ from: mv.from, to: mv.to });
        setSoloSelected(null);
        setSoloPromo(null);

        if (next.isCheckmate()) {
          if (!soloOutcomeRecordedRef.current) {
            soloOutcomeRecordedRef.current = true;
            const moveCount = Math.max(1, next.moveNumber());
            const speedBonus = Math.max(20, 180 - moveCount * 3);
            const score = levelConfig.xpReward * 4 + speedBonus;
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
          }
        } else if (next.isDraw()) {
          arcadeAudio.lose(muted);
          if (!soloOutcomeRecordedRef.current) {
            soloOutcomeRecordedRef.current = true;
            onLossOrDraw();
          }
        } else if (next.isCheck()) {
          arcadeAudio.check(muted);
        } else if (mv.captured) {
          arcadeAudio.capture(muted);
        } else {
          arcadeAudio.place(muted, true);
        }
      } catch {
        setSoloSelected(null);
        setSoloPromo(null);
      }
    },
    [levelConfig, muted, onLossOrDraw, onSoloWin, soloFen],
  );

  const executePassMove = useCallback(
    (from: Square, to: Square, promotion?: PieceSymbol) => {
      const next = new Chess(passFen);
      try {
        const mv = next.move({ from, to, promotion });
        setPassFen(next.fen());
        setPassLastMove({ from: mv.from, to: mv.to });
        setPassSelected(null);
        setPassPromo(null);

        if (next.isCheckmate()) {
          arcadeAudio.win(muted, false);
        } else if (next.isDraw()) {
          arcadeAudio.lose(muted);
        } else if (next.isCheck()) {
          arcadeAudio.check(muted);
        } else if (mv.captured) {
          arcadeAudio.capture(muted);
        } else {
          arcadeAudio.place(muted, true);
        }
      } catch {
        setPassSelected(null);
        setPassPromo(null);
      }
    },
    [muted, passFen],
  );

  const effectiveTab: ChessTabMode = lobby.activeChessMatch ? "pvp" : playTab;

  return (
    <div className="space-y-2.5" data-testid="chess-arena-game">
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
              disabled={Boolean(lobby.activeChessMatch && tab.id !== "pvp")}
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

      {/* Incoming Chess 1v1 Challenge Toast */}
      {lobby.incomingChessChallenge && !lobby.activeChessMatch && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-3 py-2 text-[#1E1E1E]">
          <div className="flex items-center gap-2 text-[12px]">
            <span className="text-lg">{lobby.incomingChessChallenge.fromAvatar}</span>
            <div>
              <p className="font-semibold">
                {lobby.incomingChessChallenge.fromName} wants a Chess match!
              </p>
              <p className="text-[11px] text-[#7A7A7A]">
                Live 1v1 · You play Black
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                void lobby.acceptChessChallenge(lobby.incomingChessChallenge!)
              }
              className="cursor-pointer rounded-full bg-[#1E1E1E] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#333333]"
            >
              Accept
            </button>
            <button
              type="button"
              onClick={() =>
                void lobby.declineChessChallenge(lobby.incomingChessChallenge!)
              }
              className="cursor-pointer rounded-full border border-[#E5E5E5] bg-white px-3 py-1 text-[11px] font-semibold text-[#5A5A5A] hover:bg-[#F7F7F7]"
            >
              Decline
            </button>
          </div>
        </div>
      )}

      {/* SOLO CAMPAIGN */}
      {effectiveTab === "solo" && (
        <div className="space-y-2">
          {/* Unified Compact Level + Opponent + Status HUD */}
          <div className="space-y-2 rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] p-2.5">
            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {CHESS_CAMPAIGN_LEVELS.map((lvl) => {
                const unlocked = lvl.level <= Math.max(1, progress.highestLevel);
                const cleared =
                  lvl.level < progress.highestLevel ||
                  (lvl.isBoss && progress.defeatedBossLevels.includes(6));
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
                    <span>{lvl.isBoss ? "Boss" : `Lv ${lvl.level}`}</span>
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

              <div className="flex items-center gap-1.5">
                {!soloChess.isGameOver() && !soloResigned && (
                  <button
                    type="button"
                    onClick={() => {
                      arcadeAudio.lose(muted);
                      setSoloResigned(true);
                      if (!soloOutcomeRecordedRef.current) {
                        soloOutcomeRecordedRef.current = true;
                        onLossOrDraw();
                      }
                    }}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 text-[10px] font-semibold text-rose-700 hover:bg-rose-100"
                  >
                    <Flag className="h-2.5 w-2.5" />
                    <span>Resign</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    arcadeAudio.tap(muted);
                    resetSoloGame();
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#E5E5E5] bg-white px-2.5 py-1 text-[10px] font-semibold text-[#1E1E1E] hover:bg-[#EFEFEF]"
                >
                  <RotateCcw className="h-2.5 w-2.5" />
                  <span>{dict.playAgain}</span>
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-[#E6E6E6] pt-1.5 text-[11px]">
              {soloResigned ? (
                <span className="font-semibold text-rose-600">
                  You resigned — try again!
                </span>
              ) : soloChess.isCheckmate() && soloChess.turn() === aiColor ? (
                <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                  <Sparkles className="h-3.5 w-3.5" />
                  Checkmate! {soloBanner ?? ""}
                </span>
              ) : soloChess.isCheckmate() ? (
                <span className="font-semibold text-rose-600">
                  {levelConfig.name} checkmated you!
                </span>
              ) : soloChess.isDraw() ? (
                <span className="font-semibold text-[#5A5A5A]">
                  Draw ({soloChess.isStalemate() ? "Stalemate" : "Repetition / Material"})
                </span>
              ) : soloAiThinking ? (
                <span className="animate-pulse font-medium text-[#F55905]">
                  {levelConfig.name} is thinking...
                </span>
              ) : (
                <span className="font-semibold text-[#1E1E1E]">
                  Your turn (White)
                  {soloChess.isCheck() ? " · CHECK!" : ""}
                </span>
              )}

              {soloChess.isCheckmate() &&
                soloChess.turn() === aiColor &&
                levelConfig.level < 6 &&
                levelConfig.level + 1 <=
                  Math.max(progress.highestLevel, levelConfig.level + 1) && (
                  <button
                    type="button"
                    onClick={() => handleSelectLevel(levelConfig.level + 1)}
                    className="cursor-pointer rounded-full bg-emerald-600 px-2.5 py-0.5 text-[10px] font-semibold text-white hover:bg-emerald-700"
                  >
                    Next Lv {levelConfig.level + 1} →
                  </button>
                )}
            </div>
          </div>

          <ChessBoardView
            fen={soloFen}
            orientation="w"
            interactiveColor={
              soloResigned || soloAiThinking || soloChess.isGameOver()
                ? null
                : humanColor
            }
            selectedSquare={soloSelected}
            lastMove={soloLastMove}
            pendingPromotion={soloPromo}
            onSelectSquare={setSoloSelected}
            onAttemptMove={(from, to, needsPromo) => {
              if (needsPromo) {
                setSoloPromo({ from, to });
              } else {
                executeSoloMove(from, to);
              }
            }}
            onPickPromotion={(piece) => {
              if (soloPromo) {
                executeSoloMove(soloPromo.from, soloPromo.to, piece);
              }
            }}
            onCancelPromotion={() => setSoloPromo(null)}
            topLabel={`${levelConfig.name} (Black)`}
            bottomLabel="You (White)"
          />
        </div>
      )}

      {/* TABLE 1v1 MULTIPLAYER */}
      {effectiveTab === "pvp" && (
        <div className="space-y-3">
          {lobby.activeChessMatch ? (
            <LiveChessPvpBoard
              key={`${lobby.activeChessMatch.matchId}-${lobby.activeChessMatch.rematchCounter}`}
              match={lobby.activeChessMatch}
              muted={muted}
              onSendMove={lobby.sendChessMove}
              onResign={lobby.resignChessMatch}
              onRequestRematch={lobby.requestChessRematch}
              onLeaveMatch={lobby.leaveChessMatch}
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
                  Chess Table Lobby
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
                    Waiting for tablemates to open Arcade
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-[#7A7A7A]">
                    Anyone at your table who scans the QR and opens Games Arcade
                    can play live 1v1 Chess instantly.
                  </p>
                </div>
              ) : (
                <ul className="space-y-2">
                  {lobby.peers.map((peer) => {
                    const waiting = lobby.outgoingChessToPeerId === peer.peerId;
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
                                : "Ready for Chess"}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={waiting || peer.status === "in_match"}
                          onClick={() => {
                            arcadeAudio.tap(muted);
                            void lobby.sendChessChallenge(peer.peerId);
                          }}
                          className="shrink-0 cursor-pointer rounded-full bg-[#1E1E1E] px-3.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-[#333333] disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {waiting ? "Invited..." : "Play Chess"}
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
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-3 py-2">
            <div className="text-[12px] font-semibold text-[#1E1E1E]">
              {passChess.isCheckmate() ? (
                <span className="text-emerald-700">
                  Checkmate! {passChess.turn() === "w" ? "Black" : "White"} wins
                </span>
              ) : passChess.isDraw() ? (
                <span className="text-[#5A5A5A]">Draw game</span>
              ) : (
                <span>
                  Turn:{" "}
                  <span className="text-[#F55905]">
                    {passChess.turn() === "w" ? "White" : "Black"}
                  </span>
                  {passChess.isCheck() ? " · CHECK!" : ""}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  arcadeAudio.tap(muted);
                  setFlipOnTurn((f) => !f);
                }}
                className={`cursor-pointer rounded-full border px-2.5 py-1 text-[10px] font-semibold transition ${
                  flipOnTurn
                    ? "border-[#1E1E1E] bg-[#1E1E1E] text-white"
                    : "border-[#E5E5E5] bg-white text-[#5A5A5A]"
                }`}
              >
                Auto-Flip
              </button>
              <button
                type="button"
                onClick={() => {
                  arcadeAudio.tap(muted);
                  setPassFen(new Chess().fen());
                  setPassLastMove(null);
                  setPassSelected(null);
                  setPassPromo(null);
                }}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#E5E5E5] bg-white px-2.5 py-1 text-[10px] font-semibold text-[#1E1E1E] hover:bg-[#EFEFEF]"
              >
                <RotateCcw className="h-3 w-3" />
                <span>{dict.playAgain}</span>
              </button>
            </div>
          </div>

          <ChessBoardView
            fen={passFen}
            orientation={flipOnTurn ? passChess.turn() : "w"}
            interactiveColor={passChess.isGameOver() ? null : passChess.turn()}
            selectedSquare={passSelected}
            lastMove={passLastMove}
            pendingPromotion={passPromo}
            onSelectSquare={setPassSelected}
            onAttemptMove={(from, to, needsPromo) => {
              if (needsPromo) {
                setPassPromo({ from, to });
              } else {
                executePassMove(from, to);
              }
            }}
            onPickPromotion={(piece) => {
              if (passPromo) {
                executePassMove(passPromo.from, passPromo.to, piece);
              }
            }}
            onCancelPromotion={() => setPassPromo(null)}
            topLabel={
              (flipOnTurn ? passChess.turn() : "w") === "w" ? "Black" : "White"
            }
            bottomLabel={
              (flipOnTurn ? passChess.turn() : "w") === "w" ? "White" : "Black"
            }
          />
        </div>
      )}

      {/* Chess Arena Progress Footer */}
      <div className="grid grid-cols-3 gap-2 rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-3 py-2 text-center text-[11px]">
        <div className="text-[#5A5A5A]">
          Level{" "}
          <strong className="tabular-nums text-[#1E1E1E]">
            {Math.min(6, progress.highestLevel)}/6
          </strong>
        </div>
        <div className="text-[#5A5A5A]">
          Boss{" "}
          <strong className="tabular-nums text-[#F55905]">
            {progress.bossesDefeated > 0 ? "Defeated" : "Locked"}
          </strong>
        </div>
        <div className="text-[#5A5A5A]">
          Wins <strong className="tabular-nums text-[#1E1E1E]">{progress.wins}</strong>
        </div>
      </div>
    </div>
  );
}

function LiveChessPvpBoard({
  match,
  muted,
  onSendMove,
  onResign,
  onRequestRematch,
  onLeaveMatch,
  onMultiplayerWin,
  onLossOrDraw,
}: {
  match: ActiveChessMatch;
  muted: boolean;
  onSendMove: (move: ChessRemoteMove) => Promise<void>;
  onResign: () => Promise<void>;
  onRequestRematch: () => Promise<void>;
  onLeaveMatch: () => Promise<void>;
  onMultiplayerWin: (params: { xpEarned: number; score: number }) => void;
  onLossOrDraw: () => void;
}) {
  const [localMoves, setLocalMoves] = useState<ChessRemoteMove[]>([]);
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [pendingPromo, setPendingPromo] = useState<PendingPromotion | null>(
    null,
  );
  const [selfResigned, setSelfResigned] = useState(false);
  const awardedRef = useRef(false);

  const { chess, lastMove, moveCount } = useMemo(() => {
    const combined = [...localMoves, ...match.remoteMoves].sort(
      (a, b) => a.moveNumber - b.moveNumber,
    );
    const engine = new Chess();
    let last: { from: Square; to: Square } | null = null;
    for (const mv of combined) {
      try {
        const applied = engine.move({
          from: mv.from,
          to: mv.to,
          promotion: mv.promotion,
        });
        last = { from: applied.from, to: applied.to };
      } catch {
        // Ignore out-of-order duplicate
      }
    }
    return {
      chess: engine,
      lastMove: last,
      moveCount: combined.length,
    };
  }, [localMoves, match.remoteMoves]);

  // Play sound on incoming remote moves
  const prevRemoteLenRef = useRef(0);
  useEffect(() => {
    if (match.remoteMoves.length > prevRemoteLenRef.current) {
      prevRemoteLenRef.current = match.remoteMoves.length;
      if (chess.isCheck()) {
        arcadeAudio.check(muted);
      } else {
        arcadeAudio.place(muted, false);
      }
    }
  }, [chess, match.remoteMoves.length, muted]);

  const gameEndedByBoard = chess.isGameOver();
  const iWon =
    match.opponentResigned ||
    (chess.isCheckmate() && chess.turn() !== match.myColor);
  const iLost =
    selfResigned ||
    (chess.isCheckmate() && chess.turn() === match.myColor);
  const isDraw = !iWon && !iLost && chess.isDraw();
  const matchOver = iWon || iLost || isDraw || match.opponentLeft;

  useEffect(() => {
    if (awardedRef.current) return;
    if (iWon) {
      awardedRef.current = true;
      arcadeAudio.win(muted, false);
      onMultiplayerWin({ xpEarned: 110, score: 350 });
    } else if (iLost || isDraw) {
      awardedRef.current = true;
      arcadeAudio.lose(muted);
      onLossOrDraw();
    }
  }, [iLost, iWon, isDraw, muted, onLossOrDraw, onMultiplayerWin]);

  const isMyTurn =
    !matchOver && !gameEndedByBoard && chess.turn() === match.myColor;

  const commitMove = (from: Square, to: Square, promotion?: PieceSymbol) => {
    if (!isMyTurn) return;
    const probe = new Chess(chess.fen());
    try {
      const mv = probe.move({ from, to, promotion });
      const movePayload: ChessRemoteMove = {
        from: mv.from,
        to: mv.to,
        promotion: mv.promotion,
        fen: probe.fen(),
        san: mv.san,
        moveNumber: moveCount + 1,
      };
      if (probe.isCheck()) {
        arcadeAudio.check(muted);
      } else if (mv.captured) {
        arcadeAudio.capture(muted);
      } else {
        arcadeAudio.place(muted, true);
      }
      setLocalMoves((prev) => [...prev, movePayload]);
      setSelectedSquare(null);
      setPendingPromo(null);
      void onSendMove(movePayload);
    } catch {
      setSelectedSquare(null);
      setPendingPromo(null);
    }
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
              You play <strong>{match.myColor === "w" ? "White" : "Black"}</strong>
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          {!matchOver && (
            <button
              type="button"
              onClick={() => {
                setSelfResigned(true);
                void onResign();
              }}
              className="cursor-pointer rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
            >
              Resign
            </button>
          )}
          <button
            type="button"
            onClick={() => void onLeaveMatch()}
            className="cursor-pointer rounded-full border border-[#E5E5E5] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1E1E1E] hover:bg-[#EFEFEF]"
          >
            Leave
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-3 py-2 text-[12px]">
        {match.opponentLeft ? (
          <span className="font-semibold text-amber-700">
            {match.opponent.displayName} left the table match.
          </span>
        ) : iWon ? (
          <span className="font-semibold text-emerald-700">
            {match.opponentResigned
              ? `${match.opponent.displayName} resigned! +110 XP`
              : "Checkmate! You won +110 XP"}
          </span>
        ) : iLost ? (
          <span className="font-semibold text-rose-600">
            {selfResigned
              ? "You resigned."
              : `${match.opponent.displayName} won by checkmate.`}
          </span>
        ) : isDraw ? (
          <span className="font-semibold text-[#5A5A5A]">Draw game</span>
        ) : isMyTurn ? (
          <span className="font-semibold text-[#F55905]">
            Your turn ({match.myColor === "w" ? "White" : "Black"})
            {chess.isCheck() ? " · CHECK!" : ""}
          </span>
        ) : (
          <span className="animate-pulse font-medium text-[#7A7A7A]">
            Waiting for {match.opponent.displayName}...
          </span>
        )}

        {matchOver && !match.opponentLeft && (
          <button
            type="button"
            onClick={() => void onRequestRematch()}
            className="cursor-pointer rounded-full bg-[#1E1E1E] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#333333]"
          >
            Rematch (Swap Colors)
          </button>
        )}
      </div>

      <ChessBoardView
        fen={chess.fen()}
        orientation={match.myColor}
        interactiveColor={isMyTurn ? match.myColor : null}
        selectedSquare={selectedSquare}
        lastMove={lastMove}
        pendingPromotion={pendingPromo}
        onSelectSquare={setSelectedSquare}
        onAttemptMove={(from, to, needsPromo) => {
          if (needsPromo) {
            setPendingPromo({ from, to });
          } else {
            commitMove(from, to);
          }
        }}
        onPickPromotion={(piece) => {
          if (pendingPromo) {
            commitMove(pendingPromo.from, pendingPromo.to, piece);
          }
        }}
        onCancelPromotion={() => setPendingPromo(null)}
        topLabel={match.opponent.displayName}
        bottomLabel="You"
      />
    </div>
  );
}

function ChessBoardView({
  fen,
  orientation,
  interactiveColor,
  selectedSquare,
  lastMove,
  pendingPromotion,
  onSelectSquare,
  onAttemptMove,
  onPickPromotion,
  onCancelPromotion,
  topLabel,
  bottomLabel,
}: {
  fen: string;
  orientation: Color;
  interactiveColor: Color | null;
  selectedSquare: Square | null;
  lastMove: { from: Square; to: Square } | null;
  pendingPromotion: PendingPromotion | null;
  onSelectSquare: (sq: Square | null) => void;
  onAttemptMove: (from: Square, to: Square, needsPromotion: boolean) => void;
  onPickPromotion: (piece: Exclude<PieceSymbol, "p" | "k">) => void;
  onCancelPromotion: () => void;
  topLabel: string;
  bottomLabel: string;
}) {
  const chess = useMemo(() => new Chess(fen), [fen]);
  const squares = useMemo(
    () => getBoardDisplaySquares(orientation),
    [orientation],
  );
  const checkSquare = useMemo(() => getKingInCheckSquare(chess), [chess]);
  const captured = useMemo(() => getCapturedPiecesSummary(fen), [fen]);

  const legalMovesForSelected = useMemo(() => {
    if (!selectedSquare) return new Map<Square, Move[]>();
    const moves = chess.moves({ square: selectedSquare, verbose: true });
    const map = new Map<Square, Move[]>();
    for (const mv of moves) {
      const list = map.get(mv.to) ?? [];
      list.push(mv);
      map.set(mv.to, list);
    }
    return map;
  }, [chess, selectedSquare]);

  const handleSquareTap = (sq: Square) => {
    if (!interactiveColor) return;

    if (selectedSquare && legalMovesForSelected.has(sq)) {
      const candidateMoves = legalMovesForSelected.get(sq) ?? [];
      const needsPromo = candidateMoves.some((m) => Boolean(m.promotion));
      onAttemptMove(selectedSquare, sq, needsPromo);
      return;
    }

    if (selectedSquare === sq) {
      onSelectSquare(null);
      return;
    }

    const piece = chess.get(sq);
    if (piece && piece.color === interactiveColor) {
      onSelectSquare(sq);
    } else {
      onSelectSquare(null);
    }
  };

  const topColor: Color = orientation === "w" ? "b" : "w";
  const bottomColor: Color = orientation;
  const topCaptured =
    topColor === "b" ? captured.capturedWhite : captured.capturedBlack;
  const bottomCaptured =
    bottomColor === "w" ? captured.capturedBlack : captured.capturedWhite;
  const topLead =
    topColor === "w" ? captured.materialDiffWhite : -captured.materialDiffWhite;
  const bottomLead = -topLead;

  return (
    <div className="mx-auto w-full max-w-[380px] space-y-1.5">
      {/* Top Player Captured Strip */}
      <CapturedRow
        label={topLabel}
        capturedPieces={topCaptured}
        capturedPieceColor={topColor === "w" ? "b" : "w"}
        lead={topLead}
      />

      {/* Rich 3D Walnut & Brass Tournament Board Frame */}
      <div className="relative aspect-square w-full overflow-hidden rounded-[22px] border-2 border-[#D99B4E] border-b-[7px] bg-gradient-to-b from-[#4F3222] to-[#2B1910] p-2 shadow-[0_20px_44px_rgba(0,0,0,0.48)]">
        <div className="grid h-full w-full grid-cols-8 grid-rows-8 overflow-hidden rounded-xl border border-[#24140D] shadow-inner">
          {squares.map((sq, idx) => {
            const light = isLightSquare(sq);
            const piece = chess.get(sq);
            const isSelected = selectedSquare === sq;
            const isLast =
              lastMove?.from === sq || lastMove?.to === sq;
            const isKingCheck = checkSquare === sq;
            const legalTargets = legalMovesForSelected.get(sq);
            const isLegal = Boolean(legalTargets && legalTargets.length > 0);
            const isCaptureTarget = isLegal && Boolean(piece);

            const row = Math.floor(idx / 8);
            const col = idx % 8;

            return (
              <button
                key={sq}
                type="button"
                onClick={() => handleSquareTap(sq)}
                aria-label={`Square ${sq}${piece ? ` ${piece.color === "w" ? "White" : "Black"} ${piece.type}` : ""}`}
                className={`relative flex items-center justify-center transition-colors focus:outline-none ${
                  light ? "bg-[#FFF5EB]" : "bg-[#D9824C]"
                } ${interactiveColor ? "cursor-pointer" : "cursor-default"}`}
              >
                {/* Last move highlight */}
                {isLast && (
                  <span
                    className="pointer-events-none absolute inset-0 bg-amber-300/45"
                    aria-hidden="true"
                  />
                )}

                {/* Selected highlight */}
                {isSelected && (
                  <span
                    className="pointer-events-none absolute inset-0 bg-[#F55905]/30 ring-2 ring-inset ring-[#F55905]"
                    aria-hidden="true"
                  />
                )}

                {/* Check glow */}
                {isKingCheck && (
                  <span
                    className="pointer-events-none absolute inset-0 bg-rose-500/55 shadow-[inset_0_0_12px_rgba(225,29,72,0.85)]"
                    aria-hidden="true"
                  />
                )}

                {/* Coordinates */}
                {col === 0 && (
                  <span
                    className={`pointer-events-none absolute left-0.5 top-0.5 text-[8px] font-bold leading-none ${
                      light ? "text-[#9A5B32]" : "text-[#FFF5EB]/85"
                    }`}
                  >
                    {sq[1]}
                  </span>
                )}
                {row === 7 && (
                  <span
                    className={`pointer-events-none absolute bottom-0.5 right-0.5 text-[8px] font-bold leading-none ${
                      light ? "text-[#9A5B32]" : "text-[#FFF5EB]/85"
                    }`}
                  >
                    {sq[0]}
                  </span>
                )}

                {/* Piece SVG */}
                {piece && (
                  <ChessPieceSvg
                    type={piece.type}
                    color={piece.color}
                    className="relative z-10 h-[80%] w-[80%] drop-shadow-[0_2px_2px_rgba(30,30,30,0.28)]"
                  />
                )}

                {/* Legal Move Dot or Capture Ring */}
                {isLegal && !isCaptureTarget && (
                  <span
                    className="pointer-events-none relative z-20 h-2.5 w-2.5 rounded-full bg-[#1E1E1E]/35 ring-2 ring-white/70"
                    aria-hidden="true"
                  />
                )}
                {isLegal && isCaptureTarget && (
                  <span
                    className="pointer-events-none absolute inset-1 z-20 rounded-full border-[3px] border-[#1E1E1E]/55"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Promotion Picker Overlay */}
        {pendingPromotion && interactiveColor && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#1E1E1E]/70 backdrop-blur-xs">
            <div className="rounded-2xl border border-[#EFEFEF] bg-white p-3 text-center shadow-2xl">
              <p className="mb-2 text-[11px] font-semibold text-[#1E1E1E]">
                Promote Pawn
              </p>
              <div className="flex items-center gap-2">
                {(["q", "r", "b", "n"] as const).map((sym) => (
                  <button
                    key={sym}
                    type="button"
                    onClick={() => onPickPromotion(sym)}
                    aria-label={`Promote to ${sym}`}
                    className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl border border-[#EBEBEB] bg-[#F7F7F7] hover:border-[#F55905] hover:bg-[#FFF2EA]"
                  >
                    <ChessPieceSvg
                      type={sym}
                      color={interactiveColor}
                      className="h-8 w-8"
                    />
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={onCancelPromotion}
                className="mt-2 cursor-pointer text-[10px] font-medium text-[#7A7A7A] hover:text-[#1E1E1E]"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Player Captured Strip */}
      <CapturedRow
        label={bottomLabel}
        capturedPieces={bottomCaptured}
        capturedPieceColor={bottomColor === "w" ? "b" : "w"}
        lead={bottomLead}
      />
    </div>
  );
}

function CapturedRow({
  label,
  capturedPieces,
  capturedPieceColor,
  lead,
}: {
  label: string;
  capturedPieces: Exclude<PieceSymbol, "k">[];
  capturedPieceColor: Color;
  lead: number;
}) {
  return (
    <div className="flex min-h-6 items-center justify-between gap-2 rounded-xl bg-[#FFF6EA]/95 px-2.5 py-1 text-[11px] shadow-xs">
      <span className="truncate font-bold text-[#3B220F]">{label}</span>
      <div className="flex items-center gap-0.5">
        {capturedPieces.slice(0, 12).map((sym, idx) => (
          <ChessPieceSvg
            key={`${sym}-${idx}`}
            type={sym}
            color={capturedPieceColor}
            className="h-3.5 w-3.5"
          />
        ))}
        {lead > 0 && (
          <span className="ml-1 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
            +{lead}
          </span>
        )}
      </div>
    </div>
  );
}

function ChessPieceSvg({
  type,
  color,
  className = "",
}: {
  type: PieceSymbol;
  color: Color;
  className?: string;
}) {
  const fill = color === "w" ? "#F8FAFC" : "#0F172A";
  const stroke = color === "w" ? "#1E293B" : "#E2E8F0";
  const accent = color === "w" ? "#94A3B8" : "#64748B";

  return (
    <svg
      viewBox="0 0 45 45"
      className={className}
      aria-hidden="true"
    >
      {type === "p" && (
        <path
          d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z"
          fill={fill}
          stroke={stroke}
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {type === "r" && (
        <g
          fill={fill}
          stroke={stroke}
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5" />
          <path d="M34 14l-3 3H14l-3-3" />
          <path d="M31 17v12.5H14V17" />
          <path d="M31 29.5l1.5 2.5h-20l1.5-2.5" />
          <path d="M11 14h23" fill="none" stroke={accent} />
        </g>
      )}
      {type === "n" && (
        <g
          fill={fill}
          stroke={stroke}
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21" />
          <path d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3" />
          <circle cx="15" cy="15.5" r="1" fill={stroke} />
        </g>
      )}
      {type === "b" && (
        <g
          fill={fill}
          stroke={stroke}
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z" />
          <path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z" />
          <circle cx="22.5" cy="8" r="2.5" />
          <path d="M17.5 26h10M15 30h15M22.5 15.5v5M20 18h5" fill="none" stroke={accent} />
        </g>
      )}
      {type === "q" && (
        <g
          fill={fill}
          stroke={stroke}
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="6" cy="12" r="2.2" />
          <circle cx="14" cy="9" r="2.2" />
          <circle cx="22.5" cy="8" r="2.2" />
          <circle cx="31" cy="9" r="2.2" />
          <circle cx="39" cy="12" r="2.2" />
          <path d="M9 26c8.5-1.5 21-1.5 27 0l2-12-7 11V11l-5.5 13.5-3-15-3 15-5.5-13.5V25L7 14l2 12z" />
          <path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z" />
        </g>
      )}
      {type === "k" && (
        <g
          fill={fill}
          stroke={stroke}
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M22.5 11.63V6M20 8h5" fill="none" />
          <path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5" />
          <path d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z" />
          <path d="M11.5 30c5.5-3 15.5-3 21 0M11.5 33.5c5.5-3 15.5-3 21 0" fill="none" stroke={accent} />
        </g>
      )}
    </svg>
  );
}
