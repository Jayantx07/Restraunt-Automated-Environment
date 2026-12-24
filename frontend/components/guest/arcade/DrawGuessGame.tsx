"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  Brush,
  Crown,
  Eraser,
  Flame,
  Play,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  Undo2,
  Users,
} from "lucide-react";
import type { Dictionary } from "@/frontend/i18n/types";
import { arcadeAudio } from "@/frontend/lib/arcade-audio";
import type { LocalBoltProgress } from "@/frontend/lib/arcade-progress";
import {
  computeDrawRoundRewards,
  DRAW_BRUSH_SIZES,
  DRAW_COLORS,
  hashDrawWord,
  isExactDrawGuess,
  maskDrawWord,
  NORMAL_ROUND_SECONDS,
  pickThreeDrawWords,
  SPEED_BOSS_ROUND_SECONDS,
  TOTAL_DRAW_ROUNDS,
  type NormalizedStroke,
} from "@/frontend/lib/draw-guess";
import type {
  LobbyPeer,
  RoomChannelEvent,
} from "@/frontend/components/guest/arcade/useTableArcadeChannel";

type DrawPhase = "lobby" | "picking" | "drawing" | "round_end" | "match_end";

interface DrawChatEntry {
  id: string;
  senderName: string;
  text: string;
  isSystem?: boolean;
  isCorrect?: boolean;
}

interface ActiveDrawRound {
  gameId: string;
  roundNumber: number;
  isSpeedBossRound: boolean;
  drawerPeerId: string;
  playerOrder: string[];
  wordOptions: [string, string, string];
  chosenWordHash: string | null;
  maskedWord: string | null;
  wordLength: number;
  durationSeconds: number;
  guessedPeerIds: string[];
}

type DrawBroadcastEvent =
  | {
      action: "start_round";
      round: ActiveDrawRound;
      scores: Record<string, number>;
    }
  | {
      action: "word_selected";
      gameId: string;
      roundNumber: number;
      wordHash: string;
      maskedWord: string;
      wordLength: number;
    }
  | {
      action: "stroke_chunk";
      gameId: string;
      roundNumber: number;
      strokeId: string;
      color: string;
      width: number;
      points: Array<{ x: number; y: number }>;
    }
  | {
      action: "undo_stroke";
      gameId: string;
      roundNumber: number;
      strokeId: string;
    }
  | {
      action: "clear_canvas";
      gameId: string;
      roundNumber: number;
    }
  | {
      action: "chat_guess";
      gameId: string;
      roundNumber: number;
      entry: DrawChatEntry;
      correctPeerId?: string;
      guesserDeltaScore?: number;
      drawerDeltaScore?: number;
      drawerDeltaXp?: number;
    }
  | {
      action: "end_round";
      gameId: string;
      roundNumber: number;
      revealedWord: string;
      scores: Record<string, number>;
    }
  | {
      action: "reset_lobby";
    };

