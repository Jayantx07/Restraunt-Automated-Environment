"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Download, Printer } from "lucide-react";
import {
  downloadQrSheetPdf,
  generateQrDataUrl,
} from "@/frontend/components/admin/QrSheetUtils";
import type { AdminTableBoardDTO } from "@/backend/lib/admin-types";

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
    <div className="space-y-5">
      <div className="space-y-5 print:hidden">
        <section className="shadow-card flex flex-wrap items-center justify-between gap-3 rounded-[28px] border border-[#EFEFEF] bg-white p-5">
          <div>
            <h2 className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[#8C8C8C]">
              Printable QR Sheet
            </h2>
            <p className="mt-0.5 text-[12px] text-[#5A5A5A]">
              All active tables with large table numbers under each QR code.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={pdfBusy || tables.length === 0}
              onClick={() => void handleDownloadPdf()}
              className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-[#1E1E1E] px-5 text-[12px] font-semibold text-white transition hover:bg-[#F55905] disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{pdfBusy ? "Generating PDF..." : "Download PDF Sheet"}</span>
            </button>
            <button
              type="button"
              disabled={tables.length === 0}
              onClick={() => window.print()}
              className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-[#EBEBEB] bg-[#F7F7F7] px-5 text-[12px] font-semibold text-[#1E1E1E]"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print QR Sheet</span>
            </button>
          </div>
        </section>

        <section className="shadow-card rounded-[28px] border border-[#EFEFEF] bg-white p-5">
          <h2 className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[#8C8C8C]">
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
              className="min-h-11 rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-3.5 text-[13px]"
            />
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Label (optional, e.g. Courtyard 7)"
              className="min-h-11 rounded-2xl border border-[#EBEBEB] bg-[#F7F7F7] px-3.5 text-[13px]"
            />
            <button
              type="submit"
              disabled={busy}
              className="min-h-11 cursor-pointer rounded-full bg-[#1E1E1E] px-4 text-[13px] font-semibold text-white transition hover:bg-[#F55905] disabled:opacity-60"
            >
              Add Table
            </button>
          </form>
        </section>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {tables.map((table) => {
            const guestPath = `/t/${encodeURIComponent(restaurantSlug)}/${encodeURIComponent(table.qr_token)}`;
            const qrSrc = qrImages[table.id];

            return (
              <div
                key={table.id}
                className="shadow-card flex flex-col justify-between rounded-[28px] border border-[#EFEFEF] bg-white p-5"
              >
                <div className="text-center">
                  {qrSrc ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={qrSrc}
                      alt={`QR code for Table ${table.table_number}`}
                      className="mx-auto h-44 w-44 rounded-2xl border border-[#EBEBEB] p-1"
                    />
                  ) : (
                    <div className="mx-auto flex h-44 w-44 items-center justify-center rounded-2xl bg-[#F7F7F7] text-xs text-[#8C8C8C]">
                      Generating QR...
                    </div>
                  )}
                  <p className="mt-3 text-[22px] font-bold tracking-[-0.02em] text-[#1E1E1E]">
                    TABLE {table.table_number}
                  </p>
                  <p className="text-[12px] text-[#8C8C8C]">{table.label}</p>
                  <p className="mt-1 truncate text-[11px] text-[#BDBDBD]">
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
                    className="min-h-9 cursor-pointer rounded-full border border-[#EBEBEB] bg-[#F7F7F7] px-2 text-[11px] font-semibold text-[#1E1E1E]"
                  >
                    Copy Link
                  </button>
                  <a
                    href={guestPath}
                    target="_blank"
                    rel="noreferrer"
                    className="flex min-h-9 items-center justify-center rounded-full border border-[#EBEBEB] bg-[#F7F7F7] px-2 text-[11px] font-semibold text-[#1E1E1E]"
                  >
                    Open Menu ↗
                  </a>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRegenerateQr(table)}
                    className="min-h-9 cursor-pointer rounded-full border border-[#F55905]/25 bg-[#FFF2EA] px-2 text-[11px] font-semibold text-[#8A2F07]"
                  >
                    Regenerate QR
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRemoveTable(table)}
                    className="min-h-9 cursor-pointer rounded-full border border-rose-200 bg-rose-50 px-2 text-[11px] font-semibold text-rose-700"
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
        <h1 className="mb-4 text-center text-xl font-bold text-[#1E1E1E]">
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
