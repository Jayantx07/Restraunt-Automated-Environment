import { NextResponse, type NextRequest } from "next/server";
import { adminSettingsSchema } from "@/backend/domain/schemas";
import { requireAdminApiContext } from "@/backend/lib/admin-auth";
import { scheduleBackgroundTask } from "@/backend/lib/background-tasks";
import { appendAuditLog } from "@/backend/lib/guest-session";
import { jsonError } from "@/backend/lib/http";
import { broadcastRealtimeSync } from "@/backend/lib/realtime-broadcast";

export async function PATCH(request: NextRequest) {
  const auth = await requireAdminApiContext();
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError("Invalid JSON body.", 400);
  }

  const parsed = adminSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      parsed.error.issues[0]?.message ?? "Invalid settings data.",
      400,
    );
  }

  const d = parsed.data;

  const [restRes, settingsRes] = await Promise.all([
    auth.supabase
      .from("restaurants")
      .update({
        name: d.restaurantName,
        logo_url: d.logoUrl || null,
      })
      .eq("id", auth.session.restaurantId)
      .select("id, slug, name, city, logo_url")
      .single(),
    auth.supabase
      .from("restaurant_settings")
      .upsert(
        {
          restaurant_id: auth.session.restaurantId,
          scan_timeout_minutes: d.scanTimeoutMinutes,
          alert_escalation_minutes: d.alertEscalationMinutes,
          google_review_url: d.googleReviewUrl,
          require_table_pin: d.requireTablePin,
          kitchen_mode: d.kitchenMode,
          service_mode: d.serviceMode,
          kitchen_queue_eta_enabled: d.kitchenQueueEtaEnabled,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "restaurant_id" },
      )
      .select(
        "scan_timeout_minutes, alert_escalation_minutes, google_review_url, require_table_pin, kitchen_mode, service_mode, kitchen_queue_eta_enabled",
      )
      .single(),
  ]);

  if (restRes.error || settingsRes.error) {
    return jsonError(
      restRes.error?.message ??
        settingsRes.error?.message ??
        "Could not update settings.",
      500,
    );
  }

  scheduleBackgroundTask(async () => {
    await Promise.all([
      appendAuditLog(auth.supabase, {
        restaurantId: auth.session.restaurantId,
        sessionId: null,
        actorType: "admin",
        actorId: auth.session.staffId,
        action: "settings_updated",
        details: {
          restaurantName: d.restaurantName,
          scanTimeoutMinutes: d.scanTimeoutMinutes,
          alertEscalationMinutes: d.alertEscalationMinutes,
          kitchenMode: d.kitchenMode,
          serviceMode: d.serviceMode,
          kitchenQueueEtaEnabled: d.kitchenQueueEtaEnabled,
        },
      }),
      broadcastRealtimeSync({
        restaurantId: auth.session.restaurantId,
        scope: "menu",
      }),
    ]);
  });

  return NextResponse.json({
    restaurant: restRes.data,
    settings: settingsRes.data,
  });
}
