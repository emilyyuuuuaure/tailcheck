import { coinGeckoHome, geckoTerminalHome } from "@/lib/links";

export function Attribution() {
  return (
    <aside className="attribution" aria-label="Data attribution">
      <p>
        <a href={coinGeckoHome()}>
          <img className="logo-on-dark" src="/brand/coingecko-lockup.svg" alt="CoinGecko" />
        </a>
        Data provided by CoinGecko
      </p>
      <p>
        <a href={geckoTerminalHome()}>
          <img className="logo-on-light" src="/brand/geckoterminal-lockup.svg" alt="GeckoTerminal" />
        </a>
        On-chain data provided by GeckoTerminal
      </p>
    </aside>
  );
}
