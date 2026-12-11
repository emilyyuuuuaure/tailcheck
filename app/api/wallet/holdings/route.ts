import { readAddress } from "@/lib/address";
import { readCluster, readHoldings } from "@/lib/solana";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Send a JSON body with an address." }, { status: 400 });
  }
  // A valid JSON body can still be null, an array, or a primitive.
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    return Response.json({ error: "Send a JSON body with an address." }, { status: 400 });
  }
  const { address: rawAddress, cluster } = body as { address?: unknown; cluster?: unknown };
  const address = readAddress(rawAddress);
  if (!address) {
    return Response.json({ error: "That is not a Solana address." }, { status: 400 });
  }
  const holdings = await readHoldings(address, readCluster(typeof cluster === "string" ? cluster : undefined));
  return Response.json(holdings, { status: holdings.error ? 502 : 200 });
}
