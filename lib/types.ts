export type ApiMode = "public" | "pro" | "demo";

export interface CallResult<T> {
  data: T | null;
  endpoint: string;
  error: string | null;
  status: number | null;
}

export type Level = "pass" | "warn" | "fail" | "unknown";

export type Stance = "clear" | "caution" | "avoid" | "incomplete";

export interface TxCounts {
  buys: number;
  sells: number;
  buyers: number | null;
  sellers: number | null;
  uniqueTraders: number | null;
}

export interface Figure {
  label: string;
  value: string;
  sourceLabel: string;
  endpoint: string;
  href?: string;
}

export interface Check {
  id: string;
  title: string;
  sentence: string;
  level: Level;
  figures: Figure[];
}

export interface SourceCall {
  label: string;
  endpoint: string;
  status: number | null;
  ok: boolean;
  note?: string;
}

export interface NormalizedPool {
  address: string;
  name: string | null;
  dex: string | null;
  baseMint: string | null;
  quoteMint: string | null;
  reserveUsd: number | null;
  createdAt: string | null;
  priceUsd: number | null;
  priceNative: number | null;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  volume24hUsd: number | null;
  priceChangeH1: number | null;
  priceChangeH24: number | null;
  txH1: TxCounts | null;
  txH24: TxCounts | null;
}

export interface NormalizedToken {
  address: string;
  name: string | null;
  symbol: string | null;
  decimals: number | null;
  imageUrl: string | null;
  coingeckoCoinId: string | null;
  description: string | null;
  gtScore: number | null;
  gtVerified: boolean | null;
  mintAuthority: string | null;
  mintAuthorityKnown: boolean;
  freezeAuthority: string | null;
  freezeAuthorityKnown: boolean;
  honeypot: "yes" | "no" | "unknown";
  isNsfw: boolean;
  nameWasSpoofed: boolean;
  holdersCount: number | null;
  holdersKnown: boolean;
  top10Pct: number | null;
  band11to20Pct: number | null;
  band21to40Pct: number | null;
  restPct: number | null;
  holdersUpdated: string | null;
  developerAddress: string | null;
  developerHoldingPct: number | null;
  launchpadCompleted: boolean | null;
  launchpadGraduationPct: number | null;
  totalReserveUsd: number | null;
  websites: string[];
  twitter: string | null;
}

export interface TapeTrade {
  kind: "buy" | "sell" | "unknown";
  volumeUsd: number | null;
  timestamp: string | null;
  txHash: string | null;
  wallet: string | null;
  anomalous: boolean;
}

export interface TapeSummary {
  sample: number;
  buys: number;
  sells: number;
  buyVolumeUsd: number;
  sellVolumeUsd: number;
  anomalousSkipped: number;
  trades: TapeTrade[];
}

export interface TopHolderRow {
  rank: number;
  address: string | null;
  percentage: number | null;
  valueUsd: number | null;
}

export interface DiscoverCard {
  poolAddress: string;
  poolName: string;
  dex: string | null;
  mint: string;
  reserveUsd: number | null;
  createdAt: string | null;
  priceChangeH24: number | null;
  volume24hUsd: number | null;
  poolHref: string;
}

export interface DiscoverResponse {
  mode: ApiMode;
  modeLabel: string;
  fetchedAt: string;
  trending: DiscoverCard[];
  newest: DiscoverCard[];
  notices: string[];
  calls: SourceCall[];
  error: string | null;
}

export interface Report {
  ok: boolean;
  partial: boolean;
  mint: string;
  fetchedAt: string;
  mode: ApiMode;
  modeLabel: string;
  stance: Stance | null;
  headline: string;
  detail: string;
  token: {
    name: string;
    symbol: string;
    imageUrl: string | null;
    coingeckoCoinId: string | null;
    description: string | null;
    gtScore: number | null;
    gtVerified: boolean | null;
    isNsfw: boolean;
    nameWasSpoofed: boolean;
    websites: string[];
    twitter: string | null;
    tokenHref: string;
    coinHref: string | null;
  } | null;
  checks: Check[];
  pools: Array<NormalizedPool & { href: string; subjectMint: string | null }>;
  tape: TapeSummary | null;
  topHolders: TopHolderRow[] | null;
  solPriceUsd: number | null;
  notices: string[];
  calls: SourceCall[];
  error: string | null;
}

export interface HoldingRow {
  mint: string;
  amount: number;
  decimals: number;
  widelyTraded: string | null;
}

export interface HoldingsResponse {
  address: string;
  cluster: "mainnet-beta" | "devnet";
  rpcHost: string;
  sol: number | null;
  tokens: HoldingRow[];
  hiddenDust: number;
  truncated: boolean;
  totalNonZero: number;
  error: string | null;
}
