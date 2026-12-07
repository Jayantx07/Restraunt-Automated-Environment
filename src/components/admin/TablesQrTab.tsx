"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  downloadQrSheetPdf,
  generateQrDataUrl,
} from "@/components/admin/QrSheetUtils";
import type { AdminTableBoardDTO } from "@/lib/admin-types";

interface TablesQrTabProps {
  restaurantName: string;
  restaurantSlug: string;
  tables: AdminTableBoardDTO[];
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}

export function TablesQrTab({
  restaurantName,
  restaurantSlug,
  tables,
  onRefresh,
  onToast,
}: TablesQrTabProps) {
  const [qrImages, setQrImages] = useState<Record<string, string>>({});
  const [tableNumber, setTableNumber] = useState("");
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const baseOrigin = window.location.origin;
    async function buildAll() {
      const next: Record<string, string> = {};
      for (const t of tables) {
        const url = `${baseOrigin}/t/${encodeURIComponent(restaurantSlug)}/${encodeURIComponent(t.qr_token)}`;
        next[t.id] = await generateQrDataUrl(url);
      }
      if (!cancelled) {
        setQrImages(next);
      }
    }
    void buildAll();
    return () => {
      cancelled = true;
    };
  }, [restaurantSlug, tables]);

  async function handleAddTable(e: FormEvent) {
    e.preventDefault();
    const num = Number(tableNumber);
    if (!Number.isInteger(num) || num < 1) {
      onToast("Enter a valid table number.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/admin/tables", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tableNumber: num,
          label: label.trim() || `Table ${num}`,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        onToast(data.error ?? "Could not add table.");
        return;
      }
      setTableNumber("");
      setLabel("");
      onToast(`Table ${num} added with a fresh QR code.`);
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleRegenerateQr(table: AdminTableBoardDTO) {
    if (
      !window.confirm(
        `Regenerate QR for Table ${table.table_number}? The old QR link will stop working immediately.`,
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/tables/${table.id}/regenerate-qr`, {
        method: "POST",
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        onToast(data.error ?? "Could not regenerate QR.");
        return;
      }
      onToast(
        `Table ${table.table_number} QR regenerated. Old QR link is now invalid.`,
      );
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveTable(table: AdminTableBoardDTO) {
    if (
      !window.confirm(
        `Remove Table ${table.table_number}? Its QR code will stop working.`,
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/tables/${table.id}`, {
        method: "DELETE",
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        onToast(data.error ?? "Could not remove table.");
        return;
      }
      onToast(`Table ${table.table_number} removed.`);
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleDownloadPdf() {
    if (tables.length === 0) return;
    setPdfBusy(true);
    try {
      await downloadQrSheetPdf({
        restaurantName,
        restaurantSlug,
        origin: window.location.origin,
        tables,
      });
      onToast("Downloaded printable QR sheet PDF.");
    } finally {
      setPdfBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Actions & Add Table (hidden when printing) */}
      <div className="space-y-4 print:hidden">
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
          <div>
            <h2 className="text-sm font-bold uppercase tracking-wide text-stone-700">
              Printable QR Sheet
            </h2>
            <p className="text-xs text-stone-500">
              All active tables with large table numbers under each QR code.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={pdfBusy || tables.length === 0}
              onClick={() => void handleDownloadPdf()}
              className="min-h-11 rounded-xl bg-amber-700 px-4 text-xs font-bold text-white hover:bg-amber-800 disabled:opacity-60"
            >
              {pdfBusy ? "Generating PDF..." : "Download PDF Sheet"}
            </button>
            <button
              type="button"
              disabled={tables.length === 0}
              onClick={() => window.print()}
              className="min-h-11 rounded-xl border border-stone-300 bg-white px-4 text-xs font-bold text-stone-800 hover:bg-stone-50"
            >
              Print QR Sheet
            </button>
          </div>
        </section>

        <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
          <h2 className="text-sm font-bold uppercase tracking-wide text-stone-700">
            Add Table
          </h2>
          <form
            onSubmit={handleAddTable}
            className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3"
          >
            <input
              type="number"
              min={1}
              max={500}
              required
              value={tableNumber}
              onChange={(e) => setTableNumber(e.target.value)}
              placeholder="Table number (e.g. 7)"
              className="min-h-11 rounded-xl border border-stone-300 px-3 text-sm"
            />
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Label (optional, e.g. Courtyard 7)"
              className="min-h-11 rounded-xl border border-stone-300 px-3 text-sm"
            />
            <button
              type="submit"
              disabled={busy}
              className="min-h-11 rounded-xl bg-stone-900 px-4 text-sm font-bold text-white hover:bg-stone-800 disabled:opacity-60"
            >
              Add Table
            </button>
          </form>
        </section>

        {/* Interactive Table QR Cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {tables.map((table) => {
            const guestPath = `/t/${encodeURIComponent(restaurantSlug)}/${encodeURIComponent(table.qr_token)}`;
            const qrSrc = qrImages[table.id];

            return (
              <div
                key={table.id}
                className="flex flex-col justify-between rounded-2xl border border-stone-200 bg-white p-4 shadow-xs"
              >
                <div className="text-center">
                  {qrSrc ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={qrSrc}
                      alt={`QR code for Table ${table.table_number}`}
                      className="mx-auto h-44 w-44 rounded-xl border border-stone-100"
                    />
                  ) : (
                    <div className="mx-auto flex h-44 w-44 items-center justify-center rounded-xl bg-stone-100 text-xs text-stone-400">
                      Generating QR...
                    </div>
                  )}
                  <p className="mt-2 text-2xl font-black tracking-tight text-stone-900">
                    TABLE {table.table_number}
                  </p>
                  <p className="text-xs text-stone-500">{table.label}</p>
                  <p className="mt-1 truncate text-[11px] text-stone-400">
                    {guestPath}
                  </p>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const url = `${window.location.origin}${guestPath}`;
                      void navigator.clipboard.writeText(url);
                      onToast(`Copied Table ${table.table_number} QR link.`);
                    }}
                    className="min-h-9 rounded-xl border border-stone-300 bg-white px-2 text-xs font-semibold text-stone-800"
                  >
                    Copy Link
                  </button>
                  <a
                    href={guestPath}
                    target="_blank"
                    rel="noreferrer"
                    className="flex min-h-9 items-center justify-center rounded-xl border border-stone-300 bg-white px-2 text-xs font-semibold text-stone-800"
                  >
                    Open Menu ↗
                  </a>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRegenerateQr(table)}
                    className="min-h-9 rounded-xl border border-amber-300 bg-amber-50 px-2 text-xs font-semibold text-amber-900"
                  >
                    Regenerate QR
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRemoveTable(table)}
                    className="min-h-9 rounded-xl border border-red-200 bg-red-50 px-2 text-xs font-semibold text-red-700"
                  >
                    Remove
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Dedicated Print-Only QR Sheet */}
      <div className="hidden print:block">
        <h1 className="mb-4 text-center text-xl font-bold text-stone-900">
          {restaurantName} — Table QR Codes
        </h1>
        <div className="grid grid-cols-2 gap-6">
          {tables.map((table) => (
            <div
              key={table.id}
              className="break-inside-avoid rounded-2xl border-2 border-stone-300 p-5 text-center"
            >
              {qrImages[table.id] && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={qrImages[table.id]}
                  alt={`Table ${table.table_number} QR`}
                  className="mx-auto h-48 w-48"
                />
              )}
              <p className="mt-3 text-4xl font-black tracking-tight text-stone-900">
                TABLE {table.table_number}
              </p>
              <p className="mt-1 text-xs text-stone-600">
                Scan to view menu &amp; order
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
