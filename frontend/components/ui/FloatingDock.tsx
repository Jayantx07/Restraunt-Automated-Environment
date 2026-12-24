"use client";

import { useEffect, useRef, type ReactNode } from "react";
import gsap from "gsap";
import { AnimatePresence, motion } from "framer-motion";
import { prefersReducedMotion } from "@/frontend/lib/animations";

export interface DockItem<T extends string = string> {
  id: T;
  label: string;
  ariaLabel?: string;
  icon: ReactNode;
  badgeCount?: number;
}

interface FloatingDockProps<T extends string> {
  items: ReadonlyArray<DockItem<T>>;
  activeId: T;
  onSelect: (id: T) => void;
  dockId?: string;
  className?: string;
}

export function FloatingDock<T extends string>({
  items,
  activeId,
  onSelect,
  dockId = "main-dock",
  className = "",
}: FloatingDockProps<T>) {
  const iconRefs = useRef<Record<string, HTMLSpanElement | null>>({});
  const labelRefs = useRef<Record<string, HTMLSpanElement | null>>({});
  const prevActiveRef = useRef<T>(activeId);

  useEffect(() => {
    if (prevActiveRef.current === activeId || prefersReducedMotion()) {
      prevActiveRef.current = activeId;
      return;
    }
    prevActiveRef.current = activeId;

    const iconEl = iconRefs.current[activeId];
    const labelEl = labelRefs.current[activeId];

    const ctx = gsap.context(() => {
      if (iconEl) {
        gsap.fromTo(
          iconEl,
          { scale: 0.7, rotate: -10 },
          {
            scale: 1,
            rotate: 0,
            duration: 0.44,
            ease: "back.out(2.2)",
            clearProps: "transform",
          },
        );
      }
      if (labelEl) {
        gsap.fromTo(
          labelEl,
          { opacity: 0, x: -6 },
          {
            opacity: 1,
            x: 0,
            duration: 0.28,
            ease: "power2.out",
            clearProps: "transform,opacity",
          },
        );
      }
    });

    return () => ctx.revert();
  }, [activeId]);

  return (
    <nav
      aria-label="Primary navigation"
      className={`fixed bottom-4 left-1/2 z-40 max-w-[calc(100vw-24px)] -translate-x-1/2 sm:bottom-6 print:hidden ${className}`}
    >
      <div className="shadow-dock inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-[#1E1E1E]/95 p-1.5 backdrop-blur-md">
        {items.map((item) => {
          const isActive = item.id === activeId;
          const hasBadge =
            typeof item.badgeCount === "number" && item.badgeCount > 0;

          return (
            <motion.button
              key={item.id}
              type="button"
              layout
              onClick={() => onSelect(item.id)}
              aria-label={item.ariaLabel ?? item.label}
              aria-current={isActive ? "page" : undefined}
              whileTap={{ scale: 0.94 }}
              transition={{ type: "spring", stiffness: 520, damping: 32 }}
              className={`relative flex min-h-[46px] cursor-pointer items-center justify-center rounded-full text-[13px] font-semibold transition-colors ${
                isActive
                  ? "px-4 py-2 text-[#1E1E1E]"
                  : "w-[46px] px-0 py-2 text-white/75 hover:bg-white/[0.1] hover:text-white"
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId={`dock-pill-${dockId}`}
                  transition={{
                    type: "spring",
                    stiffness: 460,
                    damping: 32,
                    mass: 0.85,
                  }}
                  className="absolute inset-0 rounded-full bg-white shadow-[0_4px_14px_rgba(0,0,0,0.18)]"
                />
              )}

              {!isActive && (
                <span className="pointer-events-none absolute inset-0 rounded-full bg-white/[0.06]" />
              )}

              <span className="relative z-10 flex items-center gap-2">
                <span
                  ref={(el) => {
                    iconRefs.current[item.id] = el;
                  }}
                  className="flex shrink-0 items-center justify-center"
                >
                  {item.icon}
                </span>

                <AnimatePresence mode="popLayout" initial={false}>
                  {isActive && (
                    <span
                      ref={(el) => {
                        labelRefs.current[item.id] = el;
                      }}
                      className="whitespace-nowrap tracking-[-0.01em]"
                    >
                      {item.label}
                    </span>
                  )}
                </AnimatePresence>
              </span>

              {hasBadge && !isActive && (
                <span className="absolute right-0.5 top-0.5 z-20 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#F55905] px-1 text-[10px] font-bold leading-none text-white ring-2 ring-[#1E1E1E]">
                  {item.badgeCount! > 9 ? "9+" : item.badgeCount}
                </span>
              )}
              {hasBadge && isActive && (
                <span className="relative z-10 ml-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#F55905] px-1.5 text-[10px] font-bold leading-none text-white">
                  {item.badgeCount}
                </span>
              )}
            </motion.button>
          );
        })}
      </div>
    </nav>
  );
}
