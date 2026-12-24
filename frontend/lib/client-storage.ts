"use client";

import { useCallback, useSyncExternalStore } from "react";

const LOCAL_STORAGE_EVENT = "smart-dining-local-storage-change";

function subscribeToLocalStorage(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }
  const handler = () => onStoreChange();
  window.addEventListener("storage", handler);
  window.addEventListener(LOCAL_STORAGE_EVENT, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(LOCAL_STORAGE_EVENT, handler);
  };
}

/**
 * Safely reads a string value from `window.localStorage` with SSR/privacy-mode guards.
 */
export function readLocalStorageString(key: string, fallback = ""): string {
  if (typeof window === "undefined") return fallback;
  try {
    const val = window.localStorage.getItem(key);
    return val ?? fallback;
  } catch {
    return fallback;
  }
}

/**
 * Safely writes a string value to `window.localStorage` and notifies same-tab listeners.
 */
export function writeLocalStorageString(key: string, value: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, value);
    window.dispatchEvent(new Event(LOCAL_STORAGE_EVENT));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

/**
 * Parses a stored JSON array of non-empty strings, falling back to `defaults` if empty/invalid.
 */
export function parseStoredStringArray(
  raw: string,
  defaults: readonly string[],
): string[] {
  if (!raw) return [...defaults];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      const cleaned = parsed.filter(
        (item): item is string =>
          typeof item === "string" && item.trim().length > 0,
      );
      if (cleaned.length > 0) return cleaned;
    }
  } catch {
    // Ignore malformed JSON in storage
  }
  return [...defaults];
}

/**
 * Subscribes to a `localStorage` string without SSR hydration mismatches:
 * both server render and initial client hydration read `fallback`, then React
 * cleanly syncs to the stored browser value immediately after mount.
 */
export function useLocalStorageString(key: string, fallback = ""): string {
  const getSnapshot = useCallback(
    () => readLocalStorageString(key, fallback),
    [key, fallback],
  );
  const getServerSnapshot = useCallback(() => fallback, [fallback]);

  return useSyncExternalStore(
    subscribeToLocalStorage,
    getSnapshot,
    getServerSnapshot,
  );
}
