import type { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireAdminApiContext } from "@/backend/lib/admin-auth";
import { jsonError } from "@/backend/lib/http";
import {
  getStaffSessionFromCookies,
  requireStaffApiContext,
} from "@/backend/lib/staff-auth";

export interface KitchenActorContext {
  staffId: string;
  name: string;
  role: "waiter" | "admin";
  restaurantId: string;
  restaurantSlug: string;
  restaurantName: string;
}

/**
 * Allows either an active staff PIN session OR an active admin session
 * to access the live Kitchen Screen (/kitchen) and mark rounds Ready.
 */
export async function requireKitchenApiContext(): Promise<
  | { ok: true; actor: KitchenActorContext; supabase: SupabaseClient }
  | { ok: false; response: NextResponse }
> {
  const staffSession = await getStaffSessionFromCookies();
  if (staffSession) {
    const staffAuth = await requireStaffApiContext();
    if (staffAuth.ok) {
      return {
        ok: true,
        actor: {
          staffId: staffAuth.session.staffId,
          name: staffAuth.session.name,
          role: staffAuth.session.role,
          restaurantId: staffAuth.session.restaurantId,
          restaurantSlug: staffAuth.session.restaurantSlug,
          restaurantName: staffAuth.session.restaurantName,
        },
        supabase: staffAuth.supabase,
      };
    }
  }

  const adminAuth = await requireAdminApiContext();
  if (adminAuth.ok) {
    return {
      ok: true,
      actor: {
        staffId: adminAuth.session.staffId,
        name: adminAuth.session.name,
        role: "admin",
        restaurantId: adminAuth.session.restaurantId,
        restaurantSlug: adminAuth.session.restaurantSlug,
        restaurantName: adminAuth.session.restaurantName,
      },
      supabase: adminAuth.supabase,
    };
  }

  return {
    ok: false,
    response: jsonError("Kitchen / Staff login required.", 401),
  };
}
