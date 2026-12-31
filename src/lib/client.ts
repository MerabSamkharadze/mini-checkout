import type { CartView } from "@/server/cart-service";
import type { OrderView } from "@/server/order-service";

/** The API answered, and the answer was no. Without an answer it is a plain Error. */
export class ApiError extends Error {}

/**
 * Thin fetch wrapper for the browser: it unwraps the `{ error: { message } }`
 * envelope the API returns so every component can just catch an Error with a
 * sentence worth showing to the customer.
 */
async function apiRequest<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { "content-type": "application/json", ...init?.headers },
  }).catch(() => {
    throw new Error("No answer from the shop. Check your connection and try again.");
  });

  const body: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const message =
      (body as { error?: { message?: string } } | null)?.error?.message ??
      `Request failed with status ${response.status}`;
    throw new ApiError(message);
  }

  return body as T;
}

/**
 * Requests about the cart take turns, in all tabs of the shop together. The answer
 * to an add may bring the cookie of a new cart: another add sent before it arrives
 * would start one more cart, and the browser would keep only one of the two.
 */
async function cartRequest<T>(url: string, init: RequestInit): Promise<T> {
  return navigator.locks.request("cart", () => apiRequest<T>(url, init));
}

export function addToCart(productId: string, quantity = 1) {
  return cartRequest<{ cart: CartView }>("/api/cart/items", {
    method: "POST",
    body: JSON.stringify({ productId, quantity }),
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

export function placeOrder(email: string, idempotencyKey: string) {
  return cartRequest<{ order: OrderView }>("/api/orders", {
    method: "POST",
    body: JSON.stringify({ email, idempotencyKey }),
  });
}

export function updateOrderStatus(reference: string, status: "PAID" | "FULFILLED" | "CANCELLED") {
  return apiRequest<{ order: OrderView }>(`/api/orders/${reference}`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
}
