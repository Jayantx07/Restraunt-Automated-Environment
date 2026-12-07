"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { OfflineBanner } from "@/components/OfflineBanner";
import type { StaffBoardBootstrap, StaffTableDTO } from "@/lib/staff-board";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

interface StaffAppProps {
  initialData: StaffBoardBootstrap;
}

export function StaffApp({ initialData }: StaffAppProps) {
  const router = useRouter();
  const [data, setData] = useState<StaffBoardBootstrap>(initialData);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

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

    setBusyKey(`${table.id}:${action}`);
    try {
      const res = await fetch(`/api/staff/tables/${table.id}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          ...(reason ? { reason } : {}),
          ...(confirmUnservedPaid ? { confirmUnservedPaid: true } : {}),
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
        {data.stationOffline && (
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
                    Confirm Order &amp; Print KOT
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

              {(table.state === "served" ||
                table.state === "bill_requested") && (
                <button
                  type="button"
                  disabled={busyKey !== null}
                  onClick={() => void handleTableAction(table, "mark_paid")}
                  className="min-h-10 rounded-xl bg-stone-900 px-3.5 text-xs font-bold text-white"
                >
                  Mark Paid
                </button>
              )}

              {table.state === "paid" && (
                <button
                  type="button"
                  disabled={busyKey !== null}
                  onClick={() => void handleTableAction(table, "clear_table")}
                  className="min-h-10 rounded-xl border border-stone-300 bg-white px-3.5 text-xs font-bold text-stone-800"
                >
                  Clear Table
                </button>
              )}
            </div>

            {/* Rounds & KOT Print Job Status */}
            {table.rounds.length > 0 && (
              <div className="mt-4 space-y-2.5 border-t border-stone-100 pt-3">
                {table.rounds.map((round) => {
                  const job = round.latest_print_job;
                  const showNotPrintedAlert =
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

                        {job && (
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

                      {job && (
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

      {toast && (
        <div className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full bg-stone-900 px-4 py-2.5 text-xs font-semibold text-white shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
