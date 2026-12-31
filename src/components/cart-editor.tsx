"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { CartLineView, CartView } from "@/server/cart-service";
import { MAX_LINE_QUANTITY } from "@/domain/cart";
import { DEMO_COPY } from "@/domain/demo";
import { formatMoney } from "@/domain/money";
import { PRICING_COPY } from "@/domain/pricing";
import { placeOrder, removeFromCart, setCartQuantity, type Checkout } from "@/lib/client";
import { ErrorMessage } from "./error-message";
import { useMutation } from "./use-mutation";

export function CartEditor({ cart, demo }: { cart: CartView; demo: boolean }) {
  const router = useRouter();
  const mutation = useMutation();
  const [email, setEmail] = useState(demo ? "guest@example.com" : "");
  const [isPlacingOrder, setIsPlacingOrder] = useState(false);

  const busy = mutation.busy || isPlacingOrder;
  const { currency } = cart.totals;

  /**
   * One idempotency key per checkout. Sending the same request again — a
   * double-click, a dropped connection — repeats the key, and the API answers with
   * the order it already created. Another email or another cart makes a different
   * request, with a key of its own. A reload forgets the key and does not need it:
   * the cart page then finds the order through the cart.
   */
  const lastCheckout = useRef<Checkout | null>(null);

  function currentCheckout(): Checkout {
    const last = lastCheckout.current;
    if (last?.email === email && last.cartVersion === cart.version) return last;

    const checkout = { email, cartVersion: cart.version, idempotencyKey: crypto.randomUUID() };
    lastCheckout.current = checkout;
    return checkout;
  }

  async function onPlaceOrder(event: React.FormEvent) {
    event.preventDefault();
    setIsPlacingOrder(true);

    const placed = await mutation.run(async () => {
      const { order } = await placeOrder(currentCheckout());
      router.push(`/orders/${order.reference}`);
    });

    // Once placed, the button stays busy until the order page replaces this one.
    if (!placed) setIsPlacingOrder(false);
  }

  return (
    <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
      <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
        {cart.items.map((item) => (
          <CartLine
            key={item.productId}
            item={item}
            currency={currency}
            busy={busy}
            onSetQuantity={(quantity) =>
              mutation.run(() => setCartQuantity(item.productId, quantity))
            }
            onRemove={() => mutation.run(() => removeFromCart(item.productId))}
          />
        ))}
      </ul>

      <form
        onSubmit={onPlaceOrder}
        className="rounded-xl border border-border bg-surface p-5 text-sm"
      >
        <TotalRow label="Subtotal" cents={cart.totals.subtotalCents} currency={currency} />
        <TotalRow
          label="Shipping"
          cents={cart.totals.shippingCents}
          currency={currency}
          hint={cart.totals.shippingCents === 0 ? PRICING_COPY.freeShipping : undefined}
        />
        <TotalRow label={PRICING_COPY.vat} cents={cart.totals.taxCents} currency={currency} />

        <div className="mt-3 flex items-baseline justify-between border-t border-border pt-3 font-semibold">
          <span>Total</span>
          <span className="tabular-nums">{formatMoney(cart.totals.totalCents, currency)}</span>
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

        {demo && (
          <p className="mt-2 text-xs text-muted">
            This is a demo: nothing is charged, shipped or emailed, and a made-up email will do.
            Anyone with the link to an order can open it; orders are deleted{" "}
            {DEMO_COPY.orderLifetime}.
          </p>
        )}

        <button
          type="submit"
          disabled={busy}
          className="mt-4 w-full rounded-lg bg-accent px-3 py-2 font-semibold text-accent-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {isPlacingOrder ? "Placing order…" : "Place order"}
        </button>

        <ErrorMessage message={mutation.error} />

        <p className="mt-3 text-xs text-muted">
          The server checks the cart again when you order. If anything in it has changed, nothing is
          ordered until you have seen it.
        </p>
      </form>
    </div>
  );
}

function CartLine({
  item,
  currency,
  busy,
  onSetQuantity,
  onRemove,
}: {
  item: CartLineView;
  currency: string;
  busy: boolean;
  onSetQuantity: (quantity: number) => void;
  onRemove: () => void;
}) {
  // When stock has fallen below what the cart holds, one less can still be more
  // than exists: step straight down to what is left.
  const fewer = Math.min(item.quantity - 1, item.availableStock);
  const most = Math.min(item.availableStock, MAX_LINE_QUANTITY);

  // One row where it fits; on a phone the quantity and the total move to a second.
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-3 p-4 sm:flex">
      <span className="text-2xl" aria-hidden>
        {item.emoji}
      </span>

      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{item.name}</p>
        <p className="text-sm text-muted">
          {formatMoney(item.unitPriceCents, currency)} each
          {item.quantity > item.availableStock && (
            <span className="ml-2 text-amber-700 dark:text-amber-400">
              {item.availableStock === 0 ? "none left" : `only ${item.availableStock} left`}
            </span>
          )}
        </p>
      </div>

      <div className="col-start-2 row-start-2 flex items-center gap-1">
        <QuantityButton
          label={`Decrease quantity of ${item.name}`}
          disabled={busy || fewer < 1}
          onClick={() => onSetQuantity(fewer)}
        >
          −
        </QuantityButton>

        <span className="w-8 text-center text-sm tabular-nums">{item.quantity}</span>

        <QuantityButton
          label={`Increase quantity of ${item.name}`}
          disabled={busy || item.quantity >= most}
          onClick={() => onSetQuantity(item.quantity + 1)}
        >
          +
        </QuantityButton>
      </div>

      <div className="col-start-3 row-start-2 w-20 text-right text-sm font-medium tabular-nums">
        {formatMoney(item.lineTotalCents, currency)}
      </div>

      <button
        type="button"
        aria-label={`Remove ${item.name}`}
        disabled={busy}
        onClick={onRemove}
        className="col-start-3 row-start-1 justify-self-end text-sm text-muted transition-colors hover:text-red-600 disabled:opacity-40 dark:hover:text-red-400"
      >
        ✕
      </button>
    </li>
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
