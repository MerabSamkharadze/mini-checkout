import { defineConfig } from "vitest/config";
import { testDatabaseUrl } from "./tests/setup/test-database.mts";

/** For tests and hooks alike: the first hook opens every connection, which is slow on Windows. */
const TIMEOUT_MS = 30_000;

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    environment: "node",
    include: ["tests/{unit,integration}/**/*.test.ts"],
    globalSetup: ["tests/setup/global-setup.ts"],
    env: { DATABASE_URL: testDatabaseUrl() },
    /** One database, emptied between cases: test files must not overlap. */
    fileParallelism: false,
    testTimeout: TIMEOUT_MS,
    hookTimeout: TIMEOUT_MS,
  },
});
