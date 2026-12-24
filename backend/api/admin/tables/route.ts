import { NextResponse, type NextRequest } from "next/server";
import { adminTableCreateSchema } from "@/backend/domain/schemas";
import { generateQrToken, requireAdminApiContext } from "@/backend/lib/admin-auth";
import { scheduleBackgroundTask } from "@/backend/lib/background-tasks";
import { appendAuditLog } from "@/backend/lib/guest-session";
import { jsonError } from "@/backend/lib/http";
import { broadcastRealtimeSync } from "@/backend/lib/realtime-broadcast";

export async function POST(request: NextRequest) {
  const auth = await requireAdminApiContext();
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError("Invalid JSON body.", 400);
  }

  const parsed = adminTableCreateSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      parsed.error.issues[0]?.message ?? "Invalid table data.",
      400,
    );
  }

  const qrToken = generateQrToken(parsed.data.tableNumber);

  // Check if an inactive table with this table_number exists; if so reactivate with fresh QR
  const { data: existing } = await auth.supabase
    .from("dining_tables")
    .select("id, active")
    .eq("restaurant_id", auth.session.restaurantId)
    .eq("table_number", parsed.data.tableNumber)
    .maybeSingle();

  if (existing) {
    if (existing.active) {
      return jsonError(
        `Table ${parsed.data.tableNumber} already exists.`,
        409,
      );
    }

    const { data: reactivated, error: reactErr } = await auth.supabase
      .from("dining_tables")
      .update({
        label: parsed.data.label,
        qr_token: qrToken,
        active: true,
      })
      .eq("id", existing.id)
      .eq("restaurant_id", auth.session.restaurantId)
      .select("id, table_number, label, qr_token, active")
      .single();

    if (reactErr || !reactivated) {
      return jsonError(reactErr?.message ?? "Could not add table.", 500);
    }

    scheduleBackgroundTask(async () => {
      await Promise.all([
        appendAuditLog(auth.supabase, {
          restaurantId: auth.session.restaurantId,
          sessionId: null,
          actorType: "admin",
          actorId: auth.session.staffId,
          action: "table_added",
          details: { tableNumber: reactivated.table_number, label: reactivated.label },
        }),
        broadcastRealtimeSync({
          restaurantId: auth.session.restaurantId,
          scope: "tables",
        }),
      ]);
    });

    return NextResponse.json({ table: reactivated }, { status: 201 });
  }

  const { data, error } = await auth.supabase
    .from("dining_tables")
    .insert({
      restaurant_id: auth.session.restaurantId,
      table_number: parsed.data.tableNumber,
      label: parsed.data.label,
      qr_token: qrToken,
      active: true,
    })
    .select("id, table_number, label, qr_token, active")
    .single();

  if (error || !data) {
    return jsonError(error?.message ?? "Could not create table.", 500);
  }

  scheduleBackgroundTask(async () => {
    await Promise.all([
      appendAuditLog(auth.supabase, {
        restaurantId: auth.session.restaurantId,
        sessionId: null,
        actorType: "admin",
        actorId: auth.session.staffId,
        action: "table_added",
        details: { tableNumber: data.table_number, label: data.label },
      }),
      broadcastRealtimeSync({
        restaurantId: auth.session.restaurantId,
        scope: "tables",
      }),
    ]);
  });

  return NextResponse.json({ table: data }, { status: 201 });
}
