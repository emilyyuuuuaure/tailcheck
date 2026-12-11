import { handleAction } from "@/lib/action";

export const dynamic = "force-dynamic";

export function OPTIONS(request: Request, { params }: { params: { mint: string } }) {
  return handleAction(request, decodeURIComponent(params.mint));
}

export function GET(request: Request, { params }: { params: { mint: string } }) {
  return handleAction(request, decodeURIComponent(params.mint));
}

export function POST(request: Request, { params }: { params: { mint: string } }) {
  return handleAction(request, decodeURIComponent(params.mint));
}
