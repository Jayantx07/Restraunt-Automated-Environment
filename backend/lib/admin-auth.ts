import crypto from "node:crypto";
import { io } from "next/cache";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { jsonError } from "@/backend/lib/http";
import { createSupabaseAdminClient } from "@/backend/lib/supabase/server";

export const ADMIN_SESSION_COOKIE = "smart_dining_admin_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

export interface AdminSession {
  staffId: string;
  restaurantId: string;
  restaurantSlug: string;
  restaurantName: string;
  email: string;
  name: string;
  exp: number;
}

function getSigningSecret(): string {
  return (
    process.env.ADMIN_SESSION_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    "smart-dining-dev-admin-secret"
  );
}

export function signAdminSessionToken(
  payload: Omit<AdminSession, "exp">,
): string {
  const full: AdminSession = {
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

export function verifyAdminSessionToken(token: string): AdminSession | null {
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
    ) as AdminSession;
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

export async function getAdminSessionFromCookies(): Promise<AdminSession | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  if (!raw) return null;
  await io();
  return verifyAdminSessionToken(raw);
}

const ADMIN_ACTIVE_CACHE_TTL_MS = 15_000;
const adminActiveCache = new Map<string, { active: boolean; expiresAt: number }>();

export function invalidateAdminAuthCache(staffId?: string): void {
  if (!staffId) {
    adminActiveCache.clear();
    return;
  }
  for (const key of adminActiveCache.keys()) {
    if (key.endsWith(`:${staffId}`)) {
      adminActiveCache.delete(key);
    }
  }
}

export async function requireAdminApiContext(): Promise<
  | { ok: true; session: AdminSession; supabase: SupabaseClient }
  | { ok: false; response: NextResponse }
> {
  const supabase = createSupabaseAdminClient();
  if (!supabase) {
    return {
      ok: false,
      response: jsonError("Supabase is not configured on the server.", 503),
    };
  }

  const session = await getAdminSessionFromCookies();
  if (!session) {
    return {
      ok: false,
      response: jsonError("Admin authentication required.", 401),
    };
  }

  const cacheKey = `${session.restaurantId}:${session.staffId}`;
  const cached = adminActiveCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    if (!cached.active) {
      return {
        ok: false,
        response: jsonError("Admin account is inactive or not found.", 401),
      };
    }
    return { ok: true, session, supabase };
  }

  // Verify admin is still active in DB
  const { data: staffRow } = await supabase
    .from("staff")
    .select("id, active, role")
    .eq("id", session.staffId)
    .eq("restaurant_id", session.restaurantId)
    .eq("role", "admin")
    .eq("active", true)
    .maybeSingle();

  const isActive = Boolean(staffRow);
  adminActiveCache.set(cacheKey, {
    active: isActive,
    expiresAt: Date.now() + ADMIN_ACTIVE_CACHE_TTL_MS,
  });

  if (!isActive) {
    return {
      ok: false,
      response: jsonError("Admin account is inactive or not found.", 401),
    };
  }

  return { ok: true, session, supabase };
}

export function generateQrToken(tableNumber: number): string {
  const randomHex = crypto.randomBytes(12).toString("hex");
  return `t${tableNumber}-${randomHex}`;
}
