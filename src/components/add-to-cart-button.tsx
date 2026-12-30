"use client";

import { addToCart } from "@/lib/client";
import { ErrorMessage } from "./error-message";
import { useMutation } from "./use-mutation";

interface Props {
  productId: string;
  soldOut: boolean;
}

export function AddToCartButton({ productId, soldOut }: Props) {
  const { run, error, busy } = useMutation();

  return (
    <div className="mt-4">
      <button
        type="button"
        onClick={() => run(() => addToCart(productId))}
        disabled={soldOut || busy}
        className="w-full rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-accent-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
      >
        {soldOut ? "Sold out" : busy ? "Adding…" : "Add to cart"}
      </button>

      <ErrorMessage message={error} />
    </div>
  );
}
