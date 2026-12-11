import { actionHeaders } from "@/lib/action";

export const dynamic = "force-dynamic";

const body = {
  rules: [
    { pathPattern: "/check/*", apiPath: "/api/actions/check/*" },
    { pathPattern: "/api/actions/**", apiPath: "/api/actions/**" },
  ],
};

export function GET() {
  return Response.json(body, { headers: actionHeaders() });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: actionHeaders() });
}
