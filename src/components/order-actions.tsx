"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { OrderStatus } from "@/generated/prisma/client";
import { ALLOWED_TRANSITIONS } from "@/domain/order-status";
import { updateOrderStatus } from "@/lib/client";

const LABELS: Record<string, string> = {
  PAID: "Mark as paid",
  FULFILLED: "Mark as fulfilled",
  CANCELLED: "Cancel order",
};

/**
 * Stands in for the parts of a real shop that are out of scope — a payment
 * provider's webhook and a warehouse — so the order lifecycle can be driven by
 * hand. The buttons offered are exactly the transitions the domain allows.
 */
export function OrderActions({ reference, status }: { reference: string; status: OrderStatus }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const transitions = ALLOWED_TRANSITIONS[status];

  if (transitions.length === 0) {
    return <p className="mt-6 text-sm text-muted">This order is closed; nothing more can change.</p>;
  }

  async function onClick(next: OrderStatus) {
    setIsSaving(true);
    setError(null);

    try {
      await updateOrderStatus(reference, next as "PAID" | "FULFILLED" | "CANCELLED");
      startTransition(() => router.refresh());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update this order");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="mt-6">
      <div className="flex flex-wrap gap-2">
        {transitions.map((next) => (
          <button
            key={next}
            type="button"
            disabled={isSaving || isPending}
            onClick={() => onClick(next)}
            className={
              next === "CANCELLED"
                ? "rounded-lg border border-border px-3 py-2 text-sm font-medium transition-colors hover:border-red-500 hover:text-red-600 disabled:opacity-40 dark:hover:text-red-400"
                : "rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-accent-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
            }
          >
            {LABELS[next] ?? next}
          </button>
        ))}
      </div>

      {error && <p className="mt-3 text-xs text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}
