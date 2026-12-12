import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { and, count, eq, sql } from "drizzle-orm";
import { inTeam } from "@/server/team";
import { db, schema } from "@/server/db";
import { canManage, requireUser } from "@/server/auth";
import { leadOrder, leadWhere, savedViews } from "@/server/leads/list";
import { findDuplicates } from "@/server/leads/merge";
import { poolCount } from "@/server/leads/rotation";
import { formatBudget, formatPhone, SOURCE_GROUPS, SOURCE_LABELS, STATUS_LABELS, timeAgo } from "@/lib/labels";
import { DEFAULT_QUERY, leadHref, leadParams, parseLeadQuery } from "@/lib/lead-view";
import { PageHeader } from "@/components/ui";
import { LeadBoard } from "./lead-board";
import { boardStages, columnOf } from "@/lib/boards";
import { LeadTable } from "./lead-table";
import { ViewBar } from "./view-bar";

export const metadata: Metadata = { title: "Leads" };

const PER_PAGE = 50;
/** Newest cards shown in each column of the board. */
const PER_COLUMN = 30;

export default async function LeadsPage({ searchParams }: PageProps<"/leads">) {
  const session = await requireUser();
  const query = parseLeadQuery(await searchParams);
  const board = query.layout === "board";
  const manager = canManage(session.user.role);
  const L = schema.leads;
  const where = leadWhere(session, query);

  // Each column's newest cards: numbered within their stage, in the order the page is sorted.
  const place = sql<number>`row_number() over (partition by ${L.status}, coalesce(${L.stage}, '') order by ${sql.join(leadOrder(query), sql`, `)})`;
  const ranked = board ? db.select({ id: sql<string>`${L.id}`.as("ranked_id"), place: place.as("place") }).from(L).where(where).as("ranked") : null;

  const [rows, stages, agents, views, pooled, duplicates] = await Promise.all([
    ranked
      ? db.select({ lead: L, agentName: schema.users.name }).from(L).innerJoin(ranked, sql`${ranked.id} = ${L.id}`).leftJoin(schema.users, eq(schema.users.id, L.assignedToId)).where(sql`${ranked.place} <= ${PER_COLUMN}`).orderBy(...leadOrder(query))
      : db.select({ lead: L, agentName: schema.users.name }).from(L).leftJoin(schema.users, eq(schema.users.id, L.assignedToId)).where(where).orderBy(...leadOrder(query)).limit(PER_PAGE).offset((query.page - 1) * PER_PAGE),
    db.select({ status: L.status, stage: L.stage, n: count(), value: sql<number>`coalesce(sum(coalesce(${L.budgetMax}, ${L.budgetMin})) filter (where ${L.purpose} = 'buy'), 0)`.mapWith(Number) }).from(L).where(where).groupBy(L.status, L.stage),
    manager
      ? db.select({ id: schema.users.id, name: schema.users.name, isActive: schema.users.isActive }).from(schema.users).where(and(eq(schema.users.orgId, session.org.id), inTeam(session, schema.users.id))).orderBy(schema.users.name)
      : [],
    savedViews(session),
    poolCount(db, session.org.id),
    manager ? findDuplicates(session).then((g) => g.length) : 0,
  ]);
  const total = stages.reduce((a, s) => a + s.n, 0);
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));
  const columns = boardStages(session.org.boards, "crm");
  const visible = columns.filter((c) => !c.hidden && (!query.status || c.base === query.status));
  const perColumn = new Map<string, { n: number; value: number }>();
  for (const s of stages) {
    const k = columnOf(columns, s.status, s.stage);
    const c = perColumn.get(k) ?? { n: 0, value: 0 };
    perColumn.set(k, { n: c.n + s.n, value: c.value + s.value });
  }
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
            <div className="flex rounded-lg border border-line bg-white p-1 text-sm" role="group" aria-label="Show as">
              {(["table", "board"] as const).map((v) => (
                <Link key={v} href={leadHref(query, { layout: v })} aria-current={query.layout === v ? "true" : undefined} className={`rounded-md px-3 py-1 capitalize ${query.layout === v ? "bg-ink text-white" : "text-slate-600 hover:bg-canvas"}`}>{v}</Link>
              ))}
            </div>
            {duplicates > 0 && <Link href="/leads/duplicates" className="btn-secondary">Duplicates<span className="pill ml-1 bg-coral text-ink">{duplicates}</span></Link>}
            <Link href="/leads/pool" className="btn-secondary">Lead pool{pooled > 0 && <span className="pill ml-1 bg-coral text-ink">{pooled}</span>}</Link>
            {manager && <a href={`/api/leads/export?${leadParams(query)}`} className="btn-secondary">Export</a>}
            <Link href="/leads/import" className="btn-secondary">Import</Link>
            <Link href="/leads/new" className="btn-primary">Add lead</Link>
          </div>
        }
      />

      <ViewBar query={query} manager={manager} saved={views && views.map((v) => ({ id: v.id, name: v.name, query: v.query, shared: v.shared, mine: v.userId === session.user.id }))} />

      <Form action="/leads" data-nav scroll={false} key={leadParams(query)} className="card mb-4 grid grid-cols-2 gap-3 p-3 lg:grid-cols-[2fr_1fr_1fr_1.6fr_1fr_1fr_auto]" role="search">
        {(["view", "layout"] as const).map((k) => query[k] !== DEFAULT_QUERY[k] && <input key={k} type="hidden" name={k} value={query[k]} />)}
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
        <div role="group" aria-label="Order by lead score" className="grid grid-cols-2 overflow-hidden rounded-xl border border-line bg-white text-sm">
          {([["desc", "Hottest first", "↓"], ["asc", "Coldest first", "↑"]] as const).map(([dir, label, arrow]) => {
            const on = query.sort === "score" && query.dir === dir;
            return (
              <Link key={dir} href={leadHref(query, on ? { sort: "activity", dir: "desc" } : { sort: "score", dir })} scroll={false} aria-pressed={on}
                title={on ? "Back to latest activity" : `Sort by score, ${label.toLowerCase()}`}
                className={`flex items-center justify-center gap-1 whitespace-nowrap px-2 ${on ? "bg-ink text-white" : "text-slate-600 hover:bg-canvas"}`}>
                <span aria-hidden>{dir === "desc" ? "🔥" : "❄️"}</span>{label}<span aria-hidden className="opacity-60">{arrow}</span>
              </Link>
            );
          })}
        </div>
        <select name="order" defaultValue={`${query.sort}:${query.dir}`} aria-label="Sort" className="input">
          <option value="activity:desc">Latest activity</option>
          <option value="score:desc">Hottest first</option>
          <option value="score:asc">Coldest first</option>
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

      {board ? (
        <LeadBoard
          query={query}
          currency={currency}
          cards={show}
          stages={columns}
          columns={visible.map((c) => ({ ...c, count: perColumn.get(c.key)?.n ?? 0, value: perColumn.get(c.key)?.value ?? 0 }))}
          canEdit={manager}
        />
      ) : (
        <>
          <LeadTable key={leadParams(query, { page: query.page })} rows={show} query={query} agents={agents.filter((a) => a.isActive)} canDelete={manager} />
          {pages > 1 && (
            <nav aria-label="Pages" className="mt-4 flex items-center justify-between text-sm">
              {query.page > 1 ? <Link className="btn-secondary" href={leadHref(query, { page: query.page - 1 })}>← Previous</Link> : <span />}
              <span className="text-slate-500">Page {Math.min(query.page, pages)} of {pages}</span>
              {query.page < pages ? <Link className="btn-secondary" href={leadHref(query, { page: query.page + 1 })}>Next →</Link> : <span />}
            </nav>
          )}
        </>
      )}
    </>
  );
}
