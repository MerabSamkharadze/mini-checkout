import { describe, expect, it } from "vitest";
import { calculateCartVersion } from "@/domain/cart-version";

const kettle = { productId: "kettle", quantity: 1, unitPriceCents: 1500 };
const press = { productId: "press", quantity: 2, unitPriceCents: 500 };
const seen = calculateCartVersion([kettle, press], 2500);

describe("calculateCartVersion", () => {
  it("does not depend on the order of the lines", () => {
    expect(calculateCartVersion([press, kettle], 2500)).toBe(seen);
  });

  it.each([
    ["a line more", [kettle, press, { productId: "gift", quantity: 1, unitPriceCents: 0 }], 2500],
    ["a line less", [kettle], 2500],
    ["another product", [{ ...kettle, productId: "scale" }, press], 2500],
    ["another quantity", [kettle, { ...press, quantity: 3 }], 2500],
    ["another price", [{ ...kettle, unitPriceCents: 1501 }, press], 2500],
    ["another total", [kettle, press], 2501],
  ])("changes with %s", (_name, lines, totalCents) => {
    expect(calculateCartVersion(lines, totalCents)).not.toBe(seen);
  });
});
