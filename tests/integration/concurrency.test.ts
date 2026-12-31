import { beforeEach, describe, expect, it } from "vitest";
import {
  createCart,
  createProduct,
  openConnections,
  prisma,
  resetDatabase,
  waitForBlockedSessions,
} from "../helpers/db";
import {
  addItem,
  countCartItems,
  removeItem,
  setItemQuantity,
} from "@/server/cart-service";
import { placeOrder, transitionOrder } from "@/server/order-service";
import { OutOfStockError } from "@/server/errors";

/**
 * The checks the assignment's "handle concurrent purchases" bonus is really
 * about. Each case runs real parallel transactions against PostgreSQL, and fails
 * once the lock or the single-statement write it is about is taken away.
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

describe("concurrent cart changes", () => {
  it("counts every one of five simultaneous adds of the same product", async () => {
    const product = await createProduct({ stock: 10 });
    const cartId = await createCart();

    await Promise.all(Array.from({ length: 5 }, () => addItem(cartId, product.id, 1)));

    expect(await countCartItems(cartId)).toBe(5);
  });

  it("does not let simultaneous adds together exceed the stock on hand", async () => {
    const product = await createProduct({ stock: 3 });
    const cartId = await createCart();

    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () => addItem(cartId, product.id, 1)),
    );

    const rejected = results.filter((result) => result.status === "rejected");
    expect(rejected).toHaveLength(2);
    for (const result of rejected) expect(result.reason).toBeInstanceOf(OutOfStockError);
    expect(await countCartItems(cartId)).toBe(3);
  });
});

describe("a cart changed during its own checkout", () => {
  async function changeDuringCheckout<Result>(
    changeCart: (cartId: string, productId: string) => Promise<Result>,
  ) {
    const popular = await createProduct();
    const other = await createProduct();
    const cartId = await createCart([
      { productId: popular.id, quantity: 1 },
      { productId: other.id, quantity: 1 },
    ]);

    // Another buyer is ahead in the queue for the popular product, so the
    // checkout stops halfway: it has read the cart but not written the order.
    const queue = { joined: Promise.withResolvers<void>(), left: Promise.withResolvers<void>() };
    const anotherBuyer = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "Product" WHERE "id" = ${popular.id}::uuid FOR UPDATE`;
      queue.joined.resolve();
      await queue.left.promise;
    });
    await queue.joined.promise;
    const checkout = placeOrder({ cartId, email: EMAIL });
    await waitForBlockedSessions(1);

    // The change has to wait for the checkout. If it does not, it is done here.
    const change = changeCart(cartId, other.id);
    await Promise.race([change, waitForBlockedSessions(2)]);
    queue.left.resolve();
    await anotherBuyer;

    // Whatever becomes of the change, the order holds what the cart held before it.
    expect((await checkout).items.map((item) => item.quantity)).toEqual([1, 1]);
    return { cartId, change };
  }

  it.each([
    ["a new quantity", (cartId: string, productId: string) => setItemQuantity(cartId, productId, 5)],
    ["a removal", (cartId: string, productId: string) => removeItem(cartId, productId)],
  ])("refuses %s that the order can no longer reflect", async (_name, changeCart) => {
    const { change } = await changeDuringCheckout(changeCart);

    await expect(change).rejects.toMatchObject({ status: 409, code: "cart_already_ordered" });
  });

  it("starts the next cart with an add that comes too late for the order", async () => {
    const { cartId, change } = await changeDuringCheckout((cartId, productId) =>
      addItem(cartId, productId, 1),
    );

    const next = await change;
    expect(next.cartId).not.toBe(cartId);
    expect(next.cart.items).toMatchObject([{ quantity: 1 }]);
  });
});

describe("concurrent status changes", () => {
  it("returns the stock once if two cancellations arrive together, and answers both", async () => {
    const product = await createProduct({ stock: 5 });
    const cartId = await createCart([{ productId: product.id, quantity: 2 }]);
    const order = await placeOrder({ cartId, email: EMAIL });

    const answers = await Promise.all([
      transitionOrder(order.reference, "CANCELLED"),
      transitionOrder(order.reference, "CANCELLED"),
    ]);

    expect(answers.map((answer) => answer.status)).toEqual(["CANCELLED", "CANCELLED"]);
    expect((await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).stock).toBe(5);
    expect(await prisma.orderEvent.count({ where: { toStatus: "CANCELLED" } })).toBe(1);
  });
});
