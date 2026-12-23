import { OrderStatus } from "@/generated/prisma/client";

/**
 * Order lifecycle.
 *
 *   PENDING ──pay──▶ PAID ──fulfil──▶ FULFILLED
 *      │               │
 *      └──cancel───────┴──▶ CANCELLED
 *
 * Terminal states accept no further transitions. Keeping the graph as data
 * (rather than as `if` statements spread over the service layer) means the
 * rule is stated once and can be asserted in tests.
 */
export const ALLOWED_TRANSITIONS: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = {
  PENDING: ["PAID", "CANCELLED"],
  PAID: ["FULFILLED", "CANCELLED"],
  FULFILLED: [],
  CANCELLED: [],
};

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

/** Statuses whose stock is still reserved, and therefore released on cancellation. */
export function holdsStock(status: OrderStatus): boolean {
  return status === "PENDING" || status === "PAID" || status === "FULFILLED";
}
