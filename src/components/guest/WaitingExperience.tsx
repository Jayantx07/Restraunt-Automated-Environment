"use client";

import { useEffect, useRef, useState } from "react";
import type { Dictionary } from "@/i18n/types";
import {
  checkTicTacToeWinner,
  createMemoryDeck,
  isTicTacToeDraw,
  type MemoryCard,
  type TicTacToeCell,
  type TicTacToeMark,
} from "@/lib/waiting-games";

interface WaitingExperienceProps {
  dict: Dictionary;
}

type ActiveGame = "tictactoe" | "memory";

/**
 * Lazy-loaded waiting experience shown only while the table is `in_kitchen`.
 * Includes a lightweight looping cooking SVG animation (naan + sabzi) and
 * two pass-and-play table games. Unmounts immediately when `served`.
 */
export function WaitingExperience({ dict }: WaitingExperienceProps) {
  const [gamesOpen, setGamesOpen] = useState(false);
  const [activeGame, setActiveGame] = useState<ActiveGame>("tictactoe");

  return (
    <div
      className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-center"
      data-testid="waiting-experience"
    >
      <CookingLoopSvg
        naanLabel={dict.cookingNaanLabel}
        sabziLabel={dict.cookingSabziLabel}
      />

      <p className="mt-3 text-sm font-semibold text-amber-950">
        {dict.inKitchenDesc}
      </p>

      <button
        type="button"
        onClick={() => setGamesOpen(true)}
        className="mt-3 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-amber-300 bg-white px-4 text-sm font-semibold text-amber-900 shadow-2xs transition active:scale-[0.98]"
      >
        <span aria-hidden="true">🎮</span>
        <span>{dict.gamesButton}</span>
      </button>

      {gamesOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-stone-950/50 p-0 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={dict.gamesTitle}
        >
          <div className="w-full max-w-md rounded-t-3xl bg-white p-5 text-left shadow-xl sm:rounded-3xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-stone-900">
                  {dict.gamesTitle}
                </h3>
                <p className="mt-0.5 text-xs text-stone-600">
                  {dict.gamesSubtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGamesOpen(false)}
                className="min-h-10 rounded-xl border border-stone-200 px-3 text-xs font-semibold text-stone-700"
              >
                {dict.closeGames}
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2 rounded-2xl bg-stone-100 p-1">
              <button
                type="button"
                onClick={() => setActiveGame("tictactoe")}
                className={`min-h-10 rounded-xl text-xs font-bold transition ${
                  activeGame === "tictactoe"
                    ? "bg-white text-amber-900 shadow-2xs"
                    : "text-stone-600"
                }`}
              >
                {dict.gameTicTacToe}
              </button>
              <button
                type="button"
                onClick={() => setActiveGame("memory")}
                className={`min-h-10 rounded-xl text-xs font-bold transition ${
                  activeGame === "memory"
                    ? "bg-white text-amber-900 shadow-2xs"
                    : "text-stone-600"
                }`}
              >
                {dict.gameMemoryMatch}
              </button>
            </div>

            <div className="mt-4">
              {activeGame === "tictactoe" ? (
                <TicTacToeGame dict={dict} />
              ) : (
                <MemoryMatchGame dict={dict} />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function CookingLoopSvg({
  naanLabel,
  sabziLabel,
}: {
  naanLabel: string;
  sabziLabel: string;
}) {
  return (
    <div className="mx-auto grid max-w-xs grid-cols-2 gap-2.5">
      <style>{`
        @keyframes naan-toss {
          0%, 100% { transform: translateY(0px) rotate(-4deg); }
          50% { transform: translateY(-7px) rotate(6deg); }
        }
        @keyframes cook-arm {
          0%, 100% { transform: rotate(0deg); }
          50% { transform: rotate(-14deg); }
        }
        @keyframes sabzi-toss {
          0%, 100% { transform: translateY(0px); }
          50% { transform: translateY(-5px); }
        }
        @keyframes steam-rise {
          0% { transform: translateY(3px); opacity: 0.2; }
          50% { transform: translateY(-3px); opacity: 0.85; }
          100% { transform: translateY(-7px); opacity: 0.15; }
        }
        @keyframes flame-flicker {
          0%, 100% { transform: scaleY(1); }
          50% { transform: scaleY(1.16); }
        }
        .cook-naan-dough {
          transform-origin: 76px 34px;
          animation: naan-toss 1.8s ease-in-out infinite;
        }
        .cook-naan-arm {
          transform-origin: 48px 46px;
          animation: cook-arm 1.8s ease-in-out infinite;
        }
        .sabzi-pieces {
          animation: sabzi-toss 1.4s ease-in-out infinite;
        }
        .sabzi-steam {
          animation: steam-rise 1.9s ease-in-out infinite;
        }
        .sabzi-flame {
          transform-origin: 55px 74px;
          animation: flame-flicker 0.9s ease-in-out infinite;
        }
        @media (prefers-reduced-motion: reduce) {
          .cook-naan-dough,
          .cook-naan-arm,
          .sabzi-pieces,
          .sabzi-steam,
          .sabzi-flame {
            animation: none;
          }
        }
      `}</style>

      {/* Scene 1: Cook making naan */}
      <div className="rounded-xl border border-amber-200/80 bg-white/80 p-2">
        <svg
          viewBox="0 0 110 84"
          className="mx-auto h-16 w-full"
          role="img"
          aria-label={naanLabel}
        >
          {/* Tandoor */}
          <path
            d="M68 74 L74 44 L98 44 L104 74 Z"
            fill="#b45309"
          />
          <ellipse cx="86" cy="44" rx="12" ry="4" fill="#78350f" />
          <ellipse cx="86" cy="44" rx="7" ry="2.2" fill="#f59e0b" />

          {/* Cook body & chef hat */}
          <path d="M22 74 C22 56, 50 56, 50 74 Z" fill="#f5f5f4" stroke="#d6d3d1" strokeWidth="1.5" />
          <circle cx="36" cy="39" r="9" fill="#d97706" />
          {/* Toque */}
          <path
            d="M27 32 C24 23, 31 18, 36 20 C41 18, 48 23, 45 32 Z"
            fill="#ffffff"
            stroke="#d6d3d1"
            strokeWidth="1.5"
          />
          {/* Arm tossing naan */}
          <g className="cook-naan-arm">
            <path
              d="M46 56 L64 42"
              stroke="#d97706"
              strokeWidth="5"
              strokeLinecap="round"
            />
          </g>
          {/* Naan dough */}
          <g className="cook-naan-dough">
            <ellipse
              cx="74"
              cy="30"
              rx="11"
              ry="6"
              fill="#fde68a"
              stroke="#d97706"
              strokeWidth="1.5"
            />
            <circle cx="71" cy="29" r="1.3" fill="#b45309" />
            <circle cx="77" cy="31" r="1.2" fill="#b45309" />
          </g>
        </svg>
        <p className="mt-1 text-[11px] font-medium leading-tight text-amber-900">
          {naanLabel}
        </p>
      </div>

      {/* Scene 2: Pan with sabzi */}
      <div className="rounded-xl border border-amber-200/80 bg-white/80 p-2">
        <svg
          viewBox="0 0 110 84"
          className="mx-auto h-16 w-full"
          role="img"
          aria-label={sabziLabel}
        >
          {/* Steam */}
          <g className="sabzi-steam" stroke="#d97706" strokeWidth="2" fill="none" strokeLinecap="round">
            <path d="M40 30 C37 24, 43 20, 40 14" />
            <path d="M55 28 C52 22, 58 18, 55 12" />
            <path d="M70 30 C67 24, 73 20, 70 14" />
          </g>

          {/* Sabzi pieces */}
          <g className="sabzi-pieces">
            <circle cx="44" cy="44" r="4.5" fill="#16a34a" />
            <circle cx="54" cy="41" r="5" fill="#ea580c" />
            <circle cx="64" cy="44" r="4.5" fill="#eab308" />
            <circle cx="49" cy="47" r="4" fill="#dc2626" />
            <circle cx="59" cy="47" r="4" fill="#15803d" />
          </g>

          {/* Kadhai / Pan */}
          <path
            d="M30 48 C30 66, 80 66, 80 48 Z"
            fill="#44403c"
          />
          <rect x="22" y="45" width="10" height="4" rx="2" fill="#292524" />
          <rect x="78" y="45" width="10" height="4" rx="2" fill="#292524" />

          {/* Flame */}
          <g className="sabzi-flame">
            <path d="M45 74 C45 67, 50 65, 50 74 Z" fill="#f97316" />
            <path d="M52 74 C52 65, 58 63, 58 74 Z" fill="#f59e0b" />
            <path d="M60 74 C60 67, 65 65, 65 74 Z" fill="#f97316" />
          </g>
        </svg>
        <p className="mt-1 text-[11px] font-medium leading-tight text-amber-900">
          {sabziLabel}
        </p>
      </div>
    </div>
  );
}

function TicTacToeGame({ dict }: { dict: Dictionary }) {
  const [board, setBoard] = useState<TicTacToeCell[]>(() => Array(9).fill(null));
  const [turn, setTurn] = useState<TicTacToeMark>("X");

  const result = checkTicTacToeWinner(board);
  const draw = isTicTacToeDraw(board);
  const winLine: ReadonlyArray<number> = result?.line ?? [];

  const handleCellClick = (index: number) => {
    if (board[index] !== null || result || draw) return;
    const next = [...board];
    next[index] = turn;
    setBoard(next);
    setTurn((prev) => (prev === "X" ? "O" : "X"));
  };

  const resetGame = () => {
    setBoard(Array(9).fill(null));
    setTurn("X");
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between rounded-xl bg-stone-50 px-3 py-2 text-sm font-semibold text-stone-800">
        {result ? (
          <span className="text-amber-800">
            {result.winner} {dict.ticTacToeWinsSuffix}
          </span>
        ) : draw ? (
          <span>{dict.ticTacToeDraw}</span>
        ) : (
          <span>
            {dict.ticTacToeTurnPrefix}{" "}
            <span className="font-bold text-amber-700">{turn}</span>
          </span>
        )}

        <button
          type="button"
          onClick={resetGame}
          className="rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs font-semibold text-stone-700"
        >
          {dict.playAgain}
        </button>
      </div>

      <div className="mx-auto grid max-w-[240px] grid-cols-3 gap-2">
        {board.map((cell, idx) => {
          const isWinningCell = winLine.includes(idx);
          return (
            <button
              key={idx}
              type="button"
              onClick={() => handleCellClick(idx)}
              disabled={cell !== null || Boolean(result) || draw}
              aria-label={`Cell ${idx + 1}${cell ? `: ${cell}` : ""}`}
              className={`flex h-16 items-center justify-center rounded-2xl border text-2xl font-extrabold transition ${
                isWinningCell
                  ? "border-amber-500 bg-amber-100 text-amber-900"
                  : "border-stone-200 bg-stone-50 text-stone-900"
              }`}
            >
              {cell ?? ""}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function MemoryMatchGame({ dict }: { dict: Dictionary }) {
  const [cards, setCards] = useState<MemoryCard[]>(() => createMemoryDeck());
  const [flippedIds, setFlippedIds] = useState<number[]>([]);
  const [moves, setMoves] = useState(0);
  const [locked, setLocked] = useState(false);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    };
  }, []);

  const allMatched = cards.every((c) => c.matched);

  const resetGame = () => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    setCards(createMemoryDeck());
    setFlippedIds([]);
    setMoves(0);
    setLocked(false);
  };

  const handleCardTap = (cardId: number) => {
    if (locked) return;
    const tapped = cards.find((c) => c.id === cardId);
    if (!tapped || tapped.matched || flippedIds.includes(cardId)) return;

    const nextFlipped = [...flippedIds, cardId];
    setFlippedIds(nextFlipped);

    if (nextFlipped.length < 2) return;

    setMoves((m) => m + 1);
    const [firstId, secondId] = nextFlipped;
    const first = cards.find((c) => c.id === firstId);
    const second = cards.find((c) => c.id === secondId);

    if (first && second && first.symbol === second.symbol) {
      setCards((prev) =>
        prev.map((c) =>
          c.id === firstId || c.id === secondId ? { ...c, matched: true } : c,
        ),
      );
      setFlippedIds([]);
      return;
    }

    setLocked(true);
    timeoutRef.current = setTimeout(() => {
      setFlippedIds([]);
      setLocked(false);
      timeoutRef.current = null;
    }, 650);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between rounded-xl bg-stone-50 px-3 py-2 text-sm font-semibold text-stone-800">
        <span>
          {allMatched ? (
            <span className="text-amber-800">{dict.memoryWon}</span>
          ) : (
            <>
              {dict.memoryMovesPrefix}{" "}
              <span className="font-bold text-amber-700">{moves}</span>
            </>
          )}
        </span>

        <button
          type="button"
          onClick={resetGame}
          className="rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs font-semibold text-stone-700"
        >
          {dict.playAgain}
        </button>
      </div>

      <div className="grid grid-cols-4 gap-2">
        {cards.map((card) => {
          const isRevealed = card.matched || flippedIds.includes(card.id);
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => handleCardTap(card.id)}
              disabled={isRevealed || locked}
              aria-label={isRevealed ? card.symbol : "Hidden card"}
              className={`flex h-14 items-center justify-center rounded-xl border text-xl font-bold transition ${
                card.matched
                  ? "border-amber-400 bg-amber-100"
                  : isRevealed
                    ? "border-amber-300 bg-white"
                    : "border-stone-200 bg-stone-100 text-stone-400"
              }`}
            >
              {isRevealed ? card.symbol : "?"}
            </button>
          );
        })}
      </div>
    </div>
  );
}
