"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  DoorOpen,
  Menu,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { Dictionary, Locale } from "@/frontend/i18n/types";
import { LanguageSwitcher } from "@/frontend/components/ui/LanguageSwitcher";

export interface GameOptionButtonProps {
  label: string;
  onClick: () => void;
  variant?: "dark" | "gold" | "purple";
  className?: string;
}

export function GameOptionButton({
  label,
  onClick,
  variant = "dark",
  className = "",
}: GameOptionButtonProps) {
  const themeClasses =
    variant === "gold"
      ? "border-2 border-[#B86E00] border-b-[4px] bg-gradient-to-b from-[#FFF39A] to-[#FFCD29] text-[#4E2E18] shadow-[0_4px_12px_rgba(120,65,0,0.22)] hover:brightness-105"
      : variant === "purple"
        ? "border-2 border-[#4F2CD9] border-b-[4px] bg-gradient-to-b from-[#7E5BFF] to-[#623CEB] text-white shadow-[0_4px_12px_rgba(98,60,235,0.28)] hover:brightness-105"
        : "border border-white/20 border-b-[3px] border-b-black/40 bg-[#24283B]/95 text-white shadow-md hover:bg-[#2F354D]";

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      data-testid="game-option-button"
      className={`inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[12px] font-extrabold tracking-tight transition active:translate-y-0.5 ${themeClasses} ${className}`}
    >
      <Menu className="h-4 w-4 shrink-0 stroke-[2.5]" aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}

export interface GameOptionsModalProps {
  open: boolean;
  dict: Dictionary;
  locale: Locale;
  onLocaleChange?: (next: Locale) => void;
  gameTitle: string;
  playerName: string;
  isMultiplayerRoom?: boolean;
  canRestart?: boolean;
  muted: boolean;
  onToggleMute: () => void;
  onResume: () => void;
  onRestart: () => void;
  onExit: () => void;
}

export function GameOptionsModal({
  open,
  dict,
  locale,
  onLocaleChange,
  gameTitle,
  playerName,
  isMultiplayerRoom = false,
  canRestart = true,
  muted,
  onToggleMute,
  onResume,
  onRestart,
  onExit,
}: GameOptionsModalProps) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[80] flex items-center justify-center bg-[#12131F]/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={dict.pausedTitle}
          data-testid="game-options-modal"
          onClick={onResume}
        >
          <motion.div
            initial={{ scale: 0.9, y: 16, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={{ scale: 0.92, y: 12, opacity: 0 }}
            transition={{ type: "spring", stiffness: 420, damping: 30 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs overflow-hidden rounded-[28px] border-2 border-[#F5E0B5] border-b-[6px] bg-[#FFFDF6] p-5 text-[#1E1E1E] shadow-[0_24px_60px_rgba(0,0,0,0.45)]"
          >
            <div className="text-center">
              <span className="inline-block rounded-full bg-[#FFF2EA] px-3 py-0.5 text-[10px] font-extrabold uppercase tracking-widest text-[#F55905]">
                {dict.pausedTitle}
              </span>
              <h3 className="mt-1.5 text-[19px] font-extrabold tracking-tight text-[#1E1E1E]">
                {gameTitle}
              </h3>
              <p className="mt-0.5 text-[11px] font-semibold text-[#7A7A7A]">
                {playerName}
              </p>
            </div>

            <div className="mt-5 space-y-2.5">
              {/* Resume */}
              <button
                type="button"
                onClick={onResume}
                data-testid="game-option-resume"
                className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-[#16803C] border-b-[5px] bg-gradient-to-b from-[#34D399] to-[#10B981] px-4 text-[14px] font-extrabold text-white shadow-sm transition hover:brightness-105 active:translate-y-0.5"
              >
                <Play className="h-4 w-4 fill-white" />
                <span>{dict.resumeGame}</span>
              </button>

              {/* Restart */}
              {canRestart && (
                <button
                  type="button"
                  onClick={onRestart}
                  data-testid="game-option-restart"
                  className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-[#C87D00] border-b-[5px] bg-gradient-to-b from-[#FFEA70] to-[#FFC81A] px-4 text-[14px] font-extrabold text-[#4E2E18] shadow-sm transition hover:brightness-105 active:translate-y-0.5"
                >
                  <RotateCcw className="h-4 w-4 stroke-[2.5]" />
                  <span>{dict.restartGame}</span>
                </button>
              )}

              {/* Exit or Leave Room */}
              <button
                type="button"
                onClick={onExit}
                data-testid="game-option-exit"
                className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-[#9F1239] border-b-[5px] bg-gradient-to-b from-[#FB7185] to-[#E11D48] px-4 text-[14px] font-extrabold text-white shadow-sm transition hover:brightness-105 active:translate-y-0.5"
              >
                <DoorOpen className="h-4 w-4 stroke-[2.4]" />
                <span>{isMultiplayerRoom ? dict.leaveRoom : dict.exitGame}</span>
              </button>
            </div>

            {/* Quick Sound & Language Controls */}
            <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#EFE7D6] pt-3.5">
              <button
                type="button"
                onClick={onToggleMute}
                className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border border-[#E5E5E5] bg-white px-3 text-[11px] font-semibold text-[#1E1E1E] transition hover:bg-[#F7F7F7]"
              >
                {muted ? (
                  <VolumeX className="h-3.5 w-3.5 text-[#8C8C8C]" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5 text-[#F55905]" />
                )}
                <span>{muted ? dict.soundOff : dict.soundOn}</span>
              </button>

              {onLocaleChange && (
                <LanguageSwitcher
                  locale={locale}
                  onChange={onLocaleChange}
                />
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
