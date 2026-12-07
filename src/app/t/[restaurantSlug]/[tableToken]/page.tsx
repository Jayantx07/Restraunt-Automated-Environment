import { Suspense } from "react";
import { GuestApp } from "@/components/guest/GuestApp";
import { loadGuestBootstrap } from "@/lib/guest-session";
import {
  createSupabaseAdminClient,
  isSupabaseConfigured,
} from "@/lib/supabase/server";

async function GuestTableLoader({
  params,
}: {
  params: Promise<{ restaurantSlug: string; tableToken: string }>;
}) {
  const { restaurantSlug, tableToken } = await params;

  if (!isSupabaseConfigured()) {
    return (
      <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center bg-stone-50 px-5 py-8 text-stone-900">
        <div className="rounded-3xl border border-amber-200 bg-white p-6 shadow-xs">
          <h1 className="text-lg font-bold text-stone-900">
            Supabase Setup Required
          </h1>
          <p className="mt-2 text-sm text-stone-600">
            Stage 2 uses live Postgres and Realtime data. Copy{" "}
            <code>.env.example</code> to <code>.env.local</code>, add your
            Supabase keys, and run{" "}
            <code>supabase/migrations/0001_initial_schema.sql</code> and{" "}
            <code>supabase/seed.sql</code>.
          </p>
        </div>
      </main>
    );
  }

  const supabase = createSupabaseAdminClient();
  if (!supabase) {
    return null;
  }

  const bootstrap = await loadGuestBootstrap(
    supabase,
    restaurantSlug,
    tableToken,
  );

  if (!bootstrap) {
    return (
      <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center bg-stone-50 px-5 py-8 text-center text-stone-900">
        <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-xs">
          <h1 className="text-lg font-bold">Invalid Table QR Code</h1>
          <p className="mt-2 text-sm text-stone-600">
            Please ask your waiter for assistance or scan the QR code on your
            table again.
          </p>
        </div>
      </main>
    );
  }

  const devWaiterControlsEnabled =
    process.env.NODE_ENV !== "production" ||
    process.env.NEXT_PUBLIC_ENABLE_DEV_WAITER_CONTROLS === "true";

  return (
    <GuestApp
      initialData={bootstrap}
      restaurantSlug={restaurantSlug}
      tableToken={tableToken}
      devWaiterControlsEnabled={devWaiterControlsEnabled}
    />
  );
}

export default function GuestTablePage({
  params,
}: {
  params: Promise<{ restaurantSlug: string; tableToken: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto flex min-h-screen w-full max-w-md items-center justify-center bg-stone-50 text-sm font-medium text-stone-500">
          Loading table menu...
        </div>
      }
    >
      <GuestTableLoader params={params} />
    </Suspense>
  );
}
