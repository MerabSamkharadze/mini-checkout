import { prisma } from "./db";
import { CATALOGUE } from "@/domain/catalogue";
import { DEMO_ORDER_LIFETIME_HOURS } from "@/domain/demo";

/** Set on the public demo only: its pages say what it is, and its orders expire. */
export const isDemo = process.env.DEMO === "true";

/**
 * Deletes the orders whose time is up, then puts the stock right: what the shop
 * opened with, less what the remaining orders hold.
 *
 * Counting from the opening stock, rather than adding the deleted units back,
 * also corrects what a deploy leaves behind: its seed fills the shelf while
 * orders still exist.
 */
export async function expireOrders(): Promise<void> {
  const cutoff = new Date(Date.now() - DEMO_ORDER_LIFETIME_HOURS * 60 * 60 * 1000);

  await prisma.$transaction(async (tx) => {
    await tx.order.deleteMany({ where: { createdAt: { lt: cutoff } } });

    // A checkout holds its products until its order is written. With all of them
    // locked here no order is halfway, so the counts below miss none.
    await tx.$queryRaw`SELECT 1 FROM "Product" ORDER BY "id" FOR UPDATE`;

    for (const { slug, stock } of CATALOGUE) {
      const { _sum } = await tx.orderItem.aggregate({
        where: { product: { slug }, order: { status: { not: "CANCELLED" } } },
        _sum: { quantity: true },
      });

      await tx.product.update({
        where: { slug },
        data: { stock: Math.max(stock - (_sum.quantity ?? 0), 0) },
      });
    }
  });
}
