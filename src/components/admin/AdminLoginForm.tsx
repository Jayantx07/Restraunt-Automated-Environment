"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

interface AdminLoginFormProps {
  showDemoHint: boolean;
}

export function AdminLoginForm({ showDemoHint }: AdminLoginFormProps) {
  const router = useRouter();
  const [email, setEmail] = useState(
    showDemoHint ? "admin@marigoldjaipur.in" : "",
  );
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? `Login failed (${res.status}).`);
        return;
      }

      router.refresh();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center bg-stone-50 px-5 py-10 text-stone-900">
      <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-xs">
        <span className="inline-block rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900">
          Admin Dashboard
        </span>
        <h1 className="mt-3 text-2xl font-bold tracking-tight">
          Restaurant Manager Login
        </h1>
        <p className="mt-1 text-sm text-stone-600">
          Sign in with your admin email to manage menu, offers, QR codes, staff,
          and live tables.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="admin-email"
              className="block text-xs font-semibold uppercase tracking-wide text-stone-600"
            >
              Admin Email
            </label>
            <input
              id="admin-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@restaurant.in"
              className="mt-1.5 min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3.5 text-sm text-stone-900 focus:border-amber-600 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="admin-password"
              className="block text-xs font-semibold uppercase tracking-wide text-stone-600"
            >
              Password
            </label>
            <input
              id="admin-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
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
            className="min-h-11 w-full rounded-xl bg-amber-700 px-4 text-sm font-bold text-white transition hover:bg-amber-800 disabled:opacity-60"
          >
            {loading ? "Signing in..." : "Sign in to Admin"}
          </button>
        </form>

        {showDemoHint && (
          <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950">
            <p className="font-semibold">Demo Admin Credentials</p>
            <p className="mt-1">
              Email: <code>admin@marigoldjaipur.in</code>
            </p>
            <p>
              Password: <code>marigold123</code>
            </p>
          </div>
        )}
      </div>
    </main>
  );
}
