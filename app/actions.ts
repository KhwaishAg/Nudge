"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { one, query } from "@/lib/db";
import { newApiKey, requireWorkspace } from "@/lib/auth";
import { getAuth } from "@/lib/better";
import {
  acceptExtension,
  addEvent,
  createInvoice,
  DEFAULT_REMINDERS,
  deleteInvoice,
  deliverReminder,
  getInvoice,
  markPaid,
  markUnpaid,
  ownedReminder,
  runDueReminders,
  updateInvoice,
} from "@/lib/invoices";
import { addDays, fromISTInput, todayIST } from "@/lib/format";
import { requestOrigin } from "@/lib/origin";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const emailOk = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
const go = (path: string, params: Record<string, string> = {}) => {
  const qs = new URLSearchParams(params).toString();
  redirect(qs ? `${path}?${qs}` : path);
};

/* ---------- auth (Better Auth) ---------- */

function authMessage(e: unknown, fallback: string) {
  const msg = e instanceof Error ? e.message : "";
  if (/exist/i.test(msg)) return "That email already has an account. Log in instead.";
  if (/invalid/i.test(msg) || /password/i.test(msg)) return msg.includes("short") ? "Password needs at least 8 characters." : "Wrong email or password.";
  return msg && !msg.includes("NEXT_") ? msg : fallback;
}

export async function signupAction(f: FormData) {
  const name = str(f, "name");
  const email = str(f, "email").toLowerCase();
  const password = String(f.get("password") ?? "");
  if (!name) go("/signup", { error: "Tell us your business name." });
  if (!emailOk(email)) go("/signup", { error: "That email doesn't look right." });
  if (password.length < 8) go("/signup", { error: "Password needs at least 8 characters." });
  let error = "";
  try {
    const res = await getAuth().api.signUpEmail({ body: { name, email, password } });
    await query(
      `INSERT INTO workspaces (user_id, name, email, api_key, sender_name) VALUES ($1,$2,$3,$4,$2)
       ON CONFLICT (email) DO UPDATE SET user_id = EXCLUDED.user_id`,
      [res.user.id, name, email, newApiKey()]
    );
  } catch (e) {
    error = authMessage(e, "Couldn't create the account. Try again.");
  }
  if (error) go("/signup", { error });
  go("/dashboard/connect", { welcome: "1" });
}

export async function loginAction(f: FormData) {
  const email = str(f, "email").toLowerCase();
  const password = String(f.get("password") ?? "");
  let error = "";
  try {
    await getAuth().api.signInEmail({ body: { email, password } });
  } catch {
    error = "Wrong email or password.";
  }
  if (error) go("/login", { error });
  go("/dashboard");
}

export async function demoLoginAction() {
  const email = (process.env.DEMO_EMAIL || "demo@nudge.app").toLowerCase();
  const password = process.env.DEMO_PASSWORD || "nudge-demo";
  let error = "";
  try {
    await getAuth().api.signInEmail({ body: { email, password } });
  } catch {
    error = "Demo workspace isn't set up yet. Run the seed script.";
  }
  if (error) go("/login", { error });
  go("/dashboard");
}

export async function logoutAction() {
  try {
    await getAuth().api.signOut({ headers: await headers() });
  } catch {}
  go("/");
}

export async function leaveDemoAction() {
  try {
    await getAuth().api.signOut({ headers: await headers() });
  } catch {}
  go("/signup");
}

/* ---------- invoices ---------- */

