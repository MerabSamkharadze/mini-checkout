import { NextResponse } from "next/server";
import { parseJsonBody, route } from "@/lib/api";
import { removeItem, setItemQuantity } from "@/server/cart-service";
import { NotFoundError } from "@/server/errors";
import { readCartId } from "@/lib/cart-cookie";
import { setQuantitySchema, uuidSchema } from "@/lib/validation";

type Context = { params: Promise<{ productId: string }> };

/**
 * Only an add may start a cart. Doing it here would replace the cookie, which
 * after a lost checkout answer is the only thing that still leads to the order.
 */
async function requireCartId(): Promise<string> {
  const cartId = await readCartId();
  if (!cartId) throw new NotFoundError("Cart");
  return cartId;
}

export const PATCH = route(async (request: Request, context: Context) => {
  const { productId } = await context.params;
  const { quantity } = await parseJsonBody(request, setQuantitySchema);

  const cart = await setItemQuantity(await requireCartId(), uuidSchema.parse(productId), quantity);
  return NextResponse.json({ cart });
});

export const DELETE = route(async (_request: Request, context: Context) => {
  const { productId } = await context.params;

  const cart = await removeItem(await requireCartId(), uuidSchema.parse(productId));
  return NextResponse.json({ cart });
});
