"use client";

import { useState, type ChangeEvent, type FormEvent } from "react";
import { X } from "lucide-react";
import type { AdminCategoryDTO, AdminMenuItemDTO } from "@/backend/lib/admin-types";
import type { DishVariant } from "@/frontend/lib/guest-types";
import { SplitActionPill } from "@/frontend/components/ui/SplitActionPill";

interface DishFormModalProps {
  dish: AdminMenuItemDTO | null;
  categories: AdminCategoryDTO[];
  onClose: () => void;
  onSaved: () => Promise<void>;
  onToast: (msg: string) => void;
}

export function DishFormModal({
  dish,
  categories,
  onClose,
  onSaved,
  onToast,
}: DishFormModalProps) {
  const [categoryId, setCategoryId] = useState(
    dish?.category_id ?? categories[0]?.id ?? "",
  );
  const [veg, setVeg] = useState(dish?.veg ?? true);
  const [nameEn, setNameEn] = useState(dish?.name_en ?? "");
  const [nameHi, setNameHi] = useState(dish?.name_hi ?? "");
  const [subtitleEn, setSubtitleEn] = useState(dish?.subtitle_en ?? "");
  const [subtitleHi, setSubtitleHi] = useState(dish?.subtitle_hi ?? "");
  const [description, setDescription] = useState(dish?.description ?? "");
  const [photoUrl, setPhotoUrl] = useState(dish?.photo_url ?? "");
  const [priceRupees, setPriceRupees] = useState(
    dish ? String(dish.price_paise / 100) : "",
  );
  const [tagsText, setTagsText] = useState((dish?.tags ?? []).join(", "));
  const [spiceLevel, setSpiceLevel] = useState<"" | "mild" | "medium" | "spicy">(
    dish?.spice_level ?? "",
  );
  const [serves, setServes] = useState(dish?.serves ? String(dish.serves) : "");
  const [prepTimeMinutes, setPrepTimeMinutes] = useState(
    String(dish?.prep_time_minutes ?? 10),
  );
  const [isSignature, setIsSignature] = useState(dish?.is_signature ?? false);
  const [sortOrder, setSortOrder] = useState(String(dish?.sort_order ?? 1));
  const [available, setAvailable] = useState(dish?.available ?? true);

  const [variants, setVariants] = useState<
    Array<{ name_en: string; name_hi: string; price_rupees: string }>
  >(
    (dish?.variants ?? []).map((v) => ({
      name_en: v.name_en,
      name_hi: v.name_hi ?? "",
      price_rupees: String(v.price_paise / 100),
    })),
  );

  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  async function handlePhotoUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/admin/upload", { method: "POST", body: fd });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        onToast(data.error ?? "Photo upload failed.");
        return;
      }
      setPhotoUrl(data.url);
      onToast("Photo uploaded.");
    } finally {
      setUploading(false);
    }
  }

  function addHalfFullPreset() {
    const base = Number(priceRupees) || 200;
    setVariants([
      { name_en: "Half", name_hi: "हाफ", price_rupees: String(base) },
      {
        name_en: "Full",
        name_hi: "फुल",
        price_rupees: String(Math.round(base * 1.6)),
      },
    ]);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const basePaise = Math.round(Number(priceRupees) * 100);
    if (!Number.isFinite(basePaise) || basePaise < 0) {
      onToast("Enter a valid price in ₹.");
      return;
    }

    const parsedVariants: DishVariant[] = variants
      .filter((v) => v.name_en.trim() && Number(v.price_rupees) >= 0)
      .map((v) => ({
        name_en: v.name_en.trim(),
        name_hi: v.name_hi.trim() || null,
        price_paise: Math.round(Number(v.price_rupees) * 100),
      }));

    const tags = tagsText
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 8);

    const parsedPrep = Math.round(Number(prepTimeMinutes));
    const safePrep =
      Number.isFinite(parsedPrep) && parsedPrep >= 1 && parsedPrep <= 180
        ? parsedPrep
        : 10;

    const payload = {
      categoryId,
      veg,
      nameEn: nameEn.trim(),
      nameHi: nameHi.trim() || null,
      subtitleEn: subtitleEn.trim() || null,
      subtitleHi: subtitleHi.trim() || null,
      description: description.trim() || null,
      photoUrl: photoUrl.trim() || null,
      pricePaise: basePaise,
      tags,
      spiceLevel: spiceLevel || null,
      serves: serves ? Number(serves) : null,
      prepTimeMinutes: safePrep,
      isSignature,
      variants: parsedVariants,
      available,
      sortOrder: Number(sortOrder) || 0,
    };

    setSaving(true);
    try {
      const url = dish
        ? `/api/admin/menu/items/${dish.id}`
        : "/api/admin/menu/items";
      const res = await fetch(url, {
        method: dish ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        onToast(data.error ?? "Could not save dish.");
        return;
      }
      onToast(dish ? "Dish updated." : "Dish added.");
      await onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#1E1E1E]/50 backdrop-blur-[2px] sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-[36px] bg-white p-5 shadow-xl sm:rounded-[36px]">
        <div className="flex items-center justify-between border-b border-[#F0F0F0] pb-3.5">
          <h3 className="text-[18px] font-semibold tracking-[-0.02em] text-[#1E1E1E]">
            {dish ? "Edit Dish" : "Add Dish"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-[#F3F3F3] text-[#1E1E1E]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.05em] text-[#8C8C8C]">
                Category
              </label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                required
                className="mt-1 min-h-11 w-full rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-3 text-[13px]"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name_en}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.05em] text-[#8C8C8C]">
                Dietary (Required)
              </label>
              <div className="mt-1 grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setVeg(true)}
                  className={`min-h-11 cursor-pointer rounded-2xl border text-xs font-bold ${
                    veg
                      ? "border-emerald-600 bg-emerald-50 text-emerald-700"
                      : "border-[#EBEBEB] bg-[#F7F7F7] text-[#8C8C8C]"
                  }`}
                >
                  ● Veg
                </button>
                <button
                  type="button"
                  onClick={() => setVeg(false)}
                  className={`min-h-11 cursor-pointer rounded-2xl border text-xs font-bold ${
                    !veg
                      ? "border-[#CF4409] bg-[#FFF2EA] text-[#CF4409]"
                      : "border-[#EBEBEB] bg-[#F7F7F7] text-[#8C8C8C]"
                  }`}
                >
                  ▲ Non-Veg
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.05em] text-[#8C8C8C]">
                Dish Name (English) *
              </label>
              <input
                type="text"
                required
                value={nameEn}
                onChange={(e) => setNameEn(e.target.value)}
                placeholder="e.g. Paneer Tikka"
                className="mt-1 min-h-11 w-full rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-3.5 text-[13px]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.05em] text-[#8C8C8C]">
                Hindi Name (Optional)
              </label>
              <input
                type="text"
                value={nameHi}
                onChange={(e) => setNameHi(e.target.value)}
                placeholder="e.g. पनीर टिक्का"
                className="mt-1 min-h-11 w-full rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-3.5 text-[13px]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.05em] text-[#8C8C8C]">
                Base Price (₹) *
              </label>
              <input
                type="number"
                step="0.01"
                min={0}
                required
                value={priceRupees}
                onChange={(e) => setPriceRupees(e.target.value)}
                placeholder="220"
                className="mt-1 min-h-11 w-full rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-3.5 text-[13px]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.05em] text-[#8C8C8C]">
                Prep Time (min) *
              </label>
              <input
                type="number"
                min={1}
                max={180}
                required
                value={prepTimeMinutes}
                onChange={(e) => setPrepTimeMinutes(e.target.value)}
                placeholder="10"
                className="mt-1 min-h-11 w-full rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-3.5 text-[13px]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.05em] text-[#8C8C8C]">
                Spice Level
              </label>
              <select
                value={spiceLevel}
                onChange={(e) =>
                  setSpiceLevel(
                    e.target.value as "" | "mild" | "medium" | "spicy",
                  )
                }
                className="mt-1 min-h-11 w-full rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-3 text-[13px]"
              >
                <option value="">None</option>
                <option value="mild">Mild</option>
                <option value="medium">Medium</option>
                <option value="spicy">Spicy</option>
              </select>
            </div>
          </div>

          <div className="rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] p-3.5">
            <div className="flex items-center justify-between">
              <p className="text-[12px] font-semibold text-[#1E1E1E]">
                Half / Full Prices (Optional)
              </p>
              <div className="flex gap-2">
                {variants.length === 0 && (
                  <button
                    type="button"
                    onClick={addHalfFullPreset}
                    className="cursor-pointer rounded-full bg-[#FFF2EA] px-3 py-1 text-[11px] font-semibold text-[#F55905]"
                  >
                    + Half / Full
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    setVariants((prev) => [
                      ...prev,
                      { name_en: "", name_hi: "", price_rupees: "" },
                    ])
                  }
                  className="cursor-pointer rounded-full border border-[#E5E5E5] bg-white px-3 py-1 text-[11px] font-semibold text-[#1E1E1E]"
                >
                  + Variant
                </button>
              </div>
            </div>

            {variants.length > 0 && (
              <div className="mt-2.5 space-y-2">
                {variants.map((v, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2">
                    <input
                      type="text"
                      value={v.name_en}
                      onChange={(e) =>
                        setVariants((prev) =>
                          prev.map((row, i) =>
                            i === idx
                              ? { ...row, name_en: e.target.value }
                              : row,
                          ),
                        )
                      }
                      placeholder="Half (4 pcs)"
                      className="col-span-5 min-h-9 rounded-xl border border-[#E5E5E5] bg-white px-2.5 text-xs"
                    />
                    <input
                      type="text"
                      value={v.name_hi}
                      onChange={(e) =>
                        setVariants((prev) =>
                          prev.map((row, i) =>
                            i === idx
                              ? { ...row, name_hi: e.target.value }
                              : row,
                          ),
                        )
                      }
                      placeholder="हाफ"
                      className="col-span-3 min-h-9 rounded-xl border border-[#E5E5E5] bg-white px-2.5 text-xs"
                    />
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      value={v.price_rupees}
                      onChange={(e) =>
                        setVariants((prev) =>
                          prev.map((row, i) =>
                            i === idx
                              ? { ...row, price_rupees: e.target.value }
                              : row,
                          ),
                        )
                      }
                      placeholder="₹"
                      className="col-span-3 min-h-9 rounded-xl border border-[#E5E5E5] bg-white px-2.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setVariants((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="col-span-1 text-xs font-bold text-rose-600"
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-[0.05em] text-[#8C8C8C]">
              Dish Photo
            </label>
            <div className="mt-1 flex items-center gap-3">
              {photoUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={photoUrl}
                  alt="Dish preview"
                  className="h-14 w-14 rounded-2xl border border-[#EBEBEB] object-cover"
                />
              )}
              <div className="flex-1 space-y-1.5">
                <input
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoUpload}
                  disabled={uploading}
                  className="block w-full text-xs text-[#5A5A5A] file:mr-2 file:rounded-full file:border-0 file:bg-[#F3F3F3] file:px-3 file:py-1.5 file:text-xs file:font-semibold"
                />
                <input
                  type="text"
                  value={photoUrl}
                  onChange={(e) => setPhotoUrl(e.target.value)}
                  placeholder="Or paste photo URL"
                  className="min-h-9 w-full rounded-xl border border-[#EBEBEB] bg-[#F7F7F7] px-3 text-xs"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.05em] text-[#8C8C8C]">
                Tags (comma separated)
              </label>
              <input
                type="text"
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                placeholder="Bestseller, Chef Special"
                className="mt-1 min-h-10 w-full rounded-xl border border-[#EBEBEB] bg-[#F7F7F7] px-3 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-[0.05em] text-[#8C8C8C]">
                  Serves
                </label>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={serves}
                  onChange={(e) => setServes(e.target.value)}
                  placeholder="2"
                  className="mt-1 min-h-10 w-full rounded-xl border border-[#EBEBEB] bg-[#F7F7F7] px-3 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-[0.05em] text-[#8C8C8C]">
                  Sort Order
                </label>
                <input
                  type="number"
                  min={0}
                  value={sortOrder}
                  onChange={(e) => setSortOrder(e.target.value)}
                  className="mt-1 min-h-10 w-full rounded-xl border border-[#EBEBEB] bg-[#F7F7F7] px-3 text-xs"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <input
              type="text"
              value={subtitleEn}
              onChange={(e) => setSubtitleEn(e.target.value)}
              placeholder="Short subtitle (English)"
              className="min-h-10 w-full rounded-xl border border-[#EBEBEB] bg-[#F7F7F7] px-3 text-xs"
            />
            <input
              type="text"
              value={subtitleHi}
              onChange={(e) => setSubtitleHi(e.target.value)}
              placeholder="Short subtitle (Hindi)"
              className="min-h-10 w-full rounded-xl border border-[#EBEBEB] bg-[#F7F7F7] px-3 text-xs"
            />
          </div>

          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Description (optional)"
            className="w-full rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] p-3 text-xs"
          />

          <div className="flex flex-wrap gap-4">
            <label className="flex items-center gap-2 text-[13px] font-medium text-[#1E1E1E]">
              <input
                type="checkbox"
                checked={isSignature}
                onChange={(e) => setIsSignature(e.target.checked)}
                className="h-4 w-4 rounded accent-[#F55905]"
              />
              Signature Dish (pinned first)
            </label>

            <label className="flex items-center gap-2 text-[13px] font-medium text-[#1E1E1E]">
              <input
                type="checkbox"
                checked={available}
                onChange={(e) => setAvailable(e.target.checked)}
                className="h-4 w-4 rounded accent-emerald-600"
              />
              In Stock (visible to guests)
            </label>
          </div>

          <SplitActionPill
            type="submit"
            disabled={saving || uploading}
            label={saving ? "Saving..." : dish ? "Save Dish Changes" : "Add Dish"}
            rightIcon="chevrons"
          />
        </form>
      </div>
    </div>
  );
}
