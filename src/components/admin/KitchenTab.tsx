"use client";

import type { KitchenMode } from "@/domain/schemas";
import type {
  AdminKitchenRoundDTO,
  AdminKitchenTableDTO,
} from "@/lib/admin-types";

interface KitchenTabProps {
  kitchenOrders: AdminKitchenTableDTO[];
  kitchenMode: KitchenMode;
}

function getRoundStatusBadge(status: AdminKitchenRoundDTO["status"]): {
  label: string;
  classes: string;
} {
  switch (status) {
    case "pending":
      return {
        label: "Waiting",
        classes: "bg-amber-100 text-amber-900 border border-amber-300",
      };
    case "confirmed":
      return {
        label: "In Kitchen",
        classes: "bg-orange-100 text-orange-900 border border-orange-300",
      };
    case "served":
      return {
        label: "Served",
        classes: "bg-emerald-100 text-emerald-800 border border-emerald-300",
      };
    case "cancelled":
    default:
      return {
        label: "Cancelled",
        classes: "bg-rose-100 text-rose-800 border border-rose-300",
      };
  }
}

export function KitchenTab({ kitchenOrders, kitchenMode }: KitchenTabProps) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-stone-200 bg-white px-4 py-3 shadow-xs">
        <div>
          <h2 className="text-sm font-bold uppercase tracking-wide text-stone-800">
            Kitchen Orders (By Table)
          </h2>
          <p className="text-xs text-stone-500">
            Live table-by-table rounds for counter &amp; kitchen coordination.
          </p>
        </div>
        <span
          className={`rounded-full px-3 py-1 text-xs font-bold ${
            kitchenMode === "screen_only"
              ? "bg-emerald-100 text-emerald-800"
              : "bg-amber-100 text-amber-900"
          }`}
        >
          {kitchenMode === "screen_only"
            ? "Screen Only (No Printer)"
            : "Thermal Printer (80mm KOT)"}
        </span>
      </div>

      {kitchenOrders.length === 0 ? (
        <div className="rounded-2xl border border-stone-200 bg-white p-8 text-center text-sm text-stone-500 shadow-xs">
          No active kitchen orders right now. Orders will appear here grouped by
          table as soon as guests or waiters submit them.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {kitchenOrders.map((table) => (
            <section
              key={table.session_id}
              data-testid={`kitchen-table-${table.table_number}`}
              className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs"
            >
              <div className="flex items-center justify-between gap-2 border-b border-stone-100 pb-3">
                <div>
                  <h3 className="text-base font-extrabold text-stone-900">
                    Table {table.table_number}{" "}
                    <span className="text-xs font-medium text-stone-500">
                      ({table.table_label})
                    </span>
                  </h3>
                  {table.waiter_name && (
                    <p className="text-xs font-medium text-stone-600">
                      Waiter: <span className="font-bold">{table.waiter_name}</span>
                    </p>
                  )}
                </div>
                <span className="rounded-full bg-stone-100 px-2.5 py-1 text-xs font-bold text-stone-700">
                  {table.rounds.length}{" "}
                  {table.rounds.length === 1 ? "Round" : "Rounds"}
                </span>
              </div>

              <div className="mt-3 space-y-3">
                {table.rounds.map((round) => {
                  const badge = getRoundStatusBadge(round.status);
                  const waiterLabel = round.waiter_name ?? table.waiter_name;

                  return (
                    <div
                      key={round.id}
                      className="rounded-xl border border-stone-200 bg-stone-50 p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-extrabold uppercase tracking-wide text-stone-900">
                            Round {round.round_no}
                          </span>
                          {waiterLabel && (
                            <span className="text-[11px] font-medium text-stone-500">
                              · {waiterLabel}
                            </span>
                          )}
                        </div>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${badge.classes}`}
                        >
                          {badge.label}
                        </span>
                      </div>

                      <ul className="mt-2 space-y-1.5">
                        {round.items.map((item) => (
                          <li
                            key={item.id}
                            className="flex items-start gap-2 text-sm text-stone-900"
                          >
                            <span
                              title={item.veg ? "Veg" : "Non-Veg"}
                              className={`mt-1.5 inline-flex h-3 w-3 shrink-0 items-center justify-center rounded-xs border ${
                                item.veg
                                  ? "border-emerald-700"
                                  : "border-red-700"
                              }`}
                            >
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${
                                  item.veg ? "bg-emerald-700" : "bg-red-700"
                                }`}
                              />
                            </span>
                            <div className="min-w-0 flex-1">
                              <span className="font-bold">
                                {item.qty}× {item.name_snapshot}
                              </span>
                              {item.variant && (
                                <span className="ml-1.5 rounded bg-stone-200 px-1.5 py-0.5 text-[11px] font-semibold text-stone-800">
                                  {item.variant}
                                </span>
                              )}
                              {item.added_by === "waiter" && (
                                <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-900">
                                  Waiter
                                </span>
                              )}
                              {item.notes && (
                                <p className="mt-0.5 text-xs font-extrabold text-rose-900">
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
