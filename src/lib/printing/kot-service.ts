import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buildKotPayload,
  type RawOrderItemForKot,
} from "@/lib/printing/kot-payload";

export async function createPrintJobForRound(
  supabase: SupabaseClient,
  params: {
    restaurantId: string;
    restaurantName: string;
    sessionId: string;
    roundId: string;
    tableNumber: number;
    tableLabel: string;
    roundNo: number;
    isReprint: boolean;
    waiterName?: string | null;
  },
): Promise<{ id: string } | null> {
  const { data: items } = await supabase
    .from("order_items")
    .select(
      "name_snapshot, qty, variant, addons_snapshot, quick_requests, notes, menu_items(veg, name_hi)",
    )
    .eq("restaurant_id", params.restaurantId)
    .eq("round_id", params.roundId)
    .order("created_at", { ascending: true });

  const payload = buildKotPayload({
    restaurantName: params.restaurantName,
    tableNumber: params.tableNumber,
    tableLabel: params.tableLabel,
    roundNo: params.roundNo,
    isReprint: params.isReprint,
    waiterName: params.waiterName ?? null,
    items: (items ?? []) as RawOrderItemForKot[],
  });

  const { data: created, error } = await supabase
    .from("print_jobs")
    .insert({
      restaurant_id: params.restaurantId,
      session_id: params.sessionId,
      round_id: params.roundId,
      status: "queued",
      is_reprint: params.isReprint,
      payload,
    })
    .select("id")
    .single();

  if (error || !created) {
    return null;
  }

  return { id: created.id as string };
}
