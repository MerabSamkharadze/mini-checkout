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

export async function getProductBySlug(slug: string): Promise<ProductView | null> {
  return prisma.product.findFirst({
    where: { slug, active: true },
    select: PRODUCT_FIELDS,
  });
}
