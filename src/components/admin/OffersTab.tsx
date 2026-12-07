"use client";

import { useState, type FormEvent } from "react";
import type {
  AdminCategoryDTO,
  AdminMenuItemDTO,
  AdminOfferDTO,
} from "@/lib/admin-types";

interface OffersTabProps {
  offers: AdminOfferDTO[];
  categories: AdminCategoryDTO[];
  menuItems: AdminMenuItemDTO[];
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}

function toLocalInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const FESTIVAL_TEMPLATES = [
  {
    id: "diwali",
    label: "Diwali Special",
    name: "Diwali Royal Feast Offer",
    bannerText:
      "Happy Diwali! Celebrate with festive savings at your table.",
    type: "percent_off_item_or_category" as const,
    percentOff: 15,
    days: 7,
  },
  {
    id: "holi",
    label: "Holi Celebration",
    name: "Holi Sweet & Thandai Treat",
    bannerText:
      "Happy Holi! Enjoy festive colours and complimentary treats.",
    type: "free_item_when_buy_x" as const,
    percentOff: 10,
    days: 5,
  },
  {
    id: "navratri",
    label: "Navratri Thali",
    name: "Navratri Festive Discount",
    bannerText: "Shubh Navratri! Special festive pricing on pure veg delights.",
    type: "percent_off_item_or_category" as const,
    percentOff: 10,
    days: 9,
  },
  {
    id: "weekend",
    label: "Weekend Feast",
    name: "Jaipur Weekend Family Offer",
    bannerText: "Weekend Special! Order together and save more.",
    type: "percent_off_item_or_category" as const,
    percentOff: 12,
    days: 3,
  },
];

