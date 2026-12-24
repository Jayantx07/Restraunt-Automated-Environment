import { NextResponse, type NextRequest } from "next/server";
import { adminCategorySchema } from "@/backend/domain/schemas";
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

  const parsed = adminCategorySchema.partial().safeParse(body);
  if (!parsed.success) {
    return jsonError(
      parsed.error.issues[0]?.message ?? "Invalid category update.",
      400,
    );
  }

  const updates: Record<string, unknown> = {};
  if (parsed.data.nameEn !== undefined) updates.name_en = parsed.data.nameEn;
  if (parsed.data.nameHi !== undefined)
    updates.name_hi = parsed.data.nameHi || null;
  if (parsed.data.sortOrder !== undefined)
    updates.sort_order = parsed.data.sortOrder;
  if (parsed.data.active !== undefined) updates.active = parsed.data.active;

  const { data, error } = await auth.supabase
    .from("menu_categories")
    .update(updates)
    .eq("id", id)
    .eq("restaurant_id", auth.session.restaurantId)
    .select("id, name_en, name_hi, sort_order, active")
    .maybeSingle();

  if (error || !data) {
    return jsonError(error?.message ?? "Category not found.", 404);
  }

  scheduleBackgroundTask(async () => {
    await Promise.all([
      appendAuditLog(auth.supabase, {
        restaurantId: auth.session.restaurantId,
        sessionId: null,
        actorType: "admin",
        actorId: auth.session.staffId,
        action: "category_updated",
        details: { categoryId: data.id, nameEn: data.name_en },
      }),
      broadcastRealtimeSync({
        restaurantId: auth.session.restaurantId,
        scope: "menu",
      }),
    ]);
  });

  return NextResponse.json({ category: data });
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminApiContext();
  if (!auth.ok) return auth.response;
  const { id } = await context.params;

  const { count } = await auth.supabase
    .from("menu_items")
    .select("id", { count: "exact", head: true })
    .eq("restaurant_id", auth.session.restaurantId)
    .eq("category_id", id);

  if ((count ?? 0) > 0) {
    return jsonError(
      "Move or delete dishes in this category before deleting it.",
      409,
    );
  }

  const { error } = await auth.supabase
    .from("menu_categories")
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
        action: "category_deleted",
        details: { categoryId: id },
      }),
      broadcastRealtimeSync({
        restaurantId: auth.session.restaurantId,
        scope: "menu",
      }),
    ]);
  });

  return NextResponse.json({ ok: true });
}
