import { NextResponse, type NextRequest } from "next/server";
import { gamerProfileUpsertSchema } from "@/backend/domain/schemas";
import { requireAuthenticatedPlayer } from "@/backend/lib/arcade-auth";
import { getClientIp, jsonError } from "@/backend/lib/http";
import { checkRateLimit } from "@/backend/lib/rate-limit";

export async function GET(request: NextRequest) {
  const auth = await requireAuthenticatedPlayer(request);
  if (!auth.ok) return auth.response;

  const { data: profile, error: profErr } = await auth.supabase
    .from("player_profiles")
    .select("id, gamer_tag, avatar_emoji, total_xp, created_at")
    .eq("id", auth.user.id)
    .maybeSingle();

  if (profErr) {
    return jsonError(
      profErr.message || "Could not load gamer profile.",
      500,
    );
  }

  const { data: progressRows, error: progErr } = await auth.supabase
    .from("player_game_progress")
    .select(
      "id, player_id, game_slug, current_level, highest_level, bosses_defeated, wins, best_score, updated_at",
    )
    .eq("player_id", auth.user.id);

  if (progErr) {
    return jsonError(
      progErr.message || "Could not load game progress.",
      500,
    );
  }

  return NextResponse.json({
    user: { id: auth.user.id, email: auth.user.email ?? null },
    profile: profile ?? null,
    progress: progressRows ?? [],
  });
}

export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`arcade-profile:${ip}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many profile updates. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } },
    );
  }

  const auth = await requireAuthenticatedPlayer(request);
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = gamerProfileUpsertSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      parsed.error.issues[0]?.message ?? "Invalid gamer profile details.",
      400,
    );
  }

  const { gamerTag, avatarEmoji } = parsed.data;

  const { data: existing } = await auth.supabase
    .from("player_profiles")
    .select("id, total_xp")
    .eq("id", auth.user.id)
    .maybeSingle();

  const { data: saved, error } = existing
    ? await auth.supabase
        .from("player_profiles")
        .update({
          gamer_tag: gamerTag,
          avatar_emoji: avatarEmoji,
        })
        .eq("id", auth.user.id)
        .select("id, gamer_tag, avatar_emoji, total_xp, created_at")
        .single()
    : await auth.supabase
        .from("player_profiles")
        .insert({
          id: auth.user.id,
          gamer_tag: gamerTag,
          avatar_emoji: avatarEmoji,
          total_xp: 0,
        })
        .select("id, gamer_tag, avatar_emoji, total_xp, created_at")
        .single();

  if (error) {
    if (error.code === "23505") {
      return jsonError(
        "That Gamer Tag is already taken. Try a different one.",
        409,
      );
    }
    return jsonError(error.message || "Could not save gamer profile.", 500);
  }

  return NextResponse.json({ profile: saved });
}
