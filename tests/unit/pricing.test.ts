import { describe, expect, it } from "vitest";
import { calculateTotals, DEFAULT_PRICING, lineTotalCents, PRICING_COPY } from "@/domain/pricing";

describe("calculateTotals", () => {
  it("charges nothing at all for an empty cart — including no shipping", () => {
    expect(calculateTotals([])).toEqual({
      currency: "USD",
      subtotalCents: 0,
      shippingCents: 0,
      taxCents: 0,
      totalCents: 0,
    });
  });

  it("charges shipping for a product that is given away: that cart is not empty", () => {
    const totals = calculateTotals([{ unitPriceCents: 0, quantity: 1 }]);

    expect(totals.shippingCents).toBe(DEFAULT_PRICING.flatShippingCents);
  });

  it("multiplies unit price by quantity across lines", () => {
    const totals = calculateTotals([
      { unitPriceCents: 4200, quantity: 2 },
      { unitPriceCents: 2600, quantity: 1 },
    ]);

    expect(totals.subtotalCents).toBe(4200 * 2 + 2600);
  });

  it("adds flat shipping below the free-shipping threshold", () => {
    const totals = calculateTotals([{ unitPriceCents: 9999, quantity: 1 }]);

    expect(totals.shippingCents).toBe(DEFAULT_PRICING.flatShippingCents);
  });

  it("ships free exactly at the threshold", () => {
    const totals = calculateTotals([
      { unitPriceCents: DEFAULT_PRICING.freeShippingThresholdCents, quantity: 1 },
    ]);

    expect(totals.shippingCents).toBe(0);
  });

  it("rounds VAT to the nearest cent rather than truncating it", () => {
    // 2605 × 18% = 468.9 cents
    const totals = calculateTotals([{ unitPriceCents: 2605, quantity: 1 }]);

    expect(totals.taxCents).toBe(469);
  });

  it("charges VAT on the goods only, never on shipping", () => {
    const totals = calculateTotals([{ unitPriceCents: 1000, quantity: 1 }]);

    expect(totals.taxCents).toBe(180);
    expect(totals.totalCents).toBe(1000 + DEFAULT_PRICING.flatShippingCents + 180);
  });

  it("always reports a total that is the sum of its parts", () => {
    for (const unitPriceCents of [1, 99, 333, 2605, 9999, 10_000, 123_456]) {
      const totals = calculateTotals([{ unitPriceCents, quantity: 3 }]);

      expect(totals.totalCents).toBe(
        totals.subtotalCents + totals.shippingCents + totals.taxCents,
      );
    }
  });

  it("honours injected pricing rules instead of hard-coding the defaults", () => {
    const totals = calculateTotals([{ unitPriceCents: 5000, quantity: 1 }], {
      currency: "EUR",
      freeShippingThresholdCents: 1000,
      flatShippingCents: 500,
      taxRateBasisPoints: 0,
    });

    expect(totals).toEqual({
      currency: "EUR",
      subtotalCents: 5000,
      shippingCents: 0,
      taxCents: 0,
      totalCents: 5000,
    });
  });

  it.each([
    { unitPriceCents: 100, quantity: 0 },
    { unitPriceCents: 100, quantity: -1 },
    { unitPriceCents: 100, quantity: 1.5 },
    { unitPriceCents: -100, quantity: 1 },
    { unitPriceCents: 10.5, quantity: 1 },
  ])("refuses the nonsensical line %j", (line) => {
    expect(() => calculateTotals([line])).toThrow(RangeError);
  });
});

describe("PRICING_COPY", () => {
  it("tells the customer the rules that are charged", () => {
    expect(PRICING_COPY).toEqual({ vat: "VAT (18%)", freeShipping: "free from $100.00" });
  });
});

describe("lineTotalCents", () => {
  it("stays an integer", () => {
    expect(lineTotalCents({ unitPriceCents: 333, quantity: 3 })).toBe(999);
  });
});
