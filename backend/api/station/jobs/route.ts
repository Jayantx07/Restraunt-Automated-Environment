import { NextResponse } from "next/server";
import { requireStaffApiContext } from "@/backend/lib/staff-auth";
import type { PrintJobDTO } from "@/backend/lib/staff-board";

export async function GET() {
  const auth = await requireStaffApiContext();
  if (!auth.ok) return auth.response;

  const nowIso = new Date().toISOString();

  // Update station heartbeat and fetch recent print jobs
  const [, jobsRes] = await Promise.all([
    auth.supabase
      .from("restaurant_settings")
      .upsert(
        {
          restaurant_id: auth.session.restaurantId,
          station_last_seen_at: nowIso,
        },
        { onConflict: "restaurant_id" },
      ),
    auth.supabase
      .from("print_jobs")
      .select(
        "id, session_id, round_id, status, is_reprint, error_message, payload, created_at, printed_at, manual_sent_at",
      )
      .eq("restaurant_id", auth.session.restaurantId)
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  return NextResponse.json({
    restaurant: {
      id: auth.session.restaurantId,
      name: auth.session.restaurantName,
      slug: auth.session.restaurantSlug,
    },
    jobs: (jobsRes.data ?? []) as PrintJobDTO[],
  });
}
