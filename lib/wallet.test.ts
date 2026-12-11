import assert from "node:assert/strict";
import test, { after, before, beforeEach, mock } from "node:test";
import { isSolanaAddress, readAddress } from "./address";
import { EXAMPLE_MINT, EXAMPLE_WALLET } from "./majors";

/*
 * The Solana Connection is replaced with a fake before lib/solana.ts and the
 * holdings route are loaded, so no test talks to a live RPC. globalThis.fetch is
 * also replaced with a function that fails the test if anything tries the network.
 */

const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022 = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const WSOL = "So11111111111111111111111111111111111111112";
const BONK = EXAMPLE_MINT;
const SYSTEM_PROGRAM = "11111111111111111111111111111111";

const MAINNET_PUBLIC = ["https://api.mainnet-beta.solana.com", "https://solana-rpc.publicnode.com"];
const DEVNET_PUBLIC = ["https://api.devnet.solana.com"];
const RPC_ENV = ["SOLANA_RPC_URL", "NEXT_PUBLIC_SOLANA_RPC_URL", "SOLANA_DEVNET_RPC_URL"] as const;

type Amount = { uiAmount?: number | null; uiAmountString?: string; decimals?: number };
type FakeAccount = { account: { data: unknown } };

interface RpcBehavior {
  lamports?: number;
  legacy?: FakeAccount[] | Error;
  token2022?: FakeAccount[] | Error;
  failWith?: Error;
}

const rpc: {
  created: string[];
  queried: Array<{ url: string; program: string }>;
  behavior: Record<string, RpcBehavior>;
} = { created: [], queried: [], behavior: {} };

class FakeConnection {
  url: string;
  commitment: unknown;
  constructor(url: string, commitment?: unknown) {
    this.url = url;
    this.commitment = commitment;
    rpc.created.push(url);
  }
  async getBalance() {
    const behavior = rpc.behavior[this.url];
    if (behavior?.failWith) throw behavior.failWith;
    return behavior?.lamports ?? 0;
  }
  async getParsedTokenAccountsByOwner(_owner: unknown, filter: { programId: { toBase58(): string } }) {
    const program = filter.programId.toBase58();
    rpc.queried.push({ url: this.url, program });
    const behavior = rpc.behavior[this.url];
    if (behavior?.failWith) throw behavior.failWith;
    const value = program === TOKEN_2022 ? behavior?.token2022 : behavior?.legacy;
    if (value instanceof Error) throw value;
    return { value: value ?? [] };
  }
}

function parsed(mint: string, tokenAmount?: Amount): FakeAccount {
  return { account: { data: { program: "spl-token", parsed: { type: "account", info: { mint, tokenAmount } }, space: 165 } } };
}

function amount(uiAmount: number | null, decimals = 6, uiAmountString?: string): Amount {
  return { uiAmount, decimals, ...(uiAmountString === undefined ? {} : { uiAmountString }) };
}

let solana: typeof import("./solana");
let route: typeof import("../app/api/wallet/holdings/route");
const savedEnv: Record<string, string | undefined> = {};
const realFetch = globalThis.fetch;
const networkAttempts: string[] = [];

before(async () => {
  for (const key of RPC_ENV) savedEnv[key] = process.env[key];
  globalThis.fetch = (async (input: unknown) => {
    networkAttempts.push(String(input));
    throw new Error("Network access is disabled in wallet tests.");
  }) as typeof fetch;
  const real = await import("@solana/web3.js");
  mock.module("@solana/web3.js", { namedExports: { ...real, Connection: FakeConnection } });
  solana = await import("./solana");
  route = await import("../app/api/wallet/holdings/route");
});

beforeEach(() => {
  rpc.created = [];
  rpc.queried = [];
  rpc.behavior = {};
  for (const key of RPC_ENV) delete process.env[key];
});

after(() => {
  for (const key of RPC_ENV) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
  globalThis.fetch = realFetch;
  assert.deepEqual(networkAttempts, [], "a test tried to reach the network");
});

/* ---------------------------------------------------------------- address */

test("the example wallet and the BONK mint pass the address check", () => {
  assert.equal(isSolanaAddress(EXAMPLE_WALLET), true);
  assert.equal(isSolanaAddress(BONK), true);
});

