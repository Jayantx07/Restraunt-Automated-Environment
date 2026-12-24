import { Suspense } from "react";
import Link from "next/link";
import { GuestApp } from "@/frontend/components/guest/GuestApp";
import { loadGuestBootstrap } from "@/backend/lib/guest-session";
import {
  createSupabaseAdminClient,
  isSupabaseConfigured,
} from "@/backend/lib/supabase/server";

async function GuestTableLoader({
  params,
}: {
  params: Promise<{ restaurantSlug: string; tableToken: string }>;
}) {
  const { restaurantSlug, tableToken } = await params;

  if (!isSupabaseConfigured()) {
    return (
      <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center bg-[#F7F7F7] px-5 py-8 text-[#1E1E1E]">
        <div className="shadow-card rounded-[32px] border border-[#F55905]/20 bg-white p-6">
          <span className="inline-block rounded-full bg-[#FFF2EA] px-3 py-1 text-[11px] font-semibold text-[#F55905]">
            Setup Required
          </span>
          <h1 className="mt-3 text-[20px] font-semibold tracking-[-0.02em] text-[#1E1E1E]">
            Supabase Setup Required
          </h1>
          <p className="mt-2 text-[13px] leading-relaxed text-[#7A7A7A]">
            Copy <code>.env.example</code> to <code>.env.local</code>, add your
            Supabase keys, and apply the SQL migrations and seed data.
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
      <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center bg-[#F7F7F7] px-5 py-8 text-center text-[#1E1E1E]">
        <div className="shadow-card rounded-[32px] border border-[#EBEBEB] bg-white p-7">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-[#FFF2EA] text-[#F55905]">
            <span className="text-xl font-bold">!</span>
          </div>
          <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-[#1E1E1E]">
            Invalid Table QR Code
          </h1>
          <p className="mt-2 text-[13px] leading-relaxed text-[#7A7A7A]">
            Please ask your waiter for assistance or scan the QR code on your
            table again.
          </p>
          <Link
            href="/scan"
            className="mt-5 inline-flex min-h-11 items-center justify-center rounded-full bg-[#1E1E1E] px-6 text-[13px] font-semibold text-white transition hover:bg-[#2B2B2B]"
          >
            Scan Another Table QR
          </Link>
        </div>
      </main>
    );
  }

  const devWaiterControlsEnabled =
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
        <div className="mx-auto flex min-h-screen w-full max-w-md items-center justify-center bg-[#F7F7F7] text-[13px] font-medium text-[#8C8C8C]">
          Loading table menu...
        </div>
      }
    >
      <GuestTableLoader params={params} />
    </Suspense>
  );
}
