import { defineConfig, devices } from "@playwright/test";
import { testDatabaseUrl } from "./tests/setup/test-database.mts";

const HOST = "127.0.0.1";
const PORT = 3210;

/**
 * Drives the production build in a real browser: `npm run build` comes first.
 * It runs as the public demo, which is the shop with a few words added.
 */
export default defineConfig({
  testDir: "tests/e2e",
  /** One database, and products with a single unit: scenarios must not overlap. */
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  use: { baseURL: `http://${HOST}:${PORT}`, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: devices["Desktop Chrome"] }],
  webServer: {
    command: `npm run setup && npm run start -- -H ${HOST} -p ${PORT}`,
    url: `http://${HOST}:${PORT}`,
    env: { DATABASE_URL: testDatabaseUrl(), DEMO: "true" },
  },
});
