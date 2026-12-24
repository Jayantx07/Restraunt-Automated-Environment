import { Suspense } from "react";
import type { KitchenMode } from "@/backend/domain/schemas";
import { getStaffSyncChannel } from "@/backend/lib/realtime-broadcast";
import { StaffPinLogin } from "@/frontend/components/staff/StaffPinLogin";
import { StationClient } from "@/frontend/components/station/StationClient";
import { getStaffSessionFromCookies } from "@/backend/lib/staff-auth";
import type { PrintJobDTO } from "@/backend/lib/staff-board";
import {
  createSupabaseAdminClient,
  isSupabaseConfigured,
} from "@/backend/lib/supabase/server";

async function StationLoader() {
  if (!isSupabaseConfigured()) {
    return (
      <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center bg-[#F7F7F7] px-5 py-8 text-[#1E1E1E]">
        <div className="shadow-card rounded-[32px] border border-[#F55905]/20 bg-white p-6">
          <h1 className="text-lg font-semibold">Supabase Setup Required</h1>
          <p className="mt-2 text-sm text-[#7A7A7A]">
            Configure <code>.env.local</code> and apply the Supabase migrations.
          </p>
        </div>
      </main>
    );
  }

  const showDemoHint = process.env.NEXT_PUBLIC_SHOW_DEMO_HINTS === "true";

  const session = await getStaffSessionFromCookies();
  if (!session) {
    return (
      <StaffPinLogin
        title="Counter KOT Print Station"
        subtitle="Enter restaurant code and any active staff PIN to connect this counter printer."
        showDemoHint={showDemoHint}
      />
    );
  }

  const supabase = createSupabaseAdminClient();
  if (!supabase) return null;

  const [{ data: jobs }, { data: settings }] = await Promise.all([
    supabase
      .from("print_jobs")
      .select(
        "id, session_id, round_id, status, is_reprint, error_message, payload, created_at, printed_at, manual_sent_at",
      )
      .eq("restaurant_id", session.restaurantId)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("restaurant_settings")
      .select("kitchen_mode")
      .eq("restaurant_id", session.restaurantId)
      .maybeSingle(),
  ]);

  const kitchenMode: KitchenMode =
    settings?.kitchen_mode === "thermal_printer"
      ? "thermal_printer"
      : "screen_only";

  return (
    <StationClient
      restaurantId={session.restaurantId}
      restaurantName={session.restaurantName}
      kitchenMode={kitchenMode}
      realtimeStaffChannel={getStaffSyncChannel(session.restaurantId)}
      initialJobs={(jobs ?? []) as PrintJobDTO[]}
    />
  );
}

export default function StationPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto flex min-h-screen w-full max-w-md items-center justify-center bg-[#F7F7F7] text-[13px] font-medium text-[#8C8C8C]">
          Loading print station...
        </div>
      }
    >
      <StationLoader />
    </Suspense>
  );
}
