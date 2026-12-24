"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Bell,
  Check,
  Clock,
  Gamepad2,
  Leaf,
  Minus,
  Plus,
  ReceiptText,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Star,
  UtensilsCrossed,
  X,
} from "lucide-react";
import type { ReadyNotificationPayload } from "@/backend/lib/realtime-broadcast";
import {
  notifyGuestOrderReady,
  requestGuestNotificationPermission,
} from "@/frontend/lib/ready-notification";
import { createSupabaseBrowserClient } from "@/frontend/lib/supabase/client";
import { calculateLineTotalPaise, formatRupeesFromPaise } from "@/backend/domain/money";
import {
  canGuestAccessArcade,
  canGuestEditCart,
  canGuestRequestBill,
  canGuestSubmitOrder,
} from "@/backend/domain/table-state";
import { getDictionary, type Locale } from "@/frontend/i18n";
import { useGsapStagger } from "@/frontend/lib/animations";
import {
  parseStoredStringArray,
  useLocalStorageString,
  writeLocalStorageString,
} from "@/frontend/lib/client-storage";
import type { GuestTableBootstrap, MenuItemDTO } from "@/frontend/lib/guest-types";
import { OfflineBanner } from "@/frontend/components/OfflineBanner";
import { DishBottomSheet } from "@/frontend/components/guest/DishBottomSheet";
import { SearchOverlay } from "@/frontend/components/guest/SearchOverlay";
import { AppHeader } from "@/frontend/components/ui/AppHeader";
import {
  CurvedCategoryArc,
  type ArcCategoryItem,
} from "@/frontend/components/ui/CurvedCategoryArc";
import { DietaryBadge } from "@/frontend/components/ui/DietaryBadge";
import { DishVisual } from "@/frontend/components/ui/DishVisual";
import { FloatingDock, type DockItem } from "@/frontend/components/ui/FloatingDock";
import { IconCircleButton } from "@/frontend/components/ui/IconCircleButton";
import { LanguageSwitcher } from "@/frontend/components/ui/LanguageSwitcher";
import { NotchedTicketCard } from "@/frontend/components/ui/NotchedTicketCard";
import { SplitActionPill } from "@/frontend/components/ui/SplitActionPill";
import { ToastBanner } from "@/frontend/components/ui/ToastBanner";
import { TwoToneHeading } from "@/frontend/components/ui/TwoToneHeading";

const LazyWaitingExperience = dynamic(
  () =>
    import("@/frontend/components/guest/WaitingExperience").then(
      (mod) => mod.WaitingExperience,
    ),
  {
    ssr: false,
    loading: () => (
      <div className="mt-5 rounded-[26px] border border-[#F55905]/20 bg-[#FFF2EA]/75 p-4 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-white text-2xl shadow-xs">
          🍲
        </div>
      </div>
    ),
  },
);

const LazyGamesArcadeModal = dynamic(
  () =>
    import("@/frontend/components/guest/arcade/GamesArcadeModal").then(
      (mod) => mod.GamesArcadeModal,
    ),
  {
    ssr: false,
    loading: () => (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1E1E]/60 p-4 backdrop-blur-sm">
        <div className="w-full max-w-md rounded-[28px] border border-[#EFEFEF] bg-white p-6 text-center text-[#1E1E1E] shadow-2xl">
          <div className="mx-auto h-9 w-9 animate-spin rounded-full border-2 border-[#F55905] border-t-transparent" />
          <p className="mt-3 text-sm font-semibold text-[#5A5A5A]">
            Loading Games Arcade...
          </p>
        </div>
      </div>
    ),
  },
);

type GuestTab = "welcome" | "menu" | "cart" | "status" | "bill";
type SpiceFilter = "all" | "mild" | "medium" | "spicy";

