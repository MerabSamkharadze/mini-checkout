import { config as loadEnv } from "dotenv";

/**
 * The URL of the test database, read from `.env.test`.
 *
 * Both suites wipe or reseed whatever this points at. Refusing a database whose
 * name does not end in `_test` is the cheapest possible insurance against
 * pointing them at a real one.
 */
export function testDatabaseUrl(): string {
  loadEnv({ path: ".env.test", override: true, quiet: true });

  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set — copy .env.test.example to .env.test");

  const name = new URL(url).pathname.slice(1);
  if (!name.endsWith("_test")) {
    throw new Error(`Refusing to test against "${name}": the database name must end in _test`);
  }

  return url;
}
