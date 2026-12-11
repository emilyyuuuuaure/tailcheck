import { handleAction } from "@/lib/action";

export const dynamic = "force-dynamic";

export function OPTIONS(request: Request) {
  return handleAction(request);
}

export function GET(request: Request) {
  return handleAction(request);
}

export function POST(request: Request) {
  return handleAction(request);
}
