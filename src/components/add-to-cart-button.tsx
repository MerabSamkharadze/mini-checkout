"use client";

import { useRef } from "react";
import { addToCart } from "@/lib/client";
import { ErrorMessage } from "./error-message";
import { useMutation } from "./use-mutation";

interface Props {
  productId: string;
  soldOut: boolean;
}

export function AddToCartButton({ productId, soldOut }: Props) {
  const { run, error, busy } = useMutation();

  /** One key per press, kept until it has worked: an add sent again then counts once. */
  const idempotencyKey = useRef<string | null>(null);

  async function onAdd() {
    const key = (idempotencyKey.current ??= crypto.randomUUID());
    if (await run(() => addToCart(productId, key))) idempotencyKey.current = null;
  }

  return (
    <div className="mt-4">
      <button
        type="button"
        onClick={onAdd}
        disabled={soldOut || busy}
        className="w-full rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-accent-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
      >
        {soldOut ? "Sold out" : busy ? "Adding…" : "Add to cart"}
      </button>

      <ErrorMessage message={error} />
    </div>
  );
}
