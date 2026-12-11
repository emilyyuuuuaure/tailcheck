"use client";

import dynamic from "next/dynamic";

const WalletApp = dynamic(() => import("@/components/WalletApp"), {
  ssr: false,
  loading: () => <p className="loading">Opening wallet tools…</p>,
});

export default function WalletPage() {
  return <WalletApp />;
}
