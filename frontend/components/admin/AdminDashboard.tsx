"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  BarChart3,
  ChefHat,
  LogOut,
  Percent,
  QrCode,
  Settings,
  Users,
  UtensilsCrossed,
} from "lucide-react";
import { LiveBoardTab } from "@/frontend/components/admin/LiveBoardTab";
import { AppHeader } from "@/frontend/components/ui/AppHeader";
import { IconCircleButton } from "@/frontend/components/ui/IconCircleButton";
import { ToastBanner } from "@/frontend/components/ui/ToastBanner";
import type { AdminDashboardBootstrap } from "@/backend/lib/admin-types";
import { createSupabaseBrowserClient } from "@/frontend/lib/supabase/client";

const TabFallback = () => (
  <div className="shadow-card rounded-[28px] border border-[#EFEFEF] bg-white p-10 text-center text-[13px] text-[#8C8C8C]">
    Loading section...
  </div>
);

const LazyKitchenTab = dynamic(
  () =>
    import("@/frontend/components/admin/KitchenTab").then(
      (mod) => mod.KitchenTab,
    ),
  { loading: TabFallback },
);
const LazyTodayTab = dynamic(
  () =>
    import("@/frontend/components/admin/TodayTab").then((mod) => mod.TodayTab),
  { loading: TabFallback },
);
const LazyMenuTab = dynamic(
  () =>
    import("@/frontend/components/admin/MenuTab").then((mod) => mod.MenuTab),
  { loading: TabFallback },
);
const LazyOffersTab = dynamic(
  () =>
    import("@/frontend/components/admin/OffersTab").then(
      (mod) => mod.OffersTab,
    ),
  { loading: TabFallback },
);
const LazyTablesQrTab = dynamic(
  () =>
    import("@/frontend/components/admin/TablesQrTab").then(
      (mod) => mod.TablesQrTab,
    ),
  { loading: TabFallback },
);
const LazyStaffTab = dynamic(
  () =>
    import("@/frontend/components/admin/StaffTab").then((mod) => mod.StaffTab),
  { loading: TabFallback },
);
const LazySettingsTab = dynamic(
  () =>
    import("@/frontend/components/admin/SettingsTab").then(
      (mod) => mod.SettingsTab,
    ),
  { loading: TabFallback },
);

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

const TABS: Array<{
  id: AdminTabId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "live", label: "Live Board", icon: Activity },
  { id: "kitchen", label: "Kitchen", icon: ChefHat },
  { id: "today", label: "Today", icon: BarChart3 },
  { id: "menu", label: "Menu", icon: UtensilsCrossed },
  { id: "offers", label: "Offers", icon: Percent },
  { id: "tables", label: "Tables & QR", icon: QrCode },
  { id: "staff", label: "Staff", icon: Users },
  { id: "settings", label: "Settings", icon: Settings },
];

