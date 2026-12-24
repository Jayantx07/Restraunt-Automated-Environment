import { NextResponse, type NextRequest } from "next/server";
import { adminOfferSchema } from "@/backend/domain/schemas";
import { requireAdminApiContext } from "@/backend/lib/admin-auth";
import { scheduleBackgroundTask } from "@/backend/lib/background-tasks";
import { appendAuditLog } from "@/backend/lib/guest-session";
import { jsonError } from "@/backend/lib/http";
import { broadcastRealtimeSync } from "@/backend/lib/realtime-broadcast";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminApiContext();
  if (!auth.ok) return auth.response;
  const { id } = await context.params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError("Invalid JSON body.", 400);
  }

  const parsed = adminOfferSchema.partial().safeParse(body);
  if (!parsed.success) {
    return jsonError(
      parsed.error.issues[0]?.message ?? "Invalid offer update.",
      400,
    );
  }

  const d = parsed.data;
  const updates: Record<string, unknown> = {};
  if (d.name !== undefined) updates.name = d.name;
  if (d.bannerText !== undefined) updates.banner_text = d.bannerText || null;
  if (d.active !== undefined) updates.active = d.active;
  if (d.startAt !== undefined)
    updates.start_at = new Date(d.startAt).toISOString();
  if (d.endAt !== undefined) updates.end_at = new Date(d.endAt).toISOString();
  if (d.percentOff !== undefined) updates.percent_off = d.percentOff;
  if (d.buyQty !== undefined) updates.buy_qty = d.buyQty;
  if (d.freeQty !== undefined) updates.free_qty = d.freeQty;

  const { data, error } = await auth.supabase
    .from("offers")
    .update(updates)
    .eq("id", id)
    .eq("restaurant_id", auth.session.restaurantId)
    .select("*")
    .maybeSingle();

  if (error || !data) {
    return jsonError(error?.message ?? "Offer not found.", 404);
  }

  scheduleBackgroundTask(async () => {
    await Promise.all([
      appendAuditLog(auth.supabase, {
        restaurantId: auth.session.restaurantId,
        sessionId: null,
        actorType: "admin",
        actorId: auth.session.staffId,
        action: d.active !== undefined ? (d.active ? "offer_enabled" : "offer_disabled") : "offer_updated",
        details: { offerId: data.id, name: data.name },
      }),
      broadcastRealtimeSync({
        restaurantId: auth.session.restaurantId,
        scope: "menu",
      }),
    ]);
  });

  return NextResponse.json({ offer: data });
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminApiContext();
  if (!auth.ok) return auth.response;
  const { id } = await context.params;

  const { error } = await auth.supabase
    .from("offers")
    .delete()
    .eq("id", id)
    .eq("restaurant_id", auth.session.restaurantId);

  if (error) {
    return jsonError(error.message, 500);
  }

  scheduleBackgroundTask(async () => {
    await Promise.all([
      appendAuditLog(auth.supabase, {
        restaurantId: auth.session.restaurantId,
        sessionId: null,
        actorType: "admin",
        actorId: auth.session.staffId,
        action: "offer_deleted",
        details: { offerId: id },
      }),
      broadcastRealtimeSync({
        restaurantId: auth.session.restaurantId,
        scope: "menu",
      }),
    ]);
  });

  return NextResponse.json({ ok: true });
}
