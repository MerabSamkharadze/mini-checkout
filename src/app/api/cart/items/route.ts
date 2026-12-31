import { NextResponse } from "next/server";
import { parseJsonBody, route } from "@/lib/api";
import { addItem } from "@/server/cart-service";
import { readCartId, writeCartId } from "@/lib/cart-cookie";
import { addItemSchema } from "@/lib/validation";

export const POST = route(async (request: Request) => {
  const { productId, quantity, idempotencyKey } = await parseJsonBody(request, addItemSchema);

  const { cartId, cart } = await addItem(await readCartId(), productId, quantity, idempotencyKey);
  await writeCartId(cartId);

  return NextResponse.json({ cart }, { status: 201 });
});
