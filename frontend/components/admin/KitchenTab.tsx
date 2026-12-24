"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, CheckCircle2, Clock } from "lucide-react";
import type { KitchenDishBatch } from "@/backend/domain/kitchen-queue";
import type { KitchenMode, ServiceMode } from "@/backend/domain/schemas";
import { DietaryBadge } from "@/frontend/components/ui/DietaryBadge";
import type {
  AdminKitchenRoundDTO,
  AdminKitchenTableDTO,
} from "@/backend/lib/admin-types";

interface KitchenTabProps {
  kitchenOrders: AdminKitchenTableDTO[];
  kitchenBatches?: KitchenDishBatch[];
  kitchenMode: KitchenMode;
  serviceMode?: ServiceMode;
  kitchenQueueEtaEnabled?: boolean;
  onRefresh?: () => Promise<void>;
  onToast?: (msg: string) => void;
}

function getRoundStatusBadge(status: AdminKitchenRoundDTO["status"]): {
  label: string;
  classes: string;
} {
  switch (status) {
    case "pending":
      return {
        label: "Waiting",
        classes: "bg-[#FFF2EA] text-[#F55905] border border-[#F55905]/25",
      };
    case "confirmed":
      return {
        label: "In Kitchen",
        classes: "bg-amber-50 text-amber-800 border border-amber-200",
      };
    case "served":
      return {
        label: "Served",
        classes: "bg-emerald-50 text-emerald-700 border border-emerald-200",
      };
    case "cancelled":
    default:
      return {
        label: "Cancelled",
        classes: "bg-rose-50 text-rose-700 border border-rose-200",
      };
  }
}

