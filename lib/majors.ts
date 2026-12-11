/** Quote assets and widely traded mints. Used only to sort and to skip auto-checks. */
export const QUOTE_MINTS = new Set([
  "So11111111111111111111111111111111111111112",
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
]);

export const WIDELY_TRADED: Record<string, string> = {
  So11111111111111111111111111111111111111112: "Wrapped SOL",
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: "USDC",
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: "USDT",
  JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN: "JUP",
  "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R": "RAY",
  mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So: "mSOL",
  J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn: "JitoSOL",
  bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1: "bSOL",
};

export function isQuoteMint(mint: string | null | undefined): boolean {
  return !!mint && QUOTE_MINTS.has(mint);
}

export function widelyTradedName(mint: string): string | null {
  return WIDELY_TRADED[mint] ?? null;
}

/**
 * A wallet address that appeared as tx_from_address on a public GeckoTerminal
 * BONK trade while this app was built. It is a demo target for the paste-address
 * scan. Nothing is signed and the holdings can change.
 */
export const EXAMPLE_WALLET = "PnLgG6aFD44ABbwHVwzezd533zb3gbTTU86EELNua2Q";

export const EXAMPLE_MINT = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
export const EXAMPLE_MINT_SYMBOL = "BONK";
