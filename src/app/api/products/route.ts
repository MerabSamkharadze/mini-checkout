import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { listProducts } from "@/server/product-service";

export const dynamic = "force-dynamic";

export const GET = route(async () => {
  const products = await listProducts();
  return NextResponse.json({ products });
});
