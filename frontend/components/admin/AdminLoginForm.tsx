"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { motion } from "framer-motion";
import { ChevronLeft, LockKeyhole, Shield } from "lucide-react";
import { IconCircleButton } from "@/frontend/components/ui/IconCircleButton";
import { SplitActionPill } from "@/frontend/components/ui/SplitActionPill";
import { TwoToneHeading } from "@/frontend/components/ui/TwoToneHeading";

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
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center bg-[#F7F7F7] px-4 py-8 text-[#1E1E1E] sm:px-6">
      <div className="mb-4 flex items-center justify-between">
        <Link href="/">
          <IconCircleButton aria-label="Home" variant="light" size="sm">
            <ChevronLeft className="h-5 w-5" />
          </IconCircleButton>
        </Link>

        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#EBEBEB] bg-white px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#F55905]">
          <Shield className="h-3.5 w-3.5" />
          Admin Dashboard
        </span>

        <div className="w-10" />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 360, damping: 28 }}
        className="shadow-card rounded-[34px] border border-[#EFEFEF] bg-white p-6 sm:p-7"
      >
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FFF2EA] text-[#F55905]">
          <LockKeyhole className="h-6 w-6" />
        </div>

        <TwoToneHeading
          as="h1"
          primary="Restaurant"
          secondary="Manager Login"
          size="xl"
        />
        <p className="mt-1.5 text-[13px] leading-relaxed text-[#8C8C8C]">
          Sign in with your admin email to manage menu, offers, QR codes, staff,
          and live tables.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="admin-email"
              className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[#8C8C8C]"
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
              className="mt-1.5 min-h-12 w-full rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-4 text-[14px] text-[#1E1E1E] placeholder:text-[#8C8C8C] focus:border-[#1E1E1E] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="admin-password"
              className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[#8C8C8C]"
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
              className="mt-1.5 min-h-12 w-full rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-4 text-[14px] text-[#1E1E1E] placeholder:text-[#8C8C8C] focus:border-[#1E1E1E] focus:bg-white focus:outline-none"
            />
          </div>

          {error && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-[13px] font-medium text-rose-700">
              {error}
            </div>
          )}

          <div className="pt-1">
            <SplitActionPill
              type="submit"
              disabled={loading}
              label={loading ? "Signing in..." : "Sign in to Admin"}
              rightIcon="chevrons"
            />
          </div>
        </form>

        {showDemoHint && (
          <div className="mt-5 rounded-[22px] border border-[#F55905]/20 bg-[#FFF2EA]/75 p-4 text-[12px] text-[#8A2F07]">
            <p className="font-semibold">Demo Admin Credentials</p>
            <p className="mt-1">
              Email: <code>admin@marigoldjaipur.in</code>
            </p>
            <p>
              Password: <code>marigold123</code>
            </p>
          </div>
        )}
      </motion.div>
    </main>
  );
}
