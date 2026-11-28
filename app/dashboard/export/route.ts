import { currentWorkspace } from "@/lib/auth";
import { query } from "@/lib/db";
import { displayStatus, type InvoiceRow } from "@/lib/invoices";
import { todayIST } from "@/lib/format";

export const dynamic = "force-dynamic";

const esc = (v: unknown) => {
  const s = v == null ? "" : String(v);
  // Neutralise spreadsheet formula injection too.
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export async function GET() {
  const ws = await currentWorkspace();
  if (!ws) return new Response("Unauthorized", { status: 401 });
  const rows = await query<InvoiceRow & { sent: number; total: number }>(
    `SELECT i.*,
       (SELECT count(*)::int FROM reminders r WHERE r.invoice_id=i.id AND r.status='SENT') AS sent,
       (SELECT count(*)::int FROM reminders r WHERE r.invoice_id=i.id AND r.status <> 'CANCELLED') AS total
     FROM invoices i WHERE i.workspace_id=$1 ORDER BY i.created_at DESC`,
    [ws.id]
  );
  const head = ["Invoice", "Client", "Client email", "Amount", "Currency", "Due date", "Status", "Reminders sent", "Reminders total", "Paid at", "Created at"];
  const lines = [head.join(",")];
  for (const r of rows) {
    lines.push(
      [
        r.number,
        r.client_name,
        r.client_email,
        (r.amount_minor / 100).toFixed(2),
        r.currency,
        r.due_date,
        displayStatus(r),
        r.sent,
        r.total,
        r.paid_at ? new Date(r.paid_at).toISOString() : "",
        new Date(r.created_at).toISOString(),
      ]
        .map(esc)
        .join(",")
    );
  }
  return new Response("﻿" + lines.join("\r\n") + "\r\n", {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="nudge-invoices-${todayIST()}.csv"`,
    },
  });
}
