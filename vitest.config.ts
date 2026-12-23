import { defineConfig } from "vitest/config";
import tsconfigPaths from "vite-tsconfig-paths";
import { config as loadEnv } from "dotenv";

/**
 * The integration suite truncates every table between test cases. Loading
 * `.env.test` with `override` and then refusing to run against a database whose
 * name does not end in `_test` is the cheapest possible insurance against
 * pointing it at a real one.
 */
loadEnv({ path: ".env.test", override: true, quiet: true });

const databaseUrl = process.env.DATABASE_URL ?? "";

if (!databaseUrl) {
  throw new Error("DATABASE_URL is not set — copy .env.test.example to .env.test");
}

const databaseName = new URL(databaseUrl).pathname.replace(/^\//, "");

if (!databaseName.endsWith("_test")) {
  throw new Error(
    `Refusing to run the test suite against "${databaseName}": the database name must end in _test`,
  );
}

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    globalSetup: ["tests/setup/global-setup.ts"],
    env: { DATABASE_URL: databaseUrl },
    /** One database, truncated between cases: test files must not overlap. */
    fileParallelism: false,
    testTimeout: 30_000,
  },
});
