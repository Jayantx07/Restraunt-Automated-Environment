import { Suspense } from "react";
import type { KitchenMode } from "@/domain/schemas";
import { StaffPinLogin } from "@/components/staff/StaffPinLogin";
import { StationClient } from "@/components/station/StationClient";
import { getStaffSessionFromCookies } from "@/lib/staff-auth";
import type { PrintJobDTO } from "@/lib/staff-board";
import {
  createSupabaseAdminClient,
  isSupabaseConfigured,
} from "@/lib/supabase/server";

async function StationLoader() {
  if (!isSupabaseConfigured()) {
    return (
      <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center bg-stone-50 px-5 py-8 text-stone-900">
        <div className="rounded-3xl border border-amber-200 bg-white p-6 shadow-xs">
          <h1 className="text-lg font-bold">Supabase Setup Required</h1>
          <p className="mt-2 text-sm text-stone-600">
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
      initialJobs={(jobs ?? []) as PrintJobDTO[]}
    />
  );
}

export default function StationPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto flex min-h-screen w-full max-w-md items-center justify-center bg-stone-50 text-sm font-medium text-stone-500">
          Loading print station...
        </div>
      }
    >
      <StationLoader />
    </Suspense>
  );
}
