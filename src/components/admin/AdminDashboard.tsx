"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { KitchenTab } from "@/components/admin/KitchenTab";
import { LiveBoardTab } from "@/components/admin/LiveBoardTab";
import { MenuTab } from "@/components/admin/MenuTab";
import { OffersTab } from "@/components/admin/OffersTab";
import { SettingsTab } from "@/components/admin/SettingsTab";
import { StaffTab } from "@/components/admin/StaffTab";
import { TablesQrTab } from "@/components/admin/TablesQrTab";
import { TodayTab } from "@/components/admin/TodayTab";
import type { AdminDashboardBootstrap } from "@/lib/admin-types";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type AdminTabId =
  | "live"
  | "kitchen"
  | "today"
  | "menu"
  | "offers"
  | "tables"
  | "staff"
  | "settings";

interface AdminDashboardProps {
  initialData: AdminDashboardBootstrap;
}

const TABS: Array<{ id: AdminTabId; label: string }> = [
  { id: "live", label: "Live Board" },
  { id: "kitchen", label: "Kitchen" },
  { id: "today", label: "Today" },
  { id: "menu", label: "Menu" },
  { id: "offers", label: "Offers" },
  { id: "tables", label: "Tables & QR" },
  { id: "staff", label: "Staff" },
  { id: "settings", label: "Settings" },
];

export function AdminDashboard({ initialData }: AdminDashboardProps) {
  const router = useRouter();
  const [data, setData] = useState<AdminDashboardBootstrap>(initialData);
  const [activeTab, setActiveTab] = useState<AdminTabId>("live");
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((curr) => (curr === msg ? null : curr)), 3500);
  }, []);

  const refreshData = useCallback(async () => {
    const res = await fetch("/api/admin/bootstrap", { cache: "no-store" });
    if (res.status === 401) {
      router.refresh();
      return;
    }
    if (res.ok) {
      const next = (await res.json()) as AdminDashboardBootstrap;
      setData(next);
    }
  }, [router]);

  // Realtime subscription for live board, alerts, menu, offers, tables & today metrics
  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;

    const restId = data.restaurant.id;
    const channel = supabase
      .channel(`admin-board-${restId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "table_sessions",
          filter: `restaurant_id=eq.${restId}`,
        },
        () => void refreshData(),
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "staff_alerts",
          filter: `restaurant_id=eq.${restId}`,
        },
        () => void refreshData(),
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "audit_log",
          filter: `restaurant_id=eq.${restId}`,
        },
        () => void refreshData(),
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "order_rounds",
          filter: `restaurant_id=eq.${restId}`,
        },
        () => void refreshData(),
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "order_items",
          filter: `restaurant_id=eq.${restId}`,
        },
        () => void refreshData(),
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "menu_items",
          filter: `restaurant_id=eq.${restId}`,
        },
        () => void refreshData(),
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "offers",
          filter: `restaurant_id=eq.${restId}`,
        },
        () => void refreshData(),
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "ratings",
          filter: `restaurant_id=eq.${restId}`,
        },
        () => void refreshData(),
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [data.restaurant.id, refreshData]);

  // 10s fallback poll while viewing Live Board or Kitchen tab
  useEffect(() => {
    if (activeTab !== "kitchen" && activeTab !== "live") return;
    const timer = setInterval(() => {
      void refreshData();
    }, 10_000);
    return () => clearInterval(timer);
  }, [activeTab, refreshData]);

  async function handleLogout() {
    await fetch("/api/admin/logout", { method: "POST" });
    router.refresh();
  }

  return (
    <div className="min-h-screen bg-stone-50 text-stone-900">
      {/* Sticky Header (hidden on print) */}
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white/95 backdrop-blur-sm print:hidden">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {data.restaurant.logo_url && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={data.restaurant.logo_url}
                alt={data.restaurant.name}
                className="h-9 w-9 shrink-0 rounded-xl border border-stone-200 object-cover"
              />
            )}
            <div className="min-w-0">
              <h1 className="truncate text-base font-bold text-stone-900">
                {data.restaurant.name}
              </h1>
              <p className="truncate text-xs text-stone-500">
                Admin · {data.admin.name}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleLogout()}
            className="min-h-9 shrink-0 rounded-xl border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-700 hover:bg-stone-50"
          >
            Sign out
          </button>
        </div>

        {/* Scrollable Tab Bar */}
        <nav className="mx-auto flex max-w-5xl gap-1.5 overflow-x-auto px-4 pb-2.5">
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            const alertBadge =
              tab.id === "live" && data.openAlerts.length > 0
                ? data.openAlerts.length
                : null;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  if (tab.id === "kitchen" || tab.id === "live") {
                    void refreshData();
                  }
                }}
                className={`min-h-9 shrink-0 rounded-full px-3.5 text-xs font-bold transition ${
                  active
                    ? "bg-amber-700 text-white"
                    : "bg-stone-100 text-stone-700 hover:bg-stone-200"
                }`}
              >
                {tab.label}
                {alertBadge !== null && (
                  <span
                    className={`ml-1.5 inline-block rounded-full px-1.5 py-0.5 text-[10px] ${
                      active
                        ? "bg-white text-amber-800"
                        : "bg-red-600 text-white"
                    }`}
                  >
                    {alertBadge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-5xl px-4 py-5 pb-20 print:p-0">
        {activeTab === "live" && (
          <LiveBoardTab
            tables={data.tables}
            openAlerts={data.openAlerts}
            auditLogs={data.auditLogs}
          />
        )}

        {activeTab === "kitchen" && (
          <KitchenTab
            kitchenOrders={data.kitchenOrders}
            kitchenMode={data.settings.kitchen_mode}
          />
        )}

        {activeTab === "today" && <TodayTab today={data.today} />}

        {activeTab === "menu" && (
          <MenuTab
            categories={data.categories}
            menuItems={data.menuItems}
            addons={data.addons}
            onRefresh={refreshData}
            onToast={showToast}
          />
        )}

        {activeTab === "offers" && (
          <OffersTab
            offers={data.offers}
            categories={data.categories}
            menuItems={data.menuItems}
            onRefresh={refreshData}
            onToast={showToast}
          />
        )}

        {activeTab === "tables" && (
          <TablesQrTab
            restaurantName={data.restaurant.name}
            restaurantSlug={data.restaurant.slug}
            tables={data.tables}
            onRefresh={refreshData}
            onToast={showToast}
          />
        )}

        {activeTab === "staff" && (
          <StaffTab
            staff={data.staff}
            onRefresh={refreshData}
            onToast={showToast}
          />
        )}

        {activeTab === "settings" && (
          <SettingsTab
            restaurant={data.restaurant}
            settings={data.settings}
            onRefresh={refreshData}
            onToast={showToast}
          />
        )}
      </main>

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full bg-stone-900 px-4 py-2.5 text-xs font-semibold text-white shadow-lg print:hidden">
          {toast}
        </div>
      )}
    </div>
  );
}
