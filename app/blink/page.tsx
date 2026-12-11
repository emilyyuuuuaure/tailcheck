import { headers } from "next/headers";
import { BlinkStudio } from "@/components/BlinkStudio";

export default function BlinkPage({ searchParams }: { searchParams?: { mint?: string } }) {
  const headerList = headers();
  const host = headerList.get("x-forwarded-host") || headerList.get("host") || "";
  const proto = headerList.get("x-forwarded-proto") || "http";
  const origin = host ? `${proto}://${host}` : "";
  return <BlinkStudio initialMint={searchParams?.mint ?? ""} origin={origin} />;
}
