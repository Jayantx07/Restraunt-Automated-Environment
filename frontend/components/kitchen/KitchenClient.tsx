"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  CheckCircle2,
  ChefHat,
  Clock,
  Flame,
  LayoutGrid,
  Layers,
  LogOut,
  RefreshCw,
} from "lucide-react";
import type {
  KitchenBoardBootstrap,
  KitchenOrderCardDTO,
} from "@/backend/lib/kitchen-data";
import { AppHeader } from "@/frontend/components/ui/AppHeader";
import { DietaryBadge } from "@/frontend/components/ui/DietaryBadge";
import { IconCircleButton } from "@/frontend/components/ui/IconCircleButton";
import { ToastBanner } from "@/frontend/components/ui/ToastBanner";
import { TwoToneHeading } from "@/frontend/components/ui/TwoToneHeading";
import { createSupabaseBrowserClient } from "@/frontend/lib/supabase/client";

type KitchenViewTab = "tables" | "batches" | "ready";

interface KitchenClientProps {
  initialData: KitchenBoardBootstrap;
}

function formatElapsed(confirmedAt: string, nowMs: number): string {
  const diffMin = Math.max(
    0,
    Math.floor((nowMs - new Date(confirmedAt).getTime()) / 60_000),
  );
  if (diffMin < 1) return "Just now";
  return `${diffMin}m ago`;
}

