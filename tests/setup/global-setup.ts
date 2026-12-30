import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

/**
 * Brings the test database up to the current migration state once per run, with
 * the same `prisma migrate deploy` a deployment would use — so the suite tests
 * the migrations as well as the code.
 *
 * The CLI runs through Node itself rather than `npx`: on Windows `npx` is a
 * `.cmd` file, which `execFileSync` cannot start without a shell.
 */
export default function setup() {
  execFileSync(process.execPath, [require.resolve("prisma/build/index.js"), "migrate", "deploy"], {
    stdio: "inherit",
  });
}
