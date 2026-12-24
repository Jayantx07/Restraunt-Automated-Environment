import { NextResponse, type NextRequest } from "next/server";
import { createRatingSchema } from "@/backend/domain/schemas";
import { scheduleBackgroundTask } from "@/backend/lib/background-tasks";
import {
  getOrCreateActiveSession,
  resolveTableBySlugAndToken,
  scheduleAuditLog,
} from "@/backend/lib/guest-session";
import { jsonError } from "@/backend/lib/http";
import { broadcastRealtimeSync } from "@/backend/lib/realtime-broadcast";
import { createSupabaseAdminClient } from "@/backend/lib/supabase/server";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ restaurantSlug: string; tableToken: string }> },
) {
  const { restaurantSlug, tableToken } = await context.params;
  const supabase = createSupabaseAdminClient();
  if (!supabase) {
    return jsonError("Supabase is not configured.", 503);
  }

  const ctx = await resolveTableBySlugAndToken(
    supabase,
    restaurantSlug,
    tableToken,
  );
  if (!ctx) {
    return jsonError("Table not found.", 404);
  }

  const session = await getOrCreateActiveSession(supabase, ctx, {
    createScanIfEmpty: false,
  });
  if (!session || session.state !== "paid") {
    return jsonError("Ratings are available after the table is paid.", 409);
  }

  const body = await request.json().catch(() => null);
  const parsed = createRatingSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      parsed.error.issues[0]?.message ?? "Invalid rating.",
      400,
    );
  }

  const { error } = await supabase.from("ratings").upsert(
    {
      restaurant_id: ctx.restaurant.id,
      session_id: session.id,
      stars: parsed.data.stars,
      comment: parsed.data.comment ?? null,
    },
    { onConflict: "session_id" },
  );

  if (error) {
    return jsonError("Could not save rating.", 500);
  }

  scheduleAuditLog(supabase, {
    restaurantId: ctx.restaurant.id,
    sessionId: session.id,
    actorType: "guest",
    action: "rating_submitted",
    details: { stars: parsed.data.stars },
  });
  scheduleBackgroundTask(() =>
    broadcastRealtimeSync({
      restaurantId: ctx.restaurant.id,
      sessionId: session.id,
      scope: "tables",
    }),
  );

  return NextResponse.json({ ok: true });
}
