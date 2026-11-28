import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { workspaceByApiKey } from "@/lib/auth";
import { buildServer } from "@/lib/mcp";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 30;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Expose-Headers": "mcp-session-id",
};

async function handle(req: Request, ctx: { params: Promise<{ key: string }> }) {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  const { key } = await ctx.params;
  const ws = await workspaceByApiKey(key);
  if (!ws) {
    return Response.json(
      { jsonrpc: "2.0", error: { code: -32001, message: "Invalid Nudge API key. Copy the MCP URL from your dashboard." }, id: null },
      { status: 401, headers: cors }
    );
  }
  const origin = new URL(req.url).origin;
  const server = buildServer(ws, origin);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined, // stateless: every request is self-contained
    enableJsonResponse: true,
  });
  await server.connect(transport);
  const res = await transport.handleRequest(req);
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(cors)) headers.set(k, v);
  return new Response(res.body, { status: res.status, headers });
}

export { handle as GET, handle as POST, handle as DELETE, handle as OPTIONS };
