import { NextResponse, type NextRequest } from "next/server";
import { restaurantSetupSchema } from "@/backend/domain/schemas";
import {
  ADMIN_SESSION_COOKIE,
  signAdminSessionToken,
} from "@/backend/lib/admin-auth";
import { getClientIp, jsonError } from "@/backend/lib/http";
import { checkRateLimit } from "@/backend/lib/rate-limit";
import { createSupabaseAdminClient } from "@/backend/lib/supabase/server";

export async function POST(request: NextRequest) {
  if (
    process.env.NODE_ENV !== "development" &&
    process.env.NEXT_PUBLIC_ENABLE_DEV_WAITER_CONTROLS !== "true"
  ) {
    return jsonError("Initial setup is disabled outside development.", 403);
  }

  const ip = getClientIp(request);
  const rl = checkRateLimit(`admin-setup:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many setup attempts. Please wait a minute." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } },
    );
  }

  const supabase = createSupabaseAdminClient();
  if (!supabase) {
    return jsonError("Supabase is not configured on the server.", 503);
  }

  const { count, error: countErr } = await supabase
    .from("restaurants")
    .select("id", { count: "exact", head: true });

  if (countErr) {
    return jsonError(
      "Database tables are not ready yet. Apply all SQL migrations first.",
      500,
    );
  }

  if ((count ?? 0) > 0) {
    return jsonError(
      "Initial setup is already complete. Sign in as an admin.",
      403,
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError("Invalid JSON body.", 400);
  }

  const parsed = restaurantSetupSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      parsed.error.issues[0]?.message ?? "Invalid setup details.",
      400,
    );
  }

  const d = parsed.data;
  const { data: rows, error: rpcErr } = await supabase.rpc(
    "create_restaurant_with_admin",
    {
      p_name: d.restaurantName,
      p_slug: d.restaurantSlug,
      p_city: d.city,
      p_admin_name: d.adminName,
      p_admin_email: d.adminEmail.toLowerCase(),
      p_admin_password: d.adminPassword,
    },
  );

  if (rpcErr || !Array.isArray(rows) || rows.length === 0) {
    if (rpcErr?.code === "23505") {
      return jsonError("That restaurant code or email already exists.", 409);
    }
    return jsonError(
      rpcErr?.message ??
        "Could not complete setup. Ensure migration 0009_restaurant_onboarding.sql is applied.",
      500,
    );
  }

  const created = rows[0] as {
    restaurant_id: string;
    restaurant_slug: string;
    restaurant_name: string;
    staff_id: string;
    admin_name: string;
    admin_email: string;
  };

  const token = signAdminSessionToken({
    staffId: created.staff_id,
    restaurantId: created.restaurant_id,
    restaurantSlug: created.restaurant_slug,
    restaurantName: created.restaurant_name,
    email: created.admin_email,
    name: created.admin_name,
  });

  const response = NextResponse.json(
    {
      ok: true,
      restaurant: {
        id: created.restaurant_id,
        slug: created.restaurant_slug,
        name: created.restaurant_name,
      },
    },
    { status: 201 },
  );

  response.cookies.set(ADMIN_SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 7,
  });

  return response;
}
