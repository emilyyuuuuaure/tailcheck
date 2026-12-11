import { cleanLabel, hasHiddenBidi, num, titleId } from "./format";
import { geckoTerminalPool } from "./links";
import { isQuoteMint as quoteMint } from "./majors";
import type {
  ApiMode,
  CallResult,
  DiscoverCard,
  NormalizedPool,
  NormalizedToken,
  SourceCall,
  TapeSummary,
  TapeTrade,
  TopHolderRow,
  TxCounts,
} from "./types";

interface ResolvedApi {
  mode: ApiMode;
  modeLabel: string;
  onchainBase: string;
  priceBase: string;
  headers: Record<string, string>;
  priceHeaders: Record<string, string>;
  paidExtras: boolean;
  authError: string | null;
}

type Json = Record<string, unknown>;

const cache = new Map<string, { expires: number; value: CallResult<unknown> }>();
let resolved: Promise<ResolvedApi> | null = null;
let publicChain: Promise<void> = Promise.resolve();

const PUBLIC_ONCHAIN = "https://api.geckoterminal.com/api/v2";
const PUBLIC_PRICE = "https://api.coingecko.com/api/v3";
const PRO_ROOT = "https://pro-api.coingecko.com/api/v3";
const DEMO_ROOT = "https://api.coingecko.com/api/v3";

