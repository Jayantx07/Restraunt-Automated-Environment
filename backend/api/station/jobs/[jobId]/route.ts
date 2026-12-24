import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { scheduleBackgroundTask } from "@/backend/lib/background-tasks";
import { appendAuditLog } from "@/backend/lib/guest-session";
import { jsonError } from "@/backend/lib/http";
import { broadcastRealtimeSync } from "@/backend/lib/realtime-broadcast";
import { requireStaffApiContext } from "@/backend/lib/staff-auth";

const updateJobSchema = z.object({
  status: z.enum(["printed", "failed", "queued"]),
  errorMessage: z.string().trim().max(240).nullable().optional(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ jobId: string }> },
) {
  const auth = await requireStaffApiContext();
  if (!auth.ok) return auth.response;
  const { jobId } = await context.params;

  const body = await request.json().catch(() => null);
  const parsed = updateJobSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError("Invalid print job status update.", 400);
  }

  const nowIso = new Date().toISOString();
  const updates: Record<string, unknown> = {
    status: parsed.data.status,
  };
  if (parsed.data.status === "printed") {
    updates.printed_at = nowIso;
    updates.error_message = null;
  } else if (parsed.data.status === "failed") {
    updates.error_message =
      parsed.data.errorMessage || "Printer failed or offline";
  } else if (parsed.data.status === "queued") {
    updates.error_message = null;
  }

  const { data: updated, error } = await auth.supabase
    .from("print_jobs")
    .update(updates)
    .eq("id", jobId)
    .eq("restaurant_id", auth.session.restaurantId)
    .select("id, session_id, round_id, status")
    .maybeSingle();

  if (error || !updated) {
    return jsonError(error?.message ?? "Print job not found.", 404);
  }

  scheduleBackgroundTask(async () => {
    await Promise.all([
      appendAuditLog(auth.supabase, {
        restaurantId: auth.session.restaurantId,
        sessionId: updated.session_id,
        actorType: "waiter",
        actorId: auth.session.staffId,
        action:
          parsed.data.status === "printed"
            ? "kot_printed"
            : parsed.data.status === "failed"
              ? "kot_print_failed"
              : "kot_requeued",
        details: { jobId: updated.id, errorMessage: parsed.data.errorMessage ?? null },
      }),
      broadcastRealtimeSync({
        restaurantId: auth.session.restaurantId,
        sessionId: updated.session_id,
        scope: "print_jobs",
      }),
    ]);
  });

  return NextResponse.json({ ok: true, job: updated });
}
