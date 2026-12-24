"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { Check, ChevronLeft, Heart, Info } from "lucide-react";
import { calculateLineTotalPaise, formatRupeesFromPaise } from "@/backend/domain/money";
import type { Dictionary, Locale } from "@/frontend/i18n/types";
import type { AddonOptionDTO, MenuItemDTO } from "@/frontend/lib/guest-types";
import { ArcQuantityControl } from "@/frontend/components/ui/ArcQuantityControl";
import { DietaryBadge } from "@/frontend/components/ui/DietaryBadge";
import { DishVisual } from "@/frontend/components/ui/DishVisual";
import { IconCircleButton } from "@/frontend/components/ui/IconCircleButton";
import { SplitActionPill } from "@/frontend/components/ui/SplitActionPill";
import { TwoToneHeading } from "@/frontend/components/ui/TwoToneHeading";

interface DishBottomSheetProps {
  dish: MenuItemDTO;
  addons: AddonOptionDTO[];
  locale: Locale;
  dict: Dictionary;
  savedGuestName: string;
  canEditCart: boolean;
  onClose: () => void;
  onAdd: (payload: {
    menuItemId: string;
    qty: number;
    variant: string | null;
    addonOptionIds: string[];
    quickRequests: string[];
    notes: string;
    guestName: string;
  }) => Promise<void>;
}

function splitTwoToneTitle(title: string): { first: string; rest: string } {
  const parts = title.trim().split(/\s+/);
  if (parts.length <= 1) {
    return { first: title, rest: "" };
  }
  const splitAt = Math.ceil(parts.length / 2);
  return {
    first: parts.slice(0, splitAt).join(" "),
    rest: parts.slice(splitAt).join(" "),
  };
}

