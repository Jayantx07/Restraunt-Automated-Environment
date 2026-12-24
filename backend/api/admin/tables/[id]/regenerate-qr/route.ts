import { NextResponse, type NextRequest } from "next/server";
import { generateQrToken, requireAdminApiContext } from "@/backend/lib/admin-auth";
import { scheduleBackgroundTask } from "@/backend/lib/background-tasks";
import { appendAuditLog } from "@/backend/lib/guest-session";
import { jsonError } from "@/backend/lib/http";
import { broadcastRealtimeSync } from "@/backend/lib/realtime-broadcast";

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminApiContext();
  if (!auth.ok) return auth.response;
  const { id } = await context.params;

  const { data: table } = await auth.supabase
    .from("dining_tables")
    .select("id, table_number, label")
    .eq("id", id)
    .eq("restaurant_id", auth.session.restaurantId)
    .eq("active", true)
    .maybeSingle();

  if (!table) {
    return jsonError("Table not found.", 404);
  }

  const nextQrToken = generateQrToken(table.table_number);

  const { data: updated, error } = await auth.supabase
    .from("dining_tables")
    .update({ qr_token: nextQrToken })
    .eq("id", id)
    .eq("restaurant_id", auth.session.restaurantId)
    .select("id, table_number, label, qr_token")
    .single();

  if (error || !updated) {
    return jsonError(error?.message ?? "Could not regenerate QR token.", 500);
  }

  scheduleBackgroundTask(async () => {
    await Promise.all([
      appendAuditLog(auth.supabase, {
        restaurantId: auth.session.restaurantId,
        sessionId: null,
        actorType: "admin",
        actorId: auth.session.staffId,
        action: "qr_token_regenerated",
        details: { tableId: updated.id, tableNumber: updated.table_number },
      }),
      broadcastRealtimeSync({
        restaurantId: auth.session.restaurantId,
        scope: "tables",
      }),
    ]);
  });

  return NextResponse.json({ table: updated });
}