export function AdminDashboard({ initialData }: AdminDashboardProps) {
  const router = useRouter();
  const [data, setData] = useState<AdminDashboardBootstrap>(initialData);
  const [activeTab, setActiveTab] = useState<AdminTabId>("live");
  const [toast, setToast] = useState<string | null>(null);
  const inFlightRef = useRef(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((curr) => (curr === msg ? null : curr)), 3500);
  }, []);

  const refreshData = useCallback(
    async (lite = false) => {
      if (typeof navigator !== "undefined" && !navigator.onLine) return;
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      try {
        const res = await fetch(
          lite ? "/api/admin/bootstrap?lite=1" : "/api/admin/bootstrap",
          { cache: "no-store" },
        );
        if (res.status === 401) {
          router.refresh();
          return;
        }
        if (res.ok) {
          const next = (await res.json()) as AdminDashboardBootstrap;
          setData((prev) => ({
            ...next,
            categories:
              next.lite && prev.categories.length > 0
                ? prev.categories
                : next.categories,
            menuItems:
              next.lite && prev.menuItems.length > 0
                ? prev.menuItems
                : next.menuItems,
            addons:
              next.lite && prev.addons.length > 0 ? prev.addons : next.addons,
            offers:
              next.lite && prev.offers.length > 0 && next.offers.length === 0
                ? prev.offers
                : next.offers,
          }));
        }
      } catch {
        // Ignore transient offline / aborted background polling errors
      } finally {
        inFlightRef.current = false;
      }
    },
    [router],
  );

  const refreshFull = useCallback(() => refreshData(false), [refreshData]);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    const channelName = data.realtimeStaffChannel;
    if (!supabase || !channelName) return;

    const channel = supabase
      .channel(channelName)
      .on("broadcast", { event: "sync" }, ({ payload }) => {
        const scope = (payload as { scope?: string } | undefined)?.scope;
        void refreshData(scope !== "menu");
      })
      .subscribe();

    const onFocusOrVisible = () => {
      if (document.visibilityState === "visible") {
        void refreshData(true);
      }
    };
    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);

    return () => {
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
      void supabase.removeChannel(channel);
    };
  }, [data.realtimeStaffChannel, refreshData]);

  useEffect(() => {
    if (activeTab !== "kitchen" && activeTab !== "live") return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") {
        void refreshData(true);
      }
    }, 20_000);
    return () => clearInterval(timer);
  }, [activeTab, refreshData]);

  async function handleLogout() {
    await fetch("/api/admin/logout", { method: "POST" });
    router.refresh();
  }

  return (
    <div className="min-h-screen bg-[#F7F7F7] text-[#1E1E1E]">
      {/* Sticky Glass Header + Dark Pill Dock Navigation (hidden on print) */}
      <header className="sticky top-0 z-30 bg-[#F7F7F7]/90 backdrop-blur-md print:hidden">
        <div className="mx-auto max-w-6xl px-4 pt-4 pb-3 sm:px-6">
          <AppHeader
            title={data.restaurant.name}
            subtitle={`Admin · ${data.admin.name}`}
            avatarUrl={data.restaurant.logo_url}
            avatarFallback={data.restaurant.name}
            rightActions={
              <IconCircleButton
                onClick={() => void handleLogout()}
                aria-label="Sign out"
                title="Sign out"
                variant="light"
                size="sm"
              >
                <LogOut className="h-4 w-4" />
              </IconCircleButton>
            }
          />

          {/* Dark Pill Navigation Bar with Framer Motion Sliding White Capsule */}
          <nav
            aria-label="Admin sections"
            className="no-scrollbar mt-3 flex w-full overflow-x-auto rounded-full bg-[#1E1E1E] p-1.5 shadow-[0_12px_30px_rgba(30,30,30,0.16)]"
          >
            <div className="flex min-w-max items-center gap-1">
              {TABS.map((tab) => {
                const active = activeTab === tab.id;
                const Icon = tab.icon;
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
                        void refreshData(true);
                      }
                    }}
                    className={`relative flex min-h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-[12px] font-semibold transition-colors ${
                      active
                        ? "text-[#1E1E1E]"
                        : "text-white/75 hover:bg-white/[0.08] hover:text-white"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="admin-dock-pill"
                        transition={{
                          type: "spring",
                          stiffness: 460,
                          damping: 34,
                        }}
                        className="absolute inset-0 rounded-full bg-white shadow-xs"
                      />
                    )}
                    <span className="relative z-10 flex items-center gap-1.5">
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span className="whitespace-nowrap">{tab.label}</span>
                      {alertBadge !== null && (
                        <span className="ml-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#F55905] px-1 text-[10px] font-bold text-white">
                          {alertBadge}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-6xl px-4 py-4 pb-20 sm:px-6 print:p-0">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2 }}
          >
            {activeTab === "live" && (
              <LiveBoardTab
                tables={data.tables}
                openAlerts={data.openAlerts}
                auditLogs={data.auditLogs}
              />
            )}

            {activeTab === "kitchen" && (
              <LazyKitchenTab
                kitchenOrders={data.kitchenOrders}
                kitchenBatches={data.kitchenBatches}
                kitchenMode={data.settings.kitchen_mode}
                serviceMode={data.settings.service_mode}
                kitchenQueueEtaEnabled={
                  data.settings.kitchen_queue_eta_enabled
                }
                onRefresh={() => refreshData(true)}
                onToast={showToast}
              />
            )}

            {activeTab === "today" && <LazyTodayTab today={data.today} />}

            {activeTab === "menu" && (
              <LazyMenuTab
                categories={data.categories}
                menuItems={data.menuItems}
                addons={data.addons}
                onRefresh={refreshFull}
                onToast={showToast}
              />
            )}

            {activeTab === "offers" && (
              <LazyOffersTab
                offers={data.offers}
                categories={data.categories}
                menuItems={data.menuItems}
                onRefresh={refreshFull}
                onToast={showToast}
              />
            )}

            {activeTab === "tables" && (
              <LazyTablesQrTab
                restaurantName={data.restaurant.name}
                restaurantSlug={data.restaurant.slug}
                tables={data.tables}
                onRefresh={refreshFull}
                onToast={showToast}
              />
            )}

            {activeTab === "staff" && (
              <LazyStaffTab
                staff={data.staff}
                onRefresh={refreshFull}
                onToast={showToast}
              />
            )}

            {activeTab === "settings" && (
              <LazySettingsTab
                restaurant={data.restaurant}
                settings={data.settings}
                onRefresh={refreshFull}
                onToast={showToast}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      <ToastBanner message={toast} />
    </div>
  );
}
