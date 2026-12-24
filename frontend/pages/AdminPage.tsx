import { Suspense } from "react";
import { AdminDashboard } from "@/frontend/components/admin/AdminDashboard";
import { AdminLoginForm } from "@/frontend/components/admin/AdminLoginForm";
import { RestaurantSetupForm } from "@/frontend/components/admin/RestaurantSetupForm";
import { getAdminSessionFromCookies } from "@/backend/lib/admin-auth";
import { loadAdminDashboardData } from "@/backend/lib/admin-data";
import {
  createSupabaseAdminClient,
  isSupabaseConfigured,
} from "@/backend/lib/supabase/server";

async function AdminPageLoader() {
  if (!isSupabaseConfigured()) {
    return (
      <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center bg-[#F7F7F7] px-5 py-8 text-[#1E1E1E]">
        <div className="shadow-card rounded-[32px] border border-[#F55905]/20 bg-white p-6">
          <h1 className="text-lg font-semibold text-[#1E1E1E]">
            Supabase Setup Required
          </h1>
          <p className="mt-2 text-sm text-[#7A7A7A]">
            Copy <code>.env.example</code> to <code>.env.local</code>, add your
            Supabase keys, and apply the SQL migrations and seed data.
          </p>
        </div>
      </main>
    );
  }

  const showDemoHint = process.env.NEXT_PUBLIC_SHOW_DEMO_HINTS === "true";

  const supabase = createSupabaseAdminClient();
  if (!supabase) {
    return null;
  }

  const session = await getAdminSessionFromCookies();
  if (!session) {
    const { count } = await supabase
      .from("restaurants")
      .select("id", { count: "exact", head: true });
    if (
      count === 0 &&
      (process.env.NODE_ENV === "development" ||
        process.env.NEXT_PUBLIC_ENABLE_DEV_WAITER_CONTROLS === "true")
    ) {
      return <RestaurantSetupForm />;
    }
    return <AdminLoginForm showDemoHint={showDemoHint} />;
  }

  const bootstrap = await loadAdminDashboardData(supabase, session);
  if (!bootstrap) {
    return <AdminLoginForm showDemoHint={showDemoHint} />;
  }

  return <AdminDashboard initialData={bootstrap} />;
}

export default function AdminPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto flex min-h-screen w-full max-w-md items-center justify-center bg-[#F7F7F7] text-[13px] font-medium text-[#8C8C8C]">
          Loading admin dashboard...
        </div>
      }
    >
      <AdminPageLoader />
    </Suspense>
  );
}
