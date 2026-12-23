import { z } from "zod";

/** Quantities are small on purpose: a basket of 999 of one thing is a mistake or a bot. */
const quantity = z.number().int().min(1).max(99);

export const addItemSchema = z.object({
  productId: z.string().uuid(),
  quantity: quantity.default(1),
});

export const setQuantitySchema = z.object({
  /** 0 removes the line. */
  quantity: z.number().int().min(0).max(99),
});

export const placeOrderSchema = z.object({
  email: z.string().email().max(254),
  idempotencyKey: z.string().min(8).max(128).optional(),
});

export const updateOrderSchema = z.object({
  status: z.enum(["PAID", "FULFILLED", "CANCELLED"]),
  note: z.string().max(280).optional(),
});

export const uuidSchema = z.string().uuid();

export type AddItemInput = z.infer<typeof addItemSchema>;
export type PlaceOrderInput = z.infer<typeof placeOrderSchema>;
