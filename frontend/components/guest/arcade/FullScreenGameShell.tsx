"use client";

import type { ReactNode } from "react";
import { GameOptionButton } from "@/frontend/components/guest/arcade/GameOptionsMenu";

export type ShellTheme =
  | "cyber"
  | "cobalt"
  | "walnut"
  | "cafe"
  | "spy"
  | "studio"
  | "spice";

const THEME_CLASSES: Record<ShellTheme, string> = {
  cyber:
    "bg-gradient-to-b from-[#14172B] via-[#1B203D] to-[#111322] text-white",
  cobalt:
    "bg-gradient-to-b from-[#0F1E4D] via-[#162C6B] to-[#0B1435] text-white",
  walnut:
    "bg-gradient-to-b from-[#2A1B12] via-[#3A2519] to-[#1F130D] text-white",
  cafe:
    "bg-gradient-to-b from-[#FFF5E4] via-[#FCEBD2] to-[#F7DEC0] text-[#3B2514]",
  spy:
    "bg-gradient-to-b from-[#1B1324] via-[#2A162B] to-[#140E1C] text-white",
  studio:
    "bg-gradient-to-b from-[#EEF6FF] via-[#F5FAFF] to-[#E3F0FE] text-[#1E293B]",
  spice:
    "bg-gradient-to-b from-[#FFF4E0] via-[#FDE6C4] to-[#FAD8AC] text-[#3B220F]",
};

export interface FullScreenGameShellProps {
  theme: ShellTheme;
  optionLabel: string;
  title: string;
  subtitle?: string;
  rightBadge?: ReactNode;
  onOpenOptions: () => void;
  children: ReactNode;
}

export function FullScreenGameShell({
  theme,
  optionLabel,
  title,
  subtitle,
  rightBadge,
  onOpenOptions,
  children,
}: FullScreenGameShellProps) {
  const isLightTheme =
    theme === "cafe" || theme === "studio" || theme === "spice";

  return (
    <div
      className={`relative flex h-full w-full flex-col overflow-hidden ${THEME_CLASSES[theme]}`}
    >
      {/* Top Game HUD Bar */}
      <div
        className={`relative z-20 flex shrink-0 items-center justify-between gap-2 px-3.5 py-2.5 ${
          isLightTheme
            ? "border-b border-black/10 bg-white/55 backdrop-blur-xs"
            : "border-b border-white/10 bg-black/25 backdrop-blur-xs"
        }`}
      >
        <GameOptionButton
          label={optionLabel}
          variant={isLightTheme ? "gold" : "dark"}
          onClick={onOpenOptions}
        />

        <div className="min-w-0 flex-1 text-center">
          <h3 className="truncate text-[14px] font-extrabold tracking-tight">
            {title}
          </h3>
          {subtitle && (
            <p
              className={`truncate text-[10px] font-semibold ${
                isLightTheme ? "text-[#7A4B1C]" : "text-white/70"
              }`}
            >
              {subtitle}
            </p>
          )}
        </div>

        <div className="flex shrink-0 items-center justify-end">
          {rightBadge ?? <div className="w-16" />}
        </div>
      </div>

      {/* Main Full-Screen Playable Stage */}
      <div className="no-scrollbar relative z-10 flex flex-1 flex-col overflow-y-auto px-3 pb-4 pt-2.5 sm:px-5">
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center">
          {children}
        </div>
      </div>
    </div>
  );
}
