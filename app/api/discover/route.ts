import { apiStatus, asCallRecord, fetchNewest, fetchTrending, toCard } from "@/lib/coingecko";
import type { DiscoverResponse } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  const status = await apiStatus();
  const notices: string[] = [];
  if (status.authError) {
    const body: DiscoverResponse = {
      mode: status.mode,
      modeLabel: status.modeLabel,
      fetchedAt: new Date().toISOString(),
      trending: [],
      newest: [],
      notices: [status.authError],
      calls: [],
      error: status.authError,
    };
    return Response.json(body, { status: 401 });
  }

  const trending = await fetchTrending();
  const newest = await fetchNewest();
  if (trending.error) notices.push(`Trending pools: ${trending.error}`);
  if (newest.error) notices.push(`New pools: ${newest.error}`);
  if (newest.notice) notices.push(newest.notice);

  const body: DiscoverResponse = {
    mode: status.mode,
    modeLabel: status.modeLabel,
    fetchedAt: new Date().toISOString(),
    trending: (trending.data ?? []).map(toCard).filter((card) => card != null).slice(0, 8),
    newest: (newest.data ?? []).map(toCard).filter((card) => card != null).slice(0, 8),
    notices,
    calls: [asCallRecord(trending, "Trending pools"), asCallRecord(newest, "Newest pools")],
    error: trending.error && newest.error ? "CoinGecko did not return Solana pools." : null,
  };
  return Response.json(body, { status: body.error ? 502 : 200 });
}
