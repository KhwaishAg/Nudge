import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { Workspace } from "./auth";
import {
  appUrl,
  createInvoice,
  daysOverdue,
  displayStatus,
  getInvoiceBundle,
  listInvoices,
  markPaid,
  summary,
  updateInvoice,
  type InvoiceRow,
} from "./invoices";
import { dateLabel, money } from "./format";

const reminderSchema = z.object({
  tone: z.enum(["friendly", "gentle", "firm", "final"]).optional().describe("Tone label shown in the dashboard."),
  subject: z.string().describe("Email subject line. May use placeholders."),
  body: z
    .string()
    .describe(
      "Email body as plain text (blank line between paragraphs). Use placeholders instead of hard-coding facts: {{client_name}}, {{amount}}, {{due_date}}, {{invoice_number}}, {{days_overdue}}, {{sender_name}}. Do NOT include the payment link; Nudge adds a button to the invoice page automatically."
    ),
  days_from_due: z
    .number()
    .int()
    .optional()
    .describe("When to send, in days relative to the due date (0 = due date, 3 = three days after, -2 = two days before). Use for invoices that are not overdue yet."),
  days_from_now: z
    .number()
    .int()
    .optional()
    .describe("When to send, in days from today. Prefer this for invoices that are ALREADY overdue (0 = send in about a minute)."),
  minutes_from_now: z.number().int().optional().describe("For demos/testing only: send N minutes from now."),
  send_at: z.string().optional().describe("Exact ISO datetime, or YYYY-MM-DD (sent at 10:00 IST)."),
});

function view(inv: InvoiceRow, origin: string, extra: Record<string, unknown> = {}) {
  const status = displayStatus(inv);
  return {
    id: inv.id,
    invoice_number: inv.number,
    client_name: inv.client_name,
    client_email: inv.client_email,
    amount: money(inv.amount_minor, inv.currency),
    due_date: inv.due_date,
    status,
    ...(status === "OVERDUE" ? { days_overdue: daysOverdue(inv.due_date) } : {}),
    reminders_paused: inv.reminders_paused,
    dashboard_url: `${appUrl(origin)}/dashboard/invoices/${inv.id}`,
    client_page_url: `${appUrl(origin)}/i/${inv.public_token}`,
    ...extra,
  };
}

const text = (data: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
});
const fail = (message: string) => ({
  content: [{ type: "text" as const, text: message }],
  isError: true as const,
});

