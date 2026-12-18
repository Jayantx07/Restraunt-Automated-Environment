"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { OfflineBanner } from "@/components/OfflineBanner";
import {
  getQuickRefillCandidates,
  type QuickRefillCandidate,
} from "@/lib/quick-refill";
import type {
  StaffBoardBootstrap,
  StaffMenuItemDTO,
  StaffTableDTO,
} from "@/lib/staff-board";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

interface StaffAppProps {
  initialData: StaffBoardBootstrap;
}

export function StaffApp({ initialData }: StaffAppProps) {
  const router = useRouter();
  const [data, setData] = useState<StaffBoardBootstrap>(initialData);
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

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((curr) => (curr === msg ? null : curr)), 3500);
  }, []);

  const refreshBoard = useCallback(async () => {
    const res = await fetch("/api/staff/board", { cache: "no-store" });
    if (res.status === 401) {
      router.refresh();
      return;
    }
    if (res.ok) {
      const next = (await res.json()) as StaffBoardBootstrap;
      setData(next);
    }
  }, [router]);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    const restId = data.staff.restaurantId;

    const channel = supabase
      ? supabase
          .channel(`staff-board-${restId}`)
          .on(
            "postgres_changes",
            {
              event: "*",
              schema: "public",
              table: "table_sessions",
              filter: `restaurant_id=eq.${restId}`,
            },
            () => void refreshBoard(),
          )
          .on(
            "postgres_changes",
            {
              event: "*",
              schema: "public",
              table: "order_rounds",
              filter: `restaurant_id=eq.${restId}`,
            },
            () => void refreshBoard(),
          )
          .on(
            "postgres_changes",
            {
              event: "*",
              schema: "public",
              table: "print_jobs",
              filter: `restaurant_id=eq.${restId}`,
            },
            () => void refreshBoard(),
          )
          .on(
            "postgres_changes",
            {
              event: "*",
              schema: "public",
              table: "staff_alerts",
              filter: `restaurant_id=eq.${restId}`,
            },
            () => void refreshBoard(),
          )
          .subscribe()
      : null;

    const timer = setInterval(() => {
      void refreshBoard();
    }, 15_000);

    return () => {
      clearInterval(timer);
      if (supabase && channel) {
        void supabase.removeChannel(channel);
      }
    };
  }, [data.staff.restaurantId, refreshBoard]);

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
      await refreshBoard();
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
    setBusyKey(`claim:${alertId}`);
    try {
      const res = await fetch(`/api/staff/alerts/${alertId}/claim`, {
        method: "POST",
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) {
        showToast(body.error ?? "Alert already claimed.");
        await refreshBoard();
        return;
      }
      showToast("Alert claimed.");
      await refreshBoard();
    } finally {
      setBusyKey(null);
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

  return (
    <div className="min-h-screen bg-stone-50 text-stone-900 pb-20">
      <OfflineBanner variant="staff" />
      <header className="sticky top-0 z-20 border-b border-stone-200 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-md items-center justify-between gap-2">
          <div>
            <h1 className="text-base font-bold">{data.staff.restaurantName}</h1>
            <p className="text-xs text-stone-500">
              Waiter: {data.staff.name}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="min-h-9 rounded-xl border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-700"
          >
            Sign out
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-md space-y-4 px-4 py-4">
        {data.kitchenMode === "thermal_printer" && data.stationOffline && (
          <div className="rounded-2xl border border-red-300 bg-red-50 p-3.5 text-xs text-red-900">
            <p className="font-bold">Print station is offline</p>
            <p className="mt-0.5">
              Open <code>/station</code> on the counter tablet/PC, or tell the
              cook in person and tap &ldquo;Sent to kitchen manually&rdquo;.
            </p>
          </div>
        )}

        {data.openAlerts.length > 0 && (
          <section className="rounded-2xl border border-amber-300 bg-amber-50 p-3.5">
            <h2 className="text-xs font-bold uppercase tracking-wide text-amber-950">
              Open Alerts ({data.openAlerts.length})
            </h2>
            <ul className="mt-2 space-y-2">
              {data.openAlerts.map((alert) => (
                <li
                  key={alert.id}
                  className="flex items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 text-xs shadow-2xs"
                >
                  <div>
                    <span className="font-bold text-stone-900">
                      Table {alert.table_number}
                    </span>{" "}
                    <span className="text-stone-600">
                      · {alert.type.replace(/_/g, " ")}
                    </span>
                  </div>
                  {alert.claimed_by_staff_id ? (
                    <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-800">
                      Claimed
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => void handleClaimAlert(alert.id)}
                      className="min-h-8 rounded-lg bg-amber-700 px-3 text-[11px] font-bold text-white"
                    >
                      I am going
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        {data.tables.map((table) => {
          const derived = table.derivedStatus;
          const statusLabel =
            derived.status === "waiting_for_waiter"
              ? "Waiting for waiter"
              : derived.status === "in_kitchen"
                ? "In kitchen"
                : derived.status === "served"
                  ? "Served"
                  : table.state.replace(/_/g, " ");
          const cardBorderClass =
            derived.status === "waiting_for_waiter"
              ? "border-amber-300"
              : derived.status === "in_kitchen"
                ? "border-orange-300"
                : derived.status === "served"
                  ? "border-emerald-300"
                  : "border-stone-200";
          const pillClass =
            derived.status === "waiting_for_waiter"
              ? "bg-amber-100 text-amber-900"
              : derived.status === "in_kitchen"
                ? "bg-orange-100 text-orange-900"
                : derived.status === "served"
                  ? "bg-emerald-100 text-emerald-900"
                  : "bg-stone-100 text-stone-800";

          return (
          <section
            key={table.id}
            className={`rounded-2xl border bg-white p-4 shadow-xs ${cardBorderClass}`}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-stone-900">
                  Table {table.table_number}
                </h2>
                <p className="text-xs text-stone-500">
                  {table.label}
                  {data.requireTablePin && table.table_pin
                    ? ` · PIN: ${table.table_pin}`
                    : ""}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-1.5">
                <span
                  className={`rounded-full px-3 py-1 text-xs font-bold uppercase ${pillClass}`}
                >
                  {statusLabel}
                </span>
                {derived.isBillRequested && (
                  <span className="rounded-full bg-stone-900 px-2.5 py-1 text-[11px] font-bold uppercase text-white">
                    Bill requested
                  </span>
                )}
                {derived.isPaid && (
                  <span className="rounded-full bg-emerald-700 px-2.5 py-1 text-[11px] font-bold uppercase text-white">
                    Paid
                  </span>
                )}
              </div>
            </div>

            {/* Table State Actions */}
            <div className="mt-3 flex flex-wrap gap-2">
              {(table.state === "empty" || table.state === "scanned") && (
                <button
                  type="button"
                  disabled={busyKey !== null}
                  onClick={() => void handleTableAction(table, "seat_confirm")}
                  className="min-h-10 rounded-xl bg-emerald-700 px-3.5 text-xs font-bold text-white"
                >
                  Confirm Seat
                </button>
              )}

              {table.state === "order_pending" && (
                <>
                  <button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={() => void handleTableAction(table, "confirm_order")}
                    className="min-h-10 rounded-xl bg-amber-700 px-3.5 text-xs font-bold text-white"
                  >
                    {data.kitchenMode === "screen_only"
                      ? "Confirm Order to Kitchen"
                      : "Confirm Order & Print KOT"}
                  </button>
                  <button
                    type="button"
                    disabled={busyKey !== null}
                    onClick={() => void handleTableAction(table, "cancel_pending")}
                    className="min-h-10 rounded-xl border border-rose-300 bg-rose-50 px-3.5 text-xs font-bold text-rose-800"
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
                  onClick={() => void handleTableAction(table, "mark_served")}
                  className="min-h-10 rounded-xl bg-teal-700 px-3.5 text-xs font-bold text-white"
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
                    onClick={() => void handleTableAction(table, "mark_paid")}
                    className="min-h-10 rounded-xl bg-stone-900 px-3.5 text-xs font-bold text-white"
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
                    className="min-h-10 rounded-xl bg-emerald-700 px-3.5 text-xs font-bold text-white"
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
                  onClick={() => void handleTableAction(table, "clear_table")}
                  className="min-h-10 rounded-xl border border-stone-300 bg-white px-3.5 text-xs font-bold text-stone-800"
                >
                  {table.state === "paid"
                    ? "Clear Table (End Session)"
                    : "Clear Table"}
                </button>
              )}

              {table.state !== "paid" && table.state !== "bill_requested" && (
                <button
                  type="button"
                  disabled={busyKey !== null}
                  onClick={() => {
                    setOrderTable(table);
                    setOrderVegOnly(false);
                    setOrderSearch("");
                    setDraftLines([]);
                  }}
                  className="min-h-10 rounded-xl border border-amber-300 bg-amber-50 px-3.5 text-xs font-bold text-amber-900"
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
              table.state !== "bill_requested" && (() => {
                const refillCandidates = getQuickRefillCandidates(
                  table.rounds,
                  data.menuItems,
                  data.menuCategories,
                );
                if (refillCandidates.length === 0) return null;
                return (
                  <div
                    data-testid={`quick-refill-table-${table.table_number}`}
                    className="mt-4 rounded-xl border border-amber-200 bg-amber-50/70 p-3"
                  >
                    <p className="text-[11px] font-bold uppercase tracking-wide text-amber-950">
                      Quick Refill (1-Tap to Kitchen)
                    </p>
                    <div className="mt-2 space-y-2">
                      {refillCandidates.map((cand) => (
                        <div
                          key={`${cand.menuItemId}-${cand.variant ?? "std"}`}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-2 shadow-2xs"
                        >
                          <span className="text-xs font-bold text-stone-900">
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
                                  void handleQuickRefill(table, cand, qty)
                                }
                                className="min-h-8 rounded-lg bg-amber-700 px-2.5 text-xs font-bold text-white hover:bg-amber-800 disabled:opacity-50"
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

            {/* Rounds & KOT Print Job Status */}
            {table.rounds.length > 0 && (
              <div className="mt-4 space-y-2.5 border-t border-stone-100 pt-3">
                {table.rounds.map((round) => {
                  const isThermalMode = data.kitchenMode === "thermal_printer";
                  const job = round.latest_print_job;
                  const showNotPrintedAlert =
                    isThermalMode &&
                    job &&
                    (job.status === "failed" ||
                      (job.status === "queued" && data.stationOffline));

                  return (
                    <div
                      key={round.id}
                      className="rounded-xl border border-stone-200 bg-stone-50 p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold text-stone-800">
                          Round {round.round_no} · {round.status}
                        </p>

                        {isThermalMode && job ? (
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                              job.status === "printed"
                                ? "bg-emerald-100 text-emerald-800"
                                : job.status === "manual_sent"
                                  ? "bg-sky-100 text-sky-800"
                                  : showNotPrintedAlert
                                    ? "bg-red-600 text-white"
                                    : "bg-amber-100 text-amber-900"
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
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                              round.status === "served"
                                ? "bg-teal-100 text-teal-800"
                                : round.status === "confirmed"
                                  ? "bg-amber-100 text-amber-900"
                                  : round.status === "cancelled"
                                    ? "bg-rose-100 text-rose-800"
                                    : "bg-stone-200 text-stone-800"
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

                      <ul className="mt-1.5 space-y-1 text-xs text-stone-600">
                        {round.items.map((item) => (
                          <li
                            key={item.id}
                            className="flex items-center justify-between gap-2"
                          >
                            <span>
                              {item.qty}× {item.name_snapshot}
                              {item.variant ? ` (${item.variant})` : ""}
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
                              className="shrink-0 rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700"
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
                            className="min-h-9 rounded-lg border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-800"
                          >
                            {showNotPrintedAlert ? "Retry Print" : "Reprint"}
                          </button>

                          {(job.status === "queued" ||
                            job.status === "failed") && (
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() => void handleManualSent(job.id)}
                              className="min-h-9 rounded-lg border border-amber-300 bg-amber-50 px-3 text-xs font-semibold text-amber-950"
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
      </main>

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
              const res = await fetch(`/api/staff/tables/${orderTable.id}/order`, {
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
              });
              const body = (await res.json().catch(() => ({}))) as { error?: string };
              if (!res.ok) {
                showToast(body.error ?? "Could not confirm order.");
                return;
              }
              showToast(`Table ${orderTable.table_number} round confirmed & KOT queued.`);
              setOrderTable(null);
              await refreshBoard();
            } finally {
              setBusyKey(null);
            }
          }}
        />
      )}

      {toast && (
        <div className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full bg-stone-900 px-4 py-2.5 text-xs font-semibold text-white shadow-lg">
          {toast}
        </div>
      )}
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
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-stone-950/50 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Order for Table ${table.table_number}`}
    >
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-t-3xl bg-white p-4 shadow-xl sm:rounded-3xl">
        <div className="flex items-center justify-between gap-2 border-b border-stone-100 pb-3">
          <div>
            <h3 className="text-base font-bold text-stone-900">
              Table {table.table_number} · Add / Repeat Order
            </h3>
            <p className="text-xs text-stone-500">
              {kitchenMode === "screen_only"
                ? "Dishes added here confirm directly to the Kitchen screen."
                : "Dishes added here confirm directly to kitchen & print KOT."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-9 rounded-lg border border-stone-200 px-3 text-xs font-semibold text-stone-700"
          >
            Close
          </button>
        </div>

        <div className="mt-3 flex items-center gap-2">
          <input
            type="search"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search dish (e.g. Butter Naan)..."
            className="min-h-10 flex-1 rounded-xl border border-stone-300 px-3 text-sm"
          />
          <button
            type="button"
            onClick={onToggleVeg}
            className={`min-h-10 rounded-xl border px-3 text-xs font-bold ${
              vegOnly
                ? "border-emerald-600 bg-emerald-50 text-emerald-800"
                : "border-stone-300 bg-white text-stone-700"
            }`}
          >
            Veg only
          </button>
        </div>

        <div className="mt-3 flex-1 space-y-2 overflow-y-auto pr-1">
          {filtered.map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-stone-200 px-3 py-2"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-stone-900">
                  <span
                    className={`mr-1.5 inline-block h-2 w-2 rounded-full ${
                      item.veg ? "bg-emerald-600" : "bg-red-600"
                    }`}
                  />
                  {item.name_en}
                </p>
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
                    className="mt-1 rounded-lg border border-stone-200 bg-stone-50 px-2 py-0.5 text-xs"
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
                className="min-h-9 shrink-0 rounded-lg bg-amber-700 px-3 text-xs font-bold text-white"
              >
                + Add
              </button>
            </div>
          ))}
        </div>

        {draftLines.length > 0 && (
          <div className="mt-3 max-h-40 space-y-2 overflow-y-auto border-t border-stone-200 pt-3">
            {draftLines.map((line, idx) => (
              <div
                key={`${line.menuItemId}-${line.variant ?? "std"}`}
                className="space-y-1 rounded-xl bg-stone-50 p-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-stone-900">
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
                      className="h-7 w-7 rounded-md border border-stone-300 bg-white text-xs font-bold"
                    >
                      −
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
                      className="h-7 w-7 rounded-md border border-stone-300 bg-white text-xs font-bold"
                    >
                      +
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
                  className="w-full rounded-lg border border-stone-200 bg-white px-2 py-1 text-xs"
                />
              </div>
            ))}
          </div>
        )}

        <button
          type="button"
          disabled={draftLines.length === 0 || busy}
          onClick={() => void onConfirm()}
          className="mt-3 min-h-11 w-full rounded-xl bg-amber-700 text-sm font-bold text-white disabled:bg-stone-300 disabled:text-stone-600"
        >
          {busy
            ? "Confirming..."
            : kitchenMode === "screen_only"
              ? "Confirm Round to Kitchen"
              : "Confirm Round & Print KOT"}
        </button>
      </div>
    </div>
  );
}
