import { execFileSync } from "node:child_process";
import { expect, test, type Page, type Route } from "@playwright/test";

/** Every scenario starts from the same shelf: the seed puts stock and prices back. */
test.beforeEach(() => {
  execFileSync(process.execPath, ["--import", "tsx", "prisma/seed.ts"]);
});

/** The button on the product's card. */
const addButton = (page: Page, productName: string) =>
  page
    .getByRole("listitem")
    .filter({ hasText: productName })
    .getByRole("button", { name: "Add to cart" });

/** Adds one unit with the button on the product's card, then opens the cart. */
async function addFromCatalogue(page: Page, productName: string) {
  await page.goto("/");
  await addButton(page, productName).click();
  await page.getByRole("link", { name: "Cart 1" }).click();
}

/** Fills the cart through the API, from inside the page so the browser keeps the cookie. */
async function fillCart(page: Page, productName: string, quantity: number) {
  await page.goto("/");
  await page.evaluate(
    async ({ productName, quantity }) => {
      const { products } = await (await fetch("/api/products")).json();
      const { id } = products.find((product: { name: string }) => product.name === productName);
      await fetch("/api/cart/items", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ productId: id, quantity }),
      });
    },
    { productName, quantity },
  );
  await page.goto("/cart");
  await page.getByLabel("Email for the receipt").fill("buyer@example.com");
}

/** The next POST to this path reaches the server, but its answer does not reach the page. */
async function loseNextAnswer(
  page: Page,
  path: string,
  deliver = (route: Route) => route.abort(),
) {
  await page.route(
    `**${path}`,
    async (route) => {
      // Not `route.fetch()`: it would hand the answer's cookies to the browser.
      const cookies = await page.context().cookies();
      await fetch(route.request().url(), {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: cookies.map(({ name, value }) => `${name}=${value}`).join("; "),
        },
        body: route.request().postData(),
      });
      await deliver(route);
    },
    { times: 1 },
  );
}

const placeOrder = (page: Page) => page.getByRole("button", { name: "Place order" }).click();
const orderHeading = (page: Page) => page.getByRole("heading", { name: /^Order ORD-/ });

