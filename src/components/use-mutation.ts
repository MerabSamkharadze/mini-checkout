"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ApiError } from "@/lib/client";

/**
 * Sends a request that changes something, then re-renders the page from the server.
 *
 * The server owns the cart, the stock and the orders, so the page never guesses.
 * A refusal refreshes it too: being refused usually means this page was out of
 * date. Only when no answer arrived is there nothing newer to show; the page then
 * keeps its state, so the same request can simply be sent again.
 *
 * `run` resolves to whether the request succeeded; a failure is in `error`.
 */
export function useMutation() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = () => startTransition(() => router.refresh());

  async function run(request: () => Promise<unknown>): Promise<boolean> {
    setIsSaving(true);
    setError(null);

    try {
      await request();
      refresh();
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Something went wrong");
      if (cause instanceof ApiError) refresh();
      return false;
    } finally {
      setIsSaving(false);
    }
  }

  return { run, error, busy: isSaving || isPending };
}
