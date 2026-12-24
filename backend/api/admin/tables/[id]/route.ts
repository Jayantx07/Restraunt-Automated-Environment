import { NextResponse, type NextRequest } from "next/server";
import { requireAdminApiContext } from "@/backend/lib/admin-auth";
import { scheduleBackgroundTask } from "@/backend/lib/background-tasks";
import { appendAuditLog } from "@/backend/lib/guest-session";
import { jsonError } from "@/backend/lib/http";
import { broadcastRealtimeSync } from "@/backend/lib/realtime-broadcast";

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminApiContext();
  if (!auth.ok) return auth.response;
  const { id } = await context.params;

  const { data: activeSess } = await auth.supabase
    .from("table_sessions")
    .select("id, state")
    .eq("restaurant_id", auth.session.restaurantId)
    .eq("table_id", id)
    .is("closed_at", null)
    .maybeSingle();

  if (activeSess && activeSess.state !== "empty") {
    return jsonError(
      "Cannot remove a table with an active guest session. Clear or pay the table first.",
      409,
    );
  }

  // Soft-deactivate so historical sessions remain intact and old QR stops working immediately
  const { data, error } = await auth.supabase
    .from("dining_tables")
    .update({ active: false })
    .eq("id", id)
    .eq("restaurant_id", auth.session.restaurantId)
    .select("id, table_number, label")
    .maybeSingle();

  if (error || !data) {
    return jsonError(error?.message ?? "Table not found.", 404);
  }

  scheduleBackgroundTask(async () => {
    await Promise.all([
      appendAuditLog(auth.supabase, {
        restaurantId: auth.session.restaurantId,
        sessionId: null,
        actorType: "admin",
        actorId: auth.session.staffId,
        action: "table_removed",
        details: { tableId: data.id, tableNumber: data.table_number },
      }),
      broadcastRealtimeSync({
        restaurantId: auth.session.restaurantId,
        scope: "tables",
      }),
    ]);
  });

  return NextResponse.json({ ok: true });
}
