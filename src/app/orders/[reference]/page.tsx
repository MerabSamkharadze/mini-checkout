import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { findOrderByReference } from "@/server/order-service";
import { formatMoney } from "@/domain/money";
import { LocalTime } from "@/components/local-time";
import { OrderActions } from "@/components/order-actions";
import { PageShell } from "@/components/page-shell";
import type { OrderStatus } from "@/generated/prisma/client";

export const metadata: Metadata = { title: "Order — Mini Checkout" };

export default async function OrderPage({ params }: { params: Promise<{ reference: string }> }) {
  const { reference } = await params;
  const order = await findOrderByReference(reference);

  if (!order) notFound();

  return (
    <PageShell>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Order {order.reference}</h1>
          <p className="mt-1 text-sm wrap-anywhere text-muted">
            Placed <LocalTime value={order.createdAt} /> · receipt to {order.email}
          </p>
        </div>
        <StatusBadge status={order.status} />
      </div>

      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div>
          <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
            {order.items.map((item) => (
              <li key={item.productId} className="flex items-center gap-4 p-4">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{item.productName}</p>
                  <p className="text-sm text-muted">
                    {item.quantity} × {formatMoney(item.unitPriceCents, order.currency)}
                  </p>
                </div>
                <span className="text-sm font-medium tabular-nums">
                  {formatMoney(item.lineTotalCents, order.currency)}
                </span>
              </li>
            ))}
          </ul>

          <OrderActions reference={order.reference} status={order.status} />

          <h2 className="mt-10 text-sm font-semibold uppercase tracking-wide text-muted">
            History
          </h2>
          <ol className="mt-3 space-y-2 text-sm">
            {order.events.map((event) => (
              <li key={`${event.toStatus}-${event.createdAt}`} className="flex gap-3">
                <span className="shrink-0 tabular-nums text-muted">
                  <LocalTime value={event.createdAt} />
                </span>
                <span className="wrap-anywhere">
                  {event.fromStatus ? `${event.fromStatus} → ${event.toStatus}` : event.toStatus}
                  {event.note && <span className="text-muted"> · {event.note}</span>}
                </span>
              </li>
            ))}
          </ol>
        </div>

        <div className="rounded-xl border border-border bg-surface p-5 text-sm">
          <Row label="Subtotal" cents={order.subtotalCents} currency={order.currency} />
          <Row label="Shipping" cents={order.shippingCents} currency={order.currency} />
          <Row label="VAT" cents={order.taxCents} currency={order.currency} />
          <div className="mt-3 flex items-baseline justify-between border-t border-border pt-3 font-semibold">
            <span>Total</span>
            <span className="tabular-nums">{formatMoney(order.totalCents, order.currency)}</span>
          </div>

          <p className="mt-4 text-xs text-muted">
            Line prices are the ones in force when the order was written; later catalogue changes do
            not touch this invoice.
          </p>

          <Link href="/" className="mt-4 inline-block text-sm font-medium text-accent">
            Back to the catalogue →
          </Link>
        </div>
      </div>
    </PageShell>
  );
}

function Row({ label, cents, currency }: { label: string; cents: number; currency: string }) {
  return (
    <div className="flex items-baseline justify-between py-1">
      <span className="text-muted">{label}</span>
      <span className="tabular-nums">{formatMoney(cents, currency)}</span>
    </div>
  );
}

const STATUS_STYLES: Record<OrderStatus, string> = {
  PENDING: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  PAID: "bg-blue-100 text-blue-800 dark:bg-blue-500/15 dark:text-blue-300",
  FULFILLED: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300",
  CANCELLED: "bg-stone-200 text-stone-700 dark:bg-stone-500/20 dark:text-stone-300",
};

function StatusBadge({ status }: { status: OrderStatus }) {
  return (
    <span className={`rounded-full px-3 py-1 text-xs font-semibold ${STATUS_STYLES[status]}`}>
      {status}
    </span>
  );
}
