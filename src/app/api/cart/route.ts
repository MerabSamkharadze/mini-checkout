import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { getCartView } from "@/server/cart-service";
import { readCartId } from "@/lib/cart-cookie";

export const dynamic = "force-dynamic";

/** Only reads: it neither starts a cart nor touches the cookie, see `items/[productId]`. */
export const GET = route(async () => {
  return NextResponse.json({ cart: await getCartView(await readCartId()) });
});
