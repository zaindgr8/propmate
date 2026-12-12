import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { and, count, eq, sql } from "drizzle-orm";
import { inTeam } from "@/server/team";
import { db, schema } from "@/server/db";
import { canManage, requireUser } from "@/server/auth";
import { leadOrder, leadWhere, savedViews } from "@/server/leads/list";
import { findDuplicates } from "@/server/leads/merge";
import { poolCount } from "@/server/leads/rotation";
import { formatBudget, formatPhone, SOURCE_LABELS, timeAgo } from "@/lib/labels";
import { CHANNELS, leadHref, leadParams, parseLeadQuery } from "@/lib/lead-view";
import { LeadsSwitch } from "./leads-switch";
import { LeadFilters } from "./lead-filters";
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

      <ViewBar query={query} manager={manager} saved={views && views.map((v) => ({ id: v.id, name: v.name, query: v.query, shared: v.shared, mine: v.userId === session.user.id }))} />

      <LeadFilters
        query={query}
        total={bySource.reduce((a, s) => a + s.n, 0)}
        counts={Object.fromEntries(CHANNELS.map((c) => [c.key, bySource.filter((s) => c.sources.includes(s.source)).reduce((a, s) => a + s.n, 0)]))}
        agents={manager ? agents.map((a) => ({ id: a.id, name: a.name })) : null}
      />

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
