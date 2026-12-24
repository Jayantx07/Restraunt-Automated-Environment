"use client";

import QRCode from "qrcode";
import type { AdminTableBoardDTO } from "@/backend/lib/admin-types";

export async function generateQrDataUrl(url: string): Promise<string> {
  return QRCode.toDataURL(url, {
    width: 480,
    margin: 4,
    errorCorrectionLevel: "M",
    color: {
      dark: "#000000",
      light: "#ffffff",
    },
  });
}

export async function downloadQrSheetPdf(params: {
  restaurantName: string;
  restaurantSlug: string;
  origin: string;
  tables: AdminTableBoardDTO[];
}): Promise<void> {
  const { jsPDF } = await import("jspdf");
  const { restaurantName, restaurantSlug, origin, tables } = params;
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const cols = 2;
  const rows = 3;
  const perPage = cols * rows;
  const marginX = 14;
  const marginTop = 22;
  const cellW = (pageWidth - marginX * 2) / cols;
  const cellH = (pageHeight - marginTop - 12) / rows;
  const qrSize = 52;

  for (let i = 0; i < tables.length; i++) {
    if (i > 0 && i % perPage === 0) {
      doc.addPage();
    }

    const indexOnPage = i % perPage;
    if (indexOnPage === 0) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(13);
      doc.setTextColor(28, 25, 23);
      doc.text(`${restaurantName} — Table QR Codes`, marginX, 14);
    }

    const col = indexOnPage % cols;
    const row = Math.floor(indexOnPage / cols);
    const x = marginX + col * cellW;
    const y = marginTop + row * cellH;

    // Card border
    doc.setDrawColor(214, 211, 209);
    doc.setLineWidth(0.4);
    doc.roundedRect(x + 3, y + 2, cellW - 6, cellH - 6, 4, 4);

    const table = tables[i];
    const guestUrl = `${origin}/t/${encodeURIComponent(restaurantSlug)}/${encodeURIComponent(table.qr_token)}`;
    const qrDataUrl = await generateQrDataUrl(guestUrl);

    const qrX = x + (cellW - qrSize) / 2;
    const qrY = y + 7;
    doc.addImage(qrDataUrl, "PNG", qrX, qrY, qrSize, qrSize);

    // Large table number under each QR code
    doc.setFont("helvetica", "bold");
    doc.setFontSize(22);
    doc.setTextColor(28, 25, 23);
    doc.text(`TABLE ${table.table_number}`, x + cellW / 2, qrY + qrSize + 10, {
      align: "center",
    });

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(120, 113, 108);
    doc.text("Scan to view menu & order", x + cellW / 2, qrY + qrSize + 16, {
      align: "center",
    });
  }

  const safeSlug = restaurantSlug.replace(/[^a-z0-9-_]/gi, "-");
  doc.save(`${safeSlug}-table-qr-sheet.pdf`);
}
