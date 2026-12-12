import type { Metadata } from "next";
import Link from "next/link";
import { canManage, requireUser } from "@/server/auth";
import { loadDashboard, RANGES, type DashboardData, type RangeKey } from "@/server/dashboard";
import { formatMoney, nowMs, PRIORITY_STYLES, SOURCE_LABELS, STATUS_LABELS, timeAgo } from "@/lib/labels";
import { Initials, ScoreBadge, StatusBadge } from "@/components/ui";
import { Icon, type IconName } from "@/components/icons";
import { AgentFilter } from "./agent-filter";
import { AiInsight } from "@/components/ai-insight";
import { WorkHours } from "@/components/work-hours";
import { myWorkDays } from "@/server/attendance";

export const metadata: Metadata = { title: "Dashboard" };

const FUNNEL = ["new", "contacted", "qualified", "viewing", "negotiation", "won"] as const;
const UUID = /^[0-9a-f-]{36}$/i;

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const session = await requireUser();
  const sp = await searchParams;
  const range = (typeof sp.range === "string" && sp.range in RANGES ? sp.range : "30d") as RangeKey;
  const agentId = typeof sp.agent === "string" && UUID.test(sp.agent) ? sp.agent : null;
  const now = nowMs();
  const [d, workDays] = await Promise.all([loadDashboard(session, { range, agentId, now }), myWorkDays(session.user.id, now)]);
  const manager = canManage(session.user.role);
  const currency = session.org.currency;

  const contactRate = pct(d.cur.contacted, d.cur.total);
  const winRate = pct(d.cur.won, d.cur.total);
  const within15 = pct(d.cur.within15, d.cur.contacted);
  const agentName = agentId ? d.team.find((t) => t.id === agentId)?.name : null;
  const rangeLabel = range === "today" ? "today" : `the last ${RANGES[range].days} days`;

  const kpis: Kpi[] = [
    { label: "New leads", value: String(d.cur.total), icon: "inbox", delta: delta(d.cur.total, d.prev.total), href: "/leads" },
    { label: "Called back", value: `${contactRate}%`, icon: "phone", sub: `${d.cur.contacted} of ${d.cur.total} leads` },
    { label: "Site visits", value: String(d.visits), icon: "pin", sub: "Visits logged" },
    { label: "Deals closed", value: String(d.cur.won), icon: "trophy", delta: delta(d.cur.won, d.prev.won), sub: `${winRate}% of leads` },
    { label: "Time to first call", value: formatDuration(d.cur.avgResponse), icon: "clock", sub: "Average" },
    { label: "Open deals", value: formatMoney(d.cur.pipelineValue, currency), icon: "wallet", sub: "Total budget of open leads" },
  ];

  const attention = [
    { label: "Not called yet", n: d.snapshot.untouched, href: "/leads?status=new", tone: "coral" },
    { label: "No follow-up in 3 days", n: d.snapshot.stale, href: "/leads", tone: "amber" },
    { label: "Overdue tasks", n: d.taskSnapshot.overdue, href: "/tasks", tone: "coral" },
    ...(manager ? [{ label: "Unassigned leads", n: d.snapshot.unassigned, href: "/leads", tone: "amber" }] : []),
  ] as const;

  const setupSteps = [
    { done: d.setup.teamSize > 1, label: "Add your agents", body: "Invite your team and switch on lead routing.", href: "/settings#team" },
    { done: d.setup.apiLead, label: "Connect a lead source", body: "A website form, portals or Meta lead ads, no developer needed.", href: "/start#website-form" },
    { done: d.setup.anyLead, label: "Add your first lead", body: "Create a lead by hand to see the flow.", href: "/leads/new" },
    { done: d.setup.contactLogged, label: "Log a call or WhatsApp", body: "One tap on any lead. Your reports fill in by themselves.", href: "/leads" },
  ];
  const setupDone = setupSteps.filter((s) => s.done).length;

  return (
    <div className="space-y-6">
      {/* Hero: greeting + the one thing to do now */}
      <section className="checker relative overflow-hidden rounded-2xl bg-ink px-6 py-6 text-white md:px-8 md:py-7">
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-mint">{dubaiDate(now)}</p>
            <h1 className="mt-2 text-2xl font-bold md:text-3xl">
              Good {greeting(now)}, {session.user.name.split(" ")[0]}
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <nav className="flex rounded-lg bg-white/10 p-1" aria-label="Date range">
              {(Object.keys(RANGES) as RangeKey[]).map((r) => (
                <Link
                  key={r}
                  href={{ query: { range: r, ...(agentId ? { agent: agentId } : {}) } }}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                    r === range ? "bg-white text-ink" : "text-white/70 hover:text-white"
                  }`}
                >
                  {RANGES[r].label}
                </Link>
              ))}
            </nav>
            {manager && d.team.length > 1 && <AgentFilter agents={d.team.map((t) => ({ id: t.id, name: t.name }))} value={agentId} />}
          </div>
        </div>
        <NextMove d={d} now={now} />
        {agentName && <p className="relative mt-4 text-xs text-white/60">Showing {agentName}&apos;s numbers · {rangeLabel}</p>}
      </section>

      <WorkHours days={workDays} initialNow={now} teamHref={manager ? "/team" : undefined} />

      <AiInsight
        title={manager ? "AI morning brief" : "AI plan for today"}
        hint={manager ? "What needs attention across your team, and who needs help." : "Who to call first, and what else to clear today."}
        button={manager ? "Brief me" : "Plan my day"}
        input={{ kind: "day" }}
      />

      {/* Getting started */}
      {manager && setupDone < setupSteps.length && (
        <section className="card p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="grid h-9 w-9 place-items-center rounded-lg bg-mint-soft text-brand-dark">
                <Icon name="sparkles" />
              </span>
              <div>
                <h2 className="font-semibold">Set up your workspace</h2>
                <p className="text-xs text-slate-500">{setupDone} of {setupSteps.length} done. Finish these to fill your dashboard.</p>
              </div>
            </div>
            <div className="flex items-center gap-4">
              <div className="h-2 w-40 rounded-full bg-canvas">
                <div className="h-2 rounded-full bg-brand" style={{ width: `${(setupDone / setupSteps.length) * 100}%` }} />
              </div>
              <Link href="/start" className="text-sm font-medium text-brand hover:underline">See the full guide →</Link>
            </div>
          </div>
          <ol className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {setupSteps.map((s, i) => (
              <li key={s.label}>
                <Link
                  href={s.href}
                  className={`flex h-full gap-3 rounded-xl border p-3 transition ${
                    s.done ? "border-mint bg-mint-soft/50" : "border-line hover:border-brand hover:bg-canvas"
                  }`}
                >
                  <span
                    className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-semibold ${
                      s.done ? "bg-brand text-white" : "bg-canvas text-slate-500 ring-1 ring-line"
                    }`}
                  >
                    {s.done ? <Icon name="check" className="h-3.5 w-3.5" /> : i + 1}
                  </span>
                  <span>
                    <span className={`block text-sm font-medium ${s.done ? "text-brand-dark line-through decoration-brand/40" : ""}`}>{s.label}</span>
                    <span className="block text-xs text-slate-500">{s.body}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        </section>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {kpis.map((k) => (
          <KpiCard key={k.label} k={k} />
        ))}
      </div>

      {/* Needs attention */}
      <section className="flex flex-wrap items-center gap-2">
        <span className="mr-1 inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
          <Icon name="alert" className="h-3.5 w-3.5" /> Needs attention
        </span>
        {attention.map((a) => (
          <Link
            key={a.label}
            href={a.href}
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
              a.n === 0
                ? "border-line bg-white text-slate-500"
                : a.tone === "coral"
                  ? "border-coral/40 bg-coral-soft text-coral-dark hover:border-coral"
                  : "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100"
            }`}
          >
            <span className="tabular-nums font-semibold">{a.n}</span> {a.label}
          </Link>
        ))}
      </section>

      {/* Coming up in the next 7 days */}
      <section className="grid grid-cols-3 gap-3">
        {[
          { label: "Site visits", n: d.taskSnapshot.siteVisits, icon: "pin" as const },
          { label: "Meetings", n: d.taskSnapshot.meetings, icon: "leads" as const },
          { label: "Call-backs", n: d.taskSnapshot.callbacks, icon: "phone" as const },
        ].map((x) => (
          <Link key={x.label} href="/calendar" className="card flex items-center gap-3 p-4 transition hover:border-brand">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-sand text-ink"><Icon name={x.icon} /></span>
            <span className="min-w-0">
              <span className="block font-display text-xl font-bold tabular-nums">{x.n}</span>
              <span className="block truncate text-xs text-slate-500">{x.label} · next 7 days</span>
            </span>
          </Link>
        ))}
      </section>

      {/* Revenue: commission from deals */}
      <RevenuePanel d={d} currency={currency} rangeLabel={rangeLabel} />

      {/* Today: what to work on */}
      <div className="grid gap-6 xl:grid-cols-3">
        <Card title="Hottest leads" subtitle="Call these first" icon="flame" className="xl:col-span-2">
          <HotLeads leads={d.hotLeads} />
        </Card>
        <Card title="Today" subtitle={`${d.taskSnapshot.overdue} overdue · ${d.taskSnapshot.dueToday} due today`} icon="calendar" action={<Link href="/tasks" className="text-xs font-semibold text-brand hover:underline">All tasks</Link>}>
          <Agenda items={d.agenda} now={now} />
        </Card>
      </div>

      {/* Reports */}
      <h2 className="pt-2 text-lg font-bold">Reports <span className="text-sm font-normal text-slate-500">· {rangeLabel}</span></h2>
      <div className="grid gap-6 xl:grid-cols-3">
        <Card title="New leads per day" subtitle={`Last ${d.trend.length} days`} icon="activity" className="xl:col-span-2">
          <TrendChart data={d.trend} />
        </Card>
        <Card title="Pipeline" subtitle="How far your leads get" icon="funnel">
          <Funnel d={d} />
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Card title="Best lead sources" subtitle="Which portals and ads bring deals" icon="globe" className="xl:col-span-2">
          <SourceTable rows={d.bySource} />
        </Card>
        <Card title="Call-back speed" subtitle="Leads called within 15 minutes" icon="clock">
          <SpeedRing value={within15} avg={d.cur.avgResponse} contacted={d.cur.contacted} />
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        {manager && (
          <Card title="Top closers" subtitle="Ranked by commission booked" icon="trophy" className="xl:col-span-2">
            <Leaderboard rows={d.team} currency={currency} />
          </Card>
        )}
        <Card title="Latest activity" subtitle="Across your leads" icon="activity" className={manager ? "" : "xl:col-span-3"}>
          <ActivityFeed items={d.recent} />
        </Card>
      </div>

      <Card title="Agent talk time" subtitle={`Calls logged · ${rangeLabel}`} icon="phone">
        <TalkTime rows={d.talk} />
      </Card>
    </div>
  );
}

/* ---------- pieces ---------- */

/** One clear action, written the way a team lead would say it. */
function NextMove({ d, now }: { d: DashboardData; now: number }) {
  const lead = d.nextLead;
  const task = d.agenda[0];
  return (
    <div className="relative mt-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/10 bg-white/[0.06] p-4 md:p-5">
      <div className="flex min-w-0 items-start gap-3">
        <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${lead ? "bg-coral" : "bg-mint"}`} />
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-mint">Your next move</p>
          {lead ? (
            <>
              <p className="mt-1 font-display text-lg font-bold md:text-xl">
                Call {lead.name} about {describeNeed(lead)}
              </p>
              <p className="mt-0.5 text-sm text-white/60">
                New from {SOURCE_LABELS[lead.source]} · {timeAgo(lead.createdAt)} · not called yet
              </p>
            </>
          ) : task ? (
            <>
              <p className="mt-1 font-display text-lg font-bold md:text-xl">{task.title}</p>
              <p className="mt-0.5 text-sm text-white/60">
                {task.dueAt.getTime() < now ? "Overdue" : "Due"} {timeAgo(task.dueAt)}
              </p>
            </>
          ) : (
            <>
              <p className="mt-1 font-display text-lg font-bold md:text-xl">You&apos;re all caught up.</p>
              <p className="mt-0.5 text-sm text-white/60">Every lead has been called and nothing is due. New leads will show here.</p>
            </>
          )}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {lead?.phone && (
          <>
            <a href={`tel:+${lead.phone}`} className="btn h-10 bg-mint text-ink hover:bg-white">
              <Icon name="phone" /> Call
            </a>
            <a href={`https://wa.me/${lead.phone}`} target="_blank" rel="noreferrer" className="btn h-10 border border-white/20 text-white hover:bg-white/10">
              <Icon name="chat" /> WhatsApp
            </a>
          </>
        )}
        {lead || task?.leadId ? (
          <Link href={`/leads/${lead?.id ?? task?.leadId}`} className="btn h-10 border border-white/20 text-white hover:bg-white/10">
            Open lead <Icon name="arrowRight" />
          </Link>
        ) : (
          <Link href="/leads/new" className="btn h-10 bg-mint text-ink hover:bg-white">
            <Icon name="plus" /> Add a lead
          </Link>
        )}
      </div>
    </div>
  );
}

function describeNeed(l: NonNullable<DashboardData["nextLead"]>) {
  const what = [l.bedrooms != null ? (l.bedrooms === 0 ? "studio" : `${l.bedrooms}-bed`) : null, l.propertyType?.toLowerCase()].filter(Boolean).join(" ");
  if (what && l.area) return `the ${what} in ${l.area}`;
  if (what) return `the ${what}`;
  if (l.area) return `property in ${l.area}`;
  return "their enquiry";
}

type Kpi = { label: string; value: string; icon: IconName; delta?: Delta; sub?: string; href?: string };
type Delta = { text: string; up: boolean | null };

function KpiCard({ k }: { k: Kpi }) {
  const body = (
    <>
      <div className="flex items-center justify-between">
        <span className="grid h-8 w-8 place-items-center rounded-lg bg-mint-soft text-brand-dark">
          <Icon name={k.icon} />
        </span>
        {k.delta && (
          <span
            className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[11px] font-semibold ${
              k.delta.up == null ? "bg-slate-100 text-slate-500" : k.delta.up ? "bg-mint-soft text-brand-dark" : "bg-slate-100 text-slate-600"
            }`}
            title="Compared with the previous period"
          >
            {k.delta.up != null && <Icon name={k.delta.up ? "arrowUp" : "arrowDown"} className="h-3 w-3" />}
            {k.delta.text}
          </span>
        )}
      </div>
      <p className="mt-3 text-xs font-medium text-slate-500">{k.label}</p>
      <p className="mt-0.5 whitespace-nowrap text-xl font-semibold tabular-nums tracking-tight sm:text-2xl xl:text-xl 2xl:text-2xl">{k.value}</p>
      {k.sub && <p className="mt-0.5 truncate text-[11px] text-slate-400">{k.sub}</p>}
    </>
  );
  const cls = "card block p-4 transition hover:-translate-y-0.5 hover:shadow-md hover:shadow-ink/5";
  return k.href ? (
    <Link href={k.href} className={cls}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

function Card({
  title,
  subtitle,
  icon,
  action,
  className = "",
  children,
}: {
  title: string;
  subtitle?: string;
  icon: IconName;
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={`card flex min-w-0 flex-col p-5 ${className}`}>
      <header className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-canvas text-ink">
            <Icon name={icon} />
          </span>
          <div>
            <h2 className="font-bold leading-tight">{title}</h2>
            {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
          </div>
        </div>
        {action}
      </header>
      <div className="mt-4 flex-1">{children}</div>
    </section>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <div className="grid h-full min-h-32 place-items-center rounded-lg border border-dashed border-line text-center text-sm text-slate-400">{children}</div>;
}

function TrendChart({ data }: { data: DashboardData["trend"] }) {
  const max = Math.max(4, ...data.map((p) => p.n));
  const ceil = niceCeil(max);
  const n = data.length;
  const y = (v: number) => 100 - (v / ceil) * 100;
  const total = data.reduce((a, p) => a + p.n, 0);
  const peak = data.reduce((a, p) => (p.n > a.n ? p : a), data[0]);
  const ticks = [ceil, ceil / 2, 0];

  return (
    <div>
      <div className="mb-3 flex gap-6 text-sm">
        <div>
          <p className="text-xs text-slate-500">Total</p>
          <p className="font-semibold tabular-nums">{total}</p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Daily average</p>
          <p className="font-semibold tabular-nums">{(total / n).toFixed(1)}</p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Best day</p>
          <p className="font-semibold tabular-nums">{peak.n ? `${peak.n} · ${shortDay(peak.day)}` : "—"}</p>
        </div>
      </div>
      <div className="flex gap-2">
        <div className="flex h-48 flex-col justify-between py-0 text-right text-[10px] tabular-nums text-slate-400">
          {ticks.map((t) => (
            <span key={t} className="-translate-y-1.5 leading-none last:translate-y-0">{t}</span>
          ))}
        </div>
        <div className="relative h-48 flex-1">
          {ticks.map((t) => (
            <div key={t} className="absolute inset-x-0 border-t border-dashed border-line" style={{ top: `${y(t)}%` }} />
          ))}
          <div className="absolute inset-0 flex items-end gap-[2px]">
            {data.map((p, i) => (
              <div key={p.day} className="group relative flex h-full flex-1 items-end justify-center">
                <div className="absolute inset-0 rounded-md group-hover:bg-ink/[0.04]" />
                <div
                  className={`relative w-full max-w-6 rounded-t ${p.n ? "bg-brand group-hover:bg-brand-dark" : "bg-line"} ${p.inRange ? "" : "opacity-40"}`}
                  style={{ height: p.n ? `${(p.n / ceil) * 100}%` : "2px" }}
                />
                <div
                  className={`pointer-events-none absolute z-10 hidden whitespace-nowrap rounded-lg bg-ink px-2.5 py-1.5 text-xs text-white shadow-lg group-hover:block ${
                    i > n / 2 ? "right-1/2" : "left-1/2"
                  }`}
                  style={{ bottom: `calc(${(p.n / ceil) * 100}% + 8px)` }}
                >
                  <p className="text-white/60">{shortDay(p.day)}</p>
                  <p className="font-semibold">{p.n} {p.n === 1 ? "lead" : "leads"}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="ml-6 mt-2 flex justify-between text-[10px] text-slate-400">
        <span>{shortDay(data[0].day)}</span>
        <span>{shortDay(data[Math.floor(n / 2)].day)}</span>
        <span>Today</span>
      </div>
    </div>
  );
}

function Funnel({ d }: { d: DashboardData }) {
  const total = d.cur.total;
  if (!total) return <Empty>No leads in this period yet.</Empty>;
  // A lead "reached" a stage if its current status is that stage or later.
  const reached = FUNNEL.map((s, i) => ({
    s,
    n: FUNNEL.slice(i).reduce((a, k) => a + (d.statusCount[k] ?? 0), 0) + (i === 0 ? (d.statusCount.lost ?? 0) : 0),
  }));
  return (
    <ul className="space-y-2.5">
      {reached.map((r, i) => {
        const w = Math.max(2, (r.n / total) * 100);
        const step = i === 0 ? null : pct(r.n, reached[i - 1].n);
        return (
          <li key={r.s}>
            <Link href={`/leads?status=${r.s}`} className="group block">
              <div className="mb-1 flex items-baseline justify-between text-xs">
                <span className="font-medium text-ink">{STATUS_LABELS[r.s]}</span>
                <span className="tabular-nums text-slate-500">
                  <span className="font-semibold text-ink">{r.n}</span>
                  {step != null && <span className="ml-1.5 text-slate-400">{step}%</span>}
                </span>
              </div>
              <div className="h-2 rounded-full bg-canvas">
                <div className="h-2 rounded-full bg-brand transition group-hover:bg-brand-dark" style={{ width: `${w}%`, opacity: 1 - i * 0.1 }} />
              </div>
            </Link>
          </li>
        );
      })}
      <li className="pt-1 text-[11px] text-slate-400">{d.statusCount.lost ?? 0} lost · % = share that reached the next step</li>
    </ul>
  );
}

function SourceTable({ rows }: { rows: DashboardData["bySource"] }) {
  if (!rows.length) return <Empty>Leads from Property Finder, Bayut, Dubizzle, Meta and your website will appear here.</Empty>;
  const max = Math.max(...rows.map((r) => r.total));
  return (
    <div className="-mx-2 overflow-x-auto">
      <table className="w-full min-w-[520px] text-sm">
        <thead>
          <tr className="text-left text-[11px] uppercase tracking-wide text-slate-400">
            <th className="px-2 pb-2 font-medium">Source</th>
            <th className="px-2 pb-2 font-medium">Volume</th>
            <th className="px-2 pb-2 text-right font-medium">Leads</th>
            <th className="px-2 pb-2 text-right font-medium">Called</th>
            <th className="px-2 pb-2 text-right font-medium">Closed</th>
            <th className="px-2 pb-2 text-right font-medium">Conversion</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r) => {
            const conv = pct(r.won, r.total);
            return (
              <tr key={r.source} className="hover:bg-canvas">
                <td className="px-2 py-2.5 font-medium">
                  <Link href={`/leads?source=${r.source}`} className="hover:underline">{SOURCE_LABELS[r.source]}</Link>
                </td>
                <td className="w-1/3 px-2 py-2.5">
                  <div className="h-1.5 rounded-full bg-canvas">
                    <div className="h-1.5 rounded-full bg-brand" style={{ width: `${(r.total / max) * 100}%` }} />
                  </div>
                </td>
                <td className="px-2 py-2.5 text-right tabular-nums">{r.total}</td>
                <td className="px-2 py-2.5 text-right tabular-nums text-slate-500">{pct(r.contacted, r.total)}%</td>
                <td className="px-2 py-2.5 text-right tabular-nums">{r.won}</td>
                <td className="px-2 py-2.5 text-right">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${conv >= 10 ? "bg-mint-soft text-brand-dark" : "bg-slate-100 text-slate-600"}`}>
                    {conv}%
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function SpeedRing({ value, avg, contacted }: { value: number; avg: number | null; contacted: number }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  const status = !contacted ? null : value >= 80 ? "Excellent" : value >= 50 ? "Good" : "Needs work";
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 py-2">
      <div className="relative h-36 w-36">
        <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
          <circle cx="60" cy="60" r={r} fill="none" stroke="var(--color-canvas)" strokeWidth="10" />
          <circle
            cx="60"
            cy="60"
            r={r}
            fill="none"
            stroke="var(--color-brand)"
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={`${(value / 100) * c} ${c}`}
          />
        </svg>
        <div className="absolute inset-0 grid place-items-center text-center">
          <div>
            <p className="text-3xl font-semibold tabular-nums">{contacted ? `${value}%` : "—"}</p>
            <p className="text-[11px] text-slate-500">within 15 min</p>
          </div>
        </div>
      </div>
      <div className="grid w-full grid-cols-2 gap-2 text-center">
        <div className="rounded-lg bg-canvas p-2">
          <p className="text-[11px] text-slate-500">Average</p>
          <p className="text-sm font-semibold">{formatDuration(avg)}</p>
        </div>
        <div className="rounded-lg bg-canvas p-2">
          <p className="text-[11px] text-slate-500">Rating</p>
          <p className="text-sm font-semibold">{status ?? "No data"}</p>
        </div>
      </div>
      <p className="text-center text-[11px] text-slate-400">Leads called in the first 15 minutes are far more likely to convert.</p>
    </div>
  );
}

function Leaderboard({ rows, currency }: { rows: DashboardData["team"]; currency: string }) {
  const active = rows.filter((r) => r.role !== "owner" || r.leads > 0);
  if (!active.length) return <Empty>Add agents in Settings to see who is closing.</Empty>;
  return (
    <div className="-mx-2 overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <thead>
          <tr className="text-left text-[11px] uppercase tracking-wide text-slate-400">
            <th className="px-2 pb-2 font-medium">Agent</th>
            <th className="px-2 pb-2 text-right font-medium">Leads</th>
            <th className="px-2 pb-2 text-right font-medium">Called</th>
            <th className="px-2 pb-2 text-right font-medium">Visits</th>
            <th className="px-2 pb-2 text-right font-medium">Closed</th>
            <th className="px-2 pb-2 text-right font-medium">Commission</th>
            <th className="px-2 pb-2 text-right font-medium">Response</th>
            <th className="px-2 pb-2 text-right font-medium">Pending</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {active.map((r, i) => (
            <tr key={r.id} className="hover:bg-canvas">
              <td className="px-2 py-2.5">
                <Link href={`/team/${r.id}`} className="flex items-center gap-2.5 hover:underline">
                  <span className={`w-4 text-center text-xs font-semibold ${i === 0 && (r.won > 0 || r.revenue > 0) ? "text-brand" : "text-slate-400"}`}>{i + 1}</span>
                  <Initials name={r.name} size="sm" />
                  <span className="truncate font-medium">{r.name}</span>
                </Link>
              </td>
              <td className="px-2 py-2.5 text-right tabular-nums">{r.leads}</td>
              <td className="px-2 py-2.5 text-right tabular-nums text-slate-500">{pct(r.contacted, r.leads)}%</td>
              <td className="px-2 py-2.5 text-right tabular-nums">{r.visits}</td>
              <td className="px-2 py-2.5 text-right font-semibold tabular-nums">{r.won}</td>
              <td className="px-2 py-2.5 text-right tabular-nums">{r.revenue ? formatMoney(r.revenue, currency) : "—"}</td>
              <td className="px-2 py-2.5 text-right tabular-nums text-slate-500">{formatDuration(r.avgResponse)}</td>
              <td className="px-2 py-2.5 text-right">
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${r.pending > 5 ? "bg-amber-50 text-amber-800" : "bg-slate-100 text-slate-600"}`}>{r.pending}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RevenuePanel({ d, currency, rangeLabel }: { d: DashboardData; currency: string; rangeLabel: string }) {
  const r = d.revenue;
  const periods = [
    { label: "Today", v: r.today },
    { label: "Last 7 days", v: r.d7 },
    { label: "Last 30 days", v: r.d30 },
    { label: "This quarter", v: r.quarter },
  ];
  const change = delta(r.inRange, d.revenuePrev);
  const stages = [
    { label: "Booked", n: r.booked, amt: r.bookedAmt, cls: "bg-sand" },
    { label: "Invoiced", n: r.invoiced, amt: r.invoicedAmt, cls: "bg-amber-200" },
    { label: "Collected", n: r.collected, amt: r.collectedAmt, cls: "bg-brand" },
  ];
  const stageTotal = Math.max(1, r.bookedAmt + r.invoicedAmt + r.collectedAmt);
  return (
    <section className="grid gap-3 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,2fr)]">
      <Link href="/deals" className="relative overflow-hidden rounded-xl bg-coral p-5 text-ink transition hover:opacity-95">
        <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-ink/70">Commission earned</p>
        <p className="mt-2 font-display text-3xl font-extrabold tabular-nums">{formatMoney(r.total, currency)}</p>
        <p className="mt-1 text-xs text-ink/70">All deals to date</p>
        <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-full bg-white/40 px-2 py-0.5 tabular-nums">{formatMoney(r.inRange, currency)} {rangeLabel}</span>
          {change.text && <span className={`rounded-full px-2 py-0.5 ${change.up ? "bg-ink text-white" : change.up === false ? "bg-white text-coral-dark" : "bg-white/40"}`}>{change.text}</span>}
        </div>
        <p className="mt-2 text-xs text-ink/70">{r.dealsInRange} deals · {formatMoney(r.volumeInRange, currency)} sales volume</p>
      </Link>
      <div className="card grid gap-4 p-5 sm:grid-cols-2">
        <div className="grid grid-cols-2 gap-2">
          {periods.map((p) => (
            <div key={p.label} className="rounded-lg bg-canvas p-3">
              <p className="text-[11px] text-slate-500">{p.label}</p>
              <p className="font-display text-lg font-bold tabular-nums">{formatMoney(p.v, currency)}</p>
            </div>
          ))}
        </div>
        <div>
          <p className="text-xs font-semibold">Where the money is</p>
          <div className="mt-2 flex h-2.5 overflow-hidden rounded-full bg-canvas">
            {stages.map((s) => <div key={s.label} className={s.cls} style={{ width: `${(s.amt / stageTotal) * 100}%` }} />)}
          </div>
          <ul className="mt-3 space-y-1.5 text-sm">
            {stages.map((s) => (
              <li key={s.label} className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2"><span className={`h-2.5 w-2.5 rounded-full ${s.cls}`} />{s.label} <span className="text-xs text-slate-400">{s.n}</span></span>
                <span className="font-medium tabular-nums">{formatMoney(s.amt, currency)}</span>
              </li>
            ))}
          </ul>
          {r.booked + r.invoiced + r.collected === 0 && (
            <p className="mt-2 text-xs text-slate-500">
              No deals yet. <Link href="/deals/new" className="font-semibold text-brand hover:underline">Record a deal</Link> to track commission.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

function TalkTime({ rows }: { rows: DashboardData["talk"] }) {
  if (!rows.length) return <Empty>Log calls on a lead (outcome and minutes) to see talk time per agent.</Empty>;
  const max = Math.max(1, ...rows.map((r) => r.seconds));
  return (
    <div className="-mx-2 overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <thead>
          <tr className="text-left text-[11px] uppercase tracking-wide text-slate-400">
            <th className="px-2 pb-2 font-medium">Agent</th>
            <th className="px-2 pb-2 text-right font-medium">Calls</th>
            <th className="px-2 pb-2 text-right font-medium">Connected</th>
            <th className="px-2 pb-2 text-right font-medium">Incoming</th>
            <th className="px-2 pb-2 text-right font-medium">Missed</th>
            <th className="px-2 pb-2 font-medium">Talk time</th>
            <th className="px-2 pb-2 text-right font-medium">Avg call</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r) => (
            <tr key={r.id} className="hover:bg-canvas">
              <td className="px-2 py-2.5">
                <span className="flex items-center gap-2.5"><Initials name={r.name} size="sm" /><span className="truncate font-medium">{r.name}</span></span>
              </td>
              <td className="px-2 py-2.5 text-right tabular-nums">{r.calls}</td>
              <td className="px-2 py-2.5 text-right tabular-nums">{r.connected} <span className="text-xs text-slate-400">{pct(r.connected, r.calls)}%</span></td>
              <td className="px-2 py-2.5 text-right tabular-nums">{r.incoming}</td>
              <td className="px-2 py-2.5 text-right tabular-nums">{r.missed ? <span className="rounded-full bg-coral-soft px-2 py-0.5 text-xs font-semibold text-coral-dark">{r.missed}</span> : 0}</td>
              <td className="w-1/4 px-2 py-2.5">
                <div className="flex items-center gap-2">
                  <div className="h-1.5 flex-1 rounded-full bg-canvas"><div className="h-1.5 rounded-full bg-brand" style={{ width: `${(r.seconds / max) * 100}%` }} /></div>
                  <span className="w-16 text-right text-xs tabular-nums">{clock(r.seconds)}</span>
                </div>
              </td>
              <td className="px-2 py-2.5 text-right text-xs tabular-nums text-slate-500">{r.connected ? clock(Math.round(r.seconds / r.connected)) : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function clock(secs: number) {
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  return h ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}:${String(s).padStart(2, "0")}`;
}

function Agenda({ items, now }: { items: DashboardData["agenda"]; now: number }) {
  if (!items.length) return <Empty>Nothing due today. Nice work.</Empty>;
  return (
    <ul className="space-y-2">
      {items.map((t) => {
        const overdue = t.dueAt.getTime() < now;
        return (
          <li key={t.id}>
            <Link href={t.leadId ? `/leads/${t.leadId}` : "/tasks"} className="flex items-start gap-3 rounded-lg p-2 transition hover:bg-canvas">
              <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${overdue ? "bg-coral" : "bg-brand"}`} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{t.title}</p>
                <p className="truncate text-xs text-slate-500">
                  {t.leadName ?? "No lead"} · <span className={overdue ? "text-coral-dark" : ""}>{timeAgo(t.dueAt)}</span>
                </p>
              </div>
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium capitalize ${PRIORITY_STYLES[t.priority]}`}>{t.priority}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function HotLeads({ leads }: { leads: DashboardData["hotLeads"] }) {
  if (!leads.length) return <Empty>No open leads yet.</Empty>;
  return (
    <ul className="divide-y divide-line">
      {leads.map((l) => (
        <li key={l.id}>
          <Link href={`/leads/${l.id}`} className="flex flex-wrap items-center justify-between gap-2 py-2.5 hover:opacity-80">
            <div className="flex min-w-0 items-center gap-3">
              <Initials name={l.name} />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{l.name}</p>
                <p className="truncate text-xs text-slate-500">
                  {SOURCE_LABELS[l.source]} · {l.area ?? "Any area"} · {timeAgo(l.createdAt)}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <StatusBadge status={l.status} />
              <ScoreBadge score={l.score} />
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

const ACTIVITY_ICON: Record<string, IconName> = {
  created: "inbox",
  duplicate: "inbox",
  assignment: "leads",
  status_change: "funnel",
  note: "tasks",
  call: "phone",
  whatsapp: "phone",
  email: "inbox",
  viewing: "pin",
};

function ActivityFeed({ items }: { items: DashboardData["recent"] }) {
  if (!items.length) return <Empty>New enquiries, calls and status changes will stream in here.</Empty>;
  return (
    <ol className="relative space-y-4 before:absolute before:bottom-2 before:left-[15px] before:top-2 before:w-px before:bg-line">
      {items.map((a) => (
        <li key={a.id} className="relative flex gap-3">
          <span className="relative grid h-8 w-8 shrink-0 place-items-center rounded-full border border-line bg-white text-slate-500">
            <Icon name={ACTIVITY_ICON[a.type] ?? "activity"} className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0 pt-1">
            <p className="text-sm">
              <Link href={`/leads/${a.leadId}`} className="font-medium hover:underline">{a.leadName}</Link>{" "}
              <span className="text-slate-500">{describe(a)}</span>
            </p>
            <p className="text-[11px] text-slate-400">
              {a.userName ?? "Nova"} · {timeAgo(a.createdAt)}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}

/* ---------- helpers ---------- */

function describe(a: DashboardData["recent"][number]) {
  const meta = (a.meta ?? {}) as Record<string, string>;
  switch (a.type) {
    case "created":
      return "came in as a new lead";
    case "duplicate":
      return "sent a repeat enquiry";
    case "assignment":
      return "was assigned";
    case "status_change":
      return `moved to ${STATUS_LABELS[meta.to as keyof typeof STATUS_LABELS] ?? meta.to}`;
    case "call":
      return "· call logged";
    case "whatsapp":
      return "· WhatsApp logged";
    case "email":
      return "· email logged";
    case "viewing":
      return "· site visit logged";
    default:
      return a.body ? `· ${a.body.slice(0, 60)}` : "· note added";
  }
}

function pct(a: number, b: number) {
  return b ? Math.round((a / b) * 100) : 0;
}

function delta(cur: number, prev: number): Delta {
  if (!prev) return cur ? { text: "New", up: true } : { text: "0%", up: null };
  const change = Math.round(((cur - prev) / prev) * 100);
  return { text: `${Math.abs(change)}%`, up: change === 0 ? null : change > 0 };
}

function formatDuration(secs: number | null) {
  if (secs == null) return "—";
  if (secs < 60) return `${Math.round(secs)}s`;
  if (secs < 3600) return `${Math.round(secs / 60)}m`;
  if (secs < 86400) return `${(secs / 3600).toFixed(1)}h`;
  return `${(secs / 86400).toFixed(1)}d`;
}

function niceCeil(v: number) {
  const steps = [4, 6, 10, 20, 30, 50, 100, 200, 500, 1000];
  return steps.find((s) => s >= v) ?? Math.ceil(v / 1000) * 1000;
}

function shortDay(key: string) {
  return new Date(`${key}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

function dubaiDate(now: number) {
  return new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Dubai" }).format(now);
}

function greeting(now: number) {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: "Asia/Dubai" }).format(now));
  return h < 12 ? "morning" : h < 17 ? "afternoon" : "evening";
}
