import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { RestaurantSetupForm } from "@/frontend/components/admin/RestaurantSetupForm";
import {
  createSupabaseAdminClient,
  isSupabaseConfigured,
} from "@/backend/lib/supabase/server";

async function SetupLoader() {
  if (!isSupabaseConfigured()) {
    return (
      <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center bg-[#F7F7F7] px-5 py-8 text-[#1E1E1E]">
        <div className="shadow-card rounded-[32px] border border-[#F55905]/20 bg-white p-6">
          <h1 className="text-lg font-semibold text-[#1E1E1E]">
            Supabase Setup Required
          </h1>
          <p className="mt-2 text-sm text-[#7A7A7A]">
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
      <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center bg-[#F7F7F7] px-5 py-8 text-[#1E1E1E]">
        <div className="shadow-card space-y-3 rounded-[32px] border border-[#F55905]/20 bg-white p-6">
          <h1 className="text-lg font-semibold text-[#1E1E1E]">
            Database Migrations Required
          </h1>
          <p className="text-sm text-[#7A7A7A]">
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
      <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center bg-[#F7F7F7] px-5 py-8 text-[#1E1E1E]">
        <div className="shadow-card space-y-4 rounded-[32px] border border-[#EFEFEF] bg-white p-6">
          <h1 className="text-lg font-semibold text-[#1E1E1E]">
            Restaurant Already Configured
          </h1>
          <p className="text-sm text-[#7A7A7A]">
            Initial setup has already been completed. Sign in to the Admin
            Dashboard to manage your restaurant.
          </p>
          <Link
            href="/admin"
            className="flex min-h-12 w-full items-center justify-center rounded-full bg-[#1E1E1E] text-[13px] font-semibold text-white transition hover:bg-[#F55905]"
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
        <div className="mx-auto flex min-h-screen w-full max-w-md items-center justify-center bg-[#F7F7F7] text-[13px] font-medium text-[#8C8C8C]">
          Loading setup...
        </div>
      }
    >
      <SetupLoader />
    </Suspense>
  );
}
