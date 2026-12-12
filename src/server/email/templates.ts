/**
 * Transactional emails in the Orqad AI CRM style: cream page, white card, ink text,
 * coral button. Table layout and inline styles so they look right in Gmail and Outlook.
 * Every value from a user is escaped.
 */
const INK = "#1b1a2e", CORAL = "#ff7b5c", CORAL_DEEP = "#b8431f", CREAM = "#fff8f3", SLATE = "#55546a", LINE = "#efe4dd", VIOLET = "#5b3df5";

export const esc = (s: string | null | undefined) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
export const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;
const fmtDate = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Dubai" });
const fmtPhone = (p: string | null) => (!p ? "" : p.startsWith("971") && p.length === 12 ? `+971 ${p.slice(3, 5)} ${p.slice(5, 8)} ${p.slice(8)}` : `+${p}`);

type Email = { subject: string; html: string; text: string };

function layout(o: { preheader: string; heading: string; body: string; cta?: { label: string; url: string }; footer?: string }) {
  const button = o.cta
    ? `<tr><td style="padding:8px 0 4px"><a href="${esc(o.cta.url)}" style="display:inline-block;background:${INK};color:#ffffff;text-decoration:none;font-weight:700;font-size:15px;padding:13px 24px;border-radius:999px">${esc(o.cta.label)}</a></td></tr>`
    : "";
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(o.heading)}</title></head>
<body style="margin:0;padding:0;background:${CREAM};font-family:'Plus Jakarta Sans',-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:${INK}">
<span style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(o.preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${CREAM}"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td style="padding:0 4px 18px">
  <table role="presentation" cellpadding="0" cellspacing="0"><tr>
    <td style="width:30px;height:30px;background:${CORAL};border-radius:50%"></td>
    <td style="padding-left:9px;font-size:22px;font-weight:800;letter-spacing:-0.5px;color:${INK}">orqad <span style="background:${VIOLET};color:#fff;font-size:10px;font-weight:800;padding:2px 6px;border-radius:999px;vertical-align:top">AI</span>
      <div style="font-size:9px;font-weight:800;letter-spacing:2px;color:${CORAL_DEEP};margin-top:2px">AI POWERED CRM</div></td>
  </tr></table>
</td></tr>
<tr><td style="background:#ffffff;border:1px solid ${LINE};border-radius:20px;padding:32px 28px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
    <tr><td style="font-size:24px;line-height:1.25;font-weight:800;letter-spacing:-0.4px;padding-bottom:14px">${o.heading}</td></tr>
    <tr><td style="font-size:15px;line-height:1.6;color:${SLATE}">${o.body}</td></tr>
    ${button}
  </table>
</td></tr>
<tr><td style="padding:18px 6px;font-size:12px;line-height:1.5;color:${SLATE}">${o.footer ?? "Orqad AI CRM · Powered by AI"}</td></tr>
</table></td></tr></table></body></html>`;
}

const p = (html: string) => `<p style="margin:0 0 14px">${html}</p>`;
const steps = (items: string[]) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:4px 0 18px">${items
    .map((t, i) => `<tr><td style="vertical-align:top;padding:0 10px 10px 0"><span style="display:inline-block;width:22px;height:22px;line-height:22px;text-align:center;border-radius:50%;background:#ffe6de;color:${CORAL_DEEP};font-size:12px;font-weight:800">${i + 1}</span></td><td style="padding-bottom:10px;font-size:14px;color:${INK}">${t}</td></tr>`)
    .join("")}</table>`;
const facts = (rows: [string, string][]) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 18px;background:${CREAM};border-radius:14px">${rows
    .map(([k, v]) => `<tr><td style="padding:9px 14px;font-size:13px;color:${SLATE};width:38%">${esc(k)}</td><td style="padding:9px 14px;font-size:14px;font-weight:600;color:${INK}">${v}</td></tr>`)
    .join("")}</table>`;

/** To the person who just signed up. */
export function signupReceivedEmail(o: { name: string; company: string; phone: string | null; url: string }): Email {
  const f = firstName(o.name);
  const phone = fmtPhone(o.phone);
  return {
    subject: `${f}, we've got your request for ${o.company}`,
    text: `Hi ${f},\n\nThanks for signing up ${o.company} to Orqad AI CRM. We review every new workspace personally. The Orqad AI team will call you${phone ? ` on ${phone}` : ""} to confirm your plan, usually within one working day.\n\nOnce approved, sign in at ${o.url}/login with this email.\n\nOrqad AI CRM`,
    html: layout({
      preheader: `We'll call you${phone ? ` on ${phone}` : ""} to switch ${o.company} on.`,
      heading: `Thanks, ${esc(f)}. Your request is in.`,
      body:
        p(`We review every new workspace personally. Here's what happens next for <b style="color:${INK}">${esc(o.company)}</b>:`) +
        steps([
          `We call you${phone ? ` on <b>${esc(phone)}</b>` : ""} to confirm your plan and seats, usually within one working day.`,
          "We switch your workspace on and email you straight away.",
          "You sign in, add your agents and connect Bayut, Property Finder, Meta and WhatsApp.",
        ]) +
        p("Questions before then? Just reply to this email."),
      cta: { label: "Check your status", url: `${o.url}/pending` },
    }),
  };
}

