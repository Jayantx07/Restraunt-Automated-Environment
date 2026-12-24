"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Copy,
  Crown,
  Eye,
  EyeOff,
  Play,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Users,
  Vote,
} from "lucide-react";
import type { Dictionary } from "@/frontend/i18n/types";
import { arcadeAudio } from "@/frontend/lib/arcade-audio";
import type { LocalBoltProgress } from "@/frontend/lib/arcade-progress";
import {
  canStartImposterRound,
  createImposterRound,
  evaluateImposterLastGuess,
  IMPOSTER_WORD_PACKS,
  resolveImposterVotes,
  type ImposterPackId,
  type ImposterRoundConfig,
  type ImposterVoteResult,
  type ImposterWinnerSide,
} from "@/frontend/lib/imposter-spy";
import type {
  LobbyPeer,
  RoomChannelEvent,
} from "@/frontend/components/guest/arcade/useTableArcadeChannel";

type ImposterPhase = "lobby" | "reveal" | "voting" | "imposter_guess" | "result";

type ImposterBroadcastMessage =
  | {
      action: "start_round";
      round: ImposterRoundConfig;
    }
  | {
      action: "open_voting";
      roundId: string;
    }
  | {
      action: "cast_vote";
      roundId: string;
      voterPeerId: string;
      targetPeerId: string;
    }
  | {
      action: "imposter_guess";
      roundId: string;
      guessWord: string;
    }
  | {
      action: "reset_lobby";
    };

export interface ImposterSpyGameProps {
  dict: Dictionary;
  muted: boolean;
  tableLabel: string;
  progress: LocalBoltProgress;
  restartSignal?: number;
  onOutcome: (params: {
    won: boolean;
    xpEarned: number;
    score: number;
    isClutchImposterWin?: boolean;
  }) => void;
  lobby: {
    peerId: string;
    connected: boolean;
    imposterJoined: boolean;
    setImposterJoined: (joined: boolean) => void;
    imposterMembers: LobbyPeer[];
    sendRoomBroadcast: (
      event: RoomChannelEvent,
      payload: Record<string, unknown>,
    ) => Promise<void>;
    subscribeRoomBroadcast: (
      event: RoomChannelEvent,
      listener: (payload: Record<string, unknown>) => void,
    ) => () => void;
  };
}

