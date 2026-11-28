# Nudge: build spec (source of truth)

**One-liner:** Claude reads an invoice and drafts reminders; Nudge schedules/sends them, hosts the client page, tracks replies.
**Assignment rules covered:** works from Claude (MCP) · person can edit (dashboard) · live URL · no AI inside.

## Design system
Palette: paper `#FFF3DC`, ink `#16110D`, haldi `#FFB400`, chilli `#FF4B2B`, pista `#B8E04A`, gulab `#FF5C93`.
Thick 3px ink borders, hard offset shadows, slightly tilted cards, rubber-stamp status badges.
Fonts: Bricolage Grotesque (display), DM Sans (body), JetBrains Mono (numbers). Tokens live in `app/globals.css`.

## Data model (`db/schema.sql`)
`workspaces` · `invoices` (status UNPAID | PAYMENT_REPORTED | EXTENSION_REQUESTED | PAID; overdue is derived from due date) ·
`reminders` (SCHEDULED | SENDING | SENT | FAILED | CANCELLED) · `invoice_events` (timeline).

## Flows
1. Claude → `create_invoice` → invoice + reminders saved, dashboard + client URLs returned.
2. Owner edits reminders (subject, body, tone, send time) in the dashboard, or presses *Send now*.
3. Cron → `/api/cron/send-reminders` → claim due reminders (skips PAID / PAYMENT_REPORTED / paused) → Resend → timeline event.
4. Client opens `/i/<token>` → "I've paid" (→ PAYMENT_REPORTED, owner emailed) or "Need more time" (→ EXTENSION_REQUESTED).
5. Owner confirms → `PAID` (pending reminders cancelled, confetti).

## Business (for the video, all assumptions, not validated)
- Cost per customer ≈ hosting + email cents; no AI cost.
- Pricing idea: free for a few active invoices; ₹499/mo Pro; ₹1,499/mo Business.
- First 100 customers: freelancer/agency communities, LinkedIn & X, CA/accountant partnerships.
- Year 1: paying freelancers/SMEs. Year 3: payment links + collections integrations.
