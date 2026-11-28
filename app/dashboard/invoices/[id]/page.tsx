import Link from "next/link";
import { notFound } from "next/navigation";
import { requireWorkspace } from "@/lib/auth";
import { displayStatus, getInvoiceBundle, renderTemplate, type ReminderRow } from "@/lib/invoices";
import { dateLabel, dateTimeLabel, money, toISTInput } from "@/lib/format";
import { requestOrigin } from "@/lib/origin";
import { Flash, StatusStamp } from "@/components/ui";
import { ConfirmButton, Confetti, CopyButton } from "@/components/client";
import {
  acceptExtensionAction,
  addReminderAction,
  deleteInvoiceAction,
  deleteReminderAction,
  markPaidAction,
  markUnpaidAction,
  sendReminderNowAction,
  togglePauseAction,
  updateInvoiceAction,
  updateReminderAction,
} from "../../../actions";

export const dynamic = "force-dynamic";

const ICON: Record<string, string> = {
  CREATED: "✨",
  REMINDER_SENT: "📨",
  REMINDER_FAILED: "⚠️",
  LINK_OPENED: "👀",
  PAYMENT_REPORTED: "💸",
  EXTENSION_REQUESTED: "⏳",
  EXTENSION_ACCEPTED: "🤝",
  MARKED_PAID: "✅",
  UPDATED: "✏️",
  REOPENED: "↩️",
};

const RSTATUS: Record<ReminderRow["status"], { label: string; cls: string }> = {
  SCHEDULED: { label: "Scheduled", cls: "bg-haldi" },
  SENDING: { label: "Sending…", cls: "bg-haldi" },
  SENT: { label: "Sent", cls: "bg-pista" },
  FAILED: { label: "Failed", cls: "bg-chilli text-white" },
  CANCELLED: { label: "Cancelled", cls: "bg-paper" },
};

