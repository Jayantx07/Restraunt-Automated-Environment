"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import { calculateLineTotalPaise, formatRupeesFromPaise } from "@/domain/money";
import {
  canGuestEditCart,
  canGuestRequestBill,
  canGuestSubmitOrder,
} from "@/domain/table-state";
import { getDictionary, type Locale } from "@/i18n";
import type { GuestTableBootstrap, MenuItemDTO } from "@/lib/guest-types";
import { OfflineBanner } from "@/components/OfflineBanner";
import { DishBottomSheet } from "@/components/guest/DishBottomSheet";

const LazyWaitingExperience = dynamic(
  () =>
    import("@/components/guest/WaitingExperience").then(
      (mod) => mod.WaitingExperience,
    ),
  {
    ssr: false,
    loading: () => (
      <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-amber-100 text-2xl">
          🍲
        </div>
      </div>
    ),
  },
);

type GuestTab = "welcome" | "menu" | "cart" | "status" | "bill";

interface GuestAppProps {
  initialData: GuestTableBootstrap;
  restaurantSlug: string;
  tableToken: string;
  devWaiterControlsEnabled: boolean;
}

export function GuestApp({
  initialData,
  restaurantSlug,
  tableToken,
  devWaiterControlsEnabled,
}: GuestAppProps) {
  const [data, setData] = useState<GuestTableBootstrap>(initialData);
  const [locale, setLocale] = useState<Locale>("en");
  const [vegOnly, setVegOnly] = useState(false);
  const [activeTab, setActiveTab] = useState<GuestTab>(
    initialData.session.state === "scanned" ? "welcome" : "menu",
  );
  const [activeCategoryId, setActiveCategoryId] = useState<string>(
    initialData.categories[0]?.id ?? "",
  );
  const [selectedDish, setSelectedDish] = useState<MenuItemDTO | null>(null);
  const [savedGuestName, setSavedGuestName] = useState(() => {
    if (typeof window === "undefined") return "";
    try {
      return window.localStorage.getItem("smart_dining_guest_name") ?? "";
    } catch {
      return "";
    }
  });
  const [toast, setToast] = useState<string | null>(null);
  const [waiterComing, setWaiterComing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [stars, setStars] = useState(0);
  const [ratingComment, setRatingComment] = useState("");
  const [ratingSubmitted, setRatingSubmitted] = useState(initialData.hasRated);
  const [devOpen, setDevOpen] = useState(false);
  const [tablePin, setTablePin] = useState("");

  const dict = getDictionary(locale);
  const baseApi = `/api/guest/${encodeURIComponent(restaurantSlug)}/${encodeURIComponent(tableToken)}`;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((curr) => (curr === msg ? null : curr)), 3500);
  }, []);

  const refreshState = useCallback(async () => {
    const res = await fetch(`${baseApi}/state`, { cache: "no-store" });
    if (res.ok) {
      const next = (await res.json()) as GuestTableBootstrap;
      setData(next);
      if (next.hasRated) setRatingSubmitted(true);
    }
  }, [baseApi]);

  // Private session-scoped live updates via signed guest SSE stream
  useEffect(() => {
    const token = data.realtimeToken;
    let source: EventSource | null = null;

    if (token && typeof EventSource !== "undefined") {
      source = new EventSource(
        `${baseApi}/events?token=${encodeURIComponent(token)}`,
      );
      source.addEventListener("refresh", () => {
        void refreshState();
      });
    }

    const onFocusOrVisible = () => {
      if (document.visibilityState === "visible") {
        void refreshState();
      }
    };
    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);
    const pollTimer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void refreshState();
      }
    }, 4000);

    return () => {
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
      window.clearInterval(pollTimer);
      source?.close();
    };
  }, [baseApi, data.realtimeToken, data.session.id, refreshState]);

  const tableState = data.session.state;
  const canEdit = canGuestEditCart(tableState);
  const canSubmit = canGuestSubmitOrder(tableState);
  const canRequestBill = canGuestRequestBill(tableState);

  const draftRound = useMemo(
    () => data.rounds.find((r) => r.status === "draft") ?? null,
    [data.rounds],
  );
  const draftCount = useMemo(
    () => (draftRound?.items ?? []).reduce((sum, i) => sum + i.qty, 0),
    [draftRound],
  );

  const filteredMenuItems = useMemo(() => {
    return data.menuItems.filter((item) => (!vegOnly ? true : item.veg));
  }, [data.menuItems, vegOnly]);

  const signatureDishes = useMemo(
    () => filteredMenuItems.filter((item) => item.is_signature),
    [filteredMenuItems],
  );

  async function handleCallWaiter(fromWelcome = false) {
    setBusy(true);
    try {
      const res = await fetch(`${baseApi}/call-waiter`, { method: "POST" });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        showToast(body.error ?? "Could not notify waiter.");
        return;
      }
      if (fromWelcome) {
        setWaiterComing(true);
      }
      showToast(dict.waiterCalledToast);
    } finally {
      setBusy(false);
    }
  }

  async function handleAddCartItem(payload: {
    menuItemId: string;
    qty: number;
    variant: string | null;
    addonOptionIds: string[];
    quickRequests: string[];
    notes: string;
    guestName: string;
  }) {
    if (payload.guestName) {
      setSavedGuestName(payload.guestName);
      try {
        window.localStorage.setItem(
          "smart_dining_guest_name",
          payload.guestName,
        );
      } catch {
        // Ignore storage errors
      }
    }

    const res = await fetch(`${baseApi}/cart`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) {
      showToast(body.error ?? "Could not add item.");
      return;
    }
    await refreshState();
  }

  async function handleUpdateQty(itemId: string, qty: number) {
    setBusy(true);
    try {
      const res = await fetch(`${baseApi}/cart/${itemId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ qty }),
      });
      if (res.ok) {
        await refreshState();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleSendOrder() {
    setBusy(true);
    try {
      const res = await fetch(`${baseApi}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          data.settings.require_table_pin ? { tablePin: tablePin.trim() } : {},
        ),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        showToast(body.error ?? "Could not send order.");
        return;
      }
      setTablePin("");
      await refreshState();
      setActiveTab("status");
    } finally {
      setBusy(false);
    }
  }

  async function handleRequestBill() {
    setBusy(true);
    try {
      const res = await fetch(`${baseApi}/request-bill`, { method: "POST" });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        showToast(body.error ?? "Could not request bill.");
        return;
      }
      await refreshState();
      setActiveTab("bill");
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmitRating() {
    if (stars < 1 || stars > 5) return;
    setBusy(true);
    try {
      const res = await fetch(`${baseApi}/rating`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          stars,
          comment: ratingComment.trim() || null,
        }),
      });
      if (res.ok) {
        setRatingSubmitted(true);
        showToast(dict.thankYouRating);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleCancelOrder() {
    setBusy(true);
    try {
      const res = await fetch(`${baseApi}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        showToast(body.error ?? "Could not cancel order.");
        return;
      }
      await refreshState();
      showToast(dict.orderCancelledTitle);
    } finally {
      setBusy(false);
    }
  }

  async function handleDevWaiterAction(
    action:
      | "seat_confirm"
      | "confirm_order"
      | "mark_served"
      | "mark_paid"
      | "clear_table",
  ) {
    setBusy(true);
    try {
      const res = await fetch("/api/dev/waiter-action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurantSlug, tableToken, action }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        showToast(body.error ?? "Action failed.");
        return;
      }
      await refreshState();
    } finally {
      setBusy(false);
    }
  }

  // Ending screen after table is paid
  if (tableState === "paid") {
    return (
      <div className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-between bg-stone-50 px-5 py-8 text-stone-900">
        <div className="space-y-6">
          <OfflineBanner variant="guest" />
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">
                {data.table.label}
              </p>
              <h1 className="text-xl font-bold">{data.restaurant.name}</h1>
            </div>
            <button
              type="button"
              onClick={() => setLocale((l) => (l === "en" ? "hi" : "en"))}
              className="min-h-10 rounded-full border border-stone-300 bg-white px-3.5 text-xs font-semibold"
            >
              {dict.languageLabel}
            </button>
          </div>

          <section className="rounded-3xl border border-stone-200 bg-white p-6 text-center shadow-xs">
            <h2 className="text-xl font-bold text-stone-900">
              {dict.rateExperience}
            </h2>
            <p className="mt-1 text-sm text-stone-600">{dict.rateSubtitle}</p>

            <div className="mt-5 flex justify-center gap-2">
              {[1, 2, 3, 4, 5].map((value) => (
                <button
                  key={value}
                  type="button"
                  disabled={ratingSubmitted}
                  onClick={() => setStars(value)}
                  className={`min-h-12 min-w-12 rounded-2xl border text-2xl transition ${
                    stars >= value
                      ? "border-amber-500 bg-amber-50 text-amber-500"
                      : "border-stone-200 bg-stone-50 text-stone-300"
                  }`}
                  aria-label={`${value} stars`}
                >
                  ★
                </button>
              ))}
            </div>

            {!ratingSubmitted ? (
              <div className="mt-4 space-y-3">
                <textarea
                  value={ratingComment}
                  onChange={(e) => setRatingComment(e.target.value)}
                  placeholder={dict.notesPlaceholder}
                  rows={2}
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                />
                <button
                  type="button"
                  disabled={stars === 0 || busy}
                  onClick={handleSubmitRating}
                  className="min-h-12 w-full rounded-xl bg-amber-700 text-sm font-bold text-white disabled:bg-stone-300"
                >
                  {dict.submitRating}
                </button>
              </div>
            ) : (
              <p className="mt-4 rounded-xl bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800">
                {dict.thankYouRating}
              </p>
            )}

            {/* Hard Rule 6: Same Google review link shown to everyone, never tied to rewards */}
            {data.settings.google_review_url && (
              <a
                href={data.settings.google_review_url}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-5 flex min-h-12 w-full items-center justify-center rounded-xl border border-stone-300 bg-stone-50 text-sm font-semibold text-stone-800"
              >
                {dict.googleReviewCta} ↗
              </a>
            )}
          </section>
        </div>

        <button
          type="button"
          onClick={() => handleCallWaiter(false)}
          className="mt-6 min-h-11 w-full rounded-xl border border-stone-300 bg-white text-sm font-semibold text-stone-700"
        >
          {dict.callWaiter}
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-md flex-col bg-stone-50 pb-24 text-stone-900">
      <OfflineBanner variant="guest" />
      {/* Persistent Top Header with Veg Toggle, Language Switch, and Call Waiter */}
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white/95 px-4 py-3 backdrop-blur-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
              {data.table.label}
            </p>
            <h1 className="truncate text-base font-bold text-stone-900">
              {data.restaurant.name}
            </h1>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setVegOnly((v) => !v)}
              className={`min-h-9 rounded-full border px-2.5 text-xs font-semibold ${
                vegOnly
                  ? "border-emerald-700 bg-emerald-50 text-emerald-800"
                  : "border-stone-300 bg-white text-stone-700"
              }`}
            >
              ● {dict.vegOnly}
            </button>

            <button
              type="button"
              onClick={() => setLocale((l) => (l === "en" ? "hi" : "en"))}
              className="min-h-9 rounded-full border border-stone-300 bg-white px-2.5 text-xs font-semibold text-stone-700"
            >
              {dict.languageLabel}
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => handleCallWaiter(false)}
              className="min-h-9 rounded-full bg-amber-700 px-3 text-xs font-bold text-white"
            >
              {dict.callWaiter}
            </button>
          </div>
        </div>

        {/* Status / Seat Banner */}
        {tableState === "scanned" && (
          <div className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
            {dict.browsingLockedHint}
          </div>
        )}
        {tableState === "bill_requested" && (
          <div className="mt-2 rounded-xl bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-900">
            {dict.billRequestedBanner}
          </div>
        )}
      </header>

      {/* Toast */}
      {toast && (
        <div className="mx-4 mt-3 rounded-xl bg-stone-900 px-4 py-2.5 text-xs font-medium text-white shadow-md">
          {toast}
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 px-4 pt-4">
        {activeTab === "welcome" && (
          <div className="space-y-4">
            <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-xs">
              <p className="text-xs font-bold uppercase tracking-wider text-amber-700">
                {data.restaurant.city} · {data.table.label}
              </p>
              <h2 className="mt-1 text-2xl font-bold text-stone-900">
                {data.restaurant.name}
              </h2>
              <p className="mt-2 text-sm text-stone-600">
                {tableState === "scanned"
                  ? dict.browsingLockedHint
                  : dict.seatConfirmedHint}
              </p>

              <div className="mt-5 flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={() => setActiveTab("menu")}
                  className="min-h-12 w-full rounded-xl bg-amber-700 text-sm font-bold text-white"
                >
                  {dict.browseMenu}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleCallWaiter(true)}
                  className="min-h-12 w-full rounded-xl border border-stone-300 bg-stone-50 text-sm font-semibold text-stone-800"
                >
                  {dict.orderWithWaiter}
                </button>
              </div>

              {waiterComing && (
                <p className="mt-3 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
                  {dict.waiterComingMsg}
                </p>
              )}
            </section>

            {/* Today's Offer Banner */}
            {data.offers.length > 0 && (
              <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
                <p className="text-xs font-bold uppercase tracking-wider text-amber-900">
                  {dict.todaysOffers}
                </p>
                <ul className="mt-2 space-y-1.5">
                  {data.offers.map((offer) => (
                    <li
                      key={offer.id}
                      className="text-sm font-semibold text-amber-950"
                    >
                      • {offer.name}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}

        {activeTab === "menu" && (
          <div className="space-y-4">
            {/* Sticky Category Tabs */}
            <div className="sticky top-[74px] z-20 -mx-4 flex gap-2 overflow-x-auto border-b border-stone-200 bg-stone-50 px-4 py-2.5">
              {data.categories.map((cat) => {
                const label =
                  locale === "hi" && cat.name_hi ? cat.name_hi : cat.name_en;
                const active = activeCategoryId === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setActiveCategoryId(cat.id)}
                    className={`min-h-9 shrink-0 rounded-full px-3.5 text-xs font-semibold ${
                      active
                        ? "bg-stone-900 text-white"
                        : "border border-stone-300 bg-white text-stone-700"
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            {/* Today's Offer Strip */}
            {data.offers.length > 0 && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-950">
                {data.offers[0]?.name}
              </div>
            )}

            {/* Signature Dishes First */}
            {signatureDishes.length > 0 && (
              <section className="space-y-2.5">
                <h2 className="text-sm font-bold uppercase tracking-wide text-stone-700">
                  {dict.signatureTag}
                </h2>
                {signatureDishes.map((dish) => (
                  <DishCard
                    key={`sig-${dish.id}`}
                    dish={dish}
                    locale={locale}
                    dict={dict}
                    onSelect={() => setSelectedDish(dish)}
                  />
                ))}
              </section>
            )}

            {/* Category Dishes */}
            {data.categories
              .filter((c) => !activeCategoryId || c.id === activeCategoryId)
              .map((cat) => {
                const items = filteredMenuItems.filter(
                  (m) => m.category_id === cat.id,
                );
                if (items.length === 0) return null;
                const catLabel =
                  locale === "hi" && cat.name_hi ? cat.name_hi : cat.name_en;
                return (
                  <section key={cat.id} className="space-y-2.5 pt-2">
                    <h2 className="text-sm font-bold uppercase tracking-wide text-stone-700">
                      {catLabel}
                    </h2>
                    {items.map((dish) => (
                      <DishCard
                        key={dish.id}
                        dish={dish}
                        locale={locale}
                        dict={dict}
                        onSelect={() => setSelectedDish(dish)}
                      />
                    ))}
                  </section>
                );
              })}
          </div>
        )}

        {activeTab === "cart" && (
          <div className="space-y-4">
            <h2 className="text-lg font-bold text-stone-900">
              {dict.yourCart}
            </h2>

            {!draftRound || draftRound.items.length === 0 ? (
              <div className="rounded-2xl border border-stone-200 bg-white p-6 text-center">
                <p className="font-semibold text-stone-800">
                  {dict.emptyCartTitle}
                </p>
                <p className="mt-1 text-sm text-stone-500">
                  {dict.emptyCartSubtitle}
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab("menu")}
                  className="mt-4 min-h-11 rounded-xl bg-amber-700 px-5 text-sm font-bold text-white"
                >
                  {dict.browseMenu}
                </button>
              </div>
            ) : (
              <>
                <div className="space-y-2.5">
                  {draftRound.items.map((item) => {
                    const lineTotal = calculateLineTotalPaise(
                      item.price_paise_snapshot,
                      item.addons_paise_snapshot,
                      item.qty,
                    );
                    const who =
                      item.added_by === "waiter"
                        ? `${dict.waiterDefaultName}${item.added_by_name ? ` (${item.added_by_name})` : ""}`
                        : item.guest_name || dict.guestDefaultName;
                    return (
                      <div
                        key={item.id}
                        className="rounded-2xl border border-stone-200 bg-white p-3.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-semibold text-stone-900">
                              {item.name_snapshot}
                              {item.variant ? ` (${item.variant})` : ""}
                            </p>
                            <p className="text-xs text-stone-500">
                              {dict.addedByPrefix} {who}
                            </p>
                            {item.quick_requests.length > 0 && (
                              <p className="mt-1 text-xs text-amber-800">
                                {item.quick_requests.join(" · ")}
                              </p>
                            )}
                            {item.notes && (
                              <p className="mt-0.5 text-xs italic text-stone-500">
                                “{item.notes}”
                              </p>
                            )}
                          </div>
                          <p className="font-bold text-stone-900">
                            {formatRupeesFromPaise(lineTotal)}
                          </p>
                        </div>

                        <div className="mt-3 flex items-center justify-end gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              handleUpdateQty(item.id, item.qty - 1)
                            }
                            className="min-h-9 min-w-9 rounded-lg border border-stone-300 bg-stone-50 font-bold"
                          >
                            −
                          </button>
                          <span className="min-w-6 text-center text-sm font-bold">
                            {item.qty}
                          </span>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              handleUpdateQty(item.id, item.qty + 1)
                            }
                            className="min-h-9 min-w-9 rounded-lg border border-stone-300 bg-stone-50 font-bold"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <PricingSummaryCard pricing={data.pricing} dict={dict} />

                {!canSubmit && (
                  <p className="rounded-xl bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-900">
                    {dict.browsingLockedHint}
                  </p>
                )}

                {canSubmit && tableState === "in_kitchen" && (
                  <p className="rounded-xl bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-900">
                    {dict.inKitchenOrderMoreHint}
                  </p>
                )}

                {data.settings.require_table_pin && canSubmit && (
                  <div className="rounded-2xl border border-stone-200 bg-white p-3.5">
                    <label
                      htmlFor="guest-table-pin"
                      className="block text-xs font-semibold uppercase tracking-wide text-stone-600"
                    >
                      Table PIN (ask your waiter)
                    </label>
                    <input
                      id="guest-table-pin"
                      type="text"
                      inputMode="numeric"
                      maxLength={4}
                      value={tablePin}
                      onChange={(e) =>
                        setTablePin(
                          e.target.value.replace(/\D/g, "").slice(0, 4),
                        )
                      }
                      placeholder="4-digit PIN"
                      className="mt-1.5 min-h-11 w-full rounded-xl border border-stone-300 px-3 text-center text-base font-bold tracking-[0.4em]"
                    />
                  </div>
                )}

                <button
                  type="button"
                  disabled={
                    !canSubmit ||
                    busy ||
                    (data.settings.require_table_pin && tablePin.length !== 4)
                  }
                  onClick={handleSendOrder}
                  className="min-h-12 w-full rounded-xl bg-amber-700 text-sm font-bold text-white disabled:bg-stone-300 disabled:text-stone-600"
                >
                  {dict.sendOrder}
                </button>
              </>
            )}
          </div>
        )}

        {activeTab === "status" && (
          <div className="space-y-4">
            {data.latestCancelledRound && (
              <div
                className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900"
                data-testid="order-cancelled-banner"
              >
                <p className="font-bold">{dict.orderCancelledTitle}</p>
                {data.latestCancelledRound.cancel_reason && (
                  <p className="mt-0.5">
                    {dict.orderCancelledReasonPrefix}{" "}
                    {data.latestCancelledRound.cancel_reason}
                  </p>
                )}
              </div>
            )}

            <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-xs">
              {data.derivedStatus.isBillRequested && (
                <div className="mb-4 flex justify-end">
                  <span
                    className="rounded-full bg-stone-900 px-3 py-1 text-[11px] font-bold text-white"
                    data-testid="bill-requested-badge"
                  >
                    {dict.billRequestedBadge}
                  </span>
                </div>
              )}

              {/* Strictly Waiting for waiter -> In kitchen -> Served, no timers */}
              <div className="space-y-4">
                <StatusStep
                  label={dict.waitingForWaiter}
                  active={data.guestStatus === "waiting_for_waiter"}
                  done={
                    data.guestStatus === "in_kitchen" ||
                    data.guestStatus === "served"
                  }
                />
                <StatusStep
                  label={dict.inKitchen}
                  active={data.guestStatus === "in_kitchen"}
                  done={data.guestStatus === "served"}
                />
                <StatusStep
                  label={dict.served}
                  active={data.guestStatus === "served"}
                  done={false}
                />
              </div>

              {/* Lazy-loaded cooking animation & light table games while in_kitchen */}
              {data.guestStatus === "in_kitchen" && (
                <LazyWaitingExperience dict={dict} />
              )}

              <div className="mt-5 flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => setActiveTab("menu")}
                  className="min-h-12 flex-1 rounded-xl border border-stone-300 bg-white text-sm font-semibold text-stone-800"
                >
                  {dict.orderMore}
                </button>
                {data.guestStatus === "waiting_for_waiter" && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleCancelOrder}
                    className="min-h-12 flex-1 rounded-xl border border-rose-300 bg-rose-50 text-sm font-bold text-rose-800"
                  >
                    {dict.cancelOrder}
                  </button>
                )}
                {canRequestBill && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleRequestBill}
                    className="min-h-12 flex-1 rounded-xl bg-stone-900 text-sm font-bold text-white"
                  >
                    {dict.requestBill}
                  </button>
                )}
              </div>
            </section>
          </div>
        )}

        {activeTab === "bill" && (
          <div className="space-y-4">
            <h2 className="text-lg font-bold text-stone-900">
              {dict.billTitle}
            </h2>

            {data.rounds
              .filter((round) => round.status !== "cancelled")
              .map((round) => (
              <section
                key={round.id}
                className="rounded-2xl border border-stone-200 bg-white p-4"
              >
                <div className="flex items-center justify-between border-b border-stone-100 pb-2">
                  <span className="text-xs font-bold uppercase tracking-wide text-stone-500">
                    {dict.roundPrefix} {round.round_no}
                  </span>
                  <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-[11px] font-semibold text-stone-700">
                    {round.status}
                  </span>
                </div>
                <ul className="mt-2.5 space-y-2">
                  {round.items.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between text-sm"
                    >
                      <span>
                        {item.qty}× {item.name_snapshot}
                        {item.variant ? ` (${item.variant})` : ""}
                        {item.added_by === "waiter" && (
                          <span className="ml-1.5 text-[11px] font-medium text-amber-800">
                            · {dict.addedByPrefix}{" "}
                            {item.added_by_name || dict.waiterDefaultName}
                          </span>
                        )}
                      </span>
                      <span className="font-semibold">
                        {formatRupeesFromPaise(
                          calculateLineTotalPaise(
                            item.price_paise_snapshot,
                            item.addons_paise_snapshot,
                            item.qty,
                          ),
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}

            <PricingSummaryCard pricing={data.pricing} dict={dict} />

            <p className="rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 text-xs text-stone-600">
              {dict.finalBillNote}
            </p>

            {canRequestBill && (
              <button
                type="button"
                disabled={busy}
                onClick={handleRequestBill}
                className="min-h-12 w-full rounded-xl bg-stone-900 text-sm font-bold text-white"
              >
                {dict.requestBill}
              </button>
            )}
          </div>
        )}

        {/* Temporary Dev-Only Waiter Controls (until Stage 3 /staff) */}
        {devWaiterControlsEnabled && (
          <div className="mt-6 rounded-2xl border border-dashed border-stone-300 bg-stone-100 p-3">
            <button
              type="button"
              onClick={() => setDevOpen((o) => !o)}
              className="flex w-full items-center justify-between text-xs font-bold text-stone-700"
            >
              <span>DEV: Waiter Actions (State: {tableState})</span>
              <span>{devOpen ? "▲" : "▼"}</span>
            </button>
            {devOpen && (
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleDevWaiterAction("seat_confirm")}
                  className="min-h-9 rounded-lg bg-white px-2 text-xs font-semibold text-stone-800 shadow-xs"
                >
                  1. Seat confirm
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleDevWaiterAction("confirm_order")}
                  className="min-h-9 rounded-lg bg-white px-2 text-xs font-semibold text-stone-800 shadow-xs"
                >
                  2. Confirm order
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleDevWaiterAction("mark_served")}
                  className="min-h-9 rounded-lg bg-white px-2 text-xs font-semibold text-stone-800 shadow-xs"
                >
                  3. Mark served
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleDevWaiterAction("mark_paid")}
                  className="min-h-9 rounded-lg bg-white px-2 text-xs font-semibold text-stone-800 shadow-xs"
                >
                  4. Mark paid
                </button>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Bottom Navigation */}
      <nav className="fixed bottom-0 left-1/2 z-30 flex w-full max-w-md -translate-x-1/2 border-t border-stone-200 bg-white">
        {(
          [
            { id: "menu", label: dict.menuTab },
            {
              id: "cart",
              label:
                draftCount > 0 ? `${dict.cartTab} (${draftCount})` : dict.cartTab,
            },
            { id: "status", label: dict.statusTab },
            { id: "bill", label: dict.billTab },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`min-h-14 flex-1 text-xs font-bold ${
              activeTab === tab.id
                ? "border-t-2 border-amber-700 text-amber-800"
                : "text-stone-500"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      {/* Dish Bottom Sheet */}
      {selectedDish && (
        <DishBottomSheet
          dish={selectedDish}
          addons={data.addons}
          locale={locale}
          dict={dict}
          savedGuestName={savedGuestName}
          canEditCart={canEdit}
          onClose={() => setSelectedDish(null)}
          onAdd={handleAddCartItem}
        />
      )}
    </div>
  );
}

function DishCard({
  dish,
  locale,
  dict,
  onSelect,
}: {
  dish: MenuItemDTO;
  locale: Locale;
  dict: ReturnType<typeof getDictionary>;
  onSelect: () => void;
}) {
  const name = locale === "hi" && dish.name_hi ? dish.name_hi : dish.name_en;
  const subtitle =
    locale === "hi" && dish.subtitle_hi ? dish.subtitle_hi : dish.subtitle_en;

  const spiceLabel =
    dish.spice_level === "mild"
      ? dict.spiceMild
      : dish.spice_level === "medium"
        ? dict.spiceMedium
        : dish.spice_level === "spicy"
          ? dict.spiceSpicy
          : null;

  return (
    <div
      onClick={onSelect}
      className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-stone-200 bg-white p-3.5 shadow-xs active:bg-stone-50"
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border ${
              dish.veg ? "border-emerald-700" : "border-rose-700"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                dish.veg ? "bg-emerald-700" : "bg-rose-700"
              }`}
            />
          </span>
          <h3 className="truncate text-sm font-bold text-stone-900">{name}</h3>
        </div>

        {subtitle && (
          <p className="mt-0.5 truncate text-xs text-stone-500">{subtitle}</p>
        )}

        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {dish.tags.map((tag) => (
            <span
              key={tag}
              className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-900"
            >
              {tag}
            </span>
          ))}
          {dish.serves && dish.serves > 1 && (
            <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-semibold text-stone-700">
              {dict.servesPrefix} {dish.serves}
            </span>
          )}
          {spiceLabel && (
            <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-medium text-stone-600">
              {spiceLabel}
            </span>
          )}
        </div>

        <p className="mt-2 text-sm font-bold text-stone-900">
          {formatRupeesFromPaise(dish.price_paise)}
        </p>
      </div>

      <div className="flex flex-col items-end gap-2">
        <div className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-xl bg-amber-50 text-xl">
          {dish.photo_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={dish.photo_url}
              alt={name}
              className="h-full w-full object-cover"
              loading="lazy"
            />
          ) : (
            <span>{dish.veg ? "🥗" : "🍗"}</span>
          )}
        </div>
        <button
          type="button"
          className="min-h-8 rounded-lg border border-amber-700 bg-amber-50 px-3 text-xs font-bold text-amber-900"
        >
          + {dict.addButtonPrefix}
        </button>
      </div>
    </div>
  );
}

function PricingSummaryCard({
  pricing,
  dict,
}: {
  pricing: GuestTableBootstrap["pricing"];
  dict: ReturnType<typeof getDictionary>;
}) {
  return (
    <section className="rounded-2xl border border-stone-200 bg-white p-4 text-sm">
      <div className="flex justify-between text-stone-600">
        <span>{dict.subtotal}</span>
        <span>{formatRupeesFromPaise(pricing.subtotalPaise)}</span>
      </div>
      {pricing.appliedDiscounts.map((d) => (
        <div
          key={d.offerId}
          className="mt-1.5 flex justify-between font-medium text-emerald-700"
        >
          <span>{d.offerName}</span>
          <span>-{formatRupeesFromPaise(d.discountPaise)}</span>
        </div>
      ))}
      <div className="mt-3 flex justify-between border-t border-stone-100 pt-3 text-base font-bold text-stone-900">
        <span>{dict.runningTotal}</span>
        <span>{formatRupeesFromPaise(pricing.totalPaise)}</span>
      </div>
    </section>
  );
}

function StatusStep({
  label,
  active,
  done,
}: {
  label: string;
  active: boolean;
  done: boolean;
}) {
  return (
    <div className="flex items-center gap-3">
      <div
        className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold ${
          done
            ? "bg-emerald-600 text-white"
            : active
              ? "bg-amber-700 text-white"
              : "bg-stone-200 text-stone-500"
        }`}
      >
        {done ? "✓" : active ? "•" : ""}
      </div>
      <span
        className={`text-sm font-semibold ${
          active || done ? "text-stone-900" : "text-stone-400"
        }`}
      >
        {label}
      </span>
    </div>
  );
}
