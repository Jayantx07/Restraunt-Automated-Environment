import { NextResponse, type NextRequest } from "next/server";
import { adminCategorySchema } from "@/backend/domain/schemas";
import { requireAdminApiContext } from "@/backend/lib/admin-auth";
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

  const parsed = adminCategorySchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      parsed.error.issues[0]?.message ?? "Invalid category data.",
      400,
    );
  }

  const { data, error } = await auth.supabase
    .from("menu_categories")
    .insert({
      restaurant_id: auth.session.restaurantId,
      name_en: parsed.data.nameEn,
      name_hi: parsed.data.nameHi || null,
      sort_order: parsed.data.sortOrder,
      active: parsed.data.active,
    })
    .select("id, name_en, name_hi, sort_order, active")
    .single();

  if (error || !data) {
    return jsonError(error?.message ?? "Could not create category.", 500);
  }

  scheduleBackgroundTask(async () => {
    await Promise.all([
      appendAuditLog(auth.supabase, {
        restaurantId: auth.session.restaurantId,
        sessionId: null,
        actorType: "admin",
        actorId: auth.session.staffId,
        action: "category_created",
        details: { categoryId: data.id, nameEn: data.name_en },
      }),
      broadcastRealtimeSync({
        restaurantId: auth.session.restaurantId,
        scope: "menu",
      }),
    ]);
  });

  return NextResponse.json({ category: data }, { status: 201 });
}
