import type { Metadata } from "next";
import { readCartId } from "@/lib/cart-cookie";
import { getCartView } from "@/server/cart-service";
import { isDemo } from "@/server/demo-service";
import { findReferenceByCart } from "@/server/order-service";
import { CartEditor } from "@/components/cart-editor";
import { Notice } from "@/components/notice";

export const metadata: Metadata = { title: "Cart — Mini Checkout" };

export default function CartPage() {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Your cart</h1>
      <CartContents />
    </>
  );
}

async function CartContents() {
  // A visitor who has never added anything has no cart row yet, and rendering a
  // page must not create one.
  const cartId = await readCartId();
  const cart = cartId ? await getCartView(cartId) : null;

  if (cart && cart.items.length > 0) return <CartEditor cart={cart} demo={isDemo} />;

  // Checkout clears the cookie, so a cookie that still names an ordered cart
  // means its answer never arrived. "Empty" would leave the customer guessing
  // whether they had bought anything.
  const reference = cartId ? await findReferenceByCart(cartId) : null;

  if (reference) {
    return (
      <Notice href={`/orders/${reference}`} linkLabel="View your order">
        Your order went through: this cart is now {reference}.
      </Notice>
    );
  }

  return (
    <Notice href="/" linkLabel="Browse the catalogue">
      Your cart is empty.
    </Notice>
  );
}
