import { NextResponse, type NextRequest } from "next/server";
import { pinLoginSchema } from "@/domain/schemas";
import { getClientIp, jsonError } from "@/lib/http";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  signStaffSessionToken,
  STAFF_SESSION_COOKIE,
} from "@/lib/staff-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`staff-login:${ip}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many login attempts. Please wait a minute." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } },
    );
  }

  const supabase = createSupabaseAdminClient();
  if (!supabase) {
    return jsonError("Supabase is not configured on the server.", 503);
  }

  const body = await request.json().catch(() => null);
  const parsed = pinLoginSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      parsed.error.issues[0]?.message ?? "Invalid restaurant or 4-digit PIN.",
      400,
    );
  }

  const { data: rows, error } = await supabase.rpc("verify_staff_pin_login", {
    p_restaurant_slug: parsed.data.restaurantSlug,
    p_pin: parsed.data.pin,
  });

  if (error || !Array.isArray(rows) || rows.length === 0) {
    return jsonError("Invalid restaurant code or 4-digit PIN.", 401);
  }

  const staff = rows[0] as {
    id: string;
    restaurant_id: string;
    name: string;
    role: "waiter" | "admin";
    restaurant_slug: string;
    restaurant_name: string;
  };

  const token = signStaffSessionToken({
    staffId: staff.id,
    restaurantId: staff.restaurant_id,
    restaurantSlug: staff.restaurant_slug,
    restaurantName: staff.restaurant_name,
    name: staff.name,
    role: staff.role,
  });

  const response = NextResponse.json({ ok: true, staff });
  response.cookies.set(STAFF_SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 16,
  });

  return response;
}
