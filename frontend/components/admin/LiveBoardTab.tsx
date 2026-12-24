"use client";

import { useMemo, useState } from "react";
import { Bell, History } from "lucide-react";
import type { TableState } from "@/backend/domain/table-state";
import type {
  AdminAuditLogDTO,
  AdminOpenAlertDTO,
  AdminTableBoardDTO,
} from "@/backend/lib/admin-types";

interface LiveBoardTabProps {
  tables: AdminTableBoardDTO[];
  openAlerts: AdminOpenAlertDTO[];
  auditLogs: AdminAuditLogDTO[];
}

const STATE_BADGE: Record<TableState, { label: string; classes: string }> = {
  empty: { label: "Empty", classes: "bg-[#F3F3F3] text-[#8C8C8C]" },
  scanned: { label: "Scanned", classes: "bg-sky-50 text-sky-700" },
  seated: { label: "Seated", classes: "bg-emerald-50 text-emerald-700" },
  order_pending: {
    label: "Order Pending",
    classes: "bg-[#FFF2EA] text-[#F55905]",
  },
  in_kitchen: {
    label: "In Kitchen",
    classes: "bg-amber-50 text-amber-800",
  },
  served: { label: "Served", classes: "bg-teal-50 text-teal-700" },
  bill_requested: {
    label: "Bill Requested",
    classes: "bg-[#1E1E1E] text-white",
  },
  paid: { label: "Paid", classes: "bg-emerald-600 text-white" },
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
    <div className="space-y-5">
      {/* Open Alerts */}
      <section className="shadow-card rounded-[28px] border border-[#EFEFEF] bg-white p-5">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.06em] text-[#8C8C8C]">
            <Bell className="h-4 w-4 text-[#F55905]" />
            Open Alerts ({openAlerts.length})
          </h2>
          {openAlerts.some((a) => a.escalated) && (
            <span className="rounded-full bg-rose-600 px-3 py-1 text-[11px] font-bold text-white">
              Escalated
            </span>
          )}
        </div>

        {openAlerts.length === 0 ? (
          <p className="mt-3 text-[13px] text-[#8C8C8C]">
            No open alerts right now.
          </p>
        ) : (
          <ul className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {openAlerts.map((alert) => (
              <li
                key={alert.id}
                className={`flex items-center justify-between rounded-2xl border px-4 py-3 text-[13px] ${
                  alert.escalated
                    ? "border-rose-300 bg-rose-50"
                    : "border-[#EBEBEB] bg-[#F7F7F7]"
                }`}
              >
                <div>
                  <span className="font-semibold text-[#1E1E1E]">
                    Table {alert.table_number}
                  </span>{" "}
                  <span className="text-[#8C8C8C]">
                    · {alert.type.replace("_", " ")}
                  </span>
                  {alert.claimed_by_name ? (
                    <p className="mt-0.5 text-[11px] font-medium text-emerald-700">
                      Claimed by {alert.claimed_by_name}
                    </p>
                  ) : (
                    <p className="mt-0.5 text-[11px] font-semibold text-[#F55905]">
                      Unclaimed
                    </p>
                  )}
                </div>
                <div className="text-right">
                  {alert.escalated && (
                    <span className="mb-1 inline-block rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white">
                      ESCALATED
                    </span>
                  )}
                  <p className="text-[11px] text-[#8C8C8C]">
                    {formatTime(alert.created_at)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Tables Live Board */}
      <section className="shadow-card rounded-[28px] border border-[#EFEFEF] bg-white p-5">
        <h2 className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[#8C8C8C]">
          Tables Live Board ({tables.length})
        </h2>

        <div className="mt-3.5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {tables.map((t) => {
            const badge = STATE_BADGE[t.state];
            return (
              <div
                key={t.id}
                className={`rounded-[22px] border p-3.5 transition ${
                  t.has_escalated_alert
                    ? "border-rose-300 bg-rose-50/70"
                    : "border-[#EBEBEB] bg-[#F7F7F7]"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[16px] font-semibold text-[#1E1E1E]">
                      Table {t.table_number}
                    </p>
                    <p className="text-[11px] text-[#8C8C8C]">{t.label}</p>
                  </div>
                  {t.open_alert_count > 0 && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        t.has_escalated_alert
                          ? "bg-rose-600 text-white"
                          : "bg-[#F55905] text-white"
                      }`}
                    >
                      {t.open_alert_count} alert
                      {t.open_alert_count > 1 ? "s" : ""}
                    </span>
                  )}
                </div>

                <div className="mt-3">
                  <span
                    className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge.classes}`}
                  >
                    {badge.label}
                  </span>
                </div>

                <p className="mt-2.5 text-[11px] text-[#8C8C8C]">
                  Waiter:{" "}
                  <span className="font-semibold text-[#1E1E1E]">
                    {t.serving_waiter_name ?? "—"}
                  </span>
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Audit Log Feed */}
      <section className="shadow-card rounded-[28px] border border-[#EFEFEF] bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.06em] text-[#8C8C8C]">
            <History className="h-4 w-4 text-[#1E1E1E]" />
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
                className={`min-h-8 cursor-pointer rounded-full px-3 text-[11px] font-semibold transition ${
                  auditFilter === pill.id
                    ? pill.id === "removals"
                      ? "bg-rose-600 text-white"
                      : "bg-[#1E1E1E] text-white"
                    : "bg-[#F3F3F3] text-[#5A5A5A] hover:text-[#1E1E1E]"
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>
        </div>

        {filteredLogs.length === 0 ? (
          <p className="mt-3 text-[13px] text-[#8C8C8C]">
            No matching audit log entries.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-[#F2F2F2]">
            {filteredLogs.slice(0, 40).map((log) => (
              <li
                key={log.id}
                className={`py-3 text-[13px] ${
                  log.is_removal ? "rounded-xl bg-rose-50/60 px-2.5" : ""
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                        log.is_removal
                          ? "bg-rose-100 text-rose-700"
                          : "bg-[#F3F3F3] text-[#5A5A5A]"
                      }`}
                    >
                      {log.actor_type}
                    </span>
                    <span className="font-semibold text-[#1E1E1E]">
                      {log.action.replace(/_/g, " ")}
                    </span>
                  </div>
                  <span className="text-[11px] text-[#8C8C8C]">
                    {formatTime(log.created_at)}
                  </span>
                </div>
                <p className="mt-1 text-[12px] text-[#8C8C8C]">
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
