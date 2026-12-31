import { NextResponse } from "next/server";
import { parseJsonBody, route } from "@/lib/api";
import { addItem, getOrCreateCartId } from "@/server/cart-service";
import { readCartId, writeCartId } from "@/lib/cart-cookie";
import { addItemSchema } from "@/lib/validation";

export const POST = route(async (request: Request) => {
  const { productId, quantity, idempotencyKey } = await parseJsonBody(request, addItemSchema);

  const cartId = await getOrCreateCartId(await readCartId());
  await writeCartId(cartId);

  const cart = await addItem(cartId, productId, quantity, idempotencyKey);
  return NextResponse.json({ cart }, { status: 201 });
});
