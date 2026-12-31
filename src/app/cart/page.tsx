import type { Metadata } from "next";
import { readCartId } from "@/lib/cart-cookie";
import { getCartView } from "@/server/cart-service";
import { isDemo } from "@/server/demo-service";
import { findReferenceByCart } from "@/server/order-service";
import { CartEditor } from "@/components/cart-editor";
import { Notice } from "@/components/notice";
import { PageShell } from "@/components/page-shell";

export const metadata: Metadata = { title: "Cart — Mini Checkout" };

export default function CartPage() {
  return (
    <PageShell>
      <h1 className="text-2xl font-semibold tracking-tight">Your cart</h1>
      <CartContents />
    </PageShell>
  );
}

async function CartContents() {
  const cartId = await readCartId();
  const cart = await getCartView(cartId);

  if (cart.items.length > 0) return <CartEditor cart={cart} demo={isDemo} />;

  // The cookie names an ordered cart until the next add. A customer who comes here
  // because the answer never arrived, or because they reloaded before the order
  // page opened, must not be left guessing whether they have bought anything.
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
