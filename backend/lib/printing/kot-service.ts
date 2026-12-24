import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buildKotPayload,
  buildVoidKotPayload,
  type RawOrderItemForKot,
} from "@/backend/lib/printing/kot-payload";
import type { KotTicketPayload } from "@/backend/lib/printing/printer-driver";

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
      job_type: "kot",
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

export async function createVoidPrintJob(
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
    reason: string;
    item: {
      name: string;
      nameHi?: string | null;
      qtyRemoved: number;
      variant: string | null;
      veg: boolean;
    };
  },
): Promise<{ id: string } | null> {
  const payload = buildVoidKotPayload({
    restaurantName: params.restaurantName,
    tableNumber: params.tableNumber,
    tableLabel: params.tableLabel,
    roundNo: params.roundNo,
    isReprint: params.isReprint,
    waiterName: params.waiterName ?? null,
    reason: params.reason,
    item: params.item,
  });

  const { data: created, error } = await supabase
    .from("print_jobs")
    .insert({
      restaurant_id: params.restaurantId,
      session_id: params.sessionId,
      round_id: params.roundId,
      status: "queued",
      job_type: "void",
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

export async function reprintExistingPrintJob(
  supabase: SupabaseClient,
  params: {
    restaurantId: string;
    restaurantName: string;
    sessionId: string;
    roundId: string;
    waiterName: string | null;
    originalPayload: KotTicketPayload;
  },
): Promise<{ id: string } | null> {
  if (params.originalPayload.jobType === "void") {
    const reprintedPayload: KotTicketPayload = {
      ...params.originalPayload,
      isReprint: true,
      createdAt: new Date().toISOString(),
      waiterName: params.waiterName ?? params.originalPayload.waiterName,
    };
    const { data: created, error } = await supabase
      .from("print_jobs")
      .insert({
        restaurant_id: params.restaurantId,
        session_id: params.sessionId,
        round_id: params.roundId,
        status: "queued",
        job_type: "void",
        is_reprint: true,
        payload: reprintedPayload,
      })
      .select("id")
      .single();

    if (error || !created) return null;
    return { id: created.id as string };
  }

  return createPrintJobForRound(supabase, {
    restaurantId: params.restaurantId,
    restaurantName: params.restaurantName,
    sessionId: params.sessionId,
    roundId: params.roundId,
    tableNumber: Number(params.originalPayload.tableNumber ?? 0),
    tableLabel: String(
      params.originalPayload.tableLabel ??
        `Table ${params.originalPayload.tableNumber ?? ""}`,
    ),
    roundNo: Number(params.originalPayload.roundNo ?? 1),
    isReprint: true,
    waiterName: params.waiterName,
  });
}
