import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { RestaurantSetupForm } from "@/components/admin/RestaurantSetupForm";
import {
  createSupabaseAdminClient,
  isSupabaseConfigured,
} from "@/lib/supabase/server";

async function SetupLoader() {
  if (!isSupabaseConfigured()) {
    return (
      <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center bg-stone-50 px-5 py-8 text-stone-900">
        <div className="rounded-3xl border border-amber-200 bg-white p-6 shadow-xs">
          <h1 className="text-lg font-bold text-stone-900">
            Supabase Setup Required
          </h1>
          <p className="mt-2 text-sm text-stone-600">
            Copy <code>.env.example</code> to <code>.env.local</code>, add your
            Supabase keys, and apply the SQL migrations in{" "}
            <code>supabase/migrations/</code>.
          </p>
        </div>
      </main>
    );
  }

  const supabase = createSupabaseAdminClient();
  if (!supabase) return null;

  const { count, error } = await supabase
    .from("restaurants")
    .select("id", { count: "exact", head: true });

  if (error) {
    return (
      <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center bg-stone-50 px-5 py-8 text-stone-900">
        <div className="space-y-3 rounded-3xl border border-amber-200 bg-white p-6 shadow-xs">
          <h1 className="text-lg font-bold text-stone-900">
            Database Migrations Required
          </h1>
          <p className="text-sm text-stone-600">
            Your Supabase project is connected, but the database tables are not
            created yet. Run{" "}
            <code>supabase/all_migrations.sql</code> (or{" "}
            <code>supabase/migrations/0001</code> through <code>0009</code>) in
            your Supabase SQL Editor, then refresh this page.
          </p>
        </div>
      </main>
    );
  }

  if ((count ?? 0) > 0) {
    return (
      <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center bg-stone-50 px-5 py-8 text-stone-900">
        <div className="space-y-4 rounded-3xl border border-stone-200 bg-white p-6 shadow-xs">
          <h1 className="text-lg font-bold text-stone-900">
            Restaurant Already Configured
          </h1>
          <p className="text-sm text-stone-600">
            Initial setup has already been completed. Sign in to the Admin
            Dashboard to manage your restaurant.
          </p>
          <Link
            href="/admin"
            className="flex min-h-11 w-full items-center justify-center rounded-xl bg-amber-700 text-sm font-bold text-white"
          >
            Go to Admin Login →
          </Link>
        </div>
      </main>
    );
  }

  return <RestaurantSetupForm />;
}

export default function SetupPage() {
  if (
    process.env.NODE_ENV !== "development" &&
    process.env.NEXT_PUBLIC_ENABLE_DEV_WAITER_CONTROLS !== "true"
  ) {
    notFound();
  }

  return (
    <Suspense
      fallback={
        <div className="mx-auto flex min-h-screen w-full max-w-md items-center justify-center bg-stone-50 text-sm font-medium text-stone-500">
          Loading setup...
        </div>
      }
    >
      <SetupLoader />
    </Suspense>
  );
}
