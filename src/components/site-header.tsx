import Link from "next/link";
import { readCartId } from "@/lib/cart-cookie";
import { countCartItems } from "@/server/cart-service";

/**
 * Reads the cart cookie, so it only ever counts — it cannot create a cart.
 * Cookies can be written in route handlers and server actions, not while
 * rendering, and a GET of any page should not be what starts a basket anyway.
 */
export async function SiteHeader() {
  const cartId = await readCartId();
  const itemCount = cartId ? await countCartItems(cartId) : 0;

  return (
    <header className="border-b border-border bg-surface">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between px-4 py-4 sm:px-6">
        <Link href="/" className="text-lg font-semibold tracking-tight">
          Mini<span className="text-accent">Checkout</span>
        </Link>

        <Link
          href="/cart"
          className="relative rounded-lg border border-border px-3 py-1.5 text-sm font-medium transition-colors hover:border-accent hover:text-accent"
        >
          Cart
          {itemCount > 0 && (
            <span className="ml-2 inline-flex min-w-5 justify-center rounded-full bg-accent px-1.5 py-0.5 text-xs font-semibold text-accent-foreground">
              {itemCount}
            </span>
          )}
        </Link>
      </div>
    </header>
  );
}
