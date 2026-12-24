import { NextResponse, type NextRequest } from "next/server";
import { adminAddonSchema } from "@/backend/domain/schemas";
import { requireAdminApiContext } from "@/backend/lib/admin-auth";
import { appendAuditLog } from "@/backend/lib/guest-session";
import { jsonError } from "@/backend/lib/http";

export async function POST(request: NextRequest) {
  const auth = await requireAdminApiContext();
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError("Invalid JSON body.", 400);
  }

  const parsed = adminAddonSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      parsed.error.issues[0]?.message ?? "Invalid add-on data.",
      400,
    );
  }

  const d = parsed.data;
  const { data, error } = await auth.supabase
    .from("addon_options")
    .insert({
      restaurant_id: auth.session.restaurantId,
      category_id: d.categoryId ?? null,
      name_en: d.nameEn,
      name_hi: d.nameHi || null,
      price_paise: d.pricePaise,
      active: d.active,
    })
    .select("id, category_id, name_en, name_hi, price_paise, active")
    .single();

  if (error || !data) {
    return jsonError(error?.message ?? "Could not create add-on.", 500);
  }

  await appendAuditLog(auth.supabase, {
    restaurantId: auth.session.restaurantId,
    sessionId: null,
    actorType: "admin",
    actorId: auth.session.staffId,
    action: "addon_created",
    details: { addonId: data.id, nameEn: data.name_en },
  });

  return NextResponse.json({ addon: data }, { status: 201 });
}
