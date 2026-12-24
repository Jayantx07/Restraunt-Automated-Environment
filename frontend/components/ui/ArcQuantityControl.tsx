"use client";

import { useEffect, useRef } from "react";
import { motion } from "framer-motion";
import { Minus, Plus } from "lucide-react";
import { pulsePop } from "@/frontend/lib/animations";

interface ArcQuantityControlProps {
  qty: number;
  priceLabel: string;
  onDecrement: () => void;
  onIncrement: () => void;
  min?: number;
  max?: number;
}

export function ArcQuantityControl({
  qty,
  priceLabel,
  onDecrement,
  onIncrement,
  min = 1,
  max = 20,
}: ArcQuantityControlProps) {
  const countRef = useRef<HTMLSpanElement | null>(null);
  const firstRender = useRef(true);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    pulsePop(countRef.current, 1.18);
  }, [qty]);

  const padded = String(qty).padStart(2, "0");

  return (
    <div className="relative flex w-full items-center justify-between py-2">
      {/* Left curved wing (-) */}
      <motion.button
        type="button"
        onClick={onDecrement}
        disabled={qty <= min}
        whileTap={{ scale: 0.9 }}
        aria-label="Decrease quantity"
        className="flex h-16 w-14 cursor-pointer items-center justify-center rounded-r-full border border-l-0 border-[#EAEAEA] bg-white text-[#1E1E1E] shadow-[0_6px_20px_rgba(30,30,30,0.05)] transition-colors hover:bg-[#F7F7F7] disabled:cursor-not-allowed disabled:opacity-40"
      >
        <Minus className="h-5 w-5 stroke-[2]" />
      </motion.button>

      {/* Center quantity + dark price pill */}
      <div className="flex flex-col items-center justify-center gap-2">
        <span
          ref={countRef}
          className="tabular-nums text-[36px] font-bold leading-none tracking-[-0.03em] text-[#1E1E1E]"
        >
          {padded}
        </span>
        <span className="inline-flex items-center justify-center rounded-full bg-[#1E1E1E] px-5 py-1.5 text-[14px] font-semibold text-white shadow-[0_6px_18px_rgba(30,30,30,0.16)]">
          {priceLabel}
        </span>
      </div>

      {/* Right curved wing (+) */}
      <motion.button
        type="button"
        onClick={onIncrement}
        disabled={qty >= max}
        whileTap={{ scale: 0.9 }}
        aria-label="Increase quantity"
        className="flex h-16 w-14 cursor-pointer items-center justify-center rounded-l-full border border-r-0 border-[#EAEAEA] bg-white text-[#1E1E1E] shadow-[0_6px_20px_rgba(30,30,30,0.05)] transition-colors hover:bg-[#F7F7F7] disabled:cursor-not-allowed disabled:opacity-40"
      >
        <Plus className="h-5 w-5 stroke-[2]" />
      </motion.button>
    </div>
  );
}
