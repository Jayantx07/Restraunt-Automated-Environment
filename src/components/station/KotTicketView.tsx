import type { KotTicketPayload } from "@/lib/printing/printer-driver";

interface KotTicketViewProps {
  ticket: KotTicketPayload;
  forPrint?: boolean;
}

function formatKotTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

export function KotTicketView({ ticket, forPrint = false }: KotTicketViewProps) {
  return (
    <div
      className={
        forPrint
          ? "mx-auto w-[74mm] bg-white px-2 py-2 font-mono text-black"
          : "rounded-xl border border-stone-200 bg-white p-3.5 font-mono text-stone-900"
      }
    >
      {ticket.isReprint && (
        <div className="mb-2 border-2 border-black py-1 text-center text-base font-black tracking-widest uppercase">
          *** REPRINT ***
        </div>
      )}

      <p className="text-center text-xs font-bold uppercase tracking-wide">
        {ticket.restaurantName} · KOT
      </p>

      <div className="my-2 border-y-2 border-dashed border-black py-2 text-center">
        <p className="text-3xl font-black tracking-tight">
          TABLE {ticket.tableNumber}
        </p>
        <p className="mt-0.5 text-base font-bold uppercase">
          ROUND {ticket.roundNo} · {formatKotTime(ticket.createdAt)}
        </p>
        {ticket.waiterName && (
          <p className="mt-0.5 text-xs font-semibold">
            Waiter: {ticket.waiterName}
          </p>
        )}
      </div>

      <ul className="space-y-2.5 py-1">
        {ticket.items.map((item, idx) => (
          <li
            key={idx}
            className="border-b border-dotted border-stone-400 pb-2 last:border-b-0 last:pb-0"
          >
            <div className="flex items-start gap-2">
              <span className="shrink-0 text-lg font-black leading-tight">
                {item.qty}×
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="inline-block border border-black px-1 text-[10px] font-black leading-tight">
                    {item.veg ? "VEG" : "NON-VEG"}
                  </span>
                  <span className="text-base font-bold leading-snug">
                    {item.name}
                  </span>
                </div>

                {item.variant && (
                  <p className="mt-0.5 text-sm font-bold uppercase">
                    [{item.variant}]
                  </p>
                )}

                {item.addons.length > 0 && (
                  <p className="mt-0.5 text-xs">
                    + {item.addons.join(", ")}
                  </p>
                )}

                {item.quickRequests.length > 0 && (
                  <p className="mt-0.5 text-xs font-semibold">
                    * {item.quickRequests.join(" · ")}
                  </p>
                )}

                {item.notes && (
                  <p className="mt-1 border border-black px-1.5 py-0.5 text-sm font-black uppercase">
                    NOTE: {item.notes}
                  </p>
                )}
              </div>
            </div>
          </li>
        ))}
      </ul>

      <div className="mt-3 border-t-2 border-dashed border-black pt-1.5 text-center text-[11px] font-bold">
        --- KITCHEN COPY (NO PRICES) ---
      </div>
    </div>
  );
}