export function OffersTab({
  offers,
  categories,
  menuItems,
  onRefresh,
  onToast,
}: OffersTabProps) {
  const now = new Date();
  const nextWeek = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

  const [name, setName] = useState("");
  const [bannerText, setBannerText] = useState("");
  const [type, setType] = useState<
    "free_item_when_buy_x" | "percent_off_item_or_category"
  >("percent_off_item_or_category");
  const [startAt, setStartAt] = useState(toLocalInputValue(now));
  const [endAt, setEndAt] = useState(toLocalInputValue(nextWeek));

  const [scopeKind, setScopeKind] = useState<"category" | "item">("category");
  const [selectedCategoryId, setSelectedCategoryId] = useState(
    categories[0]?.id ?? "",
  );
  const [selectedItemId, setSelectedItemId] = useState(menuItems[0]?.id ?? "");

  const [percentOff, setPercentOff] = useState("15");
  const [buyQty, setBuyQty] = useState("2");
  const [freeMenuItemId, setFreeMenuItemId] = useState(menuItems[0]?.id ?? "");
  const [freeQty, setFreeQty] = useState("1");

  const [busy, setBusy] = useState(false);

  function applyTemplate(tpl: (typeof FESTIVAL_TEMPLATES)[number]) {
    const start = new Date();
    const end = new Date(start.getTime() + tpl.days * 24 * 60 * 60 * 1000);
    setName(tpl.name);
    setBannerText(tpl.bannerText);
    setType(tpl.type);
    setStartAt(toLocalInputValue(start));
    setEndAt(toLocalInputValue(end));
    if (tpl.type === "percent_off_item_or_category") {
      setPercentOff(String(tpl.percentOff));
    }
    onToast(`Applied ${tpl.label} template.`);
  }

  async function handleCreateOffer(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const payload =
        type === "free_item_when_buy_x"
          ? {
              name: name.trim(),
              bannerText: bannerText.trim() || null,
              type,
              active: true,
              startAt: new Date(startAt).toISOString(),
              endAt: new Date(endAt).toISOString(),
              triggerMenuItemId: scopeKind === "item" ? selectedItemId : null,
              triggerCategoryId:
                scopeKind === "category" ? selectedCategoryId : null,
              buyQty: Number(buyQty),
              freeMenuItemId,
              freeQty: Number(freeQty),
            }
          : {
              name: name.trim(),
              bannerText: bannerText.trim() || null,
              type,
              active: true,
              startAt: new Date(startAt).toISOString(),
              endAt: new Date(endAt).toISOString(),
              targetMenuItemId: scopeKind === "item" ? selectedItemId : null,
              targetCategoryId:
                scopeKind === "category" ? selectedCategoryId : null,
              percentOff: Number(percentOff),
            };

      const res = await fetch("/api/admin/offers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        onToast(data.error ?? "Could not create offer.");
        return;
      }
      setName("");
      setBannerText("");
      onToast("Offer created.");
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleOffer(offer: AdminOfferDTO) {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/offers/${offer.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: !offer.active }),
      });
      if (!res.ok) {
        onToast("Could not update offer.");
        return;
      }
      onToast(offer.active ? "Offer disabled." : "Offer enabled.");
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteOffer(offerId: string) {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/offers/${offerId}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        onToast("Could not delete offer.");
        return;
      }
      onToast("Offer deleted.");
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Create Offer + Festival Templates */}
      <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
        <h2 className="text-sm font-bold uppercase tracking-wide text-stone-700">
          Create Offer
        </h2>

        <div className="mt-3">
          <p className="text-xs font-semibold text-stone-500">
            Festival Templates (1-tap pre-fill):
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {FESTIVAL_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => applyTemplate(tpl)}
                className="min-h-9 rounded-full border border-amber-300 bg-amber-50 px-3 text-xs font-semibold text-amber-900 hover:bg-amber-100"
              >
                {tpl.label}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleCreateOffer} className="mt-4 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-stone-600">
                Offer Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Diwali 15% Off Starters"
                className="mt-1 min-h-11 w-full rounded-xl border border-stone-300 px-3 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-600">
                Offer Type
              </label>
              <select
                value={type}
                onChange={(e) =>
                  setType(
                    e.target.value as
                      | "free_item_when_buy_x"
                      | "percent_off_item_or_category",
                  )
                }
                className="mt-1 min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm"
              >
                <option value="percent_off_item_or_category">
                  Percent Off (Dish or Category)
                </option>
                <option value="free_item_when_buy_x">
                  Free Item When You Buy X
                </option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-600">
              Banner Text (shown on guest menu)
            </label>
            <input
              type="text"
              value={bannerText}
              onChange={(e) => setBannerText(e.target.value)}
              placeholder="e.g. Happy Diwali! Enjoy 15% off Signature Starters."
              className="mt-1 min-h-11 w-full rounded-xl border border-stone-300 px-3 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-stone-600">
                Applies To
              </label>
              <select
                value={scopeKind}
                onChange={(e) =>
                  setScopeKind(e.target.value as "category" | "item")
                }
                className="mt-1 min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm"
              >
                <option value="category">A Category</option>
                <option value="item">A Specific Dish</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-600">
                {scopeKind === "category" ? "Choose Category" : "Choose Dish"}
              </label>
              {scopeKind === "category" ? (
                <select
                  value={selectedCategoryId}
                  onChange={(e) => setSelectedCategoryId(e.target.value)}
                  className="mt-1 min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name_en}
                    </option>
                  ))}
                </select>
              ) : (
                <select
                  value={selectedItemId}
                  onChange={(e) => setSelectedItemId(e.target.value)}
                  className="mt-1 min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm"
                >
                  {menuItems.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name_en}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {type === "percent_off_item_or_category" ? (
            <div className="max-w-xs">
              <label className="block text-xs font-semibold text-stone-600">
                Discount Percentage (%)
              </label>
              <input
                type="number"
                min={1}
                max={100}
                required
                value={percentOff}
                onChange={(e) => setPercentOff(e.target.value)}
                className="mt-1 min-h-11 w-full rounded-xl border border-stone-300 px-3 text-sm"
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-semibold text-stone-600">
                  Buy Quantity (X)
                </label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  required
                  value={buyQty}
                  onChange={(e) => setBuyQty(e.target.value)}
                  className="mt-1 min-h-11 w-full rounded-xl border border-stone-300 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-600">
                  Free Item
                </label>
                <select
                  value={freeMenuItemId}
                  onChange={(e) => setFreeMenuItemId(e.target.value)}
                  className="mt-1 min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3 text-sm"
                >
                  {menuItems.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name_en}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-600">
                  Free Quantity
                </label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  required
                  value={freeQty}
                  onChange={(e) => setFreeQty(e.target.value)}
                  className="mt-1 min-h-11 w-full rounded-xl border border-stone-300 px-3 text-sm"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-stone-600">
                Start Date &amp; Time
              </label>
              <input
                type="datetime-local"
                required
                value={startAt}
                onChange={(e) => setStartAt(e.target.value)}
                className="mt-1 min-h-11 w-full rounded-xl border border-stone-300 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-600">
                End Date &amp; Time
              </label>
              <input
                type="datetime-local"
                required
                value={endAt}
                onChange={(e) => setEndAt(e.target.value)}
                className="mt-1 min-h-11 w-full rounded-xl border border-stone-300 px-3 text-sm"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="min-h-11 w-full rounded-xl bg-amber-700 px-4 text-sm font-bold text-white hover:bg-amber-800 disabled:opacity-60 sm:w-auto"
          >
            Create Offer
          </button>
        </form>
      </section>

      {/* Offers List */}
      <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
        <h2 className="text-sm font-bold uppercase tracking-wide text-stone-700">
          All Offers ({offers.length})
        </h2>
        {offers.length === 0 ? (
          <p className="mt-3 text-sm text-stone-500">No offers created yet.</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {offers.map((offer) => (
              <li
                key={offer.id}
                className="rounded-2xl border border-stone-200 bg-stone-50/70 p-3.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="font-bold text-stone-900">{offer.name}</p>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          offer.active
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-stone-200 text-stone-600"
                        }`}
                      >
                        {offer.active ? "Enabled" : "Disabled"}
                      </span>
                    </div>
                    {offer.banner_text && (
                      <p className="mt-1 text-xs text-amber-900">
                        “{offer.banner_text}”
                      </p>
                    )}
                    <p className="mt-1 text-xs text-stone-500">
                      {new Date(offer.start_at).toLocaleDateString("en-IN")} –{" "}
                      {new Date(offer.end_at).toLocaleDateString("en-IN")} ·{" "}
                      {offer.type === "percent_off_item_or_category"
                        ? `${offer.percent_off}% off`
                        : `Buy ${offer.buy_qty} get ${offer.free_qty} free`}
                    </p>
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleToggleOffer(offer)}
                      className="min-h-9 rounded-xl border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-800"
                    >
                      {offer.active ? "Disable" : "Enable"}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDeleteOffer(offer.id)}
                      className="min-h-9 rounded-xl border border-red-200 bg-red-50 px-3 text-xs font-semibold text-red-700"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
