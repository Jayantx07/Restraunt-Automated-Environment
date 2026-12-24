"use client";

import type { ReactNode } from "react";

interface AppHeaderProps {
  title: string;
  subtitle?: string;
  avatarUrl?: string | null;
  avatarFallback?: string;
  rightActions?: ReactNode;
  className?: string;
}

export function AppHeader({
  title,
  subtitle,
  avatarUrl,
  avatarFallback = "S",
  rightActions,
  className = "",
}: AppHeaderProps) {
  return (
    <header
      className={`flex items-center justify-between gap-3 ${className}`}
    >
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#EAEAEA] bg-white shadow-[0_4px_14px_rgba(30,30,30,0.05)]">
          {avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={avatarUrl}
              alt={title}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#2B2B2B] to-[#1E1E1E] text-sm font-semibold text-white">
              {(avatarFallback.trim() || "S").slice(0, 2).toUpperCase()}
            </div>
          )}
        </div>

        <div className="min-w-0">
          <p className="truncate text-[16px] font-semibold leading-tight tracking-[-0.015em] text-[#1E1E1E]">
            {title}
          </p>
          {subtitle && (
            <p className="mt-0.5 truncate text-[12px] font-normal text-[#8C8C8C]">
              {subtitle}
            </p>
          )}
        </div>
      </div>

      {rightActions && (
        <div className="flex shrink-0 items-center gap-2">{rightActions}</div>
      )}
    </header>
  );
}
