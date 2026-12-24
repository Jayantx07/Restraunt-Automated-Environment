import { NextResponse, type NextRequest } from "next/server";
import { appendAuditLog } from "@/backend/lib/guest-session";
import { jsonError } from "@/backend/lib/http";
import { requireStaffApiContext } from "@/backend/lib/staff-auth";

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ jobId: string }> },
) {
  const auth = await requireStaffApiContext();
  if (!auth.ok) return auth.response;
  const { jobId } = await context.params;

  const nowIso = new Date().toISOString();
  const { data: updated, error } = await auth.supabase
    .from("print_jobs")
    .update({
      status: "manual_sent",
      manual_sent_by: auth.session.staffId,
      manual_sent_at: nowIso,
    })
    .eq("id", jobId)
    .eq("restaurant_id", auth.session.restaurantId)
    .select("id, session_id, round_id")
    .maybeSingle();

  if (error || !updated) {
    return jsonError(error?.message ?? "Print job not found.", 404);
  }

  await appendAuditLog(auth.supabase, {
    restaurantId: auth.session.restaurantId,
    sessionId: updated.session_id,
    actorType: "waiter",
    actorId: auth.session.staffId,
    action: "kot_sent_manually",
    details: { jobId: updated.id, roundId: updated.round_id },
  });

  return NextResponse.json({ ok: true });
}
