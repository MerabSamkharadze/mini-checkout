import { execFileSync } from "node:child_process";

/**
 * Brings the test database up to the current migration state once per run, with
 * the same `prisma migrate deploy` a deployment would use — so the suite tests
 * the migrations as well as the code.
 */
export default function setup() {
  execFileSync("npx", ["prisma", "migrate", "deploy"], {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: process.env.DATABASE_URL },
  });
}
