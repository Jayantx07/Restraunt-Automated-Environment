"use client";

import { useEffect, useRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronLeft, Clock, Plus, Search, X } from "lucide-react";
import { formatRupeesFromPaise } from "@/backend/domain/money";
import type { Dictionary, Locale } from "@/frontend/i18n/types";
import type { MenuItemDTO } from "@/frontend/lib/guest-types";
import { DietaryBadge } from "@/frontend/components/ui/DietaryBadge";
import { DishVisual } from "@/frontend/components/ui/DishVisual";
import { IconCircleButton } from "@/frontend/components/ui/IconCircleButton";

interface SearchOverlayProps {
  open: boolean;
  query: string;
  onQueryChange: (q: string) => void;
  recentSearches: string[];
  onSelectRecent: (term: string) => void;
  onCommitSearch: (term: string) => void;
  results: MenuItemDTO[];
  locale: Locale;
  dict: Dictionary;
  onSelectDish: (dish: MenuItemDTO) => void;
  onClose: () => void;
}

export function SearchOverlay({
  open,
  query,
  onQueryChange,
  recentSearches,
  onSelectRecent,
  onCommitSearch,
  results,
  locale,
  dict,
  onSelectDish,
  onClose,
}: SearchOverlayProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => {
      inputRef.current?.focus();
    }, 120);
    return () => clearTimeout(timer);
  }, [open]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex flex-col items-center bg-[#1E1E1E]/20 backdrop-blur-[3px]"
          role="dialog"
          aria-modal="true"
          aria-label="Search dishes"
        >
          <motion.div
            initial={{ y: -28, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -24, opacity: 0 }}
            transition={{ type: "spring", stiffness: 420, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-b-[32px] bg-white px-4 pb-6 pt-4 shadow-[0_24px_60px_rgba(30,30,30,0.14)] sm:mt-4 sm:rounded-[32px] sm:px-6"
          >
            {/* Top Search Bar matching Image 1 */}
            <div className="flex items-center gap-2.5">
              <IconCircleButton
                onClick={onClose}
                aria-label="Close search"
                variant="muted"
                size="sm"
              >
                <ChevronLeft className="h-5 w-5" />
              </IconCircleButton>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (query.trim()) onCommitSearch(query.trim());
                }}
                className="relative flex flex-1 items-center"
              >
                <Search className="pointer-events-none absolute left-4 h-4 w-4 text-[#8C8C8C]" />
                <input
                  ref={inputRef}
                  type="search"
                  value={query}
                  onChange={(e) => onQueryChange(e.target.value)}
                  placeholder={dict.searchDishesPlaceholder}
                  className="h-11 w-full rounded-full border border-[#EBEBEB] bg-[#F7F7F7] pl-10 pr-10 text-[14px] text-[#1E1E1E] placeholder:text-[#8C8C8C] focus:border-[#1E1E1E] focus:bg-white focus:outline-none"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => onQueryChange("")}
                    aria-label="Clear search"
                    className="absolute right-3 flex h-6 w-6 items-center justify-center rounded-full bg-[#E5E5E5] text-[#1E1E1E]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </form>
            </div>

            {/* Recent Searches Chips matching Image 1 */}
            {recentSearches.length > 0 && !query.trim() && (
              <div className="mt-5">
                <p className="text-[12px] font-semibold tracking-[-0.01em] text-[#1E1E1E]">
                  {dict.recentSearchesLabel}
                </p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {recentSearches.map((term) => (
                    <button
                      key={term}
                      type="button"
                      onClick={() => onSelectRecent(term)}
                      className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border border-[#ECECEC] bg-white px-3.5 py-1.5 text-[12px] font-medium text-[#1E1E1E] shadow-[0_2px_10px_rgba(30,30,30,0.03)] transition hover:border-[#1E1E1E]/30 hover:bg-[#F7F7F7]"
                    >
                      <Clock className="h-3.5 w-3.5 text-[#8C8C8C]" />
                      <span>{term}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Instant Search Results */}
            {query.trim().length > 0 && (
              <div className="mt-4 max-h-[55vh] space-y-2 overflow-y-auto pr-1">
                {results.length === 0 ? (
                  <p className="py-6 text-center text-[13px] text-[#8C8C8C]">
                    {locale === "hi"
                      ? `"${query}" से मिलता कोई व्यंजन नहीं मिला`
                      : `No dishes found matching "${query}"`}
                  </p>
                ) : (
                  results.slice(0, 10).map((dish) => {
                    const name =
                      locale === "hi" && dish.name_hi
                        ? dish.name_hi
                        : dish.name_en;
                    const subtitle =
                      locale === "hi" && dish.subtitle_hi
                        ? dish.subtitle_hi
                        : dish.subtitle_en;

                    return (
                      <div
                        key={dish.id}
                        onClick={() => {
                          onCommitSearch(name);
                          onSelectDish(dish);
                          onClose();
                        }}
                        className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-[#F0F0F0] bg-[#FAFAFA] p-2.5 transition hover:border-[#E0E0E0] hover:bg-white"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="h-12 w-12 shrink-0 overflow-hidden rounded-full border border-[#EBEBEB] bg-white">
                            <DishVisual
                              name={name}
                              photoUrl={dish.photo_url}
                              veg={dish.veg}
                              size="sm"
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <DietaryBadge veg={dish.veg} size="xs" />
                              <p className="truncate text-[14px] font-semibold text-[#1E1E1E]">
                                {name}
                              </p>
                            </div>
                            {subtitle && (
                              <p className="truncate text-[12px] text-[#8C8C8C]">
                                {subtitle}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <span className="tabular-nums text-[13px] font-semibold text-[#1E1E1E]">
                            {formatRupeesFromPaise(dish.price_paise)}
                          </span>
                          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#1E1E1E] text-white">
                            <Plus className="h-4 w-4" />
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {/* Quick Dish Hints when query empty */}
            {!query.trim() && results.length > 0 && (
              <div className="mt-5">
                <p className="text-[12px] font-semibold tracking-[-0.01em] text-[#8C8C8C]">
                  {dict.signatureTag}
                </p>
                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {results
                    .filter((d) => d.is_signature)
                    .slice(0, 4)
                    .map((dish) => {
                      const name =
                        locale === "hi" && dish.name_hi
                          ? dish.name_hi
                          : dish.name_en;
                      return (
                        <button
                          key={dish.id}
                          type="button"
                          onClick={() => {
                            onSelectDish(dish);
                            onClose();
                          }}
                          className="flex items-center justify-between gap-2 rounded-2xl border border-[#F0F0F0] bg-[#FAFAFA] px-3 py-2 text-left transition hover:bg-[#F3F3F3]"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <DietaryBadge veg={dish.veg} size="xs" />
                            <span className="truncate text-[13px] font-medium text-[#1E1E1E]">
                              {name}
                            </span>
                          </div>
                          <span className="tabular-nums shrink-0 text-[12px] font-semibold text-[#F55905]">
                            {formatRupeesFromPaise(dish.price_paise)}
                          </span>
                        </button>
                      );
                    })}
                </div>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
