import type { Metadata } from "next";
import { readCartId } from "@/lib/cart-cookie";
import { getCartView } from "@/server/cart-service";
import { calculateTotals } from "@/domain/pricing";
import { CartEditor } from "@/components/cart-editor";

export const metadata: Metadata = { title: "Cart — Mini Checkout" };

export default async function CartPage() {
  const cartId = await readCartId();

  // A visitor who has never added anything has no cart row yet, and rendering a
  // page must not create one.
  const cart = cartId
    ? await getCartView(cartId)
    : { id: "", items: [], totals: calculateTotals([]) };

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Your cart</h1>
      <CartEditor cart={cart} />
    </>
  );
}