test("empty, missing, too short and too long values are not addresses", () => {
  for (const value of [null, undefined, "", "   ", "1".repeat(31), "1".repeat(45)]) {
    assert.equal(isSolanaAddress(value), false, JSON.stringify(value));
    assert.equal(readAddress(value), null, JSON.stringify(value));
  }
});

test("characters outside base58 (0, O, I, l) are rejected", () => {
  for (const bad of ["0", "O", "I", "l"]) {
    const value = bad + EXAMPLE_WALLET.slice(1);
    assert.equal(isSolanaAddress(value), false, bad);
  }
});

test("surrounding whitespace is trimmed from a pasted address", () => {
  assert.equal(readAddress(`  ${EXAMPLE_WALLET}\n`), EXAMPLE_WALLET);
  assert.equal(readAddress(`\t${BONK} `), BONK);
});

test("a 32-character string of ones is the system program and is a valid address", () => {
  assert.equal(readAddress(SYSTEM_PROGRAM), SYSTEM_PROGRAM);
});

/* ---------------------------------------------------------------- cluster */

test("only the exact value devnet selects devnet; everything else is mainnet-beta", () => {
  assert.equal(solana.readCluster("devnet"), "devnet");
  for (const value of ["mainnet-beta", "mainnet", "Devnet", "DEVNET", " devnet", "", null, undefined]) {
    assert.equal(solana.readCluster(value), "mainnet-beta", JSON.stringify(value));
  }
});

/* --------------------------------------------------------- RPC candidates */

test("mainnet tries the public endpoints in order when no RPC env is set", () => {
  assert.deepEqual(solana.rpcCandidates("mainnet-beta"), MAINNET_PUBLIC);
});

test("mainnet puts SOLANA_RPC_URL first, then NEXT_PUBLIC_SOLANA_RPC_URL, then the public endpoints", () => {
  process.env.SOLANA_RPC_URL = "https://server-rpc.example/";
  process.env.NEXT_PUBLIC_SOLANA_RPC_URL = "https://browser-rpc.example/";
  assert.deepEqual(solana.rpcCandidates("mainnet-beta"), [
    "https://server-rpc.example/",
    "https://browser-rpc.example/",
    ...MAINNET_PUBLIC,
  ]);
});

test("duplicate and blank RPC URLs are dropped", () => {
  process.env.SOLANA_RPC_URL = "  https://api.mainnet-beta.solana.com  ";
  process.env.NEXT_PUBLIC_SOLANA_RPC_URL = "   ";
  assert.deepEqual(solana.rpcCandidates("mainnet-beta"), MAINNET_PUBLIC);
});

test("devnet uses its own RPC env and the public devnet endpoint, never mainnet ones", () => {
  process.env.SOLANA_RPC_URL = "https://server-rpc.example/";
  assert.deepEqual(solana.rpcCandidates("devnet"), DEVNET_PUBLIC);
  process.env.SOLANA_DEVNET_RPC_URL = "https://devnet-rpc.example/";
  assert.deepEqual(solana.rpcCandidates("devnet"), ["https://devnet-rpc.example/", ...DEVNET_PUBLIC]);
});

/* ------------------------------------------------------- holdings parsing */

test("a wallet's SOL balance is converted from lamports and its tokens are read", async () => {
  rpc.behavior[MAINNET_PUBLIC[0]] = {
    lamports: 2_500_000_000,
    legacy: [parsed(BONK, amount(1234.5, 5))],
  };
  const result = await solana.readHoldings(EXAMPLE_WALLET, "mainnet-beta");
  assert.equal(result.error, null);
  assert.equal(result.address, EXAMPLE_WALLET);
  assert.equal(result.cluster, "mainnet-beta");
  assert.equal(result.rpcHost, "api.mainnet-beta.solana.com");
  assert.equal(result.sol, 2.5);
  assert.deepEqual(result.tokens, [{ mint: BONK, amount: 1234.5, decimals: 5, widelyTraded: null }]);
  assert.equal(result.totalNonZero, 1);
  assert.equal(result.hiddenDust, 0);
  assert.equal(result.truncated, false);
});

