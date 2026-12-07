"use client";

import { useState } from "react";
import { calculateLineTotalPaise, formatRupeesFromPaise } from "@/domain/money";
import type { Dictionary, Locale } from "@/i18n/types";
import type { AddonOptionDTO, MenuItemDTO } from "@/lib/guest-types";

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

  const dishName = locale === "hi" && dish.name_hi ? dish.name_hi : dish.name_en;
  const dishSubtitle =
    locale === "hi" && dish.subtitle_hi ? dish.subtitle_hi : dish.subtitle_en;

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
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white px-5 pb-6 pt-4 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-stone-300" />

        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex h-4 w-4 items-center justify-center rounded-sm border ${
                  dish.veg ? "border-emerald-700" : "border-rose-700"
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    dish.veg ? "bg-emerald-700" : "bg-rose-700"
                  }`}
                />
              </span>
              <h3 className="text-lg font-bold text-stone-900">{dishName}</h3>
            </div>
            {dishSubtitle && (
              <p className="mt-1 text-sm text-stone-600">{dishSubtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-10 min-w-10 rounded-full bg-stone-100 px-3 text-sm font-semibold text-stone-700"
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        {/* Half / Full Variants */}
        {dish.variants.length > 0 && (
          <div className="mt-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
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
                    className={`flex min-h-12 items-center justify-between rounded-xl border px-3 py-2 text-sm font-medium ${
                      active
                        ? "border-amber-700 bg-amber-50 text-amber-950"
                        : "border-stone-200 bg-white text-stone-700"
                    }`}
                  >
                    <span>{label}</span>
                    <span className="font-semibold">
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
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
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
                    className={`flex min-h-11 w-full items-center justify-between rounded-xl border px-3 py-2 text-sm ${
                      checked
                        ? "border-amber-700 bg-amber-50 text-amber-950"
                        : "border-stone-200 bg-white text-stone-700"
                    }`}
                  >
                    <span>{label}</span>
                    <span className="font-medium">
                      +{formatRupeesFromPaise(addon.price_paise)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Quick requests */}
        <div className="mt-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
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
                  className={`min-h-10 rounded-full border px-3.5 py-1.5 text-xs font-semibold ${
                    active
                      ? "border-amber-700 bg-amber-700 text-white"
                      : "border-stone-300 bg-stone-50 text-stone-700"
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
            className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-amber-700 focus:outline-none"
          />
        </div>

        {/* Optional first name (entered once) */}
        {!savedGuestName && (
          <div className="mt-3">
            <label className="block text-xs font-medium text-stone-600">
              {dict.yourNamePrompt}
            </label>
            <input
              type="text"
              value={guestName}
              onChange={(e) => setGuestName(e.target.value)}
              placeholder={dict.yourNamePlaceholder}
              maxLength={40}
              className="mt-1 min-h-11 w-full rounded-xl border border-stone-300 px-3 text-sm text-stone-900 focus:border-amber-700 focus:outline-none"
            />
          </div>
        )}

        {/* Quantity + Add button */}
        <div className="mt-5 flex items-center gap-3">
          <div className="flex items-center rounded-xl border border-stone-300 bg-stone-50">
            <button
              type="button"
              onClick={() => setQty((q) => Math.max(1, q - 1))}
              className="min-h-12 min-w-11 text-lg font-bold text-stone-700"
              aria-label="Decrease quantity"
            >
              −
            </button>
            <span className="min-w-8 text-center text-sm font-bold text-stone-900">
              {qty}
            </span>
            <button
              type="button"
              onClick={() => setQty((q) => Math.min(20, q + 1))}
              className="min-h-12 min-w-11 text-lg font-bold text-stone-700"
              aria-label="Increase quantity"
            >
              +
            </button>
          </div>

          <button
            type="button"
            disabled={!canEditCart || submitting}
            onClick={handleSubmit}
            className="min-h-12 flex-1 rounded-xl bg-amber-700 px-4 text-sm font-bold text-white shadow-xs disabled:bg-stone-300 disabled:text-stone-600"
          >
            {canEditCart
              ? `${dict.addButtonPrefix} - ${formatRupeesFromPaise(totalPaise)}`
              : dict.browsingLockedHint}
          </button>
        </div>
      </div>
    </div>
  );
}