function makeImposterRoundId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `imp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function ImposterSpyGame({
  dict,
  muted,
  tableLabel,
  progress,
  restartSignal = 0,
  onOutcome,
  lobby,
}: ImposterSpyGameProps) {
  const [selectedPack, setSelectedPack] = useState<ImposterPackId>("mix");
  const [phase, setPhase] = useState<ImposterPhase>("lobby");
  const [round, setRound] = useState<ImposterRoundConfig | null>(null);
  const [peeking, setPeeking] = useState(false);
  const [votes, setVotes] = useState<Record<string, string>>({});
  const [finalGuessWord, setFinalGuessWord] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const outcomeRecordedForRoundRef = useRef<string | null>(null);

  const { setImposterJoined, subscribeRoomBroadcast, sendRoomBroadcast } = lobby;

  const prevRestartRef = useRef(restartSignal);
  useEffect(() => {
    if (restartSignal !== prevRestartRef.current) {
      prevRestartRef.current = restartSignal;
      setRound(null);
      setVotes({});
      setFinalGuessWord(null);
      setPeeking(false);
      setPhase("lobby");
      void sendRoomBroadcast("imposter_event", { action: "reset_lobby" });
    }
  }, [restartSignal, sendRoomBroadcast]);

  // Join Imposter table room presence while this game view is active
  useEffect(() => {
    setImposterJoined(true);
    return () => {
      setImposterJoined(false);
    };
  }, [setImposterJoined]);

  // Listen to tablemates' Imposter broadcast events
  useEffect(() => {
    return subscribeRoomBroadcast("imposter_event", (raw) => {
      const msg = raw as unknown as ImposterBroadcastMessage;
      if (!msg?.action) return;

      if (msg.action === "start_round" && msg.round) {
        outcomeRecordedForRoundRef.current = null;
        setRound(msg.round);
        setVotes({});
        setFinalGuessWord(null);
        setPeeking(false);
        setPhase("reveal");
        arcadeAudio.reveal(muted);
      } else if (msg.action === "open_voting") {
        setRound((curr) => {
          if (!curr || curr.roundId !== msg.roundId) return curr;
          setPhase("voting");
          return curr;
        });
      } else if (msg.action === "cast_vote") {
        setRound((curr) => {
          if (!curr || curr.roundId !== msg.roundId) return curr;
          setVotes((prev) => ({
            ...prev,
            [msg.voterPeerId]: msg.targetPeerId,
          }));
          return curr;
        });
      } else if (msg.action === "imposter_guess") {
        setRound((curr) => {
          if (!curr || curr.roundId !== msg.roundId) return curr;
          setFinalGuessWord(msg.guessWord);
          setPhase("result");
          return curr;
        });
      } else if (msg.action === "reset_lobby") {
        setRound(null);
        setVotes({});
        setFinalGuessWord(null);
        setPeeking(false);
        setPhase("lobby");
      }
    });
  }, [muted, subscribeRoomBroadcast]);

  const activePlayers = useMemo(() => {
    const map = new Map<string, LobbyPeer>();
    for (const m of lobby.imposterMembers) {
      map.set(m.peerId, m);
    }
    return map;
  }, [lobby.imposterMembers]);

  const seatedPlayers = lobby.imposterMembers.slice(0, 6);
  const isHost =
    seatedPlayers.length > 0 && seatedPlayers[0]?.peerId === lobby.peerId;
  const enoughPlayers = canStartImposterRound(seatedPlayers.length);

  const voteResult: ImposterVoteResult | null = useMemo(() => {
    if (!round) return null;
    if (Object.keys(votes).length < round.playerIds.length) return null;
    return resolveImposterVotes(votes, round.playerIds, round.imposterPeerId);
  }, [round, votes]);

  const effectivePhase: ImposterPhase = useMemo(() => {
    if (!round || phase === "lobby") return "lobby";
    if (finalGuessWord !== null) return "result";
    if (voteResult) {
      return voteResult.imposterCaught ? "imposter_guess" : "result";
    }
    return phase;
  }, [finalGuessWord, phase, round, voteResult]);

  // Play check cue once when entering Imposter's last-guess twist
  const twistCuedRoundRef = useRef<string | null>(null);
  useEffect(() => {
    if (
      effectivePhase === "imposter_guess" &&
      round &&
      twistCuedRoundRef.current !== round.roundId
    ) {
      twistCuedRoundRef.current = round.roundId;
      arcadeAudio.check(muted);
    }
  }, [effectivePhase, muted, round]);

  const finalOutcome: {
    winner: ImposterWinnerSide;
    reason: string;
  } | null = useMemo(() => {
    if (effectivePhase !== "result" || !round || !voteResult) return null;
    if (!voteResult.imposterCaught) {
      return {
        winner: "imposter",
        reason: voteResult.isTie
          ? "The table tied the vote — the Imposter slipped away!"
          : "Wrong accusation! The Imposter fooled the table.",
      };
    }
    if (finalGuessWord) {
      const twist = evaluateImposterLastGuess(round.secretWord, finalGuessWord);
      return twist.winner === "imposter"
        ? {
            winner: "imposter",
            reason: `Caught, but the Imposter guessed "${round.secretWord}" on the final twist!`,
          }
        : {
            winner: "crew",
            reason: `Caught! Imposter guessed "${finalGuessWord}" instead of "${round.secretWord}".`,
          };
    }
    return null;
  }, [effectivePhase, finalGuessWord, round, voteResult]);

  // Persist XP & wins once per finished round
  useEffect(() => {
    if (!round || !finalOutcome) return;
    if (outcomeRecordedForRoundRef.current === round.roundId) return;
    outcomeRecordedForRoundRef.current = round.roundId;

    const amImposter = round.imposterPeerId === lobby.peerId;
    const iWon =
      (amImposter && finalOutcome.winner === "imposter") ||
      (!amImposter && finalOutcome.winner === "crew");

    if (iWon) {
      const isClutch = Boolean(amImposter && voteResult?.imposterCaught);
      const xpEarned = amImposter ? (isClutch ? 130 : 100) : 75;
      const score = amImposter ? (isClutch ? 350 : 280) : 200;
      arcadeAudio.win(muted, isClutch);
      onOutcome({
        won: true,
        xpEarned,
        score,
        isClutchImposterWin: isClutch,
      });
    } else {
      arcadeAudio.lose(muted);
      onOutcome({ won: false, xpEarned: 20, score: 50 });
    }
  }, [finalOutcome, lobby.peerId, muted, onOutcome, round, voteResult?.imposterCaught]);

  const handleCopyInvite = async () => {
    arcadeAudio.tap(muted);
    const shareText =
      typeof window !== "undefined"
        ? `Join our ${tableLabel} table game ("Who is the Imposter?") here: ${window.location.href}`
        : `Scan the ${tableLabel} QR and open Games Arcade!`;
    try {
      await navigator.clipboard.writeText(shareText);
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 2000);
    } catch {
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 2000);
    }
  };

  const handleStartRound = async () => {
    if (!enoughPlayers) return;
    arcadeAudio.reveal(muted);
    const newRound = createImposterRound({
      roundId: makeImposterRoundId(),
      hostPeerId: lobby.peerId,
      playerIds: seatedPlayers.map((p) => p.peerId),
      packId: selectedPack,
    });
    outcomeRecordedForRoundRef.current = null;
    setRound(newRound);
    setVotes({});
    setFinalGuessWord(null);
    setPeeking(false);
    setPhase("reveal");

    await sendRoomBroadcast("imposter_event", {
      action: "start_round",
      round: newRound,
    });
  };

  const handleOpenVoting = async () => {
    if (!round) return;
    arcadeAudio.tap(muted);
    setPhase("voting");
    await sendRoomBroadcast("imposter_event", {
      action: "open_voting",
      roundId: round.roundId,
    });
  };

  const handleCastVote = async (targetPeerId: string) => {
    if (!round) return;
    arcadeAudio.place(muted, true);
    setVotes((prev) => ({ ...prev, [lobby.peerId]: targetPeerId }));
    await sendRoomBroadcast("imposter_event", {
      action: "cast_vote",
      roundId: round.roundId,
      voterPeerId: lobby.peerId,
      targetPeerId,
    });
  };

  const handleImposterGuess = async (guessWord: string) => {
    if (!round) return;
    arcadeAudio.tap(muted);
    setFinalGuessWord(guessWord);
    setPhase("result");
    await sendRoomBroadcast("imposter_event", {
      action: "imposter_guess",
      roundId: round.roundId,
      guessWord,
    });
  };

  const handleResetLobby = async () => {
    arcadeAudio.tap(muted);
    setRound(null);
    setVotes({});
    setFinalGuessWord(null);
    setPeeking(false);
    setPhase("lobby");
    await sendRoomBroadcast("imposter_event", { action: "reset_lobby" });
  };

  const amImposter = round?.imposterPeerId === lobby.peerId;
  const myVote = votes[lobby.peerId];

  const getPlayerLabel = (id: string) => {
    const found = activePlayers.get(id);
    if (id === lobby.peerId) {
      return `${found?.displayName || "You"} (You)`;
    }
    return found?.displayName || "Tablemate";
  };

  const getPlayerAvatar = (id: string) =>
    activePlayers.get(id)?.avatarEmoji || "🕵️";

  return (
    <div className="space-y-3" data-testid="imposter-spy-game">
      {/* LOBBY PHASE */}
      {effectivePhase === "lobby" && (
        <div className="space-y-3">
          <div className="rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[12px]">
                <span
                  className={`h-2.5 w-2.5 rounded-full ${
                    lobby.connected
                      ? "bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.6)]"
                      : "bg-[#B0B0B0]"
                  }`}
                />
                <span className="font-bold text-[#1E1E1E]">
                  Table Spy Room ({tableLabel})
                </span>
              </div>
              <span className="rounded-full bg-[#FFF2EA] px-2.5 py-0.5 text-[11px] font-semibold text-[#F55905]">
                {seatedPlayers.length}/6 players
              </span>
            </div>

            <p className="mt-1.5 text-[11px] leading-relaxed text-[#7A7A7A]">
              No room codes needed — anyone scanning {tableLabel} QR and opening
              Imposter joins automatically.
            </p>

            {/* Joined Players Pills */}
            <div className="mt-3 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {seatedPlayers.map((member, idx) => (
                <div
                  key={member.peerId}
                  className="flex items-center gap-2 rounded-xl border border-[#E5E5E5] bg-white px-2.5 py-2 text-[12px]"
                >
                  <span className="text-base">{member.avatarEmoji}</span>
                  <span className="truncate font-semibold text-[#1E1E1E]">
                    {member.peerId === lobby.peerId
                      ? `${member.displayName} (You)`
                      : member.displayName}
                  </span>
                  {idx === 0 && (
                    <Crown
                      className="ml-auto h-3.5 w-3.5 shrink-0 text-amber-500"
                      aria-label="Host"
                    />
                  )}
                </div>
              ))}
            </div>

            {/* Safeguard 3: Graceful <3 players waiting banner + copy/invite */}
            {!enoughPlayers && (
              <div className="mt-3 rounded-2xl border border-dashed border-[#F55905]/35 bg-[#FFF2EA]/80 p-3 text-center">
                <Users className="mx-auto h-5 w-5 text-[#F55905]" />
                <p className="mt-1.5 text-[12px] font-bold text-[#1E1E1E]">
                  Waiting for 3+ tablemates on this table
                </p>
                <p className="mt-1 text-[11px] text-[#7A7A7A]">
                  Need {Math.max(1, 3 - seatedPlayers.length)} more{" "}
                  {3 - seatedPlayers.length === 1 ? "friend" : "friends"} to scan
                  the {tableLabel} QR &amp; open Imposter (supports 3–6 players).
                </p>
                <button
                  type="button"
                  onClick={() => void handleCopyInvite()}
                  className="mt-2.5 inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#1E1E1E] px-3.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-[#333333]"
                >
                  {copiedInvite ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      <span>Table Link Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 text-[#F55905]" />
                      <span>Copy Table QR Link for Friends</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>

          {/* Word Pack Picker */}
          <div className="rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#7A7A7A]">
              Topic Pack
            </p>
            <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              <button
                type="button"
                onClick={() => {
                  arcadeAudio.tap(muted);
                  setSelectedPack("mix");
                }}
                className={`flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-2.5 text-[11px] font-semibold transition ${
                  selectedPack === "mix"
                    ? "border-[#1E1E1E] bg-[#1E1E1E] text-white"
                    : "border-[#E5E5E5] bg-white text-[#5A5A5A] hover:border-[#CCCCCC]"
                }`}
              >
                <span>🎲</span>
                <span>All Packs Mix</span>
              </button>
              {IMPOSTER_WORD_PACKS.map((pack) => (
                <button
                  key={pack.id}
                  type="button"
                  onClick={() => {
                    arcadeAudio.tap(muted);
                    setSelectedPack(pack.id);
                  }}
                  className={`flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-2.5 text-[11px] font-semibold transition ${
                    selectedPack === pack.id
                      ? "border-[#1E1E1E] bg-[#1E1E1E] text-white"
                      : "border-[#E5E5E5] bg-white text-[#5A5A5A] hover:border-[#CCCCCC]"
                  }`}
                >
                  <span>{pack.emoji}</span>
                  <span className="truncate">{pack.name}</span>
                </button>
              ))}
            </div>

            <div className="mt-3">
              {isHost ? (
                <button
                  type="button"
                  disabled={!enoughPlayers}
                  onClick={() => void handleStartRound()}
                  className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[#1E1E1E] px-4 text-[13px] font-semibold text-white shadow-sm transition hover:bg-[#333333] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Play className="h-4 w-4 text-[#F55905]" />
                  <span>
                    {enoughPlayers
                      ? `Deal Secret Roles (${seatedPlayers.length} Players)`
                      : `Need 3–6 Players (${seatedPlayers.length}/3)`}
                  </span>
                </button>
              ) : (
                <p className="rounded-full border border-[#E5E5E5] bg-white px-4 py-2.5 text-center text-[12px] text-[#5A5A5A]">
                  Waiting for host ({seatedPlayers[0]?.displayName || "Tablemate"})
                  to start the round...
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ROLE REVEAL PHASE (Tap-and-Hold Privacy Card) */}
      {effectivePhase === "reveal" && round && (
        <div className="space-y-3">
          <div className="flex items-center justify-between rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-3.5 py-2.5 text-[12px]">
            <span className="font-semibold text-[#F55905]">
              Pack: {round.packName}
            </span>
            <span className="text-[11px] text-[#7A7A7A]">
              {round.playerIds.length} players in round
            </span>
          </div>

          <button
            type="button"
            onPointerDown={() => {
              setPeeking(true);
              arcadeAudio.tap(muted);
            }}
            onPointerUp={() => setPeeking(false)}
            onPointerLeave={() => setPeeking(false)}
            onPointerCancel={() => setPeeking(false)}
            onKeyDown={(e) => {
              if (e.key === " " || e.key === "Enter") {
                setPeeking(true);
              }
            }}
            onKeyUp={() => setPeeking(false)}
            aria-label="Hold to peek at your secret role"
            className={`relative flex min-h-48 w-full cursor-pointer select-none flex-col items-center justify-center rounded-3xl border p-5 text-center transition ${
              peeking
                ? amImposter
                  ? "border-rose-300 bg-rose-50 text-[#1E1E1E] shadow-md"
                  : "border-emerald-300 bg-emerald-50 text-[#1E1E1E] shadow-md"
                : "border-[#E5E5E5] bg-gradient-to-br from-[#FFF2EA] to-white hover:border-[#F55905]/50"
            }`}
          >
            {peeking ? (
              amImposter ? (
                <>
                  <ShieldAlert className="h-9 w-9 text-rose-600" />
                  <p className="mt-2 text-[11px] font-bold uppercase tracking-widest text-rose-600">
                    Keep a straight face
                  </p>
                  <p className="mt-1 text-xl font-extrabold text-[#1E1E1E]">
                    YOU ARE THE IMPOSTER
                  </p>
                  <p className="mt-1.5 text-[11px] text-[#5A5A5A]">
                    Blend in! Listen to others&apos; one-word clues in the{" "}
                    {round.packName} pack.
                  </p>
                </>
              ) : (
                <>
                  <Eye className="h-8 w-8 text-emerald-600" />
                  <p className="mt-2 text-[11px] font-bold uppercase tracking-widest text-emerald-700">
                    Secret Table Word
                  </p>
                  <p className="mt-1 text-2xl font-extrabold text-[#1E1E1E]">
                    {round.secretWord}
                  </p>
                  <p className="mt-1.5 text-[11px] text-[#5A5A5A]">
                    Give a subtle 1-word clue without making it obvious to the
                    Imposter!
                  </p>
                </>
              )
            ) : (
              <>
                <EyeOff className="h-8 w-8 text-[#F55905]" />
                <p className="mt-2.5 text-[15px] font-bold text-[#1E1E1E]">
                  Hold to Peek at Your Role
                </p>
                <p className="mt-1 max-w-xs text-[11px] text-[#7A7A7A]">
                  Release immediately to hide your card before a tablemate looks
                  over.
                </p>
              </>
            )}
          </button>

          <div className="rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] p-3 text-[11px] leading-relaxed text-[#5A5A5A]">
            <strong className="text-[#1E1E1E]">How to play:</strong> Go around the
            table giving 1 quick clue each. When ready, call a live vote!
          </div>

          {round.hostPeerId === lobby.peerId ? (
            <button
              type="button"
              onClick={() => void handleOpenVoting()}
              className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[#F55905] px-4 text-[13px] font-semibold text-white shadow-sm transition hover:bg-[#E04E00]"
            >
              <Vote className="h-4 w-4" />
              <span>Start Live Table Vote</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleOpenVoting()}
              className="inline-flex min-h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-[#E5E5E5] bg-white px-4 text-[12px] font-semibold text-[#1E1E1E] hover:bg-[#F7F7F7]"
            >
              <Vote className="h-4 w-4" />
              <span>Ready to Vote</span>
            </button>
          )}
        </div>
      )}

      {/* VOTING PHASE */}
      {effectivePhase === "voting" && round && (
        <div className="space-y-3">
          <div className="flex items-center justify-between rounded-2xl border border-[#F55905]/25 bg-[#FFF2EA] px-3.5 py-2.5 text-[12px]">
            <span className="font-semibold text-[#8A2F07]">
              Who is the Imposter? Tap to vote
            </span>
            <span className="tabular-nums font-bold text-[#1E1E1E]">
              {Object.keys(votes).length}/{round.playerIds.length} voted
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {round.playerIds.map((pid) => {
              const selected = myVote === pid;
              const voteCount = Object.values(votes).filter((v) => v === pid).length;
              return (
                <button
                  key={pid}
                  type="button"
                  onClick={() => void handleCastVote(pid)}
                  className={`flex cursor-pointer items-center justify-between gap-2 rounded-2xl border px-3.5 py-3 text-left transition ${
                    selected
                      ? "border-[#F55905] bg-[#FFF2EA] text-[#1E1E1E] shadow-xs"
                      : "border-[#E5E5E5] bg-white text-[#1E1E1E] hover:bg-[#F7F7F7]"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="text-xl">{getPlayerAvatar(pid)}</span>
                    <span className="truncate text-[13px] font-semibold">
                      {getPlayerLabel(pid)}
                    </span>
                  </div>
                  <span className="shrink-0 rounded-full bg-[#F7F7F7] px-2 py-0.5 text-[10px] font-bold text-[#5A5A5A]">
                    {voteCount} {voteCount === 1 ? "vote" : "votes"}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* IMPOSTER LAST-GUESS TWIST */}
      {effectivePhase === "imposter_guess" && round && (
        <div className="space-y-3 rounded-2xl border border-rose-200 bg-rose-50 p-4">
          <div className="text-center">
            <ShieldAlert className="mx-auto h-7 w-7 text-rose-600" />
            <p className="mt-1.5 text-[14px] font-bold text-[#1E1E1E]">
              Imposter Caught: {getPlayerLabel(round.imposterPeerId)}!
            </p>
            <p className="mt-1 text-[11px] text-[#5A5A5A]">
              Final Twist: If the Imposter guesses the secret {round.packName} word
              right now, they steal the win!
            </p>
          </div>

          {amImposter ? (
            <div className="grid grid-cols-2 gap-1.5">
              {round.decoyChoices.map((choice) => (
                <button
                  key={choice}
                  type="button"
                  onClick={() => void handleImposterGuess(choice)}
                  className="min-h-10 cursor-pointer rounded-xl border border-[#E5E5E5] bg-white px-2.5 py-2 text-[12px] font-semibold text-[#1E1E1E] transition hover:border-[#F55905] hover:bg-[#FFF2EA]"
                >
                  {choice}
                </button>
              ))}
            </div>
          ) : (
            <p className="animate-pulse rounded-xl border border-rose-200 bg-white px-3 py-3 text-center text-[12px] text-[#5A5A5A]">
              Waiting for {getPlayerLabel(round.imposterPeerId)} to lock in their
              final guess...
            </p>
          )}
        </div>
      )}

      {/* RESULT PHASE */}
      {effectivePhase === "result" && round && finalOutcome && (
        <div className="space-y-3 rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] p-4 text-center">
          <Sparkles
            className={`mx-auto h-8 w-8 ${
              finalOutcome.winner === "crew" ? "text-emerald-600" : "text-rose-600"
            }`}
          />
          <p className="text-[16px] font-extrabold text-[#1E1E1E]">
            {finalOutcome.winner === "crew"
              ? "Tablemates Win!"
              : "The Imposter Wins!"}
          </p>
          <p className="text-[12px] text-[#5A5A5A]">{finalOutcome.reason}</p>

          <div className="grid grid-cols-2 gap-2 rounded-2xl border border-[#EBEBEB] bg-white p-3 text-[11px]">
            <div>
              <p className="text-[#7A7A7A]">Secret Word</p>
              <p className="mt-0.5 text-[13px] font-bold text-emerald-700">
                {round.secretWord}
              </p>
            </div>
            <div>
              <p className="text-[#7A7A7A]">Imposter</p>
              <p className="mt-0.5 text-[13px] font-bold text-rose-600">
                {getPlayerAvatar(round.imposterPeerId)}{" "}
                {getPlayerLabel(round.imposterPeerId)}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleResetLobby()}
            className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[#1E1E1E] px-4 text-[13px] font-semibold text-white transition hover:bg-[#333333]"
          >
            <RotateCcw className="h-4 w-4 text-[#F55905]" />
            <span>{dict.playAgain} · Table Lobby</span>
          </button>
        </div>
      )}

      {/* Imposter Stats Footer */}
      <div className="grid grid-cols-3 gap-2 rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-3 py-2 text-center text-[11px]">
        <div className="text-[#5A5A5A]">
          Streak{" "}
          <strong className="tabular-nums text-[#1E1E1E]">{progress.winStreak}</strong>
        </div>
        <div className="text-[#5A5A5A]">
          Clutches{" "}
          <strong className="tabular-nums text-[#F55905]">
            {progress.bossesDefeated}
          </strong>
        </div>
        <div className="text-[#5A5A5A]">
          Wins <strong className="tabular-nums text-[#1E1E1E]">{progress.wins}</strong>
        </div>
      </div>
    </div>
  );
}
