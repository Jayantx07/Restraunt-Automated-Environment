/**
 * Detects PostgREST / Postgres missing-column errors (e.g. when the app is deployed
 * before running migration 0012_cafe_kitchen_queue_and_speed.sql in Supabase).
 */
export function isMissingColumnError(
  error: { code?: string; message?: string } | null | undefined,
): boolean {
  if (!error) return false;
  if (error.code === "PGRST204" || error.code === "42703") {
    return true;
  }
  const msg = (error.message ?? "").toLowerCase();
  return (
    msg.includes("schema cache") ||
    msg.includes("does not exist") ||
    msg.includes("could not find the")
  );
}
