import { readAddress } from "@/lib/address";
import { buildReport } from "@/lib/report";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: { mint: string } }) {
  const mint = readAddress(decodeURIComponent(params.mint));
  if (!mint) {
    return Response.json(
      { ok: false, error: "That is not a Solana mint address.", stance: null, checks: [], notices: [], calls: [] },
      { status: 400 },
    );
  }
  const report = await buildReport(mint);
  return Response.json(report, { status: report.ok ? 200 : 502 });
}
