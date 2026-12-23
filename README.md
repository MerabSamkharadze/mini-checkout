# Mini Checkout

A small e-commerce application: browse a catalogue, build a cart, place an order.
Next.js 16 and TypeScript on both sides of the wire, PostgreSQL underneath,
Prisma for access and migrations.

Written as a technical assignment. The interesting part is not the catalogue —
it is what happens when two people try to buy the last unit at the same moment,
when a price changes while something sits in a cart, and when the customer
double-clicks "Place order". All three are handled, and all three have tests.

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
| Concurrent purchases | Row-level reservation in one statement, deterministic lock order, compare-and-set on status changes — `tests/integration/concurrency.test.ts` |
| Database transactions | Checkout and every status change run inside `prisma.$transaction` |
| Server-side price validation | The client never sends a price; prices come back from the `RETURNING` clause of the statement that reserves the stock |

---

## Getting started

Needs **Node 20+** (developed on 24) and **PostgreSQL 15+** — either from Docker
or already on your machine.

```bash
git clone <this repository>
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
npm test          # 54 tests: unit + integration against the test database
npm run test:watch
```

The suite applies the migrations itself before the first test, so it exercises
the migrations as well as the code. It refuses to start against a database whose
name does not end in `_test`.

### Everything CI runs

```bash
npm run lint && npm run typecheck && npm test && npm run build
```

### Seeing the interesting paths by hand

The seed data is uneven on purpose:

- **Travel Press** has exactly **one** unit — open the cart in two browser
  windows, add it in both, and order from both. One gets an order, the other a
  409 with the sentence *"Only 0 × Travel Press left in stock"*.
- **Limited Edition Tamper** is sold out; its button is disabled.
- Change a product's price in `npm run db:studio` while it sits in a cart, then
  check out: the order is written at the new price, and the cart preview said so.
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
├─ components/              client components: the three places that mutate
├─ domain/                  pure logic. No database, no request, no clock
│  ├─ money.ts              integer minor units
│  ├─ pricing.ts            subtotal / shipping / VAT / total
│  ├─ order-status.ts       the lifecycle as data
│  └─ reference.ts          human-readable order references
├─ server/                  the only layer that talks to PostgreSQL
│  ├─ db.ts                 Prisma client + driver adapter
│  ├─ product-service.ts
│  ├─ cart-service.ts
│  ├─ order-service.ts      checkout and status transitions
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
what is in the cart. The same API is what `curl` talks to.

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

**Rows are locked in a deterministic order** — cart lines are reserved sorted by
product id — so two carts holding the same two products queue behind each other
instead of deadlocking. `tests/integration/concurrency.test.ts` fires twelve
such checkouts, half of them with the products added in the opposite order.

**The price comes from the row that was just locked**, via that statement's
`RETURNING` clause. The client sends product ids and quantities and nothing
else; a price read earlier in the request is not used, because it can be stale.
A price change between "add to cart" and "place order" therefore lands on the
order, and the cart page says as much.

**Order lines are a snapshot.** `OrderItem` stores the product's name, slug and
unit price as they were. Renaming or repricing a product later does not rewrite
an invoice that has already been issued.

**Checkout is idempotent.** The browser generates one key per checkout attempt
and reuses it across retries; `Order.idempotencyKey` is unique, so a
double-click, a dropped connection or an impatient reload gets the order that
already exists rather than a second one. The race where both requests get past
the lookup is handled too: the loser catches the unique violation and returns
the winner's order. Emptying the cart inside the same transaction is a second
line of defence for clients that send no key at all.

**The status graph is data, and changes are compare-and-set.** Transitions live
in one map; the update carries `WHERE status = <the status we read>`, so two
cancellations arriving together cannot both succeed and stock is never returned
twice. Cancelling an order that still holds stock puts every line back inside
the same transaction, and every change appends an `OrderEvent` — the history is
append-only, so "when was this paid?" does not depend on trusting one mutable
column.

**Invariants are also written into the database.** Migration
`20261223173000_invariants` adds `CHECK` constraints: stock is never negative,
quantities are positive, a line total equals unit price × quantity, an order
total equals the sum of its parts. The application enforces all of this already;
the constraints mean a future endpoint, a migration script or someone with
`psql` open cannot record a contradiction.