export function DishBottomSheet({
  dish,
  addons,
  locale,
  dict,
  savedGuestName,
  canEditCart,
  onClose,
  onAdd,
}: DishBottomSheetProps) {
  const [selectedVariant, setSelectedVariant] = useState<string | null>(
    dish.variants.length > 0 ? (dish.variants[0]?.name_en ?? null) : null,
  );
  const [selectedAddons, setSelectedAddons] = useState<string[]>([]);
  const [quickRequests, setQuickRequests] = useState<string[]>([]);
  const [notes, setNotes] = useState("");
  const [guestName, setGuestName] = useState(savedGuestName);
  const [qty, setQty] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const [expandedDesc, setExpandedDesc] = useState(false);
  const [liked, setLiked] = useState(false);

  const dishName = locale === "hi" && dish.name_hi ? dish.name_hi : dish.name_en;
  const dishSubtitle =
    locale === "hi" && dish.subtitle_hi ? dish.subtitle_hi : dish.subtitle_en;
  const fullDesc = dish.description || dishSubtitle || "";
  const { first: titlePrimary, rest: titleSecondary } =
    splitTwoToneTitle(dishName);

  const applicableAddons = addons.filter(
    (a) => a.category_id === null || a.category_id === dish.category_id,
  );

  const activeVariantObj = dish.variants.find(
    (v) => v.name_en === selectedVariant,
  );
  const unitPricePaise = activeVariantObj
    ? activeVariantObj.price_paise
    : dish.price_paise;

  const addonsTotalPaise = applicableAddons
    .filter((a) => selectedAddons.includes(a.id))
    .reduce((sum, a) => sum + a.price_paise, 0);

  const totalPaise = calculateLineTotalPaise(
    unitPricePaise,
    addonsTotalPaise,
    qty,
  );

  const quickOptions = [
    { id: "Extra butter", label: dict.reqExtraButter },
    { id: "Less oil", label: dict.reqLessOil },
    { id: "No onion-garlic", label: dict.reqNoOnionGarlic },
  ];

  const spiceLabel =
    dish.spice_level === "mild"
      ? dict.spiceMild
      : dish.spice_level === "medium"
        ? dict.spiceMedium
        : dish.spice_level === "spicy"
          ? dict.spiceSpicy
          : null;

  function toggleAddon(id: string) {
    setSelectedAddons((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  function toggleQuickRequest(val: string) {
    setQuickRequests((prev) =>
      prev.includes(val) ? prev.filter((x) => x !== val) : [...prev, val],
    );
  }

  async function handleSubmit() {
    if (!canEditCart || submitting) return;
    setSubmitting(true);
    try {
      await onAdd({
        menuItemId: dish.id,
        qty,
        variant: selectedVariant,
        addonOptionIds: selectedAddons,
        quickRequests,
        notes: notes.trim(),
        guestName: guestName.trim(),
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#1E1E1E]/45 backdrop-blur-[2px] sm:items-center sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={dishName}
      onClick={onClose}
    >
      <motion.div
        initial={{ y: 48, opacity: 0, scale: 0.98 }}
        animate={{ y: 0, opacity: 1, scale: 1 }}
        exit={{ y: 48, opacity: 0, scale: 0.98 }}
        transition={{ type: "spring", stiffness: 380, damping: 32 }}
        className="flex max-h-[94vh] w-full max-w-md flex-col overflow-hidden rounded-t-[36px] bg-[#F7F7F7] shadow-[0_24px_70px_rgba(0,0,0,0.28)] sm:rounded-[36px]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar matching Image 2 */}
        <div className="flex items-center justify-between gap-2 px-5 pt-4 pb-2">
          <IconCircleButton
            onClick={onClose}
            aria-label="Close"
            variant="light"
            size="sm"
          >
            <ChevronLeft className="h-5 w-5" />
          </IconCircleButton>

          <TwoToneHeading
            as="h3"
            primary={titlePrimary}
            secondary={titleSecondary}
            size="sm"
            className="min-w-0 truncate text-center"
          />

          <IconCircleButton
            onClick={() => setShowInfo((s) => !s)}
            aria-label="Dish details"
            variant={showInfo ? "dark" : "light"}
            size="sm"
          >
            <Info className="h-4 w-4" />
          </IconCircleButton>
        </div>

        {/* Scrollable Inner Container */}
        <div className="no-scrollbar flex-1 overflow-y-auto">
          {/* Optional dietary/spice info pill drawer */}
          {showInfo && (
            <div className="mx-5 mt-1 flex flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-[#EBEBEB] bg-white px-3 py-2 text-[11px] font-semibold text-[#5A5A5A]">
              <DietaryBadge veg={dish.veg} size="xs" />
              <span>{dish.veg ? "Pure Veg" : "Non-Veg"}</span>
              {spiceLabel && <span>· {spiceLabel}</span>}
              {dish.serves && dish.serves > 1 && (
                <span>
                  · {dict.servesPrefix} {dish.serves}
                </span>
              )}
              {dish.tags.map((t) => (
                <span
                  key={t}
                  className="rounded-full bg-[#FFF2EA] px-2 py-0.5 text-[#F55905]"
                >
                  {t}
                </span>
              ))}
            </div>
          )}

          {/* Dish Showcase Image */}
          <div className="relative flex flex-col items-center justify-center px-6 pt-3 pb-1">
            <div className="flex h-40 w-40 items-center justify-center overflow-hidden rounded-full border-4 border-white bg-white shadow-[0_18px_42px_rgba(30,30,30,0.09)] sm:h-44 sm:w-44">
              <DishVisual
                name={dishName}
                photoUrl={dish.photo_url}
                veg={dish.veg}
                size="lg"
              />
            </div>
          </div>

          {/* Image 2 Curved Quantity & Price Control */}
          <ArcQuantityControl
            qty={qty}
            priceLabel={formatRupeesFromPaise(totalPaise)}
            onDecrement={() => setQty((q) => Math.max(1, q - 1))}
            onIncrement={() => setQty((q) => Math.min(20, q + 1))}
          />

          {/* Curved White Bottom Details Sheet */}
          <div className="shadow-sheet mt-2 rounded-t-[36px] bg-white px-5 pb-6 pt-4">
            <div className="mx-auto mb-3.5 h-1 w-10 rounded-full bg-[#E5E5E5]" />

            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <DietaryBadge veg={dish.veg} size="sm" />
                  <h4 className="truncate text-[18px] font-semibold tracking-[-0.02em] text-[#1E1E1E]">
                    {dishName}
                  </h4>
                </div>

                {fullDesc && (
                  <p className="mt-2 text-[13px] leading-relaxed text-[#7A7A7A]">
                    {expandedDesc || fullDesc.length <= 105
                      ? fullDesc
                      : `${fullDesc.slice(0, 102).trim()}... `}
                    {fullDesc.length > 105 && (
                      <button
                        type="button"
                        onClick={() => setExpandedDesc((e) => !e)}
                        className="font-semibold text-[#1E1E1E]"
                      >
                        {expandedDesc ? " Read Less" : "Read More"}
                      </button>
                    )}
                  </p>
                )}
              </div>

              <IconCircleButton
                onClick={() => setLiked((l) => !l)}
                aria-label="Favorite dish"
                variant="muted"
                size="sm"
              >
                <Heart
                  className={`h-4 w-4 transition-colors ${
                    liked ? "fill-[#F55905] text-[#F55905]" : "text-[#8C8C8C]"
                  }`}
                />
              </IconCircleButton>
            </div>

            {/* Half / Full Variants */}
            {dish.variants.length > 0 && (
              <div className="mt-5">
                <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#8C8C8C]">
                  {dict.chooseSize}
                </p>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {dish.variants.map((variant) => {
                    const active = selectedVariant === variant.name_en;
                    const label =
                      locale === "hi" && variant.name_hi
                        ? variant.name_hi
                        : variant.name_en;
                    return (
                      <button
                        key={variant.name_en}
                        type="button"
                        onClick={() => setSelectedVariant(variant.name_en)}
                        className={`flex min-h-11 cursor-pointer items-center justify-between rounded-2xl border px-3.5 py-2 text-[13px] font-semibold transition ${
                          active
                            ? "border-[#1E1E1E] bg-[#1E1E1E] text-white shadow-[0_6px_16px_rgba(30,30,30,0.14)]"
                            : "border-[#EBEBEB] bg-[#F7F7F7] text-[#1E1E1E] hover:border-[#D0D0D0]"
                        }`}
                      >
                        <span className="truncate">{label}</span>
                        <span className="tabular-nums ml-2 shrink-0">
                          {formatRupeesFromPaise(variant.price_paise)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Add-ons */}
            {applicableAddons.length > 0 && (
              <div className="mt-5">
                <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#8C8C8C]">
                  {dict.addonsLabel}
                </p>
                <div className="mt-2 space-y-2">
                  {applicableAddons.map((addon) => {
                    const checked = selectedAddons.includes(addon.id);
                    const label =
                      locale === "hi" && addon.name_hi
                        ? addon.name_hi
                        : addon.name_en;
                    return (
                      <button
                        key={addon.id}
                        type="button"
                        onClick={() => toggleAddon(addon.id)}
                        className={`flex min-h-11 w-full cursor-pointer items-center justify-between rounded-2xl border px-3.5 py-2 text-[13px] font-medium transition ${
                          checked
                            ? "border-[#F55905] bg-[#FFF2EA] text-[#1E1E1E]"
                            : "border-[#EBEBEB] bg-[#F7F7F7] text-[#1E1E1E] hover:bg-[#EFEFEF]"
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <span
                            className={`flex h-4 w-4 items-center justify-center rounded-full border ${
                              checked
                                ? "border-[#F55905] bg-[#F55905] text-white"
                                : "border-[#CCCCCC] bg-white"
                            }`}
                          >
                            {checked && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                          </span>
                          <span>{label}</span>
                        </span>
                        <span className="tabular-nums font-semibold text-[#1E1E1E]">
                          +{formatRupeesFromPaise(addon.price_paise)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Quick Requests */}
            <div className="mt-5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#8C8C8C]">
                {dict.quickRequestsLabel}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {quickOptions.map((opt) => {
                  const active = quickRequests.includes(opt.id);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => toggleQuickRequest(opt.id)}
                      className={`min-h-9 cursor-pointer rounded-full border px-3.5 py-1.5 text-[12px] font-semibold transition ${
                        active
                          ? "border-[#1E1E1E] bg-[#1E1E1E] text-white"
                          : "border-[#EBEBEB] bg-[#F7F7F7] text-[#5A5A5A] hover:border-[#D4D4D4] hover:text-[#1E1E1E]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Free-text note */}
            <div className="mt-4">
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={dict.notesPlaceholder}
                rows={2}
                maxLength={200}
                className="w-full rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-3.5 py-2.5 text-[13px] text-[#1E1E1E] placeholder:text-[#8C8C8C] focus:border-[#1E1E1E] focus:bg-white focus:outline-none"
              />
            </div>

            {/* Optional first name (entered once) */}
            {!savedGuestName && (
              <div className="mt-3">
                <label className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[#8C8C8C]">
                  {dict.yourNamePrompt}
                </label>
                <input
                  type="text"
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder={dict.yourNamePlaceholder}
                  maxLength={40}
                  className="mt-1.5 min-h-11 w-full rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-3.5 text-[13px] text-[#1E1E1E] placeholder:text-[#8C8C8C] focus:border-[#1E1E1E] focus:bg-white focus:outline-none"
                />
              </div>
            )}

            {/* Signature Split-Pill Add To Cart CTA matching Image 2 */}
            <div className="mt-5">
              <SplitActionPill
                label={
                  canEditCart
                    ? `${dict.addButtonPrefix} - ${formatRupeesFromPaise(totalPaise)}`
                    : dict.browsingLockedHint
                }
                disabled={!canEditCart || submitting}
                onClick={handleSubmit}
                rightIcon="basket"
              />
            </div>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}
