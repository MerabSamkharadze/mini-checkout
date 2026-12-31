import { z } from "zod";
import { MAX_LINE_QUANTITY } from "@/domain/cart";

/**
 * The rule browsers apply to `<input type="email">` (HTML Standard, "valid email
 * address"), except that the domain needs a dot: `me@gmail` is a typo.
 */
const EMAIL =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

/** PostgreSQL cannot store a NUL character: refused here, it is a 422 and not a failed query. */
const storableText = z
  .string()
  .refine((text) => !text.includes("\0"), "Text must not contain a NUL character");

/** Chosen by the client, which repeats it when it has to send the same request again. */
const idempotencyKey = storableText.trim().min(8).max(128).optional();

export const addItemSchema = z.object({
  productId: z.string().uuid(),
  quantity: z.number().int().min(1).max(MAX_LINE_QUANTITY).default(1),
  idempotencyKey,
});

export const setQuantitySchema = z.object({
  /** 0 removes the line. */
  quantity: z.number().int().min(0).max(MAX_LINE_QUANTITY),
});

export const placeOrderSchema = z.object({
  email: z.string().regex(EMAIL, "Enter an email address like you@example.com").max(254),
  idempotencyKey,
  /** `version` of the cart that the customer has seen. */
  cartVersion: z.string().optional(),
});

export const updateOrderSchema = z.object({
  status: z.enum(["PAID", "FULFILLED", "CANCELLED"]),
  note: storableText.max(280).optional(),
});

export const uuidSchema = z.string().uuid();