export default async function InvoicePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string; saved?: string; sent?: string; party?: string; error?: string }>;
}) {
  const ws = await requireWorkspace();
  const { id } = await params;
  const sp = await searchParams;
  const bundle = await getInvoiceBundle(ws.id, id);
  if (!bundle) notFound();
  const { invoice: inv, reminders, events } = bundle;
  const origin = await requestOrigin();
  const status = displayStatus(inv);
  const sender = ws.sender_name || ws.name;
  const clientUrl = `${origin}/i/${inv.public_token}`;

  return (
    <>
      {sp.party && <Confetti />}
      <Link href="/dashboard" className="font-bold underline underline-offset-4 decoration-[3px] decoration-haldi">
        ← All invoices
      </Link>

      <div className="mt-5 flex flex-wrap items-start justify-between gap-5">
        <div>
          <div className="hint mono">{inv.number}</div>
          <h1 className="text-5xl font-extrabold leading-none">{inv.client_name}</h1>
          <div className="mono text-4xl font-bold mt-3">{money(inv.amount_minor, inv.currency)}</div>
          <div className="hint mt-1">
            Due {dateLabel(inv.due_date)} · {inv.client_email}
          </div>
        </div>
        <div className="pt-2 pr-3">
          <StatusStamp status={status} large />
        </div>
      </div>

      <div className="mt-6 space-y-4">
        {sp.created && <Flash tone="pista">Invoice saved{reminders.length ? ". Reminders are queued below." : "."}</Flash>}
        {sp.saved && <Flash tone="pista">Saved ✓</Flash>}
        {sp.sent && <Flash tone="haldi">Send attempted. Check the timeline for the result.</Flash>}
        {sp.error && <Flash tone="chilli">{sp.error}</Flash>}
        {inv.status === "PAYMENT_REPORTED" && (
          <div className="card-tint bg-gulab p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="font-display font-extrabold text-xl">Your client says they&apos;ve paid.</div>
              {inv.payment_note && <div className="font-medium">Their note: “{inv.payment_note}”</div>}
              <div className="text-sm">Check your account, then confirm. Reminders are on hold meanwhile.</div>
            </div>
            <div className="flex gap-3">
              <form action={markPaidAction}>
                <input type="hidden" name="id" value={inv.id} />
                <button className="btn btn-pista">Yes, mark paid ✓</button>
              </form>
              <form action={markUnpaidAction}>
                <input type="hidden" name="id" value={inv.id} />
                <button className="btn btn-paper">Not received</button>
              </form>
            </div>
          </div>
        )}
        {inv.status === "EXTENSION_REQUESTED" && (
          <div className="card-tint bg-paper-2 p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="font-display font-extrabold text-xl">Client asked for more time.</div>
              <div className="font-medium">
                {inv.requested_date ? `They proposed ${dateLabel(inv.requested_date)}. ` : ""}
                {inv.extension_note ? `“${inv.extension_note}”` : ""}
              </div>
            </div>
            <div className="flex gap-3">
              {inv.requested_date && (
                <form action={acceptExtensionAction}>
                  <input type="hidden" name="id" value={inv.id} />
                  <button className="btn btn-pista">Accept new date</button>
                </form>
              )}
              <form action={markUnpaidAction}>
                <input type="hidden" name="id" value={inv.id} />
                <button className="btn btn-paper">Decline</button>
              </form>
            </div>
          </div>
        )}
      </div>

      <div className="mt-8 grid lg:grid-cols-[1.5fr_1fr] gap-8 items-start">
        <div className="space-y-8">
          {/* reminders */}
          <section>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-3xl font-extrabold">Reminders</h2>
              <form action={addReminderAction}>
                <input type="hidden" name="id" value={inv.id} />
                <button className="btn btn-sm btn-haldi">+ Add reminder</button>
              </form>
            </div>
            {reminders.length === 0 && (
              <div className="card p-6 text-center font-medium">
                No reminders yet. Add one, or ask Claude to draft a sequence.
              </div>
            )}
            <div className="space-y-5">
              {reminders.map((r) => {
                const editable = r.status === "SCHEDULED" || r.status === "FAILED";
                const rs = RSTATUS[r.status];
                const previewSubject = renderTemplate(r.subject, inv, sender, origin);
                return (
                  <div key={r.id} className="card p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                      <div className="flex items-center gap-2">
                        <span className={`chip ${rs.cls}`}>{rs.label}</span>
                        <span className="chip capitalize">{r.tone}</span>
                      </div>
                      <span className="hint">
                        {r.status === "SENT" ? `Sent ${dateTimeLabel(r.sent_at)}` : `Goes out ${dateTimeLabel(r.send_at)} IST`}
                      </span>
                    </div>
                    {r.error && <div className="mb-3 text-sm font-bold text-chilli">Error: {r.error}</div>}
                    {editable ? (
                      <form action={updateReminderAction} className="space-y-3">
                        <input type="hidden" name="reminder_id" value={r.id} />
                        <div>
                          <label className="label">Subject</label>
                          <input name="subject" defaultValue={r.subject} className="input" />
                        </div>
                        <div className="grid sm:grid-cols-[1fr_150px] gap-3">
                          <div>
                            <label className="label">Send at (IST)</label>
                            <input name="send_at" type="datetime-local" defaultValue={toISTInput(r.send_at)} className="input mono !text-sm" />
                          </div>
                          <div>
                            <label className="label">Tone</label>
                            <select name="tone" defaultValue={r.tone} className="input">
                              {["friendly", "gentle", "firm", "final"].map((t) => (
                                <option key={t}>{t}</option>
                              ))}
                            </select>
                          </div>
                        </div>
                        <div>
                          <label className="label">Message</label>
                          <textarea name="body" defaultValue={r.body} rows={6} className="input" />
                          <p className="hint mt-1">
                            Placeholders: {"{{client_name}} {{amount}} {{due_date}} {{invoice_number}} {{days_overdue}} {{sender_name}}"}.
                            The “view invoice” button is added automatically. Preview subject:{" "}
                            <b>{previewSubject}</b>
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-3">
                          <button className="btn btn-sm btn-pista">Save changes</button>
                          <button formAction={sendReminderNowAction} className="btn btn-sm btn-chilli">
                            Send now →
                          </button>
                          <button formAction={deleteReminderAction} className="btn btn-sm btn-paper">
                            Delete
                          </button>
                        </div>
                      </form>
                    ) : (
                      <div>
                        <div className="font-display font-bold">{previewSubject}</div>
                        <p className="mt-2 whitespace-pre-wrap text-ink/80 text-sm">{renderTemplate(r.body, inv, sender, origin)}</p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* timeline */}
          <section>
            <h2 className="text-3xl font-extrabold mb-4">Timeline</h2>
            <ol className="card p-6 space-y-5">
              {events.map((e) => (
                <li key={e.id} className="flex gap-4 items-start">
                  <span className="timeline-dot">{ICON[e.type] ?? "•"}</span>
                  <div>
                    <div className="font-medium">{e.message}</div>
                    <div className="hint">{dateTimeLabel(e.created_at)}</div>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>

        {/* sidebar */}
        <aside className="space-y-6 lg:sticky lg:top-24">
          <div className="card-tint bg-pista p-5">
            <div className="font-display font-extrabold text-lg">Client page</div>
            <p className="text-sm font-medium mt-1">What your client sees. Anyone with the link can open it.</p>
            <div className="mono text-xs bg-white border-[3px] border-ink rounded-lg p-2 mt-3 break-all">{clientUrl}</div>
            <div className="flex gap-2 mt-3">
              <CopyButton value={clientUrl} label="Copy link" />
              <a href={clientUrl} target="_blank" className="btn btn-sm btn-paper">Open ↗</a>
            </div>
          </div>

          <div className="card p-5 space-y-3">
            <h3 className="text-xl font-extrabold">Actions</h3>
            {inv.status !== "PAID" ? (
              <form action={markPaidAction}>
                <input type="hidden" name="id" value={inv.id} />
                <button className="btn btn-pista w-full">Mark as paid ✓</button>
              </form>
            ) : (
              <form action={markUnpaidAction}>
                <input type="hidden" name="id" value={inv.id} />
                <button className="btn btn-paper w-full">Reopen as unpaid</button>
              </form>
            )}
            <form action={togglePauseAction}>
              <input type="hidden" name="id" value={inv.id} />
              <button className="btn btn-haldi w-full">{inv.reminders_paused ? "Resume reminders" : "Pause reminders"}</button>
            </form>
            <form action={deleteInvoiceAction}>
              <input type="hidden" name="id" value={inv.id} />
              <ConfirmButton message="Delete this invoice and all its reminders?" className="btn btn-sm btn-paper w-full">
                Delete invoice
              </ConfirmButton>
            </form>
          </div>

          <details className="card p-5">
            <summary className="font-display font-extrabold text-xl cursor-pointer">Edit details</summary>
            <form action={updateInvoiceAction} className="mt-4 space-y-3">
              <input type="hidden" name="id" value={inv.id} />
              <div><label className="label">Client name</label><input name="client_name" defaultValue={inv.client_name} className="input" required /></div>
              <div><label className="label">Client email</label><input name="client_email" type="email" defaultValue={inv.client_email} className="input" required /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="label">Amount</label><input name="amount" type="number" step="0.01" defaultValue={inv.amount_minor / 100} className="input mono" required /></div>
                <div><label className="label">Due date</label><input name="due_date" type="date" defaultValue={inv.due_date} className="input" required /></div>
              </div>
              <div><label className="label">Invoice number</label><input name="number" defaultValue={inv.number} className="input mono" required /></div>
              <div><label className="label">Description</label><input name="description" defaultValue={inv.description ?? ""} className="input" /></div>
              <button className="btn btn-sm btn-ink">Save details</button>
            </form>
          </details>
        </aside>
      </div>
    </>
  );
}
