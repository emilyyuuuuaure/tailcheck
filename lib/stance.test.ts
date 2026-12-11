import assert from "node:assert/strict";
import test from "node:test";
import { buildReading, type StanceInput } from "./stance";

const NOW = Date.parse("2026-12-07T12:00:00Z");

function base(overrides: Partial<StanceInput> = {}): StanceInput {
  return {
    now: NOW,
    mint: "Mint111111111111111111111111111111111111111",
    symbol: "WOJAK",
    mintAuthority: "no",
    mintAuthorityKnown: true,
    freezeAuthority: "no",
    freezeAuthorityKnown: true,
    honeypot: "unknown",
    poolsKnown: true,
    poolCount: 1,
    reserveUsd: 180_000,
    poolCreatedAt: "2026-05-01T00:00:00Z",
    launchpadCompleted: true,
    top10Pct: 32,
    holdersKnown: true,
    holdersCount: 10_000,
    developerHoldingPct: 0,
    txH1: { buys: 40, sells: 35, buyers: 20, sellers: 18, uniqueTraders: 30 },
    txH24: { buys: 400, sells: 380, buyers: 100, sellers: 90, uniqueTraders: 150 },
    tape: null,
    priceUsd: 0.002,
    priceChangeH24: -4,
    fdvUsd: 2_000_000,
    ...overrides,
  };
}

test("a quiet token reads clear without inventing a pass on unknown honeypot", () => {
  const reading = buildReading(base());
  assert.equal(reading.stance, "clear");
  assert.equal(reading.checks.find((check) => check.id === "honeypot")?.level, "unknown");
  assert.match(reading.detail, /honeypot/i);
});

test("a SOL symbol on a different mint is an avoid", () => {
  const reading = buildReading(base({ symbol: "sol" }));
  assert.equal(reading.checks.find((check) => check.id === "impersonation")?.level, "fail");
  assert.equal(reading.stance, "avoid");
  assert.match(reading.headline, /lookalike/i);
});

test("the real BONK mint is not called a lookalike", () => {
  const reading = buildReading(
    base({ symbol: "BONK", mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263" }),
  );
  assert.equal(reading.checks.find((check) => check.id === "impersonation")?.level, "pass");
});

test("an active mint authority is an avoid", () => {
  const reading = buildReading(base({ mintAuthority: "MintAuth111111111111111111111111111111111" }));
  assert.equal(reading.stance, "avoid");
  assert.equal(reading.checks.find((check) => check.id === "mint")?.level, "fail");
  assert.match(reading.headline, /create more/i);
});

test("a thin pool is an avoid and the sentence uses the real reserve", () => {
  const reading = buildReading(base({ reserveUsd: 186 }));
  assert.equal(reading.stance, "avoid");
  assert.match(reading.checks.find((check) => check.id === "liquidity")?.sentence ?? "", /\$186/);
});

test("missing critical fields stay incomplete and do not invent liquidity", () => {
  const reading = buildReading(
    base({
      mintAuthorityKnown: false,
      mintAuthority: null,
      poolsKnown: false,
      poolCount: 0,
      reserveUsd: null,
      poolCreatedAt: null,
      top10Pct: null,
      holdersKnown: false,
      holdersCount: null,
      developerHoldingPct: null,
      txH1: null,
      txH24: null,
      priceUsd: null,
      priceChangeH24: null,
      fdvUsd: null,
    }),
  );
  assert.equal(reading.stance, "incomplete");
  assert.equal(reading.checks.find((check) => check.id === "liquidity")?.level, "unknown");
  assert.doesNotMatch(reading.headline, /\$/);
  assert.doesNotMatch(JSON.stringify(reading.checks), /\$[0-9]/);
});

test("a honeypot flag is an avoid even when the pool looks funded", () => {
  const reading = buildReading(base({ honeypot: "yes" }));
  assert.equal(reading.stance, "avoid");
  assert.equal(reading.checks.find((check) => check.id === "honeypot")?.level, "fail");
});

test("one-sided recent sells are an avoid", () => {
  const reading = buildReading(
    base({
      txH1: { buys: 2, sells: 20, buyers: 2, sellers: 14, uniqueTraders: 16 },
      txH24: { buys: 40, sells: 30, buyers: 20, sellers: 18, uniqueTraders: 30 },
    }),
  );
  assert.equal(reading.checks.find((check) => check.id === "activity")?.level, "fail");
  assert.equal(reading.stance, "avoid");
});

test("concentrated holders are an avoid", () => {
  const reading = buildReading(base({ top10Pct: 91 }));
  assert.equal(reading.stance, "avoid");
});

test("a young but funded pool is caution, not a hard stop", () => {
  const reading = buildReading(base({ poolCreatedAt: "2026-12-07T10:30:00Z" }));
  assert.equal(reading.checks.find((check) => check.id === "age")?.level, "warn");
  assert.equal(reading.stance, "caution");
});

test("a deep pool is not warned just because fully diluted value is larger", () => {
  const reading = buildReading(base({ reserveUsd: 190_000, fdvUsd: 190_000 * 900 }));
  assert.equal(reading.checks.find((check) => check.id === "price")?.level, "pass");
  assert.equal(reading.stance, "clear");
});

test("a thin pool with a huge headline value is caution", () => {
  const reading = buildReading(
    base({
      reserveUsd: 25_000,
      fdvUsd: 25_000 * 400,
      poolCreatedAt: "2026-05-01T00:00:00Z",
    }),
  );
  assert.equal(reading.checks.find((check) => check.id === "price")?.level, "warn");
  assert.equal(reading.stance, "caution");
});

test("a quiet developer wallet does not turn missing holder concentration into a pass", () => {
  const reading = buildReading(base({ top10Pct: null, holdersKnown: true, developerHoldingPct: 0 }));
  assert.equal(reading.checks.find((check) => check.id === "holders")?.level, "unknown");
  assert.notEqual(reading.stance, "clear");
});

test("sell counts from the trade tape are used only when pool counts are missing", () => {
  const reading = buildReading(
    base({
      txH1: null,
      txH24: null,
      tape: { buys: 4, sells: 20 },
    }),
  );
  assert.equal(reading.checks.find((check) => check.id === "activity")?.level, "fail");
  assert.match(reading.checks.find((check) => check.id === "activity")?.sentence ?? "", /latest trades/i);
});
