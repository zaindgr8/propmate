import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { redirect } from "next/navigation";
import { and, count, eq, sql } from "drizzle-orm";
import { inTeam } from "@/server/team";
import { db, schema } from "@/server/db";
import { canManage, requireUser } from "@/server/auth";
import { leadOrder, leadWhere, savedViews } from "@/server/leads/list";
import { findDuplicates } from "@/server/leads/merge";
import { poolCount } from "@/server/leads/rotation";
import { formatBudget, formatPhone, SOURCE_GROUPS, SOURCE_LABELS, STATUS_LABELS, timeAgo } from "@/lib/labels";
import { CHANNELS, DEFAULT_QUERY, leadHref, leadParams, parseLeadQuery } from "@/lib/lead-view";
import { LeadsSwitch } from "./leads-switch";
import { PageHeader } from "@/components/ui";
import { boardStages, columnOf } from "@/lib/boards";
import { LeadTable } from "./lead-table";
import { ViewBar } from "./view-bar";

export const metadata: Metadata = { title: "Leads" };

const PER_PAGE = 50;

export default async function LeadsPage({ searchParams }: PageProps<"/leads">) {
  const session = await requireUser();
  const sp = await searchParams;
  // The board is now the Pipeline, shared by CRM and Engage.
  if (sp.layout === "board") redirect(typeof sp.q === "string" && sp.q ? `/leads/pipeline?q=${encodeURIComponent(sp.q)}` : "/leads/pipeline");
  const query = parseLeadQuery(sp);
  const manager = canManage(session.user.role);
  const L = schema.leads;
  const where = leadWhere(session, query);


  const [rows, stages, agents, views, pooled, duplicates, bySource] = await Promise.all([
    db.select({ lead: L, agentName: schema.users.name }).from(L).leftJoin(schema.users, eq(schema.users.id, L.assignedToId)).where(where).orderBy(...leadOrder(query)).limit(PER_PAGE).offset((query.page - 1) * PER_PAGE),
    db.select({ status: L.status, stage: L.stage, n: count(), value: sql<number>`coalesce(sum(coalesce(${L.budgetMax}, ${L.budgetMin})) filter (where ${L.purpose} = 'buy'), 0)`.mapWith(Number) }).from(L).where(where).groupBy(L.status, L.stage),
    manager
      ? db.select({ id: schema.users.id, name: schema.users.name, isActive: schema.users.isActive }).from(schema.users).where(and(eq(schema.users.orgId, session.org.id), inTeam(session, schema.users.id))).orderBy(schema.users.name)
      : [],
    savedViews(session),
    poolCount(db, session.org.id),
    manager ? findDuplicates(session).then((g) => g.length) : 0,
    db.select({ source: L.source, n: count() }).from(L).where(leadWhere(session, { ...query, from: [] })).groupBy(L.source),
  ]);
  const total = stages.reduce((a, s) => a + s.n, 0);
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));
  const columns = boardStages(session.org.boards, "crm");
  const currency = session.org.currency;
  const chip = (on: boolean) => `inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1 text-sm transition ${on ? "border-ink bg-ink text-white" : "border-line bg-white text-slate-600 hover:border-ink"}`;

  const show = rows.map(({ lead: l, agentName }) => ({
    id: l.id,
    name: l.name,
    phone: formatPhone(l.phone),
    tel: l.phone ?? "",
    wants: [l.bedrooms != null ? `${l.bedrooms}BR` : null, l.propertyType, l.area].filter(Boolean).join(" · ") || "—",
    budget: formatBudget(l.budgetMin, l.budgetMax, currency),
    source: SOURCE_LABELS[l.source],
    status: l.status,
    column: columnOf(columns, l.status, l.stage),
    score: l.score,
    agent: agentName ?? (l.aiHoldUntil ? "AI agent" : null),
    ago: timeAgo(l.lastActivityAt),
  }));

  return (
    <>
      <PageHeader
        title="Leads"
        subtitle={`${total.toLocaleString("en")} ${total === 1 ? "lead" : "leads"}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <LeadsSwitch on="list" params={leadParams(query)} />
            {duplicates > 0 && <Link href="/leads/duplicates" className="btn-secondary">Duplicates<span className="pill ml-1 bg-coral text-ink">{duplicates}</span></Link>}
            <Link href="/leads/pool" className="btn-secondary">Lead pool{pooled > 0 && <span className="pill ml-1 bg-coral text-ink">{pooled}</span>}</Link>
            {manager && <a href={`/api/leads/export?${leadParams(query)}`} className="btn-secondary">Export</a>}
            <Link href="/leads/import" className="btn-secondary">Import</Link>
            <Link href="/leads/new" className="btn-primary">Add lead</Link>
          </div>
        }
      />

      <nav aria-label="Sources" className="mb-3 flex flex-wrap items-center gap-2">
        <Link href={leadHref(query, { from: [] })} scroll={false} aria-current={!query.from.length ? "page" : undefined} className={chip(!query.from.length)}>
          All sources <span className="tabular-nums opacity-70">{bySource.reduce((a, s) => a + s.n, 0)}</span>
        </Link>
        {CHANNELS.map((c) => {
          const on = query.from.includes(c.key);
          return (
            <Link key={c.key} href={leadHref(query, { from: on ? query.from.filter((k) => k !== c.key) : [...query.from, c.key] })} scroll={false} aria-current={on ? "true" : undefined} title={on ? `Remove ${c.label}` : `Add ${c.label}`} className={chip(on)}>
              {on && <span aria-hidden>✓</span>}{c.label} <span className="tabular-nums opacity-70">{bySource.filter((s) => c.sources.includes(s.source)).reduce((a, s) => a + s.n, 0)}</span>
            </Link>
          );
        })}
        {leadParams(query) !== "" && (
          <Link href="/leads" scroll={false} className="ml-1 inline-flex items-center gap-1 whitespace-nowrap rounded-full px-3 py-1 text-sm font-medium text-coral-dark hover:bg-coral-soft"><span aria-hidden>↺</span> Reset</Link>
        )}
      </nav>
      <ViewBar query={query} manager={manager} saved={views && views.map((v) => ({ id: v.id, name: v.name, query: v.query, shared: v.shared, mine: v.userId === session.user.id }))} />

      <Form action="/leads" data-nav scroll={false} key={leadParams(query)} className="card mb-4 grid grid-cols-2 gap-3 p-3 lg:grid-cols-[2fr_repeat(4,minmax(0,1fr))_auto]" role="search">
        {(["view", "layout"] as const).map((k) => query[k] !== DEFAULT_QUERY[k] && <input key={k} type="hidden" name={k} value={query[k]} />)}
        {query.from.length > 0 && <input type="hidden" name="from" value={query.from.join(",")} />}
        <input name="q" defaultValue={query.q} placeholder="Search name, phone, email, area…" aria-label="Search leads" className="input col-span-2 lg:col-span-1" />
        <select name="status" defaultValue={query.status} aria-label="Status" className="input">
          <option value="">All statuses</option>
          {schema.leadStatusEnum.enumValues.map((s) => (
            <option key={s} value={s}>{STATUS_LABELS[s]}</option>
          ))}
        </select>
        <select name="source" defaultValue={query.source} aria-label="Source" className="input">
          <option value="">All sources</option>
          {SOURCE_GROUPS.map((g) => (
            <optgroup key={g.label} label={g.label}>
              {g.sources.map((s) => <option key={s} value={s}>{SOURCE_LABELS[s]}</option>)}
            </optgroup>
          ))}
        </select>
        {query.temp && <input type="hidden" name="temp" value={query.temp} />}
        <select name="order" defaultValue={`${query.sort}:${query.dir}`} aria-label="Sort" className="input">
          <option value="activity:desc">Latest activity</option>
          <option value="score:desc">🔥 Hottest first</option>
          <option value="score:asc">❄️ Coldest first</option>
          <option value="created:desc">Newest first</option>
          <option value="created:asc">Oldest first</option>
          <option value="budget:desc">Biggest budget</option>
          <option value="name:asc">Name A–Z</option>
        </select>
        {manager && (
          <select name="agent" defaultValue={query.agent} aria-label="Agent" className="input">
            <option value="">All agents</option>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
        )}
        <button className="btn-secondary">Filter</button>
      </Form>

          <LeadTable key={leadParams(query, { page: query.page })} rows={show} query={query} agents={agents.filter((a) => a.isActive)} canDelete={manager} />
          {pages > 1 && (
            <nav aria-label="Pages" className="mt-4 flex items-center justify-between text-sm">
              {query.page > 1 ? <Link className="btn-secondary" href={leadHref(query, { page: query.page - 1 })}>← Previous</Link> : <span />}
              <span className="text-slate-500">Page {Math.min(query.page, pages)} of {pages}</span>
              {query.page < pages ? <Link className="btn-secondary" href={leadHref(query, { page: query.page + 1 })}>Next →</Link> : <span />}
            </nav>
          )}
    </>
  );
}
