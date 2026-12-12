import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, desc, eq } from "drizzle-orm";
import { canSee } from "@/server/team";
import { db, schema } from "@/server/db";
import { canManage, requireUser } from "@/server/auth";
import { DeleteLead } from "./delete-lead";
import { getAccessibleLead } from "@/server/leads/access";
import {
  formatBudget,
  formatPhone,
  nowMs,
  PRIORITY_STYLES,
  PURPOSE_LABELS,
  SOURCE_LABELS,
  LOST_REASON_LABELS,
  STATUS_LABELS,
  TASK_TYPE_LABELS,
  TASK_TYPE_STYLES,
  timeAgo,
  CALL_OUTCOME_LABELS,
  DEAL_STAGE_LABELS,
  DEAL_STAGE_STYLES,
  formatMoney,
  type CallOutcome,
} from "@/lib/labels";
import { Initials, ScoreBadge, StatusBadge } from "@/components/ui";
import { AiInsight } from "@/components/ai-insight";
import { AiPaste } from "@/components/ai-paste";
import { StatusForm } from "./status-form";
import { WhatsAppForm } from "./whatsapp-form";
import { getMetaConnection } from "@/server/meta/connections";
import {
  addActivityAction,
  addTaskAction,
  reassignLeadAction,
  toggleTaskAction,
  updateLeadStatusAction,
} from "@/app/(app)/actions";

export const metadata: Metadata = { title: "Lead" };

const ACTIVITY_ICONS: Record<schema.Activity["type"], string> = {
  created: "✦",
  duplicate: "⧉",
  assignment: "→",
  status_change: "◆",
  note: "✎",
  call: "☎",
  whatsapp: "✆",
  email: "✉",
  viewing: "⌂",
  brochure_view: "◉",
};

export default async function LeadPage({ params, searchParams }: PageProps<"/leads/[id]">) {
  return <LeadView id={(await params).id} sp={await searchParams} />;
}

