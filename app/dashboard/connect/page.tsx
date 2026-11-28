import { requireWorkspace } from "@/lib/auth";
import { requestOrigin } from "@/lib/origin";
import { Flash, PageTitle } from "@/components/ui";
import { ConfirmButton, CopyButton } from "@/components/client";
import { regenerateKeyAction, runSchedulerAction, updateWorkspaceAction } from "../../actions";

export const dynamic = "force-dynamic";

export default async function Connect({
  searchParams,
}: {
  searchParams: Promise<{ welcome?: string; saved?: string; rotated?: string; ran?: string }>;
}) {
  const ws = await requireWorkspace();
  const sp = await searchParams;
  const origin = await requestOrigin();
  const mcpUrl = `${origin}/api/mcp/${ws.api_key}`;

  const prompts = [
    "Here's an invoice for ₹25,000 from Acme Studios (accounts@acme.com), due 10 Dec. Add it to Nudge and chase them politely, getting firmer if they stay silent.",
    "How much money am I still waiting to receive?",
    "Pause the reminders for INV-004. I've spoken to the client.",
    "Mark INV-002 as paid, the UPI payment just came in.",
  ];

  return (
    <>
      <PageTitle sub="Give Claude the keys to your Nudge workspace. Takes about a minute.">Connect Claude</PageTitle>
      {sp.welcome && <Flash tone="pista">Workspace created. Now connect Claude below 👇</Flash>}
      {sp.saved && <Flash tone="pista">Saved ✓</Flash>}
      {sp.rotated && <Flash tone="haldi">New key generated. The old MCP link no longer works. Update it in Claude.</Flash>}
      {sp.ran && <Flash tone="haldi">Scheduler ran: {sp.ran}.</Flash>}

      <div className="grid lg:grid-cols-2 gap-8 items-start">
        <section className="space-y-6">
          <div className="card-tint bg-haldi p-6">
            <div className="font-display font-extrabold text-xl">Your private MCP link</div>
            <p className="text-sm font-medium mt-1">Treat it like a password. It lets Claude read and create invoices in this workspace.</p>
            <div className="mono text-xs sm:text-sm bg-white border-[3px] border-ink rounded-lg p-3 mt-3 break-all">{mcpUrl}</div>
            <div className="flex gap-3 mt-3">
              <CopyButton value={mcpUrl} label="Copy MCP link" />
            </div>
          </div>

          <ol className="card p-6 space-y-4">
            <li className="flex gap-4">
              <span className="timeline-dot font-display font-extrabold">1</span>
              <span>In Claude, open <b>Settings → Connectors</b> and choose <b>Add custom connector</b>.</span>
            </li>
            <li className="flex gap-4">
              <span className="timeline-dot font-display font-extrabold">2</span>
              <span>Name it <b>Nudge</b>, paste the link above, and save. Leave any advanced/OAuth fields empty.</span>
            </li>
            <li className="flex gap-4">
              <span className="timeline-dot font-display font-extrabold">3</span>
              <span>Start a chat, enable the <b>Nudge</b> connector from the tools menu, and try a prompt from the right.</span>
            </li>
          </ol>

          <form action={updateWorkspaceAction} className="card p-6 space-y-3">
            <h3 className="text-xl font-extrabold">Workspace</h3>
            <div><label className="label">Business name</label><input name="name" defaultValue={ws.name} className="input" required /></div>
            <div>
              <label className="label">Sender name on emails</label>
              <input name="sender_name" defaultValue={ws.sender_name ?? ""} className="input" placeholder={ws.name} />
              <p className="hint mt-1">Shown to clients. Replies go to {ws.email}.</p>
            </div>
            <button className="btn btn-sm btn-ink">Save</button>
          </form>
        </section>

        <section className="space-y-6">
          <div className="card p-6">
            <h3 className="text-xl font-extrabold mb-3">Things to ask Claude</h3>
            <ul className="space-y-3">
              {prompts.map((p) => (
                <li key={p} className="card-flat bg-paper p-3 text-sm font-medium flex gap-3 items-start justify-between">
                  <span>“{p}”</span>
                  <CopyButton value={p} label="Copy" />
                </li>
              ))}
            </ul>
          </div>

          <div className="card p-6 space-y-3">
            <h3 className="text-xl font-extrabold">Scheduler</h3>
            <p className="text-sm font-medium">
              Reminders are sent by a cron job hitting <span className="mono text-xs">/api/cron/send-reminders</span> every
              minute. Need one to go out right now (say, for a demo)? Run it by hand:
            </p>
            <form action={runSchedulerAction}>
              <button className="btn btn-chilli">Run scheduler now →</button>
            </form>
          </div>

          <div className="card p-6 space-y-3">
            <h3 className="text-xl font-extrabold">Rotate key</h3>
            <p className="text-sm font-medium">Leaked the link? Generate a new one. The old one stops working immediately.</p>
            <form action={regenerateKeyAction}>
              <ConfirmButton message="Generate a new key? You'll need to update the connector in Claude.">Generate new key</ConfirmButton>
            </form>
          </div>
        </section>
      </div>
    </>
  );
}
