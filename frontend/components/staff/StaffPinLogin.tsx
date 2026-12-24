"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { motion } from "framer-motion";
import { ChevronLeft, KeyRound, ShieldCheck } from "lucide-react";
import { IconCircleButton } from "@/frontend/components/ui/IconCircleButton";
import { SplitActionPill } from "@/frontend/components/ui/SplitActionPill";
import { TwoToneHeading } from "@/frontend/components/ui/TwoToneHeading";
import {
  useLocalStorageString,
  writeLocalStorageString,
} from "@/frontend/lib/client-storage";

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
  const [editedSlug, setEditedSlug] = useState<string | null>(null);
  const rememberedSlug = useLocalStorageString(REMEMBERED_SLUG_KEY, "");
  const restaurantSlug =
    editedSlug !== null
      ? editedSlug
      : rememberedSlug.trim() || (showDemoHint ? "marigold-jaipur" : "");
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
      writeLocalStorageString(REMEMBERED_SLUG_KEY, restaurantSlug.trim());
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
      setLoading(false);
    }
  }

  const titleParts = title.trim().split(/\s+/);
  const firstWord = titleParts[0] ?? title;
  const restWords = titleParts.slice(1).join(" ");

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center bg-[#F7F7F7] px-4 py-8 text-[#1E1E1E] sm:px-6">
      <div className="mb-4 flex items-center justify-between">
        <Link href="/">
          <IconCircleButton aria-label="Home" variant="light" size="sm">
            <ChevronLeft className="h-5 w-5" />
          </IconCircleButton>
        </Link>

        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#EBEBEB] bg-white px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#F55905]">
          <ShieldCheck className="h-3.5 w-3.5" />
          Staff PIN Access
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
          <KeyRound className="h-6 w-6" />
        </div>

        <TwoToneHeading
          as="h1"
          primary={firstWord}
          secondary={restWords || undefined}
          size="xl"
        />
        <p className="mt-1.5 text-[13px] leading-relaxed text-[#8C8C8C]">
          {subtitle}
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="staff-slug"
              className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[#8C8C8C]"
            >
              Restaurant Code
            </label>
            <input
              id="staff-slug"
              type="text"
              required
              value={restaurantSlug}
              onChange={(e) => setEditedSlug(e.target.value)}
              placeholder="marigold-jaipur"
              className="mt-1.5 min-h-12 w-full rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-4 text-[14px] font-medium text-[#1E1E1E] placeholder:text-[#8C8C8C] focus:border-[#1E1E1E] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label
                htmlFor="staff-pin"
                className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[#8C8C8C]"
              >
                4-Digit PIN
              </label>
              <div className="flex gap-1.5" aria-hidden="true">
                {[0, 1, 2, 3].map((idx) => (
                  <span
                    key={idx}
                    className={`h-2 w-2 rounded-full transition-colors ${
                      pin.length > idx ? "bg-[#F55905]" : "bg-[#E2E2E2]"
                    }`}
                  />
                ))}
              </div>
            </div>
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
              className="mt-1.5 min-h-12 w-full rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-4 text-center text-lg font-bold tracking-[0.5em] text-[#1E1E1E] placeholder:text-[#BDBDBD] focus:border-[#1E1E1E] focus:bg-white focus:outline-none"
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
              label={loading ? "Signing in..." : "Enter"}
              rightIcon="chevrons"
            />
          </div>
        </form>

        {showDemoHint && (
          <div className="mt-5 rounded-[22px] border border-[#F55905]/20 bg-[#FFF2EA]/75 p-4 text-[12px] text-[#8A2F07]">
            <p className="font-semibold">Demo Waiter PINs (marigold-jaipur)</p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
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
                    setEditedSlug("marigold-jaipur");
                    setPin(w.pin);
                  }}
                  className="cursor-pointer rounded-full border border-[#F55905]/25 bg-white px-3 py-1 font-semibold text-[#1E1E1E] transition hover:border-[#F55905]"
                >
                  {w.name}: {w.pin}
                </button>
              ))}
            </div>
          </div>
        )}
      </motion.div>
    </main>
  );
}
