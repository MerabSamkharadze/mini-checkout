import type { Metadata } from "next";
import { Notice } from "@/components/notice";

export const metadata: Metadata = { title: "Not found — Mini Checkout" };

export default function NotFound() {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Not found</h1>
      <Notice href="/" linkLabel="Back to the catalogue">
        There is no page or order at this address.
      </Notice>
    </>
  );
}
