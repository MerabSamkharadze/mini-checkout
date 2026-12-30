import { beforeEach, describe, expect, it } from "vitest";
import { createCart, createProduct, openConnections, prisma, resetDatabase } from "../helpers/db";
import { placeOrder, transitionOrder } from "@/server/order-service";
import { OutOfStockError } from "@/server/errors";

/**
 * The checks the assignment's "handle concurrent purchases" bonus is really
 * about. Each case runs real parallel transactions against PostgreSQL; none of
 * them can pass by accident if the reservation is written as read-then-write.
 */

const EMAIL = "buyer@example.com";

beforeEach(async () => {
  await resetDatabase();
  await openConnections();
});

describe("concurrent checkout", () => {
  it("sells the last three units to exactly three of eight simultaneous buyers", async () => {
    const product = await createProduct({ name: "Gooseneck Kettle", stock: 3 });

    const cartIds = await Promise.all(
      Array.from({ length: 8 }, () => createCart().then(async (cartId) => {
        await prisma.cartItem.create({ data: { cartId, productId: product.id, quantity: 1 } });
        return cartId;
      })),
    );

    const results = await Promise.allSettled(
      cartIds.map((cartId) => placeOrder({ cartId, email: EMAIL })),
    );

    const placed = results.filter((result) => result.status === "fulfilled");
    const rejected = results.filter((result) => result.status === "rejected");

    expect(placed).toHaveLength(3);
    expect(rejected).toHaveLength(5);
    for (const result of rejected) {
      expect((result as PromiseRejectedResult).reason).toBeInstanceOf(OutOfStockError);
    }

    expect((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stock).toBe(0);
    expect(await prisma.order.count()).toBe(3);
    expect(await prisma.orderItem.count()).toBe(3);
  });

  it("never lets stock go negative when buyers ask for more than one unit each", async () => {
    const product = await createProduct({ stock: 10 });

    const cartIds = await Promise.all(
      Array.from({ length: 6 }, () =>
        createCart().then(async (cartId) => {
          await prisma.cartItem.create({ data: { cartId, productId: product.id, quantity: 4 } });
          return cartId;
        }),
      ),
    );

    const results = await Promise.allSettled(
      cartIds.map((cartId) => placeOrder({ cartId, email: EMAIL })),
    );

    const placed = results.filter((result) => result.status === "fulfilled").length;
    const remaining = (await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stock;

    expect(placed).toBe(2); // 4 + 4 fit into 10, a third would not
    expect(remaining).toBe(2);
    expect(remaining).toBeGreaterThanOrEqual(0);
  });

  it("does not deadlock when carts hold the same two products in opposite order", async () => {
    const first = await createProduct({ slug: "aaa-first", stock: 50 });
    const second = await createProduct({ slug: "zzz-second", stock: 50 });

    // Half the carts were filled first → second, half the other way round. Rows
    // are reserved in a deterministic order regardless, so these transactions
    // queue behind each other instead of each holding what the other wants.
    const cartIds = await Promise.all(
      Array.from({ length: 12 }, (_, index) =>
        createCart(
          index % 2 === 0
            ? [
                { productId: first.id, quantity: 1 },
                { productId: second.id, quantity: 1 },
              ]
            : [
                { productId: second.id, quantity: 1 },
                { productId: first.id, quantity: 1 },
              ],
        ),
      ),
    );

    const results = await Promise.allSettled(
      cartIds.map((cartId) => placeOrder({ cartId, email: EMAIL })),
    );

    expect(results.filter((result) => result.status === "rejected")).toHaveLength(0);
    expect(await prisma.order.count()).toBe(12);
  });
});

describe("concurrent retries", () => {
  it("gives a double-clicked checkout of the last unit one order, not an order and a refusal", async () => {
    const product = await createProduct({ name: "Travel Press", stock: 1 });
    const cartId = await createCart([{ productId: product.id, quantity: 1 }]);
    const request = { cartId, email: EMAIL, idempotencyKey: "double-click" };

    const [first, second] = await Promise.all([placeOrder(request), placeOrder(request)]);

    expect(second.reference).toBe(first.reference);
    expect(await prisma.order.count()).toBe(1);
  });
});

describe("concurrent status changes", () => {
  it("returns the stock once even if two cancellations arrive together", async () => {
    const product = await createProduct({ stock: 5 });
    const cartId = await createCart([{ productId: product.id, quantity: 2 }]);
    const order = await placeOrder({ cartId, email: EMAIL });

    const results = await Promise.allSettled([
      transitionOrder(order.reference, "CANCELLED"),
      transitionOrder(order.reference, "CANCELLED"),
    ]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stock).toBe(5);
    expect(await prisma.orderEvent.count({ where: { toStatus: "CANCELLED" } })).toBe(1);
  });
});