test("a customer buys a product, and the order walks through its lifecycle", async ({ page }) => {
  await addFromCatalogue(page, "Ceramic Dripper");
  await page.getByLabel("Email for the receipt").fill("buyer@example.com");
  await placeOrder(page);

  await expect(orderHeading(page)).toBeVisible();
  await expect(page.getByRole("link", { name: "Cart", exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Mark as paid" }).click();
  await page.getByRole("button", { name: "Mark as fulfilled" }).click();

  await expect(page.getByText("PAID → FULFILLED")).toBeVisible();
  await expect(page.getByText("This order is closed")).toBeVisible();
});

test("a visitor of the demo is told what it is, and buys without typing anything", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Race for the last Travel Press")).toBeVisible();

  await addFromCatalogue(page, "Ceramic Dripper");
  await expect(page.getByText("This is a demo: nothing is charged")).toBeVisible();

  await placeOrder(page);
  await expect(page.getByText("receipt to guest@example.com")).toBeVisible();
});

test("the link to an order that the demo has deleted says where it went", async ({ page }) => {
  await page.goto("/orders/ORD-22222222");
  await expect(page.getByText("Orders placed in this demo are deleted")).toBeVisible();
});

test("an order is dated by the visitor's clock, not by the server's", async ({ browser }) => {
  // Fourteen hours ahead of UTC: no server is likely to be in this time zone.
  const timezoneId = "Pacific/Kiritimati";
  const page = await (await browser.newContext({ timezoneId })).newPage();
  await fillCart(page, "Ceramic Dripper", 1);
  await placeOrder(page);
  await expect(orderHeading(page)).toBeVisible();

  const expectVisitorsTime = async () => {
    const times = page.locator("time");
    await expect(times).toHaveCount(2); // when it was placed, and the first line of its history

    for (const time of await times.all()) {
      const moment = new Date((await time.getAttribute("datetime"))!);
      await expect(time).toHaveText(
        moment.toLocaleString("en-GB", {
          dateStyle: "medium",
          timeStyle: "medium",
          timeZone: timezoneId,
        }),
      );
    }
  };

  await expectVisitorsTime();
  await page.reload(); // now the page arrives as HTML from the server
  await expectVisitorsTime();
});

test("two products added at once by a new visitor share one cart", async ({ page }) => {
  await page.goto("/");

  // The shop answers slowly: both buttons are pressed before the first add is through.
  const bothPressed = Promise.withResolvers<void>();
  await page.route("**/api/cart/items", async (route) => {
    await bothPressed.promise;
    await route.continue();
  });
  await addButton(page, "Ceramic Dripper").click();
  await addButton(page, "Cold Brew Kit").click();
  bothPressed.resolve();

  await page.getByRole("link", { name: "Cart 2" }).click();
  await expect(page.getByRole("button", { name: /^Remove/ })).toHaveCount(2);
});

test("an add sent again after a lost answer counts once", async ({ page }) => {
  await fillCart(page, "Ceramic Dripper", 1);
  await page.goto("/");
  await loseNextAnswer(page, "/api/cart/items");

  await addButton(page, "Cold Brew Kit").click();
  await expect(page.getByText("No answer from the shop")).toBeVisible();

  await addButton(page, "Cold Brew Kit").click();
  await expect(page.getByRole("link", { name: "Cart 2" })).toBeVisible();
});

test("a cart changed in another tab is shown before it is ordered", async ({ page }) => {
  await fillCart(page, "Ceramic Dripper", 1);

  const anotherTab = await page.context().newPage();
  await anotherTab.goto("/");
  await addButton(anotherTab, "Gooseneck Kettle").click();
  await expect(anotherTab.getByRole("link", { name: "Cart 2" })).toBeVisible();

  await placeOrder(page);
  await expect(page.getByText("Your cart has changed and now comes to $166.38")).toBeVisible();
  await expect(page.getByRole("button", { name: "Remove Gooseneck Kettle" })).toBeVisible();

  await placeOrder(page);
  await expect(orderHeading(page)).toBeVisible();
});

test("the count beside the cart keeps up with another tab", async ({ page }) => {
  await fillCart(page, "Ceramic Dripper", 1);

  const anotherTab = await page.context().newPage();
  await anotherTab.goto("/");
  await addButton(anotherTab, "Gooseneck Kettle").click();
  await expect(anotherTab.getByRole("link", { name: "Cart 2" })).toBeVisible();

  await page.getByRole("link", { name: "MiniCheckout" }).click();
  await expect(page.getByRole("link", { name: "Cart 2" })).toBeVisible();
});

test("an email that cannot be right is refused in words", async ({ page }) => {
  await fillCart(page, "Ceramic Dripper", 1);
  await page.getByLabel("Email for the receipt").fill("me@gmail");
  await placeOrder(page);

  await expect(page.getByText("Enter an email address like you@example.com")).toBeVisible();
});

test("every page fits a phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const overflow = () =>
    page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

  await page.goto("/");
  expect(await overflow()).toBe(0);

  await fillCart(page, "Hand Burr Grinder", 2);
  expect(await overflow()).toBe(0);

  // The order page repeats the email, and there is no space in it to break the line at.
  await page.getByLabel("Email for the receipt").fill(`${"long".repeat(15)}@example.com`);
  await placeOrder(page);
  await expect(orderHeading(page)).toBeVisible();
  expect(await overflow()).toBe(0);
});

test("two customers reach for the last unit: one order, one clear refusal", async ({ browser }) => {
  const customers = await Promise.all(
    [1, 2].map(async () => {
      const page = await (await browser.newContext()).newPage();
      await fillCart(page, "Travel Press", 1);
      return page;
    }),
  );

  await Promise.all(customers.map(placeOrder));

  const outcomes = await Promise.all(
    customers.map(async (page) => {
      const refusal = page.getByText("Travel Press is sold out");
      await expect(orderHeading(page).or(refusal)).toBeVisible();
      return (await refusal.isVisible()) ? "refused" : "ordered";
    }),
  );

  expect(outcomes.sort()).toEqual(["ordered", "refused"]);
});

for (const [loss, deliver] of [
  ["never arrived", (route: Route) => route.abort()],
  ["broke off", (route: Route) => route.fulfill({ status: 201, body: '{"order":{"refer' })],
  ["a gateway gave up on", (route: Route) => route.fulfill({ status: 504, body: "Gateway Timeout" })],
] as const) {
  test(`trying again after an answer that ${loss} opens the order already placed`, async ({ page }) => {
    await fillCart(page, "Travel Press", 1);
    await loseNextAnswer(page, "/api/orders", deliver);

    await placeOrder(page);
    await expect(page.getByText("No answer from the shop")).toBeVisible();

    await placeOrder(page);
    await expect(orderHeading(page)).toBeVisible();
  });
}

test("a new cart is not answered with the order of the last one", async ({ page }) => {
  await fillCart(page, "Ceramic Dripper", 1);
  await loseNextAnswer(page, "/api/orders");
  await placeOrder(page);
  await expect(page.getByText("No answer from the shop")).toBeVisible();

  const anotherTab = await page.context().newPage();
  await anotherTab.goto("/");
  await addButton(anotherTab, "Gooseneck Kettle").click();
  await expect(anotherTab.getByRole("link", { name: "Cart 1" })).toBeVisible();

  // Any change brings the page up to date: it shows the new cart from now on.
  await page.getByRole("button", { name: "Remove Ceramic Dripper" }).click();
  await expect(page.getByRole("button", { name: "Remove Gooseneck Kettle" })).toBeVisible();

  await placeOrder(page);
  await expect(orderHeading(page)).toBeVisible();
  await expect(page.getByText("Gooseneck Kettle")).toBeVisible();
});

test("reloading after a lost answer shows the order, not an empty cart", async ({ page }) => {
  await fillCart(page, "Travel Press", 1);
  await loseNextAnswer(page, "/api/orders");

  await placeOrder(page);
  await expect(page.getByText("No answer from the shop")).toBeVisible();

  await page.reload();
  await expect(page.getByText("Your order went through")).toBeVisible();
  await page.getByRole("link", { name: "View your order" }).click();
  await expect(orderHeading(page)).toBeVisible();
});

test("changing the cart after a lost answer shows the order, not an empty cart", async ({ page }) => {
  await fillCart(page, "Hand Burr Grinder", 2);
  await loseNextAnswer(page, "/api/orders");

  await placeOrder(page);
  await expect(page.getByText("No answer from the shop")).toBeVisible();

  await page.getByRole("button", { name: "Remove Hand Burr Grinder" }).click();
  await expect(page.getByText("Your order went through")).toBeVisible();
});

test("a cart that stock has fallen below is put right with one press of minus", async ({
  browser,
  page,
}) => {
  // Five kettles exist: four go into this cart, then somebody else buys three.
  await fillCart(page, "Gooseneck Kettle", 4);

  const somebodyElse = await (await browser.newContext()).newPage();
  await fillCart(somebodyElse, "Gooseneck Kettle", 3);
  await placeOrder(somebodyElse);
  await expect(orderHeading(somebodyElse)).toBeVisible();

  await placeOrder(page);
  await expect(page.getByText("Only 2 × Gooseneck Kettle left in stock")).toBeVisible();

  await page.getByRole("button", { name: "Decrease quantity of Gooseneck Kettle" }).click();
  await expect(page.getByText("only 2 left")).toBeHidden();

  await placeOrder(page);
  await expect(orderHeading(page)).toBeVisible();
  await expect(page.getByText("2 × $115.00")).toBeVisible();
});
