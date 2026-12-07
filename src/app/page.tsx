import Link from "next/link";
import { notFound } from "next/navigation";
import { formatRupeesFromPaise } from "@/domain/money";

export default function HomePage() {
  if (process.env.NODE_ENV !== "development") {
    notFound();
  }
  const sampleTotal = formatRupeesFromPaise(123456700);

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-between bg-stone-50 px-5 py-8 text-stone-900">
      <div className="space-y-6">
        <header className="space-y-2">
          <span className="inline-block rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900">
            Stage 2 · Guest Phone Flow
          </span>
          <h1 className="text-2xl font-bold tracking-tight">Smart Dining OS</h1>
          <p className="text-sm leading-relaxed text-stone-600">
            Mobile-first table QR ordering with waiter table confirmation,
            shared live cart, and counter KOT printing.
          </p>
        </header>

        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4 shadow-xs">
          <h2 className="text-sm font-bold text-amber-950">
            Demo Table QR (Marigold &amp; Mint, Jaipur)
          </h2>
          <p className="mt-1 text-xs text-amber-900">
            Requires Supabase schema + seed applied and keys in{" "}
            <code>.env.local</code>.
          </p>
          <Link
            href="/t/marigold-jaipur/t1-8f3c9a2e7b1d4056a9c8e1f2d3b4a567"
            className="mt-3 flex min-h-11 w-full items-center justify-center rounded-xl bg-amber-700 text-sm font-bold text-white"
          >
            Open Table 1 Guest Flow →
          </Link>
        </section>

        <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
          <h2 className="text-sm font-semibold text-stone-800">Surfaces</h2>
          <ul className="mt-3 space-y-2 text-sm text-stone-600">
            <li className="flex items-center justify-between rounded-xl bg-stone-50 px-3 py-2.5">
              <span>Guest QR Menu</span>
              <code className="text-xs text-stone-500">
                /t/[slug]/[token]
              </code>
            </li>
            <li className="flex items-center justify-between rounded-xl bg-stone-50 px-3 py-2.5">
              <span>Waiter App (PIN)</span>
              <Link
                href="/staff"
                className="text-xs font-semibold text-amber-800 underline"
              >
                /staff →
              </Link>
            </li>
            <li className="flex items-center justify-between rounded-xl bg-stone-50 px-3 py-2.5">
              <span>Admin &amp; Menu</span>
              <Link
                href="/admin"
                className="text-xs font-semibold text-amber-800 underline"
              >
                /admin →
              </Link>
            </li>
            <li className="flex items-center justify-between rounded-xl bg-stone-50 px-3 py-2.5">
              <span>Counter KOT Print</span>
              <Link
                href="/station"
                className="text-xs font-semibold text-amber-800 underline"
              >
                /station →
              </Link>
            </li>
          </ul>
        </section>

        <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-medium uppercase tracking-wide text-stone-500">
            Indian Rupee Grouping Check
          </p>
          <p className="mt-1 text-lg font-bold text-stone-900">{sampleTotal}</p>
        </section>
      </div>

      <footer className="pt-8 text-center text-xs text-stone-500">
        Jaipur-first hospitality workflow · No payment gateway in app
      </footer>
    </main>
  );
}
