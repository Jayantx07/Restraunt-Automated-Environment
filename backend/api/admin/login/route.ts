import { NextResponse, type NextRequest } from "next/server";
import { adminLoginSchema } from "@/backend/domain/schemas";
import {
  ADMIN_SESSION_COOKIE,
  signAdminSessionToken,
} from "@/backend/lib/admin-auth";
import { getClientIp, jsonError } from "@/backend/lib/http";
import { checkRateLimit } from "@/backend/lib/rate-limit";
import { createSupabaseAdminClient } from "@/backend/lib/supabase/server";

export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`admin-login:${ip}`, 15, 60_000);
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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError("Invalid JSON body.", 400);
  }

  const parsed = adminLoginSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      parsed.error.issues[0]?.message ?? "Invalid email or password.",
      400,
    );
  }

  const email = parsed.data.email.toLowerCase();
  const password = parsed.data.password;

  let adminRecord: {
    id: string;
    restaurant_id: string;
    name: string;
    email: string;
    restaurant_slug: string;
    restaurant_name: string;
  } | null = null;

  // 1. Primary: verify against public.staff password_hash via pgcrypto RPC
  const { data: rpcRows, error: rpcErr } = await supabase.rpc(
    "verify_admin_login",
    {
      p_email: email,
      p_password: password,
    },
  );

  if (!rpcErr && Array.isArray(rpcRows) && rpcRows.length > 0) {
    adminRecord = rpcRows[0] as typeof adminRecord;
  }

  // 2. Fallback: verify via Supabase Auth if user exists in auth.users
  if (!adminRecord) {
    const { data: authData, error: authErr } =
      await supabase.auth.signInWithPassword({ email, password });

    if (!authErr && authData.user?.email) {
      const { data: staffRow } = await supabase
        .from("staff")
        .select(
          "id, restaurant_id, name, email, restaurants!inner(slug, name)",
        )
        .ilike("email", authData.user.email)
        .eq("role", "admin")
        .eq("active", true)
        .maybeSingle();

      if (staffRow) {
        const rest = Array.isArray(staffRow.restaurants)
          ? staffRow.restaurants[0]
          : staffRow.restaurants;
        adminRecord = {
          id: staffRow.id,
          restaurant_id: staffRow.restaurant_id,
          name: staffRow.name,
          email: staffRow.email ?? authData.user.email,
          restaurant_slug: rest?.slug ?? "",
          restaurant_name: rest?.name ?? "Restaurant",
        };
      }
    }
  }

  if (!adminRecord) {
    return jsonError("Invalid admin email or password.", 401);
  }

  const token = signAdminSessionToken({
    staffId: adminRecord.id,
    restaurantId: adminRecord.restaurant_id,
    restaurantSlug: adminRecord.restaurant_slug,
    restaurantName: adminRecord.restaurant_name,
    email: adminRecord.email,
    name: adminRecord.name,
  });

  const response = NextResponse.json({
    ok: true,
    admin: {
      staffId: adminRecord.id,
      name: adminRecord.name,
      email: adminRecord.email,
      restaurantName: adminRecord.restaurant_name,
    },
  });

  response.cookies.set(ADMIN_SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 7,
  });

  return response;
}
