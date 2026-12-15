import { Suspense } from "react";
import { AdminDashboard } from "@/components/admin/AdminDashboard";
import { AdminLoginForm } from "@/components/admin/AdminLoginForm";
import { RestaurantSetupForm } from "@/components/admin/RestaurantSetupForm";
import { getAdminSessionFromCookies } from "@/lib/admin-auth";
import { loadAdminDashboardData } from "@/lib/admin-data";
import {
  createSupabaseAdminClient,
  isSupabaseConfigured,
} from "@/lib/supabase/server";

async function AdminPageLoader() {
  if (!isSupabaseConfigured()) {
    return (
      <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center bg-stone-50 px-5 py-8 text-stone-900">
        <div className="rounded-3xl border border-amber-200 bg-white p-6 shadow-xs">
          <h1 className="text-lg font-bold text-stone-900">
            Supabase Setup Required
          </h1>
          <p className="mt-2 text-sm text-stone-600">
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
        <div className="mx-auto flex min-h-screen w-full max-w-md items-center justify-center bg-stone-50 text-sm font-medium text-stone-500">
          Loading admin dashboard...
        </div>
      }
    >
      <AdminPageLoader />
    </Suspense>
  );
}
