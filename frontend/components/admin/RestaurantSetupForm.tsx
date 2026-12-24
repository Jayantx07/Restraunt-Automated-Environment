"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { motion } from "framer-motion";
import { ChevronLeft, Sparkles } from "lucide-react";
import { IconCircleButton } from "@/frontend/components/ui/IconCircleButton";
import { SplitActionPill } from "@/frontend/components/ui/SplitActionPill";
import { TwoToneHeading } from "@/frontend/components/ui/TwoToneHeading";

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
    <main className="mx-auto flex min-h-screen w-full max-w-lg flex-col justify-center bg-[#F7F7F7] px-4 py-8 text-[#1E1E1E] sm:px-6">
      <div className="mb-4 flex items-center justify-between">
        <Link href="/">
          <IconCircleButton aria-label="Home" variant="light" size="sm">
            <ChevronLeft className="h-5 w-5" />
          </IconCircleButton>
        </Link>

        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#EBEBEB] bg-white px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#F55905]">
          <Sparkles className="h-3.5 w-3.5" />
          Initial Setup
        </span>

        <div className="w-10" />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 360, damping: 28 }}
        className="shadow-card rounded-[34px] border border-[#EFEFEF] bg-white p-6 sm:p-7"
      >
        <TwoToneHeading
          as="h1"
          primary="Create Your"
          secondary="Restaurant"
          size="xl"
        />
        <p className="mt-1.5 text-[13px] leading-relaxed text-[#8C8C8C]">
          Set up your restaurant profile and primary administrator account to
          start managing tables, menu items, and staff.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="setup-restaurant-name"
              className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[#8C8C8C]"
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
              className="mt-1.5 min-h-12 w-full rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-4 text-[14px] text-[#1E1E1E] focus:border-[#1E1E1E] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="setup-restaurant-slug"
                className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[#8C8C8C]"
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
                className="mt-1.5 min-h-12 w-full rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-4 text-[14px] text-[#1E1E1E] focus:border-[#1E1E1E] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="setup-city"
                className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[#8C8C8C]"
              >
                City
              </label>
              <input
                id="setup-city"
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Jaipur"
                className="mt-1.5 min-h-12 w-full rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-4 text-[14px] text-[#1E1E1E] focus:border-[#1E1E1E] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="setup-admin-name"
              className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[#8C8C8C]"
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
              className="mt-1.5 min-h-12 w-full rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-4 text-[14px] text-[#1E1E1E] focus:border-[#1E1E1E] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="setup-admin-email"
              className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[#8C8C8C]"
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
              className="mt-1.5 min-h-12 w-full rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-4 text-[14px] text-[#1E1E1E] focus:border-[#1E1E1E] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="setup-admin-password"
              className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-[#8C8C8C]"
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
              className="mt-1.5 min-h-12 w-full rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-4 text-[14px] text-[#1E1E1E] focus:border-[#1E1E1E] focus:bg-white focus:outline-none"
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
              label={
                loading ? "Creating restaurant..." : "Create Restaurant & Continue"
              }
              rightIcon="chevrons"
            />
          </div>
        </form>
      </motion.div>
    </main>
  );
}
