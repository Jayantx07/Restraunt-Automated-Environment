import { NextResponse, type NextRequest } from "next/server";
import { adminStaffCreateSchema } from "@/backend/domain/schemas";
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

  const parsed = adminStaffCreateSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      parsed.error.issues[0]?.message ?? "Invalid staff data.",
      400,
    );
  }

  const { data: created, error } = await auth.supabase
    .from("staff")
    .insert({
      restaurant_id: auth.session.restaurantId,
      name: parsed.data.name,
      role: "waiter",
      active: true,
    })
    .select("id, name, role, email, active, created_at")
    .single();

  if (error || !created) {
    return jsonError(error?.message ?? "Could not create waiter.", 500);
  }

  const { error: pinErr } = await auth.supabase.rpc("set_staff_pin", {
    p_staff_id: created.id,
    p_restaurant_id: auth.session.restaurantId,
    p_pin: parsed.data.pin,
  });

  if (pinErr) {
    await auth.supabase
      .from("staff")
      .delete()
      .eq("id", created.id)
      .eq("restaurant_id", auth.session.restaurantId);
    if (pinErr.code === "23505") {
      return jsonError(
        "That 4-digit PIN is already used by another staff member.",
        409,
      );
    }
    return jsonError(
      "Waiter created, but PIN hashing failed. Run migration 0002_admin_enhancements.sql.",
      500,
    );
  }

  await appendAuditLog(auth.supabase, {
    restaurantId: auth.session.restaurantId,
    sessionId: null,
    actorType: "admin",
    actorId: auth.session.staffId,
    action: "staff_added",
    details: { staffId: created.id, name: created.name, role: "waiter" },
  });

  return NextResponse.json(
    { staff: { ...created, has_pin: true } },
    { status: 201 },
  );
}
