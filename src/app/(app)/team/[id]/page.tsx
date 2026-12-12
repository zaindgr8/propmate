import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/server/db";
import { requireUser } from "@/server/auth";
import { addUp, canSee, loadPeople, loadProgress, NO_PROGRESS, type Progress } from "@/server/team";
import { reportsUnder } from "@/lib/team";
import { formatMoney, nowMs, STATUS_LABELS, timeAgo } from "@/lib/labels";
import { Initials, PageHeader } from "@/components/ui";
import { Bar, LevelPill } from "../parts";
import { AiInsight } from "@/components/ai-insight";

export const metadata: Metadata = { title: "Progress" };

const DUBAI = 4 * 3_600_000;
const DAY = 86_400_000;
const RANGES = [7, 30, 90] as const;

export default async function ProgressPage({ params, searchParams }: PageProps<"/team/[id]">) {
  const session = await requireUser();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const { people: everyone } = await loadPeople(session.org.id);
  const person = everyone.find((p) => p.id === id);
  if (!person || !canSee(session, id)) notFound();
  const people = everyone.filter((p) => canSee(session, p.id));
  const nameOf = new Map(people.map((p) => [p.id, p.name]));

  // The owner's team is the whole company; anyone else's is whoever reports to them.
  const under = person.level === "owner" ? people.filter((p) => p.id !== id).map((p) => p.id) : reportsUnder(id, people);
  const reports = people.filter((p) => p.id !== id && (p.managerId === id || (person.level === "owner" && !p.managerId)));
  const wholeTeam = under.length > 0 && sp.only !== "self";
  const ids = wholeTeam ? [id, ...under] : [id];

  const days = RANGES.find((d) => String(d) === sp.days) ?? 30;
  const now = nowMs();
  const today = Math.floor((now + DUBAI) / DAY) * DAY - DUBAI;
  const from = new Date(today - (days - 1) * DAY);
  const to = new Date(today + DAY);
  const todayKey = new Date(now + DUBAI).toISOString().slice(0, 10);
  const month = todayKey.slice(0, 7);
  const monthStart = new Date(Date.parse(`${month}-01T00:00:00Z`) - DUBAI);
  const chartDays = Math.min(days, 30);
  const chartStart = today - (chartDays - 1) * DAY;
  const A = schema.activities;
  const L = schema.leads;
  const day = sql<string>`to_char(${A.createdAt} at time zone 'Asia/Dubai', 'YYYY-MM-DD')`;

  const [progress, thisMonth, targets, perDay, timeline, [attendance]] = await Promise.all([
    loadProgress(session.org.id, [id, ...under], from, to),
    loadProgress(session.org.id, ids, monthStart, to),
    db.select().from(schema.targets).where(and(eq(schema.targets.orgId, session.org.id), eq(schema.targets.month, month), inArray(schema.targets.userId, ids))),
    db
      .select({ day, n: sql<number>`count(*)`.mapWith(Number) })
      .from(A)
      .where(and(eq(A.orgId, session.org.id), inArray(A.userId, ids), inArray(A.type, ["call", "whatsapp", "email", "viewing", "note"]), gte(A.createdAt, new Date(chartStart))))
      .groupBy(sql`1`),
    db
      .select({ id: A.id, type: A.type, body: A.body, meta: A.meta, at: A.createdAt, userId: A.userId, leadId: L.id, lead: L.name, owner: L.assignedToId })
      .from(A)
      .innerJoin(L, eq(L.id, A.leadId))
      .where(and(eq(A.orgId, session.org.id), inArray(A.userId, ids), gte(A.createdAt, from)))
      .orderBy(desc(A.createdAt))
      .limit(60),
    db.select().from(schema.attendance).where(and(eq(schema.attendance.orgId, session.org.id), eq(schema.attendance.userId, id), eq(schema.attendance.workDate, todayKey))).limit(1),
  ]);

  const t = addUp(ids.map((x) => progress.get(x) ?? NO_PROGRESS));
  const m = addUp([...thisMonth.values()]);
  const goal = targets.reduce((s, x) => ({ calls: s.calls + x.calls, visits: s.visits + x.siteVisits, deals: s.deals + x.deals }), { calls: 0, visits: 0, deals: 0 });
  const counts = new Map(perDay.map((d) => [d.day, d.n]));
  const chart = Array.from({ length: chartDays }, (_, i) => {
    const key = new Date(chartStart + i * DAY + DUBAI).toISOString().slice(0, 10);
    return { key, n: counts.get(key) ?? 0 };
  });
  const most = Math.max(1, ...chart.map((c) => c.n));
  const label = (key: string) => new Date(`${key}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const q = (o: { days?: number; only?: string }) => {
    const u = new URLSearchParams({ days: String(o.days ?? days) });
    const only = o.only ?? (wholeTeam ? "" : under.length ? "self" : "");
    if (only === "self") u.set("only", "self");
    return `/team/${id}?${u}`;
  };
  const pill = (on: boolean) => `rounded-full px-3 py-1 text-sm font-medium ${on ? "bg-ink text-white" : "border border-line bg-white text-slate-600 hover:border-ink"}`;

  const tiles: [string, string | number, string, boolean?][] = [
    ["New leads", t.leads, t.leads ? `${Math.round((t.contacted / t.leads) * 100)}% contacted` : "None in this period"],
    ["Calls", t.calls, `${t.messages} WhatsApp and emails`],
    ["Site visits", t.visits, "Logged on leads"],
    ["Closed", t.won, t.commission ? `${formatMoney(t.commission, session.org.currency)} commission` : "No commission yet"],
    ["Tasks done", t.tasksDone, "Completed in this period"],
    ["Overdue tasks", t.overdue, `${t.open} open leads`, t.overdue > 0],
  ];

  return (
    <>
      <Link href="/team" className="text-sm text-slate-500 hover:text-ink">← Team</Link>
      <div className="mt-4">
        <PageHeader
          title={person.name}
          subtitle={[person.department, person.managerId && nameOf.has(person.managerId) ? `Reports to ${nameOf.get(person.managerId)}` : null, attendance ? "Checked in today" : "Not checked in today"].filter(Boolean).join(" · ")}
          actions={<LevelPill level={person.level} />}
        />
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        {RANGES.map((d) => <Link key={d} href={q({ days: d })} className={pill(d === days)}>{d} days</Link>)}
        {under.length > 0 && (
          <>
            <span className="mx-1 w-px self-stretch bg-line" />
            <Link href={q({ only: "team" })} className={pill(wholeTeam)}>Whole team</Link>
            <Link href={q({ only: "self" })} className={pill(!wholeTeam)}>Just {person.name.split(" ")[0]}</Link>
          </>
        )}
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-6">
        {tiles.map(([k, v, sub, bad]) => (
          <div key={k} className="card p-4">
            <p className="text-xs text-slate-500">{k}</p>
            <p className={`font-display text-2xl font-bold tabular-nums ${bad ? "text-coral-dark" : ""}`}>{v}</p>
            <p className="text-[11px] text-slate-500">{sub}</p>
          </div>
        ))}
      </div>

      <AiInsight
        key={`${days}-${wholeTeam}`}
        className="mb-6"
        title="AI review"
        hint={wholeTeam ? "How the team is doing, and who needs help." : "What is going well, what is slipping and what to talk about."}
        button={wholeTeam ? "Review the team" : "Review their work"}
        input={{ kind: "team", id, days, self: !wholeTeam }}
      />

      {wholeTeam && reports.length > 0 && (
        <section className="card mb-6 p-5">
          <h2 className="mb-3 font-bold">How the team is doing</h2>
          <div className="-mx-2 overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wide text-slate-400">
                  {["Person", "Leads", "Contacted", "Calls", "Visits", "Closed", "Commission", "Overdue"].map((h, i) => <th key={h} className={`px-2 pb-2 font-medium ${i ? "text-right" : ""}`}>{h}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {reports
                  .map((r) => {
                    const below = r.level === "owner" ? [] : reportsUnder(r.id, people);
                    return { r, below, x: addUp([r.id, ...below].map((i) => progress.get(i) ?? NO_PROGRESS)) };
                  })
                  .sort((a, b) => b.x.won - a.x.won || b.x.calls - a.x.calls)
                  .map(({ r, below, x }: { r: (typeof reports)[number]; below: string[]; x: Progress }) => (
                    <tr key={r.id} className="hover:bg-canvas">
                      <td className="px-2 py-2.5">
                        <Link href={`/team/${r.id}?days=${days}`} className="flex items-center gap-2.5 hover:underline">
                          <Initials name={r.name} size="sm" />
                          <span className="font-medium">{r.name}</span>
                          <LevelPill level={r.level} />
                          {below.length > 0 && <span className="text-xs text-slate-500">team of {below.length + 1}</span>}
                        </Link>
                      </td>
                      <td className="px-2 text-right tabular-nums">{x.leads}</td>
                      <td className="px-2 text-right tabular-nums text-slate-500">{x.leads ? `${Math.round((x.contacted / x.leads) * 100)}%` : "—"}</td>
                      <td className="px-2 text-right tabular-nums">{x.calls}</td>
                      <td className="px-2 text-right tabular-nums">{x.visits}</td>
                      <td className="px-2 text-right font-semibold tabular-nums">{x.won}</td>
                      <td className="px-2 text-right tabular-nums">{x.commission ? formatMoney(x.commission, session.org.currency) : "—"}</td>
                      <td className={`px-2 text-right tabular-nums ${x.overdue ? "font-semibold text-coral-dark" : "text-slate-500"}`}>{x.overdue}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          <section className="card p-5">
            <h2 className="mb-3 font-bold">This month&apos;s targets</h2>
            <div className="space-y-3">
              <Bar label="Calls and messages" done={m.calls + m.messages} target={goal.calls} />
              <Bar label="Site visits" done={m.visits} target={goal.visits} />
              <Bar label="Deals" done={m.won} target={goal.deals} />
            </div>
          </section>
          <section className="card p-5">
            <h2 className="font-bold">Work logged each day</h2>
            <p className="mb-4 text-xs text-slate-500">Calls, messages, site visits and notes, last {chartDays} days</p>
            <div className="flex h-32 items-end gap-0.5">
              {chart.map((c) => (
                <div key={c.key} className="flex h-full flex-1 items-end" title={`${label(c.key)}: ${c.n}`}>
                  <div className={`w-full rounded-t ${c.n ? "bg-brand" : "bg-line"}`} style={{ height: c.n ? `${Math.max(4, (c.n / most) * 100)}%` : 2 }} />
                </div>
              ))}
            </div>
            <div className="mt-1 flex justify-between text-[11px] text-slate-500">
              <span>{label(chart[0].key)}</span>
              <span>Most in a day: {Math.max(...chart.map((c) => c.n))}</span>
              <span>Today</span>
            </div>
          </section>
        </div>

        <section className="card p-5">
          <h2 className="mb-3 font-bold">{wholeTeam ? "What the team has been doing" : "What they've been doing"}</h2>
          {timeline.length === 0 ? (
            <p className="text-sm text-slate-500">Nothing logged in the last {days} days.</p>
          ) : (
            <ul className="max-h-[32rem] divide-y divide-line overflow-y-auto">
              {timeline.map((a) => (
                <li key={a.id} className="py-2.5 text-sm">
                  <p>
                    {wholeTeam && <b className="font-medium">{nameOf.get(a.userId!) ?? "Someone"}: </b>}
                    {doing(a.type, (a.meta ?? {}) as Record<string, unknown>)}{" "}
                    {a.owner === null || canSee(session, a.owner) ? <Link href={`/leads/${a.leadId}`} className="font-medium text-brand hover:underline">{a.lead}</Link> : <span className="text-slate-500">a lead now with another team</span>}
                  </p>
                  {a.body && (a.owner === null || canSee(session, a.owner)) && <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">{a.body}</p>}
                  <p className="text-[11px] text-slate-400">{timeAgo(a.at)}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}

/** One line for the timeline, ending just before the lead's name. */
function doing(type: schema.Activity["type"], m: Record<string, unknown>) {
  switch (type) {
    case "call": return m.outcome && m.outcome !== "connected" ? "Tried to call" : "Called";
    case "whatsapp": return m.brochure ? "Sent a brochure to" : "Messaged";
    case "email": return "Emailed";
    case "viewing": return "Site visit with";
    case "note": return "Wrote a note on";
    case "created": return "Added";
    case "assignment": return "Reassigned";
    case "status_change": return `Moved to ${STATUS_LABELS[m.to as schema.LeadStatus] ?? "a new stage"}:`;
    default: return "Updated";
  }
}
