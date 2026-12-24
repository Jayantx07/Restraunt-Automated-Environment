import { NextResponse, type NextRequest } from "next/server";
import { addCartItemSchema } from "@/backend/domain/schemas";
import { canGuestEditCart } from "@/backend/domain/table-state";
import {
  getOrCreateActiveSession,
  resolveTableBySlugAndToken,
  scheduleAuditLog,
} from "@/backend/lib/guest-session";
import { jsonError } from "@/backend/lib/http";
import { broadcastRealtimeSync } from "@/backend/lib/realtime-broadcast";
import { isMissingColumnError } from "@/backend/lib/schema-compat";
import { scheduleBackgroundTask } from "@/backend/lib/background-tasks";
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
  let { data: menuItem, error: itemErr } = await supabase
    .from("menu_items")
    .select("id, name_en, price_paise, prep_time_minutes, variants, available")
    .eq("id", menuItemId)
    .eq("restaurant_id", ctx.restaurant.id)
    .eq("available", true)
    .maybeSingle();

  if (itemErr && isMissingColumnError(itemErr)) {
    const fb = await supabase
      .from("menu_items")
      .select("id, name_en, price_paise, variants, available")
      .eq("id", menuItemId)
      .eq("restaurant_id", ctx.restaurant.id)
      .eq("available", true)
      .maybeSingle();
    menuItem = fb.data as typeof menuItem;
    itemErr = fb.error;
  }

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

  // Run add-ons lookup + existing draft lookup in parallel
  const [addonsRes, existingDraftRes] = await Promise.all([
    addonOptionIds.length > 0
      ? supabase
          .from("addon_options")
          .select("id, name_en, price_paise")
          .eq("restaurant_id", ctx.restaurant.id)
          .eq("active", true)
          .in("id", addonOptionIds)
      : Promise.resolve({ data: null }),
    supabase
      .from("order_rounds")
      .select("id, round_no")
      .eq("restaurant_id", ctx.restaurant.id)
      .eq("session_id", session.id)
      .eq("status", "draft")
      .maybeSingle(),
  ]);

  let addonsPaise = 0;
  let addonsSnapshot: Array<{ id: string; name: string; price_paise: number }> =
    [];
  if (addonOptionIds.length > 0) {
    addonsSnapshot = (addonsRes.data ?? []).map((a) => ({
      id: a.id,
      name: a.name_en,
      price_paise: Number(a.price_paise),
    }));
    addonsPaise = addonsSnapshot.reduce((sum, a) => sum + a.price_paise, 0);
  }

  let draftRoundId = existingDraftRes.data?.id as string | undefined;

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

  const itemPayload = {
    restaurant_id: ctx.restaurant.id,
    round_id: draftRoundId,
    menu_item_id: menuItem.id,
    name_snapshot: menuItem.name_en,
    price_paise_snapshot: unitPricePaise,
    addons_paise_snapshot: addonsPaise,
    addons_snapshot: addonsSnapshot,
    prep_time_minutes_snapshot: Number(
      (menuItem as { prep_time_minutes?: number }).prep_time_minutes ?? 10,
    ),
    qty,
    variant: chosenVariant,
    quick_requests: quickRequests,
    notes: notes || null,
    added_by: "guest",
    guest_name: guestName?.trim() || null,
  };

  let { data: insertedItem, error: insertErr } = await supabase
    .from("order_items")
    .insert(itemPayload)
    .select("id")
    .single();

  if (insertErr && isMissingColumnError(insertErr)) {
    const { prep_time_minutes_snapshot: _omit, ...legacyPayload } = itemPayload;
    void _omit;
    const fbInsert = await supabase
      .from("order_items")
      .insert(legacyPayload)
      .select("id")
      .single();
    insertedItem = fbInsert.data;
    insertErr = fbInsert.error;
  }

  if (insertErr || !insertedItem) {
    return jsonError("Could not add item to cart.", 500);
  }

  scheduleAuditLog(supabase, {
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
  scheduleBackgroundTask(() =>
    broadcastRealtimeSync({
      restaurantId: ctx.restaurant.id,
      sessionId: session.id,
      scope: "session",
    }),
  );

  return NextResponse.json({ ok: true, itemId: insertedItem.id });
}