export function KitchenTab({
  kitchenOrders,
  kitchenBatches = [],
  kitchenMode,
  serviceMode = "waiter",
  kitchenQueueEtaEnabled = false,
  onRefresh,
  onToast,
}: KitchenTabProps) {
  const [markingId, setMarkingId] = useState<string | null>(null);

  async function handleMarkReady(tableNumber: number, roundId: string) {
    setMarkingId(roundId);
    try {
      const res = await fetch(
        `/api/kitchen/rounds/${encodeURIComponent(roundId)}/ready`,
        { method: "POST" },
      );
      const body = (await res.json().catch(() => ({}))) as {
        error?: string;
        itemsSummary?: string;
      };
      if (!res.ok) {
        onToast?.(body.error ?? "Could not mark order ready.");
        return;
      }
      onToast?.(
        `Table ${tableNumber} (${body.itemsSummary ?? "Order"}) marked ready — guest notified!`,
      );
      if (onRefresh) {
        await onRefresh();
      }
    } finally {
      setMarkingId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="shadow-card flex flex-wrap items-center justify-between gap-3 rounded-[26px] border border-[#EFEFEF] bg-white px-5 py-4">
        <div>
          <h2 className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[#8C8C8C]">
            Kitchen Orders (By Table)
          </h2>
          <p className="mt-0.5 text-[12px] text-[#5A5A5A]">
            Live table-by-table rounds for counter &amp; kitchen coordination.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`rounded-full px-3 py-1.5 text-[11px] font-semibold ${
              serviceMode === "cafe_direct"
                ? "bg-[#FFF2EA] text-[#F55905]"
                : "bg-[#F3F3F3] text-[#5A5A5A]"
            }`}
          >
            {serviceMode === "cafe_direct"
              ? "Cafe Direct-to-Kitchen"
              : "Waiter Service"}
          </span>

          {kitchenQueueEtaEnabled && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-3 py-1.5 text-[11px] font-semibold text-amber-800">
              <Clock className="h-3 w-3" />
              Queue ETA On
            </span>
          )}

          <span
            className={`rounded-full px-3 py-1.5 text-[11px] font-semibold ${
              kitchenMode === "screen_only"
                ? "bg-emerald-50 text-emerald-700"
                : "bg-[#FFF2EA] text-[#F55905]"
            }`}
          >
            {kitchenMode === "screen_only"
              ? "Screen Only (No Printer)"
              : "Thermal Printer (80mm KOT)"}
          </span>

          <Link
            href="/kitchen"
            className="inline-flex items-center gap-1 rounded-full bg-[#1E1E1E] px-3.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-[#F55905]"
          >
            <span>Open Kitchen Screen</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {kitchenQueueEtaEnabled && kitchenBatches.length > 0 && (
        <section className="shadow-card rounded-[26px] border border-[#F55905]/25 bg-[#FFF2EA]/60 p-4">
          <p className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#8A2F07]">
            Active Dish Batch Queue ({kitchenBatches.length} unique{" "}
            {kitchenBatches.length === 1 ? "dish" : "dishes"})
          </p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {kitchenBatches.map((batch) => (
              <div
                key={batch.menuItemId}
                className="rounded-2xl border border-[#F55905]/20 bg-white px-3.5 py-2 text-[12px] shadow-2xs"
              >
                <span className="font-semibold text-[#1E1E1E]">
                  {batch.totalQty}× {batch.name}
                </span>
                <span className="ml-2 text-[11px] text-[#8C8C8C]">
                  (T{batch.tableNumbers.join(", T")})
                </span>
                <span className="ml-2 rounded-full bg-[#FFF2EA] px-2 py-0.5 text-[10px] font-bold text-[#F55905]">
                  ~{batch.remainingMinutes}m left
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {kitchenOrders.length === 0 ? (
        <div className="shadow-card rounded-[28px] border border-[#EFEFEF] bg-white p-10 text-center text-[13px] text-[#8C8C8C]">
          No active kitchen orders right now. Orders will appear here grouped by
          table as soon as guests or waiters submit them.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {kitchenOrders.map((table) => (
            <section
              key={table.session_id}
              data-testid={`kitchen-table-${table.table_number}`}
              className="shadow-card rounded-[28px] border border-[#EFEFEF] bg-white p-5"
            >
              <div className="flex items-center justify-between gap-2 border-b border-[#F2F2F2] pb-3.5">
                <div>
                  <h3 className="text-[17px] font-semibold tracking-[-0.015em] text-[#1E1E1E]">
                    Table {table.table_number}{" "}
                    <span className="text-[12px] font-normal text-[#8C8C8C]">
                      ({table.table_label})
                    </span>
                  </h3>
                  {table.waiter_name && (
                    <p className="text-[12px] text-[#8C8C8C]">
                      Waiter:{" "}
                      <span className="font-semibold text-[#1E1E1E]">
                        {table.waiter_name}
                      </span>
                    </p>
                  )}
                </div>
                <span className="rounded-full bg-[#F7F7F7] px-3 py-1 text-[11px] font-semibold text-[#1E1E1E]">
                  {table.rounds.length}{" "}
                  {table.rounds.length === 1 ? "Round" : "Rounds"}
                </span>
              </div>

              <div className="mt-3.5 space-y-3">
                {table.rounds.map((round) => {
                  const badge = getRoundStatusBadge(round.status);
                  const waiterLabel = round.waiter_name ?? table.waiter_name;

                  return (
                    <div
                      key={round.id}
                      className="rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] p-3.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-[12px] font-bold uppercase tracking-[0.04em] text-[#1E1E1E]">
                            Round {round.round_no}
                          </span>
                          {waiterLabel && (
                            <span className="text-[11px] text-[#8C8C8C]">
                              · {waiterLabel}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${badge.classes}`}
                          >
                            {badge.label}
                          </span>
                          {round.status === "confirmed" && (
                            <button
                              type="button"
                              disabled={markingId === round.id}
                              onClick={() =>
                                void handleMarkReady(
                                  table.table_number,
                                  round.id,
                                )
                              }
                              className="inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-full bg-emerald-600 px-2.5 text-[10px] font-bold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              <span>Mark Ready</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <ul className="mt-2.5 space-y-2">
                        {round.items.map((item) => (
                          <li
                            key={item.id}
                            className="flex items-start gap-2.5 text-[13px] text-[#1E1E1E]"
                          >
                            <div className="mt-0.5">
                              <DietaryBadge veg={item.veg} size="xs" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <span className="font-semibold">
                                {item.qty}× {item.name_snapshot}
                              </span>
                              {item.variant && (
                                <span className="ml-1.5 rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-[#5A5A5A]">
                                  {item.variant}
                                </span>
                              )}
                              {item.added_by === "waiter" && (
                                <span className="ml-1.5 rounded-full bg-[#FFF2EA] px-2 py-0.5 text-[10px] font-bold uppercase text-[#F55905]">
                                  Waiter
                                </span>
                              )}
                              {item.notes && (
                                <p className="mt-0.5 text-[12px] font-semibold text-rose-700">
                                  Note: {item.notes}
                                </p>
                              )}
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