const RECENT_SEARCHES_KEY = "smart_dining_recent_searches";
const GUEST_NAME_STORAGE_KEY = "smart_dining_guest_name";
const DEFAULT_RECENT_SEARCHES = [
  "Paneer Tikka",
  "Butter Naan",
  "Dal Makhani",
  "Lassi",
];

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
  const [spiceFilter, setSpiceFilter] = useState<SpiceFilter>("all");
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const rawRecentSearches = useLocalStorageString(RECENT_SEARCHES_KEY, "");
  const recentSearches = useMemo(
    () => parseStoredStringArray(rawRecentSearches, DEFAULT_RECENT_SEARCHES),
    [rawRecentSearches],
  );

  const [activeTab, setActiveTab] = useState<GuestTab>(
    initialData.session.state === "scanned" ? "welcome" : "menu",
  );
  const [activeCategoryId, setActiveCategoryId] = useState<string>("all");
  const [selectedDish, setSelectedDish] = useState<MenuItemDTO | null>(null);
  const savedGuestName = useLocalStorageString(GUEST_NAME_STORAGE_KEY, "");
  const [toast, setToast] = useState<string | null>(null);
  const [waiterComing, setWaiterComing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [stars, setStars] = useState(0);
  const [ratingComment, setRatingComment] = useState("");
  const [ratingSubmitted, setRatingSubmitted] = useState(initialData.hasRated);
  const [devOpen, setDevOpen] = useState(false);
  const [tablePin, setTablePin] = useState("");
  const [arcadeOpen, setArcadeOpen] = useState(false);
  const [readyNotice, setReadyNotice] = useState<ReadyNotificationPayload | null>(
    null,
  );
  const [, startArcadeTransition] = useTransition();

  const menuGridRef = useRef<HTMLDivElement | null>(null);
  const inFlightPollRef = useRef(false);
  const refreshSeqRef = useRef(0);
  const prevConfirmedIdsRef = useRef<Set<string>>(
    new Set(
      initialData.rounds
        .filter((r) => r.status === "confirmed")
        .map((r) => r.id),
    ),
  );
  const dict = getDictionary(locale);
  const baseApi = `/api/guest/${encodeURIComponent(restaurantSlug)}/${encodeURIComponent(tableToken)}`;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((curr) => (curr === msg ? null : curr)), 3500);
  }, []);

  const refreshState = useCallback(
    async (lite = true) => {
      if (typeof navigator !== "undefined" && !navigator.onLine) return;
      const seq = ++refreshSeqRef.current;
      const controller = new AbortController();
      const abortTimer = window.setTimeout(() => controller.abort(), 12_000);
      try {
        const res = await fetch(
          `${baseApi}/state${lite ? "?lite=1" : ""}`,
          {
            cache: "no-store",
            signal: controller.signal,
          },
        );
        if (res.ok) {
          const next = (await res.json()) as GuestTableBootstrap;
          if (seq >= refreshSeqRef.current) {
            const newlyServed = next.rounds.filter(
              (r) =>
                r.status === "served" &&
                prevConfirmedIdsRef.current.has(r.id),
            );
            prevConfirmedIdsRef.current = new Set(
              next.rounds
                .filter((r) => r.status === "confirmed")
                .map((r) => r.id),
            );
            if (newlyServed.length > 0) {
              const latest = newlyServed[newlyServed.length - 1]!;
              const summary = latest.items
                .slice(0, 3)
                .map((i) => `${i.qty}× ${i.name_snapshot}`)
                .join(", ");
              const notice: ReadyNotificationPayload = {
                roundNo: latest.round_no,
                itemsSummary: summary || `Round ${latest.round_no}`,
                tableNumber: next.table.table_number,
              };
              setReadyNotice(notice);
              notifyGuestOrderReady({
                title: dict.orderReadyTitle,
                body: `${notice.itemsSummary} · ${next.table.label}`,
              });
            }

            setData((prev) => ({
              ...next,
              categories:
                lite && prev.categories.length > 0
                  ? prev.categories
                  : next.categories,
              menuItems:
                lite && prev.menuItems.length > 0
                  ? prev.menuItems
                  : next.menuItems,
              addons:
                lite && prev.addons.length > 0 ? prev.addons : next.addons,
              offers:
                lite && prev.offers.length > 0 && next.offers.length === 0
                  ? prev.offers
                  : next.offers,
            }));
            if (next.hasRated) setRatingSubmitted(true);
            if (!canGuestAccessArcade(next.session.state)) {
              setArcadeOpen(false);
            }
          }
        }
      } catch {
        // Ignore transient offline / aborted background polling errors
      } finally {
        window.clearTimeout(abortTimer);
      }
    },
    [baseApi, dict.orderReadyTitle],
  );

  const pollStateIfIdle = useCallback(
    async (lite = true) => {
      if (inFlightPollRef.current) return;
      inFlightPollRef.current = true;
      try {
        await refreshState(lite);
      } finally {
        inFlightPollRef.current = false;
      }
    },
    [refreshState],
  );

  useEffect(() => {
    const token = data.realtimeToken;
    let source: EventSource | null = null;
    const supabase = createSupabaseBrowserClient();
    const guestChannelName = data.realtimeGuestChannel;

    const broadcastChannel =
      supabase && guestChannelName
        ? supabase
            .channel(guestChannelName)
            .on("broadcast", { event: "sync" }, ({ payload }) => {
              const p = payload as
                | { scope?: string; readyNotice?: ReadyNotificationPayload }
                | undefined;
              if (p?.scope === "order_ready" && p.readyNotice) {
                setReadyNotice(p.readyNotice);
                notifyGuestOrderReady({
                  title: dict.orderReadyTitle,
                  body: `${p.readyNotice.itemsSummary} · ${data.table.label}`,
                });
              }
              void pollStateIfIdle(p?.scope !== "menu");
            })
            .subscribe()
        : null;

    if (token && typeof EventSource !== "undefined") {
      source = new EventSource(
        `${baseApi}/events?token=${encodeURIComponent(token)}`,
      );
      source.addEventListener("refresh", () => {
        void pollStateIfIdle(true);
      });
    }

    const onFocusOrVisible = () => {
      if (document.visibilityState === "visible") {
        void pollStateIfIdle(true);
      }
    };
    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);
    const pollTimer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void pollStateIfIdle(true);
      }
    }, 15_000);

    return () => {
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
      window.clearInterval(pollTimer);
      source?.close();
      if (supabase && broadcastChannel) {
        void supabase.removeChannel(broadcastChannel);
      }
    };
  }, [
    baseApi,
    data.realtimeGuestChannel,
    data.realtimeToken,
    data.session.id,
    data.table.label,
    dict.orderReadyTitle,
    pollStateIfIdle,
  ]);

  const tableState = data.session.state;
  const isCafeMode = data.settings.service_mode === "cafe_direct";
  const canEdit = canGuestEditCart(tableState);
  const canSubmit = canGuestSubmitOrder(tableState);
  const canRequestBill = canGuestRequestBill(tableState);
  const arcadeAvailable = canGuestAccessArcade(tableState);
  const isArcadeOpen = arcadeOpen && arcadeAvailable;

  const handleOpenArcade = useCallback(() => {
    if (!arcadeAvailable) return;
    startArcadeTransition(() => {
      setArcadeOpen(true);
    });
  }, [arcadeAvailable]);

  const draftRound = useMemo(
    () => data.rounds.find((r) => r.status === "draft") ?? null,
    [data.rounds],
  );
  const draftCount = useMemo(
    () => (draftRound?.items ?? []).reduce((sum, i) => sum + i.qty, 0),
    [draftRound],
  );

  const filteredMenuItems = useMemo(() => {
    return data.menuItems.filter((item) => {
      if (vegOnly && !item.veg) return false;
      if (spiceFilter !== "all" && item.spice_level !== spiceFilter) {
        return false;
      }
      return true;
    });
  }, [data.menuItems, vegOnly, spiceFilter]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return filteredMenuItems;
    return filteredMenuItems.filter(
      (item) =>
        item.name_en.toLowerCase().includes(q) ||
        (item.name_hi ?? "").toLowerCase().includes(q) ||
        (item.subtitle_en ?? "").toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q)),
    );
  }, [filteredMenuItems, searchQuery]);

  const signatureDishes = useMemo(
    () => filteredMenuItems.filter((item) => item.is_signature),
    [filteredMenuItems],
  );

  const arcCategories: ArcCategoryItem[] = useMemo(() => {
    const allItem: ArcCategoryItem = {
      id: "all",
      label: dict.allCategoriesLabel,
    };
    const dbCats: ArcCategoryItem[] = data.categories.map((c) => ({
      id: c.id,
      label: locale === "hi" && c.name_hi ? c.name_hi : c.name_en,
    }));
    return [allItem, ...dbCats];
  }, [data.categories, dict.allCategoriesLabel, locale]);

  useGsapStagger(
    menuGridRef,
    ".dish-card-stagger",
    `${activeTab}-${activeCategoryId}-${vegOnly}-${spiceFilter}-${locale}`,
  );

  function commitRecentSearch(term: string) {
    const clean = term.trim();
    if (!clean) return;
    const next = [clean, ...recentSearches.filter((t) => t !== clean)].slice(0, 6);
    writeLocalStorageString(RECENT_SEARCHES_KEY, JSON.stringify(next));
  }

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
    const trimmedGuestName = payload.guestName.trim();
    if (trimmedGuestName) {
      writeLocalStorageString(GUEST_NAME_STORAGE_KEY, trimmedGuestName);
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
    showToast(
      locale === "hi" ? "कार्ट में जोड़ा गया" : "Added to table cart",
    );
    await refreshState(true);
  }

  async function handleUpdateQty(itemId: string, qty: number) {
    const prevSnapshot = data;
    setData((curr) => ({
      ...curr,
      rounds: curr.rounds.map((r) =>
        r.status !== "draft"
          ? r
          : {
              ...r,
              items:
                qty <= 0
                  ? r.items.filter((i) => i.id !== itemId)
                  : r.items.map((i) =>
                      i.id === itemId ? { ...i, qty } : i,
                    ),
            },
      ),
    }));

    try {
      const res = await fetch(`${baseApi}/cart/${itemId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ qty }),
      });
      if (!res.ok) {
        setData(prevSnapshot);
        return;
      }
      void refreshState(true);
    } catch {
      setData(prevSnapshot);
    }
  }

  async function handleSendOrder() {
    requestGuestNotificationPermission();
    setBusy(true);
    try {
      const res = await fetch(`${baseApi}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          data.settings.require_table_pin ? { tablePin: tablePin.trim() } : {},
        ),
      });
      const body = (await res.json().catch(() => ({}))) as {
        error?: string;
        autoConfirmed?: boolean;
      };
      if (!res.ok) {
        showToast(body.error ?? "Could not send order.");
        return;
      }
      setTablePin("");
      setActiveTab("status");
      if (body.autoConfirmed) {
        showToast(dict.inKitchenDesc);
      }
      await refreshState(true);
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
      setData((curr) => ({
        ...curr,
        session: {
          ...curr.session,
          state: "bill_requested",
        },
        derivedStatus: {
          ...curr.derivedStatus,
          isBillRequested: true,
        },
      }));
      setActiveTab("bill");
      await refreshState(true);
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
      await refreshState(true);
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
      await refreshState(true);
    } finally {
      setBusy(false);
    }
  }

  // Ending screen after table is paid
  if (tableState === "paid") {
    return (
      <div className="min-h-screen bg-[#F7F7F7] text-[#1E1E1E]">
        <OfflineBanner variant="guest" />
        <div className="mx-auto flex min-h-screen w-full max-w-lg flex-col justify-between px-4 py-6 sm:px-6 sm:py-10">
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#F55905]">
                  {data.table.label}
                </p>
                <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-[#1E1E1E]">
                  {data.restaurant.name}
                </h1>
              </div>
              <LanguageSwitcher locale={locale} onChange={setLocale} />
            </div>

            <motion.section
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ type: "spring", stiffness: 360, damping: 28 }}
              className="shadow-card rounded-[32px] border border-[#EFEFEF] bg-white p-6 text-center sm:p-8"
            >
              <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-[#FFF2EA] text-[#F55905]">
                <Star className="h-7 w-7 fill-[#F55905]" />
              </div>

              <h2 className="text-[24px] font-semibold tracking-[-0.025em] text-[#1E1E1E]">
                {dict.rateExperience}
              </h2>
              <p className="mt-1.5 text-[14px] text-[#8C8C8C]">
                {dict.rateSubtitle}
              </p>

              <div className="mt-6 flex justify-center gap-2.5">
                {[1, 2, 3, 4, 5].map((value) => (
                  <motion.button
                    key={value}
                    type="button"
                    disabled={ratingSubmitted}
                    whileTap={{ scale: 0.88 }}
                    onClick={() => setStars(value)}
                    className={`flex min-h-12 min-w-12 cursor-pointer items-center justify-center rounded-2xl border text-2xl transition ${
                      stars >= value
                        ? "border-[#F55905] bg-[#FFF2EA] text-[#F55905]"
                        : "border-[#EBEBEB] bg-[#F7F7F7] text-[#CCCCCC]"
                    }`}
                    aria-label={`${value} stars`}
                  >
                    ★
                  </motion.button>
                ))}
              </div>

              {!ratingSubmitted ? (
                <div className="mt-5 space-y-3">
                  <textarea
                    value={ratingComment}
                    onChange={(e) => setRatingComment(e.target.value)}
                    placeholder={dict.notesPlaceholder}
                    rows={2}
                    className="w-full rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-3.5 py-2.5 text-[13px] text-[#1E1E1E] placeholder:text-[#8C8C8C] focus:border-[#1E1E1E] focus:bg-white focus:outline-none"
                  />
                  <SplitActionPill
                    label={dict.submitRating}
                    disabled={stars === 0 || busy}
                    onClick={handleSubmitRating}
                    rightIcon="chevrons"
                  />
                </div>
              ) : (
                <p className="mt-5 rounded-2xl bg-emerald-50 px-4 py-3 text-[13px] font-semibold text-emerald-700">
                  {dict.thankYouRating}
                </p>
              )}

              {data.settings.google_review_url && (
                <a
                  href={data.settings.google_review_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-4 flex min-h-12 w-full items-center justify-center rounded-full border border-[#E5E5E5] bg-[#F7F7F7] text-[13px] font-semibold text-[#1E1E1E] transition hover:bg-[#EFEFEF]"
                >
                  {dict.googleReviewCta} ↗
                </a>
              )}
            </motion.section>
          </div>

          <button
            type="button"
            onClick={() => handleCallWaiter(false)}
            className="mt-6 min-h-12 w-full cursor-pointer rounded-full border border-[#E5E5E5] bg-white text-[13px] font-semibold text-[#5A5A5A] shadow-2xs transition hover:text-[#1E1E1E]"
          >
            {dict.callWaiter}
          </button>
        </div>
        {isArcadeOpen && (
        <LazyGamesArcadeModal
          dict={dict}
          locale={locale}
          onLocaleChange={setLocale}
          sessionId={data.session.id}
          tableLabel={data.table.label}
          guestDisplayName={savedGuestName || dict.guestDefaultName}
          onClose={() => setArcadeOpen(false)}
        />
      )}

      {/* Full-screen blurry backdrop popup when Kitchen marks order Ready */}
      <AnimatePresence>
        {readyNotice && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-5 backdrop-blur-md"
            role="dialog"
            aria-modal="true"
            aria-labelledby="order-ready-dialog-title"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: 12 }}
              transition={{ type: "spring", stiffness: 400, damping: 28 }}
              data-testid="order-ready-banner"
              className="relative w-full max-w-sm rounded-[30px] border border-white/45 bg-white/20 p-[5px] shadow-[0_24px_64px_rgba(0,0,0,0.34)] backdrop-blur-lg"
            >
              <div className="relative rounded-[25px] bg-white px-6 pt-8 pb-6 text-center">
                <button
                  type="button"
                  onClick={() => setReadyNotice(null)}
                  aria-label="Close"
                  className="absolute right-4 top-4 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-[#F3F3F3] text-[#1E1E1E] transition hover:bg-[#EAEAEA]"
                >
                  <X className="h-4 w-4" />
                </button>

                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-600 text-white shadow-[0_10px_24px_rgba(22,163,74,0.28)] ring-8 ring-emerald-50">
                  <Check className="h-8 w-8 stroke-[2.8]" aria-hidden="true" />
                </div>

                <h2
                  id="order-ready-dialog-title"
                  className="mt-5 text-[22px] font-semibold tracking-[-0.025em] text-[#1E1E1E]"
                >
                  {dict.orderReadyTitle}
                </h2>

                <p className="mt-1.5 text-[14px] font-medium text-[#5A5A5A]">
                  {readyNotice.itemsSummary}
                </p>

                <p className="mt-1 text-[12px] text-[#8C8C8C]">
                  {data.table.label} · {dict.roundPrefix} {readyNotice.roundNo} ·{" "}
                  {dict.orderReadySubtitle}
                </p>

                <button
                  type="button"
                  onClick={() => setReadyNotice(null)}
                  className="mt-6 flex min-h-12 w-full cursor-pointer items-center justify-center rounded-full bg-[#1E1E1E] text-[14px] font-semibold text-white shadow-[0_8px_20px_rgba(30,30,30,0.18)] transition hover:bg-[#2A2A2A] active:scale-[0.98]"
                >
                  {dict.okButton}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <ToastBanner message={toast} />
      </div>
    );
  }

  const cleanGuestName = savedGuestName.trim();
  const greetingName = cleanGuestName
    ? `${dict.greetingPrefix}, ${cleanGuestName}`
    : `${dict.greetingPrefix}, ${dict.guestDefaultName}`;

  const dockItems: DockItem<GuestTab>[] = [
    {
      id: "menu",
      label: dict.menuTab,
      ariaLabel: dict.menuTab,
      icon: <UtensilsCrossed className="h-[18px] w-[18px] stroke-[1.9]" />,
    },
    {
      id: "cart",
      label: dict.cartTab,
      ariaLabel: draftCount > 0 ? `${dict.cartTab} (${draftCount})` : dict.cartTab,
      icon: <ShoppingBag className="h-[18px] w-[18px] stroke-[1.9]" />,
      badgeCount: draftCount,
    },
    {
      id: "status",
      label: dict.statusTab,
      ariaLabel: dict.statusTab,
      icon: <Clock className="h-[18px] w-[18px] stroke-[1.9]" />,
    },
    {
      id: "bill",
      label: dict.billTab,
      ariaLabel: dict.billTab,
      icon: <ReceiptText className="h-[18px] w-[18px] stroke-[1.9]" />,
    },
  ];

  const activeDockTab: GuestTab =
    activeTab === "welcome" ? "menu" : activeTab;

  return (
    <div className="min-h-screen bg-[#F7F7F7] pb-32 text-[#1E1E1E]">
      <OfflineBanner variant="guest" />

      <div className="mx-auto w-full max-w-md px-4 pt-4 md:max-w-4xl md:px-6 lg:max-w-6xl">
        {/* Top Header matching Images 3 & 4 */}
        <div className="space-y-2.5">
          <AppHeader
            title={greetingName}
            subtitle={`${data.table.label}${data.restaurant.city ? ` · ${data.restaurant.city}` : ""}`}
            avatarFallback={cleanGuestName || data.restaurant.name}
            rightActions={
              <>
                {arcadeAvailable && (
                  <IconCircleButton
                    onClick={handleOpenArcade}
                    aria-label={dict.openArcade}
                    title={dict.arcadeCardTitle}
                    variant="dark"
                    size="md"
                    data-testid="arcade-header-button"
                  >
                    <Gamepad2 className="h-[18px] w-[18px] stroke-[1.9]" />
                  </IconCircleButton>
                )}

                <LanguageSwitcher
                  locale={locale}
                  onChange={setLocale}
                  variant="circle"
                  className="hidden sm:inline-flex"
                />

                {!isCafeMode && (
                  <IconCircleButton
                    disabled={busy}
                    onClick={() => handleCallWaiter(false)}
                    aria-label={dict.callWaiter}
                    title={dict.callWaiter}
                    variant="light"
                    size="md"
                  >
                    <Bell className="h-[18px] w-[18px] stroke-[1.9]" />
                  </IconCircleButton>
                )}

                <IconCircleButton
                  onClick={() => setActiveTab("cart")}
                  aria-label="Open cart"
                  variant="light"
                  size="md"
                  badgeCount={draftCount}
                >
                  <ShoppingBag className="h-[18px] w-[18px] stroke-[1.9]" />
                </IconCircleButton>
              </>
            }
          />

          {/* Compact Restaurant Name + Quick Controls Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="truncate text-[13px] font-semibold tracking-[-0.01em] text-[#5A5A5A]">
              {data.restaurant.name}
            </h1>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setVegOnly((v) => !v)}
                className={`inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[11px] font-semibold transition ${
                  vegOnly
                    ? "border-emerald-600 bg-emerald-50 text-emerald-800"
                    : "border-[#E6E6E6] bg-white text-[#5A5A5A] hover:text-[#1E1E1E]"
                }`}
              >
                <Leaf className="h-3 w-3" />
                <span>{dict.vegOnly}</span>
              </button>

              <LanguageSwitcher
                locale={locale}
                onChange={setLocale}
                className="sm:hidden"
              />
            </div>
          </div>

          {/* Seat / Bill Status Banners */}
          {tableState === "scanned" && (
            <div className="rounded-2xl border border-[#F55905]/20 bg-[#FFF2EA] px-3.5 py-2 text-[12px] font-medium text-[#8A2F07]">
              {dict.browsingLockedHint}
            </div>
          )}
          {tableState === "bill_requested" && (
            <div className="rounded-2xl border border-[#1E1E1E]/10 bg-white px-3.5 py-2 text-[12px] font-semibold text-[#1E1E1E] shadow-2xs">
              {dict.billRequestedBanner}
            </div>
          )}
        </div>

        {/* Main Content */}
        <main className="mt-4">
          <AnimatePresence mode="wait">
            {activeTab === "welcome" && (
              <motion.div
                key="tab-welcome"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.24 }}
                className="mx-auto max-w-xl space-y-4 pt-2"
              >
                <section className="shadow-card rounded-[32px] border border-[#EFEFEF] bg-white p-6 sm:p-8">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF2EA] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#F55905]">
                    <Sparkles className="h-3 w-3" />
                    {data.table.label}
                  </span>

                  <TwoToneHeading
                    as="h2"
                    primary={data.restaurant.name}
                    secondary={data.restaurant.city || undefined}
                    size="xl"
                    className="mt-3"
                  />

                  <p className="mt-2.5 text-[14px] leading-relaxed text-[#7A7A7A]">
                    {tableState === "scanned"
                      ? dict.browsingLockedHint
                      : isCafeMode
                        ? dict.cafeSeatReadyHint
                        : dict.seatConfirmedHint}
                  </p>

                  <div className="mt-6 space-y-3">
                    <SplitActionPill
                      label={dict.browseMenu}
                      onClick={() => setActiveTab("menu")}
                      rightIcon="chevrons"
                    />
                    {!isCafeMode && (
                      <SplitActionPill
                        label={dict.orderWithWaiter}
                        variant="outline"
                        disabled={busy}
                        onClick={() => handleCallWaiter(true)}
                        rightIcon="custom"
                        customRightNode={
                          <Bell className="h-4 w-4 text-[#1E1E1E]" />
                        }
                      />
                    )}
                  </div>

                  {waiterComing && (
                    <p className="mt-4 rounded-2xl bg-emerald-50 px-4 py-2.5 text-[12px] font-semibold text-emerald-700">
                      {dict.waiterComingMsg}
                    </p>
                  )}
                </section>

                {data.offers.length > 0 && (
                  <section className="bg-brand-gradient rounded-[28px] p-5 text-white shadow-[0_14px_32px_rgba(245,89,5,0.22)]">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-white/85">
                      {dict.todaysOffers}
                    </p>
                    <ul className="mt-2 space-y-1.5">
                      {data.offers.map((offer) => (
                        <li
                          key={offer.id}
                          className="text-[14px] font-semibold"
                        >
                          • {offer.name}
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </motion.div>
            )}

            {activeTab === "menu" && (
              <motion.div
                key="tab-menu"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="space-y-4"
              >
                {/* Hero Split Headline matching Image 4 */}
                <TwoToneHeading
                  as="h2"
                  primary={dict.hungryPrompt}
                  secondary={dict.orderAndEatPrompt}
                  size="xl"
                  className="pt-1"
                />

                {/* Pill Search Trigger + Dark Filter Button matching Image 4 */}
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setSearchOpen(true)}
                    className="flex h-12 flex-1 cursor-pointer items-center gap-3 rounded-full border border-[#EBEBEB] bg-white px-4 text-left text-[14px] text-[#8C8C8C] shadow-[0_4px_18px_rgba(30,30,30,0.03)] transition hover:border-[#D4D4D4]"
                  >
                    <Search className="h-[18px] w-[18px] shrink-0 text-[#8C8C8C]" />
                    <span className="truncate">
                      {searchQuery
                        ? searchQuery
                        : dict.searchDishesPlaceholder}
                    </span>
                  </button>

                  <IconCircleButton
                    onClick={() => setFilterDrawerOpen((o) => !o)}
                    aria-label="Filter menu"
                    variant={filterDrawerOpen ? "orange" : "dark"}
                    size="md"
                    className="h-12 w-12"
                  >
                    <SlidersHorizontal className="h-[18px] w-[18px]" />
                  </IconCircleButton>
                </div>

                {/* Expandable Filter Pills Drawer */}
                <AnimatePresence>
                  {filterDrawerOpen && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      className="overflow-hidden"
                    >
                      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[#EBEBEB] bg-white p-3 shadow-2xs">
                        {(
                          [
                            { id: "all", label: locale === "hi" ? "सभी" : "All Spice" },
                            { id: "mild", label: dict.spiceMild },
                            { id: "medium", label: dict.spiceMedium },
                            { id: "spicy", label: dict.spiceSpicy },
                          ] as const
                        ).map((sp) => (
                          <button
                            key={sp.id}
                            type="button"
                            onClick={() => setSpiceFilter(sp.id)}
                            className={`min-h-8 cursor-pointer rounded-full px-3 text-[11px] font-semibold transition ${
                              spiceFilter === sp.id
                                ? "bg-[#1E1E1E] text-white"
                                : "bg-[#F7F7F7] text-[#5A5A5A] hover:text-[#1E1E1E]"
                            }`}
                          >
                            {sp.label}
                          </button>
                        ))}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Signature Curved Category Arc matching Image 4 */}
                <CurvedCategoryArc
                  categories={arcCategories}
                  activeId={activeCategoryId}
                  onSelect={setActiveCategoryId}
                />

                {/* Today's Offer Strip */}
                {data.offers.length > 0 && (
                  <div className="flex items-center justify-between gap-2 rounded-[22px] border border-[#F55905]/20 bg-[#FFF2EA] px-4 py-3 text-[12px] font-semibold text-[#8A2F07]">
                    <span className="flex items-center gap-2">
                      <Sparkles className="h-4 w-4 shrink-0 text-[#F55905]" />
                      <span>{data.offers[0]?.name}</span>
                    </span>
                  </div>
                )}

                {/* Product Card Grid (2-col mobile -> 3/4-col desktop) */}
                <div ref={menuGridRef} className="space-y-6">
                  {activeCategoryId === "all" && signatureDishes.length > 0 && (
                    <section className="space-y-3">
                      <div className="flex items-center justify-between">
                        <h2 className="text-[13px] font-semibold uppercase tracking-[0.06em] text-[#8C8C8C]">
                          {dict.signatureTag}
                        </h2>
                        <span className="text-[11px] font-medium text-[#F55905]">
                          {signatureDishes.length}{" "}
                          {locale === "hi" ? "विशेष" : "picks"}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-3.5 md:grid-cols-3 lg:grid-cols-4">
                        {signatureDishes.map((dish) => (
                          <DishCard
                            key={`sig-${dish.id}`}
                            dish={dish}
                            locale={locale}
                            dict={dict}
                            onSelect={() => setSelectedDish(dish)}
                          />
                        ))}
                      </div>
                    </section>
                  )}

                  {data.categories
                    .filter(
                      (c) =>
                        activeCategoryId === "all" || c.id === activeCategoryId,
                    )
                    .map((cat) => {
                      const items = filteredMenuItems.filter(
                        (m) => m.category_id === cat.id,
                      );
                      if (items.length === 0) return null;
                      const catLabel =
                        locale === "hi" && cat.name_hi
                          ? cat.name_hi
                          : cat.name_en;

                      return (
                        <section key={cat.id} className="space-y-3">
                          <h2 className="text-[13px] font-semibold uppercase tracking-[0.06em] text-[#8C8C8C]">
                            {catLabel}
                          </h2>
                          <div className="grid grid-cols-2 gap-3.5 md:grid-cols-3 lg:grid-cols-4">
                            {items.map((dish) => (
                              <DishCard
                                key={dish.id}
                                dish={dish}
                                locale={locale}
                                dict={dict}
                                onSelect={() => setSelectedDish(dish)}
                              />
                            ))}
                          </div>
                        </section>
                      );
                    })}
                </div>
              </motion.div>
            )}

            {activeTab === "cart" && (
              <motion.div
                key="tab-cart"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.24 }}
                className="mx-auto max-w-2xl space-y-4"
              >
                <div className="shadow-card rounded-[34px] border border-[#EFEFEF] bg-white p-5 sm:p-6">
                  <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#E5E5E5]" />

                  <div className="flex items-center justify-between">
                    <TwoToneHeading
                      as="h2"
                      primary={dict.yourCart}
                      size="lg"
                    />
                    {draftCount > 0 && (
                      <span className="rounded-full bg-[#FFF2EA] px-3 py-1 text-[12px] font-semibold text-[#F55905]">
                        {draftCount}
                      </span>
                    )}
                  </div>

                  {!draftRound || draftRound.items.length === 0 ? (
                    <div className="py-10 text-center">
                      <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-[#F7F7F7] text-[#8C8C8C]">
                        <ShoppingBag className="h-7 w-7" />
                      </div>
                      <p className="text-[16px] font-semibold text-[#1E1E1E]">
                        {dict.emptyCartTitle}
                      </p>
                      <p className="mt-1 text-[13px] text-[#8C8C8C]">
                        {dict.emptyCartSubtitle}
                      </p>
                      <div className="mx-auto mt-5 max-w-xs">
                        <SplitActionPill
                          label={dict.browseMenu}
                          onClick={() => setActiveTab("menu")}
                          rightIcon="chevrons"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="mt-5 space-y-4">
                      {/* Image 3 Cart Line Items */}
                      <div className="divide-y divide-[#F2F2F2]">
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
                          const matchedDish = data.menuItems.find(
                            (m) => m.id === item.menu_item_id,
                          );

                          return (
                            <div
                              key={item.id}
                              className="flex items-center justify-between gap-3 py-3.5 first:pt-1"
                            >
                              <div className="flex min-w-0 flex-1 items-center gap-3">
                                <div className="h-14 w-14 shrink-0 overflow-hidden rounded-full border border-[#EFEFEF] bg-[#F7F7F7]">
                                  <DishVisual
                                    name={item.name_snapshot}
                                    photoUrl={matchedDish?.photo_url}
                                    veg={matchedDish?.veg ?? true}
                                    size="sm"
                                  />
                                </div>

                                <div className="min-w-0 flex-1">
                                  <p className="truncate text-[14px] font-semibold text-[#1E1E1E]">
                                    {item.name_snapshot}
                                    {item.variant ? ` (${item.variant})` : ""}
                                  </p>
                                  <p className="truncate text-[11px] text-[#8C8C8C]">
                                    {dict.addedByPrefix} {who}
                                  </p>
                                  {item.quick_requests.length > 0 && (
                                    <p className="mt-0.5 truncate text-[11px] font-medium text-[#F55905]">
                                      {item.quick_requests.join(" · ")}
                                    </p>
                                  )}
                                  {item.notes && (
                                    <p className="mt-0.5 truncate text-[11px] italic text-[#8C8C8C]">
                                      “{item.notes}”
                                    </p>
                                  )}

                                  {/* Compact Quantity Control */}
                                  <div className="mt-2 inline-flex items-center gap-1 rounded-full border border-[#EBEBEB] bg-[#F7F7F7] p-0.5">
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() =>
                                        handleUpdateQty(item.id, item.qty - 1)
                                      }
                                      aria-label={`Decrease ${item.name_snapshot}`}
                                      className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full bg-white text-[#1E1E1E] shadow-2xs"
                                    >
                                      <Minus className="h-3 w-3" />
                                    </button>
                                    <span className="tabular-nums min-w-5 text-center text-[12px] font-semibold text-[#1E1E1E]">
                                      {item.qty}
                                    </span>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() =>
                                        handleUpdateQty(item.id, item.qty + 1)
                                      }
                                      aria-label={`Increase ${item.name_snapshot}`}
                                      className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full bg-[#1E1E1E] text-white"
                                    >
                                      <Plus className="h-3 w-3" />
                                    </button>
                                  </div>
                                </div>
                              </div>

                              <span className="tabular-nums shrink-0 rounded-full bg-[#F3F3F3] px-3.5 py-1.5 text-[12px] font-semibold text-[#1E1E1E]">
                                {formatRupeesFromPaise(lineTotal)}
                              </span>
                            </div>
                          );
                        })}
                      </div>

                      {/* Image 3 Notched Summary Card */}
                      <NotchedTicketCard
                        lines={[
                          {
                            label: dict.subtotal,
                            value: formatRupeesFromPaise(
                              data.pricing.subtotalPaise,
                            ),
                          },
                          ...data.pricing.appliedDiscounts.map((d) => ({
                            label: d.offerName,
                            value: `-${formatRupeesFromPaise(d.discountPaise)}`,
                            highlight: "discount" as const,
                          })),
                        ]}
                        totalLabel={dict.runningTotal}
                        totalValue={formatRupeesFromPaise(
                          data.pricing.totalPaise,
                        )}
                        badgeText={
                          data.pricing.appliedDiscounts.length > 0
                            ? dict.offersApplied
                            : undefined
                        }
                      />

                      {!canSubmit && (
                        <p className="rounded-2xl border border-[#F55905]/20 bg-[#FFF2EA] px-4 py-3 text-[12px] font-semibold text-[#8A2F07]">
                          {dict.browsingLockedHint}
                        </p>
                      )}

                      {canSubmit && tableState === "in_kitchen" && (
                        <p className="rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-4 py-3 text-[12px] font-medium text-[#5A5A5A]">
                          {dict.inKitchenOrderMoreHint}
                        </p>
                      )}

                      {data.settings.require_table_pin && canSubmit && (
                        <div className="rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] p-3.5">
                          <label
                            htmlFor="guest-table-pin"
                            className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[#8C8C8C]"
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
                            placeholder="••••"
                            className="mt-1.5 min-h-11 w-full rounded-xl border border-[#E5E5E5] bg-white px-3 text-center text-base font-bold tracking-[0.45em] text-[#1E1E1E] focus:border-[#1E1E1E] focus:outline-none"
                          />
                        </div>
                      )}

                      <SplitActionPill
                        label={dict.sendOrder}
                        disabled={
                          !canSubmit ||
                          busy ||
                          (data.settings.require_table_pin &&
                            tablePin.length !== 4)
                        }
                        onClick={handleSendOrder}
                        rightIcon="chevrons"
                      />
                    </div>
                  )}
                </div>
              </motion.div>
            )}

            {activeTab === "status" && (
              <motion.div
                key="tab-status"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.24 }}
                className="mx-auto max-w-2xl space-y-4"
              >
                {data.latestCancelledRound && (
                  <div
                    className="rounded-[24px] border border-rose-200 bg-rose-50 px-4 py-3.5 text-[12px] text-rose-900"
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

                <section className="shadow-card rounded-[32px] border border-[#EFEFEF] bg-white p-5 sm:p-6">
                  <div className="flex items-center justify-between gap-2">
                    <TwoToneHeading
                      as="h2"
                      primary={dict.statusTab}
                      secondary={data.table.label}
                      size="lg"
                    />
                    {data.derivedStatus.isBillRequested && (
                      <span
                        className="rounded-full bg-[#1E1E1E] px-3.5 py-1 text-[11px] font-semibold text-white"
                        data-testid="bill-requested-badge"
                      >
                        {dict.billRequestedBadge}
                      </span>
                    )}
                  </div>

                  {isCafeMode && (
                    <p className="mt-3 rounded-2xl bg-[#F7F7F7] px-3.5 py-2 text-[12px] font-medium text-[#5A5A5A]">
                      {dict.cafeNoWaiterNotice}
                    </p>
                  )}

                  {/* Honest order status steps; queue ETA shown ONLY when Admin enabled it */}
                  <div className="mt-6 space-y-4">
                    {!isCafeMode && (
                      <StatusStep
                        label={dict.waitingForWaiter}
                        active={data.guestStatus === "waiting_for_waiter"}
                        done={
                          data.guestStatus === "in_kitchen" ||
                          data.guestStatus === "served"
                        }
                      />
                    )}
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

                  {data.guestStatus === "in_kitchen" && (
                    <LazyWaitingExperience
                      dict={dict}
                      estimatedMinutes={
                        data.settings.kitchen_queue_eta_enabled
                          ? (data.kitchenQueue?.estimatedMinutes ?? null)
                          : null
                      }
                      onOpenArcade={arcadeAvailable ? handleOpenArcade : undefined}
                    />
                  )}

                  {arcadeAvailable && data.guestStatus !== "in_kitchen" && (
                    <div
                      className="mt-5 flex flex-col items-center justify-between gap-3 rounded-[26px] border border-[#F55905]/20 bg-[#FFF2EA]/85 p-4 text-left text-[#1E1E1E] shadow-2xs sm:flex-row"
                      data-testid="arcade-session-banner"
                    >
                      <div className="min-w-0">
                        <p className="text-[13px] font-semibold tracking-tight text-[#1E1E1E]">
                          {dict.arcadeCardTitle}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[#7A7A7A]">
                          {dict.arcadeCardDesc}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleOpenArcade}
                        className="inline-flex min-h-10 w-full shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full bg-[#1E1E1E] px-4 text-[12px] font-semibold text-white shadow-xs transition hover:bg-[#2A2A2A] sm:w-auto"
                      >
                        <Gamepad2
                          className="h-4 w-4 text-[#F55905]"
                          aria-hidden="true"
                        />
                        <span>{dict.openArcade}</span>
                      </button>
                    </div>
                  )}

                  <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
                    <button
                      type="button"
                      onClick={() => setActiveTab("menu")}
                      className="min-h-12 flex-1 cursor-pointer rounded-full border border-[#E5E5E5] bg-[#F7F7F7] px-4 text-[13px] font-semibold text-[#1E1E1E] transition hover:bg-[#EFEFEF]"
                    >
                      {dict.orderMore}
                    </button>

                    {data.guestStatus === "waiting_for_waiter" && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleCancelOrder}
                        className="min-h-12 flex-1 cursor-pointer rounded-full border border-rose-200 bg-rose-50 px-4 text-[13px] font-semibold text-rose-700 transition hover:bg-rose-100"
                      >
                        {dict.cancelOrder}
                      </button>
                    )}

                    {canRequestBill && (
                      <div className="flex-1">
                        <SplitActionPill
                          label={dict.requestBill}
                          disabled={busy}
                          onClick={handleRequestBill}
                          rightIcon="chevrons"
                        />
                      </div>
                    )}
                  </div>
                </section>
              </motion.div>
            )}

            {activeTab === "bill" && (
              <motion.div
                key="tab-bill"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.24 }}
                className="mx-auto max-w-2xl space-y-4"
              >
                <div className="shadow-card rounded-[34px] border border-[#EFEFEF] bg-white p-5 sm:p-6">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-[22px] font-semibold tracking-[-0.025em] text-[#1E1E1E]">
                      {dict.billTitle}
                    </h2>
                    <span className="rounded-full bg-[#F7F7F7] px-3 py-1 text-[11px] font-semibold text-[#5A5A5A]">
                      {data.table.label}
                    </span>
                  </div>

                  <div className="mt-4 space-y-3">
                    {data.rounds
                      .filter((round) => round.status !== "cancelled")
                      .map((round) => (
                        <section
                          key={round.id}
                          className="rounded-[24px] border border-[#EFEFEF] bg-[#FAFAFA] p-4"
                        >
                          <div className="flex items-center justify-between border-b border-[#EBEBEB] pb-2.5">
                            <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#8C8C8C]">
                              {dict.roundPrefix} {round.round_no}
                            </span>
                            <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold capitalize text-[#1E1E1E] shadow-2xs">
                              {round.status}
                            </span>
                          </div>
                          <ul className="mt-3 space-y-2">
                            {round.items.map((item) => (
                              <li
                                key={item.id}
                                className="flex items-center justify-between gap-3 text-[13px]"
                              >
                                <span className="text-[#1E1E1E]">
                                  <span className="font-semibold">
                                    {item.qty}×
                                  </span>{" "}
                                  {item.name_snapshot}
                                  {item.variant ? ` (${item.variant})` : ""}
                                  {item.added_by === "waiter" && (
                                    <span className="ml-1.5 text-[11px] font-medium text-[#F55905]">
                                      · {dict.addedByPrefix}{" "}
                                      {item.added_by_name ||
                                        dict.waiterDefaultName}
                                    </span>
                                  )}
                                </span>
                                <span className="tabular-nums shrink-0 rounded-full bg-white px-3 py-1 text-[12px] font-semibold text-[#1E1E1E]">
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
                  </div>

                  <div className="mt-4">
                    <NotchedTicketCard
                      lines={[
                        {
                          label: dict.subtotal,
                          value: formatRupeesFromPaise(
                            data.pricing.subtotalPaise,
                          ),
                        },
                        ...data.pricing.appliedDiscounts.map((d) => ({
                          label: d.offerName,
                          value: `-${formatRupeesFromPaise(d.discountPaise)}`,
                          highlight: "discount" as const,
                        })),
                      ]}
                      totalLabel={dict.runningTotal}
                      totalValue={formatRupeesFromPaise(
                        data.pricing.totalPaise,
                      )}
                    />
                  </div>

                  <p className="mt-3 rounded-2xl bg-[#F7F7F7] px-4 py-3 text-[12px] text-[#7A7A7A]">
                    {dict.finalBillNote}
                  </p>

                  {canRequestBill && (
                    <div className="mt-4">
                      <SplitActionPill
                        label={dict.requestBill}
                        disabled={busy}
                        onClick={handleRequestBill}
                        rightIcon="chevrons"
                      />
                    </div>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Temporary Dev-Only Waiter Controls */}
          {devWaiterControlsEnabled && (
            <div className="mx-auto mt-6 max-w-2xl rounded-2xl border border-dashed border-[#D8D8D8] bg-white/70 p-3.5">
              <button
                type="button"
                onClick={() => setDevOpen((o) => !o)}
                className="flex w-full cursor-pointer items-center justify-between text-[12px] font-semibold text-[#5A5A5A]"
              >
                <span>DEV: Waiter Actions (State: {tableState})</span>
                <span>{devOpen ? "▲" : "▼"}</span>
              </button>
              {devOpen && (
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleDevWaiterAction("seat_confirm")}
                    className="min-h-9 rounded-xl border border-[#EBEBEB] bg-white px-2 text-xs font-semibold text-[#1E1E1E]"
                  >
                    1. Seat confirm
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleDevWaiterAction("confirm_order")}
                    className="min-h-9 rounded-xl border border-[#EBEBEB] bg-white px-2 text-xs font-semibold text-[#1E1E1E]"
                  >
                    2. Confirm order
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleDevWaiterAction("mark_served")}
                    className="min-h-9 rounded-xl border border-[#EBEBEB] bg-white px-2 text-xs font-semibold text-[#1E1E1E]"
                  >
                    3. Mark served
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleDevWaiterAction("mark_paid")}
                    className="min-h-9 rounded-xl border border-[#EBEBEB] bg-white px-2 text-xs font-semibold text-[#1E1E1E]"
                  >
                    4. Mark paid
                  </button>
                </div>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Signature Floating Dark Bottom Dock matching Image 4 */}
      <FloatingDock
        dockId="guest-dock"
        items={dockItems}
        activeId={activeDockTab}
        onSelect={setActiveTab}
      />

      {/* Image 1 Smart Search Overlay */}
      <SearchOverlay
        open={searchOpen}
        query={searchQuery}
        onQueryChange={setSearchQuery}
        recentSearches={recentSearches}
        onSelectRecent={(term) => setSearchQuery(term)}
        onCommitSearch={commitRecentSearch}
        results={searchResults}
        locale={locale}
        dict={dict}
        onSelectDish={(dish) => setSelectedDish(dish)}
        onClose={() => setSearchOpen(false)}
      />

      {/* Image 2 Dish Detail / Order Control Sheet */}
      <AnimatePresence>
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
      </AnimatePresence>

      {isArcadeOpen && (
        <LazyGamesArcadeModal
          dict={dict}
          locale={locale}
          onLocaleChange={setLocale}
          sessionId={data.session.id}
          tableLabel={data.table.label}
          guestDisplayName={savedGuestName || dict.guestDefaultName}
          onClose={() => setArcadeOpen(false)}
        />
      )}

      {/* Full-screen blurry backdrop popup when Kitchen marks order Ready */}
      <AnimatePresence>
        {readyNotice && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-5 backdrop-blur-md"
            role="dialog"
            aria-modal="true"
            aria-labelledby="order-ready-dialog-title"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: 12 }}
              transition={{ type: "spring", stiffness: 400, damping: 28 }}
              data-testid="order-ready-banner"
              className="relative w-full max-w-sm rounded-[30px] border border-white/45 bg-white/20 p-[5px] shadow-[0_24px_64px_rgba(0,0,0,0.34)] backdrop-blur-lg"
            >
              <div className="relative rounded-[25px] bg-white px-6 pt-8 pb-6 text-center">
                <button
                  type="button"
                  onClick={() => setReadyNotice(null)}
                  aria-label="Close"
                  className="absolute right-4 top-4 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-[#F3F3F3] text-[#1E1E1E] transition hover:bg-[#EAEAEA]"
                >
                  <X className="h-4 w-4" />
                </button>

                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-600 text-white shadow-[0_10px_24px_rgba(22,163,74,0.28)] ring-8 ring-emerald-50">
                  <Check className="h-8 w-8 stroke-[2.8]" aria-hidden="true" />
                </div>

                <h2
                  id="order-ready-dialog-title"
                  className="mt-5 text-[22px] font-semibold tracking-[-0.025em] text-[#1E1E1E]"
                >
                  {dict.orderReadyTitle}
                </h2>

                <p className="mt-1.5 text-[14px] font-medium text-[#5A5A5A]">
                  {readyNotice.itemsSummary}
                </p>

                <p className="mt-1 text-[12px] text-[#8C8C8C]">
                  {data.table.label} · {dict.roundPrefix} {readyNotice.roundNo} ·{" "}
                  {dict.orderReadySubtitle}
                </p>

                <button
                  type="button"
                  onClick={() => setReadyNotice(null)}
                  className="mt-6 flex min-h-12 w-full cursor-pointer items-center justify-center rounded-full bg-[#1E1E1E] text-[14px] font-semibold text-white shadow-[0_8px_20px_rgba(30,30,30,0.18)] transition hover:bg-[#2A2A2A] active:scale-[0.98]"
                >
                  {dict.okButton}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <ToastBanner message={toast} />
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
    <motion.div
      onClick={onSelect}
      whileHover={{ y: -3 }}
      whileTap={{ scale: 0.975 }}
      transition={{ type: "spring", stiffness: 420, damping: 30 }}
      className="dish-card-stagger shadow-card hover:shadow-card-hover group flex cursor-pointer flex-col justify-between rounded-[24px] border border-[#F0F0F0] bg-white p-3.5 transition-shadow"
    >
      <div>
        {/* Floating Dish Visual matching Image 4 */}
        <div className="relative mx-auto mb-3 flex h-28 w-full items-center justify-center overflow-hidden rounded-[18px] bg-[#FAFAFA] sm:h-32">
          <DishVisual
            name={name}
            photoUrl={dish.photo_url}
            veg={dish.veg}
            size="md"
            className="transition-transform duration-300 group-hover:scale-105"
          />

          {dish.is_signature && (
            <span className="absolute left-2 top-2 rounded-full bg-white/95 px-2 py-0.5 text-[10px] font-semibold text-[#F55905] shadow-2xs">
              ★ {dict.signatureTag}
            </span>
          )}
        </div>

        {/* Title & Subtitle */}
        <h3 className="line-clamp-1 text-[14px] font-semibold tracking-[-0.015em] text-[#1E1E1E]">
          {name}
        </h3>

        <div className="mt-1 flex items-center gap-1.5">
          <DietaryBadge veg={dish.veg} size="xs" />
          <p className="truncate text-[11px] text-[#8C8C8C]">
            {subtitle || spiceLabel || (dish.veg ? "Veg" : "Non-Veg")}
          </p>
        </div>
      </div>

      {/* Bottom Price + Circular Add Button matching Image 4 */}
      <div className="mt-3 flex items-center justify-between gap-2 pt-1">
        <p className="tabular-nums text-[16px] font-bold tracking-[-0.02em] text-[#1E1E1E]">
          {formatRupeesFromPaise(dish.price_paise)}
        </p>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onSelect();
          }}
          aria-label={`+ ${dict.addButtonPrefix}`}
          className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#F3F3F3] text-[#1E1E1E] transition-colors group-hover:bg-[#1E1E1E] group-hover:text-white"
        >
          <Plus className="h-4 w-4 stroke-[2.2]" />
        </button>
      </div>
    </motion.div>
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
    <div className="flex items-center gap-3.5">
      <div
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold transition ${
          done
            ? "bg-emerald-600 text-white"
            : active
              ? "bg-[#F55905] text-white shadow-[0_6px_16px_rgba(245,89,5,0.3)]"
              : "bg-[#F2F2F2] text-[#8C8C8C]"
        }`}
      >
        {done ? (
          <Check className="h-4 w-4 stroke-[2.6]" />
        ) : active ? (
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-white" />
        ) : (
          <span className="h-2 w-2 rounded-full bg-[#CCCCCC]" />
        )}
      </div>
      <div className="flex-1">
        <span
          className={`text-[14px] tracking-[-0.01em] ${
            active
              ? "font-semibold text-[#1E1E1E]"
              : done
                ? "font-medium text-[#5A5A5A]"
                : "font-normal text-[#8C8C8C]"
          }`}
        >
          {label}
        </span>
      </div>
    </div>
  );
}