/** A lead's whole page. Also shown in the side panel that opens from the leads list (leads/@panel). */
export async function LeadView({ id, sp, inPanel = false }: { id: string; sp: Record<string, string | string[] | undefined>; inPanel?: boolean }) {
  const session = await requireUser();
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const lead = await getAccessibleLead(session, id);
  if (!lead) notFound();

  const [members, timeline, leadTasks, waMessages, waConnection, leadDeals] = await Promise.all([
    db
      .select({ id: schema.users.id, name: schema.users.name })
      .from(schema.users)
      .where(eq(schema.users.orgId, session.org.id))
      .orderBy(schema.users.name),
    db
      .select({ activity: schema.activities, userName: schema.users.name })
      .from(schema.activities)
      .leftJoin(schema.users, eq(schema.users.id, schema.activities.userId))
      .where(and(eq(schema.activities.leadId, lead.id), eq(schema.activities.orgId, session.org.id)))
      .orderBy(desc(schema.activities.createdAt)),
    db
      .select()
      .from(schema.tasks)
      .where(and(eq(schema.tasks.leadId, lead.id), eq(schema.tasks.orgId, session.org.id)))
      .orderBy(asc(schema.tasks.done), asc(schema.tasks.dueAt)),
    db
      .select()
      .from(schema.whatsappMessages)
      .where(and(eq(schema.whatsappMessages.leadId, lead.id), eq(schema.whatsappMessages.orgId, session.org.id)))
      .orderBy(asc(schema.whatsappMessages.createdAt))
      .limit(50),
    getMetaConnection(session.org.id, "whatsapp", "connected"),
    db
      .select()
      .from(schema.deals)
      .where(and(eq(schema.deals.leadId, lead.id), eq(schema.deals.orgId, session.org.id)))
      .orderBy(desc(schema.deals.bookedAt)),
  ]);

  const nameOf = (uid: unknown) => members.find((m) => m.id === uid)?.name ?? "someone";
  const agent = members.find((m) => m.id === lead.assignedToId);
  const manager = canManage(session.user.role);
  const defaultDue = dubaiInput(new Date(nowMs() + 24 * 3600 * 1000));

  function describe(a: schema.Activity) {
    const m = (a.meta ?? {}) as Record<string, string | boolean | null>;
    switch (a.type) {
      case "created":
        if (m.import) return `Imported from ${m.file ?? "a spreadsheet"} (${SOURCE_LABELS[(m.source as schema.LeadSource) ?? "other"]} lead)`;
        return `Lead created from ${SOURCE_LABELS[(m.source as schema.LeadSource) ?? "other"]}`;
      case "duplicate":
        return `Repeat enquiry from ${SOURCE_LABELS[(m.source as schema.LeadSource) ?? "other"]}`;
      case "assignment":
        if (m.claimed) return `${nameOf(m.toUserId)} took the lead from the lead pool`;
        if (m.rotation === "stale") return `Moved to the lead pool: no activity for ${m.days} days`;
        if (m.rotation === "pool") return `Moved to the lead pool: ${nameOf(m.fromUserId)} didn't make contact within ${m.minutes} minutes`;
        if (m.rotation === "escalate") return `Escalated to ${nameOf(m.toUserId)}: ${nameOf(m.fromUserId)} didn't make contact within ${m.minutes} minutes`;
        if (m.rotation === "circulate") return `Passed to ${nameOf(m.toUserId)}: ${nameOf(m.fromUserId)} didn't make contact within ${m.minutes} minutes`;
        return `${m.auto ? "Auto-assigned" : "Reassigned"} to ${nameOf(m.toUserId)}`;
      case "status_change":
        if (m.from === m.to && m.lostReason) return `Lost reason: ${LOST_REASON_LABELS[m.lostReason as schema.LostReason]}`;
        return `Status: ${STATUS_LABELS[m.from as schema.LeadStatus]} → ${STATUS_LABELS[m.to as schema.LeadStatus]}${
          m.lostReason ? ` (${LOST_REASON_LABELS[m.lostReason as schema.LostReason]})` : ""
        }`;
      case "call": {
        const outcome = m.outcome as CallOutcome | undefined;
        if (!outcome) return "Call logged";
        const mins = Number(m.durationSec ?? 0) / 60;
        return `${m.direction === "incoming" ? "Incoming" : "Outgoing"} call · ${CALL_OUTCOME_LABELS[outcome]}${mins > 0 ? ` · ${mins < 1 ? "<1" : Math.round(mins)} min` : ""}`;
      }
      case "whatsapp":
        return m.brochure ? "Brochure sent on WhatsApp" : "WhatsApp logged";
      case "brochure_view": {
        const n = Number(m.views ?? 1);
        return `Opened your ${m.project ?? "project"} brochure${n > 1 ? ` (${n} opens)` : ""}${m.device ? ` on ${m.device}` : ""}`;
      }
      case "email":
        return "Email logged";
      case "viewing":
        return "Site visit logged";
      default:
        return "Note";
    }
  }

  return (
    <div className="@container">
      {!inPanel && <Link href="/leads" className="text-sm text-slate-500 hover:text-ink">← All leads</Link>}

      {sp.duplicate === "1" && (
        <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          This person already had an open lead, so the new enquiry was added to it.
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold">{lead.name}</h1>
            <StatusBadge status={lead.status} />
            {lead.status === "lost" && lead.lostReason && (
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">{LOST_REASON_LABELS[lead.lostReason]}</span>
            )}
            <ScoreBadge score={lead.score} />
          </div>
          <p className="mt-1 text-sm text-slate-500">
            {SOURCE_LABELS[lead.source]} · created {timeAgo(lead.createdAt)}
            {lead.externalRef ? ` · ref ${lead.externalRef}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {lead.phone && (
            <>
              <a href={`tel:+${lead.phone}`} className="btn-secondary">Call</a>
              <a href={`https://wa.me/${lead.phone}`} target="_blank" rel="noreferrer" className="btn-secondary">WhatsApp</a>
            </>
          )}
          {lead.email && <a href={`mailto:${lead.email}`} className="btn-secondary">Email</a>}
          <Link href={`/deals/new?lead=${lead.id}`} className="btn-primary">Record deal</Link>
          {manager ? <DeleteLead id={lead.id} name={lead.name} /> : (
            <span title="Only owners and managers can delete leads. Ask your manager." className="btn-secondary cursor-not-allowed text-slate-400">Delete · managers only</span>
          )}
          <Link href="/integrations#cloud_calling" className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-line px-3 text-xs text-slate-500 hover:border-brand hover:text-brand" title="Call from Orqad AI CRM with call recording">
            Record calls <span className="rounded-full bg-sand px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">Coming soon</span>
          </Link>
        </div>
      </div>

      <div className="mt-6 grid gap-6 @4xl:grid-cols-3">
        <div className="min-w-0 space-y-6 @4xl:col-span-2">
          <AiInsight title="AI brief" hint="Where this lead stands, what to offer and what to do next." button="Brief me" input={{ kind: "lead", id: lead.id }} />

          <section className="card p-5">
            <h2 className="mb-3 font-semibold">Log activity</h2>
            <div className="mb-4">
              <AiPaste
                kind="log"
                title="Tell AI what happened"
                placeholder="e.g. Spoke for 6 minutes, likes Marina but wants a balcony, call back Sunday at 5"
                forms={{ "": "log-form", task_: "task-form" }}
              />
            </div>
            <form id="log-form" action={addActivityAction.bind(null, lead.id)} className="space-y-3">
              <div className="flex flex-wrap gap-2">
                {(["call", "whatsapp", "email", "viewing", "note"] as const).map((t, i) => (
                  <label key={t} className="cursor-pointer">
                    <input type="radio" name="type" value={t} defaultChecked={i === 0} className="peer sr-only" />
                    <span className="inline-block rounded-full border border-line px-3 py-1 text-xs capitalize peer-checked:border-ink peer-checked:bg-ink peer-checked:text-white">
                      {t === "whatsapp" ? "WhatsApp" : t === "viewing" ? "Site visit" : t}
                    </span>
                  </label>
                ))}
              </div>
              <div className="grid grid-cols-3 gap-2 rounded-lg bg-canvas p-2">
                <p className="col-span-3 text-[11px] font-medium uppercase tracking-wide text-slate-500">For calls</p>
                <select name="outcome" defaultValue="connected" className="input h-9 py-1 text-xs" aria-label="Call outcome">
                  {(Object.keys(CALL_OUTCOME_LABELS) as CallOutcome[]).map((o) => <option key={o} value={o}>{CALL_OUTCOME_LABELS[o]}</option>)}
                </select>
                <select name="direction" defaultValue="outgoing" className="input h-9 py-1 text-xs" aria-label="Call direction">
                  <option value="outgoing">Outgoing</option>
                  <option value="incoming">Incoming</option>
                </select>
                <input name="minutes" type="number" min="0" max="600" step="0.5" placeholder="Minutes" className="input h-9 py-1 text-xs" aria-label="Talk time in minutes" />
              </div>
              <textarea name="body" rows={3} placeholder="What happened? e.g. Wants viewings on Saturday, budget firm at 1.8M…" className="input" />
              <div className="flex justify-end">
                <button className="btn-primary">Save</button>
              </div>
            </form>
          </section>

          {lead.phone && (
            <section className="card p-5">
              <h2 className="mb-1 font-semibold">WhatsApp</h2>
              {waConnection ? (
                <p className="mb-3 text-xs text-slate-500">
                  From {waConnection.name}{waConnection.phoneNumber ? ` (${waConnection.phoneNumber})` : ""} · replies land here automatically.
                </p>
              ) : (
                <p className="mb-3 text-xs text-slate-500">Connect WhatsApp in Integrations to message from Orqad AI CRM. The button above opens your own WhatsApp for now.</p>
              )}
              {waMessages.length > 0 ? (
                <ul className="mb-4 space-y-2">
                  {waMessages.map((m) => (
                    <li key={m.id} className={`max-w-[85%] rounded-lg px-3 py-2 text-sm ${m.direction === "out" ? "ml-auto bg-mint-soft" : "bg-canvas"}`}>
                      <p className="whitespace-pre-wrap">{m.body ?? `[${m.type}]`}</p>
                      <p className="mt-1 text-[11px] text-slate-500">
                        {m.direction === "out" ? "You" : "Lead"} · {timeAgo(m.createdAt)}{m.status !== "sent" ? ` · ${m.status}` : ""}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mb-4 text-sm text-slate-500">No WhatsApp messages yet.</p>
              )}
              {waConnection && <WhatsAppForm leadId={lead.id} />}
            </section>
          )}

          <section className="card p-5">
            <h2 className="mb-4 font-semibold">Timeline</h2>
            <ol className="space-y-4">
              {timeline.map(({ activity: a, userName }) => (
                <li key={a.id} className="flex gap-3">
                  <span className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm ${a.type === "brochure_view" ? "bg-coral-soft text-coral-dark" : "bg-canvas"}`}>
                    {ACTIVITY_ICONS[a.type]}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm">
                      <span className="font-medium">{describe(a)}</span>
                      <span className="text-slate-500"> · {userName ?? (a.type === "brochure_view" ? "Client" : "System")} · {timeAgo(a.createdAt)}</span>
                    </p>
                    {a.body && <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{a.body}</p>}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <div className="min-w-0 space-y-6">
          <section className="card space-y-4 p-5">
            <StatusForm
              key={`${lead.status}-${lead.lostReason ?? ""}`}
              action={updateLeadStatusAction.bind(null, lead.id)}
              status={lead.status}
              lostReason={lead.lostReason}
            />

            {manager ? (
              <form action={reassignLeadAction.bind(null, lead.id)} className="flex items-end gap-2">
                <div className="flex-1">
                  <label className="label" htmlFor="assignedToId">Agent</label>
                  <select key={lead.assignedToId ?? "none"} id="assignedToId" name="assignedToId" defaultValue={lead.assignedToId ?? ""} className="input">
                    {!lead.assignedToId && <option value="" disabled>Unassigned</option>}
                    {members.filter((m) => canSee(session, m.id)).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                  </select>
                </div>
                <button className="btn-secondary">Assign</button>
              </form>
            ) : (
              <div>
                <p className="label">Agent</p>
                <p className="flex items-center gap-2 text-sm">{agent && <Initials name={agent.name} size="sm" />}{agent?.name ?? "Unassigned"}</p>
              </div>
            )}
          </section>

          {leadDeals.length > 0 && (
            <section className="card p-5">
              <h2 className="mb-3 font-semibold">Deals</h2>
              <ul className="space-y-3">
                {leadDeals.map((dl) => (
                  <li key={dl.id} className="text-sm">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-medium">{dl.title}</span>
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${DEAL_STAGE_STYLES[dl.stage]}`}>{DEAL_STAGE_LABELS[dl.stage]}</span>
                    </div>
                    <p className="text-xs text-slate-500">{formatMoney(dl.dealValue, session.org.currency)} · commission {formatMoney(dl.commission, session.org.currency)}</p>
                  </li>
                ))}
              </ul>
              <Link href="/deals" className="mt-3 inline-block text-xs font-semibold text-brand hover:underline">All deals</Link>
            </section>
          )}

          <section className="card p-5">
            <h2 className="mb-3 font-semibold">Details</h2>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
              <Detail label="Phone" value={formatPhone(lead.phone)} />
              <Detail label="Email" value={lead.email ?? "—"} />
              <Detail label="Looking to" value={PURPOSE_LABELS[lead.purpose]} />
              <Detail label="Type" value={lead.propertyType ?? "Any"} />
              <Detail label="Area" value={lead.area ?? "Any"} />
              <Detail label="Bedrooms" value={lead.bedrooms != null ? String(lead.bedrooms) : "—"} />
              <div className="col-span-2">
                <Detail label="Budget" value={formatBudget(lead.budgetMin, lead.budgetMax, session.org.currency)} />
              </div>
              <Detail label="First response" value={lead.firstResponseAt ? responseTime(lead.createdAt, lead.firstResponseAt) : "Not yet"} />
            </dl>
          </section>

          <section className="card p-5">
            <h2 className="mb-3 font-semibold">Follow-ups and visits</h2>
            <ul className="space-y-2">
              {leadTasks.map((t) => (
                <li key={t.id} className="flex items-start gap-2">
                  <form action={toggleTaskAction.bind(null, t.id)}>
                    <button
                      aria-label={t.done ? "Mark as not done" : "Mark as done"}
                      className={`mt-0.5 h-4 w-4 rounded border ${t.done ? "border-brand bg-brand" : "border-slate-300 bg-white"}`}
                    />
                  </form>
                  <div className="min-w-0 text-sm">
                    <p className={t.done ? "text-slate-400 line-through" : ""}>{t.title}</p>
                    <p className="text-xs text-slate-500">
                      <span className={`mr-1 rounded px-1 ${TASK_TYPE_STYLES[t.type]}`}>{TASK_TYPE_LABELS[t.type]}</span>
                      <span className={`mr-1 rounded px-1 ${PRIORITY_STYLES[t.priority]}`}>{t.priority}</span>
                      due {timeAgo(t.dueAt)}
                    </p>
                  </div>
                </li>
              ))}
              {leadTasks.length === 0 && <li className="text-sm text-slate-500">No follow-ups yet.</li>}
            </ul>
            <form id="task-form" action={addTaskAction.bind(null, lead.id)} className="mt-4 space-y-2 border-t border-line pt-4">
              <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-2">
                <select name="type" defaultValue="callback" className="input" aria-label="Type">
                  {schema.taskTypeEnum.enumValues.map((t) => <option key={t} value={t}>{TASK_TYPE_LABELS[t]}</option>)}
                </select>
                <input name="title" required placeholder="e.g. Show Marina 2-beds" className="input min-w-0" />
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] gap-2">
                <input name="dueAt" type="datetime-local" defaultValue={defaultDue} required className="input min-w-0" />
                <select name="priority" defaultValue="medium" className="input">
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </div>
              <button className="btn-secondary w-full">Schedule</button>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="truncate">{value}</dd>
    </div>
  );
}

function responseTime(created: Date, first: Date) {
  const mins = Math.max(0, Math.round((first.getTime() - created.getTime()) / 60000));
  return mins < 60 ? `${mins} min` : `${Math.round(mins / 60)} h`;
}

/** For a date and time field, which is always in Dubai time. */
function dubaiInput(d: Date) {
  return new Date(d.getTime() + 4 * 3_600_000).toISOString().slice(0, 16);
}
