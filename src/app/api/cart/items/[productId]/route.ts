import { NextResponse } from "next/server";
import { parseJsonBody, route } from "@/lib/api";
import { getOrCreateCartId, removeItem, setItemQuantity } from "@/server/cart-service";
import { readCartId, writeCartId } from "@/lib/cart-cookie";
import { setQuantitySchema, uuidSchema } from "@/lib/validation";

type Context = { params: Promise<{ productId: string }> };

async function currentCartId(): Promise<string> {
  const cartId = await getOrCreateCartId(await readCartId());
  await writeCartId(cartId);
  return cartId;
}

export const PATCH = route(async (request: Request, context: Context) => {
  const { productId } = await context.params;
  const { quantity } = await parseJsonBody(request, setQuantitySchema);

  const cart = await setItemQuantity(await currentCartId(), uuidSchema.parse(productId), quantity);
  return NextResponse.json({ cart });
});

export const DELETE = route(async (_request: Request, context: Context) => {
  const { productId } = await context.params;

  const cart = await removeItem(await currentCartId(), uuidSchema.parse(productId));
  return NextResponse.json({ cart });
});
