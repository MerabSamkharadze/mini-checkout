import { beforeEach, describe, expect, it, vi } from "vitest";
import { createProduct, prisma, resetDatabase } from "../helpers/db";
import { GET as getCart } from "@/app/api/cart/route";
import { POST as postItem } from "@/app/api/cart/items/route";
import { DELETE as deleteItem, PATCH as patchItem } from "@/app/api/cart/items/[productId]/route";
import { POST as postOrder } from "@/app/api/orders/route";
import { GET as getOrder, PATCH as patchOrder } from "@/app/api/orders/[reference]/route";
import { errorResponse } from "@/lib/api";
import { CART_COOKIE } from "@/lib/cart-cookie";
import { uuidSchema } from "@/lib/validation";

/** The browser's cookies. `next/headers` only works inside a running server. */
const jar = vi.hoisted(() => new Map<string, string>());

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    set: (name: string, value: string) => jar.set(name, value),
  }),
}));

const EMAIL = "buyer@example.com";

/** PostgreSQL has no way to store this character in a text column. */
const NUL = "\0";

beforeEach(async () => {
  jar.clear();
  await resetDatabase();
});

function request(method: string, body: unknown): Request {
  return new Request("http://shop.test/api", {
    method,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

const at = (reference: string) => ({ params: Promise.resolve({ reference }) });

describe("cart API", () => {
  it("starts a cart on the first add and finds it again through the cookie", async () => {
    const product = await createProduct({ stock: 5 });

    const first = await postItem(request("POST", { productId: product.id }));
    const second = await postItem(request("POST", { productId: product.id, quantity: 2 }));

    expect(first.status).toBe(201);
    expect((await second.json()).cart.items).toMatchObject([{ quantity: 3 }]);
    expect(await prisma.cart.count()).toBe(1);
  });

  it("answers an invalid body with 422 and says which field is wrong", async () => {
    const response = await postItem(request("POST", { productId: "nope", quantity: 0 }));

    expect(response.status).toBe(422);
    const { error } = await response.json();
    expect(error.code).toBe("validation_failed");
    expect(error.details.map((issue: { path: string }) => issue.path)).toEqual([
      "productId",
      "quantity",
    ]);
    // The pages show nothing but the message, so it repeats what the details say.
    for (const { message } of error.details) expect(error.message).toContain(message);
  });

  it("treats a body that is not JSON as invalid, not as a crash", async () => {
    expect((await postItem(request("POST", "<not json>"))).status).toBe(422);
  });

  it("ignores a cookie edited by hand, and the next add replaces it with a fresh cart", async () => {
    const product = await createProduct();
    jar.set(CART_COOKIE, "1' OR '1'='1");

    expect((await (await getCart()).json()).cart.items).toEqual([]);
    expect((await postItem(request("POST", { productId: product.id }))).status).toBe(201);
    expect(uuidSchema.safeParse(jar.get(CART_COOKIE)).success).toBe(true);
  });

  it("shows a visitor without a cart an empty one, and does not start it", async () => {
    const response = await getCart();

    expect(await response.json()).toMatchObject({ cart: { items: [], totals: { totalCents: 0 } } });
    expect(jar.has(CART_COOKIE)).toBe(false);
    expect(await prisma.cart.count()).toBe(0);
  });

  it("keeps the cart's id, which is all it takes to use the cart, out of every answer", async () => {
    const product = await createProduct({ stock: 5 });
    const added = await postItem(request("POST", { productId: product.id }));

    for (const answer of [added, await getCart()]) {
      expect(await answer.text()).not.toContain(jar.get(CART_COOKIE));
    }
  });
});

describe("orders API", () => {
  it("takes the order, and answers a repeat with the same order", async () => {
    const product = await createProduct({ stock: 5 });
    await postItem(request("POST", { productId: product.id }));
    const checkout = { email: EMAIL, idempotencyKey: "one-attempt" };

    const placed = await postOrder(request("POST", checkout));
    expect(placed.status).toBe(201);

    const repeated = await postOrder(request("POST", checkout));
    expect(repeated.status).toBe(200);
    expect((await repeated.json()).order.reference).toBe((await placed.json()).order.reference);
  });

  it("keeps the cookie, which leads from the cart to its order, until the next add works", async () => {
    const product = await createProduct({ stock: 5 });
    const soldOut = await createProduct({ stock: 0 });
    await postItem(request("POST", { productId: product.id }));
    const cartId = jar.get(CART_COOKIE);

    await postOrder(request("POST", { email: EMAIL }));
    expect(jar.get(CART_COOKIE)).toBe(cartId);

    const refused = await postItem(request("POST", { productId: soldOut.id }));
    expect(refused.status).toBe(409);
    expect(jar.get(CART_COOKIE)).toBe(cartId);

    const next = await postItem(request("POST", { productId: product.id }));
    expect(next.status).toBe(201);
    expect(jar.get(CART_COOKIE)).not.toBe(cartId);
  });

  it("refuses to change an ordered cart, and keeps the cookie that leads to its order", async () => {
    const product = await createProduct({ stock: 5 });
    await postItem(request("POST", { productId: product.id }));
    const cartId = jar.get(CART_COOKIE);
    await postOrder(request("POST", { email: EMAIL }));

    const line = { params: Promise.resolve({ productId: product.id }) };
    const answers = [
      await patchItem(request("PATCH", { quantity: 2 }), line),
      await deleteItem(request("DELETE", undefined), line),
    ];

    for (const answer of answers) {
      expect(answer.status).toBe(409);
      expect((await answer.json()).error.code).toBe("cart_already_ordered");
    }

    await getCart(); // reading the cart must not replace the cookie either
    expect(jar.get(CART_COOKIE)).toBe(cartId);
  });

  it("charges its own price, whatever price the client sends", async () => {
    const product = await createProduct({ priceCents: 5000, stock: 5 });
    await postItem(request("POST", { productId: product.id, priceCents: 1 }));

    const response = await postOrder(
      request("POST", { email: EMAIL, totalCents: 1, items: [{ unitPriceCents: 1 }] }),
    );

    expect((await response.json()).order.subtotalCents).toBe(5000);
  });

  it("refuses to check out without a cart", async () => {
    const response = await postOrder(request("POST", { email: EMAIL }));

    expect(response.status).toBe(409);
    expect((await response.json()).error.code).toBe("cart_empty");
  });

  it("says in words which email it wants, and takes one whose domain is not in Latin letters", async () => {
    const product = await createProduct();
    await postItem(request("POST", { productId: product.id }));

    const typo = await postOrder(request("POST", { email: "me@gmail" }));
    expect(typo.status).toBe(422);
    expect((await typo.json()).error.message).toBe("Enter an email address like you@example.com");

    // What a browser makes of an address at მაგალითი.გე before it sends the form.
    const georgian = await postOrder(request("POST", { email: "me@xn--lodafveble.xn--node" }));
    expect(georgian.status).toBe(201);
  });

  it("refuses text the database cannot store instead of failing on it", async () => {
    const product = await createProduct();
    await postItem(request("POST", { productId: product.id }));
    const checkout = { email: EMAIL, idempotencyKey: `one-attempt${NUL}` };
    expect((await postOrder(request("POST", checkout))).status).toBe(422);

    const { reference } = (await (await postOrder(request("POST", { email: EMAIL }))).json()).order;
    const paid = { status: "PAID", note: NUL };
    expect((await patchOrder(request("PATCH", paid), at(reference))).status).toBe(422);
    expect((await patchOrder(request("PATCH", paid), at(`ORD-${NUL}`))).status).toBe(404);
    expect((await getOrder(request("GET", undefined), at(`ORD-${NUL}`))).status).toBe(404);
  });

  it("answers 404 for an unknown order and 409 for a step the lifecycle forbids", async () => {
    const product = await createProduct();
    await postItem(request("POST", { productId: product.id }));
    const placed = await postOrder(request("POST", { email: EMAIL }));
    const { reference } = (await placed.json()).order;

    expect((await getOrder(request("GET", undefined), at("ORD-22222222"))).status).toBe(404);

    const skipped = await patchOrder(request("PATCH", { status: "FULFILLED" }), at(reference));
    expect(skipped.status).toBe(409);
    expect((await skipped.json()).error.code).toBe("invalid_status_transition");
  });
});

describe("unexpected failures", () => {
  it("become a 500 that says nothing about the internals", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = errorResponse(new Error("password authentication failed for user postgres"));

    expect(response.status).toBe(500);
    expect(JSON.stringify(await response.json())).not.toContain("postgres");
    expect(log).toHaveBeenCalledOnce();
  });
});
