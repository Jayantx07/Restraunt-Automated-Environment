"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Flame, RotateCcw, Sparkles } from "lucide-react";
import type { Dictionary } from "@/frontend/i18n/types";
import { arcadeAudio } from "@/frontend/lib/arcade-audio";
import { createMemoryDeck, type MemoryCard } from "@/frontend/lib/waiting-games";

interface SpiceMatchGameProps {
  dict: Dictionary;
  muted: boolean;
  restartSignal?: number;
}

export function SpiceMatchGame({
  dict,
  muted,
  restartSignal = 0,
}: SpiceMatchGameProps) {
  const [cards, setCards] = useState<MemoryCard[]>(() => createMemoryDeck());
  const [flippedIds, setFlippedIds] = useState<number[]>([]);
  const [moves, setMoves] = useState(0);
  const [streak, setStreak] = useState(0);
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
  const matchedPairs = cards.filter((c) => c.matched).length / 2;

  const resetGame = () => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    arcadeAudio.tap(muted);
    setCards(createMemoryDeck());
    setFlippedIds([]);
    setMoves(0);
    setStreak(0);
    setLocked(false);
  };

  const prevRestartRef = useRef(restartSignal);
  useEffect(() => {
    if (restartSignal !== prevRestartRef.current) {
      prevRestartRef.current = restartSignal;
      resetGame();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restartSignal]);

  const handleCardTap = (cardId: number) => {
    if (locked) return;
    const tapped = cards.find((c) => c.id === cardId);
    if (!tapped || tapped.matched || flippedIds.includes(cardId)) return;

    arcadeAudio.tap(muted);
    const nextFlipped = [...flippedIds, cardId];
    setFlippedIds(nextFlipped);

    if (nextFlipped.length < 2) return;

    setMoves((m) => m + 1);
    const [firstId, secondId] = nextFlipped;
    const first = cards.find((c) => c.id === firstId);
    const second = cards.find((c) => c.id === secondId);

    if (first && second && first.symbol === second.symbol) {
      const updated = cards.map((c) =>
        c.id === firstId || c.id === secondId ? { ...c, matched: true } : c,
      );
      setCards(updated);
      setFlippedIds([]);
      setStreak((s) => s + 1);
      if (updated.every((c) => c.matched)) {
        arcadeAudio.win(muted, false);
      } else {
        arcadeAudio.place(muted, true);
      }
      return;
    }

    setStreak(0);
    setLocked(true);
    timeoutRef.current = setTimeout(() => {
      setFlippedIds([]);
      setLocked(false);
      timeoutRef.current = null;
    }, 650);
  };

  return (
    <div className="flex flex-col gap-3.5" data-testid="spice-match-game">
      {/* Tactile 3D Arcade HUD */}
      <div className="flex items-center justify-between rounded-2xl border-2 border-[#E7C697] border-b-[4px] bg-white/90 px-4 py-2.5 text-[13px] font-bold text-[#3B220F] shadow-sm">
        <div className="flex items-center gap-3">
          {allMatched ? (
            <span className="inline-flex items-center gap-1.5 text-emerald-700">
              <Sparkles className="h-4 w-4 text-emerald-600" />
              {dict.memoryWon}
            </span>
          ) : (
            <>
              <span>
                {dict.memoryMovesPrefix}{" "}
                <span className="tabular-nums font-black text-[#F55905]">
                  {moves}
                </span>
              </span>
              <span className="rounded-full bg-[#FFF2EA] px-2.5 py-0.5 text-[11px] font-extrabold text-[#B45309]">
                {matchedPairs}/6 Pairs
              </span>
              {streak >= 2 && (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-extrabold text-amber-700">
                  <Flame className="h-3 w-3 text-[#F55905]" /> ×{streak}
                </span>
              )}
            </>
          )}
        </div>

        <button
          type="button"
          onClick={resetGame}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#E5C99B] border-b-[3px] bg-[#FFF8EB] px-3 py-1 text-[11px] font-extrabold text-[#4E2E18] transition hover:bg-[#FFEBC8]"
        >
          <RotateCcw className="h-3 w-3" />
          <span>{dict.playAgain}</span>
        </button>
      </div>

      {/* 3D Flipping Card Grid */}
      <div className="grid grid-cols-3 gap-3 rounded-[28px] border-2 border-[#E2BA82] border-b-[6px] bg-gradient-to-b from-[#FFFDF7] to-[#FCE9C8] p-3.5 shadow-[0_14px_32px_rgba(120,65,0,0.16)] sm:grid-cols-4">
        {cards.map((card) => {
          const isRevealed = card.matched || flippedIds.includes(card.id);
          return (
            <div
              key={card.id}
              className="aspect-[4/5]"
              style={{ perspective: "900px" }}
            >
              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                animate={{ rotateY: isRevealed ? 180 : 0 }}
                transition={{ type: "spring", stiffness: 320, damping: 24 }}
                onClick={() => handleCardTap(card.id)}
                disabled={isRevealed || locked}
                aria-label={isRevealed ? card.symbol : "Hidden card"}
                className="relative h-full w-full cursor-pointer"
                style={{ transformStyle: "preserve-3d" }}
              >
                {/* Embossed Saffron Card Back */}
                <div
                  className="absolute inset-0 flex flex-col items-center justify-center rounded-2xl border-2 border-[#B34300] border-b-[5px] bg-gradient-to-br from-[#FF7B29] via-[#F55905] to-[#C93B00] text-white shadow-md"
                  style={{ backfaceVisibility: "hidden" }}
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-[#FFE0B2]/60 bg-white/15 text-lg font-black text-[#FFF7E6]">
                    ✦
                  </div>
                </div>

                {/* Glossy 3D Front Card Face */}
                <div
                  className={`absolute inset-0 flex flex-col items-center justify-center rounded-2xl border-2 border-b-[5px] shadow-md ${
                    card.matched
                      ? "border-emerald-500 bg-gradient-to-b from-emerald-50 to-emerald-100"
                      : "border-[#E0B97C] bg-gradient-to-b from-white to-[#FFF7E8]"
                  }`}
                  style={{
                    backfaceVisibility: "hidden",
                    transform: "rotateY(180deg)",
                  }}
                >
                  <span className="text-4xl drop-shadow-[0_4px_4px_rgba(0,0,0,0.14)]">
                    {card.symbol}
                  </span>
                </div>
              </motion.button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
