import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  // Read straight from the environment rather than through Prisma's `env()`
  // helper: `env()` throws while the config file is being loaded, which would
  // make `npm install` fail on a fresh clone — `prisma generate` runs from
  // `postinstall` and does not need a database at all. Commands that do need
  // one still report a missing URL themselves.
  datasource: {
    url: process.env.DATABASE_URL,
  },
});
