"use client";

import { useMemo, useState, type FormEvent } from "react";
import { Search, Sparkles } from "lucide-react";
import { formatRupeesFromPaise } from "@/backend/domain/money";
import { DishFormModal } from "@/frontend/components/admin/DishFormModal";
import { DietaryBadge } from "@/frontend/components/ui/DietaryBadge";
import type {
  AdminAddonDTO,
  AdminCategoryDTO,
  AdminMenuItemDTO,
} from "@/backend/lib/admin-types";

interface MenuTabProps {
  categories: AdminCategoryDTO[];
  menuItems: AdminMenuItemDTO[];
  addons: AdminAddonDTO[];
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}

export function MenuTab({
  categories,
  menuItems,
  addons,
  onRefresh,
  onToast,
}: MenuTabProps) {
  const [search, setSearch] = useState("");
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>("all");
  const [editingDish, setEditingDish] = useState<AdminMenuItemDTO | null>(null);
  const [addingDish, setAddingDish] = useState(false);

  const [quickPriceId, setQuickPriceId] = useState<string | null>(null);
  const [quickPriceRupees, setQuickPriceRupees] = useState("");

  const [catOpen, setCatOpen] = useState(false);
  const [catNameEn, setCatNameEn] = useState("");
  const [catNameHi, setCatNameHi] = useState("");

  const [addonOpen, setAddonOpen] = useState(false);
  const [addonNameEn, setAddonNameEn] = useState("");
  const [addonNameHi, setAddonNameHi] = useState("");
  const [addonPriceRupees, setAddonPriceRupees] = useState("");
  const [addonCatId, setAddonCatId] = useState("");

  const [busyId, setBusyId] = useState<string | null>(null);

  const categoryNameById = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name_en])),
    [categories],
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return menuItems.filter((item) => {
      if (
        selectedCategoryId !== "all" &&
        item.category_id !== selectedCategoryId
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.name_en.toLowerCase().includes(q) ||
        (item.name_hi ?? "").toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [menuItems, search, selectedCategoryId]);

  async function handleToggleStock(item: AdminMenuItemDTO) {
    setBusyId(item.id);
    try {
      const res = await fetch(`/api/admin/menu/items/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ available: !item.available }),
      });
      if (!res.ok) {
        onToast("Could not update stock status.");
        return;
      }
      onToast(
        `${item.name_en} marked ${!item.available ? "In Stock" : "Out of Stock"}.`,
      );
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleSaveQuickPrice(item: AdminMenuItemDTO) {
    const paise = Math.round(Number(quickPriceRupees) * 100);
    if (!Number.isFinite(paise) || paise < 0) {
      onToast("Enter a valid price.");
      return;
    }
    setBusyId(item.id);
    try {
      const res = await fetch(`/api/admin/menu/items/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pricePaise: paise }),
      });
      if (!res.ok) {
        onToast("Could not update price.");
        return;
      }
      setQuickPriceId(null);
      onToast(`${item.name_en} price updated to ${formatRupeesFromPaise(paise)}.`);
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleSignature(item: AdminMenuItemDTO) {
    setBusyId(item.id);
    try {
      await fetch(`/api/admin/menu/items/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isSignature: !item.is_signature }),
      });
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleShiftSort(item: AdminMenuItemDTO, delta: number) {
    setBusyId(item.id);
    try {
      await fetch(`/api/admin/menu/items/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sortOrder: Math.max(0, item.sort_order + delta) }),
      });
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteDish(item: AdminMenuItemDTO) {
    if (!window.confirm(`Delete "${item.name_en}"?`)) return;
    setBusyId(item.id);
    try {
      const res = await fetch(`/api/admin/menu/items/${item.id}`, {
        method: "DELETE",
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        onToast(data.error ?? "Could not delete dish.");
        await onRefresh();
        return;
      }
      onToast(`${item.name_en} deleted.`);
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleAddCategory(e: FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/admin/menu/categories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        nameEn: catNameEn.trim(),
        nameHi: catNameHi.trim() || null,
        sortOrder: categories.length + 1,
        active: true,
      }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      onToast(data.error ?? "Could not add category.");
      return;
    }
    setCatNameEn("");
    setCatNameHi("");
    onToast("Category added.");
    await onRefresh();
  }

  async function handleDeleteCategory(cat: AdminCategoryDTO) {
    if (!window.confirm(`Delete category "${cat.name_en}"?`)) return;
    const res = await fetch(`/api/admin/menu/categories/${cat.id}`, {
      method: "DELETE",
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      onToast(data.error ?? "Could not delete category.");
      return;
    }
    onToast("Category deleted.");
    await onRefresh();
  }

  async function handleAddAddon(e: FormEvent) {
    e.preventDefault();
    const paise = Math.round(Number(addonPriceRupees) * 100);
    if (!Number.isFinite(paise) || paise < 0) {
      onToast("Enter a valid add-on price.");
      return;
    }
    const res = await fetch("/api/admin/menu/addons", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        categoryId: addonCatId || null,
        nameEn: addonNameEn.trim(),
        nameHi: addonNameHi.trim() || null,
        pricePaise: paise,
        active: true,
      }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      onToast(data.error ?? "Could not add add-on.");
      return;
    }
    setAddonNameEn("");
    setAddonNameHi("");
    setAddonPriceRupees("");
    onToast("Add-on created.");
    await onRefresh();
  }

  async function handleToggleAddon(addon: AdminAddonDTO) {
    await fetch(`/api/admin/menu/addons/${addon.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: !addon.active }),
    });
    await onRefresh();
  }

  async function handleDeleteAddon(addon: AdminAddonDTO) {
    await fetch(`/api/admin/menu/addons/${addon.id}`, { method: "DELETE" });
    onToast("Add-on deleted.");
    await onRefresh();
  }

  return (
    <div className="space-y-5">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setAddingDish(true)}
          className="min-h-11 cursor-pointer rounded-full bg-[#1E1E1E] px-5 text-[13px] font-semibold text-white shadow-[0_8px_20px_rgba(30,30,30,0.16)] transition hover:bg-[#F55905]"
        >
          + Add Dish
        </button>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setCatOpen((v) => !v)}
            className="min-h-11 cursor-pointer rounded-full border border-[#EBEBEB] bg-white px-4 text-[12px] font-semibold text-[#1E1E1E] shadow-2xs"
          >
            Categories ({categories.length})
          </button>
          <button
            type="button"
            onClick={() => setAddonOpen((v) => !v)}
            className="min-h-11 cursor-pointer rounded-full border border-[#EBEBEB] bg-white px-4 text-[12px] font-semibold text-[#1E1E1E] shadow-2xs"
          >
            Add-ons ({addons.length})
          </button>
        </div>
      </div>

      {/* Collapsible Categories Manager */}
      {catOpen && (
        <section className="shadow-card rounded-[28px] border border-[#EFEFEF] bg-white p-5">
          <h3 className="text-[13px] font-semibold uppercase tracking-[0.06em] text-[#8C8C8C]">
            Categories
          </h3>
          <form
            onSubmit={handleAddCategory}
            className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3"
          >
            <input
              type="text"
              required
              value={catNameEn}
              onChange={(e) => setCatNameEn(e.target.value)}
              placeholder="Category name (English)"
              className="min-h-11 rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-3.5 text-[13px] text-[#1E1E1E] focus:border-[#1E1E1E] focus:bg-white focus:outline-none"
            />
            <input
              type="text"
              value={catNameHi}
              onChange={(e) => setCatNameHi(e.target.value)}
              placeholder="Hindi name (optional)"
              className="min-h-11 rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-3.5 text-[13px] text-[#1E1E1E] focus:border-[#1E1E1E] focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              className="min-h-11 cursor-pointer rounded-full bg-[#1E1E1E] px-4 text-[12px] font-semibold text-white"
            >
              Add Category
            </button>
          </form>
          <ul className="mt-3 divide-y divide-[#F2F2F2]">
            {categories.map((c) => (
              <li
                key={c.id}
                className="flex items-center justify-between py-2.5 text-[13px]"
              >
                <span>
                  <span className="font-semibold text-[#1E1E1E]">
                    {c.name_en}
                  </span>
                  {c.name_hi && (
                    <span className="ml-2 text-[12px] text-[#8C8C8C]">
                      {c.name_hi}
                    </span>
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => void handleDeleteCategory(c)}
                  className="cursor-pointer rounded-full bg-rose-50 px-3 py-1 text-[11px] font-semibold text-rose-700"
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Collapsible Add-ons Manager */}
      {addonOpen && (
        <section className="shadow-card rounded-[28px] border border-[#EFEFEF] bg-white p-5">
          <h3 className="text-[13px] font-semibold uppercase tracking-[0.06em] text-[#8C8C8C]">
            Add-on Options
          </h3>
          <form
            onSubmit={handleAddAddon}
            className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-4"
          >
            <input
              type="text"
              required
              value={addonNameEn}
              onChange={(e) => setAddonNameEn(e.target.value)}
              placeholder="Add-on name (e.g. Extra Cheese)"
              className="min-h-11 rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-3.5 text-[13px]"
            />
            <input
              type="text"
              value={addonNameHi}
              onChange={(e) => setAddonNameHi(e.target.value)}
              placeholder="Hindi name (optional)"
              className="min-h-11 rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-3.5 text-[13px]"
            />
            <input
              type="number"
              step="0.01"
              min={0}
              required
              value={addonPriceRupees}
              onChange={(e) => setAddonPriceRupees(e.target.value)}
              placeholder="Price (₹)"
              className="min-h-11 rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-3.5 text-[13px]"
            />
            <div className="flex gap-2">
              <select
                value={addonCatId}
                onChange={(e) => setAddonCatId(e.target.value)}
                className="min-h-11 flex-1 rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-3 text-[12px]"
              >
                <option value="">All Categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name_en}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="min-h-11 cursor-pointer rounded-full bg-[#1E1E1E] px-4 text-[12px] font-semibold text-white"
              >
                Add
              </button>
            </div>
          </form>
          <ul className="mt-3 divide-y divide-[#F2F2F2]">
            {addons.map((a) => (
              <li
                key={a.id}
                className="flex items-center justify-between py-2.5 text-[13px]"
              >
                <div>
                  <span className="font-semibold text-[#1E1E1E]">
                    {a.name_en}
                  </span>
                  <span className="ml-2 text-[12px] text-[#8C8C8C]">
                    {formatRupeesFromPaise(a.price_paise)}
                  </span>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void handleToggleAddon(a)}
                    className={`cursor-pointer rounded-full px-3 py-1 text-[11px] font-semibold ${
                      a.active
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-[#F3F3F3] text-[#8C8C8C]"
                    }`}
                  >
                    {a.active ? "Active" : "Off"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteAddon(a)}
                    className="cursor-pointer rounded-full bg-rose-50 px-3 py-1 text-[11px] font-semibold text-rose-700"
                  >
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Search & Category Filter */}
      <div className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8C8C8C]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search dishes by name or tag..."
            className="min-h-12 w-full rounded-full border border-[#EBEBEB] bg-white pl-10 pr-4 text-[13px] text-[#1E1E1E] shadow-2xs focus:border-[#1E1E1E] focus:outline-none"
          />
        </div>
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedCategoryId("all")}
            className={`min-h-9 shrink-0 cursor-pointer rounded-full px-4 text-[12px] font-semibold transition ${
              selectedCategoryId === "all"
                ? "bg-[#1E1E1E] text-white"
                : "border border-[#EBEBEB] bg-white text-[#5A5A5A]"
            }`}
          >
            All ({menuItems.length})
          </button>
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setSelectedCategoryId(c.id)}
              className={`min-h-9 shrink-0 cursor-pointer rounded-full px-4 text-[12px] font-semibold transition ${
                selectedCategoryId === c.id
                  ? "bg-[#1E1E1E] text-white"
                  : "border border-[#EBEBEB] bg-white text-[#5A5A5A]"
              }`}
            >
              {c.name_en}
            </button>
          ))}
        </div>
      </div>

      {/* Dish Cards */}
      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
        {filteredItems.map((item) => {
          const isQuickEditing = quickPriceId === item.id;
          const isBusy = busyId === item.id;

          return (
            <div
              key={item.id}
              className={`shadow-card rounded-[26px] border bg-white p-4 transition ${
                item.available
                  ? "border-[#EFEFEF]"
                  : "border-rose-200 bg-rose-50/40"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <DietaryBadge veg={item.veg} size="xs" />
                    <h3 className="text-[15px] font-semibold text-[#1E1E1E]">
                      {item.name_en}
                    </h3>
                    {item.is_signature && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#FFF2EA] px-2.5 py-0.5 text-[10px] font-semibold text-[#F55905]">
                        <Sparkles className="h-2.5 w-2.5" />
                        Signature
                      </span>
                    )}
                  </div>

                  {item.name_hi && (
                    <p className="mt-0.5 text-[12px] text-[#8C8C8C]">
                      {item.name_hi}
                    </p>
                  )}
                  <p className="mt-0.5 text-[11px] text-[#8C8C8C]">
                    {categoryNameById.get(item.category_id) ?? "Uncategorized"}
                    {` · ${item.prep_time_minutes ?? 10} min prep`}
                    {item.spice_level ? ` · ${item.spice_level}` : ""}
                    {item.variants.length > 0
                      ? ` · ${item.variants.length} variants`
                      : ""}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleToggleStock(item)}
                  className={`min-h-9 shrink-0 cursor-pointer rounded-full px-3.5 text-[11px] font-bold transition ${
                    item.available
                      ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                      : "bg-rose-600 text-white hover:bg-rose-700"
                  }`}
                >
                  {item.available ? "In Stock" : "Out of Stock"}
                </button>
              </div>

              {/* Price & Quick Actions Row */}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#F2F2F2] pt-3">
                <button
                  type="button"
                  onClick={() => {
                    setQuickPriceId(isQuickEditing ? null : item.id);
                    setQuickPriceRupees(String(item.price_paise / 100));
                  }}
                  className="tabular-nums min-h-9 cursor-pointer rounded-full bg-[#FFF2EA] px-3.5 text-[13px] font-bold text-[#F55905]"
                >
                  {formatRupeesFromPaise(item.price_paise)} ✎
                </button>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleToggleSignature(item)}
                    className={`min-h-9 cursor-pointer rounded-full border px-3 text-[11px] font-semibold ${
                      item.is_signature
                        ? "border-[#F55905]/30 bg-[#FFF2EA] text-[#F55905]"
                        : "border-[#EBEBEB] bg-[#F7F7F7] text-[#8C8C8C]"
                    }`}
                    title="Toggle signature dish"
                  >
                    ★
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleShiftSort(item, -1)}
                    className="min-h-9 cursor-pointer rounded-full border border-[#EBEBEB] bg-[#F7F7F7] px-2.5 text-[11px] font-semibold text-[#1E1E1E]"
                    title="Move up"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleShiftSort(item, 1)}
                    className="min-h-9 cursor-pointer rounded-full border border-[#EBEBEB] bg-[#F7F7F7] px-2.5 text-[11px] font-semibold text-[#1E1E1E]"
                    title="Move down"
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingDish(item)}
                    className="min-h-9 cursor-pointer rounded-full border border-[#EBEBEB] bg-[#F7F7F7] px-3.5 text-[11px] font-semibold text-[#1E1E1E]"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleDeleteDish(item)}
                    className="min-h-9 cursor-pointer rounded-full border border-rose-200 bg-rose-50 px-3 text-[11px] font-semibold text-rose-700"
                  >
                    Delete
                  </button>
                </div>
              </div>

              {isQuickEditing && (
                <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl bg-[#F7F7F7] p-2.5">
                  <span className="pl-1 text-xs font-bold text-[#5A5A5A]">
                    ₹
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={quickPriceRupees}
                    onChange={(e) => setQuickPriceRupees(e.target.value)}
                    className="min-h-9 w-24 rounded-full border border-[#E5E5E5] bg-white px-3 text-sm font-bold text-[#1E1E1E]"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setQuickPriceRupees(
                        String(Math.max(0, Number(quickPriceRupees || 0) - 10)),
                      )
                    }
                    className="min-h-9 cursor-pointer rounded-full border border-[#E5E5E5] bg-white px-3 text-xs font-bold"
                  >
                    -₹10
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setQuickPriceRupees(
                        String(Number(quickPriceRupees || 0) + 10),
                      )
                    }
                    className="min-h-9 cursor-pointer rounded-full border border-[#E5E5E5] bg-white px-3 text-xs font-bold"
                  >
                    +₹10
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleSaveQuickPrice(item)}
                    className="min-h-9 cursor-pointer rounded-full bg-[#1E1E1E] px-4 text-xs font-bold text-white"
                  >
                    Save
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {(addingDish || editingDish) && (
        <DishFormModal
          dish={editingDish}
          categories={categories}
          onClose={() => {
            setAddingDish(false);
            setEditingDish(null);
          }}
          onSaved={onRefresh}
          onToast={onToast}
        />
      )}
    </div>
  );
}
