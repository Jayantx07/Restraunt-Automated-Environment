import { NextResponse, type NextRequest } from "next/server";
import { adminMenuItemSchema } from "@/backend/domain/schemas";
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

  const parsed = adminMenuItemSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      parsed.error.issues[0]?.message ?? "Invalid dish data.",
      400,
    );
  }

  const d = parsed.data;
  const { data, error } = await auth.supabase
    .from("menu_items")
    .insert({
      restaurant_id: auth.session.restaurantId,
      category_id: d.categoryId,
      veg: d.veg,
      name_en: d.nameEn,
      name_hi: d.nameHi || null,
      subtitle_en: d.subtitleEn || null,
      subtitle_hi: d.subtitleHi || null,
      description: d.description || null,
      photo_url: d.photoUrl || null,
      tags: d.tags,
      spice_level: d.spiceLevel ?? null,
      serves: d.serves ?? null,
      is_signature: d.isSignature,
      variants: d.variants,
      price_paise: d.pricePaise,
      prep_time_minutes: d.prepTimeMinutes,
      available: d.available,
      sort_order: d.sortOrder,
    })
    .select("*")
    .single();

  if (error || !data) {
    return jsonError(error?.message ?? "Could not create dish.", 500);
  }

  scheduleBackgroundTask(async () => {
    await Promise.all([
      appendAuditLog(auth.supabase, {
        restaurantId: auth.session.restaurantId,
        sessionId: null,
        actorType: "admin",
        actorId: auth.session.staffId,
        action: "dish_created",
        details: { dishId: data.id, nameEn: data.name_en, pricePaise: data.price_paise },
      }),
      broadcastRealtimeSync({
        restaurantId: auth.session.restaurantId,
        scope: "menu",
      }),
    ]);
  });

  return NextResponse.json({ item: data }, { status: 201 });
}
