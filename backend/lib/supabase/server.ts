import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let cachedAdminClient: SupabaseClient | null = null;
let cachedEnvSignature = "";

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY &&
      process.env.SUPABASE_SERVICE_ROLE_KEY,
  );
}

/**
 * Server-only Supabase client using the service role key.
 * Reuses a module-level singleton per warm serverless instance to avoid
 * per-request client construction and preserve HTTP keep-alive connections.
 * All API routes validate tableToken / staff session and scope every query by restaurant_id.
 */
export function createSupabaseAdminClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    return null;
  }

  const signature = `${url}:${serviceKey.slice(-12)}`;
  if (!cachedAdminClient || cachedEnvSignature !== signature) {
    cachedAdminClient = createClient(url, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
    cachedEnvSignature = signature;
  }

  return cachedAdminClient;
}
