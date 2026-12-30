import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error(
    "DATABASE_URL is not set. Copy .env.example to .env (see README → Getting started).",
  );
}

function createPrismaClient() {
  return new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
    // Buyers of a popular product queue twice: for a connection (`maxWait`) and
    // then for its row. Prisma's default gives up on the first after 2 seconds.
    transactionOptions: { maxWait: 15_000, timeout: 15_000 },
    log: process.env.PRISMA_LOG === "query" ? ["query", "warn", "error"] : ["warn", "error"],
  });
}

/**
 * One client per process. Next.js replaces modules on every hot reload in
 * development, so the instance is parked on `globalThis` to stop the dev server
 * from opening a new connection pool on every file save.
 */
const globalForPrisma = globalThis as unknown as { prisma?: ReturnType<typeof createPrismaClient> };

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

export type Db = typeof prisma;
/** The transactional client handed to `prisma.$transaction(async (tx) => …)`. */
export type Tx = Parameters<Parameters<Db["$transaction"]>[0]>[0];
