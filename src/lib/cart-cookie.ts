import { cookies } from "next/headers";
import { uuidSchema } from "./validation";

export const CART_COOKIE = "cart_id";

const COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax",
  path: "/",
  maxAge: 60 * 60 * 24 * 30,
  secure: process.env.NODE_ENV === "production",
} as const;

/**
 * The cart id as the browser presents it, or null.
 *
 * The value is validated before it ever reaches a query: the column is `uuid`,
 * and handing PostgreSQL a cookie someone edited by hand would otherwise turn
 * into a 500 instead of a new cart.
 */
export async function readCartId(): Promise<string | null> {
  const raw = (await cookies()).get(CART_COOKIE)?.value;
  if (!raw) return null;
  return uuidSchema.safeParse(raw).success ? raw : null;
}

export async function writeCartId(cartId: string): Promise<void> {
  (await cookies()).set(CART_COOKIE, cartId, COOKIE_OPTIONS);
}

/** Called after checkout, so the next visit starts a fresh cart. */
export async function clearCartId(): Promise<void> {
  (await cookies()).delete(CART_COOKIE);
}
