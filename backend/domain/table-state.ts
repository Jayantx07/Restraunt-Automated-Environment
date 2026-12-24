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

export type ServiceMode = "waiter" | "cafe_direct";

export type OrderRoundStatus =
  | "draft"
  | "pending"
  | "confirmed"
  | "served"
  | "cancelled";

export type GuestOrderStatus = "waiting_for_waiter" | "in_kitchen" | "served" | null;

export type DerivedTableStatus =
  | "none"
  | "waiting_for_waiter"
  | "in_kitchen"
  | "served";

export interface DerivedTableStatusResult {
  status: DerivedTableStatus;
  guestStatus: GuestOrderStatus;
  isBillRequested: boolean;
  isPaid: boolean;
  hasUnservedRounds: boolean;
}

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
    to: "seated",
    allowedActors: ["guest", "waiter", "admin"],
    description: "Pending round cancelled; table returns to seated",
  },
  {
    from: "order_pending",
    to: "in_kitchen",
    allowedActors: ["waiter", "admin"],
    description: "Waiter confirms order at table and creates KOT print job",
  },
  {
    from: "order_pending",
    to: "served",
    allowedActors: ["guest", "waiter", "admin"],
    description: "Pending round cancelled; table returns to served",
  },
  {
    from: "in_kitchen",
    to: "order_pending",
    allowedActors: ["guest", "waiter", "admin"],
    description: "New round submitted while earlier round is in kitchen",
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
    from: "in_kitchen",
    to: "paid",
    allowedActors: ["waiter", "admin"],
    description: "Waiter or cashier marks table paid directly",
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

const CAFE_DIRECT_RULES: readonly TransitionRule[] = [
  {
    from: "empty",
    to: "seated",
    allowedActors: ["guest"],
    description: "Cafe mode auto-seats guest on QR scan",
  },
  {
    from: "scanned",
    to: "seated",
    allowedActors: ["guest"],
    description: "Cafe mode seats scanned guest directly",
  },
  {
    from: "seated",
    to: "in_kitchen",
    allowedActors: ["guest"],
    description: "Cafe mode sends guest order straight to kitchen",
  },
  {
    from: "served",
    to: "in_kitchen",
    allowedActors: ["guest"],
    description: "Cafe mode sends repeat guest round straight to kitchen",
  },
];

export type TransitionResult =
  | { ok: true; nextState: TableState; description: string }
  | { ok: false; reason: string };

export function transitionTableState(
  currentState: TableState,
  targetState: TableState,
  actor: ActorRole,
  options?: { serviceMode?: ServiceMode },
): TransitionResult {
  if (currentState === targetState) {
    return {
      ok: false,
      reason: `Table is already in state '${currentState}'.`,
    };
  }

  const rule =
    (options?.serviceMode === "cafe_direct"
      ? CAFE_DIRECT_RULES.find(
          (r) => r.from === currentState && r.to === targetState,
        )
      : undefined) ??
    TRANSITION_RULES.find(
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
 * Pure honest status derivation from session + rounds.
 * - Any round pending -> waiting_for_waiter
 * - Else any confirmed round not served -> in_kitchen
 * - Else any served round -> served
 * - Else -> none (null for guest)
 * `bill_requested` and `paid` are badges and never replace this status.
 */
export function deriveTableStatus(
  session: { state: TableState } | null | undefined,
  rounds: ReadonlyArray<{ status: OrderRoundStatus }>,
): DerivedTableStatusResult {
  const activeRounds = rounds.filter(
    (r) => r.status !== "draft" && r.status !== "cancelled",
  );
  const hasPending = activeRounds.some((r) => r.status === "pending");
  const hasConfirmed = activeRounds.some((r) => r.status === "confirmed");
  const hasServed = activeRounds.some((r) => r.status === "served");

  let status: DerivedTableStatus = "none";
  let guestStatus: GuestOrderStatus = null;

  if (hasPending) {
    status = "waiting_for_waiter";
    guestStatus = "waiting_for_waiter";
  } else if (hasConfirmed) {
    status = "in_kitchen";
    guestStatus = "in_kitchen";
  } else if (hasServed) {
    status = "served";
    guestStatus = "served";
  }

  return {
    status,
    guestStatus,
    isBillRequested: session?.state === "bill_requested",
    isPaid: session?.state === "paid",
    hasUnservedRounds: hasPending || hasConfirmed,
  };
}

/**
 * Computes the table_sessions.state to restore when a pending round is cancelled.
 */
export function deriveTableStateBeforePending(
  remainingRounds: ReadonlyArray<{ status: OrderRoundStatus }>,
): TableState {
  const active = remainingRounds.filter(
    (r) => r.status !== "draft" && r.status !== "cancelled",
  );
  if (active.some((r) => r.status === "pending")) return "order_pending";
  if (active.some((r) => r.status === "confirmed")) return "in_kitchen";
  if (active.some((r) => r.status === "served")) return "served";
  return "seated";
}

export function canCancelPendingRound(
  roundStatus: OrderRoundStatus,
  actor: ActorRole,
): boolean {
  return (
    roundStatus === "pending" &&
    (actor === "guest" || actor === "waiter" || actor === "admin")
  );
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
  return (
    tableState === "seated" ||
    tableState === "in_kitchen" ||
    tableState === "served"
  );
}

export function canGuestRequestBill(tableState: TableState): boolean {
  return tableState === "in_kitchen" || tableState === "served";
}

/**
 * Stage 7: Games Arcade stays accessible throughout the active seated table session
 * and locks/closes when the session ends (`paid` / `empty`) or before seating (`scanned`).
 */
export function canGuestAccessArcade(tableState: TableState): boolean {
  return (
    tableState === "seated" ||
    tableState === "order_pending" ||
    tableState === "in_kitchen" ||
    tableState === "served" ||
    tableState === "bill_requested"
  );
}

/**
 * Hard Rule 5: A waiter must pick a reason to remove or reduce an item after it was printed.
 */
export function requiresRemovalReason(roundStatus: OrderRoundStatus): boolean {
  return roundStatus === "confirmed" || roundStatus === "served";
}
