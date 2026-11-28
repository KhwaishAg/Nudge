import { runDueReminders } from "@/lib/invoices";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

async function handle(req: Request) {
  const secret = process.env.CRON_SECRET;
  const url = new URL(req.url);
  const given = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? url.searchParams.get("secret");
  if (!secret || given !== secret) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const result = await runDueReminders(url.origin);
  return Response.json({ ok: true, ...result, at: new Date().toISOString() });
}

export { handle as GET, handle as POST };
