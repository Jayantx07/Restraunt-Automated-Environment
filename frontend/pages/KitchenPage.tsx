import { Suspense } from "react";
import { getAdminSessionFromCookies } from "@/backend/lib/admin-auth";
import { loadKitchenBoardData } from "@/backend/lib/kitchen-data";
import { getStaffSessionFromCookies } from "@/backend/lib/staff-auth";
import {
  createSupabaseAdminClient,
  isSupabaseConfigured,
} from "@/backend/lib/supabase/server";
import { KitchenClient } from "@/frontend/components/kitchen/KitchenClient";
import { StaffPinLogin } from "@/frontend/components/staff/StaffPinLogin";

async function KitchenPageLoader() {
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

  const [staffSession, adminSession] = await Promise.all([
    getStaffSessionFromCookies(),
    getAdminSessionFromCookies(),
  ]);

  if (!staffSession && !adminSession) {
    return (
      <StaffPinLogin
        title="Kitchen Screen"
        subtitle="Enter your restaurant code and 4-digit PIN (or sign in as Admin) to view live kitchen orders."
        showDemoHint={showDemoHint}
      />
    );
  }

  const supabase = createSupabaseAdminClient();
  if (!supabase) return null;

  const actor = staffSession
    ? {
        restaurantId: staffSession.restaurantId,
        restaurantSlug: staffSession.restaurantSlug,
        restaurantName: staffSession.restaurantName,
        actorName: staffSession.name,
        actorRole: staffSession.role,
      }
    : {
        restaurantId: adminSession!.restaurantId,
        restaurantSlug: adminSession!.restaurantSlug,
        restaurantName: adminSession!.restaurantName,
        actorName: adminSession!.name,
        actorRole: "admin" as const,
      };

  const board = await loadKitchenBoardData(supabase, actor);
  return <KitchenClient initialData={board} />;
}

export default function KitchenPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto flex min-h-screen w-full max-w-md items-center justify-center bg-[#F7F7F7] text-[13px] font-medium text-[#8C8C8C]">
          Loading kitchen screen...
        </div>
      }
    >
      <KitchenPageLoader />
    </Suspense>
  );
}
