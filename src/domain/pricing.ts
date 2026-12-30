/**
 * Pricing rules.
 *
 * This module is pure: no database, no request, no clock. Everything the
 * checkout charges is computed here, which is why these rules can be unit
 * tested exhaustively (see `tests/unit/pricing.test.ts`) and why the same
 * function is used by the cart preview and by the order that gets persisted —
 * the price a customer sees and the price we store cannot drift apart.
 */
import { applyBasisPoints, formatMoney } from "./money";

export interface PricingRules {
  currency: string;
  /** Orders at or above this subtotal ship for free. */
  freeShippingThresholdCents: number;
  flatShippingCents: number;
  /** VAT in basis points: 1800 = 18.00%. Georgia's standard rate. */
  taxRateBasisPoints: number;
}

export const DEFAULT_PRICING: PricingRules = {
  currency: "USD",
  freeShippingThresholdCents: 10_000,
  flatShippingCents: 990,
  taxRateBasisPoints: 1800,
};

/**
 * The rules as the customer reads them, derived from the numbers that are
 * charged so the copy on a page cannot drift away from them.
 */
export const PRICING_COPY = {
  vat: `VAT (${DEFAULT_PRICING.taxRateBasisPoints / 100}%)`,
  freeShipping: `free from ${formatMoney(DEFAULT_PRICING.freeShippingThresholdCents)}`,
} as const;

export interface PricedLine {
  unitPriceCents: number;
  quantity: number;
}

export interface Totals {
  currency: string;
  subtotalCents: number;
  shippingCents: number;
  taxCents: number;
  totalCents: number;
}

export function lineTotalCents(line: PricedLine): number {
  return line.unitPriceCents * line.quantity;
}

/**
 * Subtotal, shipping, tax and total for a set of priced lines.
 *
 * Tax is charged on the goods only (not on shipping), which keeps the rule
 * simple to state and to test. An empty cart costs nothing at all — including
 * no shipping, which a naive "flat fee unless over the threshold" rule would
 * otherwise charge.
 */
export function calculateTotals(
  lines: readonly PricedLine[],
  rules: PricingRules = DEFAULT_PRICING,
): Totals {
  for (const line of lines) {
    if (!Number.isInteger(line.unitPriceCents) || line.unitPriceCents < 0) {
      throw new RangeError(`unitPriceCents must be a non-negative integer, received ${line.unitPriceCents}`);
    }
    if (!Number.isInteger(line.quantity) || line.quantity <= 0) {
      throw new RangeError(`quantity must be a positive integer, received ${line.quantity}`);
    }
  }

  const subtotalCents = lines.reduce((sum, line) => sum + lineTotalCents(line), 0);

  if (subtotalCents === 0) {
    return {
      currency: rules.currency,
      subtotalCents: 0,
      shippingCents: 0,
      taxCents: 0,
      totalCents: 0,
    };
  }

  const shippingCents =
    subtotalCents >= rules.freeShippingThresholdCents ? 0 : rules.flatShippingCents;
  const taxCents = applyBasisPoints(subtotalCents, rules.taxRateBasisPoints);

  return {
    currency: rules.currency,
    subtotalCents,
    shippingCents,
    taxCents,
    totalCents: subtotalCents + shippingCents + taxCents,
  };
}
