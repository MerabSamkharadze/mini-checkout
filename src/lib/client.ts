import type { CartView } from "@/server/cart-service";
import type { OrderView } from "@/server/order-service";

/** The API answered, and the answer was no. Without an answer it is a plain Error. */
export class ApiError extends Error {}

/** Longer than the server itself may take, see `transactionOptions` in `server/db.ts`. */
const ANSWER_TIMEOUT_MS = 40_000;

function noAnswer(): never {
  throw new Error("No answer from the shop. Check your connection and try again.");
}

/**
 * Thin fetch wrapper for the browser: it unwraps the `{ error: { message } }`
 * envelope the API returns so every component can just catch an Error with a
 * sentence worth showing to the customer. An answer that breaks off halfway counts
 * as none, and so does one without that envelope: it comes from a server in
 * between that gave up waiting for the shop.
 */
async function apiRequest<T>(url: string, init: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { "content-type": "application/json" },
    signal: AbortSignal.timeout(ANSWER_TIMEOUT_MS),
  }).catch(noAnswer);

  const body = await response.json().catch(noAnswer);
  if (response.ok) return body;

  const refusal: string | undefined = body.error?.message;
  if (!refusal) noAnswer();
  throw new ApiError(refusal);
}

/**
 * Requests about the cart take turns, in all tabs of the shop together. The answer
 * to an add may bring the cookie of a new cart: another add sent before it arrives
 * would start one more cart, and the browser would keep only one of the two.
 */
async function cartRequest<T>(url: string, init: RequestInit): Promise<T> {
  return navigator.locks.request("cart", () => apiRequest<T>(url, init));
}

export function addToCart(productId: string, idempotencyKey: string) {
  return cartRequest<{ cart: CartView }>("/api/cart/items", {
    method: "POST",
    body: JSON.stringify({ productId, idempotencyKey }),
  });
}

export function setCartQuantity(productId: string, quantity: number) {
  return cartRequest<{ cart: CartView }>(`/api/cart/items/${productId}`, {
    method: "PATCH",
    body: JSON.stringify({ quantity }),
  });
}

export function removeFromCart(productId: string) {
  return cartRequest<{ cart: CartView }>(`/api/cart/items/${productId}`, { method: "DELETE" });
}

export interface Checkout {
  email: string;
  /** Of the cart that the page shows, so that the server can refuse to order any other. */
  cartVersion: string;
  idempotencyKey: string;
}

export function placeOrder(checkout: Checkout) {
  return cartRequest<{ order: OrderView }>("/api/orders", {
    method: "POST",
    body: JSON.stringify(checkout),
  });
}

export function updateOrderStatus(reference: string, status: "PAID" | "FULFILLED" | "CANCELLED") {
  return apiRequest<{ order: OrderView }>(`/api/orders/${reference}`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
}
