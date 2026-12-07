"use client";

import { useSyncExternalStore } from "react";

function subscribeOnline(callback: () => void): () => void {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

function getOnlineSnapshot(): boolean {
  return navigator.onLine;
}

function getServerSnapshot(): boolean {
  return true;
}

export function useOnlineStatus(): boolean {
  return useSyncExternalStore(
    subscribeOnline,
    getOnlineSnapshot,
    getServerSnapshot,
  );
}

interface OfflineBannerProps {
  variant: "guest" | "staff";
}

export function OfflineBanner({ variant }: OfflineBannerProps) {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="sticky top-0 z-50 border-b border-red-300 bg-red-600 px-4 py-2.5 text-center text-xs font-bold text-white shadow-sm"
    >
      {variant === "staff"
        ? "Offline — connection dropped. Take the order on paper and enter it later when reconnected."
        : "You are offline. Please ask your waiter to take your order."}
    </div>
  );
}
