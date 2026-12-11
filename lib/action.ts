import { buildReport } from "./report";
import { readAddress } from "./address";
import { buildDevnetMemo } from "./solana";
import type { Report } from "./types";

export function actionHeaders(): Headers {
  const headers = new Headers();
  headers.set("Access-Control-Allow-Origin", "*");
  headers.set("Access-Control-Allow-Methods", "GET,POST,PUT,OPTIONS");
  headers.set(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Action-Version, X-Blockchain-Ids",
  );
  headers.set("Access-Control-Expose-Headers", "X-Action-Version, X-Blockchain-Ids");
  headers.set("Content-Type", "application/json");
  headers.set("X-Action-Version", "2.4");
  headers.set("X-Blockchain-Ids", "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1");
  return headers;
}

export function requestOrigin(req: Request): string {
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (host) {
    const proto = req.headers.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
    return `${proto}://${host}`;
  }
  return process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || "http://localhost:3000";
}

function actionError(message: string, status: number): Response {
  return new Response(JSON.stringify({ message }), { status, headers: actionHeaders() });
}

function figureValue(report: Report, checkId: string, label: string): string | null {
  const check = report.checks.find((item) => item.id === checkId);
  const row = check?.figures.find((item) => item.label === label);
  return row && row.value !== "—" ? row.value : null;
}

export function describeReport(report: Report): string {
  if (!report.ok || !report.stance) {
    return trimText(`${report.headline} ${report.error ?? report.detail}`.trim());
  }
  const lines = [report.headline];
  const cash = figureValue(report, "liquidity", "Cash in that pool");
  const top10 = figureValue(report, "holders", "Top 10 wallets");
  const hour = figureValue(report, "activity", "Last hour");
  const price = figureValue(report, "price", "Price");
  if (cash) lines.push(`Deepest pool: ${cash}.`);
  if (top10) lines.push(`Top 10 wallets: ${top10}.`);
  if (hour) lines.push(`Last hour: ${hour}.`);
  if (price) lines.push(`Price: ${price}.`);
  lines.push("On-chain data provided by GeckoTerminal. Data provided by CoinGecko.");
  lines.push("The memo button signs a devnet note only. It does not swap or send tokens.");
  return trimText(lines.join(" "));
}

function trimText(value: string): string {
  if (value.length <= 550) return value;
  return `${value.slice(0, 547)}…`;
}

function actionBody(report: Report, origin: string, mint: string) {
  const symbol = report.token?.symbol && report.token.symbol !== "—" ? report.token.symbol : mint.slice(0, 4);
  const stance = report.stance ? report.stance.toUpperCase() : "NO DATA";
  const actions: Array<Record<string, unknown>> = [
    {
      type: "external-link",
      label: "Open the full report",
      href: `/api/actions/check/${mint}?intent=report`,
    },
  ];
  if (report.stance) {
    actions.push({
      type: "transaction",
      label: "Stamp a devnet memo",
      href: `/api/actions/check/${mint}?intent=memo`,
    });
  }
  return {
    type: "action",
    icon: `${origin}/blink-icon.png`,
    title: `Tailcheck · ${symbol} · ${stance}`,
    description: describeReport(report),
    label: "Open the full report",
    links: { actions },
  };
}

function askForMint() {
  return {
    type: "action",
    icon: "",
    title: "Tailcheck",
    description:
      "Paste a Solana token mint. Tailcheck reads CoinGecko onchain data and says whether to slow down before a swap. On-chain data provided by GeckoTerminal. Data provided by CoinGecko.",
    label: "Check this mint",
    links: {
      actions: [
        {
          type: "external-link",
          label: "Check this mint",
          href: "/api/actions/check?mint={mint}&intent=report",
          parameters: [
            {
              name: "mint",
              label: "Solana token mint",
              type: "text",
              required: true,
              pattern: "^[1-9A-HJ-NP-Za-km-z]{32,44}$",
              patternDescription: "A Solana mint address (base58)",
            },
          ],
        },
      ],
    },
  };
}

export async function handleAction(req: Request, mintFromPath?: string): Promise<Response> {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: actionHeaders() });
  }

  const url = new URL(req.url);
  const origin = requestOrigin(req);
  const rawMint = mintFromPath ?? url.searchParams.get("mint");
  const intent = url.searchParams.get("intent");

  if (req.method === "GET" && !rawMint) {
    const body = askForMint();
    body.icon = `${origin}/blink-icon.png`;
    return Response.json(body, { headers: actionHeaders() });
  }

  const mint = readAddress(rawMint);
  if (!mint) return actionError("That is not a Solana mint address.", 400);

  if (req.method === "GET") {
    const report = await buildReport(mint);
    return Response.json(actionBody(report, origin, mint), { headers: actionHeaders() });
  }

  if (req.method === "POST") {
    if (intent === "report") {
      return Response.json(
        { type: "external-link", externalLink: `${origin}/check/${mint}` },
        { headers: actionHeaders() },
      );
    }
    let account = "";
    try {
      const body = (await req.json()) as { account?: string };
      account = body.account ?? "";
    } catch {
      account = "";
    }
    const payer = readAddress(account);
    if (!payer) return actionError("Connect a Solana wallet before signing the devnet memo.", 400);
    const report = await buildReport(mint);
    if (!report.stance) {
      return Response.json(
        { type: "external-link", externalLink: `${origin}/check/${mint}` },
        { headers: actionHeaders() },
      );
    }
    try {
      const transaction = await buildDevnetMemo(
        payer,
        `Tailcheck pre-swap reading for ${mint}: ${report.stance}`,
      );
      return Response.json({ type: "transaction", transaction }, { headers: actionHeaders() });
    } catch {
      return actionError("Devnet RPC did not return a blockhash. No memo was created and nothing was sent.", 502);
    }
  }

  return actionError("Method not allowed.", 405);
}