export function KitchenClient({ initialData }: KitchenClientProps) {
  const router = useRouter();
  const [data, setData] = useState<KitchenBoardBootstrap>(initialData);
  const [viewTab, setViewTab] = useState<KitchenViewTab>("tables");
  const [markingId, setMarkingId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((curr) => (curr === msg ? null : curr)), 3500);
  }, []);

  const refreshBoard = useCallback(async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    try {
      const res = await fetch("/api/kitchen/board", { cache: "no-store" });
      if (res.status === 401) {
        router.refresh();
        return;
      }
      if (res.ok) {
        const next = (await res.json()) as KitchenBoardBootstrap;
        setData(next);
        setNowMs(Date.now());
      }
    } catch {
      // Ignore transient offline errors
    }
  }, [router]);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    const channelName = data.realtimeStaffChannel;
    const channel =
      supabase && channelName
        ? supabase
            .channel(channelName)
            .on("broadcast", { event: "sync" }, () => {
              void refreshBoard();
            })
            .subscribe()
        : null;

    const backupTimer = setInterval(() => {
      void refreshBoard();
    }, 20_000);

    const clockTimer = setInterval(() => {
      setNowMs(Date.now());
    }, 15_000);

    const onFocusOrVisible = () => {
      if (document.visibilityState === "visible") {
        void refreshBoard();
      }
    };
    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);

    return () => {
      clearInterval(backupTimer);
      clearInterval(clockTimer);
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
      if (supabase && channel) {
        void supabase.removeChannel(channel);
      }
    };
  }, [data.realtimeStaffChannel, refreshBoard]);

  async function handleMarkReady(order: KitchenOrderCardDTO) {
    // Optimistic UI update: immediately move round out of activeOrders
    const optimisticNow = new Date().toISOString();
    setMarkingId(order.round_id);
    setData((prev) => ({
      ...prev,
      activeOrders: prev.activeOrders.filter(
        (o) => o.round_id !== order.round_id,
      ),
      recentlyReadyOrders: [
        { ...order, status: "served" as const, served_at: optimisticNow },
        ...prev.recentlyReadyOrders,
      ].slice(0, 12),
    }));

    try {
      const res = await fetch(
        `/api/kitchen/rounds/${encodeURIComponent(order.round_id)}/ready`,
        { method: "POST" },
      );
      const body = (await res.json().catch(() => ({}))) as {
        error?: string;
        itemsSummary?: string;
      };
      if (!res.ok) {
        showToast(body.error ?? "Could not mark order ready.");
        await refreshBoard();
        return;
      }
      showToast(
        `Table ${order.table_number} (${body.itemsSummary ?? `Round ${order.round_no}`}) marked ready — guest notified!`,
      );
      void refreshBoard();
    } catch {
      showToast("Network unavailable — could not mark ready.");
      await refreshBoard();
    } finally {
      setMarkingId(null);
    }
  }

  async function handleLogout() {
    await fetch("/api/staff/logout", { method: "POST" }).catch(() => {});
    router.refresh();
  }

  const totalPendingItems = useMemo(
    () =>
      data.activeOrders.reduce(
        (sum, o) => sum + o.items.reduce((s, i) => s + i.qty, 0),
        0,
      ),
    [data.activeOrders],
  );

  const liveBatches = useMemo(() => {
    return data.batches.map((b) => {
      const elapsedMin = Math.max(
        0,
        (nowMs - new Date(b.earliestConfirmedAt).getTime()) / 60_000,
      );
      const remainingMinutes = Math.max(
        1,
        Math.ceil(b.prepTimeMinutes - elapsedMin),
      );
      return { ...b, remainingMinutes };
    });
  }, [data.batches, nowMs]);

  return (
    <div className="min-h-screen bg-[#F7F7F7] pb-20 text-[#1E1E1E]">
      <div className="mx-auto w-full max-w-6xl px-4 pt-4 sm:px-6">
        <AppHeader
          title={`${data.restaurant.name} · Kitchen`}
          subtitle={`${data.actor.name} · ${
            data.serviceMode === "cafe_direct"
              ? "Cafe Direct-to-Kitchen"
              : "Waiter-Confirmed Orders"
          }`}
          avatarFallback={data.restaurant.name}
          rightActions={
            <>
              <span className="hidden items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-[11px] font-semibold text-emerald-700 sm:inline-flex">
                <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-600" />
                Live Sync
              </span>
              <Link href="/admin">
                <IconCircleButton
                  aria-label="Admin Dashboard"
                  title="Admin Dashboard"
                  variant="light"
                  size="sm"
                >
                  <LayoutGrid className="h-4 w-4" />
                </IconCircleButton>
              </Link>
              <IconCircleButton
                onClick={() => void refreshBoard()}
                aria-label="Refresh"
                title="Refresh"
                variant="light"
                size="sm"
              >
                <RefreshCw className="h-4 w-4" />
              </IconCircleButton>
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

        <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
          <TwoToneHeading
            as="h1"
            primary="Kitchen"
            secondary={`Live · ${data.activeOrders.length} ${
              data.activeOrders.length === 1 ? "Order" : "Orders"
            }`}
            size="xl"
          />

          <div className="flex flex-wrap items-center gap-2">
            {data.kitchenQueueEtaEnabled && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F55905]/25 bg-[#FFF2EA] px-3 py-1.5 text-[11px] font-semibold text-[#8A2F07]">
                <Clock className="h-3.5 w-3.5 text-[#F55905]" />
                Queue Timer Active
              </span>
            )}
            <span className="rounded-full border border-[#EBEBEB] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#5A5A5A]">
              {totalPendingItems} {totalPendingItems === 1 ? "item" : "items"} cooking
            </span>
          </div>
        </div>

        {/* Navigation Pills */}
        <div className="mt-4 flex flex-wrap gap-2">
          {(
            [
              {
                id: "tables",
                label: `Table Orders (${data.activeOrders.length})`,
                icon: Flame,
              },
              {
                id: "batches",
                label: `Dish Batch Queue (${liveBatches.length})`,
                icon: Layers,
              },
              {
                id: "ready",
                label: `Recently Ready (${data.recentlyReadyOrders.length})`,
                icon: CheckCircle2,
              },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = viewTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setViewTab(tab.id)}
                className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full px-4 text-[12px] font-semibold transition ${
                  active
                    ? "bg-[#1E1E1E] text-white shadow-xs"
                    : "border border-[#EBEBEB] bg-white text-[#5A5A5A] hover:text-[#1E1E1E]"
                }`}
              >
                <Icon
                  className={`h-3.5 w-3.5 ${active ? "text-[#F55905]" : ""}`}
                />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <main className="mt-5 space-y-5">
          {viewTab === "tables" && (
            <>
              {data.activeOrders.length === 0 ? (
                <div className="shadow-card rounded-[28px] border border-dashed border-[#DFDFDF] bg-white p-10 text-center">
                  <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#FFF2EA] text-[#F55905]">
                    <ChefHat className="h-6 w-6" />
                  </div>
                  <p className="text-[15px] font-semibold text-[#1E1E1E]">
                    Kitchen queue is clear
                  </p>
                  <p className="mt-1 text-[12px] text-[#8C8C8C]">
                    New table orders will appear here instantly as soon as they
                    are confirmed.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {data.activeOrders.map((order) => {
                    const elapsedLabel = formatElapsed(
                      order.confirmed_at,
                      nowMs,
                    );
                    return (
                      <section
                        key={order.round_id}
                        data-testid={`kitchen-order-t${order.table_number}-r${order.round_no}`}
                        className="shadow-card flex flex-col justify-between rounded-[28px] border border-[#F55905]/35 bg-white p-5"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2 border-b border-[#F2F2F2] pb-3.5">
                            <div>
                              <h2 className="text-[19px] font-semibold tracking-[-0.02em] text-[#1E1E1E]">
                                Table {order.table_number}
                              </h2>
                              <p className="text-[12px] text-[#8C8C8C]">
                                {order.table_label} · Round {order.round_no}
                              </p>
                            </div>
                            <div className="flex flex-col items-end gap-1">
                              <span className="rounded-full bg-[#FFF2EA] px-2.5 py-0.5 text-[10px] font-bold uppercase text-[#F55905]">
                                {elapsedLabel}
                              </span>
                              {data.kitchenQueueEtaEnabled && (
                                <span className="rounded-full bg-[#F3F3F3] px-2.5 py-0.5 text-[10px] font-semibold text-[#1E1E1E]">
                                  ~{order.estimated_minutes} min dish time
                                </span>
                              )}
                            </div>
                          </div>

                          <ul className="mt-3.5 space-y-2.5">
                            {order.items.map((item) => (
                              <li
                                key={item.id}
                                className="flex items-start gap-2.5 rounded-2xl bg-[#F7F7F7] p-3 text-[13px]"
                              >
                                <div className="mt-0.5">
                                  <DietaryBadge veg={item.veg} size="xs" />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-semibold text-[#1E1E1E]">
                                      {item.qty}× {item.name_snapshot}
                                    </span>
                                    <span className="shrink-0 text-[11px] font-semibold text-[#8C8C8C]">
                                      {item.prep_time_minutes}m
                                    </span>
                                  </div>
                                  {item.variant && (
                                    <span className="mt-1 inline-block rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-[#5A5A5A]">
                                      {item.variant}
                                    </span>
                                  )}
                                  {item.quick_requests.length > 0 && (
                                    <p className="mt-1 text-[11px] font-semibold text-[#F55905]">
                                      {item.quick_requests.join(" · ")}
                                    </p>
                                  )}
                                  {item.notes && (
                                    <p className="mt-1 text-[11px] font-semibold text-rose-700">
                                      Note: {item.notes}
                                    </p>
                                  )}
                                </div>
                              </li>
                            ))}
                          </ul>
                        </div>

                        <div className="mt-4 pt-1">
                          <button
                            type="button"
                            disabled={markingId === order.round_id}
                            onClick={() => void handleMarkReady(order)}
                            className="flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-emerald-600 px-4 text-[13px] font-semibold text-white shadow-[0_6px_16px_rgba(22,163,74,0.24)] transition hover:bg-emerald-700 disabled:opacity-60"
                          >
                            <CheckCircle2 className="h-4 w-4" />
                            <span>Mark Order Ready</span>
                          </button>
                        </div>
                      </section>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {viewTab === "batches" && (
            <section className="shadow-card rounded-[28px] border border-[#EFEFEF] bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F2F2F2] pb-3.5">
                <div>
                  <h2 className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[#8C8C8C]">
                    Active Dish Batches (Single-Container Deduplicated Queue)
                  </h2>
                  <p className="mt-0.5 text-[12px] text-[#5A5A5A]">
                    Identical dishes across tables are grouped into a single
                    cooking batch so prep time is counted once.
                  </p>
                </div>
              </div>

              {liveBatches.length === 0 ? (
                <p className="py-8 text-center text-[13px] text-[#8C8C8C]">
                  No active dish batches in the kitchen right now.
                </p>
              ) : (
                <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {liveBatches.map((batch) => (
                    <li
                      key={batch.menuItemId}
                      className="rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] p-4"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-[15px] font-semibold text-[#1E1E1E]">
                          {batch.totalQty}× {batch.name}
                        </p>
                        <span className="shrink-0 rounded-full bg-[#FFF2EA] px-2.5 py-0.5 text-[11px] font-bold text-[#F55905]">
                          ~{batch.remainingMinutes} min left
                        </span>
                      </div>
                      <p className="mt-1.5 text-[12px] text-[#5A5A5A]">
                        Tables:{" "}
                        <span className="font-semibold text-[#1E1E1E]">
                          {batch.tableNumbers.map((n) => `#${n}`).join(", ")}
                        </span>
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#8C8C8C]">
                        Base dish time: {batch.prepTimeMinutes} min (1 batch)
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {viewTab === "ready" && (
            <section className="shadow-card rounded-[28px] border border-[#EFEFEF] bg-white p-5">
              <h2 className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[#8C8C8C]">
                Recently Marked Ready
              </h2>

              {data.recentlyReadyOrders.length === 0 ? (
                <p className="py-8 text-center text-[13px] text-[#8C8C8C]">
                  No completed kitchen rounds in active sessions yet.
                </p>
              ) : (
                <ul className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                  {data.recentlyReadyOrders.map((order) => (
                    <li
                      key={order.round_id}
                      className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[14px] font-semibold text-[#1E1E1E]">
                          Table {order.table_number} · Round {order.round_no}
                        </span>
                        <span className="rounded-full bg-emerald-600 px-2.5 py-0.5 text-[10px] font-bold uppercase text-white">
                          Ready / Served
                        </span>
                      </div>
                      <p className="mt-1.5 text-[12px] text-[#5A5A5A]">
                        {order.items
                          .map((i) => `${i.qty}× ${i.name_snapshot}`)
                          .join(", ")}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </main>
      </div>

      <ToastBanner message={toast} />
    </div>
  );
}
