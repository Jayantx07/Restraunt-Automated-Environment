import { NextResponse, type NextRequest } from "next/server";
import { pinLoginSchema } from "@/backend/domain/schemas";
import { getClientIp, jsonError } from "@/backend/lib/http";
import {
  checkLockout,
  checkRateLimit,
  clearFailures,
  isSeededDemoPinBlocked,
  recordFailure,
} from "@/backend/lib/rate-limit";
import {
  signStaffSessionToken,
  STAFF_SESSION_COOKIE,
} from "@/backend/lib/staff-auth";
import { createSupabaseAdminClient } from "@/backend/lib/supabase/server";

const STAFF_FAIL_WINDOW_MS = 5 * 60_000;
const STAFF_MAX_FAILURES = 5;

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

  const slug = parsed.data.restaurantSlug.trim().toLowerCase();
  const lockKey = `staff-login-fail:${slug}:${ip}`;
  const lockCheck = checkLockout(
    lockKey,
    STAFF_MAX_FAILURES,
    STAFF_FAIL_WINDOW_MS,
  );
  if (!lockCheck.allowed) {
    return NextResponse.json(
      {
        error:
          "Too many failed PIN attempts for this restaurant. Please wait before trying again.",
      },
      {
        status: 429,
        headers: { "Retry-After": String(lockCheck.retryAfterSeconds) },
      },
    );
  }

  if (isSeededDemoPinBlocked(slug, parsed.data.pin)) {
    return jsonError("Demo PINs are disabled outside development.", 401);
  }

  const { data: rows, error } = await supabase.rpc("verify_staff_pin_login", {
    p_restaurant_slug: parsed.data.restaurantSlug,
    p_pin: parsed.data.pin,
  });

  if (error || !Array.isArray(rows) || rows.length === 0) {
    recordFailure(lockKey, STAFF_FAIL_WINDOW_MS);
    return jsonError("Invalid restaurant code or 4-digit PIN.", 401);
  }

  clearFailures(lockKey);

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
