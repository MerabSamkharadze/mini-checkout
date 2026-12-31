import { createHash } from "node:crypto";
import type { PricedLine } from "./pricing";

/**
 * A fingerprint of what the customer sees in the cart: every product with its
 * quantity and price, and the total. Carts that hold the same have the same one,
 * and so has the order that such a cart becomes.
 *
 * The total alone would not do: two products can cost the same, and one that is
 * given away costs nothing.
 */
export function calculateCartVersion(
  lines: ReadonlyArray<PricedLine & { productId: string }>,
  totalCents: number,
): string {
  // Sorted, because the cart and the order list the same lines in different orders.
  const contents = lines
    .map((line) => `${line.productId} ${line.quantity} × ${line.unitPriceCents}`)
    .sort();

  return createHash("sha256").update([...contents, totalCents].join("\n")).digest("base64url");
}