test("Token and Token-2022 accounts are both read", async () => {
  rpc.behavior[MAINNET_PUBLIC[0]] = {
    legacy: [parsed(BONK, amount(10))],
    token2022: [parsed("LongTail2022Mint1111111111111111111111111111", amount(20))],
  };
  const result = await solana.readHoldings(EXAMPLE_WALLET, "mainnet-beta");
  assert.deepEqual(
    result.tokens.map((token) => token.mint),
    [BONK, "LongTail2022Mint1111111111111111111111111111"],
  );
  assert.deepEqual(
    rpc.queried.map((call) => call.program),
    [TOKEN_PROGRAM, TOKEN_2022],
  );
});

test("a Token-2022 lookup that fails does not fail the scan", async () => {
  rpc.behavior[MAINNET_PUBLIC[0]] = {
    legacy: [parsed(BONK, amount(10))],
    token2022: new Error("Token-2022 not supported"),
  };
  const result = await solana.readHoldings(EXAMPLE_WALLET, "mainnet-beta");
  assert.equal(result.error, null);
  assert.deepEqual(result.tokens.map((token) => token.mint), [BONK]);
});

test("dust below 0.000001 is hidden and counted; exactly 0.000001 is kept", async () => {
  rpc.behavior[MAINNET_PUBLIC[0]] = {
    legacy: [
      parsed("DustA111111111111111111111111111111111111111", amount(0.0000009)),
      parsed("DustB111111111111111111111111111111111111111", amount(0.000000001)),
      parsed("Edge1111111111111111111111111111111111111111", amount(0.000001)),
      parsed(BONK, amount(5)),
    ],
  };
  const result = await solana.readHoldings(EXAMPLE_WALLET, "mainnet-beta");
  assert.equal(result.hiddenDust, 2);
  assert.deepEqual(
    result.tokens.map((token) => token.mint),
    ["Edge1111111111111111111111111111111111111111", BONK],
  );
  assert.equal(result.totalNonZero, 2);
});

test("zero, negative and non-numeric balances are skipped and not counted as dust", async () => {
  rpc.behavior[MAINNET_PUBLIC[0]] = {
    legacy: [
      parsed("Zero1111111111111111111111111111111111111111", amount(0)),
      parsed("Neg11111111111111111111111111111111111111111", amount(-3)),
      parsed("Nan11111111111111111111111111111111111111111", amount(null, 6, "not a number")),
      parsed("Inf11111111111111111111111111111111111111111", amount(null, 6, "Infinity")),
      parsed(BONK, amount(1)),
    ],
  };
  const result = await solana.readHoldings(EXAMPLE_WALLET, "mainnet-beta");
  assert.deepEqual(result.tokens.map((token) => token.mint), [BONK]);
  assert.equal(result.hiddenDust, 0);
  assert.equal(result.totalNonZero, 1);
});

test("when uiAmount is null, the uiAmountString is used", async () => {
  rpc.behavior[MAINNET_PUBLIC[0]] = {
    legacy: [parsed(BONK, amount(null, 5, "42.25"))],
  };
  const result = await solana.readHoldings(EXAMPLE_WALLET, "mainnet-beta");
  assert.deepEqual(result.tokens, [{ mint: BONK, amount: 42.25, decimals: 5, widelyTraded: null }]);
});

test("accounts that are not parsed token accounts, or have no mint or amount, are skipped", async () => {
  rpc.behavior[MAINNET_PUBLIC[0]] = {
    legacy: [
      { account: { data: ["base64data", "base64"] } },
      { account: { data: null } },
      { account: { data: { program: "spl-token", parsed: { info: {} } } } },
      parsed("", amount(5)),
      parsed("NoAmount111111111111111111111111111111111111"),
      parsed(BONK, amount(5)),
    ],
  };
  const result = await solana.readHoldings(EXAMPLE_WALLET, "mainnet-beta");
  assert.deepEqual(result.tokens.map((token) => token.mint), [BONK]);
});

test("a missing decimals field becomes 0", async () => {
  rpc.behavior[MAINNET_PUBLIC[0]] = { legacy: [parsed(BONK, { uiAmount: 3 })] };
  const result = await solana.readHoldings(EXAMPLE_WALLET, "mainnet-beta");
  assert.equal(result.tokens[0].decimals, 0);
});

