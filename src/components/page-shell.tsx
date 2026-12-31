import { SiteHeader } from "./site-header";

/**
 * What surrounds the contents of every page. It is not in the root layout, because
 * Next.js keeps a layout as it is while the visitor moves between pages: the count
 * beside "Cart" would go on ignoring what another tab has added or ordered.
 */
export function PageShell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-10 sm:px-6">{children}</main>
    </>
  );
}
