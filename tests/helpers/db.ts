import { prisma } from "@/server/db";

export { prisma };

/** Order matters only for readability — CASCADE does the work. */
const TABLES = ['"OrderEvent"', '"OrderItem"', '"Order"', '"CartItem"', '"Cart"', '"Product"'];

export async function resetDatabase(): Promise<void> {
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE ${TABLES.join(", ")} RESTART IDENTITY CASCADE`,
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
