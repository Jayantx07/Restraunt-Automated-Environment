"use client";

import { useMemo, useState, type FormEvent } from "react";
import { formatRupeesFromPaise } from "@/domain/money";
import { DishFormModal } from "@/components/admin/DishFormModal";
import type {
  AdminAddonDTO,
  AdminCategoryDTO,
  AdminMenuItemDTO,
} from "@/lib/admin-types";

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

  // Quick 2-tap price edit state
  const [quickPriceId, setQuickPriceId] = useState<string | null>(null);
  const [quickPriceRupees, setQuickPriceRupees] = useState("");

  // Categories form
  const [catOpen, setCatOpen] = useState(false);
  const [catNameEn, setCatNameEn] = useState("");
  const [catNameHi, setCatNameHi] = useState("");

  // Add-ons form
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
          className="min-h-11 rounded-xl bg-amber-700 px-4 text-sm font-bold text-white hover:bg-amber-800"
        >
          + Add Dish
        </button>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setCatOpen((v) => !v)}
            className="min-h-11 rounded-xl border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-800"
          >
            Categories ({categories.length})
          </button>
          <button
            type="button"
            onClick={() => setAddonOpen((v) => !v)}
            className="min-h-11 rounded-xl border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-800"
          >
            Add-ons ({addons.length})
          </button>
        </div>
      </div>

      {/* Collapsible Categories Manager */}
      {catOpen && (
        <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
          <h3 className="text-sm font-bold text-stone-800">Categories</h3>
          <form
            onSubmit={handleAddCategory}
            className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3"
          >
            <input
              type="text"
              required
              value={catNameEn}
              onChange={(e) => setCatNameEn(e.target.value)}
              placeholder="Category name (English)"
              className="min-h-10 rounded-xl border border-stone-300 px-3 text-sm"
            />
            <input
              type="text"
              value={catNameHi}
              onChange={(e) => setCatNameHi(e.target.value)}
              placeholder="Hindi name (optional)"
              className="min-h-10 rounded-xl border border-stone-300 px-3 text-sm"
            />
            <button
              type="submit"
              className="min-h-10 rounded-xl bg-stone-900 px-3 text-xs font-bold text-white"
            >
              Add Category
            </button>
          </form>
          <ul className="mt-3 divide-y divide-stone-100">
            {categories.map((c) => (
              <li
                key={c.id}
                className="flex items-center justify-between py-2 text-sm"
              >
                <span>
                  <span className="font-semibold">{c.name_en}</span>
                  {c.name_hi && (
                    <span className="ml-2 text-xs text-stone-500">
                      {c.name_hi}
                    </span>
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => void handleDeleteCategory(c)}
                  className="text-xs font-semibold text-red-600"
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
        <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
          <h3 className="text-sm font-bold text-stone-800">Add-on Options</h3>
          <form
            onSubmit={handleAddAddon}
            className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-4"
          >
            <input
              type="text"
              required
              value={addonNameEn}
              onChange={(e) => setAddonNameEn(e.target.value)}
              placeholder="Add-on name (e.g. Extra Cheese)"
              className="min-h-10 rounded-xl border border-stone-300 px-3 text-sm"
            />
            <input
              type="text"
              value={addonNameHi}
              onChange={(e) => setAddonNameHi(e.target.value)}
              placeholder="Hindi name (optional)"
              className="min-h-10 rounded-xl border border-stone-300 px-3 text-sm"
            />
            <input
              type="number"
              step="0.01"
              min={0}
              required
              value={addonPriceRupees}
              onChange={(e) => setAddonPriceRupees(e.target.value)}
              placeholder="Price (₹)"
              className="min-h-10 rounded-xl border border-stone-300 px-3 text-sm"
            />
            <div className="flex gap-2">
              <select
                value={addonCatId}
                onChange={(e) => setAddonCatId(e.target.value)}
                className="min-h-10 flex-1 rounded-xl border border-stone-300 bg-white px-2 text-xs"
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
                className="min-h-10 rounded-xl bg-stone-900 px-3 text-xs font-bold text-white"
              >
                Add
              </button>
            </div>
          </form>
          <ul className="mt-3 divide-y divide-stone-100">
            {addons.map((a) => (
              <li
                key={a.id}
                className="flex items-center justify-between py-2 text-sm"
              >
                <div>
                  <span className="font-semibold">{a.name_en}</span>
                  <span className="ml-2 text-xs text-stone-500">
                    {formatRupeesFromPaise(a.price_paise)}
                  </span>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void handleToggleAddon(a)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                      a.active
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-stone-200 text-stone-600"
                    }`}
                  >
                    {a.active ? "Active" : "Off"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteAddon(a)}
                    className="text-xs font-semibold text-red-600"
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
      <div className="space-y-2.5">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search dishes by name or tag..."
          className="min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3.5 text-sm"
        />
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedCategoryId("all")}
            className={`min-h-9 shrink-0 rounded-full px-3 text-xs font-semibold ${
              selectedCategoryId === "all"
                ? "bg-stone-900 text-white"
                : "bg-white text-stone-700 border border-stone-200"
            }`}
          >
            All ({menuItems.length})
          </button>
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setSelectedCategoryId(c.id)}
              className={`min-h-9 shrink-0 rounded-full px-3 text-xs font-semibold ${
                selectedCategoryId === c.id
                  ? "bg-stone-900 text-white"
                  : "bg-white text-stone-700 border border-stone-200"
              }`}
            >
              {c.name_en}
            </button>
          ))}
        </div>
      </div>

      {/* Dish Cards */}
      <div className="space-y-3">
        {filteredItems.map((item) => {
          const isQuickEditing = quickPriceId === item.id;
          const isBusy = busyId === item.id;

          return (
            <div
              key={item.id}
              className={`rounded-2xl border bg-white p-3.5 shadow-xs transition ${
                item.available
                  ? "border-stone-200"
                  : "border-red-200 bg-red-50/40"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex h-4 w-4 items-center justify-center rounded-xs border text-[9px] font-bold ${
                        item.veg
                          ? "border-emerald-700 text-emerald-700"
                          : "border-red-700 text-red-700"
                      }`}
                    >
                      {item.veg ? "●" : "▲"}
                    </span>
                    <h3 className="font-bold text-stone-900">{item.name_en}</h3>
                    {item.is_signature && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                        ★ Signature
                      </span>
                    )}
                  </div>

                  {item.name_hi && (
                    <p className="text-xs text-stone-500">{item.name_hi}</p>
                  )}
                  <p className="mt-0.5 text-xs text-stone-500">
                    {categoryNameById.get(item.category_id) ?? "Uncategorized"}
                    {item.spice_level ? ` · ${item.spice_level}` : ""}
                    {item.variants.length > 0
                      ? ` · ${item.variants.length} variants`
                      : ""}
                  </p>
                </div>

                {/* 1-tap Out-of-Stock Toggle */}
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleToggleStock(item)}
                  className={`min-h-10 shrink-0 rounded-xl px-3 text-xs font-bold transition ${
                    item.available
                      ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-200"
                      : "bg-red-600 text-white hover:bg-red-700"
                  }`}
                >
                  {item.available ? "In Stock" : "Out of Stock"}
                </button>
              </div>

              {/* Price & Quick Actions Row */}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setQuickPriceId(isQuickEditing ? null : item.id);
                    setQuickPriceRupees(String(item.price_paise / 100));
                  }}
                  className="min-h-9 rounded-xl border border-amber-300 bg-amber-50 px-3 text-sm font-bold text-amber-950"
                >
                  {formatRupeesFromPaise(item.price_paise)} ✎
                </button>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleToggleSignature(item)}
                    className={`min-h-9 rounded-lg border px-2.5 text-xs font-semibold ${
                      item.is_signature
                        ? "border-amber-300 bg-amber-50 text-amber-900"
                        : "border-stone-200 bg-white text-stone-600"
                    }`}
                    title="Toggle signature dish"
                  >
                    ★
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleShiftSort(item, -1)}
                    className="min-h-9 rounded-lg border border-stone-200 bg-white px-2.5 text-xs font-semibold text-stone-700"
                    title="Move up"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleShiftSort(item, 1)}
                    className="min-h-9 rounded-lg border border-stone-200 bg-white px-2.5 text-xs font-semibold text-stone-700"
                    title="Move down"
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingDish(item)}
                    className="min-h-9 rounded-lg border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-800"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleDeleteDish(item)}
                    className="min-h-9 rounded-lg border border-red-200 bg-red-50 px-2.5 text-xs font-semibold text-red-700"
                  >
                    Delete
                  </button>
                </div>
              </div>

              {/* 2-tap Inline Quick Price Editor */}
              {isQuickEditing && (
                <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-amber-50/70 p-2.5">
                  <span className="text-xs font-bold text-stone-700">₹</span>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={quickPriceRupees}
                    onChange={(e) => setQuickPriceRupees(e.target.value)}
                    className="min-h-10 w-24 rounded-xl border border-stone-300 bg-white px-2.5 text-sm font-bold"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setQuickPriceRupees(
                        String(Math.max(0, Number(quickPriceRupees || 0) - 10)),
                      )
                    }
                    className="min-h-10 rounded-xl border border-stone-300 bg-white px-2.5 text-xs font-bold"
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
                    className="min-h-10 rounded-xl border border-stone-300 bg-white px-2.5 text-xs font-bold"
                  >
                    +₹10
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleSaveQuickPrice(item)}
                    className="min-h-10 rounded-xl bg-amber-700 px-3.5 text-xs font-bold text-white"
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
