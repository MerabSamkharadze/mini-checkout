import { Prisma, type OrderStatus } from "@/generated/prisma/client";
import { lockOpenCart } from "./cart-service";
import { prisma, type Tx } from "./db";
import { calculateCartVersion } from "@/domain/cart-version";
import { calculateTotals } from "@/domain/pricing";
import { canTransition, holdsStock } from "@/domain/order-status";
import { generateOrderReference } from "@/domain/reference";
import {
  CartChangedError,
  ConflictError,
  EmptyCartError,
  IdempotencyKeyReusedError,
  InvalidStatusTransitionError,
  NotFoundError,
  OutOfStockError,
  ProductUnavailableError,
} from "./errors";

export interface OrderItemView {
  productId: string;
  productName: string;
  productSlug: string;
  unitPriceCents: number;
  quantity: number;
  lineTotalCents: number;
}

export interface OrderEventView {
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  note: string | null;
  createdAt: string;
}

export interface OrderView {
  id: string;
  reference: string;
  status: OrderStatus;
  email: string;
  currency: string;
  subtotalCents: number;
  shippingCents: number;
  taxCents: number;
  totalCents: number;
  createdAt: string;
  items: OrderItemView[];
  events: OrderEventView[];
}

/** What the client sends to order the cart that its cookie names. */
interface Checkout {
  email: string;
  /** Optional client-supplied key that makes a retried checkout return the first order. */
  idempotencyKey?: string;
  /** The version of the cart that the customer has seen: no other one is ordered. */
  cartVersion?: string;
}

interface PlaceOrderInput extends Checkout {
  cartId: string;
}

/** Row shape returned by the stock reservation statement below. */
interface ReservedProduct {
  id: string;
  name: string;
  slug: string;
  priceCents: number;
  currency: string;
}

/**
 * Turn a cart into an order.
 *
 * Correctness under concurrent checkouts rests on four decisions:
 *
 * 1. **The cart is locked first**, by a checkout and by every change to it, so
 *    an order holds exactly what the cart held, and one cart cannot become two
 *    orders.
 *
 * 2. **Stock is reserved by a conditional UPDATE, not by read-then-write.**
 *    `UPDATE … SET stock = stock - $q WHERE id = $id AND stock >= $q` takes a
 *    row lock; a second transaction wanting the same row blocks on it, and when
 *    the first commits, PostgreSQL re-evaluates the WHERE clause against the
 *    new row version (READ COMMITTED's EvalPlanQual re-check). The loser sees
 *    0 updated rows and is rejected. No `SELECT` can be stale, no retry loop is
 *    needed, and stock can never go negative — a CHECK constraint in the
 *    `invariants` migration makes the database refuse it outright if this code
 *    is ever wrong.
 *
 * 3. **Products are locked in a deterministic order** (sorted by product id), so
 *    two carts holding the same two products block each other instead of
 *    deadlocking.
 *
 * 4. **The price comes back from the same UPDATE's RETURNING clause**, i.e.
 *    from the row this transaction has just locked. The client never sends a
 *    price, and no price read earlier in the request can be used: what is
 *    charged is what the database holds at the moment stock is taken.
 */
export async function placeOrder(input: PlaceOrderInput): Promise<OrderView> {
  const replay = await findReplay(input);
  if (replay) return replay;

  // A reference collision is astronomically unlikely but the column is unique,
  // so a losing insert retries with a new one rather than failing the customer.
  for (let attempt = 0; ; attempt += 1) {
    try {
      const orderId = await prisma.$transaction((tx) => createOrderInTransaction(tx, input));
      return await requireOrderById(orderId);
    } catch (error) {
      // This attempt may have lost to a twin carrying the same key. Whatever it
      // was refused for, its answer is then the order the twin created.
      const winner = await findReplay(input);
      if (winner) return winner;

      if (isUniqueViolation(error, "reference") && attempt < 3) continue;

      throw error;
    }
  }
}

