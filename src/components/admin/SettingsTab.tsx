"use client";

import { useState, type ChangeEvent, type FormEvent } from "react";
import type { AdminDashboardBootstrap } from "@/lib/admin-types";

interface SettingsTabProps {
  restaurant: AdminDashboardBootstrap["restaurant"];
  settings: AdminDashboardBootstrap["settings"];
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}

export function SettingsTab({
  restaurant,
  settings,
  onRefresh,
  onToast,
}: SettingsTabProps) {
  const [restaurantName, setRestaurantName] = useState(restaurant.name);
  const [logoUrl, setLogoUrl] = useState(restaurant.logo_url ?? "");
  const [scanTimeoutMinutes, setScanTimeoutMinutes] = useState(
    String(settings.scan_timeout_minutes),
  );
  const [alertEscalationMinutes, setAlertEscalationMinutes] = useState(
    String(settings.alert_escalation_minutes),
  );
  const [googleReviewUrl, setGoogleReviewUrl] = useState(
    settings.google_review_url,
  );
  const [requireTablePin, setRequireTablePin] = useState(
    settings.require_table_pin,
  );
  const [kitchenMode, setKitchenMode] = useState<
    "screen_only" | "thermal_printer"
  >(settings.kitchen_mode ?? "screen_only");
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  async function handleLogoUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/admin/upload", { method: "POST", body: fd });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        onToast(data.error ?? "Logo upload failed.");
        return;
      }
      setLogoUrl(data.url);
      onToast("Logo uploaded. Tap Save Settings to apply.");
    } finally {
      setUploading(false);
    }
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          restaurantName: restaurantName.trim(),
          logoUrl: logoUrl.trim() ? logoUrl.trim() : null,
          scanTimeoutMinutes: Number(scanTimeoutMinutes),
          alertEscalationMinutes: Number(alertEscalationMinutes),
          googleReviewUrl: googleReviewUrl.trim(),
          requireTablePin,
          kitchenMode,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        onToast(data.error ?? "Could not save settings.");
        return;
      }
      onToast("Settings saved.");
      await onRefresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={handleSave}
      className="space-y-5 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs"
    >
      <h2 className="text-sm font-bold uppercase tracking-wide text-stone-700">
        Restaurant &amp; Timing Settings
      </h2>

      <div>
        <label className="block text-xs font-semibold uppercase tracking-wide text-stone-600">
          Restaurant Name
        </label>
        <input
          type="text"
          required
          value={restaurantName}
          onChange={(e) => setRestaurantName(e.target.value)}
          className="mt-1.5 min-h-11 w-full rounded-xl border border-stone-300 px-3 text-sm"
        />
      </div>

      <div>
        <label className="block text-xs font-semibold uppercase tracking-wide text-stone-600">
          Restaurant Logo
        </label>
        <div className="mt-1.5 flex flex-wrap items-center gap-3">
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={logoUrl}
              alt="Restaurant logo"
              className="h-14 w-14 rounded-xl border border-stone-200 object-cover"
            />
          ) : (
            <div className="flex h-14 w-14 items-center justify-center rounded-xl border border-dashed border-stone-300 bg-stone-50 text-xs text-stone-400">
              No logo
            </div>
          )}
          <div className="flex-1 space-y-2">
            <input
              type="file"
              accept="image/*"
              onChange={handleLogoUpload}
              disabled={uploading}
              className="block w-full text-xs text-stone-600 file:mr-3 file:rounded-xl file:border-0 file:bg-stone-100 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-stone-800"
            />
            <input
              type="text"
              value={logoUrl}
              onChange={(e) => setLogoUrl(e.target.value)}
              placeholder="Or paste logo image URL"
              className="min-h-10 w-full rounded-xl border border-stone-300 px-3 text-xs"
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-stone-600">
            Auto-release scanned tables (minutes)
          </label>
          <input
            type="number"
            min={1}
            max={120}
            required
            value={scanTimeoutMinutes}
            onChange={(e) => setScanTimeoutMinutes(e.target.value)}
            className="mt-1.5 min-h-11 w-full rounded-xl border border-stone-300 px-3 text-sm"
          />
          <p className="mt-1 text-xs text-stone-500">
            Scanned tables with no waiter action return to Empty after this
            time.
          </p>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wide text-stone-600">
            Alert escalation time (minutes)
          </label>
          <input
            type="number"
            min={1}
            max={60}
            required
            value={alertEscalationMinutes}
            onChange={(e) => setAlertEscalationMinutes(e.target.value)}
            className="mt-1.5 min-h-11 w-full rounded-xl border border-stone-300 px-3 text-sm"
          />
          <p className="mt-1 text-xs text-stone-500">
            Unclaimed alerts escalate to manager after this many minutes.
          </p>
        </div>
      </div>

      <div>
        <label className="block text-xs font-semibold uppercase tracking-wide text-stone-600">
          Google Review URL
        </label>
        <input
          type="url"
          value={googleReviewUrl}
          onChange={(e) => setGoogleReviewUrl(e.target.value)}
          placeholder="https://www.google.com/search?q=..."
          className="mt-1.5 min-h-11 w-full rounded-xl border border-stone-300 px-3 text-sm"
        />
      </div>

      <label className="flex items-start gap-3 rounded-2xl border border-stone-200 bg-stone-50 p-3.5 text-sm">
        <input
          type="checkbox"
          checked={requireTablePin}
          onChange={(e) => setRequireTablePin(e.target.checked)}
          className="mt-0.5 h-4 w-4 rounded border-stone-300 accent-amber-700"
        />
        <span>
          <span className="block font-semibold text-stone-900">
            Require 4-digit table PIN before sending order
          </span>
          <span className="block text-xs text-stone-500">
            When enabled, guests must type the 4-digit PIN shown on the
            waiter&apos;s table card before submitting an order.
          </span>
        </span>
      </label>

      <div className="rounded-2xl border border-stone-200 bg-stone-50 p-3.5">
        <label className="block text-xs font-semibold uppercase tracking-wide text-stone-600">
          Kitchen Order Mode
        </label>
        <p className="mt-0.5 text-xs text-stone-500">
          Choose whether confirmed orders go straight to the live Kitchen
          screen or require an 80mm thermal KOT printer.
        </p>
        <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setKitchenMode("screen_only")}
            className={`rounded-xl border px-3 py-2.5 text-left text-xs transition ${
              kitchenMode === "screen_only"
                ? "border-amber-700 bg-amber-50 text-amber-950"
                : "border-stone-200 bg-white text-stone-700 hover:bg-stone-100"
            }`}
          >
            <span className="block font-bold">
              Counter/Kitchen Screen Only (No Printer)
            </span>
            <span className="mt-0.5 block text-[11px] text-stone-500">
              Orders go straight to In Kitchen with no print warnings.
            </span>
          </button>
          <button
            type="button"
            onClick={() => setKitchenMode("thermal_printer")}
            className={`rounded-xl border px-3 py-2.5 text-left text-xs transition ${
              kitchenMode === "thermal_printer"
                ? "border-amber-700 bg-amber-50 text-amber-950"
                : "border-stone-200 bg-white text-stone-700 hover:bg-stone-100"
            }`}
          >
            <span className="block font-bold">
              Thermal Printer (80mm KOT)
            </span>
            <span className="mt-0.5 block text-[11px] text-stone-500">
              Queues KOT print jobs to /station and warns if printer is offline.
            </span>
          </button>
        </div>
      </div>

      <button
        type="submit"
        disabled={saving || uploading}
        className="min-h-11 w-full rounded-xl bg-amber-700 px-4 text-sm font-bold text-white hover:bg-amber-800 disabled:opacity-60 sm:w-auto"
      >
        {saving ? "Saving..." : "Save Settings"}
      </button>
    </form>
  );
}
