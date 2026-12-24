import crypto from "node:crypto";
import { io } from "next/cache";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { jsonError } from "@/backend/lib/http";
import { createSupabaseAdminClient } from "@/backend/lib/supabase/server";

export const STAFF_SESSION_COOKIE = "smart_dining_staff_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 16; // 16-hour shift

export interface StaffSession {
  staffId: string;
  restaurantId: string;
  restaurantSlug: string;
  restaurantName: string;
  name: string;
  role: "waiter" | "admin";
  exp: number;
}

function getSigningSecret(): string {
  return (
    process.env.STAFF_SESSION_SECRET ||
    process.env.ADMIN_SESSION_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    "smart-dining-dev-staff-secret"
  );
}

export function signStaffSessionToken(
  payload: Omit<StaffSession, "exp">,
): string {
  const full: StaffSession = {
    ...payload,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(full), "utf8").toString(
    "base64url",
  );
  const sig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyStaffSessionToken(token: string): StaffSession | null {
  const dotIndex = token.indexOf(".");
  if (dotIndex <= 0) return null;

  const encoded = token.slice(0, dotIndex);
  const providedSig = token.slice(dotIndex + 1);
  if (!encoded || !providedSig) return null;

  const expectedSig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(encoded)
    .digest("base64url");

  const providedBuf = Buffer.from(providedSig);
  const expectedBuf = Buffer.from(expectedSig);
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8"),
    ) as StaffSession;
    if (
      !parsed ||
      typeof parsed.staffId !== "string" ||
      typeof parsed.restaurantId !== "string" ||
      typeof parsed.exp !== "number" ||
      parsed.exp < Date.now()
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function getStaffSessionFromCookies(): Promise<StaffSession | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(STAFF_SESSION_COOKIE)?.value;
  if (!raw) return null;
  await io();
  return verifyStaffSessionToken(raw);
}

const STAFF_ACTIVE_CACHE_TTL_MS = 15_000;
const staffActiveCache = new Map<string, { active: boolean; expiresAt: number }>();

export function invalidateStaffAuthCache(staffId?: string): void {
  if (!staffId) {
    staffActiveCache.clear();
    return;
  }
  for (const key of staffActiveCache.keys()) {
    if (key.endsWith(`:${staffId}`)) {
      staffActiveCache.delete(key);
    }
  }
}

export async function requireStaffApiContext(): Promise<
  | { ok: true; session: StaffSession; supabase: SupabaseClient }
  | { ok: false; response: NextResponse }
> {
  const supabase = createSupabaseAdminClient();
  if (!supabase) {
    return {
      ok: false,
      response: jsonError("Supabase is not configured on the server.", 503),
    };
  }

  const session = await getStaffSessionFromCookies();
  if (!session) {
    return {
      ok: false,
      response: jsonError("Staff PIN login required.", 401),
    };
  }

  const cacheKey = `${session.restaurantId}:${session.staffId}`;
  const cached = staffActiveCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    if (!cached.active) {
      return {
        ok: false,
        response: jsonError("Staff account is inactive or not found.", 401),
      };
    }
    return { ok: true, session, supabase };
  }

  const { data: staffRow } = await supabase
    .from("staff")
    .select("id, active")
    .eq("id", session.staffId)
    .eq("restaurant_id", session.restaurantId)
    .eq("active", true)
    .maybeSingle();

  const isActive = Boolean(staffRow);
  staffActiveCache.set(cacheKey, {
    active: isActive,
    expiresAt: Date.now() + STAFF_ACTIVE_CACHE_TTL_MS,
  });

  if (!isActive) {
    return {
      ok: false,
      response: jsonError("Staff account is inactive or not found.", 401),
    };
  }

  return { ok: true, session, supabase };
}
