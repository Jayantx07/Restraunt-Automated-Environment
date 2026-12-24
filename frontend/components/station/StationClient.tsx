"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut, Printer, RefreshCw } from "lucide-react";
import type { KitchenMode } from "@/backend/domain/schemas";
import { KotTicketView } from "@/frontend/components/station/KotTicketView";
import { AppHeader } from "@/frontend/components/ui/AppHeader";
import { IconCircleButton } from "@/frontend/components/ui/IconCircleButton";
import { SplitActionPill } from "@/frontend/components/ui/SplitActionPill";
import { ToastBanner } from "@/frontend/components/ui/ToastBanner";
import { TwoToneHeading } from "@/frontend/components/ui/TwoToneHeading";
import { BrowserPrintDriver } from "@/frontend/lib/printing/browser-print-driver";
import type { KotTicketPayload } from "@/backend/lib/printing/printer-driver";
import type { PrintJobDTO } from "@/backend/lib/staff-board";
import { createSupabaseBrowserClient } from "@/frontend/lib/supabase/client";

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
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    try {
      const res = await fetch("/api/station/jobs", { cache: "no-store" });
      if (res.status === 401) {
        router.refresh();
        return;
      }
      if (res.ok) {
        const data = (await res.json()) as { jobs: PrintJobDTO[] };
        setJobs(data.jobs);
      }
    } catch {
      // Ignore transient offline / aborted background polling errors
    }
  }, [router]);

  const sendHeartbeat = useCallback(async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    try {
      await fetch("/api/station/heartbeat", { method: "POST" });
    } catch {
      // Silent fallback when offline or server restarts
    }
  }, []);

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

    void sendHeartbeat();
    const timer = setInterval(() => {
      void sendHeartbeat();
      void refreshJobs();
    }, 15_000);

    return () => {
      clearInterval(timer);
      if (supabase && channel) {
        void supabase.removeChannel(channel);
      }
    };
  }, [restaurantId, refreshJobs, sendHeartbeat]);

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

      await fetch(`/api/station/jobs/${job.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "printed" }),
      });
      showToast(
        `Table ${job.payload.tableNumber} Round ${job.payload.roundNo} marked printed.`,
      );
      await refreshJobs();
    } catch {
      showToast("Network unavailable — could not update print job.");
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
    } catch {
      showToast("Network unavailable — could not update job status.");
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
    } catch {
      showToast("Network unavailable — could not acknowledge ticket.");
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
    } catch {
      showToast("Network unavailable — could not queue reprint.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleLogout() {
    try {
      await fetch("/api/staff/logout", { method: "POST" });
    } finally {
      router.refresh();
    }
  }

  return (
    <>
      <style media="print">{`
        @page {
          size: 80mm auto;
          margin: 2mm;
        }
      `}</style>

      <div className="min-h-screen bg-[#F7F7F7] text-[#1E1E1E] print:hidden">
        <div className="mx-auto max-w-6xl px-4 pt-4 pb-16 sm:px-6">
          <AppHeader
            title={`${restaurantName} · ${
              kitchenMode === "screen_only"
                ? "Kitchen Order Board"
                : "KOT Station"
            }`}
            subtitle={
              kitchenMode === "screen_only"
                ? "Screen-Only Mode (No Printer Required)"
                : `Driver: ${driver.name}`
            }
            avatarFallback={restaurantName}
            rightActions={
              <>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-[11px] font-semibold text-emerald-700">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-600" />
                  Online
                </span>
                <IconCircleButton
                  onClick={() => void refreshJobs()}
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

          <div className="mt-4">
            <TwoToneHeading
              as="h1"
              primary={
                kitchenMode === "screen_only" ? "Kitchen" : "Counter KOT"
              }
              secondary={
                kitchenMode === "screen_only" ? "Live Queue" : "Print Station"
              }
              size="xl"
            />
          </div>

          <main className="mt-5 space-y-6">
            {/* New / Queued Jobs */}
            <section>
              <h2 className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[#8C8C8C]">
                New Kitchen Tickets ({queuedJobs.length})
              </h2>

              {queuedJobs.length === 0 ? (
                <div className="shadow-card mt-3 rounded-[28px] border border-dashed border-[#DFDFDF] bg-white p-8 text-center text-[13px] text-[#8C8C8C]">
                  Waiting for waiter-confirmed rounds...
                </div>
              ) : (
                <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2">
                  {queuedJobs.map((job) => (
                    <div
                      key={job.id}
                      className="shadow-card flex flex-col justify-between rounded-[28px] border-2 border-[#F55905]/60 bg-[#FFF2EA]/45 p-4"
                    >
                      <KotTicketView ticket={job.payload} />

                      <div className="mt-4 flex flex-wrap gap-2">
                        {kitchenMode === "screen_only" ? (
                          <SplitActionPill
                            disabled={busyId === job.id}
                            onClick={() => void handleAcknowledge(job)}
                            label="Acknowledge / Done"
                            rightIcon="chevrons"
                          />
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={busyId === job.id}
                              onClick={() => void handlePrint(job)}
                              className="inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-full bg-[#1E1E1E] px-4 text-[13px] font-semibold text-white transition hover:bg-[#F55905] disabled:opacity-60"
                            >
                              <Printer className="h-4 w-4" />
                              <span>Print Ticket (80 mm)</span>
                            </button>
                            <button
                              type="button"
                              disabled={busyId === job.id}
                              onClick={() =>
                                void handleMarkStatus(job, "printed")
                              }
                              className="min-h-11 cursor-pointer rounded-full border border-emerald-200 bg-emerald-50 px-3.5 text-[12px] font-semibold text-emerald-700"
                            >
                              Mark Printed
                            </button>
                            <button
                              type="button"
                              disabled={busyId === job.id}
                              onClick={() =>
                                void handleMarkStatus(job, "failed")
                              }
                              className="min-h-11 cursor-pointer rounded-full border border-rose-200 bg-rose-50 px-3.5 text-[12px] font-semibold text-rose-700"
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
              <h2 className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[#8C8C8C]">
                Recent Tickets ({historyJobs.length})
              </h2>

              {historyJobs.length === 0 ? (
                <p className="mt-2 text-[13px] text-[#8C8C8C]">
                  No completed or failed tickets yet.
                </p>
              ) : (
                <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {historyJobs.map((job) => (
                    <div
                      key={job.id}
                      className="shadow-card flex flex-col justify-between rounded-[26px] border border-[#EFEFEF] bg-white p-4"
                    >
                      <div>
                        <div className="mb-3 flex items-center justify-between">
                          <span
                            className={`rounded-full px-3 py-0.5 text-[10px] font-bold uppercase ${
                              job.status === "printed"
                                ? "bg-emerald-50 text-emerald-700"
                                : job.status === "failed"
                                  ? "bg-rose-50 text-rose-700"
                                  : "bg-sky-50 text-sky-700"
                            }`}
                          >
                            {job.status === "manual_sent"
                              ? "Sent Manually"
                              : job.status}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {job.payload?.jobType === "void" && (
                              <span className="rounded-full bg-rose-600 px-2.5 py-0.5 text-[10px] font-bold text-white">
                                VOID
                              </span>
                            )}
                            {job.is_reprint && (
                              <span className="rounded-full bg-[#1E1E1E] px-2.5 py-0.5 text-[10px] font-bold text-white">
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
                          className="min-h-10 flex-1 cursor-pointer rounded-full border border-[#EBEBEB] bg-[#F7F7F7] px-3 text-[12px] font-semibold text-[#1E1E1E]"
                        >
                          Print Again
                        </button>
                        <button
                          type="button"
                          disabled={busyId === job.id}
                          onClick={() => void handleReprint(job)}
                          className="min-h-10 cursor-pointer rounded-full border border-[#F55905]/25 bg-[#FFF2EA] px-3.5 text-[12px] font-semibold text-[#8A2F07]"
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
        </div>

        <ToastBanner message={toast} />
      </div>

      {/* Print-only 80 mm thermal ticket */}
      <div className="hidden print:block">
        {activeTicket && <KotTicketView ticket={activeTicket} forPrint />}
      </div>
    </>
  );
}
