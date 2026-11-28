import { randomBytes } from "node:crypto";
import { one, query, tx } from "./db";
import { addDays, dateLabel, money, todayIST } from "./format";
import { ownerNoticeEmail, reminderEmail, sendMail, type MailResult } from "./email";

export type InvoiceStatus = "UNPAID" | "PAYMENT_REPORTED" | "EXTENSION_REQUESTED" | "PAID";
export type DisplayStatus = InvoiceStatus | "OVERDUE";

export type InvoiceRow = {
  id: string;
  workspace_id: string;
  number: string;
  client_name: string;
  client_email: string;
  amount_minor: number;
  currency: string;
  description: string | null;
  due_date: string;
  status: InvoiceStatus;
  public_token: string;
  reminders_paused: boolean;
  payment_note: string | null;
  requested_date: string | null;
  extension_note: string | null;
  reported_at: Date | null;
  paid_at: Date | null;
  created_at: Date;
  updated_at: Date;
};

export type ReminderRow = {
  id: string;
  invoice_id: string;
  position: number;
  tone: string;
  subject: string;
  body: string;
  send_at: Date;
  status: "SCHEDULED" | "SENDING" | "SENT" | "FAILED" | "CANCELLED";
  sent_at: Date | null;
  error: string | null;
};

export type EventRow = {
  id: string;
  invoice_id: string;
  type: string;
  message: string;
  created_at: Date;
};

export type ReminderSpec = {
  tone?: string;
  subject: string;
  body: string;
  days_from_due?: number;
  days_from_now?: number;
  minutes_from_now?: number;
  send_at?: string;
};

export function appUrl(origin?: string) {
  return (process.env.APP_URL || origin || "http://localhost:3000").replace(/\/$/, "");
}

export function displayStatus(inv: Pick<InvoiceRow, "status" | "due_date">): DisplayStatus {
  if (inv.status === "UNPAID" && inv.due_date < todayIST()) return "OVERDUE";
  return inv.status;
}

export function daysOverdue(due: string): number {
  const a = new Date(`${todayIST()}T00:00:00+05:30`).getTime();
  const b = new Date(`${due}T00:00:00+05:30`).getTime();
  return Math.max(0, Math.round((a - b) / 86400000));
}

export function toMinor(amount: number): number {
  return Math.round(amount * 100);
}

/* ---------- templating ---------- */

export function renderTemplate(text: string, inv: InvoiceRow, senderName: string, origin?: string) {
  const vars: Record<string, string> = {
    client_name: inv.client_name,
    amount: money(inv.amount_minor, inv.currency),
    due_date: dateLabel(inv.due_date),
    invoice_number: inv.number,
    pay_link: `${appUrl(origin)}/i/${inv.public_token}`,
    sender_name: senderName,
    days_overdue: String(daysOverdue(inv.due_date)),
  };
  return text.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (m, k: string) => vars[k.toLowerCase()] ?? m);
}

/* ---------- scheduling ---------- */

const atTen = (date: string) => new Date(`${date}T10:00:00+05:30`);

export function resolveSendAt(spec: ReminderSpec, dueDate: string, now = new Date()): Date {
  if (spec.send_at) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(spec.send_at)) return atTen(spec.send_at);
    const d = new Date(spec.send_at);
    if (!Number.isNaN(d.getTime())) return d;
  }
  if (typeof spec.minutes_from_now === "number") {
    return new Date(now.getTime() + Math.max(1, spec.minutes_from_now) * 60000);
  }
  if (typeof spec.days_from_now === "number") {
    if (spec.days_from_now <= 0) return new Date(now.getTime() + 60000);
    return atTen(addDays(todayIST(now), Math.round(spec.days_from_now)));
  }
  return atTen(addDays(dueDate, Math.round(spec.days_from_due ?? 0)));
}

