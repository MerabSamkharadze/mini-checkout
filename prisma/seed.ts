import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { CATALOGUE } from "../src/domain/catalogue";
import { PrismaClient } from "../src/generated/prisma/client";

/**
 * Seed data. Idempotent: it upserts by slug, so running it twice changes
 * nothing and it never touches orders.
 */
async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set");

  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

  try {
    for (const product of CATALOGUE) {
      await prisma.product.upsert({
        where: { slug: product.slug },
        create: product,
        update: product,
      });
    }

    const count = await prisma.product.count();
    console.log(`Seeded ${CATALOGUE.length} products (${count} in the catalogue).`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
