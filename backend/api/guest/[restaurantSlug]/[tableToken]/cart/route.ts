import { NextResponse, type NextRequest } from "next/server";
import { addCartItemSchema } from "@/backend/domain/schemas";
import { canGuestEditCart } from "@/backend/domain/table-state";
import {
  appendAuditLog,
  getOrCreateActiveSession,
  resolveTableBySlugAndToken,
} from "@/backend/lib/guest-session";
import { jsonError } from "@/backend/lib/http";
import type { DishVariant } from "@/frontend/lib/guest-types";
import { createSupabaseAdminClient } from "@/backend/lib/supabase/server";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ restaurantSlug: string; tableToken: string }> },
) {
  const { restaurantSlug, tableToken } = await context.params;
  const supabase = createSupabaseAdminClient();
  if (!supabase) {
    return jsonError("Supabase is not configured.", 503);
  }

  const ctx = await resolveTableBySlugAndToken(
    supabase,
    restaurantSlug,
    tableToken,
  );
  if (!ctx) {
    return jsonError("Table not found.", 404);
  }

  const session = await getOrCreateActiveSession(supabase, ctx, {
    createScanIfEmpty: false,
  });
  if (!session) {
    return jsonError("No active table session.", 409);
  }

  if (!canGuestEditCart(session.state)) {
    return jsonError(
      "Your table is not ready for ordering yet. A waiter will confirm your seat shortly.",
      403,
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = addCartItemSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(
      parsed.error.issues[0]?.message ?? "Invalid item payload.",
      400,
    );
  }

  const {
    menuItemId,
    qty,
    variant,
    addonOptionIds,
    quickRequests,
    notes,
    guestName,
  } = parsed.data;

  // Verify dish belongs to this restaurant and is available
  const { data: menuItem, error: itemErr } = await supabase
    .from("menu_items")
    .select("id, name_en, price_paise, variants, available")
    .eq("id", menuItemId)
    .eq("restaurant_id", ctx.restaurant.id)
    .eq("available", true)
    .maybeSingle();

  if (itemErr || !menuItem) {
    return jsonError("Dish not found or unavailable.", 404);
  }

  const variants = (menuItem.variants ?? []) as DishVariant[];
  let unitPricePaise = Number(menuItem.price_paise);
  let chosenVariant: string | null = null;
  if (variant && variants.length > 0) {
    const matched = variants.find((v) => v.name_en === variant);
    if (!matched) {
      return jsonError("Selected variant is invalid.", 400);
    }
    unitPricePaise = matched.price_paise;
    chosenVariant = matched.name_en;
  }

  let addonsPaise = 0;
  let addonsSnapshot: Array<{ id: string; name: string; price_paise: number }> =
    [];
  if (addonOptionIds.length > 0) {
    const { data: addons } = await supabase
      .from("addon_options")
      .select("id, name_en, price_paise")
      .eq("restaurant_id", ctx.restaurant.id)
      .eq("active", true)
      .in("id", addonOptionIds);

    addonsSnapshot = (addons ?? []).map((a) => ({
      id: a.id,
      name: a.name_en,
      price_paise: Number(a.price_paise),
    }));
    addonsPaise = addonsSnapshot.reduce((sum, a) => sum + a.price_paise, 0);
  }

  // Find or create the current 'draft' round for this session
  const { data: existingDraft } = await supabase
    .from("order_rounds")
    .select("id, round_no")
    .eq("restaurant_id", ctx.restaurant.id)
    .eq("session_id", session.id)
    .eq("status", "draft")
    .maybeSingle();

  let draftRoundId = existingDraft?.id as string | undefined;

  if (!draftRoundId) {
    const { data: latestRound } = await supabase
      .from("order_rounds")
      .select("round_no")
      .eq("restaurant_id", ctx.restaurant.id)
      .eq("session_id", session.id)
      .order("round_no", { ascending: false })
      .limit(1)
      .maybeSingle();

    const nextRoundNo = (latestRound?.round_no ?? 0) + 1;
    const { data: createdRound, error: roundErr } = await supabase
      .from("order_rounds")
      .insert({
        restaurant_id: ctx.restaurant.id,
        session_id: session.id,
        round_no: nextRoundNo,
        status: "draft",
      })
      .select("id")
      .single();

    if (roundErr || !createdRound) {
      return jsonError("Could not create draft order round.", 500);
    }
    draftRoundId = createdRound.id;
  }

  const { data: insertedItem, error: insertErr } = await supabase
    .from("order_items")
    .insert({
      restaurant_id: ctx.restaurant.id,
      round_id: draftRoundId,
      menu_item_id: menuItem.id,
      name_snapshot: menuItem.name_en,
      price_paise_snapshot: unitPricePaise,
      addons_paise_snapshot: addonsPaise,
      addons_snapshot: addonsSnapshot,
      qty,
      variant: chosenVariant,
      quick_requests: quickRequests,
      notes: notes || null,
      added_by: "guest",
      guest_name: guestName?.trim() || null,
    })
    .select("id")
    .single();

  if (insertErr || !insertedItem) {
    return jsonError("Could not add item to cart.", 500);
  }

  await appendAuditLog(supabase, {
    restaurantId: ctx.restaurant.id,
    sessionId: session.id,
    actorType: "guest",
    actorId: guestName?.trim() || "guest",
    action: "cart_item_added",
    details: {
      orderItemId: insertedItem.id,
      menuItemId: menuItem.id,
      name: menuItem.name_en,
      qty,
      variant: chosenVariant,
    },
  });

  return NextResponse.json({ ok: true, itemId: insertedItem.id });
}
