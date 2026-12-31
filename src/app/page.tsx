import { connection } from "next/server";
import { isDemo } from "@/server/demo-service";
import { listProducts, type ProductView } from "@/server/product-service";
import { formatMoney } from "@/domain/money";
import { AddToCartButton } from "@/components/add-to-cart-button";
import { PageShell } from "@/components/page-shell";

export default async function CataloguePage() {
  // Live stock belongs to the request. Without this, `next build` prerenders the
  // page and needs a database just to compile.
  await connection();
  const products = await listProducts();

  return (
    <PageShell>
      <h1 className="text-2xl font-semibold tracking-tight">Catalogue</h1>
      <p className="mt-1 text-sm text-muted">
        Stock is live: what you see here is the number the checkout will reserve.
      </p>
      {isDemo && <RaceInvitation products={products} />}

      <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {products.map((product) => (
          <li
            key={product.id}
            className="flex flex-col rounded-xl border border-border bg-surface p-5"
          >
            <div className="text-3xl" aria-hidden>
              {product.emoji}
            </div>

            <h2 className="mt-3 font-medium">{product.name}</h2>
            <p className="mt-1 flex-1 text-sm text-muted">{product.description}</p>

            <div className="mt-4 flex items-baseline justify-between">
              <span className="text-lg font-semibold">
                {formatMoney(product.priceCents, product.currency)}
              </span>
              <StockBadge stock={product.stock} />
            </div>

            <AddToCartButton productId={product.id} soldOut={product.stock === 0} />
          </li>
        ))}
      </ul>
    </PageShell>
  );
}

/** Points a visitor of the demo at what the shop is about, while there is a last unit to race for. */
function RaceInvitation({ products }: { products: ProductView[] }) {
  const lastOne = products.find((product) => product.stock === 1);
  if (!lastOne) return null;

  return (
    <p className="mt-4 rounded-lg border border-border bg-surface px-4 py-3 text-sm">
      <span className="font-medium">Race for the last {lastOne.name}:</span> add it to the cart here
      and in a private window, then order from both. One order goes through, the other is refused.
    </p>
  );
}

function StockBadge({ stock }: { stock: number }) {
  if (stock === 0) {
    return <span className="text-xs font-medium text-muted">Sold out</span>;
  }

  if (stock <= 3) {
    return (
      <span className="text-xs font-medium text-amber-700 dark:text-amber-400">
        Only {stock} left
      </span>
    );
  }

  return <span className="text-xs text-muted">{stock} in stock</span>;
}
