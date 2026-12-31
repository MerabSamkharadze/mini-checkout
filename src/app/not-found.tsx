import type { Metadata } from "next";
import { Notice } from "@/components/notice";
import { PageShell } from "@/components/page-shell";
import { DEMO_COPY } from "@/domain/demo";
import { isDemo } from "@/server/demo-service";

export const metadata: Metadata = { title: "Not found — Mini Checkout" };

export default function NotFound() {
  return (
    <PageShell>
      <h1 className="text-2xl font-semibold tracking-tight">Not found</h1>
      <Notice href="/" linkLabel="Back to the catalogue">
        There is no page or order at this address.
        {isDemo && ` Orders placed in this demo are deleted ${DEMO_COPY.orderLifetime}.`}
      </Notice>
    </PageShell>
  );
}
