"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Globe } from "lucide-react";
import { SUPPORTED_LOCALES, type Locale } from "@/frontend/i18n";

interface LanguageSwitcherProps {
  locale: Locale;
  onChange: (next: Locale) => void;
  variant?: "pill" | "circle" | "dark";
  className?: string;
}

export function LanguageSwitcher({
  locale,
  onChange,
  variant = "pill",
  className = "",
}: LanguageSwitcherProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [open]);

  const current =
    SUPPORTED_LOCALES.find((l) => l.id === locale) ?? SUPPORTED_LOCALES[0];

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      {variant === "circle" ? (
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-label="Select language"
          data-testid="language-switcher-button"
          className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-[#EBEBEB] bg-white text-[11px] font-bold text-[#1E1E1E] shadow-2xs transition hover:bg-[#F7F7F7]"
        >
          {current.shortLabel}
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-label="Select language"
          data-testid="language-switcher-button"
          className={`inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[11px] font-semibold transition ${
            variant === "dark"
              ? "border-white/15 bg-white/10 text-white hover:bg-white/20"
              : "border-[#E6E6E6] bg-white text-[#1E1E1E] shadow-2xs hover:bg-[#F7F7F7]"
          }`}
        >
          <Globe className="h-3.5 w-3.5 shrink-0 opacity-75" />
          <span>{current.label}</span>
        </button>
      )}

      {open && (
        <div
          role="menu"
          aria-label="Languages"
          className="absolute right-0 top-full z-[90] mt-1.5 w-40 overflow-hidden rounded-2xl border border-[#EAEAEA] bg-white p-1.5 text-[#1E1E1E] shadow-[0_14px_40px_rgba(30,30,30,0.18)]"
        >
          {SUPPORTED_LOCALES.map((opt) => {
            const active = opt.id === locale;
            return (
              <button
                key={opt.id}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => {
                  onChange(opt.id);
                  setOpen(false);
                }}
                className={`flex w-full cursor-pointer items-center justify-between rounded-xl px-2.5 py-2 text-left text-[12px] font-semibold transition ${
                  active
                    ? "bg-[#FFF2EA] text-[#F55905]"
                    : "text-[#1E1E1E] hover:bg-[#F7F7F7]"
                }`}
              >
                <span>{opt.label}</span>
                {active ? (
                  <Check className="h-3.5 w-3.5 text-[#F55905]" />
                ) : (
                  <span className="text-[10px] font-bold text-[#9A9A9A]">
                    {opt.shortLabel}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
