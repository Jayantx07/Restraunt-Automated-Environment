"use client";

import { useEffect, useRef } from "react";
import { motion } from "framer-motion";
import {
  Coffee,
  Cookie,
  Flame,
  IceCreamBowl,
  LayoutGrid,
  Sparkles,
  Soup,
  UtensilsCrossed,
  Wheat,
} from "lucide-react";

export interface ArcCategoryItem {
  id: string;
  label: string;
}

interface CurvedCategoryArcProps {
  categories: ArcCategoryItem[];
  activeId: string;
  onSelect: (id: string) => void;
}

function renderCategoryGlyph(label: string, isActive: boolean) {
  const normalized = label.toLowerCase();
  const iconClass = `h-6 w-6 stroke-[1.8] transition-colors ${
    isActive ? "text-[#F55905]" : "text-[#1E1E1E]"
  }`;

  if (normalized === "all" || normalized.includes("सभी")) {
    return <LayoutGrid className={iconClass} />;
  }
  if (normalized.includes("signature") || normalized.includes("सिग्नेचर")) {
    return <Sparkles className={iconClass} />;
  }
  if (
    normalized.includes("starter") ||
    normalized.includes("tikka") ||
    normalized.includes("स्टार्टर्स")
  ) {
    return <Flame className={iconClass} />;
  }
  if (
    normalized.includes("chaat") ||
    normalized.includes("street") ||
    normalized.includes("snack") ||
    normalized.includes("चाट")
  ) {
    return <Cookie className={iconClass} />;
  }
  if (
    normalized.includes("main") ||
    normalized.includes("curry") ||
    normalized.includes("मुख्य")
  ) {
    return <Soup className={iconClass} />;
  }
  if (
    normalized.includes("bread") ||
    normalized.includes("rice") ||
    normalized.includes("naan") ||
    normalized.includes("रोटी")
  ) {
    return <Wheat className={iconClass} />;
  }
  if (
    normalized.includes("bev") ||
    normalized.includes("drink") ||
    normalized.includes("tea") ||
    normalized.includes("पेय")
  ) {
    return <Coffee className={iconClass} />;
  }
  if (
    normalized.includes("dessert") ||
    normalized.includes("sweet") ||
    normalized.includes("मिठाई")
  ) {
    return <IceCreamBowl className={iconClass} />;
  }

  return <UtensilsCrossed className={iconClass} />;
}

export function CurvedCategoryArc({
  categories,
  activeId,
  onSelect,
}: CurvedCategoryArcProps) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const activeIndex = Math.max(
    0,
    categories.findIndex((c) => c.id === activeId),
  );

  useEffect(() => {
    const activeBtn = itemRefs.current[activeId];
    if (activeBtn && typeof activeBtn.scrollIntoView === "function") {
      activeBtn.scrollIntoView({
        behavior: "smooth",
        inline: "center",
        block: "nearest",
      });
    }
  }, [activeId]);

  return (
    <div className="relative -mx-4 overflow-hidden pt-2 pb-1 sm:mx-0">
      {/* Curved parabolic white shelf matching Image 4 */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-[-15%] top-3 h-40 rounded-t-[100%] bg-gradient-to-b from-white/95 via-white/75 to-transparent shadow-[0_-10px_30px_rgba(30,30,30,0.03)]"
      />

      <div
        ref={scrollerRef}
        className="no-scrollbar relative z-10 flex items-start justify-start gap-3 overflow-x-auto px-6 pb-4 pt-2 sm:justify-center sm:gap-5"
      >
        {categories.map((cat, index) => {
          const isActive = cat.id === activeId;
          const dist = Math.abs(index - activeIndex);
          // Smooth parabolic curve: center apex sits at 0px, flanking steps descend along the arc
          const arcDrop = dist === 0 ? 0 : dist === 1 ? 10 : Math.min(26, 10 + (dist - 1) * 9);

          return (
            <motion.button
              key={cat.id}
              ref={(el) => {
                itemRefs.current[cat.id] = el;
              }}
              type="button"
              onClick={() => onSelect(cat.id)}
              animate={{
                y: arcDrop,
                scale: isActive ? 1.06 : dist === 1 ? 0.96 : 0.92,
              }}
              whileTap={{ scale: 0.93 }}
              transition={{ type: "spring", stiffness: 360, damping: 28 }}
              className="group flex shrink-0 cursor-pointer flex-col items-center gap-1.5 px-1 focus:outline-none"
            >
              <div
                className={`flex h-14 w-14 items-center justify-center rounded-full border transition-all duration-200 ${
                  isActive
                    ? "border-[#1E1E1E]/10 bg-white shadow-[0_12px_28px_rgba(30,30,30,0.1)]"
                    : "border-[#EFEFEF] bg-white/95 shadow-[0_6px_16px_rgba(30,30,30,0.04)] group-hover:border-[#DCDCDC]"
                }`}
              >
                {renderCategoryGlyph(cat.label, isActive)}
              </div>

              <span
                className={`max-w-[78px] truncate text-[12px] tracking-[-0.01em] transition-colors ${
                  isActive
                    ? "font-semibold text-[#1E1E1E]"
                    : "font-normal text-[#8C8C8C] group-hover:text-[#1E1E1E]"
                }`}
              >
                {cat.label}
              </span>

              <div className="relative h-2.5 w-9">
                {isActive && (
                  <motion.svg
                    layoutId="category-arc-smile"
                    viewBox="0 0 36 10"
                    className="h-2.5 w-9 text-[#1E1E1E]"
                    fill="none"
                    transition={{ type: "spring", stiffness: 450, damping: 32 }}
                  >
                    <path
                      d="M3 3C11 7.5 25 7.5 33 3"
                      stroke="currentColor"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                    />
                  </motion.svg>
                )}
              </div>
            </motion.button>
          );
        })}
      </div>
    </div>
  );
}
