# Mini Checkout

A small e-commerce application: browse a catalogue, build a cart, place an order.
Next.js 16 and TypeScript on both sides of the wire, PostgreSQL underneath,
Prisma for access and migrations.

**[Try the live demo](https://mini-checkout-demo.netlify.app)** — nothing to install,
nothing is charged, and a made-up email will do.

Written as a technical assignment. The interesting part is not the catalogue —
it is what happens when two people try to buy the last unit at the same moment,
when a price changes while something sits in a cart, and when the customer
double-clicks "Place order". All three are handled, and all three have tests.

![The catalogue, with live stock on every card](docs/catalogue.png)

| A checkout that lost the race for stock | The order it became |
| --- | --- |
| ![The cart after a refused checkout: only 2 kettles are left](docs/cart.png) | ![An order with its status, lines, totals and history](docs/order.png) |

---

## What it does

**Core requirements**

- Browse a product catalogue with live stock.
- Add items to a cart, change quantities, remove lines.
- Subtotal, shipping, VAT and total — computed on the server.
- Place an order; orders and order items are persisted.

**Optional requirements, all implemented**

| Bonus requirement | Where |
| --- | --- |
| Inventory availability | `stock` on `Product`, surfaced in the catalogue and on every cart line |
| No buying more than exists | Conditional `UPDATE` in `placeOrder` + `CHECK (stock >= 0)` in the database |
| Order statuses | `OrderStatus` with a transition graph in `src/domain/order-status.ts`, plus an append-only `OrderEvent` history |
| Concurrent purchases | Row-level reservation in one statement, deterministic lock order, a cart that is locked while it is checked out, an order that is locked while its status changes — `tests/integration/concurrency.test.ts` |
| Database transactions | Checkout, every cart change and every status change run inside `prisma.$transaction` |
| Server-side price validation | The client never sends a price; prices come back from the `RETURNING` clause of the statement that reserves the stock. If the cart is no longer the one the page showed, nothing is ordered |

---

## Getting started

Needs **Node 22.13+** (developed on 24) and **PostgreSQL 15+** — either from Docker
or already on your machine.

```bash
git clone https://github.com/MerabSamkharadze/mini-checkout.git
cd mini-checkout

cp .env.example .env
cp .env.test.example .env.test

npm install                 # also generates the Prisma client

docker compose up -d        # PostgreSQL + the empty test database
npm run setup               # applies migrations, then seeds the catalogue
npm run dev                 # http://localhost:3000
```

Already running your own PostgreSQL instead of Docker? Point `DATABASE_URL` at it,
create a second database whose name ends in `_test`, put that one in `.env.test`,
and run `npm run setup`.

### Tests

```bash
npm test                              # 106 tests: unit + integration against the test database
npm run test:watch

npx playwright install chromium       # once
npm run build && npm run test:e2e     # 18 scenarios in a real browser, on the production build
```

Both suites apply the migrations themselves before the first test, so they
exercise the migrations as well as the code. Both refuse to start against a
database whose name does not end in `_test`.

### Everything CI runs

```bash
npm run lint && npm run typecheck && npm test && npm run build && npm run test:e2e
```

### Seeing the interesting paths by hand

The seed data is uneven on purpose:

- **Travel Press** has exactly **one** unit — add it to the cart in two browsers
  (or a normal and a private window: a cart is a cookie), and order from both.
  One gets an order, the other a 409 with the sentence *"Travel Press is sold
  out"*.
- **Limited Edition Tamper** is sold out; its button is disabled.
- Open the cart, change the product's price in `npm run db:studio`, then place the
  order: it is refused with the new total, and goes through once you place it
  again. A change to the cart in another tab does the same.
- An order page offers exactly the status changes the lifecycle allows.
  Cancelling puts the stock back.

---

## Architecture

```
src/
├─ app/                     Next.js routes — thin
│  ├─ page.tsx              catalogue (server component)
│  ├─ cart/                 cart page
│  ├─ orders/[reference]/   order page
│  └─ api/                  REST API: products, cart, cart items, orders
├─ components/              the header and frame of every page, and the three places
│                           that mutate, all through one hook (use-mutation.ts)
├─ domain/                  pure logic. No database, no request, no clock
│  ├─ cart.ts               how much of one product a cart may hold
│  ├─ cart-version.ts       a fingerprint of the cart as the customer sees it
│  ├─ catalogue.ts          what the shop opens with; the seed writes it
│  ├─ demo.ts               how long the public demo keeps an order
│  ├─ money.ts              integer minor units
│  ├─ pricing.ts            subtotal / shipping / VAT / total
│  ├─ order-status.ts       the lifecycle as data
│  └─ reference.ts          human-readable order references
├─ server/                  the only layer that talks to PostgreSQL
│  ├─ db.ts                 Prisma client + driver adapter
│  ├─ product-service.ts
│  ├─ cart-service.ts
│  ├─ order-service.ts      checkout and status transitions
│  ├─ demo-service.ts       the public demo forgets old orders and refills the shelf
│  └─ errors.ts             every failure the API reports deliberately
└─ lib/                     edge helpers: validation, cookies, fetch wrapper
```

The dependency rule is one-way: `app → server → domain`. The domain layer
imports nothing from the other two, which is why it can be tested without a
database and why the same `calculateTotals` runs for the cart preview and for
the order that gets written — the number a customer sees and the number we
store cannot drift apart.

**Server components read, route handlers write.** Pages call the service layer
directly on the server (no HTTP call to itself); the three interactive pieces —
add to cart, edit cart, change order status — call the REST API from the browser
and then `router.refresh()`, so the server stays the single source of truth for
what is in the cart. A refusal refreshes the page too: being told "only 2 left"
usually means the page was out of date. The same API is what `curl` talks to.

---

## Technical decisions

**Money is an integer number of cents, everywhere.** In the database, over the
API, in component props. It is divided by 100 exactly once, at the edge, for
display. `formatMoney` throws on a fractional input rather than rounding it
quietly.

**Stock is reserved by a conditional `UPDATE`, never by read-then-write.** This
is the heart of the assignment:

```sql
UPDATE "Product"
   SET "stock" = "stock" - $quantity
 WHERE "id" = $id AND "active" = true AND "stock" >= $quantity
RETURNING "id", "name", "slug", "priceCents", "currency"
```

The statement takes a row lock. A second transaction wanting the same row blocks
on it; when the first commits, PostgreSQL re-evaluates the `WHERE` clause
against the new row version (READ COMMITTED's EvalPlanQual re-check) and the
loser updates zero rows and is rejected with a 409. No `SELECT` can go stale
between check and write, no retry loop is needed, and the number of orders can
never exceed the stock. `SELECT … FOR UPDATE` followed by an `UPDATE` would also
be correct but costs a round trip; `SERIALIZABLE` would be correct too and would
force the application to handle serialisation failures and retry.

**A cart and its checkout take turns.** The checkout and every change to a cart
start by locking the cart's row. Otherwise a product removed while the checkout
is queueing for stock would be confirmed as gone and charged all the same. Now
whichever comes second waits. A change that is too late for the order is refused
with a 409; a product added too late starts the next cart. Whether the cart has
become an order is checked in a statement of its own, after the lock: under READ
COMMITTED the locking statement took its snapshot before it waited, and would miss
the very order it was waiting for.

**Cart requests take turns in the browser too**, in all of its tabs together
(`navigator.locks`). The first add is answered with the cookie that names the cart.
A second one sent before that answer would start another cart, and the browser
would keep only one of the two: two quick clicks, one product.

**Products are locked in a deterministic order** — cart lines are reserved sorted by
product id — so two carts holding the same two products queue behind each other
instead of deadlocking. `tests/integration/concurrency.test.ts` fires twelve
such checkouts, half of them with the products added in the opposite order.

**Buyers of a popular product queue**, first for a database connection and then
for the product's row, and both waits may take 15 seconds (`transactionOptions` in
`src/server/db.ts`). Prisma's default gives up on the connection after two, which
turned half of 600 simultaneous checkouts into a 500. Measured by hand on a laptop,
against the production build: a thousand checkouts of one product at once end as a
thousand orders, or as five orders and 995 refusals when five units exist.

**The price comes from the row that was just locked**, via that statement's
`RETURNING` clause. The client sends product ids and quantities, never a price;
one read earlier in the request is not used either, because it can be stale.

**Nobody orders what they have not seen.** Every cart comes with a version, a hash
of its lines, their prices and the total. The page sends it back with the checkout,
which works it out again from the rows it has locked. After a new price, or a change
made in another tab, the two differ: the checkout is refused with a 409, and the
page shows the cart as it is now. Comparing the total alone would let one product
take the place of another at the same price.

**Order lines are a snapshot.** `OrderItem` stores the product's name, slug and
unit price as they were. Renaming or repricing a product later does not rewrite
an invoice that has already been issued.

**Checkout is idempotent.** The browser generates one key per checkout — one email,
one version of the cart — and sends it again on a retry; `Order.idempotencyKey` is
unique, so a double-click or a dropped connection gets the order that already exists
rather than a second one. Two requests can also get past the lookup together. The
second then finds the cart already ordered, and before reporting that it looks for
the order its twin created. Clients choose their own keys, so a key alone proves
nothing: with a different email it is refused with a 422, never answered with
somebody else's order, and with a different cart it is refused too, or the old order
would pass for the new one. A client that sends no key at all still cannot order one
cart twice. An add carries a key for the same reason: the cart line remembers the
ones it has counted, so an add that is sent again counts once.

**A lost answer still leads to the order.** The cookie goes on naming the cart until
an add has started the next one, and `Order.cartId` leads from it to the order. If
the answer to a checkout never arrives, trying again opens that order. After a
reload, even one that comes before the order page has opened, or an attempt to change
the cart, the cart page says the order went through and links to it, instead of
claiming the cart is empty. Only a customer who starts over from the catalogue is not
told; that takes the confirmation email a real shop sends.

**The status graph is data, and changes take turns.** Transitions live in one map; a
change locks the order before it reads the status, so of two cancellations arriving
together only one returns the stock. Cancelling an order that still holds stock puts
every line back inside the same transaction, and every change appends an
`OrderEvent` — the history is append-only, so "when was this paid?" does not depend
on trusting one mutable column. A step that the history already holds is answered
with the order as it is: a payment webhook asks again when it missed the first
answer, at the same moment or after the parcel has left.

**Invariants are also written into the database.** Migration
`20261223173000_invariants` adds `CHECK` constraints: stock is never negative,
quantities are positive, a line total equals unit price × quantity, an order
total equals the sum of its parts. The application enforces all of this already;
the constraints mean a future endpoint, a migration script or someone with
`psql` open cannot record a contradiction.

**The cart is an httpOnly cookie holding a cart id.** No accounts, no login: the
assignment does not ask for them, and a cart id is enough to demonstrate the
flow. It is also all it takes to use the cart, so no answer of the API repeats it.
The value is validated as a UUID before it reaches a query, so an edited cookie is
ignored instead of ending in a 500. A cart id is honoured only while that cart is
still open — once it has become an order the next add starts a new one, which
keeps `Order.cartId` unique without the client having to know.
In production this cookie would be signed and, once there are accounts, carts
would belong to users.

**Rendering stays dynamic.** Next 16's Cache Components (PPR) is deliberately
switched off in `next.config.ts`: the catalogue shows live stock, the cart comes
from a cookie and an order page must never show a stale status, so there is
nothing here worth caching and plenty worth getting right. The catalogue waits for
`connection()` before it queries, so `next build` never needs a database.

**The header belongs to the page, not to the layout.** Next.js keeps a layout as it is
while the visitor moves between pages, and the count beside "Cart" would stay with it.
Rendered with each page, it follows what another tab has added or ordered.

**An order is dated by the visitor's clock.** Only the browser knows their time
zone, so the server sends UTC and says so, and the browser puts its own time in
that place. Formatted on the server alone, the time would be right only for people
who live where the server does.

**Validation at the edge, with Zod.** Every request body is parsed before it
reaches a service, and every deliberate failure is an `AppError` carrying its own
code and HTTP status. Anything else is a bug: it is logged on the server and
becomes a 500 that says nothing about the internals.

### Tests

106 tests — unit tests for the pure domain (pricing, rounding, the status graph,
references, cart versions) and integration tests that run against a real PostgreSQL,
because the parts worth testing here *are* the database's behaviour: row locking,
rollback, unique constraints. The route handlers are tested on top of the same
database: cookies, status codes, and what an error is allowed to say. Test files
run serially (`fileParallelism: false`) since they share one database and empty it
between cases.

The concurrency tests are the ones that matter most: eight simultaneous buyers
for three units, six buyers of four units each against a stock of ten, twelve
checkouts crossing the same two products, a double-click on the last unit, five
adds to one cart, a cart changed during its own checkout, two cancellations of one
order. Take away the conditional `UPDATE`, the lock on the cart or on the order, or
the sorting of the products, and at least one of them fails.

Eighteen Playwright scenarios cover what only a browser can show: the whole
purchase, the same on the demo without typing anything, an order dated by the
visitor's clock, two products added at once, a cart changed in another tab, two
customers after the last unit, a lost answer followed by a retry, a reload, a
change to the cart or a new one, a cart that stock has fallen below, and every page
on a phone.

---

## API

All responses are JSON. The cart is identified by the `cart_id` cookie, so
`curl` needs a cookie jar.

| Method | Path | Body | Returns |
| --- | --- | --- | --- |
| `GET` | `/api/products` | — | `{ products }` |
| `GET` | `/api/cart` | — | `{ cart }`, an empty one before the first add |
| `POST` | `/api/cart/items` | `{ productId, quantity?, idempotencyKey? }` | `201 { cart }` |
| `PATCH` | `/api/cart/items/:productId` | `{ quantity }` (0 removes) | `{ cart }` |
| `DELETE` | `/api/cart/items/:productId` | — | `{ cart }` |
| `POST` | `/api/orders` | `{ email, idempotencyKey?, cartVersion? }` | `201 { order }`, or `200` replaying a known key |
| `GET` | `/api/orders/:reference` | — | `{ order }` |
| `PATCH` | `/api/orders/:reference` | `{ status, note? }` | `{ order }` |

Failures come back as `{ "error": { "code", "message", "details?" } }` with
`404` (no such product, cart line or order), `409` (`out_of_stock`, `cart_changed`,
`cart_empty`, `cart_already_ordered`, `invalid_status_transition`, …) or `422` (the
body failed validation, or the idempotency key belongs to a different order).
`cartVersion` is the `version` of the `cart` that the customer has seen; without it
the checkout orders the cart as it is.

```bash
# the catalogue
curl -s localhost:3000/api/products | jq '.products[0]'

# add the one-unit product to a cart
PRODUCT=$(curl -s localhost:3000/api/products | jq -r '.products[] | select(.slug=="travel-press") | .id')
curl -s -c jar -b jar -X POST localhost:3000/api/cart/items \
  -H 'content-type: application/json' -d "{\"productId\":\"$PRODUCT\",\"quantity\":1}" | jq .cart.totals

# check out; sent again with the same key, it answers with the same order
KEY="checkout-$(date +%s)"
curl -s -c jar -b jar -X POST localhost:3000/api/orders \
  -H 'content-type: application/json' \
  -d "{\"email\":\"buyer@example.com\",\"idempotencyKey\":\"$KEY\"}" | jq '.order.reference'

# pay, then fulfil
curl -s -X PATCH localhost:3000/api/orders/ORD-XXXXXXXX \
  -H 'content-type: application/json' -d '{"status":"PAID"}' | jq '.order.status'
```

---

## Data model

```
Product ──< CartItem >── Cart ──1:1── Order ──< OrderItem >── Product
                                        └──< OrderEvent
```

- `CartItem` is unique on `(cartId, productId)`: adding the same product twice
  raises a quantity instead of adding a second line.
- `Order.cartId` is unique: a cart becomes an order exactly once, and the link
  is kept for traceability.
- `OrderItem` references the product (`onDelete: Restrict`) *and* snapshots it.
- Primary keys are UUIDv7 — globally unique like a v4, but time-ordered, so
  inserts stay at the right edge of the index instead of scattering across it.
- Timestamps are `timestamptz`.

Migrations are plain SQL under `prisma/migrations`, applied with
`prisma migrate deploy` in CI and in the `npm run setup` script.

---

## The live demo

[mini-checkout-demo.netlify.app](https://mini-checkout-demo.netlify.app) is this
application with `DEMO=true`: its pages say that it is a demo, the email is filled
in, and orders do not last. An order holds an email and anyone with its link can
open it, and an empty shelf is no use to the next visitor. So every hour
`netlify/functions/expire-orders.mts` deletes the orders older than an hour and
puts the stock right: what the seed starts with, less what the remaining orders
hold. It counts with the products locked, as a checkout does, so it can run while
people are buying.

Netlify builds the `live` branch the way `netlify.toml` says. A push to `main`
publishes nothing; this does:

```bash
git push origin main:live
```

The build applies the migrations before it compiles, so new code never meets an old
schema. The old code does meet the new one, for the minute that the build takes.
Three variables are set in Netlify:

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | The database through its connection pooler: every function instance opens connections of its own |
| `DATABASE_URL_UNPOOLED` | The same database directly: migrations hold a session-level lock, which a pooler in transaction mode cannot keep |
| `DEMO` | `true` |

The two addresses are secret and set for production alone. The repository is public,
and a preview of someone's pull request must not reach the database.

The functions run in AWS us-east-2 and so does the database. Anywhere else, every
query of a checkout would travel between regions.

The database goes to sleep after five minutes without a visitor. The next page has to
wake it and takes a few seconds; the ones after it do not.

---

## What is deliberately not here

Accounts and authentication, a real payment provider, stock reservations that
expire, discounts and coupons, catalogue pagination and search, an admin UI,
shipping addresses, emails, multi-currency, rate limiting. Each is a sentence to
describe and a week to do properly; none is needed to show how the checkout
holds together, and guessing at them would have cost the parts that are.

If this were going further, the first three things I would add are a reservation
with a TTL (so an unpaid order does not hold stock forever), accounts with
carts attached to them, and an outbox table for the "order placed" email so the
transaction stays the only source of truth.
