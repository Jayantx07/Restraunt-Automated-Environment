"use client";

import type { ReactNode } from "react";
import { Sparkles } from "lucide-react";

interface NotchedTicketLine {
  label: string;
  value: string;
  highlight?: "discount" | "normal";
}

interface NotchedTicketCardProps {
  lines: NotchedTicketLine[];
  totalLabel: string;
  totalValue: string;
  badgeText?: string;
  footer?: ReactNode;
  className?: string;
}

export function NotchedTicketCard({
  lines,
  totalLabel,
  totalValue,
  badgeText,
  footer,
  className = "",
}: NotchedTicketCardProps) {
  return (
    <section
      className={`relative overflow-hidden rounded-[28px] border border-[#ECECEC] bg-[#F7F7F7] p-5 shadow-[0_8px_24px_rgba(30,30,30,0.03)] ${className}`}
    >
      {/* Subtle top-center ticket notch */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-3 left-1/2 h-6 w-16 -translate-x-1/2 rounded-full border border-[#ECECEC] bg-white"
      />

      <div className="relative z-10 space-y-2.5 pt-2">
        {lines.map((line, idx) => (
          <div
            key={`${line.label}-${idx}`}
            className={`flex items-center justify-between gap-3 text-[13px] ${
              line.highlight === "discount"
                ? "font-semibold text-emerald-700"
                : "font-medium text-[#5A5A5A]"
            }`}
          >
            <span className="truncate">{line.label}</span>
            <span className="tabular-nums shrink-0 font-semibold text-[#1E1E1E]">
              {line.value}
            </span>
          </div>
        ))}

        <div className="my-3 border-t border-dashed border-[#DFDFDF]" />

        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-[12px] font-normal text-[#8C8C8C]">
              {totalLabel}
            </p>
            <p className="tabular-nums mt-0.5 text-[26px] font-bold leading-none tracking-[-0.025em] text-[#1E1E1E]">
              {totalValue}
            </p>
          </div>

          {badgeText ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#FFF2EA] px-3 py-1.5 text-[11px] font-semibold text-[#F55905]">
              <Sparkles className="h-3.5 w-3.5" />
              {badgeText}
            </span>
          ) : (
            <div
              aria-hidden="true"
              className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#FFB800]/20 via-[#F55905]/15 to-transparent"
            >
              <div className="h-6 w-6 rounded-full bg-gradient-to-br from-[#FFB800] to-[#F55905] opacity-90 shadow-[0_4px_12px_rgba(245,89,5,0.3)]" />
            </div>
          )}
        </div>

        {footer && <div className="pt-2">{footer}</div>}
      </div>
    </section>
  );
}
