import { beforeEach, describe, expect, it } from "vitest";
import { createCart, createProduct, prisma, resetDatabase } from "../helpers/db";
import {
  addItem,
  countCartItems,
  getCartView,
  removeItem,
  setItemQuantity,
} from "@/server/cart-service";
import { NotFoundError, OutOfStockError, ProductUnavailableError } from "@/server/errors";

beforeEach(resetDatabase);

describe("cart", () => {
  it("starts a cart when the cookie carries nothing usable", async () => {
    const product = await createProduct();

    const fromNothing = await addItem(null, product.id, 1);
    const fromUnknown = await addItem("f6b0e4c2-0000-4000-8000-000000000000", product.id, 1);

    expect(fromNothing.cartId).not.toBe(fromUnknown.cartId);
    expect(await prisma.cart.count()).toBe(2);
  });

  it("goes on with an open cart", async () => {
    const product = await createProduct();
    const { cartId } = await addItem(null, product.id, 1);

    expect((await addItem(cartId, product.id, 1)).cartId).toBe(cartId);
    expect(await prisma.cart.count()).toBe(1);
  });

  it("adds a product and prices the line", async () => {
    const product = await createProduct({ priceCents: 4200 });

    const { cart } = await addItem(null, product.id, 2);

    expect(cart.items).toHaveLength(1);
    expect(cart.items[0]).toMatchObject({
      productId: product.id,
      quantity: 2,
      unitPriceCents: 4200,
      lineTotalCents: 8400,
    });
    expect(cart.totals.subtotalCents).toBe(8400);
  });

  it("raises the quantity instead of adding a second line for the same product", async () => {
    const product = await createProduct();

    const { cartId } = await addItem(null, product.id, 1);
    const { cart } = await addItem(cartId, product.id, 2);

    expect(cart.items).toHaveLength(1);
    expect(cart.items[0].quantity).toBe(3);
    expect(await countCartItems(cartId)).toBe(3);
  });

  it("refuses to put more in the cart than exists, counting what is already there", async () => {
    const product = await createProduct({ stock: 3, name: "Travel Press" });
    const { cartId } = await addItem(null, product.id, 2);

    await expect(addItem(cartId, product.id, 2)).rejects.toBeInstanceOf(OutOfStockError);
    await expect(addItem(cartId, product.id, 2)).rejects.toMatchObject({
      status: 409,
      code: "out_of_stock",
      details: { requested: 4, available: 3 },
    });

    // The rejected add left the cart exactly as it was.
    expect(await countCartItems(cartId)).toBe(2);
  });

  it("refuses an unknown or withdrawn product", async () => {
    const withdrawn = await createProduct({ active: false });

    await expect(
      addItem(null, "f6b0e4c2-0000-4000-8000-000000000000", 1),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(addItem(null, withdrawn.id, 1)).rejects.toBeInstanceOf(ProductUnavailableError);

    // A refused add leaves no empty cart behind.
    expect(await prisma.cart.count()).toBe(0);
  });

  it("sets an exact quantity, and treats zero as removal", async () => {
    const product = await createProduct({ stock: 5 });
    const cartId = await createCart([{ productId: product.id, quantity: 1 }]);

    expect((await setItemQuantity(cartId, product.id, 4)).items[0].quantity).toBe(4);
    expect((await setItemQuantity(cartId, product.id, 0)).items).toHaveLength(0);
  });

  it("will not set a quantity above the stock on hand", async () => {
    const product = await createProduct({ stock: 2 });
    const cartId = await createCart([{ productId: product.id, quantity: 1 }]);

    await expect(setItemQuantity(cartId, product.id, 3)).rejects.toBeInstanceOf(OutOfStockError);
  });

  it("holds at most 99 of one product, however they were added", async () => {
    const product = await createProduct({ stock: 500 });
    const cartId = await createCart([{ productId: product.id, quantity: 98 }]);

    await expect(addItem(cartId, product.id, 2)).rejects.toMatchObject({
      status: 409,
      code: "quantity_limit",
      details: { limit: 99 },
    });
    expect((await addItem(cartId, product.id, 1)).cart.items[0].quantity).toBe(99);
  });

  it("removes a line, and stays quiet when asked to remove one that is already gone", async () => {
    const product = await createProduct();
    const cartId = await createCart([{ productId: product.id, quantity: 1 }]);

    expect((await removeItem(cartId, product.id)).items).toHaveLength(0);
    expect((await removeItem(cartId, product.id)).items).toHaveLength(0);
  });

  it("shows the live stock next to each line so the UI can warn before checkout does", async () => {
    const product = await createProduct({ stock: 5 });
    const cartId = await createCart([{ productId: product.id, quantity: 5 }]);

    await prisma.product.update({ where: { id: product.id }, data: { stock: 2 } });

    const cart = await getCartView(cartId);
    expect(cart.items[0]).toMatchObject({ quantity: 5, availableStock: 2 });
  });

  it("counts every press once, even if its add is sent twice", async () => {
    const product = await createProduct({ stock: 5 });
    const cartId = await createCart();

    for (const press of [1, 2]) {
      await addItem(cartId, product.id, 1, `press-${press}`);
      const { cart } = await addItem(cartId, product.id, 1, `press-${press}`);
      expect(cart.items[0].quantity).toBe(press);
    }
  });

  it("shows a product withdrawn from sale as one that nobody can buy any more", async () => {
    const product = await createProduct({ stock: 5 });
    const cartId = await createCart([{ productId: product.id, quantity: 1 }]);

    await prisma.product.update({ where: { id: product.id }, data: { active: false } });

    expect((await getCartView(cartId)).items[0].availableStock).toBe(0);
  });
});
