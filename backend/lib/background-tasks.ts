import { after } from "next/server";

/**
 * Schedules non-critical work (e.g. audit log inserts, realtime broadcasts)
 * to execute via Next.js `after()` right after the HTTP response is flushed.
 * Falls back to fire-and-forget when called outside a Next request lifecycle (e.g. Vitest).
 */
export function scheduleBackgroundTask(fn: () => Promise<unknown>): void {
  try {
    after(async () => {
      try {
        await fn();
      } catch {
        // Non-critical background work must never crash serverless workers
      }
    });
  } catch {
    void fn().catch(() => {
      // Ignore outside Next.js request context
    });
  }
}
