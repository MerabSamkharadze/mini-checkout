import { z } from "zod";
import { MAX_LINE_QUANTITY } from "@/domain/cart";

export const addItemSchema = z.object({
  productId: z.string().uuid(),
  quantity: z.number().int().min(1).max(MAX_LINE_QUANTITY).default(1),
});

export const setQuantitySchema = z.object({
  /** 0 removes the line. */
  quantity: z.number().int().min(0).max(MAX_LINE_QUANTITY),
});

export const placeOrderSchema = z.object({
  email: z.string().email().max(254),
  idempotencyKey: z.string().trim().min(8).max(128).optional(),
});

export const updateOrderSchema = z.object({
  status: z.enum(["PAID", "FULFILLED", "CANCELLED"]),
  note: z.string().max(280).optional(),
});

export const uuidSchema = z.string().uuid();
