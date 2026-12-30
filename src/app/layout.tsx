import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { SiteHeader } from "@/components/site-header";
import { PRICING_COPY } from "@/domain/pricing";
import { isDemo } from "@/server/demo-service";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Mini Checkout",
  description: "A small e-commerce catalogue, cart and checkout.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <SiteHeader />
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-10 sm:px-6">{children}</main>
        <footer className="border-t border-border px-4 py-6 text-center text-xs text-muted sm:px-6">
          Mini Checkout — a technical assignment. {PRICING_COPY.vat} is added at checkout; shipping is{" "}
          {PRICING_COPY.freeShipping}.{" "}
          {isDemo && (
            <a
              href="https://github.com/MerabSamkharadze/mini-checkout"
              className="font-medium text-accent"
            >
              Source on GitHub
            </a>
          )}
        </footer>
      </body>
    </html>
  );
}
