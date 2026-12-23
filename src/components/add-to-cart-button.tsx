"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { addToCart } from "@/lib/client";

interface Props {
  productId: string;
  soldOut: boolean;
}

export function AddToCartButton({ productId, soldOut }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const busy = isSaving || isPending;

  async function onClick() {
    setIsSaving(true);
    setError(null);

    try {
      await addToCart(productId);
      // The server owns the cart; re-render from it rather than guessing locally.
      startTransition(() => router.refresh());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not add this to the cart");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="mt-4">
      <button
        type="button"
        onClick={onClick}
        disabled={soldOut || busy}
        className="w-full rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-accent-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
      >
        {soldOut ? "Sold out" : busy ? "Adding…" : "Add to cart"}
      </button>

      {error && <p className="mt-2 text-xs text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}
