import { Resend } from "resend";
import { escapeHtml } from "./format";

export type MailInput = {
  to: string;
  subject: string;
  text: string;
  html: string;
  replyTo?: string;
  fromName?: string;
};

export type MailResult = { ok: true; simulated: boolean; id?: string } | { ok: false; error: string };

function fromAddress(name?: string) {
  const raw = process.env.EMAIL_FROM || "Nudge <onboarding@resend.dev>";
  if (!name) return raw;
  // Keep the verified address, swap the display name.
  const m = raw.match(/<(.+)>/);
  const addr = m ? m[1] : raw;
  const safe = name.replace(/[<>"]/g, "").trim();
  return safe ? `${safe} via Nudge <${addr}>` : raw;
}

export async function sendMail(input: MailInput): Promise<MailResult> {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    // No key configured: don't pretend it went out silently in production.
    if (process.env.NODE_ENV === "production" && process.env.EMAIL_SIMULATE !== "1") {
      return { ok: false, error: "RESEND_API_KEY is not set" };
    }
    console.log(`[email:simulated] to=${input.to} subject=${input.subject}`);
    return { ok: true, simulated: true };
  }
  try {
    const resend = new Resend(key);
    const { data, error } = await resend.emails.send({
      from: fromAddress(input.fromName),
      to: input.to,
      subject: input.subject,
      text: input.text,
      html: input.html,
      replyTo: input.replyTo,
    });
    if (error) return { ok: false, error: `${error.name ?? "error"}: ${error.message}` };
    return { ok: true, simulated: false, id: data?.id };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

function paragraphs(text: string) {
  return text
    .split(/\n{2,}/)
    .map(
      (p) =>
        `<p style="margin:0 0 16px;font-size:16px;line-height:1.55;color:#16110D;">${escapeHtml(p).replace(/\n/g, "<br/>")}</p>`
    )
    .join("");
}

export function reminderEmail(opts: {
  body: string;
  payUrl: string;
  amount: string;
  dueDate: string;
  number: string;
  senderName: string;
}) {
  const { body, payUrl, amount, dueDate, number, senderName } = opts;
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#FFF3DC;font-family:'DM Sans',Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
    <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;">
      <tr><td style="padding:0 0 12px;font-weight:800;font-size:22px;letter-spacing:-0.5px;color:#16110D;">
        <span style="background:#FFB400;border:2px solid #16110D;padding:2px 10px;border-radius:6px;">Nudge!</span>
        <span style="font-size:13px;font-weight:600;margin-left:8px;color:#16110D;">on behalf of ${escapeHtml(senderName)}</span>
      </td></tr>
      <tr><td style="background:#ffffff;border:3px solid #16110D;border-radius:14px;box-shadow:6px 6px 0 #16110D;padding:28px;">
        ${paragraphs(body)}
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FFF3DC;border:2px dashed #16110D;border-radius:10px;margin:8px 0 22px;">
          <tr><td style="padding:14px 16px;font-size:13px;color:#16110D;">Invoice ${escapeHtml(number)}<br/>
            <span style="font-family:'JetBrains Mono',Menlo,monospace;font-size:26px;font-weight:700;">${escapeHtml(amount)}</span><br/>
            Due ${escapeHtml(dueDate)}</td></tr>
        </table>
        <a href="${payUrl}" style="display:inline-block;background:#FF4B2B;color:#ffffff;text-decoration:none;font-weight:800;font-size:16px;padding:14px 22px;border:3px solid #16110D;border-radius:10px;box-shadow:4px 4px 0 #16110D;">View invoice &amp; respond →</a>
        <p style="margin:22px 0 0;font-size:12px;color:#6b5f52;">Already paid? Open the invoice and tap “I’ve paid”. Need more time? Ask for it there too.</p>
      </td></tr>
      <tr><td style="padding:14px 4px;font-size:12px;color:#6b5f52;">Sent with Nudge, automated invoice follow-ups.</td></tr>
    </table>
  </td></tr></table></body></html>`;
  const text = `${body}\n\nInvoice ${number}: ${amount}, due ${dueDate}\nView and respond: ${payUrl}\n`;
  return { html, text };
}

export function ownerNoticeEmail(opts: { heading: string; lines: string[]; url: string }) {
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#FFF3DC;font-family:'DM Sans',Helvetica,Arial,sans-serif;">
  <div style="max-width:520px;margin:auto;background:#fff;border:3px solid #16110D;border-radius:14px;box-shadow:6px 6px 0 #16110D;padding:26px;color:#16110D;">
    <div style="font-weight:800;font-size:20px;margin-bottom:10px;">${escapeHtml(opts.heading)}</div>
    ${opts.lines.map((l) => `<p style="margin:0 0 10px;font-size:15px;line-height:1.5;">${escapeHtml(l)}</p>`).join("")}
    <a href="${opts.url}" style="display:inline-block;margin-top:8px;background:#FFB400;color:#16110D;text-decoration:none;font-weight:800;padding:12px 18px;border:3px solid #16110D;border-radius:10px;box-shadow:4px 4px 0 #16110D;">Open in Nudge →</a>
  </div></body></html>`;
  const text = `${opts.heading}\n\n${opts.lines.join("\n")}\n\n${opts.url}\n`;
  return { html, text };
}
