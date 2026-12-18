"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { KitchenMode } from "@/domain/schemas";
import { KotTicketView } from "@/components/station/KotTicketView";
import { BrowserPrintDriver } from "@/lib/printing/browser-print-driver";
import type { KotTicketPayload } from "@/lib/printing/printer-driver";
import type { PrintJobDTO } from "@/lib/staff-board";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

interface StationClientProps {
  restaurantId: string;
  restaurantName: string;
  kitchenMode?: KitchenMode;
  initialJobs: PrintJobDTO[];
}

export function StationClient({
  restaurantId,
  restaurantName,
  kitchenMode = "screen_only",
  initialJobs,
}: StationClientProps) {
  const router = useRouter();
  const [jobs, setJobs] = useState<PrintJobDTO[]>(initialJobs);
  const [activeTicket, setActiveTicket] = useState<KotTicketPayload | null>(
    null,
  );
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((curr) => (curr === msg ? null : curr)), 3500);
  }, []);

  const driver = useMemo(
    () => new BrowserPrintDriver((ticket) => setActiveTicket(ticket)),
    [],
  );

  const refreshJobs = useCallback(async () => {
    const res = await fetch("/api/station/jobs", { cache: "no-store" });
    if (res.status === 401) {
      router.refresh();
      return;
    }
    if (res.ok) {
      const data = (await res.json()) as { jobs: PrintJobDTO[] };
      setJobs(data.jobs);
    }
  }, [router]);

  // Realtime subscription + 15s heartbeat/poll
  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    const channel = supabase
      ? supabase
          .channel(`station-print-jobs-${restaurantId}`)
          .on(
            "postgres_changes",
            {
              event: "*",
              schema: "public",
              table: "print_jobs",
              filter: `restaurant_id=eq.${restaurantId}`,
            },
            () => void refreshJobs(),
          )
          .subscribe()
      : null;

    const timer = setInterval(() => {
      void fetch("/api/station/heartbeat", { method: "POST" });
      void refreshJobs();
    }, 15_000);

    return () => {
      clearInterval(timer);
      if (supabase && channel) {
        void supabase.removeChannel(channel);
      }
    };
  }, [restaurantId, refreshJobs]);

  const queuedJobs = useMemo(
    () => jobs.filter((j) => j.status === "queued"),
    [jobs],
  );
  const historyJobs = useMemo(
    () => jobs.filter((j) => j.status !== "queued"),
    [jobs],
  );

  async function handlePrint(job: PrintJobDTO) {
    setBusyId(job.id);
    try {
      const result = await driver.printTicket(job.payload);
      if (!result.ok) {
        await fetch(`/api/station/jobs/${job.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            status: "failed",
            errorMessage: result.error ?? "Print failed",
          }),
        });
        showToast(result.error ?? "Print failed.");
        await refreshJobs();
        return;
      }

      // Mark printed after print dialog completes
      await fetch(`/api/station/jobs/${job.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "printed" }),
      });
      showToast(
        `Table ${job.payload.tableNumber} Round ${job.payload.roundNo} marked printed.`,
      );
      await refreshJobs();
    } finally {
      setBusyId(null);
    }
  }

  async function handleMarkStatus(
    job: PrintJobDTO,
    status: "printed" | "failed",
  ) {
    setBusyId(job.id);
    try {
      await fetch(`/api/station/jobs/${job.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status,
          ...(status === "failed"
            ? { errorMessage: "Marked failed at counter station" }
            : {}),
        }),
      });
      showToast(
        status === "printed"
          ? "Marked printed."
          : "Marked failed — waiter phone notified.",
      );
      await refreshJobs();
    } finally {
      setBusyId(null);
    }
  }

  async function handleAcknowledge(job: PrintJobDTO) {
    setBusyId(job.id);
    try {
      await fetch(`/api/staff/print-jobs/${job.id}/manual-sent`, {
        method: "POST",
      });
      showToast(
        `Table ${job.payload.tableNumber} Round ${job.payload.roundNo} acknowledged.`,
      );
      await refreshJobs();
    } finally {
      setBusyId(null);
    }
  }

  async function handleReprint(job: PrintJobDTO) {
    setBusyId(job.id);
    try {
      const res = await fetch(`/api/station/jobs/${job.id}/reprint`, {
        method: "POST",
      });
      if (!res.ok) {
        showToast("Could not queue reprint.");
        return;
      }
      showToast("Reprint ticket queued.");
      await refreshJobs();
    } finally {
      setBusyId(null);
    }
  }

  async function handleLogout() {
    await fetch("/api/staff/logout", { method: "POST" });
    router.refresh();
  }

  return (
    <>
      {/* 80 mm thermal print CSS scoped to /station */}
      <style media="print">{`
        @page {
          size: 80mm auto;
          margin: 2mm;
        }
      `}</style>

      {/* Screen UI */}
      <div className="min-h-screen bg-stone-100 text-stone-900 print:hidden">
        <header className="sticky top-0 z-20 border-b border-stone-200 bg-white px-4 py-3">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold text-stone-900">
                  {restaurantName} ·{" "}
                  {kitchenMode === "screen_only"
                    ? "Kitchen Order Board"
                    : "KOT Station"}
                </h1>
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                  Online
                </span>
              </div>
              <p className="text-xs text-stone-500">
                {kitchenMode === "screen_only"
                  ? "Screen-Only Mode (No Printer Required)"
                  : `Driver: ${driver.name}`}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void refreshJobs()}
                className="min-h-9 rounded-xl border border-stone-300 bg-white px-3 text-xs font-semibold"
              >
                Refresh
              </button>
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="min-h-9 rounded-xl border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-700"
              >
                Sign out
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-5xl space-y-6 px-4 py-5">
          {/* New / Queued Jobs */}
          <section>
            <h2 className="text-sm font-bold uppercase tracking-wide text-stone-700">
              New Kitchen Tickets ({queuedJobs.length})
            </h2>

            {queuedJobs.length === 0 ? (
              <div className="mt-3 rounded-2xl border border-dashed border-stone-300 bg-white p-6 text-center text-sm text-stone-500">
                Waiting for waiter-confirmed rounds...
              </div>
            ) : (
              <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2">
                {queuedJobs.map((job) => (
                  <div
                    key={job.id}
                    className="flex flex-col justify-between rounded-2xl border-2 border-amber-400 bg-amber-50/40 p-4 shadow-xs"
                  >
                    <KotTicketView ticket={job.payload} />

                    <div className="mt-3 flex flex-wrap gap-2">
                      {kitchenMode === "screen_only" ? (
                        <button
                          type="button"
                          disabled={busyId === job.id}
                          onClick={() => void handleAcknowledge(job)}
                          className="min-h-11 flex-1 rounded-xl bg-emerald-700 px-4 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
                        >
                          Acknowledge / Done
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={busyId === job.id}
                            onClick={() => void handlePrint(job)}
                            className="min-h-11 flex-1 rounded-xl bg-amber-700 px-4 text-sm font-bold text-white hover:bg-amber-800 disabled:opacity-60"
                          >
                            Print Ticket (80 mm)
                          </button>
                          <button
                            type="button"
                            disabled={busyId === job.id}
                            onClick={() => void handleMarkStatus(job, "printed")}
                            className="min-h-11 rounded-xl border border-emerald-300 bg-emerald-50 px-3 text-xs font-bold text-emerald-800"
                          >
                            Mark Printed
                          </button>
                          <button
                            type="button"
                            disabled={busyId === job.id}
                            onClick={() => void handleMarkStatus(job, "failed")}
                            className="min-h-11 rounded-xl border border-red-200 bg-red-50 px-3 text-xs font-bold text-red-700"
                          >
                            Mark Failed
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Recent Printed / Failed / Manual */}
          <section>
            <h2 className="text-sm font-bold uppercase tracking-wide text-stone-700">
              Recent Tickets ({historyJobs.length})
            </h2>

            {historyJobs.length === 0 ? (
              <p className="mt-2 text-sm text-stone-500">
                No completed or failed tickets yet.
              </p>
            ) : (
              <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {historyJobs.map((job) => (
                  <div
                    key={job.id}
                    className="flex flex-col justify-between rounded-2xl border border-stone-200 bg-white p-3.5 shadow-xs"
                  >
                    <div>
                      <div className="mb-2 flex items-center justify-between">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                            job.status === "printed"
                              ? "bg-emerald-100 text-emerald-800"
                              : job.status === "failed"
                                ? "bg-red-100 text-red-700"
                                : "bg-sky-100 text-sky-800"
                          }`}
                        >
                          {job.status === "manual_sent"
                            ? "Sent Manually"
                            : job.status}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {job.payload?.jobType === "void" && (
                            <span className="rounded-md bg-red-700 px-2 py-0.5 text-[10px] font-bold text-white">
                              VOID
                            </span>
                          )}
                          {job.is_reprint && (
                            <span className="rounded-md bg-stone-900 px-2 py-0.5 text-[10px] font-bold text-white">
                              REPRINT
                            </span>
                          )}
                        </div>
                      </div>

                      <KotTicketView ticket={job.payload} />
                    </div>

                    <div className="mt-3 flex gap-2">
                      <button
                        type="button"
                        disabled={busyId === job.id}
                        onClick={() => void handlePrint(job)}
                        className="min-h-9 flex-1 rounded-xl border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-800"
                      >
                        Print Again
                      </button>
                      <button
                        type="button"
                        disabled={busyId === job.id}
                        onClick={() => void handleReprint(job)}
                        className="min-h-9 rounded-xl border border-amber-300 bg-amber-50 px-3 text-xs font-semibold text-amber-900"
                      >
                        Queue Reprint
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </main>

        {toast && (
          <div className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full bg-stone-900 px-4 py-2.5 text-xs font-semibold text-white shadow-lg">
            {toast}
          </div>
        )}
      </div>

      {/* Print-only 80 mm thermal ticket */}
      <div className="hidden print:block">
        {activeTicket && <KotTicketView ticket={activeTicket} forPrint />}
      </div>
    </>
  );
}