test("widely traded assets are listed first, keeping the order within each group", async () => {
  rpc.behavior[MAINNET_PUBLIC[0]] = {
    legacy: [
      parsed("LongA111111111111111111111111111111111111111", amount(1)),
      parsed(USDC, amount(2)),
      parsed("LongB111111111111111111111111111111111111111", amount(3)),
      parsed(WSOL, amount(4)),
    ],
  };
  const result = await solana.readHoldings(EXAMPLE_WALLET, "mainnet-beta");
  assert.deepEqual(
    result.tokens.map((token) => [token.mint, token.widelyTraded]),
    [
      [USDC, "USDC"],
      [WSOL, "Wrapped SOL"],
      ["LongA111111111111111111111111111111111111111", null],
      ["LongB111111111111111111111111111111111111111", null],
    ],
  );
});

function longTailMints(count: number): string[] {
  return Array.from({ length: count }, (_, index) => `LongTail${String(index + 1).padStart(2, "0")}11111111111111111111111111111`);
}

test("exactly 12 long-tail tokens are all listed and not marked truncated", async () => {
  rpc.behavior[MAINNET_PUBLIC[0]] = { legacy: longTailMints(12).map((mint) => parsed(mint, amount(1))) };
  const result = await solana.readHoldings(EXAMPLE_WALLET, "mainnet-beta");
  assert.equal(result.tokens.length, 12);
  assert.equal(result.truncated, false);
  assert.equal(result.totalNonZero, 12);
});

test("more than 12 long-tail tokens are cut to 12 and marked truncated, but all are counted", async () => {
  const mints = longTailMints(15);
  rpc.behavior[MAINNET_PUBLIC[0]] = { legacy: mints.map((mint) => parsed(mint, amount(1))) };
  const result = await solana.readHoldings(EXAMPLE_WALLET, "mainnet-beta");
  assert.deepEqual(result.tokens.map((token) => token.mint), mints.slice(0, 12));
  assert.equal(result.truncated, true);
  assert.equal(result.totalNonZero, 15);
});

test("widely traded assets do not use up the 12 long-tail slots", async () => {
  rpc.behavior[MAINNET_PUBLIC[0]] = {
    legacy: [
      ...longTailMints(13).map((mint) => parsed(mint, amount(1))),
      parsed(USDC, amount(1)),
      parsed(WSOL, amount(1)),
    ],
  };
  const result = await solana.readHoldings(EXAMPLE_WALLET, "mainnet-beta");
  assert.equal(result.tokens.length, 14);
  assert.deepEqual(result.tokens.slice(0, 2).map((token) => token.widelyTraded), ["USDC", "Wrapped SOL"]);
  assert.equal(result.truncated, true);
  assert.equal(result.totalNonZero, 15);
});

/* --------------------------------------------- invalid address and errors */

test("an invalid address returns the not-a-Solana-address error without contacting any RPC", async () => {
  const result = await solana.readHoldings("not-an-address", "mainnet-beta");
  assert.equal(result.error, "That is not a Solana address.");
  assert.equal(result.sol, null);
  assert.deepEqual(result.tokens, []);
  assert.equal(result.rpcHost, "");
  assert.deepEqual(rpc.created, []);
});

/* ------------------------------------------------------ RPC fallback */

test("when the first RPC fails, the next candidate is used", async () => {
  rpc.behavior[MAINNET_PUBLIC[0]] = { failWith: new Error("429 Too Many Requests") };
  rpc.behavior[MAINNET_PUBLIC[1]] = { lamports: 1_000_000_000, legacy: [parsed(BONK, amount(7))] };
  const result = await solana.readHoldings(EXAMPLE_WALLET, "mainnet-beta");
  assert.equal(result.error, null);
  assert.equal(result.rpcHost, "solana-rpc.publicnode.com");
  assert.equal(result.sol, 1);
  assert.deepEqual(rpc.created, MAINNET_PUBLIC);
});

test("when every RPC fails, the last error message is returned", async () => {
  rpc.behavior[MAINNET_PUBLIC[0]] = { failWith: new Error("first down") };
  rpc.behavior[MAINNET_PUBLIC[1]] = { failWith: new Error("second down") };
  const result = await solana.readHoldings(EXAMPLE_WALLET, "mainnet-beta");
  assert.equal(result.error, "second down");
  assert.equal(result.sol, null);
  assert.deepEqual(result.tokens, []);
  assert.equal(result.rpcHost, "");
});

