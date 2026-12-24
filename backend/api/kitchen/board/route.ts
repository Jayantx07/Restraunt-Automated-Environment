import { NextResponse } from "next/server";
import { requireKitchenApiContext } from "@/backend/lib/kitchen-auth";
import { loadKitchenBoardData } from "@/backend/lib/kitchen-data";

export async function GET() {
  const auth = await requireKitchenApiContext();
  if (!auth.ok) return auth.response;

  const data = await loadKitchenBoardData(auth.supabase, {
    restaurantId: auth.actor.restaurantId,
    restaurantSlug: auth.actor.restaurantSlug,
    restaurantName: auth.actor.restaurantName,
    actorName: auth.actor.name,
    actorRole: auth.actor.role,
  });

  return NextResponse.json(data);
}
