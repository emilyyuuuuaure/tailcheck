import {
  Connection,
  PublicKey,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import { widelyTradedName } from "./majors";
import type { HoldingRow, HoldingsResponse } from "./types";

const TOKEN_PROGRAM = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const TOKEN_2022 = new PublicKey("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb");
const MEMO_PROGRAM = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");

export type SolanaCluster = "mainnet-beta" | "devnet";

function unique(values: Array<string | undefined>): string[] {
  return [...new Set(values.map((value) => value?.trim()).filter((value): value is string => Boolean(value)))];
}

export function rpcCandidates(cluster: SolanaCluster): string[] {
  if (cluster === "devnet") {
    return unique([process.env.SOLANA_DEVNET_RPC_URL, "https://api.devnet.solana.com"]);
  }
  return unique([
    process.env.SOLANA_RPC_URL,
    process.env.NEXT_PUBLIC_SOLANA_RPC_URL,
    "https://api.mainnet-beta.solana.com",
    "https://solana-rpc.publicnode.com",
  ]);
}

export function readCluster(value: string | null | undefined): SolanaCluster {
  return value === "devnet" ? "devnet" : "mainnet-beta";
}

function failedHoldings(
  address: string,
  cluster: SolanaCluster,
  error: string,
): HoldingsResponse {
  return {
    address,
    cluster,
    rpcHost: "",
    sol: null,
    tokens: [],
    hiddenDust: 0,
    truncated: false,
    totalNonZero: 0,
    error,
  };
}

interface ParsedTokenInfo {
  mint?: string;
  tokenAmount?: {
    uiAmount?: number | null;
    uiAmountString?: string;
    decimals?: number;
  };
}

export async function readHoldings(address: string, cluster: SolanaCluster): Promise<HoldingsResponse> {
  let owner: PublicKey;
  try {
    owner = new PublicKey(address);
  } catch {
    return failedHoldings(address, cluster, "That is not a Solana address.");
  }

  let lastError = "Solana RPC did not respond.";
  for (const url of rpcCandidates(cluster)) {
    try {
      const connection = new Connection(url, "confirmed");
      const lamports = await connection.getBalance(owner);
      const [legacy, token2022] = await Promise.all([
        connection.getParsedTokenAccountsByOwner(owner, { programId: TOKEN_PROGRAM }),
        connection.getParsedTokenAccountsByOwner(owner, { programId: TOKEN_2022 }).catch(() => ({ value: [] })),
      ]);
      const rows: HoldingRow[] = [];
      let hiddenDust = 0;
      for (const account of [...legacy.value, ...token2022.value]) {
        const data = account.account.data;
        const info =
          data && typeof data === "object" && "parsed" in data
            ? (data as { parsed?: { info?: ParsedTokenInfo } }).parsed?.info
            : undefined;
        const mint = info?.mint;
        const amount = info?.tokenAmount;
        if (!mint || !amount) continue;
        const ui =
          typeof amount.uiAmount === "number"
            ? amount.uiAmount
            : Number(amount.uiAmountString ?? "0");
        if (!Number.isFinite(ui) || ui <= 0) continue;
        if (ui < 0.000001) {
          hiddenDust += 1;
          continue;
        }
        rows.push({
          mint,
          amount: ui,
          decimals: amount.decimals ?? 0,
          widelyTraded: widelyTradedName(mint),
        });
      }
      const majors = rows.filter((row) => row.widelyTraded);
      const longTail = rows.filter((row) => !row.widelyTraded);
      const shown = [...majors, ...longTail.slice(0, 12)];
      return {
        address,
        cluster,
        rpcHost: new URL(url).host,
        sol: lamports / 1_000_000_000,
        tokens: shown,
        hiddenDust,
        truncated: longTail.length > 12,
        totalNonZero: rows.length,
        error: null,
      };
    } catch (error) {
      lastError = error instanceof Error ? error.message : "Solana RPC failed.";
    }
  }
  return failedHoldings(address, cluster, lastError);
}

export async function buildDevnetMemo(feePayer: string, message: string): Promise<string> {
  const payer = new PublicKey(feePayer);
  const connection = new Connection(rpcCandidates("devnet")[0], "confirmed");
  const { blockhash } = await connection.getLatestBlockhash("confirmed");
  const instruction = new TransactionInstruction({
    programId: MEMO_PROGRAM,
    keys: [{ pubkey: payer, isSigner: true, isWritable: false }],
    data: Buffer.from(message.slice(0, 500), "utf8"),
  });
  const transaction = new Transaction({ feePayer: payer, recentBlockhash: blockhash }).add(instruction);
  return transaction.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64");
}
