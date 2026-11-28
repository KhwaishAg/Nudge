import { createInvoiceAction } from "../../actions";
import { Flash, PageTitle } from "@/components/ui";
import { addDays, todayIST } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function NewInvoice({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <>
      <PageTitle sub="Prefer to do it yourself? Fill this in, or ask Claude and skip the typing.">New invoice</PageTitle>
      {error && <Flash tone="chilli">{error}</Flash>}
      <form action={createInvoiceAction} className="card p-7 max-w-3xl grid sm:grid-cols-2 gap-5">
        <div>
          <label className="label" htmlFor="client_name">Client name</label>
          <input id="client_name" name="client_name" required className="input" placeholder="Acme Studios" />
        </div>
        <div>
          <label className="label" htmlFor="client_email">Client email</label>
          <input id="client_email" name="client_email" type="email" required className="input" placeholder="accounts@acme.com" />
        </div>
        <div>
          <label className="label" htmlFor="amount">Amount</label>
          <input id="amount" name="amount" type="number" step="0.01" min="1" required className="input mono" placeholder="25000" />
        </div>
        <div>
          <label className="label" htmlFor="currency">Currency</label>
          <input id="currency" name="currency" defaultValue="INR" maxLength={3} className="input mono uppercase" />
        </div>
        <div>
          <label className="label" htmlFor="due_date">Due date</label>
          <input id="due_date" name="due_date" type="date" required defaultValue={addDays(todayIST(), 7)} className="input" />
        </div>
        <div>
          <label className="label" htmlFor="number">Invoice number <span className="hint">(optional)</span></label>
          <input id="number" name="number" className="input mono" placeholder="Auto" />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="description">What is it for? <span className="hint">(optional)</span></label>
          <input id="description" name="description" className="input" placeholder="Brand identity, phase 2" />
        </div>
        <label className="sm:col-span-2 flex items-start gap-3 card-flat bg-paper p-4 cursor-pointer">
          <input type="checkbox" name="default_reminders" defaultChecked className="mt-1 h-5 w-5 accent-[#FF4B2B]" />
          <span>
            <b className="font-display">Add the standard reminder sequence</b>
            <span className="block hint">Friendly on the due date, a gentle follow-up after 3 days, a firm one after 7. You can edit all of it afterwards.</span>
          </span>
        </label>
        <div className="sm:col-span-2">
          <button className="btn btn-chilli">Save invoice →</button>
        </div>
      </form>
    </>
  );
}
