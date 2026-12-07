"use client";

import { useMemo, useState } from "react";
import type { TableState } from "@/domain/table-state";
import type {
  AdminAuditLogDTO,
  AdminOpenAlertDTO,
  AdminTableBoardDTO,
} from "@/lib/admin-types";

interface LiveBoardTabProps {
  tables: AdminTableBoardDTO[];
  openAlerts: AdminOpenAlertDTO[];
  auditLogs: AdminAuditLogDTO[];
}

const STATE_BADGE: Record<TableState, { label: string; classes: string }> = {
  empty: { label: "Empty", classes: "bg-stone-100 text-stone-600" },
  scanned: { label: "Scanned", classes: "bg-sky-100 text-sky-800" },
  seated: { label: "Seated", classes: "bg-emerald-100 text-emerald-800" },
  order_pending: {
    label: "Order Pending",
    classes: "bg-amber-100 text-amber-900",
  },
  in_kitchen: {
    label: "In Kitchen",
    classes: "bg-orange-100 text-orange-900",
  },
  served: { label: "Served", classes: "bg-teal-100 text-teal-800" },
  bill_requested: {
    label: "Bill Requested",
    classes: "bg-purple-100 text-purple-900",
  },
  paid: { label: "Paid", classes: "bg-lime-100 text-lime-800" },
};

type AuditFilter = "all" | "removals" | "menu" | "tables" | "staff";

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

export function LiveBoardTab({
  tables,
  openAlerts,
  auditLogs,
}: LiveBoardTabProps) {
  const [auditFilter, setAuditFilter] = useState<AuditFilter>("all");

  const filteredLogs = useMemo(() => {
    if (auditFilter === "all") return auditLogs;
    if (auditFilter === "removals") {
      return auditLogs.filter((l) => l.is_removal);
    }
    if (auditFilter === "menu") {
      return auditLogs.filter(
        (l) =>
          l.action.includes("dish") ||
          l.action.includes("category") ||
          l.action.includes("addon") ||
          l.action.includes("offer"),
      );
    }
    if (auditFilter === "tables") {
      return auditLogs.filter(
        (l) =>
          l.action.includes("table") ||
          l.action.includes("qr") ||
          l.action.includes("order") ||
          l.action.includes("bill"),
      );
    }
    return auditLogs.filter(
      (l) => l.action.includes("staff") || l.action.includes("settings"),
    );
  }, [auditFilter, auditLogs]);

  const removalCount = useMemo(
    () => auditLogs.filter((l) => l.is_removal).length,
    [auditLogs],
  );

  return (
    <div className="space-y-6">
      {/* Open Alerts */}
      <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold uppercase tracking-wide text-stone-700">
            Open Alerts ({openAlerts.length})
          </h2>
          {openAlerts.some((a) => a.escalated) && (
            <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-bold text-red-700">
              Escalated
            </span>
          )}
        </div>

        {openAlerts.length === 0 ? (
          <p className="mt-3 text-sm text-stone-500">
            No open alerts right now.
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {openAlerts.map((alert) => (
              <li
                key={alert.id}
                className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-sm ${
                  alert.escalated
                    ? "border-red-300 bg-red-50"
                    : "border-stone-200 bg-stone-50"
                }`}
              >
                <div>
                  <span className="font-bold text-stone-900">
                    Table {alert.table_number}
                  </span>{" "}
                  <span className="text-stone-600">
                    · {alert.type.replace("_", " ")}
                  </span>
                  {alert.claimed_by_name ? (
                    <p className="text-xs text-emerald-700">
                      Claimed by {alert.claimed_by_name}
                    </p>
                  ) : (
                    <p className="text-xs text-amber-800">Unclaimed</p>
                  )}
                </div>
                <div className="text-right">
                  {alert.escalated && (
                    <span className="mb-1 inline-block rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-bold text-white">
                      ESCALATED
                    </span>
                  )}
                  <p className="text-xs text-stone-500">
                    {formatTime(alert.created_at)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Tables Live Board */}
      <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
        <h2 className="text-sm font-bold uppercase tracking-wide text-stone-700">
          Tables Live Board ({tables.length})
        </h2>

        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {tables.map((t) => {
            const badge = STATE_BADGE[t.state];
            return (
              <div
                key={t.id}
                className={`rounded-2xl border p-3 ${
                  t.has_escalated_alert
                    ? "border-red-300 bg-red-50/60"
                    : "border-stone-200 bg-stone-50/70"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-base font-bold text-stone-900">
                      Table {t.table_number}
                    </p>
                    <p className="text-xs text-stone-500">{t.label}</p>
                  </div>
                  {t.open_alert_count > 0 && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                        t.has_escalated_alert
                          ? "bg-red-600 text-white"
                          : "bg-amber-500 text-white"
                      }`}
                    >
                      {t.open_alert_count} alert
                      {t.open_alert_count > 1 ? "s" : ""}
                    </span>
                  )}
                </div>

                <div className="mt-2.5">
                  <span
                    className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${badge.classes}`}
                  >
                    {badge.label}
                  </span>
                </div>

                <p className="mt-2 text-xs text-stone-600">
                  Waiter:{" "}
                  <span className="font-semibold text-stone-900">
                    {t.serving_waiter_name ?? "—"}
                  </span>
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Audit Log Feed with Removals Filter */}
      <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold uppercase tracking-wide text-stone-700">
            Audit Log Feed
          </h2>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: "all", label: "All" },
                { id: "removals", label: `Removals (${removalCount})` },
                { id: "menu", label: "Menu & Offers" },
                { id: "tables", label: "Tables & Orders" },
                { id: "staff", label: "Staff & Settings" },
              ] as const
            ).map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setAuditFilter(pill.id)}
                className={`min-h-8 rounded-full px-3 text-xs font-semibold transition ${
                  auditFilter === pill.id
                    ? pill.id === "removals"
                      ? "bg-red-700 text-white"
                      : "bg-stone-900 text-white"
                    : "bg-stone-100 text-stone-700 hover:bg-stone-200"
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>
        </div>

        {filteredLogs.length === 0 ? (
          <p className="mt-3 text-sm text-stone-500">
            No matching audit log entries.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-stone-100">
            {filteredLogs.slice(0, 40).map((log) => (
              <li
                key={log.id}
                className={`py-2.5 text-sm ${
                  log.is_removal ? "bg-red-50/50 px-2 rounded-lg" : ""
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-md px-2 py-0.5 text-[11px] font-bold uppercase ${
                        log.is_removal
                          ? "bg-red-100 text-red-800"
                          : "bg-stone-100 text-stone-700"
                      }`}
                    >
                      {log.actor_type}
                    </span>
                    <span className="font-semibold text-stone-900">
                      {log.action.replace(/_/g, " ")}
                    </span>
                  </div>
                  <span className="text-xs text-stone-500">
                    {formatTime(log.created_at)}
                  </span>
                </div>
                <p className="mt-1 text-xs text-stone-600">
                  {log.actor_name ? `${log.actor_name} · ` : ""}
                  {Object.keys(log.details).length > 0
                    ? JSON.stringify(log.details)
                    : ""}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
