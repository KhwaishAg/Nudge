import Link from "next/link";
import { requireWorkspace } from "@/lib/auth";
import { displayStatus, listInvoices, moneyList, summary } from "@/lib/invoices";
import { dateLabel, money, relativeTime } from "@/lib/format";
import { PageTitle, StatusStamp } from "@/components/ui";

export const dynamic = "force-dynamic";

const FILTERS: [string, string][] = [
  ["", "All"],
  ["OPEN", "Open"],
  ["OVERDUE", "Overdue"],
  ["PAYMENT_REPORTED", "Says paid"],
  ["EXTENSION_REQUESTED", "Wants time"],
  ["PAID", "Paid"],
];

export default async function Dashboard({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string }>;
}) {
  const ws = await requireWorkspace();
  const { status = "", q = "" } = await searchParams;
  const [s, rows] = await Promise.all([summary(ws.id), listInvoices(ws.id, { status, q })]);
  const total = s.rows.reduce((n, r) => n + r.outstanding_n, 0);
  const overdueN = s.rows.reduce((n, r) => n + r.overdue_n, 0);
  const reportedN = s.rows.reduce((n, r) => n + r.reported_n, 0);

  const cards = [
    { label: "Waiting on", value: moneyList(s.rows, (r: (typeof s.rows)[number]) => r.outstanding), sub: `${total} open invoice${total === 1 ? "" : "s"}`, cls: "bg-haldi", tilt: "tilt-l" },
    { label: "Overdue", value: moneyList(s.rows, (r: (typeof s.rows)[number]) => r.overdue), sub: `${overdueN} to chase`, cls: "bg-chilli text-white", tilt: "tilt-r" },
    { label: "Says paid", value: moneyList(s.rows, (r: (typeof s.rows)[number]) => r.reported), sub: `${reportedN} to verify`, cls: "bg-gulab", tilt: "tilt-l" },
    { label: "Collected this month", value: moneyList(s.rows, (r: (typeof s.rows)[number]) => r.paid_month), sub: `${s.upcomingReminders} reminders going out this week`, cls: "bg-pista", tilt: "tilt-r" },
  ];

  return (
    <>
      <PageTitle
        sub="Everything Claude has handed over, and what Nudge is doing about it."
        right={
          <div className="flex gap-3">
            <a href="/dashboard/export" className="btn btn-paper">
              ⬇ Export CSV
            </a>
            <Link href="/dashboard/new" className="btn btn-chilli">
              + New invoice
            </Link>
          </div>
        }
      >
        Paisa tracker
      </PageTitle>

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5 mb-10">
        {cards.map((c) => (
          <div key={c.label} className={`card-tint ${c.cls} ${c.tilt} p-5`}>
            <div className="font-display font-bold text-sm uppercase tracking-wider opacity-80">{c.label}</div>
            <div className="mono text-3xl font-bold mt-2 break-words">{c.value}</div>
            <div className="text-sm font-medium mt-1 opacity-80">{c.sub}</div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div className="flex flex-wrap gap-2">
          {FILTERS.map(([v, l]) => (
            <Link
              key={v}
              href={`/dashboard?${new URLSearchParams({ ...(v ? { status: v } : {}), ...(q ? { q } : {}) }).toString()}`}
              className={`chip ${status === v ? "chip-on" : ""}`}
            >
              {l}
            </Link>
          ))}
        </div>
        <form className="flex gap-2">
          {status && <input type="hidden" name="status" value={status} />}
          <input name="q" defaultValue={q} placeholder="Search client or number" className="input !py-1.5 !w-56" />
          <button className="btn btn-sm btn-ink">Search</button>
        </form>
      </div>

      {rows.length === 0 ? (
        <div className="card p-10 text-center">
          <div className="text-5xl">🪁</div>
          <h2 className="text-3xl font-extrabold mt-3">Nothing here yet</h2>
          <p className="text-muted mt-2 max-w-md mx-auto">
            Connect Nudge to Claude and ask it to chase an invoice, or add one by hand.
          </p>
          <div className="mt-5 flex justify-center gap-3">
            <Link href="/dashboard/connect" className="btn btn-pista">Connect Claude</Link>
            <Link href="/dashboard/new" className="btn btn-haldi">Add manually</Link>
          </div>
        </div>
      ) : (
        <ul className="space-y-4">
          {rows.map((r) => {
            const st = displayStatus(r);
            return (
              <li key={r.id}>
                <Link
                  href={`/dashboard/invoices/${r.id}`}
                  className="card block p-5 no-underline text-ink hover:translate-x-[-2px] hover:translate-y-[-2px] hover:shadow-[8px_8px_0_#16110D] transition"
                >
                  <div className="flex flex-wrap items-center gap-x-6 gap-y-3 justify-between">
                    <div className="min-w-0">
                      <div className="font-display font-extrabold text-xl truncate">{r.client_name}</div>
                      <div className="hint mono">{r.number} · {r.client_email}</div>
                    </div>
                    <div className="text-right">
                      <div className="mono text-2xl font-bold">{money(r.amount_minor, r.currency)}</div>
                      <div className="hint">Due {dateLabel(r.due_date)}</div>
                    </div>
                    <div className="w-32 flex justify-end">
                      <StatusStamp status={st} />
                    </div>
                  </div>
                  <div className="mt-3 pt-3 border-t-[3px] border-dashed border-ink/20 flex flex-wrap gap-3 text-sm font-medium">
                    <span className="chip !text-xs">📨 {r.reminders_sent}/{r.reminders_total} reminders sent</span>
                    {r.reminders_paused && <span className="chip !text-xs bg-haldi">⏸ paused</span>}
                    {r.next_reminder && st !== "PAID" && (
                      <span className="chip !text-xs">⏰ next {relativeTime(r.next_reminder)}</span>
                    )}
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
