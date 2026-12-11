import {
  apiStatus,
  asCallRecord,
  fetchPools,
  fetchSolPrice,
  fetchTokenInfo,
  fetchTopHolders,
  fetchTrades,
  subjectMint,
} from "./coingecko";
import { cleanLabel, compact, multiple, pct, precise, share, shortAddress, usd, when } from "./format";
import { coinGeckoCoin, geckoTerminalPool, geckoTerminalToken, solscanAccount } from "./links";
import { buildReading } from "./stance";
import type { Check, Figure, NormalizedPool, NormalizedToken, Report, SourceCall } from "./types";

function figure(
  label: string,
  value: string,
  sourceLabel: string,
  endpoint: string,
  href?: string,
): Figure {
  return { label, value, sourceLabel, endpoint, href };
}

function safeHttp(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") return parsed.toString();
  } catch {
    return null;
  }
  return null;
}

function authorityValue(known: boolean, value: string | null): string {
  if (!known) return "Not returned";
  if (value == null) return "None";
  const normalized = value.trim().toLowerCase();
  if (normalized === "" || normalized === "no" || normalized === "none" || normalized === "null" || normalized === "false") {
    return "Revoked";
  }
  return value;
}

export async function buildReport(mint: string): Promise<Report> {
  const status = await apiStatus();
  const fetchedAt = new Date().toISOString();
  const notices: string[] = [];
  const calls: SourceCall[] = [];

  if (status.authError) {
    return {
      ok: false,
      partial: false,
      mint,
      fetchedAt,
      mode: status.mode,
      modeLabel: status.modeLabel,
      stance: null,
      headline: "CoinGecko rejected the API key.",
      detail: status.authError,
      token: null,
      checks: [],
      pools: [],
      tape: null,
      topHolders: null,
      solPriceUsd: null,
      notices: [status.authError],
      calls: [],
      error: status.authError,
    };
  }

  const infoResult = await fetchTokenInfo(mint);
  calls.push(asCallRecord(infoResult, "Token info"));
  const token = infoResult.data;

  const poolsResult = await fetchPools(mint);
  calls.push(asCallRecord(poolsResult, "Top pools"));
  const pools = poolsResult.data ?? [];
  if (poolsResult.error) notices.push(`Pools: ${poolsResult.error}`);

  const topPool = pools[0] ?? null;
  let tape = null;
  if (topPool) {
    const tradesResult = await fetchTrades(topPool.address);
    calls.push(asCallRecord(tradesResult, "Recent trades"));
    tape = tradesResult.data;
    if (tradesResult.error) {
      notices.push(`Recent trades: ${tradesResult.error} Sell pressure below uses pool buy and sell counts only.`);
    }
  } else if (!poolsResult.error) {
    notices.push("CoinGecko returned no pools for this mint.");
  }

  const holdersResult = await fetchTopHolders(mint);
  if (holdersResult.skipped && !holdersResult.data) {
    notices.push(holdersResult.skipped);
    calls.push({
      label: "Top holders",
      endpoint: holdersResult.endpoint,
      status: holdersResult.status,
      ok: false,
      note: holdersResult.skipped,
    });
  } else {
    calls.push(asCallRecord(holdersResult, "Top holders", holdersResult.skipped ?? undefined));
    if (holdersResult.error) notices.push(`Top holders: ${holdersResult.error}`);
  }

  const solResult = await fetchSolPrice();
  calls.push(asCallRecord(solResult, "SOL price"));
  if (solResult.error) notices.push(`SOL price: ${solResult.error}`);

  if (!token && poolsResult.error && !pools.length) {
    const error = infoResult.error ?? poolsResult.error ?? "CoinGecko did not return this token.";
    return {
      ok: false,
      partial: false,
      mint,
      fetchedAt,
      mode: status.mode,
      modeLabel: status.modeLabel,
      stance: null,
      headline: "CoinGecko did not return this token.",
      detail: error,
      token: null,
      checks: [],
      pools: [],
      tape: null,
      topHolders: null,
      solPriceUsd: solResult.data,
      notices,
      calls,
      error,
    };
  }

  if (infoResult.error) notices.push(`Token info: ${infoResult.error}`);

  const infoEndpoint = infoResult.endpoint;
  const poolEndpoint = poolsResult.endpoint;
  const tradeEndpoint = calls.find((call) => call.label === "Recent trades")?.endpoint ?? "";
  const priceEndpoint = solResult.endpoint;
  const tokenHref = geckoTerminalToken(mint);
  const poolHref = topPool ? geckoTerminalPool(topPool.address) : undefined;
  const coinHref = token?.coingeckoCoinId ? coinGeckoCoin(token.coingeckoCoinId) : null;

  const reading = buildReading({
    now: Date.now(),
    mint,
    symbol: token?.symbol ?? null,
    mintAuthority: token?.mintAuthority ?? null,
    mintAuthorityKnown: token?.mintAuthorityKnown ?? false,
    freezeAuthority: token?.freezeAuthority ?? null,
    freezeAuthorityKnown: token?.freezeAuthorityKnown ?? false,
    honeypot: token?.honeypot ?? "unknown",
    poolsKnown: poolsResult.error == null,
    poolCount: pools.length,
    reserveUsd: topPool?.reserveUsd ?? null,
    poolCreatedAt: topPool?.createdAt ?? null,
    launchpadCompleted: token?.launchpadCompleted ?? null,
    top10Pct: token?.top10Pct ?? null,
    holdersKnown: token?.holdersKnown ?? false,
    holdersCount: token?.holdersCount ?? null,
    developerHoldingPct: token?.developerHoldingPct ?? null,
    txH1: topPool?.txH1 ?? null,
    txH24: topPool?.txH24 ?? null,
    tape: tape ? { buys: tape.buys, sells: tape.sells } : null,
    priceUsd: topPool?.priceUsd ?? null,
    priceChangeH24: topPool?.priceChangeH24 ?? null,
    fdvUsd: topPool?.fdvUsd ?? null,
  });

  const fdv = topPool?.fdvUsd ?? null;
  const reserve = topPool?.reserveUsd ?? null;
  const ratio = fdv != null && reserve != null && reserve > 0 ? fdv / reserve : null;

  const figures = new Map<string, Figure[]>();
  const add = (id: string, row: Figure) => {
    const list = figures.get(id) ?? [];
    list.push(row);
    figures.set(id, list);
  };

  add(
    "impersonation",
    figure("Symbol", token?.symbol ? cleanLabel(token.symbol) || "—" : "Not returned", "CoinGecko token info", infoEndpoint, tokenHref),
  );
  add("impersonation", figure("Mint being checked", shortAddress(mint, 6, 6), "Address in this report", infoEndpoint, tokenHref));
  add(
    "mint",
    figure(
      "Mint authority",
      authorityValue(token?.mintAuthorityKnown ?? false, token?.mintAuthority ?? null),
      "CoinGecko token info",
      infoEndpoint,
      tokenHref,
    ),
  );
  add(
    "freeze",
    figure(
      "Freeze authority",
      authorityValue(token?.freezeAuthorityKnown ?? false, token?.freezeAuthority ?? null),
      "CoinGecko token info",
      infoEndpoint,
      tokenHref,
    ),
  );
  add(
    "honeypot",
    figure(
      "Honeypot flag",
      token?.honeypot === "yes" ? "Yes" : token?.honeypot === "no" ? "No" : "Not classified",
      "CoinGecko token info",
      infoEndpoint,
      tokenHref,
    ),
  );

  if (topPool) {
    add(
      "liquidity",
      figure("Deepest pool", cleanLabel(topPool.name) || topPool.address, "CoinGecko top pools", poolEndpoint, poolHref),
    );
    add(
      "liquidity",
      figure("Cash in that pool", usd(topPool.reserveUsd), "CoinGecko top pools", poolEndpoint, poolHref),
    );
    if (topPool.dex) {
      add("liquidity", figure("DEX id", topPool.dex, "CoinGecko top pools", poolEndpoint, poolHref));
    }
    if (token?.totalReserveUsd != null) {
      add(
        "liquidity",
        figure(
          "This token's reserve across pools",
          usd(token.totalReserveUsd),
          "CoinGecko token info",
          infoEndpoint,
          tokenHref,
        ),
      );
    }
    add("age", figure("Pool created", when(topPool.createdAt), "CoinGecko top pools", poolEndpoint, poolHref));
  } else {
    add(
      "liquidity",
      figure("Pools returned", poolsResult.error ? "Call failed" : "0", "CoinGecko top pools", poolEndpoint, tokenHref),
    );
  }
  if (token?.launchpadCompleted != null) {
    add(
      "age",
      figure(
        "Bonding curve graduated",
        token.launchpadCompleted ? "Yes" : "No",
        "CoinGecko token info",
        infoEndpoint,
        tokenHref,
      ),
    );
  }
  if (token?.launchpadGraduationPct != null) {
    add(
      "age",
      figure(
        "Graduation",
        share(token.launchpadGraduationPct, 0),
        "CoinGecko token info",
        infoEndpoint,
        tokenHref,
      ),
    );
  }

  if (token) {
    add("holders", figure("Top 10 wallets", share(token.top10Pct), "CoinGecko token info", infoEndpoint, tokenHref));
    add("holders", figure("Holders", compact(token.holdersCount), "CoinGecko token info", infoEndpoint, tokenHref));
    if (token.band11to20Pct != null) {
      add("holders", figure("Wallets 11–20", share(token.band11to20Pct), "CoinGecko token info", infoEndpoint, tokenHref));
    }
    if (token.restPct != null) {
      add("holders", figure("Everyone else", share(token.restPct), "CoinGecko token info", infoEndpoint, tokenHref));
    }
    add(
      "holders",
      figure(
        "Developer holding",
        share(token.developerHoldingPct),
        "CoinGecko token info",
        infoEndpoint,
        token.developerAddress ? solscanAccount(token.developerAddress) : tokenHref,
      ),
    );
  }

  if (topPool?.txH1) {
    add(
      "activity",
      figure(
        "Last hour",
        `${topPool.txH1.buys} buys · ${topPool.txH1.sells} sells`,
        "CoinGecko top pools",
        poolEndpoint,
        poolHref,
      ),
    );
  }
  if (topPool?.txH24) {
    add(
      "activity",
      figure(
        "Last day",
        `${topPool.txH24.buys} buys · ${topPool.txH24.sells} sells`,
        "CoinGecko top pools",
        poolEndpoint,
        poolHref,
      ),
    );
    if (topPool.txH24.uniqueTraders != null) {
      add(
        "activity",
        figure(
          "Unique traders, 24h",
          compact(topPool.txH24.uniqueTraders),
          "CoinGecko top pools",
          poolEndpoint,
          poolHref,
        ),
      );
    }
  }
  if (tape) {
    add(
      "activity",
      figure(
        "Latest trades",
        `${tape.buys} buys (${usd(tape.buyVolumeUsd)}) · ${tape.sells} sells (${usd(tape.sellVolumeUsd)})`,
        "CoinGecko pool trades",
        tradeEndpoint,
        poolHref,
      ),
    );
  }

  if (topPool) {
    add("price", figure("Price", usd(topPool.priceUsd), "CoinGecko top pools", poolEndpoint, poolHref));
    if (topPool.priceNative != null) {
      add(
        "price",
        figure("Price in the quote token", precise(topPool.priceNative), "CoinGecko top pools", poolEndpoint, poolHref),
      );
    }
    add("price", figure("1 hour", pct(topPool.priceChangeH1), "CoinGecko top pools", poolEndpoint, poolHref));
    add("price", figure("24 hours", pct(topPool.priceChangeH24), "CoinGecko top pools", poolEndpoint, poolHref));
    add("price", figure("Fully diluted value", usd(topPool.fdvUsd), "CoinGecko top pools", poolEndpoint, poolHref));
    if (topPool.marketCapUsd != null) {
      add("price", figure("Market cap", usd(topPool.marketCapUsd), "CoinGecko top pools", poolEndpoint, poolHref));
    }
    if (ratio != null) {
      add(
        "price",
        figure(
          "FDV ÷ deepest pool",
          multiple(ratio),
          "Calculated from CoinGecko FDV and pool reserve",
          poolEndpoint,
          poolHref,
        ),
      );
    }
  }
  if (solResult.data != null) {
    add("price", figure("SOL price", usd(solResult.data), "CoinGecko simple price", priceEndpoint, coinGeckoCoin("solana")));
  }
  if (token?.gtScore != null) {
    add(
      "price",
      figure(
        "GeckoTerminal score (not our verdict)",
        token.gtScore.toFixed(0),
        "CoinGecko token info",
        infoEndpoint,
        tokenHref,
      ),
    );
  }

  const checks: Check[] = reading.checks.map((check) => ({
    ...check,
    figures: figures.get(check.id) ?? [],
  }));

  const displayName = token?.isNsfw
    ? "Name hidden"
    : cleanLabel(token?.name) || cleanLabel(topPool?.name) || "Unknown token";
  const displaySymbol = token?.isNsfw ? "—" : cleanLabel(token?.symbol) || "—";

  return {
    ok: true,
    partial: Boolean(infoResult.error || poolsResult.error || (topPool != null && tape == null)),
    mint,
    fetchedAt,
    mode: status.mode,
    modeLabel: status.modeLabel,
    stance: reading.stance,
    headline: reading.headline,
    detail: reading.detail,
    token: {
      name: displayName,
      symbol: displaySymbol,
      imageUrl: token?.isNsfw ? null : token?.imageUrl ?? null,
      coingeckoCoinId: token?.coingeckoCoinId ?? null,
      description: token?.isNsfw ? null : clip(token?.description ?? null),
      gtScore: token?.gtScore ?? null,
      gtVerified: token?.gtVerified ?? null,
      isNsfw: token?.isNsfw ?? false,
      nameWasSpoofed: token?.nameWasSpoofed ?? false,
      websites: (token?.websites ?? []).map(safeHttp).filter((url): url is string => Boolean(url)).slice(0, 3),
      twitter: token?.twitter ? token.twitter.replace(/^@/, "") : null,
      tokenHref,
      coinHref,
    },
    checks,
    pools: pools.slice(0, 3).map((pool) => ({
      ...pool,
      href: geckoTerminalPool(pool.address),
      subjectMint: subjectMint(pool),
    })),
    tape,
    topHolders: holdersResult.data,
    solPriceUsd: solResult.data,
    notices: dedupe(notices),
    calls,
    error: null,
  };
}

function clip(value: string | null): string | null {
  if (!value) return null;
  const clean = value.replace(/\s+/g, " ").trim();
  if (clean.length <= 280) return clean;
  return `${clean.slice(0, 277)}…`;
}

function dedupe(items: string[]): string[] {
  return [...new Set(items.filter(Boolean))];
}
