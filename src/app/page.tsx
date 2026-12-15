import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  createSupabaseAdminClient,
  isSupabaseConfigured,
} from "@/lib/supabase/server";

interface RestaurantRow {
  id: string;
  slug: string;
  name: string;
  city: string | null;
}

interface TableRow {
  id: string;
  restaurant_id: string;
  table_number: number;
  label: string;
  qr_token: string;
}

async function HomePortalLoader() {
  if (!isSupabaseConfigured()) {
    return (
      <main className="mx-auto flex min-h-screen w-full max-w-2xl flex-col justify-center bg-stone-50 px-5 py-10 text-stone-900">
        <div className="space-y-6 rounded-3xl border border-stone-200 bg-white p-6 shadow-xs sm:p-8">
          <header className="space-y-2">
            <span className="inline-block rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900">
              Setup Required
            </span>
            <h1 className="text-2xl font-bold tracking-tight">
              Smart Dining OS
            </h1>
            <p className="text-sm leading-relaxed text-stone-600">
              Connect your Supabase database to enable live table QR ordering,
              waiter workflows, admin management, and counter KOT printing.
            </p>
          </header>

          <ol className="space-y-3 text-sm text-stone-700">
            <li className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
              <p className="font-semibold text-stone-900">
                1. Configure Environment Variables
              </p>
              <p className="mt-1 text-xs text-stone-600">
                Copy <code>.env.example</code> to <code>.env.local</code> and
                set <code>NEXT_PUBLIC_SUPABASE_URL</code>,{" "}
                <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>, and{" "}
                <code>SUPABASE_SERVICE_ROLE_KEY</code>.
              </p>
            </li>
            <li className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
              <p className="font-semibold text-stone-900">
                2. Apply Database Migrations
              </p>
              <p className="mt-1 text-xs text-stone-600">
                Run the SQL files in <code>supabase/migrations/</code> (in
                order) in your Supabase SQL Editor.
              </p>
            </li>
            <li className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
              <p className="font-semibold text-stone-900">
                3. Create Your Restaurant
              </p>
              <p className="mt-1 text-xs text-stone-600">
                Restart the server and open <code>/setup</code> to create your
                restaurant and admin account.
              </p>
            </li>
          </ol>
        </div>
      </main>
    );
  }

  const supabase = createSupabaseAdminClient();
  if (!supabase) {
    return null;
  }

  const { data: restaurantsData, error: restaurantsError } = await supabase
    .from("restaurants")
    .select("id, slug, name, city")
    .order("created_at", { ascending: true })
    .limit(10);

  if (restaurantsError) {
    return (
      <main className="mx-auto flex min-h-screen w-full max-w-lg flex-col justify-center bg-stone-50 px-5 py-10 text-stone-900">
        <div className="space-y-4 rounded-3xl border border-amber-200 bg-white p-6 shadow-xs sm:p-8">
          <span className="inline-block rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900">
            Migrations Required
          </span>
          <h1 className="text-2xl font-bold tracking-tight">
            Database Connected — Tables Missing
          </h1>
          <p className="text-sm leading-relaxed text-stone-600">
            Your Supabase keys are configured, but the schema has not been
            applied yet. Open your Supabase{" "}
            <strong>SQL Editor → New Query</strong>, paste{" "}
            <code>supabase/all_migrations.sql</code>, and click{" "}
            <strong>Run</strong>. Then refresh this page.
          </p>
        </div>
      </main>
    );
  }

  const restaurants = (restaurantsData ?? []) as RestaurantRow[];

  if (restaurants.length === 0) {
    return (
      <main className="mx-auto flex min-h-screen w-full max-w-lg flex-col justify-center bg-stone-50 px-5 py-10 text-stone-900">
        <div className="space-y-5 rounded-3xl border border-stone-200 bg-white p-6 shadow-xs sm:p-8">
          <span className="inline-block rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-900">
            Database Connected
          </span>
          <h1 className="text-2xl font-bold tracking-tight">
            Welcome to Smart Dining OS
          </h1>
          <p className="text-sm leading-relaxed text-stone-600">
            Your database is connected, and no restaurant has been set up yet.
            Create your restaurant and admin account to start adding tables,
            menu items, and staff.
          </p>
          <Link
            href="/setup"
            className="flex min-h-11 w-full items-center justify-center rounded-xl bg-amber-700 text-sm font-bold text-white transition hover:bg-amber-800"
          >
            Set Up Your Restaurant →
          </Link>
        </div>
      </main>
    );
  }

  const restaurantIds = restaurants.map((r) => r.id);
  const { data: tablesData } = await supabase
    .from("dining_tables")
    .select("id, restaurant_id, table_number, label, qr_token")
    .in("restaurant_id", restaurantIds)
    .eq("active", true)
    .order("table_number", { ascending: true });

  const tables = (tablesData ?? []) as TableRow[];

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-2xl flex-col justify-between bg-stone-50 px-5 py-8 text-stone-900">
      <div className="space-y-6">
        <header className="space-y-1.5">
          <h1 className="text-2xl font-bold tracking-tight">Smart Dining OS</h1>
          <p className="text-sm text-stone-600">
            Table QR ordering, waiter floor management, admin operations, and
            counter KOT printing.
          </p>
        </header>

        <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:p-5">
          <h2 className="text-sm font-semibold text-stone-800">
            Staff &amp; Operations
          </h2>
          <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
            <Link
              href="/staff"
              className="flex flex-col justify-between rounded-xl border border-stone-200 bg-stone-50 p-3.5 transition hover:border-amber-400 hover:bg-amber-50/40"
            >
              <span className="text-sm font-bold text-stone-900">
                Waiter App
              </span>
              <span className="mt-1 text-xs text-stone-600">
                PIN login · Tables &amp; alerts →
              </span>
            </Link>
            <Link
              href="/admin"
              className="flex flex-col justify-between rounded-xl border border-stone-200 bg-stone-50 p-3.5 transition hover:border-amber-400 hover:bg-amber-50/40"
            >
              <span className="text-sm font-bold text-stone-900">
                Admin Dashboard
              </span>
              <span className="mt-1 text-xs text-stone-600">
                Menu, offers, tables &amp; staff →
              </span>
            </Link>
            <Link
              href="/station"
              className="flex flex-col justify-between rounded-xl border border-stone-200 bg-stone-50 p-3.5 transition hover:border-amber-400 hover:bg-amber-50/40"
            >
              <span className="text-sm font-bold text-stone-900">
                KOT Print Station
              </span>
              <span className="mt-1 text-xs text-stone-600">
                Counter 80 mm thermal queue →
              </span>
            </Link>
          </div>
        </section>

        {restaurants.map((restaurant) => {
          const restTables = tables.filter(
            (t) => t.restaurant_id === restaurant.id,
          );
          return (
            <section
              key={restaurant.id}
              className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:p-5"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-stone-900">
                    {restaurant.name}
                  </h2>
                  <p className="text-xs text-stone-500">
                    Code: <code>{restaurant.slug}</code>
                    {restaurant.city ? ` · ${restaurant.city}` : ""}
                  </p>
                </div>
                <Link
                  href="/admin"
                  className="text-xs font-semibold text-amber-800 underline"
                >
                  Manage Tables
                </Link>
              </div>

              {restTables.length === 0 ? (
                <p className="mt-3 rounded-xl bg-stone-50 px-3 py-2.5 text-xs text-stone-600">
                  No active tables yet.{" "}
                  <Link
                    href="/admin"
                    className="font-semibold text-amber-800 underline"
                  >
                    Add tables in Admin
                  </Link>{" "}
                  to generate guest QR links.
                </p>
              ) : (
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {restTables.map((table) => (
                    <Link
                      key={table.id}
                      href={`/t/${restaurant.slug}/${table.qr_token}`}
                      className="flex min-h-11 items-center justify-between rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs font-semibold text-stone-800 transition hover:border-amber-400 hover:bg-amber-50/50"
                    >
                      <span>{table.label}</span>
                      <span className="text-amber-800">Open →</span>
                    </Link>
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </div>

      <footer className="pt-8 text-center text-xs text-stone-500">
        Smart Dining OS · Live Restaurant Operations
      </footer>
    </main>
  );
}

export default function HomePage() {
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
          Loading Smart Dining OS...
        </div>
      }
    >
      <HomePortalLoader />
    </Suspense>
  );
}
