import { NextResponse, type NextRequest } from "next/server";
import { adminAddonSchema } from "@/backend/domain/schemas";
import { requireAdminApiContext } from "@/backend/lib/admin-auth";
import { jsonError } from "@/backend/lib/http";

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

  const parsed = adminAddonSchema.partial().safeParse(body);
  if (!parsed.success) {
    return jsonError(
      parsed.error.issues[0]?.message ?? "Invalid add-on update.",
      400,
    );
  }

  const d = parsed.data;
  const updates: Record<string, unknown> = {};
  if (d.categoryId !== undefined) updates.category_id = d.categoryId ?? null;
  if (d.nameEn !== undefined) updates.name_en = d.nameEn;
  if (d.nameHi !== undefined) updates.name_hi = d.nameHi || null;
  if (d.pricePaise !== undefined) updates.price_paise = d.pricePaise;
  if (d.active !== undefined) updates.active = d.active;

  const { data, error } = await auth.supabase
    .from("addon_options")
    .update(updates)
    .eq("id", id)
    .eq("restaurant_id", auth.session.restaurantId)
    .select("id, category_id, name_en, name_hi, price_paise, active")
    .maybeSingle();

  if (error || !data) {
    return jsonError(error?.message ?? "Add-on not found.", 404);
  }

  return NextResponse.json({ addon: data });
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdminApiContext();
  if (!auth.ok) return auth.response;
  const { id } = await context.params;

  const { error } = await auth.supabase
    .from("addon_options")
    .delete()
    .eq("id", id)
    .eq("restaurant_id", auth.session.restaurantId);

  if (error) {
    return jsonError(error.message, 500);
  }

  return NextResponse.json({ ok: true });
}
