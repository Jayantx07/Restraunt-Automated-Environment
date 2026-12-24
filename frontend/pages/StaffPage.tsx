import { Suspense } from "react";
import { StaffApp } from "@/frontend/components/staff/StaffApp";
import { StaffPinLogin } from "@/frontend/components/staff/StaffPinLogin";
import { getStaffSessionFromCookies } from "@/backend/lib/staff-auth";
import { loadStaffBoardData } from "@/backend/lib/staff-board";
import {
  createSupabaseAdminClient,
  isSupabaseConfigured,
} from "@/backend/lib/supabase/server";

async function StaffPageLoader() {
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
        title="Waiter App"
        subtitle="Enter your restaurant code and 4-digit PIN to view tables and kitchen tickets."
        showDemoHint={showDemoHint}
      />
    );
  }

  const supabase = createSupabaseAdminClient();
  if (!supabase) return null;

  const board = await loadStaffBoardData(supabase, session);
  return <StaffApp initialData={board} />;
}

export default function StaffPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto flex min-h-screen w-full max-w-md items-center justify-center bg-[#F7F7F7] text-[13px] font-medium text-[#8C8C8C]">
          Loading waiter app...
        </div>
      }
    >
      <StaffPageLoader />
    </Suspense>
  );
}
