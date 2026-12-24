"use client";

import { motion } from "framer-motion";
import { Clock, Gamepad2 } from "lucide-react";
import type { Dictionary } from "@/frontend/i18n/types";

interface WaitingExperienceProps {
  dict: Dictionary;
  estimatedMinutes?: number | null;
  onOpenArcade?: () => void;
}

/**
 * Lazy-loaded cooking animation shown ONLY while `guestStatus === "in_kitchen"`.
 * Unmounts immediately when food is `served` (or `paid` / `empty`), while the
 * Games Arcade itself remains accessible across the entire active table session.
 */
export function WaitingExperience({
  dict,
  estimatedMinutes,
  onOpenArcade,
}: WaitingExperienceProps) {
  return (
    <div
      className="mt-5 rounded-[26px] border border-[#F55905]/20 bg-[#FFF2EA]/75 p-4 text-center"
      data-testid="waiting-experience"
    >
      <CookingLoopSvg
        naanLabel={dict.cookingNaanLabel}
        sabziLabel={dict.cookingSabziLabel}
      />

      {typeof estimatedMinutes === "number" && estimatedMinutes > 0 && (
        <div
          className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-[#F55905]/30 bg-white px-3.5 py-1.5 text-[12px] font-bold text-[#F55905] shadow-2xs"
          data-testid="kitchen-eta-pill"
        >
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          <span>
            {dict.estimatedPrepPrefix} ~{estimatedMinutes} {dict.minutesUnit}
          </span>
        </div>
      )}

      <p className="mt-3 text-[13px] font-semibold text-[#1E1E1E]">
        {dict.inKitchenDesc}
      </p>

      {onOpenArcade && (
        <motion.button
          type="button"
          whileTap={{ scale: 0.96 }}
          onClick={onOpenArcade}
          className="mt-3 inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-full bg-[#1E1E1E] px-5 text-[13px] font-semibold text-white shadow-[0_8px_20px_rgba(30,30,30,0.16)] transition hover:bg-[#2A2A2A]"
        >
          <Gamepad2 className="h-4 w-4 text-[#F55905]" aria-hidden="true" />
          <span>{dict.openArcade}</span>
        </motion.button>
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
      <div className="rounded-2xl border border-[#F55905]/15 bg-white p-2.5 shadow-2xs">
        <svg
          viewBox="0 0 110 84"
          className="mx-auto h-16 w-full"
          role="img"
          aria-label={naanLabel}
        >
          <path d="M68 74 L74 44 L98 44 L104 74 Z" fill="#CF4409" />
          <ellipse cx="86" cy="44" rx="12" ry="4" fill="#8A2F07" />
          <ellipse cx="86" cy="44" rx="7" ry="2.2" fill="#F55905" />
          <path
            d="M22 74 C22 56, 50 56, 50 74 Z"
            fill="#F7F7F7"
            stroke="#E5E5E5"
            strokeWidth="1.5"
          />
          <circle cx="36" cy="39" r="9" fill="#F55905" />
          <path
            d="M27 32 C24 23, 31 18, 36 20 C41 18, 48 23, 45 32 Z"
            fill="#ffffff"
            stroke="#E5E5E5"
            strokeWidth="1.5"
          />
          <g className="cook-naan-arm">
            <path
              d="M46 56 L64 42"
              stroke="#1E1E1E"
              strokeWidth="5"
              strokeLinecap="round"
            />
          </g>
          <g className="cook-naan-dough">
            <ellipse
              cx="74"
              cy="30"
              rx="11"
              ry="6"
              fill="#FFE4C4"
              stroke="#F55905"
              strokeWidth="1.5"
            />
            <circle cx="71" cy="29" r="1.3" fill="#A23608" />
            <circle cx="77" cy="31" r="1.2" fill="#A23608" />
          </g>
        </svg>
        <p className="mt-1 text-[11px] font-medium leading-tight text-[#5A5A5A]">
          {naanLabel}
        </p>
      </div>

      {/* Scene 2: Pan with sabzi */}
      <div className="rounded-2xl border border-[#F55905]/15 bg-white p-2.5 shadow-2xs">
        <svg
          viewBox="0 0 110 84"
          className="mx-auto h-16 w-full"
          role="img"
          aria-label={sabziLabel}
        >
          <g
            className="sabzi-steam"
            stroke="#F55905"
            strokeWidth="2"
            fill="none"
            strokeLinecap="round"
          >
            <path d="M40 30 C37 24, 43 20, 40 14" />
            <path d="M55 28 C52 22, 58 18, 55 12" />
            <path d="M70 30 C67 24, 73 20, 70 14" />
          </g>

          <g className="sabzi-pieces">
            <circle cx="44" cy="44" r="4.5" fill="#16a34a" />
            <circle cx="54" cy="41" r="5" fill="#F55905" />
            <circle cx="64" cy="44" r="4.5" fill="#FFB800" />
            <circle cx="49" cy="47" r="4" fill="#CF4409" />
            <circle cx="59" cy="47" r="4" fill="#15803d" />
          </g>

          <path d="M30 48 C30 66, 80 66, 80 48 Z" fill="#1E1E1E" />
          <rect x="22" y="45" width="10" height="4" rx="2" fill="#1E1E1E" />
          <rect x="78" y="45" width="10" height="4" rx="2" fill="#1E1E1E" />

          <g className="sabzi-flame">
            <path d="M45 74 C45 67, 50 65, 50 74 Z" fill="#F55905" />
            <path d="M52 74 C52 65, 58 63, 58 74 Z" fill="#FFB800" />
            <path d="M60 74 C60 67, 65 65, 65 74 Z" fill="#F55905" />
          </g>
        </svg>
        <p className="mt-1 text-[11px] font-medium leading-tight text-[#5A5A5A]">
          {sabziLabel}
        </p>
      </div>
    </div>
  );
}
