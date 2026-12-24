"use client";

import type {
  KotTicketPayload,
  PrinterDriver,
  PrintResult,
} from "@/backend/lib/printing/printer-driver";

/**
 * Browser print dialog driver for USB / network thermal printers
 * paired with 80 mm `@media print` CSS on `/station`.
 */
export class BrowserPrintDriver implements PrinterDriver {
  readonly id = "browser-80mm";
  readonly name = "Browser Print Dialog (80 mm)";

  private onPrepareTicket: (ticket: KotTicketPayload) => void;

  constructor(onPrepareTicket: (ticket: KotTicketPayload) => void) {
    this.onPrepareTicket = onPrepareTicket;
  }

  async printTicket(ticket: KotTicketPayload): Promise<PrintResult> {
    if (typeof window === "undefined" || typeof window.print !== "function") {
      return {
        ok: false,
        error: "Browser print is not available in this environment.",
      };
    }

    try {
      this.onPrepareTicket(ticket);
      // Allow React to render the active 80mm ticket before opening the print dialog
      await new Promise((resolve) => setTimeout(resolve, 80));
      window.print();
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Print dialog failed.",
      };
    }
  }
}
