# Nudge: invoices that chase themselves

Tell Claude to chase an invoice. Claude reads it and drafts the reminder emails, then sends them into Nudge over **MCP**.
Nudge stores the invoice, sends the reminders on schedule (even after the chat is closed), hosts a client page where the
client can say "I've paid" or ask for more time, and shows you everything in an editable dashboard.

**There is no AI inside this app.** No OpenAI/Anthropic keys exist anywhere in the code. Claude does the thinking on the
customer's own plan; Nudge only stores, schedules, sends and serves pages.

## Stack
Next.js 16 (App Router, TypeScript) · Postgres (`pg`, plain SQL) · MCP TypeScript SDK (Streamable HTTP, stateless) ·
Better Auth (email + password) · Resend (email) · Tailwind v4 + custom neo-brutalist design system · deployed on Vercel.

## 1. Run locally
```bash
npm install
cp .env.example .env       # fill in DATABASE_URL, SESSION_SECRET, CRON_SECRET (and RESEND_API_KEY if you have it)
npm run db:setup           # creates the Better Auth + Nudge tables (safe to re-run)
npm run seed               # demo workspace: demo@nudge.app / nudge-demo
npm run dev                # http://localhost:3000
```
Without `RESEND_API_KEY`, emails are **simulated** in dev (logged + shown on the timeline), so you can test everything.

## 2. Deploy (Vercel + Neon + Resend)
1. **Neon**: create a project, copy the *pooled* connection string → `DATABASE_URL`.
2. Run `npm run db:setup` and `npm run seed` once on your machine with that `DATABASE_URL` in `.env`.
3. **Resend**: create an API key → `RESEND_API_KEY`. To email *anyone*, verify a domain (Domains → Add, use a subdomain such
   as `mail.yourdomain.cv`, add the DNS records) and set `EMAIL_FROM="Nudge <nudge@mail.yourdomain.cv>"`.
   Until then Resend only delivers to your own account email.
4. **Vercel**: import the GitHub repo and add these env vars:
   `DATABASE_URL`, `SESSION_SECRET`, `CRON_SECRET`, `APP_URL` (your final https URL), `RESEND_API_KEY`, `EMAIL_FROM`,
   `DEMO_EMAIL`, `DEMO_PASSWORD`.
5. **Scheduler** (reminders are sent by hitting one endpoint every minute):
   - Easiest/most precise: [cron-job.org](https://cron-job.org), a job every minute: `POST https://YOUR_APP/api/cron/send-reminders`
     with header `Authorization: Bearer <CRON_SECRET>`.
   - Or use the included GitHub Action (`.github/workflows/cron.yml`, runs about every 5 min). Add repo secrets `APP_URL` and `CRON_SECRET`.
   - For demos you can also press **Run scheduler now** on the Connect page.

## 3. Connect Claude
Log in → **Connect Claude** → copy your private MCP link (`https://YOUR_APP/api/mcp/ndg_...`).
In Claude: **Settings → Connectors → Add custom connector**, name it *Nudge*, paste the link, save, and enable it in a chat.

Try: *"Here's an invoice for ₹25,000 from Acme Studios (accounts@acme.com), due 10 Dec. Add it to Nudge and chase them politely, getting firmer if they stay silent."*

### MCP tools
| Tool | What it does |
| --- | --- |
| `create_invoice` | Saves an invoice + Claude-drafted reminder sequence |
| `list_invoices` | Lists invoices by status/search |
| `update_invoice` | Edits details, pauses reminders, replaces unsent reminders |
| `mark_paid` | Marks paid and cancels pending reminders |
| `get_overdue_summary` | "How much am I waiting on?" totals + what needs attention |

## How it fits together
- `app/api/mcp/[key]/route.ts`: stateless MCP endpoint; the API key in the URL picks the workspace.
- `lib/invoices.ts`: all invoice logic (create, reminders planning, status changes, sending, summary).
- `app/api/cron/send-reminders/route.ts`: claims due reminders with `FOR UPDATE SKIP LOCKED` (no double sends), sends via Resend.
- Statuses: `UNPAID` (shown as Overdue once past due) → `PAYMENT_REPORTED` (client click, **never** auto-paid) → `PAID` (only the owner confirms), plus `EXTENSION_REQUESTED`.
- `app/i/[token]`: the public client page (unguessable token, `noindex`).
- `db/schema.sql`: the whole schema.

## Extras
- **Export CSV** on the dashboard downloads all invoices.
- The shared **demo workspace** shows a banner and never sends real email (reminders are simulated), because anyone can use it.
- Safeguards: max 30 reminder emails per workspace per 24h; max 5 client "paid/extension" actions per invoice per hour.

## Security notes
- Login/signup use **Better Auth** (scrypt password hashing, httpOnly session cookies). Each user owns one workspace.
- The MCP link is a secret; **Rotate key** on the Connect page invalidates it.
- Reminders from a client click never mark an invoice paid; only the owner can.
