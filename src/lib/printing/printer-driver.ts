export interface KotTicketItem {
  name: string;
  nameHi?: string | null;
  qty: number;
  variant: string | null;
  veg: boolean;
  addons: string[];
  quickRequests: string[];
  notes: string | null;
}

export interface KotTicketPayload {
  jobType?: "kot" | "void";
  voidReason?: string | null;
  restaurantName: string;
  tableNumber: number;
  tableLabel: string;
  roundNo: number;
  createdAt: string;
  isReprint: boolean;
  waiterName: string | null;
  items: KotTicketItem[];
}

export interface PrintResult {
  ok: boolean;
  error?: string;
}

/**
 * Abstraction for kitchen ticket printing.
 * Default implementation uses the browser print dialog (80 mm CSS).
 * Future implementations can plug in direct ESC/POS or Bluetooth thermal drivers.
 */
export interface PrinterDriver {
  readonly id: string;
  readonly name: string;
  printTicket(ticket: KotTicketPayload): Promise<PrintResult>;
}
