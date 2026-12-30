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

export function addToCart(productId: string, quantity = 1) {
  return apiRequest<{ cart: CartView }>("/api/cart/items", {
    method: "POST",
    body: JSON.stringify({ productId, quantity }),
  });
}

export function setCartQuantity(productId: string, quantity: number) {
  return apiRequest<{ cart: CartView }>(`/api/cart/items/${productId}`, {
    method: "PATCH",
    body: JSON.stringify({ quantity }),
  });
}

export function removeFromCart(productId: string) {
  return apiRequest<{ cart: CartView }>(`/api/cart/items/${productId}`, { method: "DELETE" });
}

export function placeOrder(email: string, idempotencyKey: string) {
  return apiRequest<{ order: OrderView }>("/api/orders", {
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