**The cart is an httpOnly cookie holding a cart id.** No accounts, no login: the
assignment does not ask for them, and a cart id is enough to demonstrate the
flow. The value is validated as a UUID before it reaches a query, so an edited
cookie produces a fresh cart instead of a 500. A cart id is honoured only while
that cart is still open — once it has become an order the next request starts a
new one, which keeps `Order.cartId` unique without the client having to know.
In production this cookie would be signed and, once there are accounts, carts
would belong to users.

**Rendering stays dynamic.** Next 16's Cache Components (PPR) is deliberately
switched off in `next.config.ts`: the catalogue shows live stock, the cart comes
from a cookie and an order page must never show a stale status, so there is
nothing here worth caching and plenty worth getting right.

**Validation at the edge, with Zod.** Every request body is parsed before it
reaches a service, and every deliberate failure is an `AppError` carrying its own
code and HTTP status. Anything else is a bug: it is logged on the server and
becomes a 500 that says nothing about the internals.

### Tests

54 tests — unit tests for the pure domain (pricing, rounding, the status graph,
references) and integration tests that run against a real PostgreSQL, because
the parts worth testing here *are* the database's behaviour: row locking,
rollback, unique constraints. Test files run serially (`fileParallelism: false`)
since they share one database and truncate between cases.

The concurrency tests are the ones that matter most: eight simultaneous buyers
for three units, six buyers of four units each against a stock of ten, twelve
checkouts crossing the same two products, two cancellations of one order. None
of them can pass if the reservation is written as a read followed by a write.

---

## API

All responses are JSON. The cart is identified by the `cart_id` cookie, so
`curl` needs a cookie jar.

| Method | Path | Body | Returns |
| --- | --- | --- | --- |
| `GET` | `/api/products` | — | `{ products }` |
| `GET` | `/api/cart` | — | `{ cart }` (creates one if needed) |
| `POST` | `/api/cart/items` | `{ productId, quantity? }` | `201 { cart }` |
| `PATCH` | `/api/cart/items/:productId` | `{ quantity }` (0 removes) | `{ cart }` |
| `DELETE` | `/api/cart/items/:productId` | — | `{ cart }` |
| `POST` | `/api/orders` | `{ email, idempotencyKey? }` | `201 { order }`, or `200` replaying a known key |
| `GET` | `/api/orders/:reference` | — | `{ order }` |
| `PATCH` | `/api/orders/:reference` | `{ status, note? }` | `{ order }` |

Failures come back as `{ "error": { "code", "message", "details?" } }` with
`404` (unknown product or order), `409` (`out_of_stock`, `cart_empty`,
`invalid_status_transition`, …) or `422` (body failed validation).

```bash
# the catalogue
curl -s localhost:3000/api/products | jq '.products[0]'

# add the one-unit product to a cart
PRODUCT=$(curl -s localhost:3000/api/products | jq -r '.products[] | select(.slug=="travel-press") | .id')
curl -s -c jar -b jar -X POST localhost:3000/api/cart/items \
  -H 'content-type: application/json' -d "{\"productId\":\"$PRODUCT\",\"quantity\":1}" | jq .cart.totals

# check out — twice with the same key, to show idempotency
curl -s -c jar -b jar -X POST localhost:3000/api/orders \
  -H 'content-type: application/json' \
  -d '{"email":"buyer@example.com","idempotencyKey":"demo-key-123"}' | jq '.order.reference'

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

## What is deliberately not here

Accounts and authentication, a real payment provider, stock reservations that
expire, discounts and coupons, catalogue pagination and search, an admin UI,
shipping addresses, emails, multi-currency, rate limiting. Each is a sentence to
describe and a week to do properly; none is needed to show how the checkout
holds together, and guessing at them would have cost the parts that are.

If this were going further, the first three things I would add are a reservation
with a TTL (so an abandoned cart does not hold stock forever), accounts with
carts attached to them, and an outbox table for the "order placed" email so the
transaction stays the only source of truth.