export async function createInvoiceAction(f: FormData) {
  const ws = await requireWorkspace();
  const client_name = str(f, "client_name");
  const client_email = str(f, "client_email").toLowerCase();
  const amount = Number(str(f, "amount"));
  const due_date = str(f, "due_date");
  if (!client_name || !emailOk(client_email) || !(amount > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(due_date)) {
    go("/dashboard/new", { error: "Fill in client, a valid email, amount and due date." });
  }
  const useDefaults = f.get("default_reminders") === "on";
  const overdue = due_date < todayIST();
  const reminders = useDefaults
    ? DEFAULT_REMINDERS.map((r, i) =>
        overdue ? { ...r, days_from_due: undefined, days_from_now: i * 3 } : r
      )
    : [];
  try {
    const { invoice } = await createInvoice(
      ws.id,
      {
        client_name,
        client_email,
        amount,
        due_date,
        number: str(f, "number") || undefined,
        description: str(f, "description") || undefined,
        currency: str(f, "currency") || "INR",
        reminders,
      },
      "the dashboard"
    );
    go(`/dashboard/invoices/${invoice.id}`, { created: "1" });
  } catch (e) {
    if (e instanceof Error && !e.message.includes("NEXT_REDIRECT")) {
      go("/dashboard/new", { error: e.message });
    }
    throw e;
  }
}

export async function updateInvoiceAction(f: FormData) {
  const ws = await requireWorkspace();
  const id = str(f, "id");
  const email = str(f, "client_email").toLowerCase();
  const amount = Number(str(f, "amount"));
  if (!emailOk(email) || !(amount > 0)) go(`/dashboard/invoices/${id}`, { error: "Check the email and amount." });
  try {
    await updateInvoice(ws.id, id, {
      number: str(f, "number"),
      client_name: str(f, "client_name"),
      client_email: email,
      amount,
      due_date: str(f, "due_date"),
      description: str(f, "description"),
    });
  } catch (e) {
    if (e instanceof Error && !e.message.includes("NEXT_REDIRECT")) {
      go(`/dashboard/invoices/${id}`, { error: e.message });
    }
    throw e;
  }
  revalidatePath(`/dashboard/invoices/${id}`);
  go(`/dashboard/invoices/${id}`, { saved: "1" });
}

export async function markPaidAction(f: FormData) {
  const ws = await requireWorkspace();
  const id = str(f, "id");
  await markPaid(ws.id, id);
  go(`/dashboard/invoices/${id}`, { party: "1" });
}

export async function markUnpaidAction(f: FormData) {
  const ws = await requireWorkspace();
  const id = str(f, "id");
  await markUnpaid(ws.id, id);
  go(`/dashboard/invoices/${id}`);
}

export async function togglePauseAction(f: FormData) {
  const ws = await requireWorkspace();
  const id = str(f, "id");
  const inv = await getInvoice(ws.id, id);
  if (!inv) go("/dashboard");
  await updateInvoice(ws.id, id, { reminders_paused: !inv!.reminders_paused });
  go(`/dashboard/invoices/${id}`);
}

export async function acceptExtensionAction(f: FormData) {
  const ws = await requireWorkspace();
  const id = str(f, "id");
  await acceptExtension(ws.id, id);
  go(`/dashboard/invoices/${id}`, { saved: "1" });
}

export async function deleteInvoiceAction(f: FormData) {
  const ws = await requireWorkspace();
  await deleteInvoice(ws.id, str(f, "id"));
  go("/dashboard");
}

/* ---------- reminders ---------- */

export async function addReminderAction(f: FormData) {
  const ws = await requireWorkspace();
  const id = str(f, "id");
  const inv = await getInvoice(ws.id, id);
  if (!inv) go("/dashboard");
  const sendAt = new Date(`${addDays(todayIST(), 1)}T10:00:00+05:30`);
  await query(
    `INSERT INTO reminders (invoice_id, position, tone, subject, body, send_at) VALUES ($1,$2,'gentle',$3,$4,$5)`,
    [
      id,
      99,
      "Following up on invoice {{invoice_number}}",
      "Hi {{client_name}},\n\nA quick follow-up on invoice {{invoice_number}} for {{amount}}. Could you let me know when to expect the payment?\n\nThanks,\n{{sender_name}}",
      sendAt,
    ]
  );
  await addEvent(id, "UPDATED", "Added a reminder from the dashboard.");
  go(`/dashboard/invoices/${id}`, { saved: "1" });
}

export async function updateReminderAction(f: FormData) {
  const ws = await requireWorkspace();
  const rid = str(f, "reminder_id");
  const r = await ownedReminder(ws.id, rid);
  if (!r) go("/dashboard");
  const sendAtRaw = str(f, "send_at");
  const sendAt = sendAtRaw ? fromISTInput(sendAtRaw) : r!.send_at;
  if (Number.isNaN(sendAt.getTime())) go(`/dashboard/invoices/${r!.invoice_id}`, { error: "That send time isn't valid." });
  await query(
    `UPDATE reminders SET subject=$2, body=$3, tone=$4, send_at=$5, status = CASE WHEN status='FAILED' THEN 'SCHEDULED' ELSE status END, error = NULL
     WHERE id=$1 AND status IN ('SCHEDULED','FAILED')`,
    [rid, str(f, "subject") || r!.subject, String(f.get("body") ?? r!.body), str(f, "tone") || r!.tone, sendAt]
  );
  await addEvent(r!.invoice_id, "UPDATED", "Edited a reminder on the dashboard.");
  go(`/dashboard/invoices/${r!.invoice_id}`, { saved: "1" });
}

export async function deleteReminderAction(f: FormData) {
  const ws = await requireWorkspace();
  const r = await ownedReminder(ws.id, str(f, "reminder_id"));
  if (!r) go("/dashboard");
  await query(`DELETE FROM reminders WHERE id=$1 AND status IN ('SCHEDULED','FAILED','CANCELLED')`, [r!.id]);
  go(`/dashboard/invoices/${r!.invoice_id}`);
}

export async function sendReminderNowAction(f: FormData) {
  const ws = await requireWorkspace();
  const r = await ownedReminder(ws.id, str(f, "reminder_id"));
  if (!r) go("/dashboard");
  const claimed = await one(
    `UPDATE reminders SET status='SENDING', claimed_at=now() WHERE id=$1 AND status IN ('SCHEDULED','FAILED') RETURNING id`,
    [r!.id]
  );
  if (claimed) await deliverReminder(r!.id, await requestOrigin());
  go(`/dashboard/invoices/${r!.invoice_id}`, { sent: "1" });
}

/* ---------- workspace ---------- */

export async function updateWorkspaceAction(f: FormData) {
  const ws = await requireWorkspace();
  await query("UPDATE workspaces SET name=$2, sender_name=$3 WHERE id=$1", [
    ws.id,
    str(f, "name") || ws.name,
    str(f, "sender_name") || null,
  ]);
  go("/dashboard/connect", { saved: "1" });
}

export async function regenerateKeyAction() {
  const ws = await requireWorkspace();
  await query("UPDATE workspaces SET api_key=$2 WHERE id=$1", [ws.id, newApiKey()]);
  go("/dashboard/connect", { rotated: "1" });
}

export async function runSchedulerAction() {
  await requireWorkspace();
  const res = await runDueReminders(await requestOrigin());
  go("/dashboard/connect", { ran: `${res.sent} sent, ${res.failed} failed` });
}