/** Past reminders: the first one is clamped to ~now; the rest are dropped (and reported). */
export function planReminders(specs: ReminderSpec[], dueDate: string, now = new Date()) {
  const planned: { spec: ReminderSpec; sendAt: Date }[] = [];
  const skipped: string[] = [];
  let clampedOne = false;
  for (const spec of specs) {
    let sendAt = resolveSendAt(spec, dueDate, now);
    if (sendAt.getTime() < now.getTime() - 30_000) {
      if (!clampedOne) {
        clampedOne = true;
        sendAt = new Date(now.getTime() + 60_000);
      } else {
        skipped.push(spec.subject);
        continue;
      }
    }
    planned.push({ spec, sendAt });
  }
  planned.sort((a, b) => a.sendAt.getTime() - b.sendAt.getTime());
  return { planned, skipped };
}

export const DEFAULT_REMINDERS: ReminderSpec[] = [
  {
    tone: "friendly",
    days_from_due: 0,
    subject: "Quick reminder: invoice {{invoice_number}} is due today",
    body: "Hi {{client_name}},\n\nJust a friendly nudge that invoice {{invoice_number}} for {{amount}} is due today. If it's already on its way, thank you!\n\nThanks,\n{{sender_name}}",
  },
  {
    tone: "gentle",
    days_from_due: 3,
    subject: "Following up on invoice {{invoice_number}}",
    body: "Hi {{client_name}},\n\nI wanted to follow up on invoice {{invoice_number}} for {{amount}}, which was due on {{due_date}}. Could you let me know when I can expect the payment?\n\nThanks so much,\n{{sender_name}}",
  },
  {
    tone: "firm",
    days_from_due: 7,
    subject: "Payment overdue: invoice {{invoice_number}}",
    body: "Hi {{client_name}},\n\nInvoice {{invoice_number}} for {{amount}} is now {{days_overdue}} days overdue. Please arrange payment at the earliest, or reply with a date by which I can expect it.\n\nRegards,\n{{sender_name}}",
  },
];

/* ---------- events ---------- */

export async function addEvent(invoiceId: string, type: string, message: string) {
  await query("INSERT INTO invoice_events (invoice_id, type, message) VALUES ($1,$2,$3)", [
    invoiceId,
    type,
    message,
  ]);
}

/* ---------- create / read ---------- */

export type NewInvoice = {
  number?: string;
  client_name: string;
  client_email: string;
  amount: number; // major units
  currency?: string;
  description?: string | null;
  due_date: string; // YYYY-MM-DD
  reminders?: ReminderSpec[];
};

async function nextNumber(workspaceId: string) {
  const row = await one<{ n: number }>("SELECT count(*)::int AS n FROM invoices WHERE workspace_id=$1", [
    workspaceId,
  ]);
  let n = (row?.n ?? 0) + 1;
  for (let i = 0; i < 50; i++, n++) {
    const num = `INV-${String(n).padStart(3, "0")}`;
    const exists = await one("SELECT 1 FROM invoices WHERE workspace_id=$1 AND number=$2", [workspaceId, num]);
    if (!exists) return num;
  }
  return `INV-${randomBytes(3).toString("hex").toUpperCase()}`;
}

