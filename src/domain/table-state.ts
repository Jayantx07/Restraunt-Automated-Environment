/**
 * Pure table state machine.
 * UI and API must call this module; they never mutate table state directly.
 */

export const TABLE_STATES = [
  "empty",
  "scanned",
  "seated",
  "order_pending",
  "in_kitchen",
  "served",
  "bill_requested",
  "paid",
] as const;

export type TableState = (typeof TABLE_STATES)[number];

export type ActorRole = "guest" | "waiter" | "admin" | "system";

export type OrderRoundStatus = "draft" | "pending" | "confirmed" | "served";

export type GuestOrderStatus = "waiting_for_waiter" | "in_kitchen" | "served" | null;

interface TransitionRule {
  from: TableState;
  to: TableState;
  allowedActors: readonly ActorRole[];
  description: string;
}

const TRANSITION_RULES: readonly TransitionRule[] = [
  {
    from: "empty",
    to: "scanned",
    allowedActors: ["guest"],
    description: "Guest scans table QR code",
  },
  {
    from: "empty",
    to: "seated",
    allowedActors: ["waiter", "admin"],
    description: "Waiter seats walk-in guests directly",
  },
  {
    from: "scanned",
    to: "empty",
    allowedActors: ["system", "waiter", "admin"],
    description: "Scan expired or dismissed by staff",
  },
  {
    from: "scanned",
    to: "seated",
    allowedActors: ["waiter", "admin"],
    description: "Waiter confirms seat at table",
  },
  {
    from: "seated",
    to: "order_pending",
    allowedActors: ["guest", "waiter", "admin"],
    description: "First order round submitted, awaiting waiter confirmation",
  },
  {
    from: "seated",
    to: "in_kitchen",
    allowedActors: ["waiter", "admin"],
    description: "Waiter takes and confirms order directly to kitchen",
  },
  {
    from: "seated",
    to: "empty",
    allowedActors: ["waiter", "admin"],
    description: "Guests left before ordering; table cleared",
  },
  {
    from: "order_pending",
    to: "in_kitchen",
    allowedActors: ["waiter", "admin"],
    description: "Waiter confirms order at table and creates KOT print job",
  },
  {
    from: "in_kitchen",
    to: "served",
    allowedActors: ["waiter", "admin"],
    description: "Waiter marks food served",
  },
  {
    from: "in_kitchen",
    to: "bill_requested",
    allowedActors: ["guest", "waiter", "admin"],
    description: "Guest requests bill while kitchen finishes",
  },
  {
    from: "served",
    to: "order_pending",
    allowedActors: ["guest"],
    description: "Guest submits another round",
  },
  {
    from: "served",
    to: "in_kitchen",
    allowedActors: ["waiter", "admin"],
    description: "Waiter adds and confirms another round directly",
  },
  {
    from: "served",
    to: "bill_requested",
    allowedActors: ["guest", "waiter", "admin"],
    description: "Guest or waiter requests bill",
  },
  {
    from: "served",
    to: "paid",
    allowedActors: ["waiter", "admin"],
    description: "Waiter or cashier marks paid at counter directly",
  },
  {
    from: "bill_requested",
    to: "paid",
    allowedActors: ["waiter", "admin"],
    description: "Waiter or cashier marks table paid after counter payment",
  },
  {
    from: "paid",
    to: "empty",
    allowedActors: ["waiter", "admin"],
    description: "Clear table and close session",
  },
];

export type TransitionResult =
  | { ok: true; nextState: TableState; description: string }
  | { ok: false; reason: string };

export function transitionTableState(
  currentState: TableState,
  targetState: TableState,
  actor: ActorRole,
): TransitionResult {
  if (currentState === targetState) {
    return {
      ok: false,
      reason: `Table is already in state '${currentState}'.`,
    };
  }

  const rule = TRANSITION_RULES.find(
    (r) => r.from === currentState && r.to === targetState,
  );

  if (!rule) {
    return {
      ok: false,
      reason: `Transition from '${currentState}' to '${targetState}' is not allowed.`,
    };
  }

  if (!rule.allowedActors.includes(actor)) {
    return {
      ok: false,
      reason: `Actor '${actor}' cannot transition table from '${currentState}' to '${targetState}'.`,
    };
  }

  return {
    ok: true,
    nextState: rule.to,
    description: rule.description,
  };
}

export function getAllowedNextStates(
  currentState: TableState,
  actor: ActorRole,
): TableState[] {
  return TRANSITION_RULES.filter(
    (r) => r.from === currentState && r.allowedActors.includes(actor),
  ).map((r) => r.to);
}

/**
 * Hard Rule 2: Guest status is only Waiting for waiter -> In kitchen -> Served.
 * No timers, no ETAs, no countdowns.
 */
export function getGuestOrderStatus(tableState: TableState): GuestOrderStatus {
  switch (tableState) {
    case "order_pending":
      return "waiting_for_waiter";
    case "in_kitchen":
      return "in_kitchen";
    case "served":
    case "bill_requested":
    case "paid":
      return "served";
    case "empty":
    case "scanned":
    case "seated":
      return null;
  }
}

export function canGuestBrowseMenu(tableState: TableState): boolean {
  return tableState !== "empty";
}

export function canGuestEditCart(tableState: TableState): boolean {
  return (
    tableState === "seated" ||
    tableState === "order_pending" ||
    tableState === "in_kitchen" ||
    tableState === "served"
  );
}

export function canGuestSubmitOrder(tableState: TableState): boolean {
  return tableState === "seated" || tableState === "served";
}

export function canGuestRequestBill(tableState: TableState): boolean {
  return tableState === "in_kitchen" || tableState === "served";
}

/**
 * Hard Rule 5: A waiter must pick a reason to remove or reduce an item after it was printed.
 */
export function requiresRemovalReason(roundStatus: OrderRoundStatus): boolean {
  return roundStatus === "confirmed" || roundStatus === "served";
}
