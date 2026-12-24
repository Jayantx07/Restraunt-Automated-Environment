import Link from "next/link";
import { Suspense } from "react";
import {
  ArrowUpRight,
  ChefHat,
  LayoutDashboard,
  Printer,
  QrCode,
  UserCheck,
} from "lucide-react";
import {
  createSupabaseAdminClient,
  isSupabaseConfigured,
} from "@/backend/lib/supabase/server";
import { TwoToneHeading } from "@/frontend/components/ui/TwoToneHeading";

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
      <main className="mx-auto flex min-h-screen w-full max-w-2xl flex-col justify-center bg-[#F7F7F7] px-5 py-10 text-[#1E1E1E]">
        <div className="shadow-card space-y-6 rounded-[32px] border border-[#EFEFEF] bg-white p-6 sm:p-8">
          <header className="space-y-2">
            <span className="inline-block rounded-full bg-[#FFF2EA] px-3 py-1 text-[11px] font-semibold text-[#F55905]">
              Setup Required
            </span>
            <TwoToneHeading primary="Smart Dining" secondary="OS" size="xl" />
            <p className="text-[13px] leading-relaxed text-[#7A7A7A]">
              Connect your Supabase database to enable live table QR ordering,
              waiter workflows, admin management, and counter KOT printing.
            </p>
          </header>

          <ol className="space-y-3 text-[13px] text-[#5A5A5A]">
            <li className="rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] p-4">
              <p className="font-semibold text-[#1E1E1E]">
                1. Configure Environment Variables
              </p>
              <p className="mt-1 text-xs text-[#7A7A7A]">
                Copy <code>.env.example</code> to <code>.env.local</code> and
                set <code>NEXT_PUBLIC_SUPABASE_URL</code>,{" "}
                <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>, and{" "}
                <code>SUPABASE_SERVICE_ROLE_KEY</code>.
              </p>
            </li>
            <li className="rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] p-4">
              <p className="font-semibold text-[#1E1E1E]">
                2. Apply Database Migrations
              </p>
              <p className="mt-1 text-xs text-[#7A7A7A]">
                Run the SQL files in <code>supabase/migrations/</code> (in
                order) in your Supabase SQL Editor.
              </p>
            </li>
            <li className="rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] p-4">
              <p className="font-semibold text-[#1E1E1E]">
                3. Create Your Restaurant
              </p>
              <p className="mt-1 text-xs text-[#7A7A7A]">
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
      <main className="mx-auto flex min-h-screen w-full max-w-lg flex-col justify-center bg-[#F7F7F7] px-5 py-10 text-[#1E1E1E]">
        <div className="shadow-card space-y-4 rounded-[32px] border border-[#F55905]/25 bg-white p-6 sm:p-8">
          <span className="inline-block rounded-full bg-[#FFF2EA] px-3 py-1 text-[11px] font-semibold text-[#F55905]">
            Migrations Required
          </span>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em]">
            Database Connected — Tables Missing
          </h1>
          <p className="text-[13px] leading-relaxed text-[#7A7A7A]">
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
      <main className="mx-auto flex min-h-screen w-full max-w-lg flex-col justify-center bg-[#F7F7F7] px-5 py-10 text-[#1E1E1E]">
        <div className="shadow-card space-y-5 rounded-[32px] border border-[#EFEFEF] bg-white p-6 sm:p-8">
          <span className="inline-block rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-semibold text-emerald-700">
            Database Connected
          </span>
          <TwoToneHeading
            primary="Welcome to"
            secondary="Smart Dining OS"
            size="xl"
          />
          <p className="text-[13px] leading-relaxed text-[#7A7A7A]">
            Your database is connected, and no restaurant has been set up yet.
            Create your restaurant and admin account to start adding tables,
            menu items, and staff.
          </p>
          <Link
            href="/setup"
            className="flex min-h-12 w-full items-center justify-center rounded-full bg-[#1E1E1E] text-[13px] font-semibold text-white transition hover:bg-[#2B2B2B]"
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
    <main className="mx-auto flex min-h-screen w-full max-w-5xl flex-col justify-between bg-[#F7F7F7] px-4 py-8 text-[#1E1E1E] sm:px-6">
      <div className="space-y-6">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-[11px] font-semibold text-[#F55905] shadow-2xs">
              <span className="h-2 w-2 rounded-full bg-[#F55905]" />
              Live Restaurant OS
            </span>
            <TwoToneHeading
              primary="Smart Dining"
              secondary="Control Hub"
              size="xl"
            />
            <p className="text-[13px] text-[#8C8C8C]">
              Table QR ordering, waiter floor management, admin operations, and
              counter KOT printing.
            </p>
          </div>

          <Link
            href="/scan"
            className="inline-flex min-h-12 items-center gap-2.5 rounded-full bg-[#1E1E1E] px-5 text-[13px] font-semibold text-white shadow-[0_10px_24px_rgba(30,30,30,0.18)] transition hover:bg-[#2B2B2B]"
          >
            <QrCode className="h-4 w-4 text-[#F55905]" />
            <span>Scan Table QR</span>
          </Link>
        </header>

        {/* Staff & Operations Bento */}
        <section className="shadow-card rounded-[32px] border border-[#EFEFEF] bg-white p-5 sm:p-6">
          <h2 className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#8C8C8C]">
            Staff &amp; Operations
          </h2>
          <div className="mt-3.5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Link
              href="/staff"
              className="group flex flex-col justify-between rounded-[24px] border border-[#EBEBEB] bg-[#F7F7F7] p-4 transition hover:border-[#F55905]/40 hover:bg-[#FFF2EA]/50"
            >
              <div className="flex items-center justify-between">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#1E1E1E] shadow-2xs group-hover:bg-[#F55905] group-hover:text-white transition-colors">
                  <UserCheck className="h-4 w-4" />
                </span>
                <ArrowUpRight className="h-4 w-4 text-[#8C8C8C] group-hover:text-[#1E1E1E]" />
              </div>
              <div className="mt-4">
                <span className="block text-[15px] font-semibold text-[#1E1E1E]">
                  Waiter App
                </span>
                <span className="mt-0.5 block text-[12px] text-[#8C8C8C]">
                  PIN login · Tables &amp; alerts
                </span>
              </div>
            </Link>

            <Link
              href="/kitchen"
              className="group flex flex-col justify-between rounded-[24px] border border-[#EBEBEB] bg-[#F7F7F7] p-4 transition hover:border-[#F55905]/40 hover:bg-[#FFF2EA]/50"
            >
              <div className="flex items-center justify-between">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#1E1E1E] shadow-2xs group-hover:bg-[#F55905] group-hover:text-white transition-colors">
                  <ChefHat className="h-4 w-4" />
                </span>
                <ArrowUpRight className="h-4 w-4 text-[#8C8C8C] group-hover:text-[#1E1E1E]" />
              </div>
              <div className="mt-4">
                <span className="block text-[15px] font-semibold text-[#1E1E1E]">
                  Kitchen Screen
                </span>
                <span className="mt-0.5 block text-[12px] text-[#8C8C8C]">
                  Live chef queue &amp; Ready alerts
                </span>
              </div>
            </Link>

            <Link
              href="/admin"
              className="group flex flex-col justify-between rounded-[24px] border border-[#EBEBEB] bg-[#F7F7F7] p-4 transition hover:border-[#F55905]/40 hover:bg-[#FFF2EA]/50"
            >
              <div className="flex items-center justify-between">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#1E1E1E] shadow-2xs group-hover:bg-[#1E1E1E] group-hover:text-white transition-colors">
                  <LayoutDashboard className="h-4 w-4" />
                </span>
                <ArrowUpRight className="h-4 w-4 text-[#8C8C8C] group-hover:text-[#1E1E1E]" />
              </div>
              <div className="mt-4">
                <span className="block text-[15px] font-semibold text-[#1E1E1E]">
                  Admin Dashboard
                </span>
                <span className="mt-0.5 block text-[12px] text-[#8C8C8C]">
                  Menu, offers, tables &amp; staff
                </span>
              </div>
            </Link>

            <Link
              href="/station"
              className="group flex flex-col justify-between rounded-[24px] border border-[#EBEBEB] bg-[#F7F7F7] p-4 transition hover:border-[#F55905]/40 hover:bg-[#FFF2EA]/50"
            >
              <div className="flex items-center justify-between">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#1E1E1E] shadow-2xs group-hover:bg-[#F55905] group-hover:text-white transition-colors">
                  <Printer className="h-4 w-4" />
                </span>
                <ArrowUpRight className="h-4 w-4 text-[#8C8C8C] group-hover:text-[#1E1E1E]" />
              </div>
              <div className="mt-4">
                <span className="block text-[15px] font-semibold text-[#1E1E1E]">
                  KOT Print Station
                </span>
                <span className="mt-0.5 block text-[12px] text-[#8C8C8C]">
                  Counter 80 mm thermal queue
                </span>
              </div>
            </Link>
          </div>
        </section>

        {/* Restaurant Tables */}
        {restaurants.map((restaurant) => {
          const restTables = tables.filter(
            (t) => t.restaurant_id === restaurant.id,
          );
          return (
            <section
              key={restaurant.id}
              className="shadow-card rounded-[32px] border border-[#EFEFEF] bg-white p-5 sm:p-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-[18px] font-semibold tracking-[-0.02em] text-[#1E1E1E]">
                    {restaurant.name}
                  </h2>
                  <p className="text-[12px] text-[#8C8C8C]">
                    Code: <code>{restaurant.slug}</code>
                    {restaurant.city ? ` · ${restaurant.city}` : ""}
                  </p>
                </div>
                <Link
                  href="/admin"
                  className="rounded-full bg-[#F7F7F7] px-3.5 py-1.5 text-[12px] font-semibold text-[#1E1E1E] transition hover:bg-[#EFEFEF]"
                >
                  Manage Tables →
                </Link>
              </div>

              {restTables.length === 0 ? (
                <p className="mt-4 rounded-2xl bg-[#F7F7F7] px-4 py-3 text-[12px] text-[#7A7A7A]">
                  No active tables yet.{" "}
                  <Link
                    href="/admin"
                    className="font-semibold text-[#F55905] underline"
                  >
                    Add tables in Admin
                  </Link>{" "}
                  to generate guest QR links.
                </p>
              ) : (
                <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
                  {restTables.map((table) => (
                    <Link
                      key={table.id}
                      href={`/t/${restaurant.slug}/${table.qr_token}`}
                      className="group flex min-h-12 items-center justify-between rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-3.5 py-2.5 text-[13px] font-semibold text-[#1E1E1E] transition hover:border-[#F55905]/50 hover:bg-[#FFF2EA]/60"
                    >
                      <span className="truncate">{table.label}</span>
                      <span className="ml-2 shrink-0 text-[12px] text-[#F55905] transition-transform group-hover:translate-x-0.5">
                        Open →
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </div>

      <footer className="pt-8 text-center text-[12px] text-[#8C8C8C]">
        Smart Dining OS · Live Restaurant Operations
      </footer>
    </main>
  );
}

function ProductionHomePortal() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-5xl flex-col justify-between bg-[#F7F7F7] px-4 py-8 text-[#1E1E1E] sm:px-6">
      <div className="space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-[11px] font-semibold text-[#F55905] shadow-2xs">
              <span className="h-2 w-2 rounded-full bg-[#F55905]" />
              Live Restaurant OS
            </span>
            <TwoToneHeading
              primary="Smart Dining"
              secondary="Control Hub"
              size="xl"
            />
            <p className="text-[13px] text-[#8C8C8C]">
              Table QR ordering, waiter floor management, admin operations, and
              counter KOT printing.
            </p>
          </div>

          <Link
            href="/scan"
            className="inline-flex min-h-12 items-center gap-2.5 rounded-full bg-[#1E1E1E] px-5 text-[13px] font-semibold text-white shadow-[0_10px_24px_rgba(30,30,30,0.18)] transition hover:bg-[#2B2B2B]"
          >
            <QrCode className="h-4 w-4 text-[#F55905]" />
            <span>Scan Table QR</span>
          </Link>
        </header>

        <section className="shadow-card rounded-[32px] border border-[#EFEFEF] bg-white p-6 sm:p-8">
          <span className="inline-block rounded-full bg-[#FFF2EA] px-3 py-1 text-[11px] font-semibold text-[#F55905]">
            Dining Guest
          </span>
          <h2 className="mt-3 text-[20px] font-semibold tracking-[-0.02em] text-[#1E1E1E]">
            At a restaurant table?
          </h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-[#7A7A7A]">
            Scan the QR code placed on your table to browse the menu, customize
            dishes, share a live table cart, and play in the Table Games Arcade.
          </p>
          <div className="mt-5">
            <Link
              href="/scan"
              className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#F55905] px-5 text-[13px] font-semibold text-white shadow-sm transition hover:bg-[#E04E00]"
            >
              <QrCode className="h-4 w-4" />
              <span>Open QR Scanner →</span>
            </Link>
          </div>
        </section>

        <section className="shadow-card rounded-[32px] border border-[#EFEFEF] bg-white p-5 sm:p-6">
          <h2 className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#8C8C8C]">
            Staff &amp; Operations
          </h2>
          <div className="mt-3.5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Link
              href="/staff"
              className="group flex flex-col justify-between rounded-[24px] border border-[#EBEBEB] bg-[#F7F7F7] p-4 transition hover:border-[#F55905]/40 hover:bg-[#FFF2EA]/50"
            >
              <div className="flex items-center justify-between">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#1E1E1E] shadow-2xs transition-colors group-hover:bg-[#F55905] group-hover:text-white">
                  <UserCheck className="h-4 w-4" />
                </span>
                <ArrowUpRight className="h-4 w-4 text-[#8C8C8C] group-hover:text-[#1E1E1E]" />
              </div>
              <div className="mt-4">
                <span className="block text-[15px] font-semibold text-[#1E1E1E]">
                  Waiter App
                </span>
                <span className="mt-0.5 block text-[12px] text-[#8C8C8C]">
                  PIN login · Tables &amp; alerts
                </span>
              </div>
            </Link>

            <Link
              href="/kitchen"
              className="group flex flex-col justify-between rounded-[24px] border border-[#EBEBEB] bg-[#F7F7F7] p-4 transition hover:border-[#F55905]/40 hover:bg-[#FFF2EA]/50"
            >
              <div className="flex items-center justify-between">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#1E1E1E] shadow-2xs transition-colors group-hover:bg-[#F55905] group-hover:text-white">
                  <ChefHat className="h-4 w-4" />
                </span>
                <ArrowUpRight className="h-4 w-4 text-[#8C8C8C] group-hover:text-[#1E1E1E]" />
              </div>
              <div className="mt-4">
                <span className="block text-[15px] font-semibold text-[#1E1E1E]">
                  Kitchen Screen
                </span>
                <span className="mt-0.5 block text-[12px] text-[#8C8C8C]">
                  Live chef queue &amp; Ready alerts
                </span>
              </div>
            </Link>

            <Link
              href="/admin"
              className="group flex flex-col justify-between rounded-[24px] border border-[#EBEBEB] bg-[#F7F7F7] p-4 transition hover:border-[#F55905]/40 hover:bg-[#FFF2EA]/50"
            >
              <div className="flex items-center justify-between">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#1E1E1E] shadow-2xs transition-colors group-hover:bg-[#1E1E1E] group-hover:text-white">
                  <LayoutDashboard className="h-4 w-4" />
                </span>
                <ArrowUpRight className="h-4 w-4 text-[#8C8C8C] group-hover:text-[#1E1E1E]" />
              </div>
              <div className="mt-4">
                <span className="block text-[15px] font-semibold text-[#1E1E1E]">
                  Admin Dashboard
                </span>
                <span className="mt-0.5 block text-[12px] text-[#8C8C8C]">
                  Menu, offers, tables &amp; staff
                </span>
              </div>
            </Link>

            <Link
              href="/station"
              className="group flex flex-col justify-between rounded-[24px] border border-[#EBEBEB] bg-[#F7F7F7] p-4 transition hover:border-[#F55905]/40 hover:bg-[#FFF2EA]/50"
            >
              <div className="flex items-center justify-between">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#1E1E1E] shadow-2xs transition-colors group-hover:bg-[#F55905] group-hover:text-white">
                  <Printer className="h-4 w-4" />
                </span>
                <ArrowUpRight className="h-4 w-4 text-[#8C8C8C] group-hover:text-[#1E1E1E]" />
              </div>
              <div className="mt-4">
                <span className="block text-[15px] font-semibold text-[#1E1E1E]">
                  KOT Print Station
                </span>
                <span className="mt-0.5 block text-[12px] text-[#8C8C8C]">
                  Counter 80 mm thermal queue
                </span>
              </div>
            </Link>
          </div>
        </section>
      </div>

      <footer className="pt-8 text-center text-[12px] text-[#8C8C8C]">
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
    return <ProductionHomePortal />;
  }

  return (
    <Suspense
      fallback={
        <div className="mx-auto flex min-h-screen w-full max-w-md items-center justify-center bg-[#F7F7F7] text-[13px] font-medium text-[#8C8C8C]">
          Loading Smart Dining OS...
        </div>
      }
    >
      <HomePortalLoader />
    </Suspense>
  );
}
