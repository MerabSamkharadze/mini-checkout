import { expireOrders, isDemo } from "@/server/demo-service";

/** Netlify calls this every hour, on the published site only. */
export default async function handler() {
  if (isDemo) await expireOrders();
}

export const config = { schedule: "@hourly" };
