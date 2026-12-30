import { prisma } from "./db";

export interface ProductView {
  id: string;
  slug: string;
  name: string;
  description: string;
  priceCents: number;
  currency: string;
  stock: number;
  emoji: string | null;
}

const PRODUCT_FIELDS = {
  id: true,
  slug: true,
  name: true,
  description: true,
  priceCents: true,
  currency: true,
  stock: true,
  emoji: true,
} as const;

export async function listProducts(): Promise<ProductView[]> {
  return prisma.product.findMany({
    where: { active: true },
    orderBy: [{ name: "asc" }],
    select: PRODUCT_FIELDS,
  });
}
