import { NextResponse } from "next/server";
import { parseJsonBody, route } from "@/lib/api";
import { findReplay, placeOrder } from "@/server/order-service";
import { readCartId } from "@/lib/cart-cookie";
import { placeOrderSchema } from "@/lib/validation";
import { EmptyCartError } from "@/server/errors";

/**
 * Checkout.
 *
 * The body carries an email address and, optionally, an idempotency key — never
 * prices, never quantities: those come from the cart row and from the product
 * rows the transaction locks. The version of the cart the customer was shown may
 * come along, but only to be compared: if the cart has changed, nothing is ordered.
 *
 * A known idempotency key is answered before anything else is even looked at,
 * so a retry returns the original order (200) whatever has happened to the cart
 * in the meantime; a fresh checkout answers 201.
 *
 * The cookie is left alone. It leads from the ordered cart to its order until the
 * next add starts a new cart.
 */
export const POST = route(async (request: Request) => {
  const checkout = await parseJsonBody(request, placeOrderSchema);

  const replay = await findReplay(checkout.idempotencyKey, checkout.email);
  if (replay) return NextResponse.json({ order: replay });

  const cartId = await readCartId();
  if (!cartId) throw new EmptyCartError();

  const order = await placeOrder({ cartId, ...checkout });
  return NextResponse.json({ order }, { status: 201 });
});
