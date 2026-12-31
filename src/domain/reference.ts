import { randomInt } from "node:crypto";

/**
 * Crockford-style alphabet: no 0/O or 1/I/L, so a reference read out over the
 * phone to support cannot be mistyped.
 */
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ";
const SUFFIX_LENGTH = 8;
const PATTERN = new RegExp(`^ORD-[${ALPHABET}]{${SUFFIX_LENGTH}}$`);

/** e.g. `ORD-7KQ4M2XB` — 30^8 ≈ 6.6e11 possibilities, and the column is unique. */
export function generateOrderReference(): string {
  let suffix = "";
  for (let i = 0; i < SUFFIX_LENGTH; i += 1) {
    suffix += ALPHABET[randomInt(ALPHABET.length)];
  }
  return `ORD-${suffix}`;
}

/** False for text that no order can have as its reference. */
export function isOrderReference(text: string): boolean {
  return PATTERN.test(text);
}
