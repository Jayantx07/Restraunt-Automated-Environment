import { NextResponse, type NextRequest } from "next/server";
import { loadGuestBootstrap } from "@/backend/lib/guest-session";
import { getClientIp, jsonError } from "@/backend/lib/http";
import { checkRateLimit } from "@/backend/lib/rate-limit";
import { createSupabaseAdminClient } from "@/backend/lib/supabase/server";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ restaurantSlug: string; tableToken: string }> },
) {
  const { restaurantSlug, tableToken } = await context.params;
  const ip = getClientIp(request);
  const rl = checkRateLimit(`state:${tableToken}:${ip}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } },
    );
  }

  const supabase = createSupabaseAdminClient();
  if (!supabase) {
    return jsonError("Supabase is not configured on the server.", 503);
  }

  const lite = request.nextUrl.searchParams.get("lite") === "1";
  const data = await loadGuestBootstrap(supabase, restaurantSlug, tableToken, {
    lite,
  });
  if (!data) {
    return jsonError("Table or restaurant not found.", 404);
  }

  return NextResponse.json(data);
}
