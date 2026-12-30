import { defineConfig } from "vitest/config";
import { testDatabaseUrl } from "./tests/setup/test-database.mts";

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    environment: "node",
    include: ["tests/{unit,integration}/**/*.test.ts"],
    globalSetup: ["tests/setup/global-setup.ts"],
    env: { DATABASE_URL: testDatabaseUrl() },
    /** One database, emptied between cases: test files must not overlap. */
    fileParallelism: false,
    testTimeout: 30_000,
  },
});