function endpointOf(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.pathname}${parsed.search}`.replace("/api/v3", "").replace("/api/v2", "") || parsed.pathname;
  } catch {
    return url;
  }
}

function gatePublic<T>(fn: () => Promise<T>, mode: ApiMode): Promise<T> {
  if (mode !== "public") return fn();
  const run = publicChain.then(fn, fn);
  publicChain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function ping(url: string, headers: Record<string, string>): Promise<number | null> {
  try {
    const response = await fetch(url, {
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });
    return response.status;
  } catch {
    return null;
  }
}

function proConfig(key: string): ResolvedApi {
  return {
    mode: "pro",
    modeLabel: "CoinGecko Analyst/Pro API",
    onchainBase: `${PRO_ROOT}/onchain`,
    priceBase: PRO_ROOT,
    headers: { Accept: "application/json", "x-cg-pro-api-key": key },
    priceHeaders: { Accept: "application/json", "x-cg-pro-api-key": key },
    paidExtras: true,
    authError: null,
  };
}

function demoConfig(key: string): ResolvedApi {
  return {
    mode: "demo",
    modeLabel: "CoinGecko Demo API",
    onchainBase: `${DEMO_ROOT}/onchain`,
    priceBase: DEMO_ROOT,
    headers: { Accept: "application/json", "x-cg-demo-api-key": key },
    priceHeaders: { Accept: "application/json", "x-cg-demo-api-key": key },
    paidExtras: false,
    authError: null,
  };
}

function publicConfig(): ResolvedApi {
  return {
    mode: "public",
    modeLabel: "Public CoinGecko / GeckoTerminal API",
    onchainBase: PUBLIC_ONCHAIN,
    priceBase: PUBLIC_PRICE,
    headers: { Accept: "application/json" },
    priceHeaders: { Accept: "application/json" },
    paidExtras: false,
    authError: null,
  };
}

async function resolveApi(): Promise<ResolvedApi> {
  const key = process.env.COINGECKO_API_KEY?.trim() ?? "";
  if (!key) return publicConfig();

  const proStatus = await ping(`${PRO_ROOT}/ping`, { Accept: "application/json", "x-cg-pro-api-key": key });
  if (proStatus != null && proStatus < 400) return proConfig(key);
  if (proStatus === 401 || proStatus === 403) {
    const demoStatus = await ping(`${DEMO_ROOT}/ping`, {
      Accept: "application/json",
      "x-cg-demo-api-key": key,
    });
    if (demoStatus != null && demoStatus < 400) return demoConfig(key);
    return {
      ...proConfig(key),
      authError:
        "CoinGecko rejected COINGECKO_API_KEY on the Pro host and the Demo host. Remove the key to use the public endpoints.",
    };
  }
  return proConfig(key);
}

export function getApi(): Promise<ResolvedApi> {
  if (!resolved) {
    resolved = resolveApi().catch((error: unknown) => {
      resolved = null;
      throw error;
    });
  }
  return resolved;
}

function errorMessage(status: number, body: string): string {
  if (status === 429) {
    return "CoinGecko rate limit reached. The public API allows only a few calls a minute. Wait and try again.";
  }
  if (status === 404) return "CoinGecko has no listing for this request.";
  if (status === 401 || status === 403) {
    const lower = body.toLowerCase();
    if (lower.includes("analyst") || lower.includes("upgrade") || lower.includes("plan")) {
      return "This CoinGecko endpoint needs an Analyst plan or above.";
    }
    return "CoinGecko refused this request. Check the API key or plan.";
  }
  return `CoinGecko returned HTTP ${status}.`;
}

async function callJson(url: string, headers: Record<string, string>, mode: ApiMode): Promise<CallResult<Json>> {
  const endpoint = endpointOf(url);
  const cacheKey = `${mode}:${url}`;
  const hit = cache.get(cacheKey);
  if (hit && hit.expires > Date.now()) return hit.value as CallResult<Json>;

  const execute = async (): Promise<CallResult<Json>> => {
    try {
      const response = await fetch(url, {
        headers,
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      });
      const text = await response.text();
      let json: Json = {};
      if (text) {
        try {
          json = JSON.parse(text) as Json;
        } catch {
          json = {};
        }
      }
      if (!response.ok) {
        return {
          data: null,
          endpoint,
          error: errorMessage(response.status, text),
          status: response.status,
        };
      }
      return { data: json, endpoint, error: null, status: response.status };
    } catch {
      return {
        data: null,
        endpoint,
        error: "Could not reach CoinGecko.",
        status: null,
      };
    }
  };

  const value = await gatePublic(execute, mode);
  const ttl = value.error ? (value.status === 429 ? 15_000 : 20_000) : 120_000;
  cache.set(cacheKey, { expires: Date.now() + ttl, value });
  return value;
}

function toCall<T>(result: CallResult<Json>, data: T | null, error?: string | null): CallResult<T> {
  return {
    data,
    endpoint: result.endpoint,
    error: error ?? result.error,
    status: result.status,
  };
}

export function asCallRecord(result: CallResult<unknown>, label: string, note?: string): SourceCall {
  return {
    label,
    endpoint: result.endpoint,
    status: result.status,
    ok: result.error == null && result.data != null,
    note: note ?? result.error ?? undefined,
  };
}

function mintFromId(id: unknown): string | null {
  if (typeof id !== "string") return null;
  const split = id.indexOf("_");
  if (split === -1) return null;
  const mint = id.slice(split + 1);
  return mint || null;
}

function relId(pool: Json, key: string): string | null {
  const relationships = pool.relationships;
  if (!relationships || typeof relationships !== "object") return null;
  const rel = (relationships as Json)[key];
  if (!rel || typeof rel !== "object") return null;
  const data = (rel as Json).data;
  if (!data || typeof data !== "object") return null;
  const id = (data as Json).id;
  return typeof id === "string" ? id : null;
}

function txCounts(value: unknown): TxCounts | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Json;
  const buys = num(row.buys);
  const sells = num(row.sells);
  if (buys == null || sells == null) return null;
  return {
    buys,
    sells,
    buyers: num(row.buyers),
    sellers: num(row.sellers),
    uniqueTraders: num(row.unique_traders),
  };
}

function change(value: unknown, key: string): number | null {
  if (!value || typeof value !== "object") return null;
  return num((value as Json)[key]);
}

function volume24(value: unknown): number | null {
  if (value && typeof value === "object") return num((value as Json).h24);
  return num(value);
}

export function parsePool(raw: unknown): NormalizedPool | null {
  if (!raw || typeof raw !== "object") return null;
  const item = raw as Json;
  const attributes = item.attributes;
  if (!attributes || typeof attributes !== "object") return null;
  const attrs = attributes as Json;
  const address = typeof attrs.address === "string" ? attrs.address : null;
  if (!address) return null;
  const transactions = attrs.transactions;
  const txRoot = transactions && typeof transactions === "object" ? (transactions as Json) : {};
  const dexId = relId(item, "dex");
  return {
    address,
    name: typeof attrs.name === "string" ? attrs.name : null,
    dex: dexId ? (dexId.split("_").pop() ?? dexId) : null,
    baseMint: mintFromId(relId(item, "base_token")),
    quoteMint: mintFromId(relId(item, "quote_token")),
    reserveUsd: num(attrs.reserve_in_usd),
    createdAt: typeof attrs.pool_created_at === "string" ? attrs.pool_created_at : null,
    priceUsd: num(attrs.base_token_price_usd) ?? num(attrs.token_price_usd) ?? num(attrs.price_usd),
    priceNative: num(attrs.base_token_price_native_currency),
    fdvUsd: num(attrs.fdv_usd),
    marketCapUsd: num(attrs.market_cap_usd),
    volume24hUsd: volume24(attrs.volume_usd),
    priceChangeH1: change(attrs.price_change_percentage, "h1"),
    priceChangeH24: change(attrs.price_change_percentage, "h24"),
    txH1: txCounts(txRoot.h1),
    txH24: txCounts(txRoot.h24),
  };
}

function parsePoolList(json: Json | null): NormalizedPool[] {
  if (!json) return [];
  const data = json.data;
  if (!Array.isArray(data)) return [];
  return data.map(parsePool).filter((pool): pool is NormalizedPool => pool != null);
}

function honeypotOf(value: unknown): "yes" | "no" | "unknown" {
  if (value === true) return "yes";
  if (value === false) return "no";
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (normalized === "true" || normalized === "yes") return "yes";
    if (normalized === "false" || normalized === "no") return "no";
  }
  return "unknown";
}

function authorityField(attrs: Json, key: string): { known: boolean; value: string | null } {
  if (!(key in attrs)) return { known: false, value: null };
  const raw = attrs[key];
  if (raw == null) return { known: true, value: null };
  return { known: true, value: String(raw) };
}

export function parseToken(json: Json | null, mint: string): NormalizedToken | null {
  const data = json?.data;
  if (!data || typeof data !== "object") return null;
  const attributes = (data as Json).attributes;
  if (!attributes || typeof attributes !== "object") return null;
  const attrs = attributes as Json;
  const holders = attrs.holders && typeof attrs.holders === "object" ? (attrs.holders as Json) : null;
  const distribution =
    holders?.distribution_percentage && typeof holders.distribution_percentage === "object"
      ? (holders.distribution_percentage as Json)
      : null;
  const launch =
    attrs.launchpad_details && typeof attrs.launchpad_details === "object"
      ? (attrs.launchpad_details as Json)
      : null;
  const name = typeof attrs.name === "string" ? attrs.name : null;
  const websites = Array.isArray(attrs.websites)
    ? attrs.websites.filter((item): item is string => typeof item === "string")
    : [];
  const mintAuthority = authorityField(attrs, "mint_authority");
  const freezeAuthority = authorityField(attrs, "freeze_authority");
  return {
    address: typeof attrs.address === "string" ? attrs.address : mint,
    name,
    symbol: typeof attrs.symbol === "string" ? attrs.symbol : null,
    decimals: num(attrs.decimals),
    imageUrl: typeof attrs.image_url === "string" ? attrs.image_url : null,
    coingeckoCoinId: typeof attrs.coingecko_coin_id === "string" ? attrs.coingecko_coin_id : null,
    description: typeof attrs.description === "string" ? attrs.description : null,
    gtScore: num(attrs.gt_score),
    gtVerified: typeof attrs.gt_verified === "boolean" ? attrs.gt_verified : null,
    mintAuthority: mintAuthority.value,
    mintAuthorityKnown: mintAuthority.known,
    freezeAuthority: freezeAuthority.value,
    freezeAuthorityKnown: freezeAuthority.known,
    honeypot: "is_honeypot" in attrs ? honeypotOf(attrs.is_honeypot) : "unknown",
    isNsfw: attrs.is_nsfw === true,
    nameWasSpoofed: hasHiddenBidi(name) || hasHiddenBidi(typeof attrs.symbol === "string" ? attrs.symbol : null),
    holdersCount: holders ? num(holders.count) : null,
    holdersKnown: holders != null,
    top10Pct: distribution ? num(distribution.top_10) : null,
    band11to20Pct: distribution ? num(distribution["11_20"] ?? distribution["11_30"]) : null,
    band21to40Pct: distribution ? num(distribution["21_40"] ?? distribution["31_50"]) : null,
    restPct: distribution ? num(distribution.rest) : null,
    holdersUpdated: holders && typeof holders.last_updated === "string" ? holders.last_updated : null,
    developerAddress: typeof attrs.developer_address === "string" ? attrs.developer_address : null,
    developerHoldingPct: num(attrs.developer_holding_percentage),
    launchpadCompleted: launch && typeof launch.completed === "boolean" ? launch.completed : null,
    launchpadGraduationPct: launch ? num(launch.graduation_percentage) : null,
    totalReserveUsd: num(attrs.total_reserve_in_usd),
    websites,
    twitter: typeof attrs.twitter_handle === "string" ? attrs.twitter_handle : null,
  };
}

function parseTrades(json: Json | null): TapeSummary | null {
  const data = json?.data;
  if (!Array.isArray(data)) return null;
  let anomalousSkipped = 0;
  const kept: TapeTrade[] = [];
  for (const item of data) {
    if (!item || typeof item !== "object") continue;
    const attributes = (item as Json).attributes;
    if (!attributes || typeof attributes !== "object") continue;
    const attrs = attributes as Json;
    const anomalous = attrs.is_anomalous === true;
    if (anomalous) {
      anomalousSkipped += 1;
      continue;
    }
    const kind = attrs.kind === "buy" || attrs.kind === "sell" ? attrs.kind : "unknown";
    kept.push({
      kind,
      volumeUsd: num(attrs.volume_in_usd),
      timestamp: typeof attrs.block_timestamp === "string" ? attrs.block_timestamp : null,
      txHash: typeof attrs.tx_hash === "string" ? attrs.tx_hash : null,
      wallet: typeof attrs.tx_from_address === "string" ? attrs.tx_from_address : null,
      anomalous: false,
    });
    if (kept.length >= 30) break;
  }
  const buys = kept.filter((trade) => trade.kind === "buy");
  const sells = kept.filter((trade) => trade.kind === "sell");
  const sum = (rows: TapeTrade[]) => rows.reduce((total, trade) => total + (trade.volumeUsd ?? 0), 0);
  return {
    sample: kept.length,
    buys: buys.length,
    sells: sells.length,
    buyVolumeUsd: sum(buys),
    sellVolumeUsd: sum(sells),
    anomalousSkipped,
    trades: kept.slice(0, 8),
  };
}

function parseHolders(json: Json | null): TopHolderRow[] | null {
  if (!json) return null;
  const data = json.data;
  const buckets: unknown[] = [];
  if (data && typeof data === "object" && !Array.isArray(data)) {
    const attributes = (data as Json).attributes;
    if (attributes && typeof attributes === "object") {
      const holders = (attributes as Json).holders;
      if (Array.isArray(holders)) buckets.push(...holders);
    }
  }
  if (Array.isArray(data)) buckets.push(...data);
  if (!buckets.length) return null;
  const rows: TopHolderRow[] = [];
  buckets.forEach((item, index) => {
    if (!item || typeof item !== "object") return;
    const record = item as Json;
    const attributes =
      record.attributes && typeof record.attributes === "object" ? (record.attributes as Json) : record;
    const percentage = num(attributes.percentage ?? attributes.percent);
    if (percentage == null && num(attributes.value) == null) return;
    const address =
      typeof attributes.address === "string"
        ? attributes.address
        : typeof attributes.account === "string"
          ? attributes.account
          : null;
    rows.push({
      rank: num(attributes.rank) ?? index + 1,
      address,
      percentage,
      valueUsd: num(attributes.value ?? attributes.value_usd ?? attributes.amount_usd),
    });
  });
  return rows.length ? rows.slice(0, 8) : null;
}

export function subjectMint(pool: NormalizedPool): string | null {
  if (pool.baseMint && !quoteMint(pool.baseMint)) return pool.baseMint;
  if (pool.quoteMint && !quoteMint(pool.quoteMint)) return pool.quoteMint;
  return pool.baseMint ?? pool.quoteMint;
}

export function toCard(pool: NormalizedPool): DiscoverCard | null {
  const mint = subjectMint(pool);
  if (!mint) return null;
  return {
    poolAddress: pool.address,
    poolName: cleanLabel(pool.name) || "Unnamed pool",
    dex: pool.dex ? titleId(pool.dex) : null,
    mint,
    reserveUsd: pool.reserveUsd,
    createdAt: pool.createdAt,
    priceChangeH24: pool.priceChangeH24,
    volume24hUsd: pool.volume24hUsd,
    poolHref: geckoTerminalPool(pool.address),
  };
}

async function onchain(path: string): Promise<{ api: ResolvedApi; result: CallResult<Json> }> {
  const api = await getApi();
  if (api.authError) {
    return {
      api,
      result: { data: null, endpoint: path, error: api.authError, status: 401 },
    };
  }
  const result = await callJson(`${api.onchainBase}${path}`, api.headers, api.mode);
  return { api, result };
}

export async function fetchTokenInfo(mint: string): Promise<CallResult<NormalizedToken>> {
  const { result } = await onchain(`/networks/solana/tokens/${encodeURIComponent(mint)}/info`);
  if (result.error || !result.data) return toCall<NormalizedToken>(result, null);
  const token = parseToken(result.data, mint);
  if (!token) {
    return toCall<NormalizedToken>(result, null, "CoinGecko returned token info in an unexpected shape.");
  }
  return toCall(result, token);
}

export async function fetchPools(mint: string): Promise<CallResult<NormalizedPool[]>> {
  const { result } = await onchain(`/networks/solana/tokens/${encodeURIComponent(mint)}/pools?page=1`);
  if (result.error || !result.data) return toCall<NormalizedPool[]>(result, null);
  return toCall(result, parsePoolList(result.data));
}

export async function fetchTrades(pool: string): Promise<CallResult<TapeSummary>> {
  const { result } = await onchain(`/networks/solana/pools/${encodeURIComponent(pool)}/trades`);
  if (result.error || !result.data) return toCall<TapeSummary>(result, null);
  const tape = parseTrades(result.data);
  if (!tape) return toCall<TapeSummary>(result, null, "CoinGecko returned trades in an unexpected shape.");
  return toCall(result, tape);
}

export async function fetchTrending(): Promise<CallResult<NormalizedPool[]>> {
  const api = await getApi();
  const query = api.mode === "public" ? "?page=1" : "?include=base_token,quote_token,dex&duration=24h&page=1";
  const { result } = await onchain(`/networks/solana/trending_pools${query}`);
  if (result.error || !result.data) return toCall<NormalizedPool[]>(result, null);
  return toCall(result, parsePoolList(result.data));
}

export async function fetchNewest(): Promise<CallResult<NormalizedPool[]> & { notice: string | null }> {
  const api = await getApi();
  if (api.paidExtras && !api.authError) {
    const mega = await onchain(
      "/pools/megafilter?networks=solana&sort=pool_created_at_desc&page=1",
    );
    if (!mega.result.error && mega.result.data) {
      return { ...toCall(mega.result, parsePoolList(mega.result.data)), notice: null };
    }
    const fallback = await onchain("/networks/solana/new_pools?page=1");
    const notice =
      "Pools Megafilter did not respond, so newest pools come from the new-pools feed. " +
      (mega.result.error ?? "");
    if (fallback.result.error || !fallback.result.data) {
      return { ...toCall<NormalizedPool[]>(fallback.result, null), notice };
    }
    return { ...toCall(fallback.result, parsePoolList(fallback.result.data)), notice };
  }
  const { result } = await onchain("/networks/solana/new_pools?page=1");
  const notice =
    "Newest pools use the public new-pools feed. Pools Megafilter, which can filter by age and liquidity, needs a CoinGecko Analyst plan or above.";
  if (result.error || !result.data) return { ...toCall<NormalizedPool[]>(result, null), notice };
  return { ...toCall(result, parsePoolList(result.data)), notice };
}

export async function fetchTopHolders(
  mint: string,
): Promise<CallResult<TopHolderRow[]> & { skipped: string | null }> {
  const api = await getApi();
  if (!api.paidExtras) {
    return {
      data: null,
      endpoint: `/networks/solana/tokens/${mint}/top_holders`,
      error: null,
      status: null,
      skipped:
        "The top-holder wallet list is a CoinGecko Analyst endpoint. This check uses the holder distribution from token info instead.",
    };
  }
  const { result } = await onchain(
    `/networks/solana/tokens/${encodeURIComponent(mint)}/top_holders?holders=10`,
  );
  if (result.error) {
    return { ...toCall<TopHolderRow[]>(result, null), skipped: result.error };
  }
  const rows = parseHolders(result.data);
  if (!rows) {
    return {
      ...toCall<TopHolderRow[]>(result, null, "CoinGecko did not return a readable top-holder list."),
      skipped: "CoinGecko did not return a readable top-holder list.",
    };
  }
  return { ...toCall(result, rows), skipped: null };
}

export async function fetchSolPrice(): Promise<CallResult<number>> {
  const api = await getApi();
  if (api.authError) {
    return { data: null, endpoint: "/simple/price?ids=solana&vs_currencies=usd", error: api.authError, status: 401 };
  }
  const url = `${api.priceBase}/simple/price?ids=solana&vs_currencies=usd`;
  const result = await callJson(url, api.priceHeaders, api.mode);
  if (result.error || !result.data) return toCall<number>(result, null);
  const solana = result.data.solana;
  const price = solana && typeof solana === "object" ? num((solana as Json).usd) : null;
  if (price == null) return toCall<number>(result, null, "CoinGecko did not return a SOL price.");
  return toCall(result, price);
}

export async function apiStatus(): Promise<Pick<ResolvedApi, "mode" | "modeLabel" | "paidExtras" | "authError">> {
  const api = await getApi();
  return {
    mode: api.mode,
    modeLabel: api.modeLabel,
    paidExtras: api.paidExtras,
    authError: api.authError,
  };
}
