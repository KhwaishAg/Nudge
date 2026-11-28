import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { displayStatus, getByToken, recordOpen } from "@/lib/invoices";
import { dateLabel, money } from "@/lib/format";
import { StatusStamp } from "@/components/ui";
import { reportPaymentAction, requestExtensionAction } from "../actions";
import { addDays, todayIST } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Invoice", robots: { index: false, follow: false } };

export default async function ClientInvoice({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ done?: string }>;
}) {
  const { token } = await params;
  const { done } = await searchParams;
  const inv = await getByToken(token);
  if (!inv) notFound();
  if (!done) await recordOpen(inv);
  const status = displayStatus(inv);
  const sender = inv.sender_name || inv.workspace_name;

  return (
    <main className="min-h-screen px-4 py-10 grid place-items-center">
      <div className="w-full max-w-xl">
        <div className="text-center mb-5 font-display font-extrabold text-lg">
          from <span className="sticker">{sender}</span>
        </div>

        <div className="card overflow-hidden">
          <div className="p-7 relative">
            <div className="absolute right-6 top-6">
              <StatusStamp status={status} large />
            </div>
            <div className="hint mono">Invoice {inv.number}</div>
            <h1 className="text-4xl font-extrabold mt-1">Hi {inv.client_name.split(" ")[0]},</h1>
            <p className="mt-2 text-ink/80">
              {sender} sent you this invoice{inv.description ? ` for ${inv.description}` : ""}.
            </p>
            <div className="mt-6 card-flat bg-paper border-dashed p-5">
              <div className="hint">Amount due</div>
              <div className="mono text-5xl font-bold">{money(inv.amount_minor, inv.currency)}</div>
              <div className="font-medium mt-1">Due {dateLabel(inv.due_date)}</div>
            </div>
          </div>

          <div className="perforated border-t-[3px] border-dashed border-ink" />

          <div className="p-7 bg-paper-2/60">
            {done === "paid" || inv.status === "PAYMENT_REPORTED" ? (
              <div className="text-center">
                <div className="text-5xl">🙏</div>
                <h2 className="text-2xl font-extrabold mt-2">Thanks! We&apos;ve let {sender} know.</h2>
                <p className="mt-1 text-ink/80">They&apos;ll confirm once the payment shows up. No more reminders until then.</p>
              </div>
            ) : done === "extension" || inv.status === "EXTENSION_REQUESTED" ? (
              <div className="text-center">
                <div className="text-5xl">⏳</div>
                <h2 className="text-2xl font-extrabold mt-2">Request sent.</h2>
                <p className="mt-1 text-ink/80">{sender} will get back to you about the new date.</p>
              </div>
            ) : inv.status === "PAID" ? (
              <div className="text-center">
                <div className="text-5xl">🎉</div>
                <h2 className="text-2xl font-extrabold mt-2">All settled. Thank you!</h2>
              </div>
            ) : (
              <div className="space-y-7">
                <form action={reportPaymentAction} className="space-y-3">
                  <input type="hidden" name="token" value={token} />
                  <h2 className="text-2xl font-extrabold">Already paid?</h2>
                  <input name="note" className="input" placeholder="Optional: UPI / transaction reference" maxLength={200} />
                  <button className="btn btn-pista w-full text-lg">I&apos;ve paid ✓</button>
                </form>
                <div className="h-[3px] bg-ink/15" />
                <details>
                  <summary className="font-display font-extrabold text-xl cursor-pointer">Need a bit more time?</summary>
                  <form action={requestExtensionAction} className="space-y-3 mt-4">
                    <input type="hidden" name="token" value={token} />
                    <div>
                      <label className="label">I can pay by</label>
                      <input name="date" type="date" min={addDays(todayIST(), 1)} defaultValue={addDays(todayIST(), 7)} className="input" />
                    </div>
                    <input name="note" className="input" placeholder="Optional: a short note" maxLength={300} />
                    <button className="btn btn-haldi w-full">Ask for more time</button>
                  </form>
                </details>
              </div>
            )}
          </div>
        </div>
        <p className="text-center hint mt-6">Sent with Nudge · automated invoice follow-ups</p>
      </div>
    </main>
  );
}
