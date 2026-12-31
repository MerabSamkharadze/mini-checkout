import { NextResponse } from "next/server";
import { isOrderReference } from "@/domain/reference";
import { parseJsonBody, route } from "@/lib/api";
import { NotFoundError } from "@/server/errors";
import { requireOrderByReference, transitionOrder } from "@/server/order-service";
import { updateOrderSchema } from "@/lib/validation";

type Context = { params: Promise<{ reference: string }> };

/** Text that cannot be a reference is an unknown order too, and never reaches a query. */
async function readReference({ params }: Context): Promise<string> {
  const { reference } = await params;
  if (!isOrderReference(reference)) throw new NotFoundError("Order");
  return reference;
}

export const GET = route(async (_request: Request, context: Context) => {
  return NextResponse.json({ order: await requireOrderByReference(await readReference(context)) });
});

/** Status changes only: PENDING → PAID → FULFILLED, or → CANCELLED. */
export const PATCH = route(async (request: Request, context: Context) => {
  const reference = await readReference(context);
  const { status, note } = await parseJsonBody(request, updateOrderSchema);

  return NextResponse.json({ order: await transitionOrder(reference, status, note) });
});
