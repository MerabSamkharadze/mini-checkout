import { formatMoney } from "@/domain/money";
import type { Totals } from "@/domain/pricing";

/**
 * Every failure the API can report deliberately is one of these. Anything else
 * is a bug, is logged, and becomes a 500 with no internals leaked to the client.
 */
export class AppError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class NotFoundError extends AppError {
  constructor(what: string) {
    super("not_found", `${what} not found`, 404);
  }
}

export class ConflictError extends AppError {
  constructor(code: string, message: string, details?: unknown) {
    super(code, message, 409, details);
  }
}

export class OutOfStockError extends ConflictError {
  constructor(
    readonly productId: string,
    readonly productName: string,
    readonly requested: number,
    readonly available: number,
  ) {
    super(
      "out_of_stock",
      available === 0
        ? `${productName} is sold out`
        : `Only ${available} × ${productName} left in stock (you asked for ${requested})`,
      { productId, productName, requested, available },
    );
  }
}

export class ProductUnavailableError extends ConflictError {
  constructor(productId: string, productName: string) {
    super("product_unavailable", `${productName} is no longer available for sale`, {
      productId,
      productName,
    });
  }
}

export class QuantityLimitError extends ConflictError {
  constructor(limit: number) {
    super("quantity_limit", `One order can hold at most ${limit} of the same product`, { limit });
  }
}

/** A retry repeats the whole request; the same key with other contents is not one. */
export class IdempotencyKeyReusedError extends AppError {
  constructor() {
    super("idempotency_key_reused", "This idempotency key belongs to a different order", 422);
  }
}

export class InvalidStatusTransitionError extends ConflictError {
  constructor(from: string, to: string) {
    super("invalid_status_transition", `An order cannot go from ${from} to ${to}`, { from, to });
  }
}

export class CartAlreadyOrderedError extends ConflictError {
  constructor() {
    super("cart_already_ordered", "This cart has already been ordered");
  }
}

/** The customer agreed to another total, so they get to see this one before anything is ordered. */
export class TotalChangedError extends ConflictError {
  constructor(expectedTotalCents: number, { totalCents, currency }: Totals) {
    super(
      "total_changed",
      `The total is now ${formatMoney(totalCents, currency)}: check the cart and order again`,
      { expectedTotalCents, totalCents },
    );
  }
}

export class EmptyCartError extends ConflictError {
  constructor() {
    super("cart_empty", "There is nothing in the cart to order");
  }
}