export interface DrawGuessGameProps {
  dict: Dictionary;
  muted: boolean;
  tableLabel: string;
  progress: LocalBoltProgress;
  restartSignal?: number;
  onSaveResult: (params: {
    won: boolean;
    xpEarned: number;
    score: number;
    clearedSpeedBoss?: boolean;
  }) => void;
  lobby: {
    peerId: string;
    selfMember: LobbyPeer;
    connected: boolean;
    drawJoined: boolean;
    setDrawJoined: (joined: boolean) => void;
    drawMembers: LobbyPeer[];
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

const STROKE_THROTTLE_MS = 50;

export function DrawGuessGame({
  muted,
  tableLabel,
  progress,
  restartSignal = 0,
  onSaveResult,
  lobby,
}: DrawGuessGameProps) {
  const [phase, setPhase] = useState<DrawPhase>("lobby");
  const [warmupOpen, setWarmupOpen] = useState(false);
  const [round, setRound] = useState<ActiveDrawRound | null>(null);
  const [secretWordLocal, setSecretWordLocal] = useState<string | null>(null);
  const [revealedWord, setRevealedWord] = useState<string | null>(null);
  const [scores, setScores] = useState<Record<string, number>>({});
  const [strokes, setStrokes] = useState<NormalizedStroke[]>([]);
  const [chatFeed, setChatFeed] = useState<DrawChatEntry[]>([]);
  const [guessInput, setGuessInput] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(NORMAL_ROUND_SECONDS);
  const [usedWords, setUsedWords] = useState<string[]>([]);
  const [sessionXp, setSessionXp] = useState(0);

  const [brushColor, setBrushColor] = useState<string>(DRAW_COLORS[1]);
  const [brushSize, setBrushSize] = useState<number>(DRAW_BRUSH_SIZES[1]);

  const roundRef = useRef<ActiveDrawRound | null>(null);
  const secretWordRef = useRef<string | null>(null);
  const scoresRef = useRef<Record<string, number>>({});
  const secondsLeftRef = useRef<number>(NORMAL_ROUND_SECONDS);
  const sessionXpRef = useRef<number>(0);
  const matchAwardedRef = useRef<string | null>(null);

  useEffect(() => {
    roundRef.current = round;
  }, [round]);

  useEffect(() => {
    secretWordRef.current = secretWordLocal;
  }, [secretWordLocal]);

  useEffect(() => {
    scoresRef.current = scores;
  }, [scores]);

  useEffect(() => {
    secondsLeftRef.current = secondsLeft;
  }, [secondsLeft]);

  useEffect(() => {
    sessionXpRef.current = sessionXp;
  }, [sessionXp]);

  const { setDrawJoined, sendRoomBroadcast, subscribeRoomBroadcast } = lobby;

  const prevRestartRef = useRef(restartSignal);
  useEffect(() => {
    if (restartSignal !== prevRestartRef.current) {
      prevRestartRef.current = restartSignal;
      setRound(null);
      setSecretWordLocal(null);
      setRevealedWord(null);
      setStrokes([]);
      setChatFeed([]);
      setPhase("lobby");
      void sendRoomBroadcast("draw_event", { action: "reset_lobby" });
    }
  }, [restartSignal, sendRoomBroadcast]);

  useEffect(() => {
    setDrawJoined(true);
    return () => {
      setDrawJoined(false);
    };
  }, [setDrawJoined]);

  // Listen to tablemates' Draw & Guess broadcasts
  useEffect(() => {
    return subscribeRoomBroadcast("draw_event", (raw) => {
      const msg = raw as unknown as DrawBroadcastEvent;
      if (!msg?.action) return;

      if (msg.action === "start_round") {
        setWarmupOpen(false);
        setRound(msg.round);
        setSecretWordLocal(null);
        setRevealedWord(null);
        setScores(msg.scores);
        setStrokes([]);
        setChatFeed([
          {
            id: `sys-${Date.now()}`,
            senderName: "Arcade",
            text: msg.round.isSpeedBossRound
              ? "🔥 SPEED BOSS ROUND! Double XP active!"
              : `Round ${msg.round.roundNumber} started! Drawer is picking a word...`,
            isSystem: true,
          },
        ]);
        setSecondsLeft(msg.round.durationSeconds);
        setPhase("picking");
        arcadeAudio.reveal(muted);
      } else if (msg.action === "word_selected") {
        setRound((curr) =>
          curr &&
          curr.gameId === msg.gameId &&
          curr.roundNumber === msg.roundNumber
            ? {
                ...curr,
                chosenWordHash: msg.wordHash,
                maskedWord: msg.maskedWord,
                wordLength: msg.wordLength,
              }
            : curr,
        );
        setPhase("drawing");
        arcadeAudio.tap(muted);
      } else if (msg.action === "stroke_chunk") {
        const currRound = roundRef.current;
        if (
          !currRound ||
          currRound.gameId !== msg.gameId ||
          currRound.roundNumber !== msg.roundNumber
        ) {
          return;
        }
        setStrokes((prev) => {
          const idx = prev.findIndex((s) => s.id === msg.strokeId);
          if (idx === -1) {
            return [
              ...prev,
              {
                id: msg.strokeId,
                color: msg.color,
                width: msg.width,
                points: msg.points,
              },
            ];
          }
          const copy = [...prev];
          copy[idx] = {
            ...copy[idx],
            points: [...copy[idx].points, ...msg.points],
          };
          return copy;
        });
      } else if (msg.action === "undo_stroke") {
        setStrokes((prev) => prev.filter((s) => s.id !== msg.strokeId));
      } else if (msg.action === "clear_canvas") {
        setStrokes([]);
      } else if (msg.action === "chat_guess") {
        setChatFeed((prev) => [...prev.slice(-24), msg.entry]);
        if (msg.correctPeerId) {
          arcadeAudio.guessCorrect(muted);
          setRound((curr) =>
            curr &&
            curr.gameId === msg.gameId &&
            curr.roundNumber === msg.roundNumber &&
            !curr.guessedPeerIds.includes(msg.correctPeerId!)
              ? {
                  ...curr,
                  guessedPeerIds: [...curr.guessedPeerIds, msg.correctPeerId!],
                }
              : curr,
          );
          setScores((prev) => {
            const next = { ...prev };
            if (msg.correctPeerId && msg.guesserDeltaScore) {
              next[msg.correctPeerId] =
                (next[msg.correctPeerId] ?? 0) + msg.guesserDeltaScore;
            }
            const drawerId = roundRef.current?.drawerPeerId;
            if (drawerId && msg.drawerDeltaScore) {
              next[drawerId] = (next[drawerId] ?? 0) + msg.drawerDeltaScore;
              if (drawerId === lobby.peerId && msg.drawerDeltaXp) {
                setSessionXp((x) => x + msg.drawerDeltaXp!);
              }
            }
            return next;
          });
        }
      } else if (msg.action === "end_round") {
        setRevealedWord(msg.revealedWord);
        setScores(msg.scores);
        setPhase(
          msg.roundNumber >= TOTAL_DRAW_ROUNDS ? "match_end" : "round_end",
        );
      } else if (msg.action === "reset_lobby") {
        setRound(null);
        setSecretWordLocal(null);
        setRevealedWord(null);
        setStrokes([]);
        setChatFeed([]);
        setPhase("lobby");
      }
    });
  }, [lobby.peerId, muted, subscribeRoomBroadcast]);

  const membersMap = useMemo(() => {
    const map = new Map<string, LobbyPeer>();
    for (const m of lobby.drawMembers) map.set(m.peerId, m);
    return map;
  }, [lobby.drawMembers]);

  const getPlayerName = (id: string) => {
    const m = membersMap.get(id);
    if (id === lobby.peerId) return `${m?.displayName || "You"} (You)`;
    return m?.displayName || "Tablemate";
  };

  const isHost =
    lobby.drawMembers.length > 0 &&
    lobby.drawMembers[0]?.peerId === lobby.peerId;
  const isDrawer = round?.drawerPeerId === lobby.peerId;

  const endCurrentRound = useCallback(
    async (wordToReveal: string) => {
      const curr = roundRef.current;
      if (!curr) return;
      const finalScores = scoresRef.current;
      setRevealedWord(wordToReveal);
      setPhase(
        curr.roundNumber >= TOTAL_DRAW_ROUNDS ? "match_end" : "round_end",
      );
      await sendRoomBroadcast("draw_event", {
        action: "end_round",
        gameId: curr.gameId,
        roundNumber: curr.roundNumber,
        revealedWord: wordToReveal,
        scores: finalScores,
      });
    },
    [sendRoomBroadcast],
  );

  // Drawer-authoritative round clock during drawing phase
  useEffect(() => {
    if (phase !== "drawing" || !round) return;
    const interval = window.setInterval(() => {
      setSecondsLeft((prev) => {
        const next = Math.max(0, prev - 1);
        if (next === 0 && isDrawer && secretWordRef.current) {
          void endCurrentRound(secretWordRef.current);
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [endCurrentRound, isDrawer, phase, round]);

  // If all guessers guessed correctly, drawer ends round smoothly
  useEffect(() => {
    if (phase !== "drawing" || !round || !isDrawer || !secretWordLocal) return;
    const guesserCount = Math.max(1, round.playerOrder.length - 1);
    if (round.guessedPeerIds.length >= guesserCount) {
      const timer = window.setTimeout(() => {
        void endCurrentRound(secretWordLocal);
      }, 650);
      return () => window.clearTimeout(timer);
    }
  }, [endCurrentRound, isDrawer, phase, round, secretWordLocal]);

  // Persist final match XP, wins, and Speed Boss badge once on match_end
  useEffect(() => {
    if (phase !== "match_end" || !round) return;
    if (matchAwardedRef.current === round.gameId) return;
    matchAwardedRef.current = round.gameId;

    const myScore = scores[lobby.peerId] ?? 0;
    const topScore = Math.max(0, ...Object.values(scores));
    const won = myScore > 0 && myScore >= topScore;
    const xpEarned = Math.max(30, sessionXpRef.current + (won ? 60 : 20));
    if (won) {
      arcadeAudio.win(muted, round.isSpeedBossRound);
    } else {
      arcadeAudio.reveal(muted);
    }

    onSaveResult({
      won,
      xpEarned,
      score: myScore,
      clearedSpeedBoss: won && round.isSpeedBossRound,
    });
  }, [lobby.peerId, muted, onSaveResult, phase, round, scores]);

  const startRoundNumber = async (
    roundNum: number,
    existingGameId?: string,
    existingScores?: Record<string, number>,
  ) => {
    const order = lobby.drawMembers.map((m) => m.peerId);
    if (order.length < 2) return;

    const isBoss = roundNum >= TOTAL_DRAW_ROUNDS;
    const drawerPeerId = order[(roundNum - 1) % order.length];
    const wordOptions = pickThreeDrawWords(usedWords);
    const gameId =
      existingGameId ?? `dg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const initialScores: Record<string, number> =
      existingScores ??
      Object.fromEntries(order.map((id) => [id, 0]));

    const newRound: ActiveDrawRound = {
      gameId,
      roundNumber: roundNum,
      isSpeedBossRound: isBoss,
      drawerPeerId,
      playerOrder: order,
      wordOptions,
      chosenWordHash: null,
      maskedWord: null,
      wordLength: 0,
      durationSeconds: isBoss ? SPEED_BOSS_ROUND_SECONDS : NORMAL_ROUND_SECONDS,
      guessedPeerIds: [],
    };

    if (roundNum === 1) {
      matchAwardedRef.current = null;
      setSessionXp(0);
    }

    setWarmupOpen(false);
    setRound(newRound);
    setSecretWordLocal(null);
    setRevealedWord(null);
    setScores(initialScores);
    setStrokes([]);
    setSecondsLeft(newRound.durationSeconds);
    setChatFeed([
      {
        id: `sys-${Date.now()}`,
        senderName: "Arcade",
        text: isBoss
          ? "🔥 SPEED BOSS ROUND! Double XP active!"
          : `Round ${roundNum} started! Drawer is picking a word...`,
        isSystem: true,
      },
    ]);
    setPhase("picking");
    arcadeAudio.reveal(muted);

    await sendRoomBroadcast("draw_event", {
      action: "start_round",
      round: newRound,
      scores: initialScores,
    });
  };

  const handleSelectWord = async (word: string) => {
    if (!round) return;
    arcadeAudio.tap(muted);
    const wordHash = hashDrawWord(word);
    const maskedWord = maskDrawWord(word);
    setSecretWordLocal(word);
    setUsedWords((prev) => [...prev, word]);
    setRound((curr) =>
      curr
        ? {
            ...curr,
            chosenWordHash: wordHash,
            maskedWord,
            wordLength: word.length,
          }
        : curr,
    );
    setPhase("drawing");

    await sendRoomBroadcast("draw_event", {
      action: "word_selected",
      gameId: round.gameId,
      roundNumber: round.roundNumber,
      wordHash,
      maskedWord,
      wordLength: word.length,
    });
  };

  const handleGuessSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!round || isDrawer || phase !== "drawing") return;
    const text = guessInput.trim();
    if (!text) return;
    setGuessInput("");

    const alreadyGuessed = round.guessedPeerIds.includes(lobby.peerId);
    const isMatch =
      !alreadyGuessed &&
      Boolean(round.chosenWordHash) &&
      isExactDrawGuess(text, round.chosenWordHash!);

    if (isMatch) {
      const rewards = computeDrawRoundRewards({
        isSpeedBossRound: round.isSpeedBossRound,
        secondsRemaining: secondsLeftRef.current,
        roundSeconds: round.durationSeconds,
        guessRank: round.guessedPeerIds.length,
      });

      const entry: DrawChatEntry = {
        id: `g-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        senderName: lobby.selfMember.displayName,
        text: `guessed the word! (+${rewards.guesserScore} pts · +${rewards.guesserXp} XP)`,
        isCorrect: true,
      };

      arcadeAudio.guessCorrect(muted);
      setSessionXp((x) => x + rewards.guesserXp);
      setChatFeed((prev) => [...prev.slice(-24), entry]);
      setRound((curr) =>
        curr && !curr.guessedPeerIds.includes(lobby.peerId)
          ? {
              ...curr,
              guessedPeerIds: [...curr.guessedPeerIds, lobby.peerId],
            }
          : curr,
      );
      setScores((prev) => ({
        ...prev,
        [lobby.peerId]: (prev[lobby.peerId] ?? 0) + rewards.guesserScore,
        [round.drawerPeerId]:
          (prev[round.drawerPeerId] ?? 0) + rewards.drawerScore,
      }));

      await sendRoomBroadcast("draw_event", {
        action: "chat_guess",
        gameId: round.gameId,
        roundNumber: round.roundNumber,
        entry,
        correctPeerId: lobby.peerId,
        guesserDeltaScore: rewards.guesserScore,
        drawerDeltaScore: rewards.drawerScore,
        drawerDeltaXp: rewards.drawerXp,
      });
    } else {
      arcadeAudio.tap(muted);
      const entry: DrawChatEntry = {
        id: `g-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        senderName: lobby.selfMember.displayName,
        text,
      };
      setChatFeed((prev) => [...prev.slice(-24), entry]);
      await sendRoomBroadcast("draw_event", {
        action: "chat_guess",
        gameId: round.gameId,
        roundNumber: round.roundNumber,
        entry,
      });
    }
  };

  const handleStrokeCommit = useCallback(
    (stroke: NormalizedStroke) => {
      setStrokes((prev) => {
        const idx = prev.findIndex((s) => s.id === stroke.id);
        if (idx === -1) return [...prev, stroke];
        const copy = [...prev];
        copy[idx] = {
          ...copy[idx],
          points: [...copy[idx].points, ...stroke.points],
        };
        return copy;
      });
    },
    [],
  );

  const handleBroadcastChunk = useCallback(
    (
      strokeId: string,
      color: string,
      width: number,
      points: Array<{ x: number; y: number }>,
    ) => {
      const curr = roundRef.current;
      if (!curr || warmupOpen) return;
      void sendRoomBroadcast("draw_event", {
        action: "stroke_chunk",
        gameId: curr.gameId,
        roundNumber: curr.roundNumber,
        strokeId,
        color,
        width,
        points,
      });
    },
    [sendRoomBroadcast, warmupOpen],
  );

  const handleUndo = () => {
    if (strokes.length === 0) return;
    arcadeAudio.tap(muted);
    const removed = strokes[strokes.length - 1];
    setStrokes((prev) => prev.slice(0, -1));
    if (round && !warmupOpen) {
      void sendRoomBroadcast("draw_event", {
        action: "undo_stroke",
        gameId: round.gameId,
        roundNumber: round.roundNumber,
        strokeId: removed.id,
      });
    }
  };

  const handleClear = () => {
    if (strokes.length === 0) return;
    arcadeAudio.expire(muted);
    setStrokes([]);
    if (round && !warmupOpen) {
      void sendRoomBroadcast("draw_event", {
        action: "clear_canvas",
        gameId: round.gameId,
        roundNumber: round.roundNumber,
      });
    }
  };

  const rankedScores = useMemo(
    () =>
      Object.entries(scores).sort(([, a], [, b]) => b - a),
    [scores],
  );

  return (
    <div className="space-y-3" data-testid="draw-guess-game">
      {/* LOBBY */}
      {phase === "lobby" && (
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
                  Draw &amp; Guess Room ({tableLabel})
                </span>
              </div>
              <span className="rounded-full bg-[#FFF2EA] px-2.5 py-0.5 text-[11px] font-semibold text-[#F55905]">
                {lobby.drawMembers.length} online
              </span>
            </div>

            <p className="mt-1.5 text-[11px] leading-relaxed text-[#7A7A7A]">
              3 fast rounds — pick from 3 prompts, sketch on a Retina canvas, and
              finish with a <strong className="text-[#F55905]">2× XP Speed Boss Round</strong>!
            </p>

            <div className="mt-3 flex flex-wrap gap-1.5">
              {lobby.drawMembers.map((m, idx) => (
                <span
                  key={m.peerId}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#E5E5E5] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#1E1E1E]"
                >
                  <span>{m.avatarEmoji}</span>
                  <span>
                    {m.peerId === lobby.peerId
                      ? `${m.displayName} (You)`
                      : m.displayName}
                  </span>
                  {idx === 0 && <Crown className="h-3 w-3 text-amber-500" />}
                </span>
              ))}
            </div>

            {lobby.drawMembers.length < 2 ? (
              <div className="mt-3 space-y-2.5">
                <div className="rounded-2xl border border-dashed border-[#D8D8D8] bg-white px-4 py-4 text-center">
                  <Users className="mx-auto h-5 w-5 text-[#F55905]" />
                  <p className="mt-1.5 text-[12px] font-semibold text-[#1E1E1E]">
                    Waiting for 1+ tablemate to join Draw &amp; Guess
                  </p>
                  <p className="mt-1 text-[11px] text-[#7A7A7A]">
                    Anyone at {tableLabel} opening Draw &amp; Guess appears here
                    automatically.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    arcadeAudio.tap(muted);
                    setWarmupOpen((w) => !w);
                  }}
                  className="inline-flex min-h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-full bg-[#1E1E1E] px-4 text-[12px] font-semibold text-white hover:bg-[#333333]"
                >
                  <Brush className="h-3.5 w-3.5 text-[#F55905]" />
                  <span>
                    {warmupOpen
                      ? "Hide Practice Sketchpad"
                      : "Try Retina Sketchpad While Waiting"}
                  </span>
                </button>
              </div>
            ) : isHost ? (
              <button
                type="button"
                onClick={() => void startRoundNumber(1)}
                className="mt-3 inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[#1E1E1E] px-4 text-[13px] font-semibold text-white shadow-sm hover:bg-[#333333]"
              >
                <Play className="h-4 w-4 text-[#F55905]" />
                <span>Start 3-Round Pictionary Match</span>
              </button>
            ) : (
              <p className="mt-3 rounded-full border border-[#E5E5E5] bg-white px-4 py-2.5 text-center text-[12px] text-[#5A5A5A]">
                Waiting for host ({lobby.drawMembers[0]?.displayName}) to start...
              </p>
            )}
          </div>

          {warmupOpen && (
            <div className="space-y-2 rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] p-2.5">
              <RetinaDrawCanvas
                canDraw={true}
                strokes={strokes}
                brushColor={brushColor}
                brushSize={brushSize}
                onLocalStrokeAppend={handleStrokeCommit}
                onBroadcastChunk={handleBroadcastChunk}
              />
              <DrawToolbar
                brushColor={brushColor}
                brushSize={brushSize}
                canUndo={strokes.length > 0}
                onPickColor={(c) => {
                  arcadeAudio.tap(muted);
                  setBrushColor(c);
                }}
                onPickSize={(s) => {
                  arcadeAudio.tap(muted);
                  setBrushSize(s);
                }}
                onUndo={handleUndo}
                onClear={handleClear}
              />
            </div>
          )}
        </div>
      )}

      {/* WORD PICKER PHASE */}
      {phase === "picking" && round && (
        <div className="space-y-3 rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] p-4 text-center">
          <div className="flex items-center justify-center gap-2">
            {round.isSpeedBossRound && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#F55905] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                <Flame className="h-3 w-3" />
                Speed Boss · 2× XP
              </span>
            )}
            <span className="text-[12px] font-semibold text-[#1E1E1E]">
              Round {round.roundNumber}/{TOTAL_DRAW_ROUNDS}
            </span>
          </div>

          {isDrawer ? (
            <>
              <p className="text-[14px] font-bold text-[#1E1E1E]">
                Pick 1 prompt to draw!
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {round.wordOptions.map((word) => (
                  <button
                    key={word}
                    type="button"
                    onClick={() => void handleSelectWord(word)}
                    className="min-h-11 cursor-pointer rounded-2xl border border-[#E5E5E5] bg-white px-3 py-2 text-[13px] font-bold text-[#1E1E1E] transition hover:border-[#F55905] hover:bg-[#FFF2EA]"
                  >
                    {word}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <p className="animate-pulse py-4 text-[13px] font-medium text-[#5A5A5A]">
              {getPlayerName(round.drawerPeerId)} is choosing a word to draw...
            </p>
          )}
        </div>
      )}

      {/* DRAWING + LIVE GUESSING PHASE */}
      {phase === "drawing" && round && (
        <div className="space-y-2.5">
          {/* Round HUD */}
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-3.5 py-2 text-[12px]">
            <div className="min-w-0">
              {round.isSpeedBossRound && (
                <span className="mr-1.5 inline-flex items-center gap-0.5 rounded-full bg-[#FFF2EA] px-2 py-0.5 text-[10px] font-bold text-[#F55905]">
                  <Flame className="h-3 w-3" /> 2× XP
                </span>
              )}
              {isDrawer ? (
                <span className="font-bold text-emerald-700">
                  Draw: {secretWordLocal}
                </span>
              ) : (
                <span className="font-mono font-bold tracking-widest text-[#1E1E1E]">
                  {round.maskedWord || "_ _ _"}
                </span>
              )}
            </div>

            <span
              className={`tabular-nums shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                secondsLeft <= 8
                  ? "bg-rose-100 text-rose-700"
                  : "bg-white text-[#1E1E1E]"
              }`}
            >
              {secondsLeft}s
            </span>
          </div>

          <RetinaDrawCanvas
            canDraw={isDrawer}
            strokes={strokes}
            brushColor={brushColor}
            brushSize={brushSize}
            onLocalStrokeAppend={handleStrokeCommit}
            onBroadcastChunk={handleBroadcastChunk}
          />

          {isDrawer ? (
            <DrawToolbar
              brushColor={brushColor}
              brushSize={brushSize}
              canUndo={strokes.length > 0}
              onPickColor={(c) => {
                arcadeAudio.tap(muted);
                setBrushColor(c);
              }}
              onPickSize={(s) => {
                arcadeAudio.tap(muted);
                setBrushSize(s);
              }}
              onUndo={handleUndo}
              onClear={handleClear}
            />
          ) : (
            <form onSubmit={handleGuessSubmit} className="flex gap-1.5">
              <input
                type="text"
                value={guessInput}
                disabled={round.guessedPeerIds.includes(lobby.peerId)}
                onChange={(e) => setGuessInput(e.target.value)}
                placeholder={
                  round.guessedPeerIds.includes(lobby.peerId)
                    ? "You guessed it! Waiting for others..."
                    : "Type your guess..."
                }
                maxLength={40}
                className="min-h-10 flex-1 rounded-full border border-[#E5E5E5] bg-[#F7F7F7] px-3.5 text-[13px] text-[#1E1E1E] placeholder:text-[#9A9A9A] focus:border-[#1E1E1E] focus:bg-white focus:outline-none disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={
                  !guessInput.trim() ||
                  round.guessedPeerIds.includes(lobby.peerId)
                }
                aria-label="Send guess"
                className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#1E1E1E] text-white hover:bg-[#333333] disabled:opacity-45"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          )}

          {/* Live Guess Feed */}
          <div className="max-h-24 space-y-1 overflow-y-auto rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-3 py-2 text-[11px]">
            {chatFeed.map((entry) => (
              <p
                key={entry.id}
                className={
                  entry.isCorrect
                    ? "font-semibold text-emerald-700"
                    : entry.isSystem
                      ? "font-medium text-[#F55905]"
                      : "text-[#5A5A5A]"
                }
              >
                {!entry.isSystem && (
                  <strong className="text-[#1E1E1E]">{entry.senderName}: </strong>
                )}
                {entry.text}
              </p>
            ))}
          </div>
        </div>
      )}

      {/* ROUND END / MATCH END */}
      {(phase === "round_end" || phase === "match_end") && round && (
        <div className="space-y-3 rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] p-4 text-center">
          <Sparkles className="mx-auto h-7 w-7 text-[#F55905]" />
          <p className="text-[12px] uppercase tracking-wider text-[#7A7A7A]">
            {phase === "match_end" ? "Final Podium" : `Round ${round.roundNumber} Complete`}
          </p>
          <p className="text-[15px] font-bold text-[#1E1E1E]">
            Word was:{" "}
            <span className="text-emerald-700">{revealedWord || "—"}</span>
          </p>

          <div className="space-y-1.5 rounded-2xl border border-[#EBEBEB] bg-white p-3 text-left">
            {rankedScores.map(([pid, pts], idx) => (
              <div
                key={pid}
                className="flex items-center justify-between text-[12px]"
              >
                <span className="font-semibold text-[#1E1E1E]">
                  {idx === 0 ? "🏆 " : `${idx + 1}. `}
                  {getPlayerName(pid)}
                </span>
                <span className="tabular-nums font-bold text-[#F55905]">
                  {pts} pts
                </span>
              </div>
            ))}
          </div>

          {phase === "round_end" ? (
            isHost ? (
              <button
                type="button"
                onClick={() =>
                  void startRoundNumber(
                    round.roundNumber + 1,
                    round.gameId,
                    scores,
                  )
                }
                className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[#F55905] px-4 text-[13px] font-semibold text-white shadow-sm"
              >
                <Flame className="h-4 w-4" />
                <span>
                  {round.roundNumber + 1 >= TOTAL_DRAW_ROUNDS
                    ? "Launch Speed Boss Round (2× XP)"
                    : `Next Round (${round.roundNumber + 1}/${TOTAL_DRAW_ROUNDS})`}
                </span>
              </button>
            ) : (
              <p className="text-[12px] text-[#5A5A5A]">
                Waiting for host to launch Round {round.roundNumber + 1}...
              </p>
            )
          ) : (
            <button
              type="button"
              onClick={() => {
                arcadeAudio.tap(muted);
                setPhase("lobby");
                void sendRoomBroadcast("draw_event", { action: "reset_lobby" });
              }}
              className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[#1E1E1E] px-4 text-[13px] font-semibold text-white hover:bg-[#333333]"
            >
              <RotateCcw className="h-4 w-4 text-[#F55905]" />
              <span>Play Again</span>
            </button>
          )}
        </div>
      )}

      {/* Draw & Guess Stats Footer */}
      <div className="grid grid-cols-3 gap-2 rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-3 py-2 text-center text-[11px]">
        <div className="text-[#5A5A5A]">
          Best{" "}
          <strong className="tabular-nums text-[#F55905]">
            {progress.bestScore}
          </strong>
        </div>
        <div className="text-[#5A5A5A]">
          Bosses{" "}
          <strong className="tabular-nums text-[#1E1E1E]">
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

function RetinaDrawCanvas({
  canDraw,
  strokes,
  brushColor,
  brushSize,
  onLocalStrokeAppend,
  onBroadcastChunk,
}: {
  canDraw: boolean;
  strokes: NormalizedStroke[];
  brushColor: string;
  brushSize: number;
  onLocalStrokeAppend: (stroke: NormalizedStroke) => void;
  onBroadcastChunk: (
    strokeId: string,
    color: string,
    width: number,
    points: Array<{ x: number; y: number }>,
  ) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeStrokeIdRef = useRef<string | null>(null);
  const pendingPointsRef = useRef<Array<{ x: number; y: number }>>([]);
  const lastFlushAtRef = useRef<number>(0);

  // Redraw all strokes onto High-DPI Retina canvas
  const redrawCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const rect = container.getBoundingClientRect();
    const cssW = Math.max(240, Math.floor(rect.width));
    const cssH = Math.max(200, Math.floor(cssW * 0.72));
    const dpr = Math.min(3, window.devicePixelRatio || 1);

    if (
      canvas.width !== Math.floor(cssW * dpr) ||
      canvas.height !== Math.floor(cssH * dpr)
    ) {
      canvas.width = Math.floor(cssW * dpr);
      canvas.height = Math.floor(cssH * dpr);
      canvas.style.width = `${cssW}px`;
      canvas.style.height = `${cssH}px`;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    // Sleek dark easel board so chalk-white and saffron strokes pop
    ctx.fillStyle = "#1E1E1E";
    ctx.fillRect(0, 0, cssW, cssH);

    for (const stroke of strokes) {
      if (stroke.points.length === 0) continue;
      ctx.strokeStyle = stroke.color;
      ctx.fillStyle = stroke.color;
      ctx.lineWidth = stroke.width;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      if (stroke.points.length === 1) {
        const pt = stroke.points[0];
        ctx.beginPath();
        ctx.arc(pt.x * cssW, pt.y * cssH, stroke.width / 2, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }

      ctx.beginPath();
      ctx.moveTo(stroke.points[0].x * cssW, stroke.points[0].y * cssH);
      for (let i = 1; i < stroke.points.length; i += 1) {
        const prev = stroke.points[i - 1];
        const curr = stroke.points[i];
        const midX = ((prev.x + curr.x) / 2) * cssW;
        const midY = ((prev.y + curr.y) / 2) * cssH;
        ctx.quadraticCurveTo(prev.x * cssW, prev.y * cssH, midX, midY);
      }
      const last = stroke.points[stroke.points.length - 1];
      ctx.lineTo(last.x * cssW, last.y * cssH);
      ctx.stroke();
    }
  }, [strokes]);

  useEffect(() => {
    redrawCanvas();
    const handleResize = () => redrawCanvas();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [redrawCanvas]);

  const toNormalizedPoint = (
    e: ReactPointerEvent<HTMLCanvasElement>,
  ): { x: number; y: number } => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    return {
      x: Math.round(x * 1000) / 1000,
      y: Math.round(y * 1000) / 1000,
    };
  };

  const flushPending = (force: boolean) => {
    const strokeId = activeStrokeIdRef.current;
    if (!strokeId || pendingPointsRef.current.length === 0) return;
    const now = Date.now();
    if (!force && now - lastFlushAtRef.current < STROKE_THROTTLE_MS) return;

    const batch = pendingPointsRef.current;
    pendingPointsRef.current = [];
    lastFlushAtRef.current = now;

    onLocalStrokeAppend({
      id: strokeId,
      color: brushColor,
      width: brushSize,
      points: batch,
    });
    onBroadcastChunk(strokeId, brushColor, brushSize, batch);
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!canDraw) return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events
    }
    const id = `s-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    activeStrokeIdRef.current = id;
    const pt = toNormalizedPoint(e);
    pendingPointsRef.current = [pt];
    lastFlushAtRef.current = 0;
    flushPending(true);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!canDraw || !activeStrokeIdRef.current) return;
    e.preventDefault();
    pendingPointsRef.current.push(toNormalizedPoint(e));
    flushPending(false);
  };

  const handlePointerUp = () => {
    if (!activeStrokeIdRef.current) return;
    flushPending(true);
    activeStrokeIdRef.current = null;
  };

  return (
    <div
      ref={containerRef}
      className="w-full overflow-hidden rounded-2xl border-2 border-[#1E1E1E] bg-[#1E1E1E] shadow-sm"
    >
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        style={{ touchAction: "none" }}
        aria-label={canDraw ? "Drawing canvas" : "Live drawing viewer"}
        className={`block w-full touch-none select-none ${
          canDraw ? "cursor-crosshair" : "cursor-default"
        }`}
      />
    </div>
  );
}

function DrawToolbar({
  brushColor,
  brushSize,
  canUndo,
  onPickColor,
  onPickSize,
  onUndo,
  onClear,
}: {
  brushColor: string;
  brushSize: number;
  canUndo: boolean;
  onPickColor: (color: string) => void;
  onPickSize: (size: number) => void;
  onUndo: () => void;
  onClear: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#EBEBEB] bg-white px-2.5 py-2">
      {/* Color Swatches */}
      <div className="flex items-center gap-1.5">
        {DRAW_COLORS.map((color) => (
          <button
            key={color}
            type="button"
            onClick={() => onPickColor(color)}
            aria-label={`Color ${color}`}
            style={{ backgroundColor: color }}
            className={`h-6 w-6 cursor-pointer rounded-full border-2 transition ${
              brushColor === color
                ? "scale-110 border-[#1E1E1E] ring-2 ring-[#F55905]"
                : "border-[#D8D8D8] opacity-90 hover:opacity-100"
            }`}
          />
        ))}
      </div>

      {/* Brush Size + Actions */}
      <div className="flex items-center gap-1">
        {DRAW_BRUSH_SIZES.map((sz) => (
          <button
            key={sz}
            type="button"
            onClick={() => onPickSize(sz)}
            aria-label={`Brush size ${sz}`}
            className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border transition ${
              brushSize === sz
                ? "border-[#1E1E1E] bg-[#1E1E1E]"
                : "border-[#E5E5E5] bg-[#F7F7F7] hover:bg-[#EFEFEF]"
            }`}
          >
            <span
              className={`rounded-full ${brushSize === sz ? "bg-white" : "bg-[#1E1E1E]"}`}
              style={{ width: Math.max(4, sz), height: Math.max(4, sz) }}
            />
          </button>
        ))}

        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          aria-label="Undo stroke"
          className="ml-1 flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-[#E5E5E5] bg-[#F7F7F7] text-[#1E1E1E] hover:bg-[#EFEFEF] disabled:opacity-40"
        >
          <Undo2 className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={onClear}
          disabled={!canUndo}
          aria-label="Clear canvas"
          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100 disabled:opacity-40"
        >
          {canUndo ? (
            <Trash2 className="h-3.5 w-3.5" />
          ) : (
            <Eraser className="h-3.5 w-3.5" />
          )}
        </button>
      </div>
    </div>
  );
}
