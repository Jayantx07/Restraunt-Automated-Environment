import { NextResponse, type NextRequest } from "next/server";
import { adminStaffUpdateSchema } from "@/backend/domain/schemas";
import {
  invalidateAdminAuthCache,
  requireAdminApiContext,
} from "@/backend/lib/admin-auth";
import { invalidateStaffAuthCache } from "@/backend/lib/staff-auth";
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

  const parsed = adminStaffUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      parsed.error.issues[0]?.message ?? "Invalid staff update.",
      400,
    );
  }

  const { data: target } = await auth.supabase
    .from("staff")
    .select("id, name, role, active")
    .eq("id", id)
    .eq("restaurant_id", auth.session.restaurantId)
    .maybeSingle();

  if (!target) {
    return jsonError("Staff member not found.", 404);
  }

  if (parsed.data.active !== undefined) {
    if (target.id === auth.session.staffId && !parsed.data.active) {
      return jsonError("You cannot deactivate your own admin account.", 400);
    }
    const { error } = await auth.supabase
      .from("staff")
      .update({ active: parsed.data.active })
      .eq("id", id)
      .eq("restaurant_id", auth.session.restaurantId);

    if (error) {
      return jsonError(error.message, 500);
    }

    invalidateStaffAuthCache(id);
    invalidateAdminAuthCache(id);

    scheduleBackgroundTask(async () => {
      await Promise.all([
        appendAuditLog(auth.supabase, {
          restaurantId: auth.session.restaurantId,
          sessionId: null,
          actorType: "admin",
          actorId: auth.session.staffId,
          action: parsed.data.active ? "staff_activated" : "staff_deactivated",
          details: { staffId: id, name: target.name },
        }),
        broadcastRealtimeSync({
          restaurantId: auth.session.restaurantId,
          scope: "tables",
        }),
      ]);
    });
  }

  if (parsed.data.pin !== undefined) {
    const { error: pinErr } = await auth.supabase.rpc("set_staff_pin", {
      p_staff_id: id,
      p_restaurant_id: auth.session.restaurantId,
      p_pin: parsed.data.pin,
    });
    if (pinErr) {
      if (pinErr.code === "23505") {
        return jsonError(
          "That 4-digit PIN is already used by another staff member.",
          409,
        );
      }
      return jsonError(
        "Could not reset PIN. Ensure migration 0002_admin_enhancements.sql is applied.",
        500,
      );
    }

    await appendAuditLog(auth.supabase, {
      restaurantId: auth.session.restaurantId,
      sessionId: null,
      actorType: "admin",
      actorId: auth.session.staffId,
      action: "staff_pin_reset",
      details: { staffId: id, name: target.name },
    });
  }

  return NextResponse.json({ ok: true });
}
