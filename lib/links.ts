const UTM = "utm_source=tailcheck&utm_medium=referral";

export function withUtm(url: string): string {
  return url.includes("?") ? `${url}&${UTM}` : `${url}?${UTM}`;
}

export function geckoTerminalToken(mint: string): string {
  return withUtm(`https://www.geckoterminal.com/solana/tokens/${mint}`);
}

export function geckoTerminalPool(pool: string): string {
  return withUtm(`https://www.geckoterminal.com/solana/pools/${pool}`);
}

export function coinGeckoCoin(coinId: string): string {
  return withUtm(`https://www.coingecko.com/en/coins/${coinId}`);
}

export function coinGeckoHome(): string {
  return withUtm("https://www.coingecko.com");
}

export function geckoTerminalHome(): string {
  return withUtm("https://www.geckoterminal.com");
}

export function solscanAccount(address: string): string {
  return `https://solscan.io/account/${address}`;
}

export function solscanToken(mint: string): string {
  return `https://solscan.io/token/${mint}`;
}
