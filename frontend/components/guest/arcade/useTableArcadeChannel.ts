"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { createSupabaseBrowserClient } from "@/frontend/lib/supabase/client";

export type BoltPlayVariant = "bolt" | "classic";

export interface LeaderboardScoreSnapshot {
  totalXp: number;
  cafeMergeBest: number;
  neonStackBest: number;
  totalWins: number;
}

export interface TableLeaderboardEntry extends LeaderboardScoreSnapshot {
  peerId: string;
  displayName: string;
  avatarEmoji: string;
  isSelf: boolean;
}

export interface LobbyPeer {
  peerId: string;
  displayName: string;
  avatarEmoji: string;
  status: "idle" | "in_match";
  imposterJoined?: boolean;
  drawJoined?: boolean;
  scores?: LeaderboardScoreSnapshot;
}

export interface IncomingConnectFourChallenge {
  matchId: string;
  fromPeerId: string;
  fromName: string;
  fromAvatar: string;
}

export interface ActiveConnectFourMatch {
  matchId: string;
  opponent: {
    peerId: string;
    displayName: string;
    avatarEmoji: string;
  };
  myColor: "R" | "Y";
  starterColor: "R" | "Y";
  remoteMoves: Array<{ col: number; moveNumber: number }>;
  rematchCounter: number;
  opponentLeft: boolean;
}

export interface IncomingChallenge {
  matchId: string;
  fromPeerId: string;
  fromName: string;
  fromAvatar: string;
  mode: BoltPlayVariant;
}

export interface ActivePvpMatch {
  matchId: string;
  opponent: {
    peerId: string;
    displayName: string;
    avatarEmoji: string;
  };
  myMark: "X" | "O";
  starterMark: "X" | "O";
  mode: BoltPlayVariant;
  remoteMoves: Array<{ cellIndex: number; moveNumber: number }>;
  rematchCounter: number;
  opponentLeft: boolean;
}

export interface IncomingChessChallenge {
  matchId: string;
  fromPeerId: string;
  fromName: string;
  fromAvatar: string;
}

export interface ChessRemoteMove {
  from: string;
  to: string;
  promotion?: string;
  fen: string;
  san: string;
  moveNumber: number;
}

export interface ActiveChessMatch {
  matchId: string;
  opponent: {
    peerId: string;
    displayName: string;
    avatarEmoji: string;
  };
  myColor: "w" | "b";
  remoteMoves: ChessRemoteMove[];
  rematchCounter: number;
  opponentResigned: boolean;
  opponentLeft: boolean;
}

export type RoomChannelEvent = "imposter_event" | "draw_event";

type RoomListener = (payload: Record<string, unknown>) => void;

const PEER_ID_KEY = "smart_dining_arcade_peer_id";

function getOrCreatePeerId(): string {
  if (typeof window === "undefined") return "server-peer";
  try {
    const existing = window.sessionStorage.getItem(PEER_ID_KEY);
    if (existing) return existing;
    const generated =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `peer-${Math.random().toString(36).slice(2, 10)}`;
    window.sessionStorage.setItem(PEER_ID_KEY, generated);
    return generated;
  } catch {
    return `peer-${Math.random().toString(36).slice(2, 10)}`;
  }
}

