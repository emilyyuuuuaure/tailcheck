import type { Metadata } from "next";
import localFont from "next/font/local";
import { Attribution } from "@/components/Attribution";
import { SiteHeader } from "@/components/SiteHeader";
import "./globals.css";

/* Coinbase DESIGN.md substitutes: Inter for CoinbaseDisplay/CoinbaseSans, JetBrains Mono for CoinbaseMono.
   Both are bundled locally (latin subsets, OFL) so the build never fetches fonts. */
const sans = localFont({
  src: "./fonts/Inter-latin-var.woff2",
  weight: "100 900",
  variable: "--font-sans",
  display: "swap",
});
const mono = localFont({
  src: "./fonts/JetBrainsMono-latin-var.woff2",
  weight: "100 800",
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Tailcheck",
  description: "Check a long-tail Solana token before you swap. Plain-language risk from CoinGecko onchain data.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={`${sans.variable} ${mono.variable}`}>
        <SiteHeader />
        <main>
          <div className="shell">{children}</div>
        </main>
        <footer className="site-footer">
          <div className="shell">
            <Attribution />
            <p className="fine">
              Tailcheck reads public market data and tells you what it means before a swap. It does not move
              funds, hold keys, or give financial advice.
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
