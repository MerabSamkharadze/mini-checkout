import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { getCartView, getOrCreateCartId } from "@/server/cart-service";
import { readCartId, writeCartId } from "@/lib/cart-cookie";

export const dynamic = "force-dynamic";

export const GET = route(async () => {
  const cartId = await getOrCreateCartId(await readCartId());
  await writeCartId(cartId);
  return NextResponse.json({ cart: await getCartView(cartId) });
});
