import { makeAuth } from "../lib/better";
import { newApiKey } from "../lib/auth";
import { one, pool, query } from "../lib/db";
import { createInvoice, markPaid, reportPayment, requestExtension, DEFAULT_REMINDERS, addEvent } from "../lib/invoices";
import { addDays, todayIST } from "../lib/format";

const EMAIL = (process.env.DEMO_EMAIL || "demo@nudge.app").toLowerCase();
const PASSWORD = process.env.DEMO_PASSWORD || "nudge-demo";

async function main() {
  const existing = await one<{ id: string }>("SELECT id FROM workspaces WHERE email=$1", [EMAIL]);
  if (existing) await query("DELETE FROM workspaces WHERE id=$1", [existing.id]);
  await query(`DELETE FROM "user" WHERE email=$1`, [EMAIL]);

  const auth = makeAuth({ next: false });
  const signup = await auth.api.signUpEmail({ body: { name: "Pixel & Co. Studio", email: EMAIL, password: PASSWORD } });
  const [ws] = await query<{ id: string; api_key: string }>(
    `INSERT INTO workspaces (user_id, name, email, api_key, sender_name)
     VALUES ($1, 'Pixel & Co. Studio', $2, $3, 'Pixel & Co.') RETURNING id, api_key`,
    [signup.user.id, EMAIL, process.env.DEMO_API_KEY || newApiKey()]
  );
  const t = todayIST();
  const rem = (shift: number) => DEFAULT_REMINDERS.map((r, i) => ({ ...r, days_from_due: (r.days_from_due ?? 0) + shift - shift + i * 3 }));

  const a = await createInvoice(ws.id, { number: "INV-001", client_name: "Acme Studios", client_email: "accounts@acme.example", amount: 25000, due_date: addDays(t, -9), description: "Brand identity, phase 2", reminders: DEFAULT_REMINDERS.map((r, i) => ({ ...r, days_from_due: undefined, days_from_now: 1 + i * 3 })) }, "seed");
  const b = await createInvoice(ws.id, { number: "INV-002", client_name: "Lotus Interiors", client_email: "pay@lotus.example", amount: 48000, due_date: addDays(t, 6), description: "Website redesign", reminders: rem(0) }, "seed");
  const c = await createInvoice(ws.id, { number: "INV-003", client_name: "Mehta & Sons", client_email: "finance@mehta.example", amount: 12500, due_date: addDays(t, -3), description: "Monthly retainer, Oct", reminders: [] }, "seed");
  const d = await createInvoice(ws.id, { number: "INV-004", client_name: "Bloom Bakery", client_email: "hello@bloom.example", amount: 8200, due_date: addDays(t, -15), description: "Menu photography", reminders: [] }, "seed");
  const e = await createInvoice(ws.id, { number: "INV-005", client_name: "Nimbus Labs", client_email: "ap@nimbus.example", amount: 96000, due_date: addDays(t, -20), description: "Product launch video", reminders: [] }, "seed");

  await reportPayment(c.invoice.public_token, "Paid via UPI, ref 4821990");
  await requestExtension(d.invoice.public_token, addDays(t, 10), "Waiting on our client's payment, sorry!");
  await markPaid(ws.id, e.invoice.id);
  await addEvent(a.invoice.id, "LINK_OPENED", "Client opened the invoice page.");
  void b;
  console.log(`Seeded demo workspace: ${EMAIL} / ${PASSWORD}`);
  console.log(`MCP key: ${ws.api_key}`);
  await pool().end();
}
main().catch((err) => {
  console.error(err);
  process.exit(1);
});
