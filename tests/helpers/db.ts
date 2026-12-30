import { vi } from "vitest";
import { prisma } from "@/server/db";

export { prisma };

/**
 * Lines and events go with their order or cart; products come last, because both
 * refer to them. For a handful of rows this is far quicker than TRUNCATE, which
 * creates new files for every table and index.
 */
export async function resetDatabase(): Promise<void> {
  await prisma.order.deleteMany();
  await prisma.cart.deleteMany();
  await prisma.product.deleteMany();
}

/** What node-postgres opens at most, unless it is told otherwise. */
const POOL_SIZE = 10;

/**
 * Opens every connection in the pool. The pool connects lazily, and requests
 * that queue behind each other's handshake never overlap — a race test has to
 * start from here, or it can pass without having raced.
 */
export async function openConnections(): Promise<void> {
  await Promise.all(Array.from({ length: POOL_SIZE }, () => prisma.$executeRaw`SELECT pg_sleep(0.05)`));
}

/** Resolves once this many sessions are waiting for a lock that another one holds. */
export async function waitForBlockedSessions(count: number): Promise<void> {
  await vi.waitUntil(
    async () => {
      const [{ blocked }] = await prisma.$queryRaw<[{ blocked: number }]>`
        SELECT count(*)::int AS blocked
          FROM pg_stat_activity
         WHERE datname = current_database() AND wait_event_type = 'Lock'
      `;
      return blocked === count;
    },
    { timeout: 5_000 },
  );
}

let sequence = 0;

export async function createProduct(
  overrides: Partial<{
    name: string;
    slug: string;
    priceCents: number;
    stock: number;
    active: boolean;
  }> = {},
) {
  sequence += 1;

  return prisma.product.create({
    data: {
      slug: overrides.slug ?? `product-${sequence}`,
      name: overrides.name ?? `Product ${sequence}`,
      description: "Test fixture",
      priceCents: overrides.priceCents ?? 1000,
      stock: overrides.stock ?? 10,
      active: overrides.active ?? true,
    },
  });
}

/** A cart holding the given products, created in the order they are listed. */
export async function createCart(
  lines: Array<{ productId: string; quantity: number }> = [],
): Promise<string> {
  const cart = await prisma.cart.create({ data: {}, select: { id: true } });

  for (const line of lines) {
    await prisma.cartItem.create({
      data: { cartId: cart.id, productId: line.productId, quantity: line.quantity },
    });
  }

  return cart.id;
}
