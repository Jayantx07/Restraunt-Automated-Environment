import { Suspense } from "react";
import { StaffApp } from "@/components/staff/StaffApp";
import { StaffPinLogin } from "@/components/staff/StaffPinLogin";
import { getStaffSessionFromCookies } from "@/lib/staff-auth";
import { loadStaffBoardData } from "@/lib/staff-board";
import {
  createSupabaseAdminClient,
  isSupabaseConfigured,
} from "@/lib/supabase/server";

async function StaffPageLoader() {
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

  const showDemoHint =
    process.env.NODE_ENV !== "production" ||
    process.env.NEXT_PUBLIC_ENABLE_DEV_WAITER_CONTROLS === "true";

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
        <div className="mx-auto flex min-h-screen w-full max-w-md items-center justify-center bg-stone-50 text-sm font-medium text-stone-500">
          Loading waiter app...
        </div>
      }
    >
      <StaffPageLoader />
    </Suspense>
  );
}
