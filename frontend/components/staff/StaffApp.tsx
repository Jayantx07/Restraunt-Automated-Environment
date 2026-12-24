"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  Bell,
  Check,
  ChefHat,
  Flame,
  LayoutGrid,
  Leaf,
  LogOut,
  Minus,
  Plus,
  Printer,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { useGsapStagger } from "@/frontend/lib/animations";
import {
  getQuickRefillCandidates,
  type QuickRefillCandidate,
} from "@/backend/lib/quick-refill";
import type {
  StaffBoardBootstrap,
  StaffMenuItemDTO,
  StaffTableDTO,
} from "@/backend/lib/staff-board";
import { createSupabaseBrowserClient } from "@/frontend/lib/supabase/client";
import { OfflineBanner } from "@/frontend/components/OfflineBanner";
import { AppHeader } from "@/frontend/components/ui/AppHeader";
import { DietaryBadge } from "@/frontend/components/ui/DietaryBadge";
import { FloatingDock, type DockItem } from "@/frontend/components/ui/FloatingDock";
import { IconCircleButton } from "@/frontend/components/ui/IconCircleButton";
import { SplitActionPill } from "@/frontend/components/ui/SplitActionPill";
import { ToastBanner } from "@/frontend/components/ui/ToastBanner";
import { TwoToneHeading } from "@/frontend/components/ui/TwoToneHeading";

type StaffFilterTab = "all" | "action" | "kitchen" | "alerts";

interface StaffAppProps {
  initialData: StaffBoardBootstrap;
}

