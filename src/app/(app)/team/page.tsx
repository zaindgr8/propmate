import type { Metadata } from "next";
import Link from "next/link";
import { and, eq, gte, lt, sql } from "drizzle-orm";
import { db, schema } from "@/server/db";
import { canManage, requireUser } from "@/server/auth";
import { formatMoney, nowMs, timeAgo } from "@/lib/labels";
import { LEVELS, reportsUnder, type Level } from "@/lib/team";
import { addUp, canSee, loadPeople, loadProgress, NO_PROGRESS, type Person, type Progress } from "@/server/team";
import { TeamForm } from "@/app/(app)/settings/team-form";
import { PlaceForm } from "./place-form";
import { Bar, LevelPill } from "./parts";
import { Initials, PageHeader } from "@/components/ui";
import { TeamSwitch } from "@/components/team-switch";
import { orgHasProduct } from "@/server/products";
import { saveTargetAction } from "@/app/(app)/team-actions";

export const metadata: Metadata = { title: "Team" };

const DUBAI = 4 * 3_600_000;

export default async function TeamPage({ searchParams }: PageProps<"/team">) {
  const session = await requireUser();
  const sp = await searchParams;
  const manager = canManage(session.user.role);
  const now = nowMs();
  const today = new Date(now + DUBAI).toISOString().slice(0, 10);
  const month = typeof sp.month === "string" && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : today.slice(0, 7);
  const [y, m] = month.split("-").map(Number);
  const from = new Date(Date.UTC(y, m - 1, 1) - DUBAI);
  const to = new Date(Date.UTC(y, m, 1) - DUBAI);
  const prev = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
  const next = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7);
  const title = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

  const A = schema.activities;
  const owner = session.user.role === "owner";
  const loadTeam = async () => {
    const { people: everyone, ready } = await loadPeople(session.org.id);
    const people = everyone.filter((p) => canSee(session, p.id));
    const progress = manager ? await loadProgress(session.org.id, people.map((p) => p.id), from, to) : null;
    return { everyone, ready, people, progress };
  };

  const [{ everyone, ready, people, progress }, targets, acts, deals, att, todayAtt] = await Promise.all([
    loadTeam(),
    db.select().from(schema.targets).where(and(eq(schema.targets.orgId, session.org.id), eq(schema.targets.month, month))),
    db
      .select({
        userId: A.userId,
        calls: sql<number>`count(*) filter (where ${A.type} in ('call','whatsapp','email'))`.mapWith(Number),
        visits: sql<number>`count(*) filter (where ${A.type} = 'viewing')`.mapWith(Number),
      })
      .from(A)
      .where(and(eq(A.orgId, session.org.id), gte(A.createdAt, from), lt(A.createdAt, to)))
      .groupBy(A.userId),
    // A deal counts for the agent who owns the lead when it moved to Closed this month.
    db
      .select({ userId: schema.leads.assignedToId, n: sql<number>`count(distinct ${schema.leads.id})`.mapWith(Number) })
      .from(A)
      .innerJoin(schema.leads, eq(schema.leads.id, A.leadId))
      .where(and(eq(A.orgId, session.org.id), eq(A.type, "status_change"), sql`${A.meta}->>'to' = 'won'`, gte(A.createdAt, from), lt(A.createdAt, to)))
      .groupBy(schema.leads.assignedToId),
    db
      .select({ userId: schema.attendance.userId, days: sql<number>`count(*)`.mapWith(Number) })
      .from(schema.attendance)
      .where(and(eq(schema.attendance.orgId, session.org.id), gte(schema.attendance.workDate, `${month}-01`), lt(schema.attendance.workDate, `${next}-01`)))
      .groupBy(schema.attendance.userId),
    db.select().from(schema.attendance).where(and(eq(schema.attendance.orgId, session.org.id), eq(schema.attendance.workDate, today))),
  ]);

  const bosses = everyone.filter((p) => p.level === "head" || p.level === "manager");
  const t = (uid: string) => targets.find((x) => x.userId === uid);
  const a = (uid: string) => acts.find((x) => x.userId === uid);
  const checkedInToday = todayAtt.filter((x) => people.some((p) => p.id === x.userId)).length;
  const hhmm = (d: Date | null) => (d ? d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Dubai" }) : "—");

  return (
    <>
      <PageHeader
        title="Team"
        subtitle={manager ? "Structure, progress, targets and attendance" : "Your targets and attendance"}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <TeamSwitch on="people" chats={orgHasProduct(session.org, "engage")} />
            <Link href={{ query: { month: prev } }} className="btn-secondary h-9 px-3" aria-label="Previous month">←</Link>
            <span className="min-w-32 text-center font-display font-bold">{title}</span>
            <Link href={{ query: { month: next } }} className="btn-secondary h-9 px-3" aria-label="Next month">→</Link>
          </div>
        }
      />

      {progress && (
        <section className="card mb-6 p-5">
          <h2 className="font-bold">Who reports to whom</h2>
          <p className="mb-4 text-xs text-slate-500">
            Numbers are for {title}. Heads and managers show their whole team added up. Open anyone to see what they&apos;ve been doing.
          </p>
          {owner && ready && bosses.length > 0 && !everyone.some((p) => p.managerId) && (
            <p className="mb-4 rounded-lg bg-sand px-4 py-3 text-sm">
              Everyone reports to you for now, and managers see the whole company. Press <b>Change</b> on a person to put them under a head or manager. From then on, each one sees only their own team.
            </p>
          )}
          <Tree people={people} everyone={everyone} progress={progress} bosses={bosses} canEdit={owner && ready} currency={session.org.currency} now={now} />
          <details className="mt-4">
            <summary className="cursor-pointer text-sm font-medium text-brand">Add a team member</summary>
            <TeamForm owner={owner} bosses={owner ? bosses : []} />
          </details>
        </section>
      )}

      {manager && (
        <section className="card mb-6 p-5">
          <h2 className="font-bold">Today</h2>
          <p className="mb-4 text-xs text-slate-500">{checkedInToday} of {people.length} checked in</p>
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {people.map((p) => {
              const r = todayAtt.find((x) => x.userId === p.id);
              return (
                <li key={p.id} className="flex items-center gap-3 rounded-lg border border-line p-3">
                  <Initials name={p.name} size="sm" />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{p.name}</span>
                  {r ? (
                    <span className="text-right text-xs">
                      <span className="block text-brand-dark">In {hhmm(r.checkInAt)}{r.checkOutAt ? ` · out ${hhmm(r.checkOutAt)}` : ""}</span>
                      {r.lat != null && r.lng != null && (
                        <a href={`https://maps.google.com/?q=${r.lat},${r.lng}`} target="_blank" rel="noreferrer" className="text-slate-400 hover:text-brand">Location</a>
                      )}
                    </span>
                  ) : (
                    <span className="text-xs text-slate-400">Not checked in</span>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="card p-5">
        <h2 className="font-bold">Targets for {title}</h2>
        <p className="mb-4 text-xs text-slate-500">
          Calls include WhatsApp and email logged on leads. Site visits are visits logged. Deals are leads moved to Closed this month.
          {manager ? " Set or change a target and press Save." : ""}
        </p>
        <div className="space-y-4">
          {people.map((p) => {
            const tg = t(p.id);
            const act = a(p.id);
            const done = { calls: act?.calls ?? 0, siteVisits: act?.visits ?? 0, deals: deals.find((d) => d.userId === p.id)?.n ?? 0 };
            const days = att.find((x) => x.userId === p.id)?.days ?? 0;
            return (
              <div key={p.id} className="rounded-xl border border-line p-4">
                <div className="mb-3 flex flex-wrap items-center gap-3">
                  <Initials name={p.name} />
                  <div className="min-w-0 flex-1">
                    <Link href={`/team/${p.id}`} className="font-medium hover:underline">{p.name}</Link>
                    <p className="text-xs text-slate-500">{LEVELS[p.level].label}{p.department ? ` · ${p.department}` : ""} · {days} {days === 1 ? "day" : "days"} checked in this month</p>
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Bar label="Calls" done={done.calls} target={tg?.calls ?? 0} />
                  <Bar label="Site visits" done={done.siteVisits} target={tg?.siteVisits ?? 0} />
                  <Bar label="Deals" done={done.deals} target={tg?.deals ?? 0} />
                </div>
                {manager && (
                  <form action={saveTargetAction} className="mt-3 flex flex-wrap items-end gap-2 border-t border-line pt-3">
                    <input type="hidden" name="userId" value={p.id} />
                    <input type="hidden" name="month" value={month} />
                    {(["calls", "siteVisits", "deals"] as const).map((k) => (
                      <label key={k} className="text-xs text-slate-500">
                        {k === "siteVisits" ? "Site visits" : k === "calls" ? "Calls" : "Deals"} target
                        <input name={k} type="number" min={0} defaultValue={tg?.[k] ?? 0} key={`${k}-${tg?.[k] ?? 0}`} className="input mt-1 h-9 w-28 py-1" />
                      </label>
                    ))}
                    <button className="btn-secondary h-9">Save</button>
                  </form>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </>
  );
}

const RANK: Record<Level, number> = { owner: 0, head: 1, manager: 2, agent: 3, support: 4 };

type TreeProps = { people: Person[]; everyone: Person[]; progress: Map<string, Progress>; bosses: Person[]; canEdit: boolean; currency: string; now: number };

/** The org chart: each person, with their team indented below them. */
function Tree(props: TreeProps) {
  const { people } = props;
  const owner = people.find((p) => p.level === "owner");
  const ids = new Set(people.map((p) => p.id));
  // No manager means they report to the owner. Whoever is left without a visible manager starts a branch.
  const bossOf = (p: Person) => (p.managerId && ids.has(p.managerId) ? p.managerId : p.level !== "owner" ? (owner?.id ?? null) : null);
  const tops = people.filter((p) => bossOf(p) === null).sort((a, b) => RANK[a.level] - RANK[b.level]);
  return <ul className="space-y-2">{tops.map((p) => <Branch key={p.id} person={p} bossOf={bossOf} depth={0} {...props} />)}</ul>;
}

function Branch({ person: p, bossOf, depth, ...props }: TreeProps & { person: Person; bossOf: (p: Person) => string | null; depth: number }) {
  const { people, progress, bosses, canEdit, currency } = props;
  const links = people.map((x) => ({ id: x.id, managerId: bossOf(x) }));
  const under = reportsUnder(p.id, links);
  const reports = depth < 12 ? people.filter((x) => bossOf(x) === p.id).sort((a, b) => RANK[a.level] - RANK[b.level] || a.name.localeCompare(b.name)) : [];
  const own = progress.get(p.id) ?? NO_PROGRESS;
  const t = under.length ? addUp([own, ...under.map((id) => progress.get(id) ?? NO_PROGRESS)]) : own;
  const below = new Set(reportsUnder(p.id, props.everyone));
  return (
    <li>
      <div className="rounded-xl border border-line p-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Link href={`/team/${p.id}`} className="flex min-w-0 flex-1 basis-56 items-center gap-3 hover:opacity-80">
            <Initials name={p.name} />
            <span className="min-w-0">
              <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
                {p.name} <LevelPill level={p.level} />
              </span>
              <span className="block text-xs text-slate-500">
                {[p.department, under.length ? `${under.length} in team` : null, own.lastActive ? `active ${timeAgo(own.lastActive)}` : "no activity yet"].filter(Boolean).join(" · ")}
              </span>
            </span>
          </Link>
          <dl className="grid grow grid-cols-3 gap-3 text-center sm:grow-0 sm:grid-cols-6">
            {([["Leads", t.leads], ["Calls", t.calls], ["Visits", t.visits], ["Closed", t.won], ["Overdue", t.overdue], ["Commission", t.commission ? formatMoney(t.commission, currency).replace(/^AED\s/, "") : 0]] as const).map(([k, v]) => (
              <div key={k} className="min-w-12">
                <dd className={`font-display text-base font-bold tabular-nums ${k === "Overdue" && t.overdue > 0 ? "text-coral-dark" : ""}`}>{v}</dd>
                <dt className="text-[11px] text-slate-500">{k}</dt>
              </div>
            ))}
          </dl>
        </div>
        {canEdit && p.level !== "owner" && (
          <details>
            <summary className="mt-1 cursor-pointer text-xs font-medium text-brand">Change</summary>
            <PlaceForm person={p} bosses={bosses.filter((b) => b.id !== p.id && !below.has(b.id))} />
          </details>
        )}
      </div>
      {reports.length > 0 && (
        <ul className="ml-3 mt-2 space-y-2 border-l-2 border-line pl-3 sm:ml-5 sm:pl-5">
          {reports.map((r) => <Branch key={r.id} person={r} bossOf={bossOf} depth={depth + 1} {...props} />)}
        </ul>
      )}
    </li>
  );
}