function makeId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `m-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function useTableArcadeChannel(params: {
  sessionId: string;
  displayName: string;
  avatarEmoji: string;
  scoreSnapshot?: LeaderboardScoreSnapshot;
}) {
  const { sessionId, displayName, avatarEmoji, scoreSnapshot } = params;
  const resolvedScores: LeaderboardScoreSnapshot = useMemo(
    () =>
      scoreSnapshot ?? {
        totalXp: 0,
        cafeMergeBest: 0,
        neonStackBest: 0,
        totalWins: 0,
      },
    [
      scoreSnapshot,
    ],
  );
  const scoreKey = `${resolvedScores.totalXp}:${resolvedScores.cafeMergeBest}:${resolvedScores.neonStackBest}:${resolvedScores.totalWins}`;
  const [peerId] = useState<string>(() => getOrCreatePeerId());
  const [connected, setConnected] = useState(false);
  const [peers, setPeers] = useState<LobbyPeer[]>([]);
  const [livePeerScores, setLivePeerScores] = useState<
    Record<string, LeaderboardScoreSnapshot>
  >({});

  // Bolt 1v1 state
  const [incomingChallenge, setIncomingChallenge] =
    useState<IncomingChallenge | null>(null);
  const [outgoingToPeerId, setOutgoingToPeerId] = useState<string | null>(null);
  const [outgoingChallengeMode, setOutgoingChallengeMode] =
    useState<BoltPlayVariant>("bolt");
  const [activeMatch, setActiveMatch] = useState<ActivePvpMatch | null>(null);

  // Chess 1v1 state
  const [incomingChessChallenge, setIncomingChessChallenge] =
    useState<IncomingChessChallenge | null>(null);
  const [outgoingChessToPeerId, setOutgoingChessToPeerId] = useState<
    string | null
  >(null);
  const [activeChessMatch, setActiveChessMatch] =
    useState<ActiveChessMatch | null>(null);

  // Connect 4 Neon 1v1 state
  const [incomingConnectFourChallenge, setIncomingConnectFourChallenge] =
    useState<IncomingConnectFourChallenge | null>(null);
  const [outgoingConnectFourToPeerId, setOutgoingConnectFourToPeerId] =
    useState<string | null>(null);
  const [activeConnectFourMatch, setActiveConnectFourMatch] =
    useState<ActiveConnectFourMatch | null>(null);

  // Room presence toggles for Imposter & Draw & Guess
  const [imposterJoined, setImposterJoined] = useState(false);
  const [drawJoined, setDrawJoined] = useState(false);

  const [lobbyNotice, setLobbyNotice] = useState<string | null>(null);

  const channelRef = useRef<RealtimeChannel | null>(null);
  const activeMatchRef = useRef<ActivePvpMatch | null>(null);
  const activeChessMatchRef = useRef<ActiveChessMatch | null>(null);
  const activeConnectFourMatchRef = useRef<ActiveConnectFourMatch | null>(null);
  const scoreSnapshotRef = useRef<LeaderboardScoreSnapshot>(resolvedScores);
  const lastBroadcastScoreKeyRef = useRef<string>("");
  const peersRef = useRef<LobbyPeer[]>([]);
  const imposterJoinedRef = useRef(false);
  const drawJoinedRef = useRef(false);
  const roomListenersRef = useRef<Record<RoomChannelEvent, Set<RoomListener>>>({
    imposter_event: new Set(),
    draw_event: new Set(),
  });

  useEffect(() => {
    activeMatchRef.current = activeMatch;
  }, [activeMatch]);

  useEffect(() => {
    activeChessMatchRef.current = activeChessMatch;
  }, [activeChessMatch]);

  useEffect(() => {
    activeConnectFourMatchRef.current = activeConnectFourMatch;
  }, [activeConnectFourMatch]);

  useEffect(() => {
    scoreSnapshotRef.current = resolvedScores;
  }, [resolvedScores]);

  useEffect(() => {
    peersRef.current = peers;
  }, [peers]);

  useEffect(() => {
    imposterJoinedRef.current = imposterJoined;
  }, [imposterJoined]);

  useEffect(() => {
    drawJoinedRef.current = drawJoined;
  }, [drawJoined]);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    if (!supabase || !sessionId) return;

    const channelName = `game:session:${sessionId}`;
    const channel = supabase.channel(channelName, {
      config: {
        broadcast: { self: false },
        presence: { key: peerId },
      },
    });
    channelRef.current = channel;

    const syncPresenceList = () => {
      const state = channel.presenceState<LobbyPeer>();
      const list: LobbyPeer[] = [];
      for (const [key, entries] of Object.entries(state)) {
        if (key === peerId) continue;
        const first = entries[0];
        if (first) {
          list.push({
            peerId: first.peerId || key,
            displayName: first.displayName || "Tablemate",
            avatarEmoji: first.avatarEmoji || "🎮",
            status: first.status === "in_match" ? "in_match" : "idle",
            imposterJoined: Boolean(first.imposterJoined),
            drawJoined: Boolean(first.drawJoined),
            scores: first.scores,
          });
        }
      }
      setPeers(list);
    };

    channel
      .on("presence", { event: "sync" }, syncPresenceList)
      .on("presence", { event: "join" }, syncPresenceList)
      .on("presence", { event: "leave" }, ({ key }) => {
        syncPresenceList();
        const currBolt = activeMatchRef.current;
        if (currBolt && currBolt.opponent.peerId === key) {
          setActiveMatch((prev) =>
            prev ? { ...prev, opponentLeft: true } : null,
          );
        }
        const currChess = activeChessMatchRef.current;
        if (currChess && currChess.opponent.peerId === key) {
          setActiveChessMatch((prev) =>
            prev ? { ...prev, opponentLeft: true } : null,
          );
        }
        const currC4 = activeConnectFourMatchRef.current;
        if (currC4 && currC4.opponent.peerId === key) {
          setActiveConnectFourMatch((prev) =>
            prev ? { ...prev, opponentLeft: true } : null,
          );
        }
      })
      // --- Tic-Tac-Toe Bolt 1v1 Events ---
      .on("broadcast", { event: "arcade_challenge" }, ({ payload }) => {
        const msg = payload as IncomingChallenge & { toPeerId?: string };
        if (msg?.toPeerId !== peerId) return;
        setIncomingChallenge({
          matchId: msg.matchId,
          fromPeerId: msg.fromPeerId,
          fromName: msg.fromName,
          fromAvatar: msg.fromAvatar || "🎮",
          mode: msg.mode === "classic" ? "classic" : "bolt",
        });
      })
      .on("broadcast", { event: "arcade_challenge_reply" }, ({ payload }) => {
        const msg = payload as {
          matchId: string;
          fromPeerId: string;
          fromName: string;
          fromAvatar?: string;
          toPeerId: string;
          accepted: boolean;
          mode: BoltPlayVariant;
        };
        if (msg?.toPeerId !== peerId) return;
        setOutgoingToPeerId((curr) => (curr === msg.fromPeerId ? null : curr));

        if (!msg.accepted) {
          setLobbyNotice(`${msg.fromName} declined the challenge.`);
          return;
        }

        const matchedPeer = peersRef.current.find(
          (p) => p.peerId === msg.fromPeerId,
        );
        setLobbyNotice(null);
        setActiveMatch({
          matchId: msg.matchId,
          opponent: {
            peerId: msg.fromPeerId,
            displayName: msg.fromName || matchedPeer?.displayName || "Tablemate",
            avatarEmoji: msg.fromAvatar || matchedPeer?.avatarEmoji || "🎮",
          },
          myMark: "X",
          starterMark: "X",
          mode: msg.mode === "classic" ? "classic" : "bolt",
          remoteMoves: [],
          rematchCounter: 0,
          opponentLeft: false,
        });
      })
      .on("broadcast", { event: "arcade_move" }, ({ payload }) => {
        const msg = payload as {
          matchId: string;
          fromPeerId: string;
          toPeerId: string;
          cellIndex: number;
          moveNumber: number;
        };
        if (msg?.toPeerId !== peerId) return;
        setActiveMatch((prev) => {
          if (!prev || prev.matchId !== msg.matchId) return prev;
          if (
            prev.remoteMoves.some((m) => m.moveNumber === msg.moveNumber)
          ) {
            return prev;
          }
          return {
            ...prev,
            remoteMoves: [
              ...prev.remoteMoves,
              { cellIndex: msg.cellIndex, moveNumber: msg.moveNumber },
            ],
          };
        });
      })
      .on("broadcast", { event: "arcade_rematch" }, ({ payload }) => {
        const msg = payload as {
          matchId: string;
          fromPeerId: string;
          toPeerId: string;
          nextStarterMark: "X" | "O";
        };
        if (msg?.toPeerId !== peerId) return;
        setActiveMatch((prev) => {
          if (!prev || prev.matchId !== msg.matchId) return prev;
          return {
            ...prev,
            starterMark: msg.nextStarterMark,
            remoteMoves: [],
            rematchCounter: prev.rematchCounter + 1,
            opponentLeft: false,
          };
        });
      })
      .on("broadcast", { event: "arcade_leave" }, ({ payload }) => {
        const msg = payload as {
          matchId: string;
          fromPeerId: string;
          toPeerId: string;
        };
        if (msg?.toPeerId !== peerId) return;
        setActiveMatch((prev) => {
          if (!prev || prev.matchId !== msg.matchId) return prev;
          return { ...prev, opponentLeft: true };
        });
      })
      // --- Chess Arena 1v1 Events ---
      .on("broadcast", { event: "chess_challenge" }, ({ payload }) => {
        const msg = payload as IncomingChessChallenge & { toPeerId?: string };
        if (msg?.toPeerId !== peerId) return;
        setIncomingChessChallenge({
          matchId: msg.matchId,
          fromPeerId: msg.fromPeerId,
          fromName: msg.fromName,
          fromAvatar: msg.fromAvatar || "♟️",
        });
      })
      .on("broadcast", { event: "chess_challenge_reply" }, ({ payload }) => {
        const msg = payload as {
          matchId: string;
          fromPeerId: string;
          fromName: string;
          fromAvatar?: string;
          toPeerId: string;
          accepted: boolean;
        };
        if (msg?.toPeerId !== peerId) return;
        setOutgoingChessToPeerId((curr) =>
          curr === msg.fromPeerId ? null : curr,
        );

        if (!msg.accepted) {
          setLobbyNotice(`${msg.fromName} declined the Chess match.`);
          return;
        }

        const matchedPeer = peersRef.current.find(
          (p) => p.peerId === msg.fromPeerId,
        );
        setLobbyNotice(null);
        setActiveChessMatch({
          matchId: msg.matchId,
          opponent: {
            peerId: msg.fromPeerId,
            displayName: msg.fromName || matchedPeer?.displayName || "Tablemate",
            avatarEmoji: msg.fromAvatar || matchedPeer?.avatarEmoji || "♟️",
          },
          myColor: "w",
          remoteMoves: [],
          rematchCounter: 0,
          opponentResigned: false,
          opponentLeft: false,
        });
      })
      .on("broadcast", { event: "chess_move" }, ({ payload }) => {
        const msg = payload as ChessRemoteMove & {
          matchId: string;
          fromPeerId: string;
          toPeerId: string;
        };
        if (msg?.toPeerId !== peerId) return;
        setActiveChessMatch((prev) => {
          if (!prev || prev.matchId !== msg.matchId) return prev;
          if (
            prev.remoteMoves.some((m) => m.moveNumber === msg.moveNumber)
          ) {
            return prev;
          }
          return {
            ...prev,
            remoteMoves: [
              ...prev.remoteMoves,
              {
                from: msg.from,
                to: msg.to,
                promotion: msg.promotion,
                fen: msg.fen,
                san: msg.san,
                moveNumber: msg.moveNumber,
              },
            ],
          };
        });
      })
      .on("broadcast", { event: "chess_resign" }, ({ payload }) => {
        const msg = payload as {
          matchId: string;
          toPeerId: string;
        };
        if (msg?.toPeerId !== peerId) return;
        setActiveChessMatch((prev) =>
          prev && prev.matchId === msg.matchId
            ? { ...prev, opponentResigned: true }
            : prev,
        );
      })
      .on("broadcast", { event: "chess_rematch" }, ({ payload }) => {
        const msg = payload as {
          matchId: string;
          toPeerId: string;
          receiverColor: "w" | "b";
        };
        if (msg?.toPeerId !== peerId) return;
        setActiveChessMatch((prev) =>
          prev && prev.matchId === msg.matchId
            ? {
                ...prev,
                myColor: msg.receiverColor,
                remoteMoves: [],
                opponentResigned: false,
                opponentLeft: false,
                rematchCounter: prev.rematchCounter + 1,
              }
            : prev,
        );
      })
      .on("broadcast", { event: "chess_leave" }, ({ payload }) => {
        const msg = payload as {
          matchId: string;
          toPeerId: string;
        };
        if (msg?.toPeerId !== peerId) return;
        setActiveChessMatch((prev) =>
          prev && prev.matchId === msg.matchId
            ? { ...prev, opponentLeft: true }
            : prev,
        );
      })
      // --- Connect 4 Neon 1v1 Events ---
      .on("broadcast", { event: "c4_challenge" }, ({ payload }) => {
        const msg = payload as IncomingConnectFourChallenge & {
          toPeerId?: string;
        };
        if (msg?.toPeerId !== peerId) return;
        setIncomingConnectFourChallenge({
          matchId: msg.matchId,
          fromPeerId: msg.fromPeerId,
          fromName: msg.fromName,
          fromAvatar: msg.fromAvatar || "🔴",
        });
      })
      .on("broadcast", { event: "c4_challenge_reply" }, ({ payload }) => {
        const msg = payload as {
          matchId: string;
          fromPeerId: string;
          fromName: string;
          fromAvatar?: string;
          toPeerId: string;
          accepted: boolean;
        };
        if (msg?.toPeerId !== peerId) return;
        setOutgoingConnectFourToPeerId((curr) =>
          curr === msg.fromPeerId ? null : curr,
        );

        if (!msg.accepted) {
          setLobbyNotice(`${msg.fromName} declined Connect 4 Neon.`);
          return;
        }

        const matchedPeer = peersRef.current.find(
          (p) => p.peerId === msg.fromPeerId,
        );
        setLobbyNotice(null);
        setActiveConnectFourMatch({
          matchId: msg.matchId,
          opponent: {
            peerId: msg.fromPeerId,
            displayName: msg.fromName || matchedPeer?.displayName || "Tablemate",
            avatarEmoji: msg.fromAvatar || matchedPeer?.avatarEmoji || "🟡",
          },
          myColor: "R",
          starterColor: "R",
          remoteMoves: [],
          rematchCounter: 0,
          opponentLeft: false,
        });
      })
      .on("broadcast", { event: "c4_move" }, ({ payload }) => {
        const msg = payload as {
          matchId: string;
          toPeerId: string;
          col: number;
          moveNumber: number;
        };
        if (msg?.toPeerId !== peerId) return;
        setActiveConnectFourMatch((prev) => {
          if (!prev || prev.matchId !== msg.matchId) return prev;
          if (prev.remoteMoves.some((m) => m.moveNumber === msg.moveNumber)) {
            return prev;
          }
          return {
            ...prev,
            remoteMoves: [
              ...prev.remoteMoves,
              { col: msg.col, moveNumber: msg.moveNumber },
            ],
          };
        });
      })
      .on("broadcast", { event: "c4_rematch" }, ({ payload }) => {
        const msg = payload as {
          matchId: string;
          toPeerId: string;
          nextStarterColor: "R" | "Y";
        };
        if (msg?.toPeerId !== peerId) return;
        setActiveConnectFourMatch((prev) => {
          if (!prev || prev.matchId !== msg.matchId) return prev;
          return {
            ...prev,
            starterColor: msg.nextStarterColor,
            remoteMoves: [],
            rematchCounter: prev.rematchCounter + 1,
            opponentLeft: false,
          };
        });
      })
      .on("broadcast", { event: "c4_leave" }, ({ payload }) => {
        const msg = payload as {
          matchId: string;
          toPeerId: string;
        };
        if (msg?.toPeerId !== peerId) return;
        setActiveConnectFourMatch((prev) =>
          prev && prev.matchId === msg.matchId
            ? { ...prev, opponentLeft: true }
            : prev,
        );
      })
      // --- Live Table Leaderboard High-Score Broadcast (Zero DB writes) ---
      .on("broadcast", { event: "arcade_score_update" }, ({ payload }) => {
        const msg = payload as {
          peerId?: string;
          scores?: LeaderboardScoreSnapshot;
        };
        if (!msg?.peerId || msg.peerId === peerId || !msg.scores) return;
        setLivePeerScores((prev) => {
          const existing = prev[msg.peerId!];
          return {
            ...prev,
            [msg.peerId!]: {
              totalXp: Math.max(
                existing?.totalXp ?? 0,
                Number(msg.scores?.totalXp ?? 0) || 0,
              ),
              cafeMergeBest: Math.max(
                existing?.cafeMergeBest ?? 0,
                Number(msg.scores?.cafeMergeBest ?? 0) || 0,
              ),
              neonStackBest: Math.max(
                existing?.neonStackBest ?? 0,
                Number(msg.scores?.neonStackBest ?? 0) || 0,
              ),
              totalWins: Math.max(
                existing?.totalWins ?? 0,
                Number(msg.scores?.totalWins ?? 0) || 0,
              ),
            },
          };
        });
      })
      // --- Party / Room Games (Imposter & Draw & Guess) ---
      .on("broadcast", { event: "imposter_event" }, ({ payload }) => {
        const record = (payload ?? {}) as Record<string, unknown>;
        roomListenersRef.current.imposter_event.forEach((fn) => fn(record));
      })
      .on("broadcast", { event: "draw_event" }, ({ payload }) => {
        const record = (payload ?? {}) as Record<string, unknown>;
        roomListenersRef.current.draw_event.forEach((fn) => fn(record));
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          setConnected(true);
          void channel.track({
            peerId,
            displayName,
            avatarEmoji,
            status:
              activeMatchRef.current ||
              activeChessMatchRef.current ||
              activeConnectFourMatchRef.current
                ? "in_match"
                : "idle",
            imposterJoined: imposterJoinedRef.current,
            drawJoined: drawJoinedRef.current,
            scores: scoreSnapshotRef.current,
          });
        } else if (status === "CLOSED" || status === "CHANNEL_ERROR") {
          setConnected(false);
        }
      });

    return () => {
      channelRef.current = null;
      setConnected(false);
      void supabase.removeChannel(channel);
    };
  }, [sessionId, peerId, displayName, avatarEmoji]);

  // Keep presence status, room flags & live leaderboard scores updated
  useEffect(() => {
    const channel = channelRef.current;
    if (!channel || !connected) return;
    void channel.track({
      peerId,
      displayName,
      avatarEmoji,
      status:
        activeMatch || activeChessMatch || activeConnectFourMatch
          ? "in_match"
          : "idle",
      imposterJoined,
      drawJoined,
      scores: scoreSnapshotRef.current,
    });
    if (lastBroadcastScoreKeyRef.current !== scoreKey) {
      lastBroadcastScoreKeyRef.current = scoreKey;
      void channel.send({
        type: "broadcast",
        event: "arcade_score_update",
        payload: {
          peerId,
          scores: scoreSnapshotRef.current,
        },
      });
    }
  }, [
    activeChessMatch,
    activeConnectFourMatch,
    activeMatch,
    avatarEmoji,
    connected,
    displayName,
    drawJoined,
    imposterJoined,
    peerId,
    scoreKey,
  ]);

  // --- Tic-Tac-Toe Bolt handlers ---
  const sendChallenge = useCallback(
    async (targetPeerId: string, mode: BoltPlayVariant) => {
      const channel = channelRef.current;
      if (!channel) return;
      setLobbyNotice(null);
      setOutgoingToPeerId(targetPeerId);
      setOutgoingChallengeMode(mode);

      await channel.send({
        type: "broadcast",
        event: "arcade_challenge",
        payload: {
          matchId: makeId(),
          fromPeerId: peerId,
          fromName: displayName,
          fromAvatar: avatarEmoji,
          toPeerId: targetPeerId,
          mode,
        },
      });
    },
    [avatarEmoji, displayName, peerId],
  );

  const acceptChallenge = useCallback(
    async (challenge: IncomingChallenge) => {
      const channel = channelRef.current;
      if (!channel) return;
      setIncomingChallenge(null);
      setLobbyNotice(null);

      await channel.send({
        type: "broadcast",
        event: "arcade_challenge_reply",
        payload: {
          matchId: challenge.matchId,
          fromPeerId: peerId,
          fromName: displayName,
          fromAvatar: avatarEmoji,
          toPeerId: challenge.fromPeerId,
          accepted: true,
          mode: challenge.mode,
        },
      });

      setActiveMatch({
        matchId: challenge.matchId,
        opponent: {
          peerId: challenge.fromPeerId,
          displayName: challenge.fromName,
          avatarEmoji: challenge.fromAvatar,
        },
        myMark: "O",
        starterMark: "X",
        mode: challenge.mode,
        remoteMoves: [],
        rematchCounter: 0,
        opponentLeft: false,
      });
    },
    [avatarEmoji, displayName, peerId],
  );

  const declineChallenge = useCallback(
    async (challenge: IncomingChallenge) => {
      const channel = channelRef.current;
      setIncomingChallenge(null);
      if (!channel) return;

      await channel.send({
        type: "broadcast",
        event: "arcade_challenge_reply",
        payload: {
          matchId: challenge.matchId,
          fromPeerId: peerId,
          fromName: displayName,
          toPeerId: challenge.fromPeerId,
          accepted: false,
          mode: challenge.mode,
        },
      });
    },
    [displayName, peerId],
  );

  const sendMove = useCallback(
    async (cellIndex: number, moveNumber: number) => {
      const channel = channelRef.current;
      const match = activeMatchRef.current;
      if (!channel || !match) return;
      await channel.send({
        type: "broadcast",
        event: "arcade_move",
        payload: {
          matchId: match.matchId,
          fromPeerId: peerId,
          toPeerId: match.opponent.peerId,
          cellIndex,
          moveNumber,
        },
      });
    },
    [peerId],
  );

  const requestRematch = useCallback(async () => {
    const channel = channelRef.current;
    const match = activeMatchRef.current;
    if (!channel || !match) return;
    const nextStarter: "X" | "O" = match.starterMark === "X" ? "O" : "X";

    setActiveMatch((prev) =>
      prev
        ? {
            ...prev,
            starterMark: nextStarter,
            remoteMoves: [],
            rematchCounter: prev.rematchCounter + 1,
          }
        : null,
    );

    await channel.send({
      type: "broadcast",
      event: "arcade_rematch",
      payload: {
        matchId: match.matchId,
        fromPeerId: peerId,
        toPeerId: match.opponent.peerId,
        nextStarterMark: nextStarter,
      },
    });
  }, [peerId]);

  const leaveMatch = useCallback(async () => {
    const channel = channelRef.current;
    const match = activeMatchRef.current;
    setActiveMatch(null);
    if (!channel || !match) return;

    await channel.send({
      type: "broadcast",
      event: "arcade_leave",
      payload: {
        matchId: match.matchId,
        fromPeerId: peerId,
        toPeerId: match.opponent.peerId,
      },
    });
  }, [peerId]);

  // --- Chess Arena 1v1 handlers ---
  const sendChessChallenge = useCallback(
    async (targetPeerId: string) => {
      const channel = channelRef.current;
      if (!channel) return;
      setLobbyNotice(null);
      setOutgoingChessToPeerId(targetPeerId);

      await channel.send({
        type: "broadcast",
        event: "chess_challenge",
        payload: {
          matchId: makeId(),
          fromPeerId: peerId,
          fromName: displayName,
          fromAvatar: avatarEmoji,
          toPeerId: targetPeerId,
        },
      });
    },
    [avatarEmoji, displayName, peerId],
  );

  const acceptChessChallenge = useCallback(
    async (challenge: IncomingChessChallenge) => {
      const channel = channelRef.current;
      if (!channel) return;
      setIncomingChessChallenge(null);
      setLobbyNotice(null);

      await channel.send({
        type: "broadcast",
        event: "chess_challenge_reply",
        payload: {
          matchId: challenge.matchId,
          fromPeerId: peerId,
          fromName: displayName,
          fromAvatar: avatarEmoji,
          toPeerId: challenge.fromPeerId,
          accepted: true,
        },
      });

      setActiveChessMatch({
        matchId: challenge.matchId,
        opponent: {
          peerId: challenge.fromPeerId,
          displayName: challenge.fromName,
          avatarEmoji: challenge.fromAvatar,
        },
        myColor: "b",
        remoteMoves: [],
        rematchCounter: 0,
        opponentResigned: false,
        opponentLeft: false,
      });
    },
    [avatarEmoji, displayName, peerId],
  );

  const declineChessChallenge = useCallback(
    async (challenge: IncomingChessChallenge) => {
      const channel = channelRef.current;
      setIncomingChessChallenge(null);
      if (!channel) return;

      await channel.send({
        type: "broadcast",
        event: "chess_challenge_reply",
        payload: {
          matchId: challenge.matchId,
          fromPeerId: peerId,
          fromName: displayName,
          toPeerId: challenge.fromPeerId,
          accepted: false,
        },
      });
    },
    [displayName, peerId],
  );

  const sendChessMove = useCallback(
    async (move: ChessRemoteMove) => {
      const channel = channelRef.current;
      const match = activeChessMatchRef.current;
      if (!channel || !match) return;
      await channel.send({
        type: "broadcast",
        event: "chess_move",
        payload: {
          matchId: match.matchId,
          fromPeerId: peerId,
          toPeerId: match.opponent.peerId,
          ...move,
        },
      });
    },
    [peerId],
  );

  const resignChessMatch = useCallback(async () => {
    const channel = channelRef.current;
    const match = activeChessMatchRef.current;
    if (!channel || !match) return;
    await channel.send({
      type: "broadcast",
      event: "chess_resign",
      payload: {
        matchId: match.matchId,
        fromPeerId: peerId,
        toPeerId: match.opponent.peerId,
      },
    });
  }, [peerId]);

  const requestChessRematch = useCallback(async () => {
    const channel = channelRef.current;
    const match = activeChessMatchRef.current;
    if (!channel || !match) return;
    const nextMyColor: "w" | "b" = match.myColor === "w" ? "b" : "w";
    const receiverColor: "w" | "b" = nextMyColor === "w" ? "b" : "w";

    setActiveChessMatch((prev) =>
      prev
        ? {
            ...prev,
            myColor: nextMyColor,
            remoteMoves: [],
            opponentResigned: false,
            opponentLeft: false,
            rematchCounter: prev.rematchCounter + 1,
          }
        : null,
    );

    await channel.send({
      type: "broadcast",
      event: "chess_rematch",
      payload: {
        matchId: match.matchId,
        fromPeerId: peerId,
        toPeerId: match.opponent.peerId,
        receiverColor,
      },
    });
  }, [peerId]);

  const leaveChessMatch = useCallback(async () => {
    const channel = channelRef.current;
    const match = activeChessMatchRef.current;
    setActiveChessMatch(null);
    if (!channel || !match) return;

    await channel.send({
      type: "broadcast",
      event: "chess_leave",
      payload: {
        matchId: match.matchId,
        fromPeerId: peerId,
        toPeerId: match.opponent.peerId,
      },
    });
  }, [peerId]);

  // --- Connect 4 Neon 1v1 handlers ---
  const sendConnectFourChallenge = useCallback(
    async (targetPeerId: string) => {
      const channel = channelRef.current;
      if (!channel) return;
      setLobbyNotice(null);
      setOutgoingConnectFourToPeerId(targetPeerId);

      await channel.send({
        type: "broadcast",
        event: "c4_challenge",
        payload: {
          matchId: makeId(),
          fromPeerId: peerId,
          fromName: displayName,
          fromAvatar: avatarEmoji,
          toPeerId: targetPeerId,
        },
      });
    },
    [avatarEmoji, displayName, peerId],
  );

  const acceptConnectFourChallenge = useCallback(
    async (challenge: IncomingConnectFourChallenge) => {
      const channel = channelRef.current;
      if (!channel) return;
      setIncomingConnectFourChallenge(null);
      setLobbyNotice(null);

      await channel.send({
        type: "broadcast",
        event: "c4_challenge_reply",
        payload: {
          matchId: challenge.matchId,
          fromPeerId: peerId,
          fromName: displayName,
          fromAvatar: avatarEmoji,
          toPeerId: challenge.fromPeerId,
          accepted: true,
        },
      });

      setActiveConnectFourMatch({
        matchId: challenge.matchId,
        opponent: {
          peerId: challenge.fromPeerId,
          displayName: challenge.fromName,
          avatarEmoji: challenge.fromAvatar,
        },
        myColor: "Y",
        starterColor: "R",
        remoteMoves: [],
        rematchCounter: 0,
        opponentLeft: false,
      });
    },
    [avatarEmoji, displayName, peerId],
  );

  const declineConnectFourChallenge = useCallback(
    async (challenge: IncomingConnectFourChallenge) => {
      const channel = channelRef.current;
      setIncomingConnectFourChallenge(null);
      if (!channel) return;

      await channel.send({
        type: "broadcast",
        event: "c4_challenge_reply",
        payload: {
          matchId: challenge.matchId,
          fromPeerId: peerId,
          fromName: displayName,
          toPeerId: challenge.fromPeerId,
          accepted: false,
        },
      });
    },
    [displayName, peerId],
  );

  const sendConnectFourMove = useCallback(
    async (col: number, moveNumber: number) => {
      const channel = channelRef.current;
      const match = activeConnectFourMatchRef.current;
      if (!channel || !match) return;
      await channel.send({
        type: "broadcast",
        event: "c4_move",
        payload: {
          matchId: match.matchId,
          fromPeerId: peerId,
          toPeerId: match.opponent.peerId,
          col,
          moveNumber,
        },
      });
    },
    [peerId],
  );

  const requestConnectFourRematch = useCallback(async () => {
    const channel = channelRef.current;
    const match = activeConnectFourMatchRef.current;
    if (!channel || !match) return;
    const nextStarter: "R" | "Y" = match.starterColor === "R" ? "Y" : "R";

    setActiveConnectFourMatch((prev) =>
      prev
        ? {
            ...prev,
            starterColor: nextStarter,
            remoteMoves: [],
            rematchCounter: prev.rematchCounter + 1,
          }
        : null,
    );

    await channel.send({
      type: "broadcast",
      event: "c4_rematch",
      payload: {
        matchId: match.matchId,
        fromPeerId: peerId,
        toPeerId: match.opponent.peerId,
        nextStarterColor: nextStarter,
      },
    });
  }, [peerId]);

  const leaveConnectFourMatch = useCallback(async () => {
    const channel = channelRef.current;
    const match = activeConnectFourMatchRef.current;
    setActiveConnectFourMatch(null);
    if (!channel || !match) return;

    await channel.send({
      type: "broadcast",
      event: "c4_leave",
      payload: {
        matchId: match.matchId,
        fromPeerId: peerId,
        toPeerId: match.opponent.peerId,
      },
    });
  }, [peerId]);

  // --- Generic Party Room Broadcasts (Imposter & Draw & Guess) ---
  const sendRoomBroadcast = useCallback(
    async (event: RoomChannelEvent, payload: Record<string, unknown>) => {
      const channel = channelRef.current;
      if (!channel) return;
      await channel.send({
        type: "broadcast",
        event,
        payload,
      });
    },
    [],
  );

  const subscribeRoomBroadcast = useCallback(
    (event: RoomChannelEvent, listener: RoomListener) => {
      roomListenersRef.current[event].add(listener);
      return () => {
        roomListenersRef.current[event].delete(listener);
      };
    },
    [],
  );

  const selfMember = useMemo<LobbyPeer>(
    () => ({
      peerId,
      displayName,
      avatarEmoji,
      status:
        activeMatch || activeChessMatch || activeConnectFourMatch
          ? "in_match"
          : "idle",
      imposterJoined,
      drawJoined,
      scores: resolvedScores,
    }),
    [
      activeChessMatch,
      activeConnectFourMatch,
      activeMatch,
      avatarEmoji,
      displayName,
      drawJoined,
      imposterJoined,
      peerId,
      resolvedScores,
    ],
  );

  const leaderboardEntries = useMemo<TableLeaderboardEntry[]>(() => {
    const entries: TableLeaderboardEntry[] = [
      {
        peerId,
        displayName,
        avatarEmoji,
        isSelf: true,
        ...resolvedScores,
      },
    ];

    for (const p of peers) {
      const live = livePeerScores[p.peerId];
      const base = p.scores;
      const totalXp = Math.max(base?.totalXp ?? 0, live?.totalXp ?? 0);
      const cafeMergeBest = Math.max(
        base?.cafeMergeBest ?? 0,
        live?.cafeMergeBest ?? 0,
      );
      const neonStackBest = Math.max(
        base?.neonStackBest ?? 0,
        live?.neonStackBest ?? 0,
      );
      const totalWins = Math.max(base?.totalWins ?? 0, live?.totalWins ?? 0);

      entries.push({
        peerId: p.peerId,
        displayName: p.displayName,
        avatarEmoji: p.avatarEmoji,
        isSelf: false,
        totalXp,
        cafeMergeBest,
        neonStackBest,
        totalWins,
      });
    }

    return entries.sort((a, b) => {
      const scoreA = a.totalXp + a.cafeMergeBest + a.neonStackBest;
      const scoreB = b.totalXp + b.cafeMergeBest + b.neonStackBest;
      if (scoreB !== scoreA) return scoreB - scoreA;
      if (b.totalXp !== a.totalXp) return b.totalXp - a.totalXp;
      return a.peerId.localeCompare(b.peerId);
    });
  }, [
    avatarEmoji,
    displayName,
    livePeerScores,
    peerId,
    peers,
    resolvedScores,
  ]);

  const imposterMembers = useMemo(() => {
    const list: LobbyPeer[] = [];
    if (imposterJoined) list.push(selfMember);
    for (const p of peers) {
      if (p.imposterJoined) list.push(p);
    }
    return list.sort((a, b) => a.peerId.localeCompare(b.peerId));
  }, [imposterJoined, peers, selfMember]);

  const drawMembers = useMemo(() => {
    const list: LobbyPeer[] = [];
    if (drawJoined) list.push(selfMember);
    for (const p of peers) {
      if (p.drawJoined) list.push(p);
    }
    return list.sort((a, b) => a.peerId.localeCompare(b.peerId));
  }, [drawJoined, peers, selfMember]);

  return {
    peerId,
    selfMember,
    connected,
    peers,
    incomingChallenge,
    outgoingToPeerId,
    outgoingChallengeMode,
    activeMatch,
    incomingChessChallenge,
    outgoingChessToPeerId,
    activeChessMatch,
    incomingConnectFourChallenge,
    outgoingConnectFourToPeerId,
    activeConnectFourMatch,
    leaderboardEntries,
    imposterJoined,
    setImposterJoined,
    imposterMembers,
    drawJoined,
    setDrawJoined,
    drawMembers,
    lobbyNotice,
    clearNotice: () => setLobbyNotice(null),
    sendChallenge,
    acceptChallenge,
    declineChallenge,
    sendMove,
    requestRematch,
    leaveMatch,
    sendChessChallenge,
    acceptChessChallenge,
    declineChessChallenge,
    sendChessMove,
    resignChessMatch,
    requestChessRematch,
    leaveChessMatch,
    sendConnectFourChallenge,
    acceptConnectFourChallenge,
    declineConnectFourChallenge,
    sendConnectFourMove,
    requestConnectFourRematch,
    leaveConnectFourMatch,
    sendRoomBroadcast,
    subscribeRoomBroadcast,
  };
}
