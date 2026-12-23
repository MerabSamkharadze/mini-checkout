/**
 * Money is an integer number of minor units (cents) everywhere in this app:
 * in the database, over the API and in the UI props. It is converted to a
 * decimal exactly once — at the edge, for display.
 *
 * Floating point is never used for arithmetic on money.
 */

export type Currency = "USD";

export function formatMoney(cents: number, currency: string = "USD"): string {
  if (!Number.isInteger(cents)) {
    throw new TypeError(`formatMoney expects integer minor units, received ${cents}`);
  }

  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
  }).format(cents / 100);
}

/** Percentage expressed in basis points, so the rate itself stays an integer. */
export function applyBasisPoints(cents: number, basisPoints: number): number {
  return Math.round((cents * basisPoints) / 10_000);
}
