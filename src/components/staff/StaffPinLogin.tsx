"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

const REMEMBERED_SLUG_KEY = "smart_dining_staff_restaurant_slug";

interface StaffPinLoginProps {
  title: string;
  subtitle: string;
  showDemoHint: boolean;
}

export function StaffPinLogin({
  title,
  subtitle,
  showDemoHint,
}: StaffPinLoginProps) {
  const router = useRouter();
  const [restaurantSlug, setRestaurantSlug] = useState(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = window.localStorage.getItem(REMEMBERED_SLUG_KEY);
        if (saved && saved.trim().length > 0) {
          return saved.trim();
        }
      } catch {
        // Ignore storage errors
      }
    }
    return showDemoHint ? "marigold-jaipur" : "";
  });
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch("/api/staff/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          restaurantSlug: restaurantSlug.trim(),
          pin: pin.trim(),
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Login failed.");
        setLoading(false);
        return;
      }
      try {
        window.localStorage.setItem(
          REMEMBERED_SLUG_KEY,
          restaurantSlug.trim(),
        );
      } catch {
        // Ignore storage errors
      }
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center bg-stone-50 px-5 py-10 text-stone-900">
      <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-xs">
        <span className="inline-block rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900">
          Staff PIN Access
        </span>
        <h1 className="mt-3 text-2xl font-bold tracking-tight">{title}</h1>
        <p className="mt-1 text-sm text-stone-600">{subtitle}</p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="staff-slug"
              className="block text-xs font-semibold uppercase tracking-wide text-stone-600"
            >
              Restaurant Code
            </label>
            <input
              id="staff-slug"
              type="text"
              required
              value={restaurantSlug}
              onChange={(e) => setRestaurantSlug(e.target.value)}
              placeholder="marigold-jaipur"
              className="mt-1.5 min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3.5 text-sm text-stone-900 focus:border-amber-600 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="staff-pin"
              className="block text-xs font-semibold uppercase tracking-wide text-stone-600"
            >
              4-Digit PIN
            </label>
            <input
              id="staff-pin"
              type="password"
              inputMode="numeric"
              pattern="\d{4}"
              maxLength={4}
              required
              value={pin}
              onChange={(e) =>
                setPin(e.target.value.replace(/\D/g, "").slice(0, 4))
              }
              placeholder="••••"
              className="mt-1.5 min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3.5 text-center text-lg font-bold tracking-[0.5em] text-stone-900 focus:border-amber-600 focus:outline-none"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="min-h-11 w-full rounded-xl bg-amber-700 px-4 text-sm font-bold text-white transition hover:bg-amber-800 disabled:opacity-60"
          >
            {loading ? "Signing in..." : "Enter"}
          </button>
        </form>

        {showDemoHint && (
          <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950">
            <p className="font-semibold">Demo Waiter PINs (marigold-jaipur)</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {[
                { name: "Aarav", pin: "1111" },
                { name: "Priya", pin: "2222" },
                { name: "Vikram", pin: "3333" },
                { name: "Neha", pin: "4444" },
              ].map((w) => (
                <button
                  key={w.pin}
                  type="button"
                  onClick={() => {
                    setRestaurantSlug("marigold-jaipur");
                    setPin(w.pin);
                  }}
                  className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 font-semibold text-amber-950"
                >
                  {w.name}: {w.pin}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
