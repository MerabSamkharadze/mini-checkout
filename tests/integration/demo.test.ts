import { beforeEach, describe, expect, it } from "vitest";
import { createCart, openConnections, prisma, resetDatabase, waitForBlockedSessions } from "../helpers/db";
import { CATALOGUE } from "@/domain/catalogue";
import { expireOrders } from "@/server/demo-service";
import { placeOrder, transitionOrder } from "@/server/order-service";

const EMAIL = "buyer@example.com";
const HOUR_MS = 60 * 60 * 1000;

beforeEach(async () => {
  await resetDatabase();
  await prisma.product.createMany({ data: CATALOGUE });
});

const product = (slug: string) => prisma.product.findUniqueOrThrow({ where: { slug } });

async function order(slug: string, quantity = 1): Promise<string> {
  const { id: productId } = await product(slug);
  const { reference } = await placeOrder({
    cartId: await createCart([{ productId, quantity }]),
    email: EMAIL,
  });
  return reference;
}

/** Moves an order into the past, so that its time is up. */
const age = (reference: string) =>
  prisma.order.update({
    where: { reference },
    data: { createdAt: new Date(Date.now() - 2 * HOUR_MS) },
  });

describe("expireOrders", () => {
  it("forgets an order after an hour and puts its units back on the shelf", async () => {
    await age(await order("travel-press"));

    await expireOrders();

    expect(await prisma.order.count()).toBe(0);
    expect(await prisma.orderItem.count()).toBe(0);
    expect(await prisma.orderEvent.count()).toBe(0);
    expect((await product("travel-press")).stock).toBe(1);
  });

  it("leaves a younger order alone, and what it holds off the shelf", async () => {
    await age(await order("gooseneck-kettle", 3));
    const recent = await order("gooseneck-kettle", 2);

    await expireOrders();

    expect(await prisma.order.findMany({ select: { reference: true } })).toEqual([
      { reference: recent },
    ]);
    expect((await product("gooseneck-kettle")).stock).toBe(3); // five exist, two are ordered
  });

  it("counts fulfilled units as gone and cancelled ones as returned", async () => {
    const fulfilled = await order("gooseneck-kettle", 1);
    await transitionOrder(fulfilled, "PAID");
    await transitionOrder(fulfilled, "FULFILLED");
    await transitionOrder(await order("gooseneck-kettle", 2), "CANCELLED");

    await expireOrders();
    expect((await product("gooseneck-kettle")).stock).toBe(4);

    await age(fulfilled);
    await expireOrders();
    expect((await product("gooseneck-kettle")).stock).toBe(5);
  });

  it("corrects a shelf that was filled while an order still held the last unit", async () => {
    await order("travel-press");
    await prisma.product.update({ where: { slug: "travel-press" }, data: { stock: 1 } });

    await expireOrders();

    expect((await product("travel-press")).stock).toBe(0);
  });

  it("waits for a checkout that is halfway, and counts its order", async () => {
    await openConnections();
    const { id: productId } = await product("travel-press");
    const { id: otherId } = await product("ceramic-dripper");
    const cartId = await createCart([
      { productId, quantity: 1 },
      { productId: otherId, quantity: 1 },
    ]);

    // Somebody holds the second product this checkout reserves, so it stops with
    // the first one taken and its order not yet written.
    const [, second] = [productId, otherId].sort();
    const queue = { joined: Promise.withResolvers<void>(), left: Promise.withResolvers<void>() };
    const anotherBuyer = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "Product" WHERE "id" = ${second}::uuid FOR UPDATE`;
      queue.joined.resolve();
      await queue.left.promise;
    });
    await queue.joined.promise;
    const checkout = placeOrder({ cartId, email: EMAIL });
    await waitForBlockedSessions(1);

    const expiry = expireOrders();
    await Promise.race([expiry, waitForBlockedSessions(2)]);
    queue.left.resolve();
    await Promise.all([anotherBuyer, checkout, expiry]);

    expect((await product("travel-press")).stock).toBe(0);
    expect((await product("ceramic-dripper")).stock).toBe(39);
  });
});
