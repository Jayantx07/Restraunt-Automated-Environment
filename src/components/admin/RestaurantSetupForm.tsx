"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export function RestaurantSetupForm() {
  const router = useRouter();
  const [restaurantName, setRestaurantName] = useState("");
  const [restaurantSlug, setRestaurantSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [city, setCity] = useState("");
  const [adminName, setAdminName] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  function handleNameChange(value: string) {
    setRestaurantName(value);
    if (!slugEdited) {
      setRestaurantSlug(slugify(value));
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch("/api/admin/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          restaurantName,
          restaurantSlug,
          city,
          adminName,
          adminEmail,
          adminPassword,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Setup failed.");
        setLoading(false);
        return;
      }

      router.push("/admin");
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
          Initial Setup
        </span>
        <h1 className="mt-3 text-2xl font-bold tracking-tight">
          Create Your Restaurant
        </h1>
        <p className="mt-1 text-sm text-stone-600">
          Set up your restaurant profile and primary administrator account to
          start managing tables, menu items, and staff.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="setup-restaurant-name"
              className="block text-xs font-semibold uppercase tracking-wide text-stone-600"
            >
              Restaurant Name
            </label>
            <input
              id="setup-restaurant-name"
              type="text"
              required
              value={restaurantName}
              onChange={(e) => handleNameChange(e.target.value)}
              placeholder="e.g. Spice Courtyard"
              className="mt-1.5 min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3.5 text-sm text-stone-900 focus:border-amber-600 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="setup-restaurant-slug"
                className="block text-xs font-semibold uppercase tracking-wide text-stone-600"
              >
                Restaurant Code
              </label>
              <input
                id="setup-restaurant-slug"
                type="text"
                required
                value={restaurantSlug}
                onChange={(e) => {
                  setSlugEdited(true);
                  setRestaurantSlug(e.target.value.toLowerCase());
                }}
                placeholder="spice-courtyard"
                className="mt-1.5 min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3.5 text-sm text-stone-900 focus:border-amber-600 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="setup-city"
                className="block text-xs font-semibold uppercase tracking-wide text-stone-600"
              >
                City
              </label>
              <input
                id="setup-city"
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Jaipur"
                className="mt-1.5 min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3.5 text-sm text-stone-900 focus:border-amber-600 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="setup-admin-name"
              className="block text-xs font-semibold uppercase tracking-wide text-stone-600"
            >
              Admin Full Name
            </label>
            <input
              id="setup-admin-name"
              type="text"
              required
              value={adminName}
              onChange={(e) => setAdminName(e.target.value)}
              placeholder="Owner or Manager Name"
              className="mt-1.5 min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3.5 text-sm text-stone-900 focus:border-amber-600 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="setup-admin-email"
              className="block text-xs font-semibold uppercase tracking-wide text-stone-600"
            >
              Admin Email
            </label>
            <input
              id="setup-admin-email"
              type="email"
              required
              autoComplete="email"
              value={adminEmail}
              onChange={(e) => setAdminEmail(e.target.value)}
              placeholder="admin@yourrestaurant.com"
              className="mt-1.5 min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3.5 text-sm text-stone-900 focus:border-amber-600 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="setup-admin-password"
              className="block text-xs font-semibold uppercase tracking-wide text-stone-600"
            >
              Admin Password (min 8 chars)
            </label>
            <input
              id="setup-admin-password"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={adminPassword}
              onChange={(e) => setAdminPassword(e.target.value)}
              placeholder="Create a strong password"
              className="mt-1.5 min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3.5 text-sm text-stone-900 focus:border-amber-600 focus:outline-none"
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
            className="min-h-11 w-full rounded-xl bg-amber-700 text-sm font-bold text-white transition hover:bg-amber-800 disabled:bg-stone-300"
          >
            {loading ? "Creating restaurant..." : "Create Restaurant & Continue"}
          </button>
        </form>
      </div>
    </main>
  );
}