export function StaffApp({ initialData }: StaffAppProps) {
  const router = useRouter();
  const [data, setData] = useState<StaffBoardBootstrap>(initialData);
  const [filterTab, setFilterTab] = useState<StaffFilterTab>("all");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [orderTable, setOrderTable] = useState<StaffTableDTO | null>(null);
  const [orderVegOnly, setOrderVegOnly] = useState(false);
  const [orderSearch, setOrderSearch] = useState("");
  const [draftLines, setDraftLines] = useState<
    Array<{
      menuItemId: string;
      name: string;
      qty: number;
      variant: string | null;
      notes: string;
    }>
  >([]);

  const boardRef = useRef<HTMLDivElement | null>(null);
  const inFlightRefreshRef = useRef(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((curr) => (curr === msg ? null : curr)), 3500);
  }, []);

  const refreshBoard = useCallback(
    async (lite = true) => {
      if (typeof navigator !== "undefined" && !navigator.onLine) return;
      if (inFlightRefreshRef.current) return;
      inFlightRefreshRef.current = true;
      try {
        const res = await fetch(
          lite ? "/api/staff/board?lite=1" : "/api/staff/board",
          { cache: "no-store" },
        );
        if (res.status === 401) {
          router.refresh();
          return;
        }
        if (res.ok) {
          const next = (await res.json()) as StaffBoardBootstrap;
          setData((prev) => ({
            ...next,
            menuCategories:
              next.lite && prev.menuCategories.length > 0
                ? prev.menuCategories
                : next.menuCategories,
            menuItems:
              next.lite && prev.menuItems.length > 0
                ? prev.menuItems
                : next.menuItems,
          }));
        }
      } catch {
        // Ignore transient offline / aborted background polling errors
      } finally {
        inFlightRefreshRef.current = false;
      }
    },
    [router],
  );

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    const channelName = data.realtimeStaffChannel;

    const channel =
      supabase && channelName
        ? supabase
            .channel(channelName)
            .on("broadcast", { event: "sync" }, ({ payload }) => {
              const scope = (payload as { scope?: string } | undefined)?.scope;
              void refreshBoard(scope !== "menu");
            })
            .subscribe()
        : null;

    const timer = setInterval(() => {
      if (document.visibilityState === "visible") {
        void refreshBoard(true);
      }
    }, 20_000);

    const onFocusOrVisible = () => {
      if (document.visibilityState === "visible") {
        void refreshBoard(true);
      }
    };
    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);

    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
      if (supabase && channel) {
        void supabase.removeChannel(channel);
      }
    };
  }, [data.realtimeStaffChannel, refreshBoard]);

  useGsapStagger(boardRef, ".staff-table-card", filterTab);

  async function handleTableAction(
    table: StaffTableDTO,
    action:
      | "seat_confirm"
      | "confirm_order"
      | "cancel_pending"
      | "mark_served"
      | "mark_paid"
      | "clear_table",
    options?: { closeAfterPaid?: boolean },
  ) {
    let reason: string | undefined;
    let confirmUnservedPaid = false;

    if (action === "cancel_pending") {
      const input = window.prompt(
        `Reason for cancelling pending order on Table ${table.table_number}:`,
      );
      if (!input || input.trim().length < 2) {
        showToast("Cancellation reason is required.");
        return;
      }
      reason = input.trim();
    }

    if (action === "mark_paid" && table.derivedStatus.hasUnservedRounds) {
      const ok = window.confirm(
        `Table ${table.table_number} still has unserved rounds. Mark as paid anyway?`,
      );
      if (!ok) return;
      confirmUnservedPaid = true;
    }

    // Optimistic UI update for non-destructive / instant transitions
    const prevSnapshot = data;
    if (action === "seat_confirm") {
      setData((prev) => ({
        ...prev,
        openAlerts: prev.openAlerts.filter(
          (a) => !(a.table_id === table.id && a.type === "scan"),
        ),
        tables: prev.tables.map((t) =>
          t.id === table.id ? { ...t, state: "seated" } : t,
        ),
      }));
    } else if (action === "confirm_order") {
      setData((prev) => ({
        ...prev,
        openAlerts: prev.openAlerts.filter(
          (a) => !(a.table_id === table.id && a.type === "order_pending"),
        ),
        tables: prev.tables.map((t) =>
          t.id === table.id
            ? {
                ...t,
                state: "in_kitchen",
                derivedStatus: {
                  ...t.derivedStatus,
                  status: "in_kitchen",
                  guestStatus: "in_kitchen",
                  hasUnservedRounds: true,
                },
                rounds: t.rounds.map((r) =>
                  r.status === "pending" ? { ...r, status: "confirmed" } : r,
                ),
              }
            : t,
        ),
      }));
    } else if (action === "mark_served") {
      setData((prev) => ({
        ...prev,
        tables: prev.tables.map((t) =>
          t.id === table.id
            ? {
                ...t,
                state: "served",
                derivedStatus: {
                  ...t.derivedStatus,
                  status: "served",
                  guestStatus: "served",
                  hasUnservedRounds: false,
                },
                rounds: t.rounds.map((r) =>
                  r.status === "confirmed" ? { ...r, status: "served" } : r,
                ),
              }
            : t,
        ),
      }));
    } else if (action === "mark_paid") {
      const closed = options?.closeAfterPaid === true;
      setData((prev) => ({
        ...prev,
        openAlerts: prev.openAlerts.filter((a) => a.table_id !== table.id),
        tables: prev.tables.map((t) =>
          t.id === table.id
            ? {
                ...t,
                state: closed ? "empty" : "paid",
                rounds: closed ? [] : t.rounds,
                derivedStatus: {
                  ...t.derivedStatus,
                  isBillRequested: false,
                  isPaid: !closed,
                },
              }
            : t,
        ),
      }));
    } else if (action === "clear_table") {
      setData((prev) => ({
        ...prev,
        openAlerts: prev.openAlerts.filter((a) => a.table_id !== table.id),
        tables: prev.tables.map((t) =>
          t.id === table.id
            ? {
                ...t,
                state: "empty",
                session_id: null,
                table_pin: null,
                rounds: [],
                derivedStatus: {
                  status: "none",
                  guestStatus: null,
                  isBillRequested: false,
                  isPaid: false,
                  hasUnservedRounds: false,
                },
              }
            : t,
        ),
      }));
    }

    setBusyKey(
      options?.closeAfterPaid
        ? `${table.id}:mark_paid_close`
        : `${table.id}:${action}`,
    );
    try {
      const res = await fetch(`/api/staff/tables/${table.id}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          ...(reason ? { reason } : {}),
          ...(confirmUnservedPaid ? { confirmUnservedPaid: true } : {}),
          ...(options?.closeAfterPaid ? { closeAfterPaid: true } : {}),
        }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) {
        setData(prevSnapshot);
        showToast(body.error ?? "Action failed.");
        return;
      }
      showToast(
        action === "confirm_order"
          ? `Table ${table.table_number} confirmed & KOT queued.`
          : action === "cancel_pending"
            ? `Table ${table.table_number} pending order cancelled.`
            : options?.closeAfterPaid || action === "clear_table"
              ? `Table ${table.table_number} closed & ready for next guests.`
              : `Table ${table.table_number} updated.`,
      );
      void refreshBoard(true);
    } finally {
      setBusyKey(null);
    }
  }

  async function handleReprint(jobId: string) {
    setBusyKey(`reprint:${jobId}`);
    try {
      const res = await fetch(`/api/staff/print-jobs/${jobId}/reprint`, {
        method: "POST",
      });
      if (!res.ok) {
        showToast("Could not queue reprint.");
        return;
      }
      showToast("Reprint ticket sent to /station.");
      await refreshBoard();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleManualSent(jobId: string) {
    setBusyKey(`manual:${jobId}`);
    try {
      const res = await fetch(`/api/staff/print-jobs/${jobId}/manual-sent`, {
        method: "POST",
      });
      if (!res.ok) {
        showToast("Could not update ticket.");
        return;
      }
      showToast("Marked: Sent to kitchen manually.");
      await refreshBoard();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleClaimAlert(alertId: string) {
    // Instant optimistic UI update so clicking "I am going" reacts in 0ms
    const prevSnapshot = data;
    setData((prev) => ({
      ...prev,
      openAlerts: prev.openAlerts.map((a) =>
        a.id === alertId
          ? { ...a, claimed_by_staff_id: prev.staff.staffId }
          : a,
      ),
    }));
    showToast("Alert claimed.");

    try {
      const res = await fetch(`/api/staff/alerts/${alertId}/claim`, {
        method: "POST",
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) {
        setData(prevSnapshot);
        showToast(body.error ?? "Alert already claimed.");
        void refreshBoard(true);
        return;
      }
      void refreshBoard(true);
    } catch {
      setData(prevSnapshot);
      showToast("Network error — could not claim alert.");
    }
  }

  async function handleQuickRefill(
    table: StaffTableDTO,
    candidate: QuickRefillCandidate,
    qty: number,
  ) {
    setBusyKey(`refill:${table.id}:${candidate.menuItemId}:${qty}`);
    try {
      const res = await fetch(`/api/staff/tables/${table.id}/order`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source: "quick_refill",
          items: [
            {
              menuItemId: candidate.menuItemId,
              qty,
              variant: candidate.variant,
            },
          ],
        }),
      });
      const body = (await res.json()) as { error?: string; roundNo?: number };
      if (!res.ok) {
        showToast(body.error ?? "Could not add quick refill.");
        return;
      }
      showToast(
        `Added +${qty} ${candidate.name} (Round ${body.roundNo ?? ""}) to Kitchen.`,
      );
      await refreshBoard();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleRemoveItem(
    roundId: string,
    roundStatus: string,
    itemId: string,
    itemName: string,
  ) {
    const needsReason =
      roundStatus === "confirmed" || roundStatus === "served";
    let reason: string | undefined;
    if (needsReason) {
      const entered = window.prompt(
        `Reason for removing "${itemName}" after kitchen confirmation:`,
      );
      if (entered === null) return;
      reason = entered.trim();
    }
    setBusyKey(`remove:${itemId}`);
    try {
      const res = await fetch(
        `/api/staff/rounds/${roundId}/items/${itemId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ newQty: 0, ...(reason ? { reason } : {}) }),
        },
      );
      const body = (await res.json()) as { error?: string };
      if (!res.ok) {
        showToast(body.error ?? "Could not remove item.");
        return;
      }
      showToast(`Removed ${itemName}.`);
      await refreshBoard();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleLogout() {
    await fetch("/api/staff/logout", { method: "POST" });
    router.refresh();
  }

  const actionNeededCount = useMemo(
    () =>
      data.tables.filter(
        (t) =>
          t.state === "scanned" ||
          t.state === "order_pending" ||
          t.state === "bill_requested" ||
          t.derivedStatus.isBillRequested,
      ).length,
    [data.tables],
  );

  const visibleTables = useMemo(() => {
    if (filterTab === "action") {
      return data.tables.filter(
        (t) =>
          t.state === "scanned" ||
          t.state === "order_pending" ||
          t.state === "bill_requested" ||
          t.derivedStatus.isBillRequested ||
          t.state === "paid",
      );
    }
    if (filterTab === "kitchen") {
      return data.tables.filter(
        (t) =>
          t.state === "in_kitchen" ||
          t.state === "served" ||
          t.derivedStatus.status === "in_kitchen",
      );
    }
    return data.tables;
  }, [data.tables, filterTab]);

  const dockItems: DockItem<StaffFilterTab>[] = [
    {
      id: "all",
      label: "All Tables",
      icon: <LayoutGrid className="h-[18px] w-[18px] stroke-[1.9]" />,
    },
    {
      id: "action",
      label: "Action",
      icon: <Sparkles className="h-[18px] w-[18px] stroke-[1.9]" />,
      badgeCount: actionNeededCount,
    },
    {
      id: "kitchen",
      label: "Kitchen",
      icon: <Flame className="h-[18px] w-[18px] stroke-[1.9]" />,
    },
    {
      id: "alerts",
      label: "Alerts",
      icon: <Bell className="h-[18px] w-[18px] stroke-[1.9]" />,
      badgeCount: data.openAlerts.length,
    },
  ];

  return (
    <div className="min-h-screen bg-[#F7F7F7] pb-28 text-[#1E1E1E]">
      <OfflineBanner variant="staff" />

      <div className="mx-auto w-full max-w-md px-4 pt-4 md:max-w-4xl md:px-6 lg:max-w-6xl">
        {/* Top Header */}
        <AppHeader
          title={data.staff.restaurantName}
          subtitle={`Waiter: ${data.staff.name}`}
          avatarFallback={data.staff.name}
          rightActions={
            <>
              <Link href="/kitchen">
                <IconCircleButton
                  aria-label="Kitchen Screen"
                  title="Kitchen Screen"
                  variant="light"
                  size="sm"
                >
                  <ChefHat className="h-4 w-4" />
                </IconCircleButton>
              </Link>
              <Link href="/station">
                <IconCircleButton
                  aria-label="KOT Print Station"
                  title="KOT Print Station"
                  variant="light"
                  size="sm"
                >
                  <Printer className="h-4 w-4" />
                </IconCircleButton>
              </Link>
              <IconCircleButton
                onClick={() => void handleLogout()}
                aria-label="Sign out"
                title="Sign out"
                variant="light"
                size="sm"
              >
                <LogOut className="h-4 w-4" />
              </IconCircleButton>
            </>
          }
        />

        {/* Hero Summary */}
        <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
          <TwoToneHeading
            as="h1"
            primary="Floor"
            secondary={`Live · ${data.tables.length} Tables`}
            size="xl"
          />

          <div className="flex items-center gap-2">
            <span className="rounded-full border border-[#EBEBEB] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#5A5A5A]">
              {data.kitchenMode === "screen_only"
                ? "Screen Mode"
                : "80mm Thermal KOT"}
            </span>
          </div>
        </div>

        <main className="mt-4 space-y-4">
          {/* Printer Offline Warning */}
          {data.kitchenMode === "thermal_printer" && data.stationOffline && (
            <div className="rounded-[24px] border border-rose-200 bg-rose-50 p-4 text-[12px] text-rose-900">
              <p className="font-bold">Print station is offline</p>
              <p className="mt-0.5">
                Open <code>/station</code> on the counter tablet/PC, or tell the
                cook in person and tap &ldquo;Sent to kitchen manually&rdquo;.
              </p>
            </div>
          )}

          {/* Open Alerts Feed */}
          {data.openAlerts.length > 0 && (
            <section className="rounded-[28px] border border-[#F55905]/25 bg-[#FFF2EA] p-4 shadow-[0_8px_24px_rgba(245,89,5,0.08)]">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-[0.06em] text-[#8A2F07]">
                  <Bell className="h-3.5 w-3.5 text-[#F55905]" />
                  Open Alerts ({data.openAlerts.length})
                </h2>
              </div>

              <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {data.openAlerts.map((alert) => (
                  <li
                    key={alert.id}
                    className="flex items-center justify-between gap-2 rounded-2xl bg-white px-3.5 py-2.5 text-[12px] shadow-2xs"
                  >
                    <div>
                      <span className="font-bold text-[#1E1E1E]">
                        Table {alert.table_number}
                      </span>{" "}
                      <span className="text-[#8C8C8C]">
                        · {alert.type.replace(/_/g, " ")}
                      </span>
                    </div>
                    {alert.claimed_by_staff_id ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700">
                        <Check className="h-3 w-3" />
                        Claimed
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={busyKey !== null}
                        onClick={() => void handleClaimAlert(alert.id)}
                        className="min-h-8 cursor-pointer rounded-full bg-[#F55905] px-3.5 text-[11px] font-semibold text-white shadow-2xs transition hover:bg-[#CF4409]"
                      >
                        I am going
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {filterTab === "alerts" && data.openAlerts.length === 0 && (
            <div className="shadow-card rounded-[28px] border border-[#EFEFEF] bg-white p-8 text-center text-[13px] text-[#8C8C8C]">
              All guest alerts are cleared right now.
            </div>
          )}

          {/* Table Cards Grid */}
          {filterTab !== "alerts" && (
            <div
              ref={boardRef}
              className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3"
            >
              {visibleTables.map((table) => {
                const derived = table.derivedStatus;
                const statusLabel =
                  derived.status === "waiting_for_waiter"
                    ? "Waiting for waiter"
                    : derived.status === "in_kitchen"
                      ? "In kitchen"
                      : derived.status === "served"
                        ? "Served"
                        : table.state.replace(/_/g, " ");

                const isPending = derived.status === "waiting_for_waiter";
                const isCooking = derived.status === "in_kitchen";
                const isServed = derived.status === "served";

                const cardBorderClass = isPending
                  ? "border-[#F55905]/45 ring-2 ring-[#F55905]/10"
                  : isCooking
                    ? "border-[#FFB800]/60"
                    : isServed
                      ? "border-emerald-300"
                      : "border-[#EFEFEF]";

                const pillClass = isPending
                  ? "bg-[#FFF2EA] text-[#F55905]"
                  : isCooking
                    ? "bg-amber-50 text-amber-800"
                    : isServed
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-[#F3F3F3] text-[#5A5A5A]";

                return (
                  <section
                    key={table.id}
                    className={`staff-table-card shadow-card flex flex-col justify-between rounded-[28px] border bg-white p-4 sm:p-5 ${cardBorderClass}`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h2 className="text-[19px] font-semibold tracking-[-0.02em] text-[#1E1E1E]">
                            Table {table.table_number}
                          </h2>
                          <p className="text-[12px] text-[#8C8C8C]">
                            {table.label}
                            {data.requireTablePin && table.table_pin
                              ? ` · PIN: ${table.table_pin}`
                              : ""}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <span
                            className={`rounded-full px-3 py-1 text-[11px] font-semibold uppercase ${pillClass}`}
                          >
                            {statusLabel}
                          </span>
                          {derived.isBillRequested && (
                            <span className="rounded-full bg-[#1E1E1E] px-2.5 py-1 text-[10px] font-bold uppercase text-white">
                              Bill requested
                            </span>
                          )}
                          {derived.isPaid && (
                            <span className="rounded-full bg-emerald-600 px-2.5 py-1 text-[10px] font-bold uppercase text-white">
                              Paid
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Table State Actions */}
                      <div className="mt-4 flex flex-wrap gap-2">
                        {(table.state === "empty" ||
                          table.state === "scanned") && (
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() =>
                              void handleTableAction(table, "seat_confirm")
                            }
                            className="min-h-10 cursor-pointer rounded-full bg-[#1E1E1E] px-4 text-[12px] font-semibold text-white transition hover:bg-[#2B2B2B]"
                          >
                            Confirm Seat
                          </button>
                        )}

                        {table.state === "order_pending" && (
                          <>
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() =>
                                void handleTableAction(table, "confirm_order")
                              }
                              className="min-h-10 cursor-pointer rounded-full bg-[#F55905] px-4 text-[12px] font-semibold text-white shadow-[0_6px_16px_rgba(245,89,5,0.25)] transition hover:bg-[#CF4409]"
                            >
                              {data.kitchenMode === "screen_only"
                                ? "Confirm Order to Kitchen"
                                : "Confirm Order & Print KOT"}
                            </button>
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() =>
                                void handleTableAction(table, "cancel_pending")
                              }
                              className="min-h-10 cursor-pointer rounded-full border border-rose-200 bg-rose-50 px-3.5 text-[12px] font-semibold text-rose-700 transition hover:bg-rose-100"
                            >
                              Cancel Pending
                            </button>
                          </>
                        )}

                        {(table.state === "in_kitchen" ||
                          derived.status === "in_kitchen") &&
                          table.state !== "paid" && (
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() =>
                                void handleTableAction(table, "mark_served")
                              }
                              className="min-h-10 cursor-pointer rounded-full bg-emerald-600 px-4 text-[12px] font-semibold text-white transition hover:bg-emerald-700"
                            >
                              Mark Served
                            </button>
                          )}

                        {(table.state === "in_kitchen" ||
                          table.state === "served" ||
                          table.state === "bill_requested") && (
                          <>
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() =>
                                void handleTableAction(table, "mark_paid")
                              }
                              className="min-h-10 cursor-pointer rounded-full bg-[#1E1E1E] px-4 text-[12px] font-semibold text-white transition hover:bg-[#2B2B2B]"
                            >
                              Mark Paid
                            </button>
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() =>
                                void handleTableAction(table, "mark_paid", {
                                  closeAfterPaid: true,
                                })
                              }
                              className="min-h-10 cursor-pointer rounded-full border border-emerald-200 bg-emerald-50 px-3.5 text-[12px] font-semibold text-emerald-700 transition hover:bg-emerald-100"
                            >
                              Paid &amp; Close Table
                            </button>
                          </>
                        )}

                        {(table.state === "paid" ||
                          table.state === "seated" ||
                          table.state === "scanned") && (
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() =>
                              void handleTableAction(table, "clear_table")
                            }
                            className="min-h-10 cursor-pointer rounded-full border border-[#E5E5E5] bg-[#F7F7F7] px-4 text-[12px] font-semibold text-[#1E1E1E] transition hover:bg-[#EFEFEF]"
                          >
                            {table.state === "paid"
                              ? "Clear Table (End Session)"
                              : "Clear Table"}
                          </button>
                        )}

                        {table.state !== "paid" &&
                          table.state !== "bill_requested" && (
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() => {
                                setOrderTable(table);
                                setOrderVegOnly(false);
                                setOrderSearch("");
                                setDraftLines([]);
                              }}
                              className="min-h-10 cursor-pointer rounded-full border border-[#F55905]/30 bg-[#FFF2EA] px-4 text-[12px] font-semibold text-[#F55905] transition hover:bg-[#FFE6D6]"
                            >
                              + Add / Repeat Order
                            </button>
                          )}
                      </div>

                      {/* 1-Tap Quick Refill Bar */}
                      {(table.state === "in_kitchen" ||
                        table.state === "served" ||
                        derived.status === "in_kitchen") &&
                        table.state !== "paid" &&
                        table.state !== "bill_requested" &&
                        (() => {
                          const refillCandidates = getQuickRefillCandidates(
                            table.rounds,
                            data.menuItems,
                            data.menuCategories,
                          );
                          if (refillCandidates.length === 0) return null;
                          return (
                            <div
                              data-testid={`quick-refill-table-${table.table_number}`}
                              className="mt-4 rounded-2xl border border-[#F55905]/20 bg-[#FFF2EA]/60 p-3"
                            >
                              <p className="text-[10px] font-bold uppercase tracking-[0.06em] text-[#8A2F07]">
                                Quick Refill (1-Tap to Kitchen)
                              </p>
                              <div className="mt-2 space-y-2">
                                {refillCandidates.map((cand) => (
                                  <div
                                    key={`${cand.menuItemId}-${cand.variant ?? "std"}`}
                                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 shadow-2xs"
                                  >
                                    <span className="text-[12px] font-semibold text-[#1E1E1E]">
                                      {cand.name}
                                      {cand.variant ? ` (${cand.variant})` : ""}
                                    </span>
                                    <div className="flex items-center gap-1">
                                      {[1, 2, 4, 6].map((qty) => (
                                        <button
                                          key={qty}
                                          type="button"
                                          disabled={busyKey !== null}
                                          onClick={() =>
                                            void handleQuickRefill(
                                              table,
                                              cand,
                                              qty,
                                            )
                                          }
                                          className="min-h-7 cursor-pointer rounded-full bg-[#1E1E1E] px-2.5 text-[11px] font-bold text-white transition hover:bg-[#F55905] disabled:opacity-50"
                                        >
                                          +{qty}
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          );
                        })()}
                    </div>

                    {/* Rounds & KOT Print Job Status */}
                    {table.rounds.length > 0 && (
                      <div className="mt-4 space-y-2.5 border-t border-[#F0F0F0] pt-3">
                        {table.rounds.map((round) => {
                          const isThermalMode =
                            data.kitchenMode === "thermal_printer";
                          const job = round.latest_print_job;
                          const showNotPrintedAlert =
                            isThermalMode &&
                            job &&
                            (job.status === "failed" ||
                              (job.status === "queued" && data.stationOffline));

                          return (
                            <div
                              key={round.id}
                              className="rounded-xl border border-[#EBEBEB] bg-[#F7F7F7] p-3"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <p className="text-[12px] font-bold text-[#1E1E1E]">
                                  Round {round.round_no} · {round.status}
                                </p>

                                {isThermalMode && job ? (
                                  <span
                                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                                      job.status === "printed"
                                        ? "bg-emerald-100 text-emerald-800"
                                        : job.status === "manual_sent"
                                          ? "bg-sky-100 text-sky-800"
                                          : showNotPrintedAlert
                                            ? "bg-rose-600 text-white"
                                            : "bg-[#FFF2EA] text-[#F55905]"
                                    }`}
                                  >
                                    {job.status === "printed"
                                      ? "Printed"
                                      : job.status === "manual_sent"
                                        ? "Sent manually"
                                        : showNotPrintedAlert
                                          ? "Not printed - retry"
                                          : "Waiting"}
                                  </span>
                                ) : (
                                  <span
                                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                                      round.status === "served"
                                        ? "bg-emerald-100 text-emerald-800"
                                        : round.status === "confirmed"
                                          ? "bg-[#FFF2EA] text-[#F55905]"
                                          : round.status === "cancelled"
                                            ? "bg-rose-100 text-rose-700"
                                            : "bg-white text-[#5A5A5A]"
                                    }`}
                                  >
                                    {round.status === "confirmed"
                                      ? "In Kitchen"
                                      : round.status === "served"
                                        ? "Served"
                                        : round.status === "cancelled"
                                          ? "Cancelled"
                                          : "Waiting"}
                                  </span>
                                )}
                              </div>

                              <ul className="mt-2 space-y-1.5 text-[12px] text-[#5A5A5A]">
                                {round.items.map((item) => (
                                  <li
                                    key={item.id}
                                    className="flex items-center justify-between gap-2"
                                  >
                                    <span className="text-[#1E1E1E]">
                                      {item.qty}× {item.name_snapshot}
                                      {item.variant
                                        ? ` (${item.variant})`
                                        : ""}
                                      {item.notes ? ` — ${item.notes}` : ""}
                                    </span>
                                    <button
                                      type="button"
                                      disabled={busyKey !== null}
                                      onClick={() =>
                                        void handleRemoveItem(
                                          round.id,
                                          round.status,
                                          item.id,
                                          item.name_snapshot,
                                        )
                                      }
                                      className="shrink-0 cursor-pointer rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[10px] font-semibold text-rose-700 hover:bg-rose-100"
                                    >
                                      Remove
                                    </button>
                                  </li>
                                ))}
                              </ul>

                              {isThermalMode && job && (
                                <div className="mt-2.5 flex flex-wrap gap-2">
                                  <button
                                    type="button"
                                    disabled={busyKey !== null}
                                    onClick={() => void handleReprint(job.id)}
                                    className="min-h-8 cursor-pointer rounded-full border border-[#E5E5E5] bg-white px-3 text-[11px] font-semibold text-[#1E1E1E]"
                                  >
                                    {showNotPrintedAlert
                                      ? "Retry Print"
                                      : "Reprint"}
                                  </button>

                                  {(job.status === "queued" ||
                                    job.status === "failed") && (
                                    <button
                                      type="button"
                                      disabled={busyKey !== null}
                                      onClick={() =>
                                        void handleManualSent(job.id)
                                      }
                                      className="min-h-8 cursor-pointer rounded-full border border-[#F55905]/30 bg-[#FFF2EA] px-3 text-[11px] font-semibold text-[#8A2F07]"
                                    >
                                      Sent to kitchen manually
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          )}
        </main>
      </div>

      {/* Floating Dock for Waiter Navigation */}
      <FloatingDock
        dockId="staff-dock"
        items={dockItems}
        activeId={filterTab}
        onSelect={setFilterTab}
      />

      <AnimatePresence>
        {orderTable && (
          <WaiterOrderModal
            table={orderTable}
            menuItems={data.menuItems}
            kitchenMode={data.kitchenMode}
            vegOnly={orderVegOnly}
            onToggleVeg={() => setOrderVegOnly((v) => !v)}
            search={orderSearch}
            onSearchChange={setOrderSearch}
            draftLines={draftLines}
            setDraftLines={setDraftLines}
            busy={busyKey === `order:${orderTable.id}`}
            onClose={() => setOrderTable(null)}
            onConfirm={async () => {
              if (draftLines.length === 0) return;
              setBusyKey(`order:${orderTable.id}`);
              try {
                const res = await fetch(
                  `/api/staff/tables/${orderTable.id}/order`,
                  {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      items: draftLines.map((l) => ({
                        menuItemId: l.menuItemId,
                        qty: l.qty,
                        variant: l.variant,
                        notes: l.notes.trim() || null,
                      })),
                    }),
                  },
                );
                const body = (await res.json().catch(() => ({}))) as {
                  error?: string;
                };
                if (!res.ok) {
                  showToast(body.error ?? "Could not confirm order.");
                  return;
                }
                showToast(
                  `Table ${orderTable.table_number} round confirmed & KOT queued.`,
                );
                setOrderTable(null);
                await refreshBoard();
              } finally {
                setBusyKey(null);
              }
            }}
          />
        )}
      </AnimatePresence>

      <ToastBanner message={toast} />
    </div>
  );
}

interface WaiterDraftLine {
  menuItemId: string;
  name: string;
  qty: number;
  variant: string | null;
  notes: string;
}

function WaiterOrderModal({
  table,
  menuItems,
  kitchenMode,
  vegOnly,
  onToggleVeg,
  search,
  onSearchChange,
  draftLines,
  setDraftLines,
  busy,
  onClose,
  onConfirm,
}: {
  table: StaffTableDTO;
  menuItems: StaffMenuItemDTO[];
  kitchenMode: "screen_only" | "thermal_printer";
  vegOnly: boolean;
  onToggleVeg: () => void;
  search: string;
  onSearchChange: (v: string) => void;
  draftLines: WaiterDraftLine[];
  setDraftLines: React.Dispatch<React.SetStateAction<WaiterDraftLine[]>>;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  const [selectedVariants, setSelectedVariants] = useState<
    Record<string, string>
  >({});

  const filtered = menuItems.filter((m) => {
    if (vegOnly && !m.veg) return false;
    if (
      search.trim().length > 0 &&
      !m.name_en.toLowerCase().includes(search.trim().toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  const addDish = (item: StaffMenuItemDTO) => {
    const variant =
      item.variants.length > 0
        ? (selectedVariants[item.id] ?? item.variants[0]?.name_en ?? null)
        : null;

    setDraftLines((prev) => {
      const idx = prev.findIndex(
        (l) => l.menuItemId === item.id && l.variant === variant,
      );
      if (idx >= 0) {
        return prev.map((l, i) => (i === idx ? { ...l, qty: l.qty + 1 } : l));
      }
      return [
        ...prev,
        {
          menuItemId: item.id,
          name: item.name_en,
          qty: 1,
          variant,
          notes: "",
        },
      ];
    });
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#1E1E1E]/50 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Order for Table ${table.table_number}`}
    >
      <motion.div
        initial={{ y: 36, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 36, opacity: 0 }}
        transition={{ type: "spring", stiffness: 400, damping: 32 }}
        className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-t-[36px] bg-white p-5 shadow-xl sm:rounded-[36px]"
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#E5E5E5] sm:hidden" />

        <div className="flex items-center justify-between gap-2 border-b border-[#F0F0F0] pb-3.5">
          <div>
            <h3 className="text-[17px] font-semibold tracking-[-0.015em] text-[#1E1E1E]">
              Table {table.table_number} · Add / Repeat Order
            </h3>
            <p className="text-[12px] text-[#8C8C8C]">
              {kitchenMode === "screen_only"
                ? "Dishes added here confirm directly to the Kitchen screen."
                : "Dishes added here confirm directly to kitchen & print KOT."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-[#F3F3F3] text-[#1E1E1E] hover:bg-[#EAEAEA]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8C8C8C]" />
            <input
              type="search"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search dish (e.g. Butter Naan)..."
              className="min-h-11 w-full rounded-full border border-[#EBEBEB] bg-[#F7F7F7] pl-9 pr-3 text-[13px] text-[#1E1E1E] focus:border-[#1E1E1E] focus:bg-white focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={onToggleVeg}
            className={`inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-[12px] font-semibold ${
              vegOnly
                ? "border-emerald-600 bg-emerald-50 text-emerald-800"
                : "border-[#EBEBEB] bg-[#F7F7F7] text-[#5A5A5A]"
            }`}
          >
            <Leaf className="h-3.5 w-3.5" />
            <span>Veg only</span>
          </button>
        </div>

        <div className="mt-3 flex-1 space-y-2 overflow-y-auto pr-1">
          {filtered.map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between gap-2 rounded-2xl border border-[#EFEFEF] bg-[#FAFAFA] px-3.5 py-2.5"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <DietaryBadge veg={item.veg} size="xs" />
                  <p className="truncate text-[13px] font-semibold text-[#1E1E1E]">
                    {item.name_en}
                  </p>
                </div>
                {item.variants.length > 0 && (
                  <select
                    value={
                      selectedVariants[item.id] ??
                      item.variants[0]?.name_en ??
                      ""
                    }
                    onChange={(e) =>
                      setSelectedVariants((prev) => ({
                        ...prev,
                        [item.id]: e.target.value,
                      }))
                    }
                    className="mt-1.5 rounded-full border border-[#E5E5E5] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#1E1E1E]"
                  >
                    {item.variants.map((v) => (
                      <option key={v.name_en} value={v.name_en}>
                        {v.name_en}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <button
                type="button"
                onClick={() => addDish(item)}
                className="min-h-9 shrink-0 cursor-pointer rounded-full bg-[#1E1E1E] px-3.5 text-[12px] font-semibold text-white transition hover:bg-[#F55905]"
              >
                + Add
              </button>
            </div>
          ))}
        </div>

        {draftLines.length > 0 && (
          <div className="mt-3 max-h-40 space-y-2 overflow-y-auto border-t border-[#F0F0F0] pt-3">
            {draftLines.map((line, idx) => (
              <div
                key={`${line.menuItemId}-${line.variant ?? "std"}`}
                className="space-y-1.5 rounded-2xl bg-[#F7F7F7] p-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-bold text-[#1E1E1E]">
                    {line.qty}× {line.name}
                    {line.variant ? ` (${line.variant})` : ""}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setDraftLines((prev) =>
                          prev
                            .map((l, i) =>
                              i === idx ? { ...l, qty: l.qty - 1 } : l,
                            )
                            .filter((l) => l.qty > 0),
                        )
                      }
                      className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-[#E5E5E5] bg-white text-[#1E1E1E]"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDraftLines((prev) =>
                          prev.map((l, i) =>
                            i === idx ? { ...l, qty: l.qty + 1 } : l,
                          ),
                        )
                      }
                      className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-[#1E1E1E] text-white"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  value={line.notes}
                  onChange={(e) =>
                    setDraftLines((prev) =>
                      prev.map((l, i) =>
                        i === idx ? { ...l, notes: e.target.value } : l,
                      ),
                    )
                  }
                  placeholder="Kitchen note (optional)"
                  className="w-full rounded-xl border border-[#EBEBEB] bg-white px-2.5 py-1.5 text-[12px] text-[#1E1E1E]"
                />
              </div>
            ))}
          </div>
        )}

        <div className="mt-4">
          <SplitActionPill
            disabled={draftLines.length === 0 || busy}
            onClick={() => void onConfirm()}
            label={
              busy
                ? "Confirming..."
                : kitchenMode === "screen_only"
                  ? "Confirm Round to Kitchen"
                  : "Confirm Round & Print KOT"
            }
            rightIcon="chevrons"
          />
        </div>
      </motion.div>
    </motion.div>
  );
}
