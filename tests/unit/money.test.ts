import { describe, expect, it } from "vitest";
import { applyBasisPoints, formatMoney } from "@/domain/money";

describe("formatMoney", () => {
  it("renders minor units as a currency string", () => {
    expect(formatMoney(4200)).toBe("$42.00");
    expect(formatMoney(5)).toBe("$0.05");
    expect(formatMoney(0)).toBe("$0.00");
  });

  it("refuses a value that is not whole minor units, instead of silently rounding", () => {
    expect(() => formatMoney(42.5)).toThrow(TypeError);
  });
});

describe("applyBasisPoints", () => {
  it("rounds half away from zero at the cent", () => {
    expect(applyBasisPoints(2605, 1800)).toBe(469); // 468.9
    expect(applyBasisPoints(1000, 1800)).toBe(180);
    expect(applyBasisPoints(1, 1800)).toBe(0); // 0.18
    expect(applyBasisPoints(3, 1800)).toBe(1); // 0.54
  });

  it("returns an integer for every input", () => {
    for (let cents = 0; cents < 500; cents += 7) {
      expect(Number.isInteger(applyBasisPoints(cents, 1800))).toBe(true);
    }
  });
});
