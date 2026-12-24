import { NextResponse, type NextRequest } from "next/server";
import { appendAuditLog } from "@/backend/lib/guest-session";
import { jsonError } from "@/backend/lib/http";
import { reprintExistingPrintJob } from "@/backend/lib/printing/kot-service";
import type { KotTicketPayload } from "@/backend/lib/printing/printer-driver";
import { requireStaffApiContext } from "@/backend/lib/staff-auth";

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ jobId: string }> },
) {
  const auth = await requireStaffApiContext();
  if (!auth.ok) return auth.response;
  const { jobId } = await context.params;

  const { data: job } = await auth.supabase
    .from("print_jobs")
    .select("id, session_id, round_id, payload")
    .eq("id", jobId)
    .eq("restaurant_id", auth.session.restaurantId)
    .maybeSingle();

  if (!job) {
    return jsonError("Print job not found.", 404);
  }

  const payload = (job.payload ?? {}) as KotTicketPayload;

  const created = await reprintExistingPrintJob(auth.supabase, {
    restaurantId: auth.session.restaurantId,
    restaurantName: auth.session.restaurantName,
    sessionId: job.session_id,
    roundId: job.round_id,
    waiterName: auth.session.name,
    originalPayload: payload,
  });

  if (!created) {
    return jsonError("Could not queue reprint.", 500);
  }

  await appendAuditLog(auth.supabase, {
    restaurantId: auth.session.restaurantId,
    sessionId: job.session_id,
    actorType: "waiter",
    actorId: auth.session.staffId,
    action: "kot_reprint_requested",
    details: { originalJobId: jobId, newJobId: created.id, source: "station" },
  });

  return NextResponse.json({ ok: true, jobId: created.id }, { status: 201 });
}