export function buildServer(ws: Workspace, origin: string) {
  const server = new McpServer({ name: "nudge", version: "1.0.0" });

  server.registerTool(
    "create_invoice",
    {
      title: "Create invoice and schedule reminders",
      description:
        "Add an unpaid invoice to Nudge and schedule automated payment-reminder emails to the client. " +
        "Read the invoice the user gave you, extract the details, and ALSO draft a sequence of 3 reminder emails that escalate in tone " +
        "(friendly → gentle → firm), matching the user's wishes. Nudge stores everything, sends the emails on schedule even after this chat ends, " +
        "and hosts a client page where the client can say 'I've paid' or ask for more time. " +
        "If the client's email is missing, ask the user for it before calling this tool. " +
        "For an invoice that is already overdue, schedule reminders with days_from_now (e.g. 0, 3, 7); otherwise use days_from_due (e.g. 0, 3, 7).",
      inputSchema: {
        client_name: z.string().describe("Client or company name."),
        client_email: z.string().email().describe("Where reminders are sent."),
        amount: z.number().positive().describe("Invoice total in major currency units, e.g. 25000 for ₹25,000."),
        currency: z.string().length(3).optional().describe("ISO currency code. Defaults to INR."),
        due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("Due date, YYYY-MM-DD."),
        invoice_number: z.string().optional().describe("Invoice number as written on the invoice. Auto-generated if omitted."),
        description: z.string().optional().describe("What the invoice is for, one line."),
        reminders: z.array(reminderSchema).max(8).optional().describe("The reminder emails you drafted (usually 3)."),
      },
    },
    async (a) => {
      try {
        const { invoice, skipped } = await createInvoice(
          ws.id,
          {
            client_name: a.client_name,
            client_email: a.client_email,
            amount: a.amount,
            currency: a.currency,
            due_date: a.due_date,
            number: a.invoice_number,
            description: a.description,
            reminders: a.reminders,
          },
          "Claude"
        );
        const bundle = await getInvoiceBundle(ws.id, invoice.id);
        return text(
          view(invoice, origin, {
            scheduled_reminders: bundle?.reminders.map((r) => ({
              tone: r.tone,
              subject: r.subject,
              send_at: r.send_at,
            })),
            ...(skipped.length
              ? { warning: `These reminders were already in the past and were not scheduled: ${skipped.join("; ")}. Use days_from_now for overdue invoices.` }
              : {}),
            message: "Invoice saved. The user can review and edit the reminders on the dashboard.",
          })
        );
      } catch (e) {
        return fail(e instanceof Error ? e.message : "Failed to create invoice");
      }
    }
  );

  server.registerTool(
    "list_invoices",
    {
      title: "List invoices",
      description:
        "List the user's invoices with status. Status values: OVERDUE, UNPAID (not yet due), PAYMENT_REPORTED (client says paid, awaiting confirmation), EXTENSION_REQUESTED, PAID, OPEN (everything not paid).",
      inputSchema: {
        status: z.enum(["OPEN", "OVERDUE", "UNPAID", "PAYMENT_REPORTED", "EXTENSION_REQUESTED", "PAID"]).optional(),
        search: z.string().optional().describe("Match client name, email or invoice number."),
        limit: z.number().int().min(1).max(100).optional(),
      },
    },
    async (a) => {
      const rows = await listInvoices(ws.id, { status: a.status, q: a.search, limit: a.limit ?? 25 });
      return text({
        count: rows.length,
        invoices: rows.map((r) =>
          view(r, origin, {
            reminders_sent: r.reminders_sent,
            reminders_total: r.reminders_total,
            next_reminder_at: r.next_reminder,
          })
        ),
      });
    }
  );

  server.registerTool(
    "update_invoice",
    {
      title: "Update an invoice or its reminders",
      description:
        "Edit an invoice (client details, amount, due date, description), pause/resume its reminders, or replace its not-yet-sent reminders with a new drafted sequence. Identify the invoice by its invoice number or id.",
      inputSchema: {
        invoice: z.string().describe("Invoice number (e.g. INV-004) or id."),
        client_name: z.string().optional(),
        client_email: z.string().email().optional(),
        amount: z.number().positive().optional(),
        currency: z.string().length(3).optional(),
        due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        description: z.string().optional(),
        pause_reminders: z.boolean().optional().describe("true to pause all reminders, false to resume."),
        replace_reminders: z
          .array(reminderSchema)
          .max(8)
          .optional()
          .describe("Replaces every reminder that has not been sent yet. Already-sent reminders stay in history."),
      },
    },
    async (a) => {
      try {
        const { invoice, skipped } = await updateInvoice(
          ws.id,
          a.invoice,
          {
            client_name: a.client_name,
            client_email: a.client_email,
            amount: a.amount,
            currency: a.currency,
            due_date: a.due_date,
            description: a.description,
            reminders_paused: a.pause_reminders,
          },
          { reminders: a.replace_reminders, source: "Claude" }
        );
        return text(
          view(invoice, origin, skipped.length ? { warning: `Not scheduled (already in the past): ${skipped.join("; ")}` } : {})
        );
      } catch (e) {
        return fail(e instanceof Error ? e.message : "Failed to update invoice");
      }
    }
  );

  server.registerTool(
    "mark_paid",
    {
      title: "Mark an invoice as paid",
      description:
        "Mark an invoice as paid once the user has confirmed the money arrived. This cancels any reminders still waiting to be sent. Only call this when the user says the payment was received.",
      inputSchema: {
        invoice: z.string().describe("Invoice number (e.g. INV-004) or id."),
        note: z.string().optional().describe("Optional note, e.g. UPI reference."),
      },
    },
    async (a) => {
      try {
        const inv = await markPaid(ws.id, a.invoice, a.note, "Claude");
        return text(view(inv, origin, { message: "Marked as paid. Remaining reminders were cancelled." }));
      } catch (e) {
        return fail(e instanceof Error ? e.message : "Failed to mark as paid");
      }
    }
  );

  server.registerTool(
    "get_overdue_summary",
    {
      title: "Money waiting to be collected",
      description:
        "Answer 'how much am I waiting to receive?' Returns outstanding, overdue and payment-reported totals, invoices that need the user's attention, and how many reminders are about to go out.",
      inputSchema: {},
    },
    async () => {
      const s = await summary(ws.id);
      const attention = await listInvoices(ws.id, { status: "OPEN", limit: 50 });
      const needs = attention
        .filter((i) => ["OVERDUE", "PAYMENT_REPORTED", "EXTENSION_REQUESTED"].includes(displayStatus(i)))
        .slice(0, 10)
        .map((i) => ({
          invoice_number: i.number,
          client_name: i.client_name,
          amount: money(i.amount_minor, i.currency),
          status: displayStatus(i),
          due_date: dateLabel(i.due_date),
          ...(i.requested_date ? { requested_new_date: dateLabel(i.requested_date) } : {}),
        }));
      return text({
        by_currency: s.rows.map((r) => ({
          currency: r.currency,
          outstanding: money(r.outstanding, r.currency),
          outstanding_invoices: r.outstanding_n,
          overdue: money(r.overdue, r.currency),
          overdue_invoices: r.overdue_n,
          payment_reported_awaiting_confirmation: money(r.reported, r.currency),
          paid_this_month: money(r.paid_month, r.currency),
        })),
        reminders_going_out_next_7_days: s.upcomingReminders,
        extension_requests: s.extensionRequests,
        needs_attention: needs,
        dashboard_url: `${appUrl(origin)}/dashboard`,
      });
    }
  );

  return server;
}
