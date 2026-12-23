-- Invariants the application also enforces, written down where they cannot be
-- bypassed: by a future endpoint, by a migration script, or by someone with
-- psql open. The checkout already refuses to oversell; this makes the database
-- refuse to record it even if that code is one day wrong.

ALTER TABLE "Product"
  ADD CONSTRAINT "Product_stock_non_negative" CHECK ("stock" >= 0),
  ADD CONSTRAINT "Product_price_non_negative" CHECK ("priceCents" >= 0);

ALTER TABLE "CartItem"
  ADD CONSTRAINT "CartItem_quantity_positive" CHECK ("quantity" > 0);

ALTER TABLE "OrderItem"
  ADD CONSTRAINT "OrderItem_quantity_positive" CHECK ("quantity" > 0),
  ADD CONSTRAINT "OrderItem_line_total_matches" CHECK ("lineTotalCents" = "unitPriceCents" * "quantity");

ALTER TABLE "Order"
  ADD CONSTRAINT "Order_amounts_non_negative" CHECK (
    "subtotalCents" >= 0 AND "shippingCents" >= 0 AND "taxCents" >= 0 AND "totalCents" >= 0
  ),
  ADD CONSTRAINT "Order_total_is_sum_of_parts" CHECK (
    "totalCents" = "subtotalCents" + "shippingCents" + "taxCents"
  );