async function createOrderInTransaction(tx: Tx, input: PlaceOrderInput): Promise<string> {
  await lockOpenCart(tx, input.cartId);

  const cartItems = await tx.cartItem.findMany({
    where: { cartId: input.cartId },
    orderBy: { productId: "asc" }, // deterministic lock order — see (3) above
    select: { productId: true, quantity: true },
  });

  if (cartItems.length === 0) throw new EmptyCartError();

  const reserved: Array<ReservedProduct & { quantity: number }> = [];

  for (const item of cartItems) {
    const rows = await tx.$queryRaw<ReservedProduct[]>`
      UPDATE "Product"
         SET "stock" = "stock" - ${item.quantity},
             "updatedAt" = now()
       WHERE "id" = ${item.productId}::uuid
         AND "active" = true
         AND "stock" >= ${item.quantity}
      RETURNING "id", "name", "slug", "priceCents", "currency"
    `;

    if (rows.length === 0) {
      throw await explainFailedReservation(tx, item.productId, item.quantity);
    }

    reserved.push({ ...rows[0], quantity: item.quantity });
  }

  const lines = reserved.map((line) => ({
    productId: line.id,
    unitPriceCents: line.priceCents,
    quantity: line.quantity,
  }));
  const totals = calculateTotals(lines);

  // A new price, or a change made in another tab. Throwing puts the stock back.
  const version = calculateCartVersion(lines, totals.totalCents);
  if (!hasSeen(input, version)) throw new CartChangedError(totals);

  const order = await tx.order.create({
    data: {
      reference: generateOrderReference(),
      email: input.email,
      idempotencyKey: input.idempotencyKey,
      cartId: input.cartId,
      currency: totals.currency,
      subtotalCents: totals.subtotalCents,
      shippingCents: totals.shippingCents,
      taxCents: totals.taxCents,
      totalCents: totals.totalCents,
      items: {
        create: reserved.map((line) => ({
          productId: line.id,
          productName: line.name,
          productSlug: line.slug,
          unitPriceCents: line.priceCents,
          quantity: line.quantity,
          lineTotalCents: line.priceCents * line.quantity,
        })),
      },
      events: {
        create: { fromStatus: null, toStatus: "PENDING", note: "Order placed" },
      },
    },
    select: { id: true },
  });

  // What was in the cart is in the order now.
  await tx.cartItem.deleteMany({ where: { cartId: input.cartId } });

  return order.id;
}

/** Turn "0 rows updated" into the specific reason, for a useful 409. */
async function explainFailedReservation(tx: Tx, productId: string, requested: number) {
  const product = await tx.product.findUnique({
    where: { id: productId },
    select: { id: true, name: true, stock: true, active: true },
  });

  if (!product) return new NotFoundError("Product");
  if (!product.active) return new ProductUnavailableError(product.id, product.name);
  return new OutOfStockError(product.id, product.name, requested, product.stock);
}

/**
 * Move an order to a new status.
 *
 * The status is changed with a compare-and-set (`WHERE status = <expected>`):
 * of two cancellations racing only one takes effect, so stock is never returned
 * twice. Cancelling an order that still holds stock puts every line back.
 *
 * An order that has the status already is returned as it is. Whoever asks for a
 * step again has missed the first answer, as a payment webhook sometimes does.
 */
export async function transitionOrder(
  reference: string,
  to: OrderStatus,
  note?: string,
): Promise<OrderView> {
  const orderId = await prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({
      where: { reference },
      select: { id: true, status: true, items: { select: { productId: true, quantity: true } } },
    });

    if (!order) throw new NotFoundError("Order");
    if (order.status === to) return order.id;
    if (!canTransition(order.status, to)) {
      throw new InvalidStatusTransitionError(order.status, to);
    }

    const changed = await tx.order.updateMany({
      where: { id: order.id, status: order.status },
      data: { status: to },
    });

    if (changed.count === 0) {
      throw new ConflictError(
        "order_changed_concurrently",
        "This order was changed by another request; reload and try again",
      );
    }

    if (to === "CANCELLED" && holdsStock(order.status)) {
      for (const item of [...order.items].sort((a, b) => a.productId.localeCompare(b.productId))) {
        await tx.product.update({
          where: { id: item.productId },
          data: { stock: { increment: item.quantity } },
        });
      }
    }

    await tx.orderEvent.create({
      data: { orderId: order.id, fromStatus: order.status, toStatus: to, note: note ?? null },
    });

    return order.id;
  });

  return requireOrderById(orderId);
}

