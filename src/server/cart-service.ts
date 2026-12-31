import { prisma, type Tx } from "./db";
import { MAX_LINE_QUANTITY } from "@/domain/cart";
import { calculateCartVersion } from "@/domain/cart-version";
import { calculateTotals, lineTotalCents, type Totals } from "@/domain/pricing";
import {
  CartAlreadyOrderedError,
  NotFoundError,
  OutOfStockError,
  ProductUnavailableError,
  QuantityLimitError,
} from "./errors";

export interface CartLineView {
  productId: string;
  slug: string;
  name: string;
  emoji: string | null;
  unitPriceCents: number;
  quantity: number;
  lineTotalCents: number;
  /**
   * Units that can be bought right now, so the UI can warn before checkout rejects
   * the line. A product withdrawn from sale has none, whatever is on the shelf.
   */
  availableStock: number;
}

/** Without the cart's id: whoever has it holds the cart, so it stays in the httpOnly cookie. */
export interface CartView {
  items: CartLineView[];
  totals: Totals;
  /** Goes back to the server with the checkout, which orders this cart and no other. */
  version: string;
}

/**
 * Resolve the cart for an incoming request.
 *
 * A cart id from a cookie is only honoured while that cart is still open: once
 * a cart has been turned into an order it is finished, and the next add starts a
 * fresh one. That keeps `Order.cartId` unique — a cart becomes an order exactly
 * once — without the client having to know anything about it.
 */
export async function getOrCreateCartId(cartId?: string | null): Promise<string> {
  if (cartId) {
    const open = await prisma.cart.findFirst({
      where: { id: cartId, order: { is: null } },
      select: { id: true },
    });
    if (open) return open.id;
  }

  const created = await prisma.cart.create({ data: {}, select: { id: true } });
  return created.id;
}

/**
 * Hold a cart until the transaction ends, or refuse if it is an order already.
 *
 * A checkout reads the cart, queues for the stock and only then writes the
 * order. A change confirmed in between would be missing from that order; a
 * removed product would even be charged. So the checkout and every change start
 * here: they take turns, and the second sees what the first has done.
 */
export async function lockOpenCart(tx: Tx, cartId: string): Promise<void> {
  await tx.$queryRaw`SELECT 1 FROM "Cart" WHERE "id" = ${cartId}::uuid FOR UPDATE`;

  // Not part of the statement above: that one took its snapshot before it
  // waited, and would miss an order written in the meantime.
  const order = await tx.order.findUnique({ where: { cartId }, select: { id: true } });
  if (order) throw new CartAlreadyOrderedError();
}

/** What the cart holds. A visitor who has not added anything has no cart yet: an empty one, then. */
export async function getCartView(cartId: string | null): Promise<CartView> {
  const items = cartId
    ? await prisma.cartItem.findMany({
        where: { cartId },
        orderBy: { createdAt: "asc" },
        include: { product: true },
      })
    : [];

  const lines: CartLineView[] = items.map((item) => ({
    productId: item.productId,
    slug: item.product.slug,
    name: item.product.name,
    emoji: item.product.emoji,
    unitPriceCents: item.product.priceCents,
    quantity: item.quantity,
    lineTotalCents: lineTotalCents({
      unitPriceCents: item.product.priceCents,
      quantity: item.quantity,
    }),
    availableStock: item.product.active ? item.product.stock : 0,
  }));

  const totals = calculateTotals(lines);
  return { items: lines, totals, version: calculateCartVersion(lines, totals.totalCents) };
}

/**
 * Add to the cart, or raise the quantity if the product is already in it.
 *
 * The stock check here is a courtesy to the customer: it fails fast instead of
 * letting them reach the checkout with an impossible basket. It is NOT what
 * keeps stock correct — only the atomic reservation inside `placeOrder` can do
 * that, because anything checked before a transaction can be stale by the time
 * the order is written.
 *
 * With an idempotency key, an add that is sent again because its answer was lost
 * counts once. The line remembers only the latest key, and that is enough: a
 * customer repeats the add they have just made, not an older one.
 */
export async function addItem(
  cartId: string,
  productId: string,
  quantity: number,
  idempotencyKey?: string,
): Promise<CartView> {
  await prisma.$transaction(async (tx) => {
    await lockOpenCart(tx, cartId);

    if (idempotencyKey) {
      const repeated = await tx.cartItem.findFirst({
        where: { cartId, productId, lastAddKey: idempotencyKey },
        select: { id: true },
      });
      if (repeated) return;
    }

    const product = await tx.product.findUnique({
      where: { id: productId },
      select: { id: true, name: true, stock: true, active: true },
    });

    if (!product) throw new NotFoundError("Product");
    if (!product.active) throw new ProductUnavailableError(product.id, product.name);

    // Checking the result afterwards is safe: throwing rolls the increment back.
    const line = await tx.cartItem.upsert({
      where: { cartId_productId: { cartId, productId } },
      create: { cartId, productId, quantity, lastAddKey: idempotencyKey },
      update: { quantity: { increment: quantity }, lastAddKey: idempotencyKey },
      select: { quantity: true },
    });

    if (line.quantity > MAX_LINE_QUANTITY) throw new QuantityLimitError(MAX_LINE_QUANTITY);
    if (line.quantity > product.stock) {
      throw new OutOfStockError(product.id, product.name, line.quantity, product.stock);
    }
  });

  return getCartView(cartId);
}

/** Set an exact quantity. Quantity 0 removes the line. */
export async function setItemQuantity(
  cartId: string,
  productId: string,
  quantity: number,
): Promise<CartView> {
  if (quantity === 0) return removeItem(cartId, productId);

  await prisma.$transaction(async (tx) => {
    await lockOpenCart(tx, cartId);

    const line = await tx.cartItem.findUnique({
      where: { cartId_productId: { cartId, productId } },
      select: { id: true, product: { select: { id: true, name: true, stock: true, active: true } } },
    });

    if (!line) throw new NotFoundError("Cart item");
    if (!line.product.active) throw new ProductUnavailableError(line.product.id, line.product.name);

    if (quantity > line.product.stock) {
      throw new OutOfStockError(line.product.id, line.product.name, quantity, line.product.stock);
    }

    await tx.cartItem.update({ where: { id: line.id }, data: { quantity } });
  });

  return getCartView(cartId);
}

export async function removeItem(cartId: string, productId: string): Promise<CartView> {
  await prisma.$transaction(async (tx) => {
    await lockOpenCart(tx, cartId);
    await tx.cartItem.deleteMany({ where: { cartId, productId } });
  });

  return getCartView(cartId);
}

/** Total units in the cart — the number on the header badge. */
export async function countCartItems(cartId: string): Promise<number> {
  const result = await prisma.cartItem.aggregate({
    where: { cartId },
    _sum: { quantity: true },
  });

  return result._sum.quantity ?? 0;
}