export async function createInvoice(
  workspaceId: string,
  input: NewInvoice,
  source: "Claude" | "the dashboard" | "seed" = "the dashboard"
) {
  const number = input.number?.trim() || (await nextNumber(workspaceId));
  const dup = await one("SELECT 1 FROM invoices WHERE workspace_id=$1 AND lower(number)=lower($2)", [
    workspaceId,
    number,
  ]);
  if (dup) throw new Error(`An invoice numbered ${number} already exists.`);
  const token = randomBytes(18).toString("base64url");
  const { planned, skipped } = planReminders(input.reminders ?? [], input.due_date);

  const id = await tx(async (q) => {
    const [row] = await q<{ id: string }>(
      `INSERT INTO invoices (workspace_id, number, client_name, client_email, amount_minor, currency, description, due_date, public_token)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
      [
        workspaceId,
        number,
        input.client_name.trim(),
        input.client_email.trim().toLowerCase(),
        toMinor(input.amount),
        (input.currency || "INR").toUpperCase(),
        input.description || null,
        input.due_date,
        token,
      ]
    );
    let pos = 0;
    for (const p of planned) {
      await q(
        `INSERT INTO reminders (invoice_id, position, tone, subject, body, send_at) VALUES ($1,$2,$3,$4,$5,$6)`,
        [row.id, pos++, p.spec.tone || "friendly", p.spec.subject, p.spec.body, p.sendAt]
      );
    }
    await q(`INSERT INTO invoice_events (invoice_id, type, message) VALUES ($1,'CREATED',$2)`, [
      row.id,
      `Invoice created by ${source}${planned.length ? ` with ${planned.length} reminder${planned.length > 1 ? "s" : ""}` : ""}.`,
    ]);
    return row.id;
  });
  const invoice = (await getInvoice(workspaceId, id))!;
  return { invoice, skipped };
}

export async function getInvoice(workspaceId: string, ref: string) {
  return one<InvoiceRow>(
    `SELECT * FROM invoices WHERE workspace_id=$1 AND (id=$2 OR lower(number)=lower($2)) LIMIT 1`,
    [workspaceId, ref]
  );
}

export async function getInvoiceBundle(workspaceId: string, ref: string) {
  const invoice = await getInvoice(workspaceId, ref);
  if (!invoice) return null;
  const reminders = await query<ReminderRow>(
    "SELECT * FROM reminders WHERE invoice_id=$1 ORDER BY send_at, position",
    [invoice.id]
  );
  const events = await query<EventRow>(
    "SELECT * FROM invoice_events WHERE invoice_id=$1 ORDER BY created_at DESC LIMIT 60",
    [invoice.id]
  );
  return { invoice, reminders, events };
}

export async function listInvoices(
  workspaceId: string,
  opts: { status?: string; q?: string; limit?: number } = {}
) {
  const params: unknown[] = [workspaceId];
  const where = ["i.workspace_id = $1"];
  const today = todayIST();
  const st = opts.status?.toUpperCase();
  if (st === "OVERDUE") {
    params.push(today);
    where.push(`i.status='UNPAID' AND i.due_date < $${params.length}`);
  } else if (st === "UNPAID") {
    params.push(today);
    where.push(`i.status='UNPAID' AND i.due_date >= $${params.length}`);
  } else if (st && ["PAYMENT_REPORTED", "EXTENSION_REQUESTED", "PAID"].includes(st)) {
    params.push(st);
    where.push(`i.status = $${params.length}`);
  } else if (st === "OPEN") {
    where.push(`i.status <> 'PAID'`);
  }
  if (opts.q) {
    params.push(`%${opts.q}%`);
    where.push(
      `(i.client_name ILIKE $${params.length} OR i.number ILIKE $${params.length} OR i.client_email ILIKE $${params.length})`
    );
  }
  params.push(Math.min(opts.limit ?? 100, 200));
  return query<InvoiceRow & { next_reminder: Date | null; reminders_total: number; reminders_sent: number }>(
    `SELECT i.*,
       (SELECT min(r.send_at) FROM reminders r WHERE r.invoice_id=i.id AND r.status='SCHEDULED') AS next_reminder,
       (SELECT count(*)::int FROM reminders r WHERE r.invoice_id=i.id AND r.status <> 'CANCELLED') AS reminders_total,
       (SELECT count(*)::int FROM reminders r WHERE r.invoice_id=i.id AND r.status='SENT') AS reminders_sent
     FROM invoices i WHERE ${where.join(" AND ")}
     ORDER BY (i.status='PAID'), i.due_date ASC, i.created_at DESC
     LIMIT $${params.length}`,
    params
  );
}

/* ---------- update ---------- */

export type InvoicePatch = {
  number?: string;
  client_name?: string;
  client_email?: string;
  amount?: number;
  currency?: string;
  description?: string | null;
  due_date?: string;
  reminders_paused?: boolean;
};

export async function updateInvoice(
  workspaceId: string,
  ref: string,
  patch: InvoicePatch,
  opts: { reminders?: ReminderSpec[]; source?: string } = {}
) {
  const inv = await getInvoice(workspaceId, ref);
  if (!inv) throw new Error("Invoice not found.");
  const sets: string[] = [];
  const params: unknown[] = [];
  const add = (col: string, val: unknown) => {
    params.push(val);
    sets.push(`${col} = $${params.length}`);
  };
  const changed: string[] = [];
  if (patch.number !== undefined && patch.number !== inv.number) {
    const dup = await one("SELECT 1 FROM invoices WHERE workspace_id=$1 AND lower(number)=lower($2) AND id<>$3", [
      workspaceId,
      patch.number,
      inv.id,
    ]);
    if (dup) throw new Error(`An invoice numbered ${patch.number} already exists.`);
    add("number", patch.number.trim());
    changed.push("number");
  }
  if (patch.client_name !== undefined) (add("client_name", patch.client_name.trim()), changed.push("client name"));
  if (patch.client_email !== undefined)
    (add("client_email", patch.client_email.trim().toLowerCase()), changed.push("client email"));
  if (patch.amount !== undefined) (add("amount_minor", toMinor(patch.amount)), changed.push("amount"));
  if (patch.currency !== undefined) (add("currency", patch.currency.toUpperCase()), changed.push("currency"));
  if (patch.description !== undefined) (add("description", patch.description || null), changed.push("description"));
  if (patch.due_date !== undefined) (add("due_date", patch.due_date), changed.push("due date"));
  if (patch.reminders_paused !== undefined) {
    add("reminders_paused", patch.reminders_paused);
    changed.push(patch.reminders_paused ? "reminders paused" : "reminders resumed");
  }

  let skipped: string[] = [];
  await tx(async (q) => {
    if (sets.length) {
      params.push(inv.id);
      await q(`UPDATE invoices SET ${sets.join(", ")}, updated_at=now() WHERE id=$${params.length}`, params);
    }
    if (opts.reminders) {
      const due = patch.due_date ?? inv.due_date;
      const { planned, skipped: sk } = planReminders(opts.reminders, due);
      skipped = sk;
      await q(`DELETE FROM reminders WHERE invoice_id=$1 AND status IN ('SCHEDULED','FAILED','CANCELLED')`, [inv.id]);
      let pos = 100;
      for (const p of planned) {
        await q(
          `INSERT INTO reminders (invoice_id, position, tone, subject, body, send_at) VALUES ($1,$2,$3,$4,$5,$6)`,
          [inv.id, pos++, p.spec.tone || "friendly", p.spec.subject, p.spec.body, p.sendAt]
        );
      }
      changed.push(`reminder schedule (${planned.length} scheduled)`);
    }
    if (changed.length) {
      await q(`INSERT INTO invoice_events (invoice_id, type, message) VALUES ($1,'UPDATED',$2)`, [
        inv.id,
        `Updated by ${opts.source ?? "the dashboard"}: ${changed.join(", ")}.`,
      ]);
    }
  });
  return { invoice: (await getInvoice(workspaceId, inv.id))!, skipped };
}

export async function markPaid(workspaceId: string, ref: string, note?: string, source = "the dashboard") {
  const inv = await getInvoice(workspaceId, ref);
  if (!inv) throw new Error("Invoice not found.");
  await tx(async (q) => {
    await q(`UPDATE invoices SET status='PAID', paid_at=now(), updated_at=now() WHERE id=$1`, [inv.id]);
    await q(`UPDATE reminders SET status='CANCELLED' WHERE invoice_id=$1 AND status IN ('SCHEDULED','FAILED')`, [
      inv.id,
    ]);
    await q(`INSERT INTO invoice_events (invoice_id, type, message) VALUES ($1,'MARKED_PAID',$2)`, [
      inv.id,
      `Marked as paid by ${source}.${note ? ` Note: ${note}` : ""} Pending reminders cancelled.`,
    ]);
  });
  return (await getInvoice(workspaceId, inv.id))!;
}

export async function markUnpaid(workspaceId: string, ref: string) {
  const inv = await getInvoice(workspaceId, ref);
  if (!inv) throw new Error("Invoice not found.");
  await tx(async (q) => {
    await q(
      `UPDATE invoices SET status='UNPAID', paid_at=NULL, reported_at=NULL, payment_note=NULL, updated_at=now() WHERE id=$1`,
      [inv.id]
    );
    await q(`INSERT INTO invoice_events (invoice_id, type, message) VALUES ($1,'REOPENED',$2)`, [
      inv.id,
      "Invoice reopened as unpaid.",
    ]);
  });
}

export async function acceptExtension(workspaceId: string, ref: string) {
  const inv = await getInvoice(workspaceId, ref);
  if (!inv || !inv.requested_date) throw new Error("No extension to accept.");
  await tx(async (q) => {
    await q(
      `UPDATE invoices SET status='UNPAID', due_date=requested_date, requested_date=NULL, extension_note=NULL, updated_at=now() WHERE id=$1`,
      [inv.id]
    );
    await q(`INSERT INTO invoice_events (invoice_id, type, message) VALUES ($1,'EXTENSION_ACCEPTED',$2)`, [
      inv.id,
      `Extension accepted. New due date: ${dateLabel(inv.requested_date)}.`,
    ]);
  });
}

export async function deleteInvoice(workspaceId: string, ref: string) {
  const inv = await getInvoice(workspaceId, ref);
  if (!inv) return;
  await query("DELETE FROM invoices WHERE id=$1", [inv.id]);
}

/* ---------- reminders CRUD (dashboard) ---------- */

export async function ownedReminder(workspaceId: string, reminderId: string) {
  return one<ReminderRow & { workspace_id: string }>(
    `SELECT r.*, i.workspace_id FROM reminders r JOIN invoices i ON i.id=r.invoice_id
     WHERE r.id=$1 AND i.workspace_id=$2`,
    [reminderId, workspaceId]
  );
}

/* ---------- sending ---------- */

export const DAILY_SEND_LIMIT = 30;

export function isDemoWorkspace(email: string) {
  return email.toLowerCase() === (process.env.DEMO_EMAIL || "demo@nudge.app").toLowerCase();
}

async function sentLast24h(workspaceId: string) {
  const row = await one<{ n: number }>(
    `SELECT count(*)::int AS n FROM reminders r JOIN invoices i ON i.id=r.invoice_id
     WHERE i.workspace_id=$1 AND r.status='SENT' AND r.sent_at > now() - interval '24 hours'`,
    [workspaceId]
  );
  return row?.n ?? 0;
}

export async function deliverReminder(reminderId: string, origin?: string) {
  const row = await one<ReminderRow & { workspace_name: string; sender_name: string | null; ws_email: string }>(
    `SELECT r.*, w.name AS workspace_name, w.sender_name, w.email AS ws_email
     FROM reminders r JOIN invoices i ON i.id=r.invoice_id JOIN workspaces w ON w.id=i.workspace_id
     WHERE r.id=$1`,
    [reminderId]
  );
  if (!row) return { ok: false as const, error: "Reminder not found" };
  const inv = await one<InvoiceRow>("SELECT * FROM invoices WHERE id=$1", [row.invoice_id]);
  if (!inv) return { ok: false as const, error: "Invoice not found" };
  const sender = row.sender_name || row.workspace_name;
  const subject = renderTemplate(row.subject, inv, sender, origin);
  const body = renderTemplate(row.body, inv, sender, origin);
  const mail = reminderEmail({
    body,
    payUrl: `${appUrl(origin)}/i/${inv.public_token}`,
    amount: money(inv.amount_minor, inv.currency),
    dueDate: dateLabel(inv.due_date),
    number: inv.number,
    senderName: sender,
  });
  let res: MailResult;
  if (isDemoWorkspace(row.ws_email)) {
    // The shared demo workspace never sends real email (anyone can type any address into it).
    res = { ok: true, simulated: true };
  } else if ((await sentLast24h(inv.workspace_id)) >= DAILY_SEND_LIMIT) {
    res = { ok: false, error: `Daily sending limit reached (${DAILY_SEND_LIMIT} emails per 24h)` };
  } else {
    res = await sendMail({
      to: inv.client_email,
      subject,
      text: mail.text,
      html: mail.html,
      replyTo: row.ws_email,
      fromName: sender,
    });
  }
  if (res.ok) {
    await query(`UPDATE reminders SET status='SENT', sent_at=now(), error=NULL WHERE id=$1`, [reminderId]);
    await addEvent(
      inv.id,
      "REMINDER_SENT",
      `Reminder “${subject}” ${res.simulated ? "simulated (no email key configured)" : "emailed"} to ${inv.client_email}.`
    );
  } else {
    await query(`UPDATE reminders SET status='FAILED', error=$2 WHERE id=$1`, [reminderId, res.error]);
    await addEvent(inv.id, "REMINDER_FAILED", `Reminder “${subject}” failed: ${res.error}`);
  }
  return res;
}

export async function runDueReminders(origin?: string, limit = 25) {
  // Unstick anything claimed but never finished (crashed worker).
  await query(
    `UPDATE reminders SET status='SCHEDULED', claimed_at=NULL WHERE status='SENDING' AND claimed_at < now() - interval '10 minutes'`
  );
  const claimed = await query<{ id: string }>(
    `UPDATE reminders SET status='SENDING', claimed_at=now()
     WHERE id IN (
       SELECT r.id FROM reminders r JOIN invoices i ON i.id = r.invoice_id
       WHERE r.status='SCHEDULED' AND r.send_at <= now()
         AND i.status NOT IN ('PAID','PAYMENT_REPORTED') AND i.reminders_paused = false
       ORDER BY r.send_at
       FOR UPDATE OF r SKIP LOCKED
       LIMIT $1
     ) RETURNING id`,
    [limit]
  );
  let sent = 0;
  let failed = 0;
  for (const c of claimed) {
    const res = await deliverReminder(c.id, origin);
    if (res.ok) sent++;
    else failed++;
  }
  return { claimed: claimed.length, sent, failed };
}

/* ---------- summary ---------- */

export async function summary(workspaceId: string) {
  const today = todayIST();
  const rows = await query<{
    currency: string;
    outstanding: number;
    outstanding_n: number;
    overdue: number;
    overdue_n: number;
    reported: number;
    reported_n: number;
    paid_month: number;
    paid_month_n: number;
  }>(
    `SELECT currency,
       COALESCE(sum(amount_minor) FILTER (WHERE status <> 'PAID'),0)::bigint AS outstanding,
       count(*) FILTER (WHERE status <> 'PAID')::int AS outstanding_n,
       COALESCE(sum(amount_minor) FILTER (WHERE status='UNPAID' AND due_date < $2),0)::bigint AS overdue,
       count(*) FILTER (WHERE status='UNPAID' AND due_date < $2)::int AS overdue_n,
       COALESCE(sum(amount_minor) FILTER (WHERE status='PAYMENT_REPORTED'),0)::bigint AS reported,
       count(*) FILTER (WHERE status='PAYMENT_REPORTED')::int AS reported_n,
       COALESCE(sum(amount_minor) FILTER (WHERE status='PAID' AND paid_at >= date_trunc('month', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata'),0)::bigint AS paid_month,
       count(*) FILTER (WHERE status='PAID' AND paid_at >= date_trunc('month', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata')::int AS paid_month_n
     FROM invoices WHERE workspace_id=$1 GROUP BY currency`,
    [workspaceId, today]
  );
  const upcoming = await one<{ n: number }>(
    `SELECT count(*)::int AS n FROM reminders r JOIN invoices i ON i.id=r.invoice_id
     WHERE i.workspace_id=$1 AND r.status='SCHEDULED' AND r.send_at < now() + interval '7 days'`,
    [workspaceId]
  );
  const extension = await one<{ n: number }>(
    `SELECT count(*)::int AS n FROM invoices WHERE workspace_id=$1 AND status='EXTENSION_REQUESTED'`,
    [workspaceId]
  );
  return { rows, upcomingReminders: upcoming?.n ?? 0, extensionRequests: extension?.n ?? 0 };
}

export function moneyList(rows: { currency: string }[], pick: (r: never) => number): string {
  const parts = (rows as never[])
    .map((r) => ({ cur: (r as { currency: string }).currency, v: pick(r) }))
    .filter((p) => p.v > 0)
    .map((p) => money(p.v, p.cur));
  return parts.length ? parts.join(" + ") : money(0, rows[0]?.currency ?? "INR");
}

/* ---------- public (client) side ---------- */

export async function getByToken(token: string) {
  const inv = await one<InvoiceRow & { workspace_name: string; sender_name: string | null; ws_email: string }>(
    `SELECT i.*, w.name AS workspace_name, w.sender_name, w.email AS ws_email
     FROM invoices i JOIN workspaces w ON w.id=i.workspace_id WHERE i.public_token=$1`,
    [token]
  );
  return inv;
}

export async function recordOpen(inv: InvoiceRow) {
  const recent = await one(
    `SELECT 1 FROM invoice_events WHERE invoice_id=$1 AND type='LINK_OPENED' AND created_at > now() - interval '30 minutes'`,
    [inv.id]
  );
  if (!recent) await addEvent(inv.id, "LINK_OPENED", "Client opened the invoice page.");
}

async function notifyOwner(inv: InvoiceRow & { ws_email: string }, heading: string, lines: string[], origin?: string) {
  if (isDemoWorkspace(inv.ws_email)) return;
  const mail = ownerNoticeEmail({
    heading,
    lines,
    url: `${appUrl(origin)}/dashboard/invoices/${inv.id}`,
  });
  await sendMail({ to: inv.ws_email, subject: `${heading} (${inv.number})`, text: mail.text, html: mail.html });
}

async function tooManyClientActions(invoiceId: string) {
  const row = await one<{ n: number }>(
    `SELECT count(*)::int AS n FROM invoice_events
     WHERE invoice_id=$1 AND type IN ('PAYMENT_REPORTED','EXTENSION_REQUESTED') AND created_at > now() - interval '1 hour'`,
    [invoiceId]
  );
  return (row?.n ?? 0) >= 5;
}

export async function reportPayment(token: string, note: string, origin?: string) {
  const inv = await getByToken(token);
  if (!inv) throw new Error("Invoice not found");
  if (inv.status === "PAID") return;
  if (await tooManyClientActions(inv.id)) return;
  await query(
    `UPDATE invoices SET status='PAYMENT_REPORTED', payment_note=$2, reported_at=now(), updated_at=now() WHERE id=$1`,
    [inv.id, note || null]
  );
  await addEvent(inv.id, "PAYMENT_REPORTED", `Client says they've paid.${note ? ` Note: “${note}”` : ""} Waiting for you to confirm.`);
  await notifyOwner(
    inv,
    `${inv.client_name} says they've paid`,
    [`Invoice ${inv.number} (${money(inv.amount_minor, inv.currency)}) was marked “I've paid” by the client.`, note ? `Their note: ${note}` : "Check your account, then mark it paid in Nudge."],
    origin
  );
}

export async function requestExtension(token: string, date: string, note: string, origin?: string) {
  const inv = await getByToken(token);
  if (!inv) throw new Error("Invoice not found");
  if (inv.status === "PAID") return;
  if (await tooManyClientActions(inv.id)) return;
  await query(
    `UPDATE invoices SET status='EXTENSION_REQUESTED', requested_date=$2, extension_note=$3, updated_at=now() WHERE id=$1`,
    [inv.id, date || null, note || null]
  );
  await addEvent(
    inv.id,
    "EXTENSION_REQUESTED",
    `Client asked for more time${date ? ` until ${dateLabel(date)}` : ""}.${note ? ` Note: “${note}”` : ""}`
  );
  await notifyOwner(
    inv,
    `${inv.client_name} asked for more time`,
    [`Invoice ${inv.number} (${money(inv.amount_minor, inv.currency)})${date ? `: they proposed ${dateLabel(date)}` : ""}.`, note ? `Their note: ${note}` : "Accept or ignore it from the dashboard."],
    origin
  );
}