const ORDER_SELECT = {
  id: true,
  reference: true,
  status: true,
  email: true,
  currency: true,
  subtotalCents: true,
  shippingCents: true,
  taxCents: true,
  totalCents: true,
  createdAt: true,
  items: {
    orderBy: { productName: "asc" },
    select: {
      productId: true,
      productName: true,
      productSlug: true,
      unitPriceCents: true,
      quantity: true,
      lineTotalCents: true,
    },
  },
  events: {
    orderBy: { createdAt: "asc" },
    select: { fromStatus: true, toStatus: true, note: true, createdAt: true },
  },
} satisfies Prisma.OrderSelect;

type OrderRow = Prisma.OrderGetPayload<{ select: typeof ORDER_SELECT }>;

function toOrderView(order: OrderRow): OrderView {
  return {
    ...order,
    createdAt: order.createdAt.toISOString(),
    events: order.events.map((event) => ({ ...event, createdAt: event.createdAt.toISOString() })),
  };
}

export async function findOrderByReference(reference: string): Promise<OrderView | null> {
  const order = await prisma.order.findUnique({ where: { reference }, select: ORDER_SELECT });
  return order ? toOrderView(order) : null;
}

export async function requireOrderByReference(reference: string): Promise<OrderView> {
  const order = await findOrderByReference(reference);
  if (!order) throw new NotFoundError("Order");
  return order;
}

async function requireOrderById(id: string): Promise<OrderView> {
  const order = await prisma.order.findUnique({ where: { id }, select: ORDER_SELECT });
  if (!order) throw new NotFoundError("Order");
  return toOrderView(order);
}

/**
 * The reference of the order a cart was turned into. Null while the cart is still
 * open, and once the order is cancelled: the customer has bought nothing then.
 */
export async function findReferenceByCart(cartId: string): Promise<string | null> {
  const order = await prisma.order.findUnique({
    where: { cartId, status: { not: "CANCELLED" } },
    select: { reference: true },
  });
  return order?.reference ?? null;
}

/**
 * The order an earlier attempt with this key already created, or null.
 *
 * Clients choose their own keys, so a key alone proves nothing. With another
 * email it is refused, never answered with somebody else's order; and so it is
 * with another cart, whose owner would take the old order for the new one.
 */
export async function findReplay(checkout: Checkout): Promise<OrderView | null> {
  const { email, idempotencyKey } = checkout;
  if (!idempotencyKey) return null;

  const order = await prisma.order.findUnique({ where: { idempotencyKey }, select: ORDER_SELECT });
  if (!order) return null;

  const version = calculateCartVersion(order.items, order.totalCents);
  if (order.email !== email || !hasSeen(checkout, version)) throw new IdempotencyKeyReusedError();
  return toOrderView(order);
}

/** Whether the customer has seen this version of the cart. A client need not say. */
function hasSeen({ cartVersion }: Checkout, version: string): boolean {
  return cartVersion === undefined || cartVersion === version;
}

/**
 * True when `error` is a unique-constraint violation that touches `field`.
 *
 * Prisma names the offending constraint differently depending on how the query
 * ran: the classic client lists field names in `meta.target`, while the
 * PostgreSQL driver adapter passes the database's own constraint name through
 * `meta.driverAdapterError`. Both spellings are checked here.
 */
function isUniqueViolation(error: unknown, field: string): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") {
    return false;
  }

  const meta = (error.meta ?? {}) as {
    target?: string[] | string;
    driverAdapterError?: { cause?: { constraint?: { index?: string; fields?: string[] } } };
  };

  const constraint = meta.driverAdapterError?.cause?.constraint;

  const candidates = [
    ...(Array.isArray(meta.target) ? meta.target : [meta.target]),
    constraint?.index,
    ...(constraint?.fields ?? []),
  ];

  const needle = field.toLowerCase();
  return candidates.some((candidate) => candidate?.toLowerCase().includes(needle));
}
