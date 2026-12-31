import { beforeEach, describe, expect, it } from "vitest";
import { createCart, createProduct, prisma, resetDatabase } from "../helpers/db";
import { addItem, getCartView, removeItem } from "@/server/cart-service";
import { findReferenceByCart, placeOrder, transitionOrder } from "@/server/order-service";
import {
  EmptyCartError,
  InvalidStatusTransitionError,
  OutOfStockError,
} from "@/server/errors";

const EMAIL = "buyer@example.com";

beforeEach(resetDatabase);

/** What the cart page sends for the cart as it shows it now. */
async function checkoutAsSeen(cartId: string) {
  return { cartId, email: EMAIL, cartVersion: (await getCartView(cartId)).version };
}

describe("placeOrder", () => {
  it("writes the order, its lines and its first event, and empties the cart", async () => {
    const grinder = await createProduct({ name: "Hand Burr Grinder", priceCents: 8900, stock: 4 });
    const dripper = await createProduct({ name: "Ceramic Dripper", priceCents: 2600, stock: 9 });
    const cartId = await createCart([
      { productId: grinder.id, quantity: 1 },
      { productId: dripper.id, quantity: 2 },
    ]);

    const order = await placeOrder({ cartId, email: EMAIL });

    expect(order.status).toBe("PENDING");
    expect(order.reference).toMatch(/^ORD-/);
    expect(order.items).toHaveLength(2);
    expect(order.subtotalCents).toBe(8900 + 2600 * 2);
    expect(order.totalCents).toBe(order.subtotalCents + order.shippingCents + order.taxCents);
    expect(order.events).toEqual([
      expect.objectContaining({ fromStatus: null, toStatus: "PENDING" }),
    ]);

    // Stock is down by what was bought, and the cart is spent.
    expect((await prisma.product.findUniqueOrThrow({ where: { id: grinder.id } })).stock).toBe(3);
    expect((await prisma.product.findUniqueOrThrow({ where: { id: dripper.id } })).stock).toBe(7);
    expect(await prisma.cartItem.count({ where: { cartId } })).toBe(0);
  });

  it("snapshots the product on each line, so a later catalogue edit cannot rewrite the invoice", async () => {
    const product = await createProduct({ name: "Espresso Scale", priceCents: 5400 });
    const cartId = await createCart([{ productId: product.id, quantity: 1 }]);

    const order = await placeOrder({ cartId, email: EMAIL });

    await prisma.product.update({
      where: { id: product.id },
      data: { name: "Espresso Scale v2", priceCents: 7900 },
    });

    const stored = await prisma.orderItem.findFirstOrThrow({ where: { orderId: order.id } });
    expect(stored.productName).toBe("Espresso Scale");
    expect(stored.unitPriceCents).toBe(5400);
  });

  it("charges the price the database holds at checkout, not the one the cart was built with", async () => {
    const product = await createProduct({ priceCents: 1000 });
    const cartId = await createCart([{ productId: product.id, quantity: 2 }]);

    await prisma.product.update({ where: { id: product.id }, data: { priceCents: 1500 } });

    const order = await placeOrder({ cartId, email: EMAIL });

    expect(order.items[0].unitPriceCents).toBe(1500);
    expect(order.subtotalCents).toBe(3000);
  });

  it.each([
    [
      "a new price",
      (cartId: string, productId: string) =>
        prisma.product.update({ where: { id: productId }, data: { priceCents: 1500 } }),
    ],
    [
      "another product for the same money",
      async (cartId: string, productId: string) => {
        await removeItem(cartId, productId);
        await addItem(cartId, (await createProduct({ priceCents: 1000 })).id, 2);
      },
    ],
    [
      "a product that is given away",
      async (cartId: string) => addItem(cartId, (await createProduct({ priceCents: 0 })).id, 1),
    ],
  ])("orders nothing after %s, until the customer has seen it", async (_name, change) => {
    const product = await createProduct({ priceCents: 1000, stock: 5 });
    const cartId = await createCart([{ productId: product.id, quantity: 2 }]);

    const stale = await checkoutAsSeen(cartId);
    await change(cartId, product.id);

    await expect(placeOrder(stale)).rejects.toMatchObject({ status: 409, code: "cart_changed" });
    expect(await prisma.order.count()).toBe(0);
    expect((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stock).toBe(5);

    await placeOrder(await checkoutAsSeen(cartId));
    expect(await prisma.order.count()).toBe(1);
  });

  it("refuses an empty cart", async () => {
    const cartId = await createCart();

    await expect(placeOrder({ cartId, email: EMAIL })).rejects.toBeInstanceOf(EmptyCartError);
    expect(await prisma.order.count()).toBe(0);
  });

  it("refuses when the stock ran out after the item was put in the cart", async () => {
    const product = await createProduct({ name: "Travel Press", stock: 1 });
    const cartId = await createCart([{ productId: product.id, quantity: 1 }]);

    await prisma.product.update({ where: { id: product.id }, data: { stock: 0 } });

    await expect(placeOrder({ cartId, email: EMAIL })).rejects.toBeInstanceOf(OutOfStockError);
    expect(await prisma.order.count()).toBe(0);
  });

  it("refuses a product withdrawn from sale while it sat in the cart, and names it", async () => {
    const withdrawn = await createProduct({ name: "Espresso Scale" });
    const other = await createProduct();
    const cartId = await createCart([
      { productId: withdrawn.id, quantity: 1 },
      { productId: other.id, quantity: 1 },
    ]);

    await prisma.product.update({ where: { id: withdrawn.id }, data: { active: false } });

    await expect(placeOrder({ cartId, email: EMAIL })).rejects.toMatchObject({
      status: 409,
      code: "product_unavailable",
      message: "Espresso Scale is no longer available for sale",
    });
  });

  it("rolls back the stock it had already taken when a later line fails", async () => {
    const available = await createProduct({ slug: "aaa-available", stock: 5 });
    const soldOut = await createProduct({ slug: "zzz-sold-out", stock: 0 });
    const cartId = await createCart([
      { productId: available.id, quantity: 2 },
      { productId: soldOut.id, quantity: 1 },
    ]);

    await expect(placeOrder({ cartId, email: EMAIL })).rejects.toBeInstanceOf(OutOfStockError);

    // Nothing partial survives: no order, and the first product's stock is intact.
    expect(await prisma.order.count()).toBe(0);
    expect((await prisma.product.findUniqueOrThrow({ where: { id: available.id } })).stock).toBe(5);
    expect(await prisma.cartItem.count({ where: { cartId } })).toBe(2);
  });

  it("returns the first order when the same request is sent again", async () => {
    // Listed kettle first by the cart and the order; the checkout takes them by id, press first.
    const press = await createProduct({ name: "Travel Press", stock: 10 });
    const kettle = await createProduct({ name: "Gooseneck Kettle", stock: 10 });
    const cartId = await createCart([
      { productId: kettle.id, quantity: 1 },
      { productId: press.id, quantity: 1 },
    ]);
    const checkout = { ...(await checkoutAsSeen(cartId)), idempotencyKey: "retry-me-please" };

    const first = await placeOrder(checkout);
    const second = await placeOrder(checkout);

    expect(second.reference).toBe(first.reference);
    expect(await prisma.order.count()).toBe(1);
    expect((await prisma.product.findUniqueOrThrow({ where: { id: press.id } })).stock).toBe(9);
  });

  it("creates one order when two requests race with the same idempotency key", async () => {
    const product = await createProduct({ stock: 10 });
    const cartId = await createCart([{ productId: product.id, quantity: 1 }]);

    const results = await Promise.all([
      placeOrder({ cartId, email: EMAIL, idempotencyKey: "double-click" }),
      placeOrder({ cartId, email: EMAIL, idempotencyKey: "double-click" }),
    ]);

    expect(results[0].reference).toBe(results[1].reference);
    expect(await prisma.order.count()).toBe(1);
    expect((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stock).toBe(9);
  });

  it("refuses an idempotency key that already belongs to another customer's order", async () => {
    const product = await createProduct({ stock: 10 });
    const theirs = await createCart([{ productId: product.id, quantity: 1 }]);
    const mine = await createCart([{ productId: product.id, quantity: 1 }]);

    await placeOrder({ cartId: theirs, email: EMAIL, idempotencyKey: "a-guessable-key" });

    await expect(
      placeOrder({ cartId: mine, email: "other@example.com", idempotencyKey: "a-guessable-key" }),
    ).rejects.toMatchObject({ status: 422, code: "idempotency_key_reused" });
    expect(await prisma.order.count()).toBe(1);
  });

  it("refuses an idempotency key that comes back with another cart", async () => {
    const product = await createProduct({ stock: 10 });
    const cartIds = [
      await createCart([{ productId: product.id, quantity: 1 }]),
      await createCart([{ productId: product.id, quantity: 2 }]),
    ];
    const [first, second] = await Promise.all(cartIds.map(checkoutAsSeen));

    await placeOrder({ ...first, idempotencyKey: "a-forgotten-key" });

    await expect(
      placeOrder({ ...second, idempotencyKey: "a-forgotten-key" }),
    ).rejects.toMatchObject({ status: 422, code: "idempotency_key_reused" });
    expect(await prisma.order.count()).toBe(1);
  });

  it("finishes the cart: the next add with the same cookie starts a new one", async () => {
    const product = await createProduct();
    const cartId = await createCart([{ productId: product.id, quantity: 1 }]);

    await placeOrder({ cartId, email: EMAIL });

    const next = await addItem(cartId, product.id, 1);
    expect(next.cartId).not.toBe(cartId);
    expect(next.cart.items).toMatchObject([{ quantity: 1 }]);
  });

  it("can still find the order through its cart, until it is cancelled", async () => {
    const product = await createProduct();
    const cartId = await createCart([{ productId: product.id, quantity: 1 }]);
    expect(await findReferenceByCart(cartId)).toBeNull();

    const order = await placeOrder({ cartId, email: EMAIL });

    expect(await findReferenceByCart(cartId)).toBe(order.reference);

    await transitionOrder(order.reference, "CANCELLED");
    expect(await findReferenceByCart(cartId)).toBeNull();
  });
});

describe("transitionOrder", () => {
  async function placedOrder(stock = 5, quantity = 2) {
    const product = await createProduct({ stock });
    const cartId = await createCart([{ productId: product.id, quantity }]);
    const order = await placeOrder({ cartId, email: EMAIL });
    return { order, product };
  }

  it("walks PENDING → PAID → FULFILLED and records every step", async () => {
    const { order } = await placedOrder();

    await transitionOrder(order.reference, "PAID", "Card charged");
    const fulfilled = await transitionOrder(order.reference, "FULFILLED");

    expect(fulfilled.status).toBe("FULFILLED");
    expect(fulfilled.events.map((event) => event.toStatus)).toEqual([
      "PENDING",
      "PAID",
      "FULFILLED",
    ]);
    expect(fulfilled.events[1].note).toBe("Card charged");
  });

  it("puts the stock back when an order is cancelled", async () => {
    const { order, product } = await placedOrder(5, 2);
    expect((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stock).toBe(3);

    const cancelled = await transitionOrder(order.reference, "CANCELLED", "Customer changed mind");

    expect(cancelled.status).toBe("CANCELLED");
    expect((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stock).toBe(5);
  });

  it("answers a step that is asked for again with the order as it is, however late", async () => {
    const { order } = await placedOrder();

    await transitionOrder(order.reference, "PAID");
    await transitionOrder(order.reference, "PAID");
    await transitionOrder(order.reference, "FULFILLED");
    const repeated = await transitionOrder(order.reference, "PAID");

    expect(repeated.status).toBe("FULFILLED");
    expect(repeated.events.map((event) => event.toStatus)).toEqual([
      "PENDING",
      "PAID",
      "FULFILLED",
    ]);
  });

  it("keeps the stock out when an order is fulfilled", async () => {
    const { order, product } = await placedOrder(5, 2);

    await transitionOrder(order.reference, "PAID");
    await transitionOrder(order.reference, "FULFILLED");

    expect((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stock).toBe(3);
  });

  it("refuses a transition the lifecycle does not allow", async () => {
    const { order } = await placedOrder();

    await expect(transitionOrder(order.reference, "FULFILLED")).rejects.toBeInstanceOf(
      InvalidStatusTransitionError,
    );

    await transitionOrder(order.reference, "CANCELLED");

    await expect(transitionOrder(order.reference, "PAID")).rejects.toBeInstanceOf(
      InvalidStatusTransitionError,
    );
  });
});
