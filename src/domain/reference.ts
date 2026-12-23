import { randomInt } from "node:crypto";

/**
 * Crockford-style alphabet: no 0/O or 1/I/L, so a reference read out over the
 * phone to support cannot be mistyped.
 */
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ";

/** e.g. `ORD-7KQ4M2XB` — 30^8 ≈ 6.6e11 possibilities, and the column is unique. */
export function generateOrderReference(size = 8): string {
  let suffix = "";
  for (let i = 0; i < size; i += 1) {
    suffix += ALPHABET[randomInt(ALPHABET.length)];
  }
  return `ORD-${suffix}`;
}
