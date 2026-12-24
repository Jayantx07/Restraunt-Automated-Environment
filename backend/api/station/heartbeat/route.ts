import { NextResponse } from "next/server";
import { requireStaffApiContext } from "@/backend/lib/staff-auth";

export async function POST() {
  const auth = await requireStaffApiContext();
  if (!auth.ok) return auth.response;

  await auth.supabase.from("restaurant_settings").upsert(
    {
      restaurant_id: auth.session.restaurantId,
      station_last_seen_at: new Date().toISOString(),
    },
    { onConflict: "restaurant_id" },
  );

  return NextResponse.json({ ok: true });
}
