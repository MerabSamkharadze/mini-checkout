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
