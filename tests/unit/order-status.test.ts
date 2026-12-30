import { describe, expect, it } from "vitest";
import { ALLOWED_TRANSITIONS, canTransition, holdsStock } from "@/domain/order-status";

describe("order status graph", () => {
  it("lets a pending order be paid or cancelled", () => {
    expect(canTransition("PENDING", "PAID")).toBe(true);
    expect(canTransition("PENDING", "CANCELLED")).toBe(true);
  });

  it("does not let an order skip payment", () => {
    expect(canTransition("PENDING", "FULFILLED")).toBe(false);
  });

  it("treats fulfilled and cancelled as terminal", () => {
    expect(ALLOWED_TRANSITIONS.FULFILLED).toHaveLength(0);
    expect(ALLOWED_TRANSITIONS.CANCELLED).toHaveLength(0);
  });

  it("never allows a status to transition to itself", () => {
    for (const status of Object.keys(ALLOWED_TRANSITIONS) as Array<
      keyof typeof ALLOWED_TRANSITIONS
    >) {
      expect(canTransition(status, status)).toBe(false);
    }
  });

  it("knows which statuses still hold stock: a fulfilled order has left the shelf", () => {
    expect(holdsStock("PENDING")).toBe(true);
    expect(holdsStock("PAID")).toBe(true);
    expect(holdsStock("FULFILLED")).toBe(false);
    expect(holdsStock("CANCELLED")).toBe(false);
  });
});
