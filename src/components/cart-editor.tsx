"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { CartView } from "@/server/cart-service";
import { formatMoney } from "@/domain/money";
import { placeOrder, removeFromCart, setCartQuantity } from "@/lib/client";

export function CartEditor({ cart }: { cart: CartView }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [busyProductId, setBusyProductId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [isPlacingOrder, setIsPlacingOrder] = useState(false);

  /**
   * One idempotency key per checkout attempt, kept across retries: a
   * double-click, a dropped connection or an impatient reload all send the same
   * key, and the API answers with the order it already created instead of a
   * second one.
   */
  const idempotencyKey = useRef<string | null>(null);

  function nextIdempotencyKey(): string {
    idempotencyKey.current ??= crypto.randomUUID();
    return idempotencyKey.current;
  }

  async function mutate(productId: string, action: () => Promise<unknown>) {
    setBusyProductId(productId);
    setError(null);

    try {
      await action();
      startTransition(() => router.refresh());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update the cart");
    } finally {
      setBusyProductId(null);
    }
  }

  async function onPlaceOrder(event: React.FormEvent) {
    event.preventDefault();
    setIsPlacingOrder(true);
    setError(null);

    try {
      const { order } = await placeOrder(email, nextIdempotencyKey());

      router.push(`/orders/${order.reference}`);
      // The cart cookie was cleared by that response, but the layout — and with
      // it the header's cart badge — is kept across client navigations, so it
      // has to be invalidated explicitly.
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not place the order");
      setIsPlacingOrder(false);
    }
  }

  if (cart.items.length === 0) {
    return (
      <div className="mt-8 rounded-xl border border-border bg-surface p-8 text-center">
        <p className="text-sm text-muted">Your cart is empty.</p>
        <Link href="/" className="mt-4 inline-block text-sm font-medium text-accent">
          Browse the catalogue →
        </Link>
      </div>
    );
  }

  const busy = busyProductId !== null || isPending || isPlacingOrder;

  return (
    <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_20rem] lg:items-start">
      <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
        {cart.items.map((item) => (
          <li key={item.productId} className="flex items-center gap-4 p-4">
            <span className="text-2xl" aria-hidden>
              {item.emoji}
            </span>

            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{item.name}</p>
              <p className="text-sm text-muted">
                {formatMoney(item.unitPriceCents, cart.totals.currency)} each
                {item.quantity > item.availableStock && (
                  <span className="ml-2 text-amber-600 dark:text-amber-400">
                    only {item.availableStock} left
                  </span>
                )}
              </p>
            </div>

            <div className="flex items-center gap-1">
              <QuantityButton
                label={`Decrease quantity of ${item.name}`}
                disabled={busy || item.quantity <= 1}
                onClick={() =>
                  mutate(item.productId, () => setCartQuantity(item.productId, item.quantity - 1))
                }
              >
                −
              </QuantityButton>

              <span className="w-8 text-center text-sm tabular-nums">{item.quantity}</span>

              <QuantityButton
                label={`Increase quantity of ${item.name}`}
                disabled={busy || item.quantity >= item.availableStock}
                onClick={() =>
                  mutate(item.productId, () => setCartQuantity(item.productId, item.quantity + 1))
                }
              >
                +
              </QuantityButton>
            </div>

            <div className="w-20 text-right text-sm font-medium tabular-nums">
              {formatMoney(item.lineTotalCents, cart.totals.currency)}
            </div>

            <button
              type="button"
              aria-label={`Remove ${item.name}`}
              disabled={busy}
              onClick={() => mutate(item.productId, () => removeFromCart(item.productId))}
              className="text-sm text-muted transition-colors hover:text-red-600 disabled:opacity-40 dark:hover:text-red-400"
            >
              ✕
            </button>
          </li>
        ))}
      </ul>

      <form
        onSubmit={onPlaceOrder}
        className="rounded-xl border border-border bg-surface p-5 text-sm"
      >
        <TotalRow label="Subtotal" cents={cart.totals.subtotalCents} currency={cart.totals.currency} />
        <TotalRow
          label="Shipping"
          cents={cart.totals.shippingCents}
          currency={cart.totals.currency}
          hint={cart.totals.shippingCents === 0 ? "free over $100" : undefined}
        />
        <TotalRow label="VAT (18%)" cents={cart.totals.taxCents} currency={cart.totals.currency} />

        <div className="mt-3 flex items-baseline justify-between border-t border-border pt-3 font-semibold">
          <span>Total</span>
          <span className="tabular-nums">
            {formatMoney(cart.totals.totalCents, cart.totals.currency)}
          </span>
        </div>

        <label htmlFor="email" className="mt-5 block font-medium">
          Email for the receipt
        </label>
        <input
          id="email"
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="you@example.com"
          className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 outline-none focus:border-accent"
        />

        <button
          type="submit"
          disabled={busy}
          className="mt-4 w-full rounded-lg bg-accent px-3 py-2 font-semibold text-accent-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {isPlacingOrder ? "Placing order…" : "Place order"}
        </button>

        {error && <p className="mt-3 text-xs text-red-600 dark:text-red-400">{error}</p>}

        <p className="mt-3 text-xs text-muted">
          Prices are recalculated on the server when the order is written; this panel is only a
          preview.
        </p>
      </form>
    </div>
  );
}

function QuantityButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="h-7 w-7 rounded-md border border-border text-sm leading-none transition-colors hover:border-accent disabled:cursor-not-allowed disabled:opacity-30"
    >
      {children}
    </button>
  );
}

function TotalRow({
  label,
  cents,
  currency,
  hint,
}: {
  label: string;
  cents: number;
  currency: string;
  hint?: string;
}) {
  return (
    <div className="flex items-baseline justify-between py-1">
      <span className="text-muted">
        {label}
        {hint && <span className="ml-1 text-xs">({hint})</span>}
      </span>
      <span className="tabular-nums">{formatMoney(cents, currency)}</span>
    </div>
  );
}