test("a failure that is not an Error gets the generic RPC failure message", async () => {
  for (const url of MAINNET_PUBLIC) rpc.behavior[url] = { failWith: "boom" as unknown as Error };
  const result = await solana.readHoldings(EXAMPLE_WALLET, "mainnet-beta");
  assert.equal(result.error, "Solana RPC failed.");
});

test("a devnet scan only connects to devnet RPCs", async () => {
  rpc.behavior[DEVNET_PUBLIC[0]] = { lamports: 3_000_000_000 };
  const result = await solana.readHoldings(EXAMPLE_WALLET, "devnet");
  assert.equal(result.cluster, "devnet");
  assert.equal(result.rpcHost, "api.devnet.solana.com");
  assert.equal(result.sol, 3);
  assert.deepEqual(rpc.created, DEVNET_PUBLIC);
});

/* --------------------------------------------------------- API route */

function post(body: string): Request {
  return new Request("http://localhost/api/wallet/holdings", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });
}

test("route: a body that is not JSON gets 400 with the JSON-body message", async () => {
  const response = await route.POST(post("not json"));
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: "Send a JSON body with an address." });
  assert.deepEqual(rpc.created, []);
});

test("route: a missing or invalid address gets 400", async () => {
  for (const body of ["{}", '{"address":""}', '{"address":"hello"}', '{"address":"0OIl"}']) {
    const response = await route.POST(post(body));
    assert.equal(response.status, 400, body);
    assert.deepEqual(await response.json(), { error: "That is not a Solana address." }, body);
  }
  assert.deepEqual(rpc.created, []);
});

test("route: a valid address gets 200 with the holdings", async () => {
  rpc.behavior[MAINNET_PUBLIC[0]] = { lamports: 500_000_000, legacy: [parsed(BONK, amount(9))] };
  const response = await route.POST(post(JSON.stringify({ address: ` ${EXAMPLE_WALLET} ` })));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.address, EXAMPLE_WALLET);
  assert.equal(body.cluster, "mainnet-beta");
  assert.equal(body.sol, 0.5);
  assert.equal(body.error, null);
  assert.deepEqual(body.tokens.map((token: { mint: string }) => token.mint), [BONK]);
});

test("route: cluster devnet in the body scans devnet", async () => {
  const response = await route.POST(post(JSON.stringify({ address: EXAMPLE_WALLET, cluster: "devnet" })));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).cluster, "devnet");
  assert.deepEqual(rpc.created, DEVNET_PUBLIC);
});

test("route: an unknown cluster in the body falls back to mainnet-beta", async () => {
  const response = await route.POST(post(JSON.stringify({ address: EXAMPLE_WALLET, cluster: "testnet" })));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).cluster, "mainnet-beta");
  assert.deepEqual(rpc.created, [MAINNET_PUBLIC[0]]);
});

test("route: when every RPC fails, the response is 502 with the error", async () => {
  for (const url of MAINNET_PUBLIC) rpc.behavior[url] = { failWith: new Error("RPC unavailable") };
  const response = await route.POST(post(JSON.stringify({ address: EXAMPLE_WALLET })));
  assert.equal(response.status, 502);
  assert.equal((await response.json()).error, "RPC unavailable");
});

/* Edge cases that probe how the route treats bodies the UI never sends. */

test("route: a JSON null body gets 400 instead of crashing", async () => {
  const response = await route.POST(post("null"));
  assert.equal(response.status, 400);
});

test("route: a non-string address gets 400 instead of crashing", async () => {
  const response = await route.POST(post('{"address":123}'));
  assert.equal(response.status, 400);
});

test("route: a base58 string that is not a 32-byte key gets 400, not 502", async () => {
  // 33 characters of "1": base58 characters only, but it does not decode to 32 bytes.
  const response = await route.POST(post(JSON.stringify({ address: "1".repeat(33) })));
  const body = await response.json();
  assert.deepEqual({ status: response.status, error: body.error }, { status: 400, error: "That is not a Solana address." });
});
