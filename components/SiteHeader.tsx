"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function SiteHeader() {
  const pathname = usePathname();
  const checkCurrent = pathname === "/" || pathname.startsWith("/check/");
  const walletCurrent = pathname === "/wallet" || pathname.startsWith("/wallet/");
  const blinkCurrent = pathname === "/blink" || pathname.startsWith("/blink/");
  return (
    <header className="site-header">
      <div className="shell">
        <Link href="/" className="brand">
          Tailcheck
        </Link>
        <nav className="nav" aria-label="Primary">
          <Link href="/" aria-current={checkCurrent ? "page" : undefined}>
            Check
          </Link>
          <Link href="/wallet" aria-current={walletCurrent ? "page" : undefined}>
            Wallet
          </Link>
          <Link href="/blink" aria-current={blinkCurrent ? "page" : undefined}>
            Blink
          </Link>
        </nav>
      </div>
    </header>
  );
}
