import { createHmac, timingSafeEqual } from "crypto";

export interface GuestRealtimeClaims {
  restaurantId: string;
  sessionId: string;
  exp: number;
}

function getSigningSecret(): string {
  return (
    process.env.GUEST_TOKEN_SECRET ||
    process.env.ADMIN_SESSION_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    "dev-guest-realtime-secret"
  );
}

/**
 * Mints a short-lived HMAC-SHA256 signed token scoped strictly to one
 * (restaurantId, sessionId) pair for server-verified guest live updates.
 */
export function mintGuestRealtimeToken(params: {
  restaurantId: string;
  sessionId: string;
  ttlSeconds?: number;
  nowMs?: number;
}): string {
  const nowSec = Math.floor((params.nowMs ?? Date.now()) / 1000);
  const claims: GuestRealtimeClaims = {
    restaurantId: params.restaurantId,
    sessionId: params.sessionId,
    exp: nowSec + (params.ttlSeconds ?? 3600),
  };
  const payloadB64 = Buffer.from(JSON.stringify(claims), "utf8").toString(
    "base64url",
  );
  const sig = createHmac("sha256", getSigningSecret())
    .update(payloadB64)
    .digest("base64url");
  return `${payloadB64}.${sig}`;
}

export type VerifyGuestRealtimeResult =
  | { ok: true; claims: GuestRealtimeClaims }
  | { ok: false; reason: string };

/**
 * Verifies signature, expiry, and strict (restaurantId, sessionId) binding.
 * Prevents a Table 1 token from reading Table 2 or another restaurant.
 */
export function verifyGuestRealtimeToken(
  token: string,
  expected: { restaurantId: string; sessionId: string },
  nowMs: number = Date.now(),
): VerifyGuestRealtimeResult {
  if (!token || !token.includes(".")) {
    return { ok: false, reason: "Missing or malformed guest token." };
  }

  const [payloadB64, providedSig] = token.split(".", 2);
  if (!payloadB64 || !providedSig) {
    return { ok: false, reason: "Malformed guest token." };
  }

  const expectedSig = createHmac("sha256", getSigningSecret())
    .update(payloadB64)
    .digest("base64url");

  const a = Buffer.from(providedSig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { ok: false, reason: "Invalid guest token signature." };
  }

  let claims: GuestRealtimeClaims;
  try {
    claims = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf8"),
    ) as GuestRealtimeClaims;
  } catch {
    return { ok: false, reason: "Invalid guest token payload." };
  }

  const nowSec = Math.floor(nowMs / 1000);
  if (typeof claims.exp !== "number" || claims.exp <= nowSec) {
    return { ok: false, reason: "Guest token expired." };
  }

  if (
    claims.restaurantId !== expected.restaurantId ||
    claims.sessionId !== expected.sessionId
  ) {
    return {
      ok: false,
      reason: "Guest token does not match this table session.",
    };
  }

  return { ok: true, claims };
}
