import { hoursSince, pct, share, usd } from "./format";
import type { Level, Stance, TxCounts } from "./types";

export const THRESHOLDS = {
  liquidityFailUsd: 2_000,
  liquidityWarnUsd: 20_000,
  ageFreshHours: 6,
  ageWarnHours: 48,
  top10Fail: 80,
  top10Warn: 55,
  devFail: 40,
  devWarn: 20,
  sellFailShare: 0.75,
  sellFailMinPrints: 12,
  sellWarnShare: 0.65,
  sellWarnMinPrints: 40,
  quietPrints: 6,
  dumpWarnPct: -75,
  fdvMultipleWarn: 250,
  fdvWarnOnlyBelowReserveUsd: 100_000,
} as const;

export interface ReadingCheck {
  id: string;
  title: string;
  sentence: string;
  level: Level;
}

const KNOWN_MINTS: Record<string, string> = {
  SOL: "So11111111111111111111111111111111111111112",
  WSOL: "So11111111111111111111111111111111111111112",
  USDC: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  USDT: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
  BONK: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
};

export interface StanceInput {
  now: number;
  mint: string;
  symbol: string | null;
  mintAuthority: string | null;
  mintAuthorityKnown: boolean;
  freezeAuthority: string | null;
  freezeAuthorityKnown: boolean;
  honeypot: "yes" | "no" | "unknown";
  poolsKnown: boolean;
  poolCount: number;
  reserveUsd: number | null;
  poolCreatedAt: string | null;
  launchpadCompleted: boolean | null;
  top10Pct: number | null;
  holdersKnown: boolean;
  holdersCount: number | null;
  developerHoldingPct: number | null;
  txH1: TxCounts | null;
  txH24: TxCounts | null;
  tape: { buys: number; sells: number } | null;
  priceUsd: number | null;
  priceChangeH24: number | null;
  fdvUsd: number | null;
}

export interface Reading {
  stance: Stance;
  headline: string;
  detail: string;
  checks: ReadingCheck[];
}

const FAIL_PRIORITY = ["impersonation", "honeypot", "mint", "freeze", "liquidity", "holders", "activity", "age", "price"];
const CRITICAL = new Set(["mint", "freeze", "liquidity", "holders", "activity", "price"]);

function cleanSymbol(value: string | null): string | null {
  if (!value) return null;
  const cleaned = value.replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, "").trim().toUpperCase();
  return cleaned || null;
}

function authorityState(known: boolean, value: string | null): "revoked" | "active" | "unknown" {
  if (!known) return "unknown";
  if (value == null) return "revoked";
  const normalized = value.trim().toLowerCase();
  if (
    normalized === "" ||
    normalized === "no" ||
    normalized === "none" ||
    normalized === "null" ||
    normalized === "false"
  ) {
    return "revoked";
  }
  return "active";
}

function worse(a: Level, b: Level): Level {
  const rank: Record<Level, number> = { unknown: 0, pass: 1, warn: 2, fail: 3 };
  if (a === "unknown") return b;
  if (b === "unknown") return a;
  return rank[a] >= rank[b] ? a : b;
}

function countSplit(counts: { buys: number; sells: number } | null): { total: number; sellShare: number } | null {
  if (!counts) return null;
  const total = counts.buys + counts.sells;
  if (total <= 0) return { total: 0, sellShare: 0 };
  return { total, sellShare: counts.sells / total };
}

function pressureSentence(
  counts: { buys: number; sells: number },
  windowLabel: string,
): { level: Level; sentence: string } | null {
  const stats = countSplit(counts);
  if (!stats) return null;
  if (stats.total === 0) {
    return {
      level: "warn",
      sentence: `CoinGecko recorded no buys or sells ${windowLabel}. A price with no trading is easy to fake.`,
    };
  }
  if (stats.total >= THRESHOLDS.sellFailMinPrints && stats.sellShare >= THRESHOLDS.sellFailShare) {
    return {
      level: "fail",
      sentence: `${windowLabel[0].toUpperCase()}${windowLabel.slice(1)}, most swaps were sells (${counts.sells} sells, ${counts.buys} buys).`,
    };
  }
  if (stats.total >= THRESHOLDS.sellWarnMinPrints && stats.sellShare >= THRESHOLDS.sellWarnShare) {
    return {
      level: "warn",
      sentence: `${windowLabel[0].toUpperCase()}${windowLabel.slice(1)}, selling outweighed buying (${counts.sells} sells, ${counts.buys} buys).`,
    };
  }
  if (stats.total < THRESHOLDS.quietPrints) {
    return {
      level: "warn",
      sentence: `Only ${stats.total} swaps ${windowLabel}. That is too quiet to trust the price on screen.`,
    };
  }
  return {
    level: "pass",
    sentence: `${windowLabel[0].toUpperCase()}${windowLabel.slice(1)}, buys and sells are not one-sided (${counts.buys} buys, ${counts.sells} sells).`,
  };
}

