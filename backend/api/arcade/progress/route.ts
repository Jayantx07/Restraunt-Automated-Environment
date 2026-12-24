import { NextResponse, type NextRequest } from "next/server";
import { mergeArcadeProgress } from "@/backend/domain/arcade";
import { gamerProgressSyncSchema } from "@/backend/domain/schemas";
import { requireAuthenticatedPlayer } from "@/backend/lib/arcade-auth";
import { getClientIp, jsonError } from "@/backend/lib/http";
import { checkRateLimit } from "@/backend/lib/rate-limit";

export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`arcade-progress:${ip}`, 40, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many sync attempts. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } },
    );
  }

  const auth = await requireAuthenticatedPlayer(request);
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = gamerProgressSyncSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      parsed.error.issues[0]?.message ?? "Invalid game progress payload.",
      400,
    );
  }

  const d = parsed.data;

  const { data: profile, error: profErr } = await auth.supabase
    .from("player_profiles")
    .select("id, gamer_tag, avatar_emoji, total_xp")
    .eq("id", auth.user.id)
    .maybeSingle();

  if (profErr) {
    return jsonError(
      profErr.message || "Could not load gamer profile.",
      500,
    );
  }

  if (!profile) {
    return jsonError(
      "Create your Gamer Profile before syncing game progress.",
      404,
    );
  }

  const { data: existingProg, error: progReadErr } = await auth.supabase
    .from("player_game_progress")
    .select(
      "id, current_level, highest_level, bosses_defeated, wins, best_score",
    )
    .eq("player_id", auth.user.id)
    .eq("game_slug", d.gameSlug)
    .maybeSingle();

  if (progReadErr) {
    return jsonError(
      progReadErr.message || "Could not read existing progress.",
      500,
    );
  }

  const merged = mergeArcadeProgress(
    existingProg
      ? {
          currentLevel: Number(existingProg.current_level ?? 1),
          highestLevel: Number(existingProg.highest_level ?? 1),
          bossesDefeated: Number(existingProg.bosses_defeated ?? 0),
          wins: Number(existingProg.wins ?? 0),
          bestScore: Number(existingProg.best_score ?? 0),
          totalXp: Number(profile.total_xp ?? 0),
        }
      : null,
    {
      currentLevel: d.currentLevel,
      highestLevel: d.highestLevel,
      bossesDefeated: d.bossesDefeated,
      wins: d.wins,
      bestScore: d.bestScore,
      totalXp: d.localTotalXp,
      pendingXp: d.pendingXp,
      pendingWins: d.pendingWins,
    },
  );

  const nowIso = new Date().toISOString();

  const { data: updatedProfile, error: profUpdErr } = await auth.supabase
    .from("player_profiles")
    .update({ total_xp: merged.totalXp })
    .eq("id", auth.user.id)
    .select("id, gamer_tag, avatar_emoji, total_xp, created_at")
    .single();

  if (profUpdErr) {
    return jsonError(profUpdErr.message || "Could not update XP.", 500);
  }

  const { data: savedProgress, error: progSaveErr } = await auth.supabase
    .from("player_game_progress")
    .upsert(
      {
        player_id: auth.user.id,
        game_slug: d.gameSlug,
        current_level: merged.currentLevel,
        highest_level: merged.highestLevel,
        bosses_defeated: merged.bossesDefeated,
        wins: merged.wins,
        best_score: merged.bestScore,
        updated_at: nowIso,
      },
      { onConflict: "player_id,game_slug" },
    )
    .select(
      "id, player_id, game_slug, current_level, highest_level, bosses_defeated, wins, best_score, updated_at",
    )
    .single();

  if (progSaveErr) {
    return jsonError(
      progSaveErr.message || "Could not save game progress.",
      500,
    );
  }

  return NextResponse.json({
    profile: updatedProfile,
    progress: savedProgress,
  });
}
