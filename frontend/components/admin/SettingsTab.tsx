"use client";

import { useState, type ChangeEvent, type FormEvent } from "react";
import type { AdminDashboardBootstrap } from "@/backend/lib/admin-types";
import { SplitActionPill } from "@/frontend/components/ui/SplitActionPill";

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
  const [serviceMode, setServiceMode] = useState<"waiter" | "cafe_direct">(
    settings.service_mode ?? "waiter",
  );
  const [kitchenQueueEtaEnabled, setKitchenQueueEtaEnabled] = useState(
    Boolean(settings.kitchen_queue_eta_enabled ?? false),
  );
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
          serviceMode,
          kitchenQueueEtaEnabled,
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
      className="shadow-card space-y-5 rounded-[30px] border border-[#EFEFEF] bg-white p-5 sm:p-6"
    >
      <h2 className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[#8C8C8C]">
        Restaurant &amp; Timing Settings
      </h2>

      <div>
        <label className="block text-[11px] font-semibold uppercase tracking-[0.05em] text-[#8C8C8C]">
          Restaurant Name
        </label>
        <input
          type="text"
          required
          value={restaurantName}
          onChange={(e) => setRestaurantName(e.target.value)}
          className="mt-1.5 min-h-11 w-full rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-3.5 text-[14px]"
        />
      </div>

      <div>
        <label className="block text-[11px] font-semibold uppercase tracking-[0.05em] text-[#8C8C8C]">
          Restaurant Logo
        </label>
        <div className="mt-1.5 flex flex-wrap items-center gap-3">
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={logoUrl}
              alt="Restaurant logo"
              className="h-14 w-14 rounded-2xl border border-[#EBEBEB] object-cover"
            />
          ) : (
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-dashed border-[#D8D8D8] bg-[#F7F7F7] text-xs text-[#8C8C8C]">
              No logo
            </div>
          )}
          <div className="flex-1 space-y-2">
            <input
              type="file"
              accept="image/*"
              onChange={handleLogoUpload}
              disabled={uploading}
              className="block w-full text-xs text-[#5A5A5A] file:mr-3 file:rounded-full file:border-0 file:bg-[#F3F3F3] file:px-3.5 file:py-2 file:text-xs file:font-semibold file:text-[#1E1E1E]"
            />
            <input
              type="text"
              value={logoUrl}
              onChange={(e) => setLogoUrl(e.target.value)}
              placeholder="Or paste logo image URL"
              className="min-h-10 w-full rounded-xl border border-[#EBEBEB] bg-[#F7F7F7] px-3 text-xs"
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="block text-[11px] font-semibold uppercase tracking-[0.05em] text-[#8C8C8C]">
            Auto-release scanned tables (minutes)
          </label>
          <input
            type="number"
            min={1}
            max={120}
            required
            value={scanTimeoutMinutes}
            onChange={(e) => setScanTimeoutMinutes(e.target.value)}
            className="mt-1.5 min-h-11 w-full rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-3.5 text-[14px]"
          />
          <p className="mt-1 text-[11px] text-[#8C8C8C]">
            Scanned tables with no waiter action return to Empty after this
            time.
          </p>
        </div>

        <div>
          <label className="block text-[11px] font-semibold uppercase tracking-[0.05em] text-[#8C8C8C]">
            Alert escalation time (minutes)
          </label>
          <input
            type="number"
            min={1}
            max={60}
            required
            value={alertEscalationMinutes}
            onChange={(e) => setAlertEscalationMinutes(e.target.value)}
            className="mt-1.5 min-h-11 w-full rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-3.5 text-[14px]"
          />
          <p className="mt-1 text-[11px] text-[#8C8C8C]">
            Unclaimed alerts escalate to manager after this many minutes.
          </p>
        </div>
      </div>

      <div>
        <label className="block text-[11px] font-semibold uppercase tracking-[0.05em] text-[#8C8C8C]">
          Google Review URL
        </label>
        <input
          type="url"
          value={googleReviewUrl}
          onChange={(e) => setGoogleReviewUrl(e.target.value)}
          placeholder="https://www.google.com/search?q=..."
          className="mt-1.5 min-h-11 w-full rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-3.5 text-[14px]"
        />
      </div>

      <label className="flex items-start gap-3 rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] p-4 text-[13px]">
        <input
          type="checkbox"
          checked={requireTablePin}
          onChange={(e) => setRequireTablePin(e.target.checked)}
          className="mt-0.5 h-4 w-4 rounded accent-[#F55905]"
        />
        <span>
          <span className="block font-semibold text-[#1E1E1E]">
            Require 4-digit table PIN before sending order
          </span>
          <span className="block text-[12px] text-[#8C8C8C]">
            When enabled, guests must type the 4-digit PIN shown on the
            waiter&apos;s table card before submitting an order.
          </span>
        </span>
      </label>

      <div className="rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] p-4">
        <label className="block text-[11px] font-semibold uppercase tracking-[0.05em] text-[#8C8C8C]">
          Service Flow Mode (Waiter vs Cafe)
        </label>
        <p className="mt-0.5 text-[12px] text-[#8C8C8C]">
          Switch to Cafe / Self-Service mode when you have no waiters — QR scans
          auto-seat guests and orders go straight to Kitchen &amp; Admin.
        </p>
        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setServiceMode("waiter")}
            className={`cursor-pointer rounded-2xl border px-4 py-3 text-left text-[12px] transition ${
              serviceMode === "waiter"
                ? "border-[#F55905] bg-[#FFF2EA] text-[#1E1E1E]"
                : "border-[#EBEBEB] bg-white text-[#5A5A5A] hover:bg-[#FAFAFA]"
            }`}
          >
            <span className="block font-bold">
              Waiter Service (Traditional)
            </span>
            <span className="mt-0.5 block text-[11px] text-[#8C8C8C]">
              Waiter confirms seating and approves orders before kitchen.
            </span>
          </button>
          <button
            type="button"
            onClick={() => setServiceMode("cafe_direct")}
            className={`cursor-pointer rounded-2xl border px-4 py-3 text-left text-[12px] transition ${
              serviceMode === "cafe_direct"
                ? "border-[#F55905] bg-[#FFF2EA] text-[#1E1E1E]"
                : "border-[#EBEBEB] bg-white text-[#5A5A5A] hover:bg-[#FAFAFA]"
            }`}
          >
            <span className="block font-bold">
              Cafe / Self-Service (No Waiter)
            </span>
            <span className="mt-0.5 block text-[11px] text-[#8C8C8C]">
              Guest confirms order and it goes straight to the Kitchen Screen.
            </span>
          </button>
        </div>
      </div>

      <label className="flex items-start gap-3 rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] p-4 text-[13px]">
        <input
          type="checkbox"
          checked={kitchenQueueEtaEnabled}
          onChange={(e) => setKitchenQueueEtaEnabled(e.target.checked)}
          className="mt-0.5 h-4 w-4 rounded accent-[#F55905]"
        />
        <span>
          <span className="block font-semibold text-[#1E1E1E]">
            Enable Kitchen Queue &amp; Estimated Prep Time on Guest Screen
          </span>
          <span className="block text-[12px] text-[#8C8C8C]">
            Calculates live queue wait time from each dish&apos;s prep duration
            (identical dishes in the queue are batched together and counted
            once). When off, no timers or estimates are shown to guests.
          </span>
        </span>
      </label>

      <div className="rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] p-4">
        <label className="block text-[11px] font-semibold uppercase tracking-[0.05em] text-[#8C8C8C]">
          Kitchen Order Mode
        </label>
        <p className="mt-0.5 text-[12px] text-[#8C8C8C]">
          Choose whether confirmed orders go straight to the live Kitchen
          screen or require an 80mm thermal KOT printer.
        </p>
        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setKitchenMode("screen_only")}
            className={`cursor-pointer rounded-2xl border px-4 py-3 text-left text-[12px] transition ${
              kitchenMode === "screen_only"
                ? "border-[#F55905] bg-[#FFF2EA] text-[#1E1E1E]"
                : "border-[#EBEBEB] bg-white text-[#5A5A5A] hover:bg-[#FAFAFA]"
            }`}
          >
            <span className="block font-bold">
              Counter/Kitchen Screen Only (No Printer)
            </span>
            <span className="mt-0.5 block text-[11px] text-[#8C8C8C]">
              Orders go straight to In Kitchen with no print warnings.
            </span>
          </button>
          <button
            type="button"
            onClick={() => setKitchenMode("thermal_printer")}
            className={`cursor-pointer rounded-2xl border px-4 py-3 text-left text-[12px] transition ${
              kitchenMode === "thermal_printer"
                ? "border-[#F55905] bg-[#FFF2EA] text-[#1E1E1E]"
                : "border-[#EBEBEB] bg-white text-[#5A5A5A] hover:bg-[#FAFAFA]"
            }`}
          >
            <span className="block font-bold">
              Thermal Printer (80mm KOT)
            </span>
            <span className="mt-0.5 block text-[11px] text-[#8C8C8C]">
              Queues KOT print jobs to /station and warns if printer is offline.
            </span>
          </button>
        </div>
      </div>

      <div className="max-w-xs">
        <SplitActionPill
          type="submit"
          disabled={saving || uploading}
          label={saving ? "Saving..." : "Save Settings"}
          rightIcon="chevrons"
        />
      </div>
    </form>
  );
}
