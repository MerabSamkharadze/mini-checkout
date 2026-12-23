import { NextResponse } from "next/server";
import { parseJsonBody, route } from "@/lib/api";
import { requireOrderByReference, transitionOrder } from "@/server/order-service";
import { updateOrderSchema } from "@/lib/validation";

type Context = { params: Promise<{ reference: string }> };

export const GET = route(async (_request: Request, context: Context) => {
  const { reference } = await context.params;
  return NextResponse.json({ order: await requireOrderByReference(reference) });
});

/** Status changes only: PENDING → PAID → FULFILLED, or → CANCELLED. */
export const PATCH = route(async (request: Request, context: Context) => {
  const { reference } = await context.params;
  const { status, note } = await parseJsonBody(request, updateOrderSchema);

  return NextResponse.json({ order: await transitionOrder(reference, status, note) });
});