/** To Devmate admins when a company signs up. */
export function adminNewSignupEmail(o: { name: string; company: string; email: string; phone: string | null; orgId: string; url: string }): Email {
  const phone = fmtPhone(o.phone);
  return {
    subject: `New sign-up: ${o.company} (${o.name})`,
    text: `${o.company} signed up and is waiting for approval.\n\nOwner: ${o.name}\nEmail: ${o.email}\nMobile: ${phone || "—"}\n\nReview: ${o.url}/admin/${o.orgId}`,
    html: layout({
      preheader: `${o.name} · ${phone} · waiting for approval`,
      heading: `${esc(o.company)} is waiting for approval`,
      body:
        facts([
          ["Owner", esc(o.name)],
          ["Email", `<a href="mailto:${esc(o.email)}" style="color:${CORAL_DEEP}">${esc(o.email)}</a>`],
          ["Mobile", phone ? `<a href="tel:+${esc(o.phone)}" style="color:${CORAL_DEEP}">${esc(phone)}</a> · <a href="https://wa.me/${esc(o.phone)}" style="color:${CORAL_DEEP}">WhatsApp</a>` : "—"],
        ]) + p(`Call ${esc(firstName(o.name))} to agree the plan, then approve the company.`),
      cta: { label: "Review in admin", url: `${o.url}/admin/${o.orgId}` },
      footer: "Sent to Devmate admins · Orqad AI CRM",
    }),
  };
}

/** To the owner when Devmate approves their company. */
/** To the owner when their sign-up isn't approved. */
export function workspaceRejectedEmail(o: { name: string; company: string; reason: string | null }): Email {
  const f = firstName(o.name);
  return {
    subject: `About your request for ${o.company}`,
    text: `Hi ${f},\n\nThanks for your interest in Orqad AI CRM. We're not able to approve ${o.company} at the moment.${o.reason ? `\n\n${o.reason}` : ""}\n\nIf you think this is a mistake, reply to this email or write to management@devmatesolutions.com.\n\nOrqad AI CRM`,
    html: layout({
      preheader: `We can't approve ${o.company} at the moment.`,
      heading: `About your request, ${esc(f)}`,
      body:
        p(`Thanks for your interest in Orqad AI CRM. We're not able to approve <b style="color:${INK}">${esc(o.company)}</b> at the moment.`) +
        (o.reason ? p(esc(o.reason).replace(/\n/g, "<br>")) : "") +
        p("If you think this is a mistake, write to management@devmatesolutions.com."),
    }),
  };
}

export function workspaceApprovedEmail(o: { name: string; company: string; email: string; seats: number; accessUntil: Date | null; url: string }): Email {
  const f = firstName(o.name);
  return {
    subject: `${f}, ${o.company} is live on Orqad AI CRM`,
    text: `Hi ${f},\n\nGood news: ${o.company} is approved and ready.\n\nSign in: ${o.url}/login (${o.email})\nSeats: ${o.seats}${o.accessUntil ? `\nAccess until: ${fmtDate(o.accessUntil)}` : ""}\n\nFirst steps: add your agents in Settings, connect your portals in Integrations, and turn on lead rotation so no lead waits.\n\nOrqad AI CRM`,
    html: layout({
      preheader: `Sign in and add your team. ${o.seats} seats ready.`,
      heading: `You're live, ${esc(f)}.`,
      body:
        p(`<b style="color:${INK}">${esc(o.company)}</b> is approved. Sign in with <b style="color:${INK}">${esc(o.email)}</b> and the password you chose.`) +
        facts([
          ["Seats", String(o.seats)],
          ...(o.accessUntil ? ([["Access until", esc(fmtDate(o.accessUntil))]] as [string, string][]) : []),
        ]) +
        p(`<b style="color:${INK}">Your first 10 minutes:</b>`) +
        steps([
          "Add your agents in <b>Settings → Team</b>.",
          "Connect Bayut, Property Finder, Meta or WhatsApp in <b>Integrations</b>.",
          "Turn on <b>Lead rotation</b> so a lead nobody calls in 15 minutes moves to the next agent.",
        ]),
      cta: { label: `Open ${o.company}`, url: `${o.url}/login` },
    }),
  };
}
