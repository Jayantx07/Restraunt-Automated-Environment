import { NextResponse } from "next/server";
import { verifyGuestRealtimeToken } from "@/lib/guest-realtime-token";
import {
  getOrCreateActiveSession,
  resolveTableBySlugAndToken,
} from "@/lib/guest-session";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ restaurantSlug: string; tableToken: string }> },
) {
  const { restaurantSlug, tableToken } = await context.params;
  const url = new URL(request.url);
  const token = url.searchParams.get("token") ?? "";

  const supabase = createSupabaseAdminClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Database not configured." },
      { status: 500 },
    );
  }

  const resolved = await resolveTableBySlugAndToken(
    supabase,
    restaurantSlug,
    tableToken,
  );
  if (!resolved) {
    return NextResponse.json({ error: "Table not found." }, { status: 404 });
  }

  const session = await getOrCreateActiveSession(supabase, resolved, {
    createScanIfEmpty: false,
  });
  if (!session) {
    return NextResponse.json({ error: "Session not found." }, { status: 404 });
  }

  const verification = verifyGuestRealtimeToken(token, {
    restaurantId: resolved.restaurant.id,
    sessionId: session.id,
  });

  if (!verification.ok) {
    return NextResponse.json({ error: verification.reason }, { status: 403 });
  }

  const encoder = new TextEncoder();
  let cleanup: (() => void) | null = null;

  const stream = new ReadableStream({
    start(controller) {
      const sendRefresh = () => {
        try {
          controller.enqueue(encoder.encode("event: refresh\ndata: {}\n\n"));
        } catch {
          // Stream closed
        }
      };

      controller.enqueue(encoder.encode("event: connected\ndata: {}\n\n"));

      const channel = supabase
        .channel(`private-guest-${session.id}-${Date.now()}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "table_sessions",
            filter: `id=eq.${session.id}`,
          },
          sendRefresh,
        )
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "order_rounds",
            filter: `session_id=eq.${session.id}`,
          },
          sendRefresh,
        )
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "order_items",
            filter: `restaurant_id=eq.${resolved.restaurant.id}`,
          },
          sendRefresh,
        )
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "menu_items",
            filter: `restaurant_id=eq.${resolved.restaurant.id}`,
          },
          sendRefresh,
        )
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "offers",
            filter: `restaurant_id=eq.${resolved.restaurant.id}`,
          },
          sendRefresh,
        )
        .subscribe();

      const keepAlive = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(": keepalive\n\n"));
        } catch {
          // Stream closed
        }
      }, 20_000);

      cleanup = () => {
        clearInterval(keepAlive);
        void supabase.removeChannel(channel);
      };

      request.signal.addEventListener("abort", () => {
        cleanup?.();
        try {
          controller.close();
        } catch {
          // Ignore
        }
      });
    },
    cancel() {
      cleanup?.();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