export function buildReading(input: StanceInput): Reading {
  const checks: ReadingCheck[] = [];

  const symbolKey = cleanSymbol(input.symbol);
  const expectedMint = symbolKey ? KNOWN_MINTS[symbolKey] : undefined;
  if (!symbolKey) {
    checks.push({
      id: "impersonation",
      title: "Is the symbol pretending to be a known token?",
      level: "unknown",
      sentence: "CoinGecko did not return a symbol, so a lookalike check could not be made.",
    });
  } else if (expectedMint && expectedMint !== input.mint) {
    checks.push({
      id: "impersonation",
      title: "Is the symbol pretending to be a known token?",
      level: "fail",
      sentence: `The symbol is ${symbolKey}, but this mint is not the widely traded ${symbolKey}. It can be a lookalike.`,
    });
  } else if (expectedMint) {
    checks.push({
      id: "impersonation",
      title: "Is the symbol pretending to be a known token?",
      level: "pass",
      sentence: `This is the widely traded ${symbolKey} mint.`,
    });
  } else {
    checks.push({
      id: "impersonation",
      title: "Is the symbol pretending to be a known token?",
      level: "pass",
      sentence: `The symbol ${symbolKey} is not using the name of SOL, USDC, USDT, or BONK.`,
    });
  }

  const mint = authorityState(input.mintAuthorityKnown, input.mintAuthority);
  checks.push({
    id: "mint",
    title: "Can someone create more tokens?",
    level: mint === "unknown" ? "unknown" : mint === "active" ? "fail" : "pass",
    sentence:
      mint === "unknown"
        ? "CoinGecko did not say whether mint authority is still on."
        : mint === "active"
          ? "Someone can still create more of this token. A swap can be diluted after you buy."
          : "Minting is switched off. Nobody can print more supply from this authority.",
  });

  const freeze = authorityState(input.freezeAuthorityKnown, input.freezeAuthority);
  checks.push({
    id: "freeze",
    title: "Can wallets be frozen?",
    level: freeze === "unknown" ? "unknown" : freeze === "active" ? "fail" : "pass",
    sentence:
      freeze === "unknown"
        ? "CoinGecko did not say whether a freeze authority is still on."
        : freeze === "active"
          ? "A freeze authority can stop wallets from moving this token."
          : "Freeze is switched off. Wallets cannot be locked by a freeze authority.",
  });

  checks.push({
    id: "honeypot",
    title: "Does CoinGecko call it a honeypot?",
    level: input.honeypot === "yes" ? "fail" : input.honeypot === "no" ? "pass" : "unknown",
    sentence:
      input.honeypot === "yes"
        ? "CoinGecko flags this token as a honeypot. Buying can be easier than selling."
        : input.honeypot === "no"
          ? "CoinGecko does not flag this token as a honeypot."
          : "CoinGecko has not classified honeypot status. Treat that as unknown, not as a pass.",
  });

  if (!input.poolsKnown) {
    checks.push({
      id: "liquidity",
      title: "Is there real money in the pool?",
      level: "unknown",
      sentence: "CoinGecko did not return pool liquidity, so this check is blank.",
    });
  } else if (input.poolCount === 0) {
    checks.push({
      id: "liquidity",
      title: "Is there real money in the pool?",
      level: "fail",
      sentence: "CoinGecko returned no pools. There is nowhere shown to swap this token.",
    });
  } else if (input.reserveUsd == null) {
    checks.push({
      id: "liquidity",
      title: "Is there real money in the pool?",
      level: "unknown",
      sentence: "CoinGecko listed a pool but did not give its cash value.",
    });
  } else if (input.reserveUsd < THRESHOLDS.liquidityFailUsd) {
    checks.push({
      id: "liquidity",
      title: "Is there real money in the pool?",
      level: "fail",
      sentence: `The deepest pool holds ${usd(input.reserveUsd)}. That is thin. A normal swap can move the price hard, and the pool can vanish.`,
    });
  } else if (input.reserveUsd < THRESHOLDS.liquidityWarnUsd) {
    checks.push({
      id: "liquidity",
      title: "Is there real money in the pool?",
      level: "warn",
      sentence: `The deepest pool holds ${usd(input.reserveUsd)}. That can absorb a tiny swap and not much more.`,
    });
  } else {
    checks.push({
      id: "liquidity",
      title: "Is there real money in the pool?",
      level: "pass",
      sentence: `The deepest pool holds ${usd(input.reserveUsd)}. There is real cash behind the price.`,
    });
  }

  const ageHours = hoursSince(input.poolCreatedAt, input.now);
  let ageLevel: Level = "unknown";
  let ageSentence = "CoinGecko did not give a pool creation time.";
  if (!input.poolsKnown) {
    ageLevel = "unknown";
    ageSentence = "Pool age is blank because the pool list did not load.";
  } else if (input.poolCount === 0) {
    ageLevel = "unknown";
    ageSentence = "There is no pool to date.";
  } else if (ageHours == null) {
    ageLevel = "unknown";
  } else if (ageHours < 1) {
    ageLevel = "warn";
    ageSentence = `This pool is about ${Math.max(1, Math.round(ageHours * 60))} minutes old. That is brand new.`;
  } else if (ageHours < THRESHOLDS.ageFreshHours) {
    ageLevel = "warn";
    ageSentence = `This pool is about ${Math.max(1, Math.round(ageHours))} hours old. New pools are where rushed swaps go wrong.`;
  } else if (ageHours < THRESHOLDS.ageWarnHours) {
    ageLevel = "warn";
    ageSentence = `This pool is about ${Math.round(ageHours)} hours old. It is still young.`;
  } else {
    ageLevel = "pass";
    const days = Math.round(ageHours / 24);
    ageSentence = `This pool has been around for about ${days} days.`;
  }
  if (input.launchpadCompleted === false) {
    ageLevel = worse(ageLevel, "warn");
    ageSentence = `${ageSentence} CoinGecko says it has not graduated off its bonding curve.`;
  }
  checks.push({
    id: "age",
    title: "How new is the pool?",
    level: ageLevel,
    sentence: ageSentence,
  });

  let holderLevel: Level = "unknown";
  let holderSentence = "CoinGecko did not return holder concentration.";
  if (input.top10Pct != null) {
    if (input.top10Pct >= THRESHOLDS.top10Fail) {
      holderLevel = "fail";
      holderSentence = `The top 10 wallets hold ${share(input.top10Pct, 1)} of supply. That is a very tight grip.`;
    } else if (input.top10Pct >= THRESHOLDS.top10Warn) {
      holderLevel = "warn";
      holderSentence = `The top 10 wallets hold ${share(input.top10Pct, 1)} of supply. A few sellers can move this.`;
    } else {
      holderLevel = "pass";
      holderSentence = `The top 10 wallets hold ${share(input.top10Pct, 1)} of supply. That is not extremely tight.`;
    }
  } else if (input.holdersCount != null) {
    holderSentence = `CoinGecko counts ${input.holdersCount.toLocaleString("en-US")} holders but did not say how concentrated they are.`;
  }
  if (input.developerHoldingPct != null) {
    const devLevel: Level =
      input.developerHoldingPct >= THRESHOLDS.devFail
        ? "fail"
        : input.developerHoldingPct >= THRESHOLDS.devWarn
          ? "warn"
          : "pass";
    if (devLevel === "pass") {
      if (holderLevel !== "unknown") holderLevel = worse(holderLevel, "pass");
    } else {
      holderLevel = worse(holderLevel, devLevel);
    }
    if (devLevel === "fail") {
      holderSentence = `The developer wallet still holds ${share(input.developerHoldingPct, 1)} of supply. ${holderSentence}`;
    } else if (devLevel === "warn") {
      holderSentence = `${holderSentence} The developer wallet holds ${share(input.developerHoldingPct, 1)}.`;
    }
  }
  if (input.holdersCount === 0 && input.top10Pct == null) {
    holderLevel = "warn";
    holderSentence = "CoinGecko reports zero holders.";
  }
  checks.push({
    id: "holders",
    title: "Do a few wallets hold most of it?",
    level: input.holdersKnown || input.top10Pct != null || input.developerHoldingPct != null ? holderLevel : "unknown",
    sentence: holderSentence,
  });

  const hour = input.txH1 ? pressureSentence(input.txH1, "in the last hour") : null;
  const day = input.txH24 ? pressureSentence(input.txH24, "in the last day") : null;
  const tape = input.tape ? pressureSentence(input.tape, "in the latest trades CoinGecko returned") : null;
  let activity: { level: Level; sentence: string };
  if (hour?.level === "fail") activity = hour;
  else if (day?.level === "fail") activity = day;
  else if (hour?.level === "warn") activity = hour;
  else if (day?.level === "warn") activity = day;
  else if (hour?.level === "pass" || day?.level === "pass") {
    activity = hour?.level === "pass" ? hour : day!;
  } else if (tape) {
    activity = tape;
  } else {
    activity = {
      level: "unknown",
      sentence: "CoinGecko did not return buy and sell counts, so sell pressure is blank.",
    };
  }
  checks.push({
    id: "activity",
    title: "Are people selling?",
    level: activity.level,
    sentence: activity.sentence,
  });

  const ratio =
    input.fdvUsd != null && input.reserveUsd != null && input.reserveUsd > 0
      ? input.fdvUsd / input.reserveUsd
      : null;
  let priceLevel: Level = "unknown";
  let priceSentence = "CoinGecko did not return a price.";
  if (input.priceUsd != null || input.priceChangeH24 != null || input.fdvUsd != null) {
    priceLevel = "pass";
    priceSentence = input.priceUsd != null ? `Last price on CoinGecko is ${usd(input.priceUsd)}.` : "CoinGecko returned price context without a spot price.";
    if (input.priceChangeH24 != null && input.priceChangeH24 <= THRESHOLDS.dumpWarnPct) {
      priceLevel = "warn";
      priceSentence = `The price is down ${share(Math.abs(input.priceChangeH24), 0)} in a day. That is a hard drop, not a reason by itself, but it is not quiet.`;
    } else if (
      ratio != null &&
      ratio >= THRESHOLDS.fdvMultipleWarn &&
      input.reserveUsd != null &&
      input.reserveUsd < THRESHOLDS.fdvWarnOnlyBelowReserveUsd
    ) {
      priceLevel = "warn";
      priceSentence = `Fully diluted value is about ${Math.round(ratio).toLocaleString("en-US")} times the cash in the deepest pool. The headline value is far above a thin pool.`;
    } else if (input.priceChangeH24 != null && priceLevel === "pass") {
      priceSentence = `${priceSentence} It moved ${pct(input.priceChangeH24)} in a day.`;
    }
  }
  checks.push({
    id: "price",
    title: "What is the price doing?",
    level: priceLevel,
    sentence: priceSentence,
  });

  const byId = new Map(checks.map((check) => [check.id, check]));
  const failed = FAIL_PRIORITY.map((id) => byId.get(id)).filter((check): check is ReadingCheck => !!check && check.level === "fail");
  const warned = checks.filter((check) => check.level === "warn");
  const unknownCritical = checks.filter((check) => check.level === "unknown" && CRITICAL.has(check.id));

  let stance: Stance;
  let headline: string;
  if (failed.length) {
    stance = "avoid";
    headline = `Do not swap this yet. ${failed[0].sentence}`;
  } else if (warned.length) {
    stance = "caution";
    headline = `Go slow. ${warned[0].sentence}`;
  } else if (unknownCritical.length) {
    stance = "incomplete";
    headline = "This check is unfinished, so it is not a green light.";
  } else {
    stance = "clear";
    headline = "These checks are quiet. That is not a promise about the price.";
  }

  const detailParts: string[] = [];
  if (failed.length > 1) {
    detailParts.push(`Also: ${failed.slice(1).map((check) => check.sentence).join(" ")}`);
  }
  if (stance !== "avoid" && warned.length > 1) {
    detailParts.push(warned.slice(1).map((check) => check.sentence).join(" "));
  }
  if (stance === "clear" || stance === "caution") {
    const honeypot = byId.get("honeypot");
    if (honeypot?.level === "unknown") detailParts.push(honeypot.sentence);
  }
  if (stance === "incomplete") {
    detailParts.push(
      `Still blank: ${unknownCritical.map((check) => check.title.replace(/\?$/, "").toLowerCase()).join(", ")}.`,
    );
  }
  if (stance === "clear") {
    detailParts.push("Minting is off, freeze is off, and the pool, holders, tape, and price did not trip a warning.");
  }

  return {
    stance,
    headline,
    detail: detailParts.filter(Boolean).join(" "),
    checks,
  };
}
