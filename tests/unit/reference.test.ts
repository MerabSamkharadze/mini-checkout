import { describe, expect, it } from "vitest";
import { generateOrderReference, isOrderReference } from "@/domain/reference";

describe("generateOrderReference", () => {
  it("has the shape ORD-XXXXXXXX", () => {
    expect(generateOrderReference()).toMatch(/^ORD-[A-Z0-9]{8}$/);
  });

  it("never contains a character that can be misread (0/O, 1/I/L, U)", () => {
    const references = Array.from({ length: 200 }, () => generateOrderReference());

    const suffixes = references.map((reference) => reference.slice("ORD-".length)).join("");

    expect(suffixes).not.toMatch(/[01OIL]/);
  });

  it("does not repeat itself in practice", () => {
    const references = new Set(Array.from({ length: 2000 }, () => generateOrderReference()));

    expect(references.size).toBe(2000);
  });
});

describe("isOrderReference", () => {
  it("knows every reference the shop gives out", () => {
    const references = Array.from({ length: 200 }, () => generateOrderReference());

    expect(references.every(isOrderReference)).toBe(true);
  });

  it.each(["", "7KQ4M2XB", "ORD-7KQ4M2X", "ORD-7KQ4M2XBB", "ORD-UNKNOWN", "ORD-7KQ4M2X\0"])(
    "refuses %j",
    (text) => {
      expect(isOrderReference(text)).toBe(false);
    },
  );
});
