/**
 * The public demo forgets its orders: they hold an email, and they empty a shelf
 * that the next visitor needs. An hourly job deletes the ones older than this.
 */
export const DEMO_ORDER_LIFETIME_HOURS = 1;

/** The same rule as a visitor reads it: an order can just miss one run of the job. */
export const DEMO_COPY = {
  orderLifetime: `within ${DEMO_ORDER_LIFETIME_HOURS + 1} hours`,
} as const;
