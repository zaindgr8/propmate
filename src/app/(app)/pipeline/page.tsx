import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { and, count, eq, inArray, sql, type SQL } from "drizzle-orm";
import { inTeam } from "@/server/team";
import { db, schema } from "@/server/db";
import { canManage, requireUser } from "@/server/auth";
import { leadOrder, leadWhere } from "@/server/leads/list";
import { formatBudget, SOURCE_LABELS, timeAgo } from "@/lib/labels";
import { parseLeadQuery } from "@/lib/lead-view";
import { boardStages, columnOf } from "@/lib/boards";
import { PageHeader } from "@/components/ui";
import { LeadBoard } from "@/app/(app)/(crm)/leads/lead-board";
import type { LeadSource } from "@/server/db/schema";

export const metadata: Metadata = { title: "Pipeline" };

/** Newest cards shown in each column. */
const PER_COLUMN = 30;

/** Where leads come from, grouped the way a Dubai brokerage thinks about it. */
const GROUPS: { key: string; label: string; sources: LeadSource[] }[] = [
  { key: "whatsapp", label: "WhatsApp", sources: ["whatsapp"] },
  { key: "instagram", label: "Instagram", sources: ["instagram"] },
  { key: "portals", label: "Portals", sources: ["property_finder", "bayut", "dubizzle"] },
  { key: "social", label: "Meta & social ads", sources: ["meta", "facebook", "tiktok", "linkedin"] },
  { key: "google", label: "Google", sources: ["google", "google_form"] },
  { key: "direct", label: "Website & direct", sources: ["website", "referral", "walk_in", "qr_code", "email", "other"] },
];

export default async function PipelinePage({ searchParams }: PageProps<"/pipeline">) {
  const session = await requireUser();
  const sp = await searchParams;
  const query = parseLeadQuery(sp);
  const group = GROUPS.find((g) => g.key === sp.from);
  const manager = canManage(session.user.role);
  const L = schema.leads;
  const base = leadWhere(session, query);
  const where: SQL = group ? and(base, inArray(L.source, group.sources))! : base;

  const place = sql<number>`row_number() over (partition by ${L.status}, coalesce(${L.stage}, '') order by ${sql.join(leadOrder(query), sql`, `)})`;
  const ranked = db.select({ id: sql<string>`${L.id}`.as("ranked_id"), place: place.as("place") }).from(L).where(where).as("ranked");

  const [rows, stages, bySource, agents] = await Promise.all([
    db.select({ lead: L, agentName: schema.users.name }).from(L).innerJoin(ranked, sql`${ranked.id} = ${L.id}`).leftJoin(schema.users, eq(schema.users.id, L.assignedToId)).where(sql`${ranked.place} <= ${PER_COLUMN}`).orderBy(...leadOrder(query)),
    db.select({ status: L.status, stage: L.stage, n: count(), value: sql<number>`coalesce(sum(coalesce(${L.budgetMax}, ${L.budgetMin})) filter (where ${L.purpose} = 'buy'), 0)`.mapWith(Number) }).from(L).where(where).groupBy(L.status, L.stage),
    db.select({ source: L.source, n: count() }).from(L).where(base).groupBy(L.source),
    manager
      ? db.select({ id: schema.users.id, name: schema.users.name }).from(schema.users).where(and(eq(schema.users.orgId, session.org.id), eq(schema.users.isActive, true), inTeam(session, schema.users.id))).orderBy(schema.users.name)
      : [],
  ]);

  const columns = boardStages(session.org.boards, "crm");
  const visible = columns.filter((c) => !c.hidden);
  const perColumn = new Map<string, { n: number; value: number }>();
  for (const s of stages) {
    const k = columnOf(columns, s.status, s.stage);
    const c = perColumn.get(k) ?? { n: 0, value: 0 };
    perColumn.set(k, { n: c.n + s.n, value: c.value + s.value });
  }
  const total = bySource.reduce((a, s) => a + s.n, 0);
  const inGroup = (g: (typeof GROUPS)[number]) => bySource.filter((s) => g.sources.includes(s.source)).reduce((a, s) => a + s.n, 0);
  const currency = session.org.currency;

  const cards = rows.map(({ lead: l, agentName }) => ({
    id: l.id,
    name: l.name,
    wants: [l.bedrooms != null ? `${l.bedrooms}BR` : null, l.propertyType, l.area].filter(Boolean).join(" · ") || "—",
    budget: formatBudget(l.budgetMin, l.budgetMax, currency),
    source: SOURCE_LABELS[l.source],
    status: l.status,
    column: columnOf(columns, l.status, l.stage),
    score: l.score,
    agent: agentName ?? (l.aiHoldUntil ? "AI agent" : null),
    ago: timeAgo(l.lastActivityAt),
  }));

  // Chips keep the search, agent and order; the form keeps the chip.
  const href = (from?: string) => {
    const p = new URLSearchParams();
    if (from) p.set("from", from);
    if (query.q) p.set("q", query.q);
    if (query.agent) p.set("agent", query.agent);
    if (query.sort !== "activity" || query.dir !== "desc") p.set("order", `${query.sort}:${query.dir}`);
    const s = p.toString();
    return s ? `/pipeline?${s}` : "/pipeline";
  };
  const chip = (on: boolean) => `whitespace-nowrap rounded-full border px-3 py-1 text-sm ${on ? "border-ink bg-ink text-white" : "border-line bg-white text-slate-600 hover:border-ink"}`;

  return (
    <>
      <PageHeader
        title="Pipeline"
        subtitle="Every lead in one place: chats, portals, ads and your website. Drag a card to change its stage."
        actions={<Link href="/leads/new" className="btn-primary">Add lead</Link>}
      />

      <nav aria-label="Source" className="mb-4 flex flex-wrap items-center gap-2">
        <Link href={href()} scroll={false} aria-current={!group ? "page" : undefined} className={chip(!group)}>All sources <span className="tabular-nums opacity-70">{total}</span></Link>
        {GROUPS.map((g) => (
          <Link key={g.key} href={href(g.key)} scroll={false} aria-current={group?.key === g.key ? "page" : undefined} className={chip(group?.key === g.key)}>
            {g.label} <span className="tabular-nums opacity-70">{inGroup(g)}</span>
          </Link>
        ))}
      </nav>

      <Form action="/pipeline" scroll={false} key={`${query.q}|${query.agent}|${query.sort}:${query.dir}|${group?.key ?? ""}`} className="card mb-4 grid grid-cols-2 gap-3 p-3 lg:grid-cols-[2fr_1fr_1fr_auto]" role="search">
        {group && <input type="hidden" name="from" value={group.key} />}
        <input name="q" defaultValue={query.q} placeholder="Search name, phone, email, area…" aria-label="Search the pipeline" className="input col-span-2 lg:col-span-1" />
        <select name="order" defaultValue={`${query.sort}:${query.dir}`} aria-label="Sort" className="input">
          <option value="activity:desc">Latest activity</option>
          <option value="score:desc">🔥 Hottest first</option>
          <option value="score:asc">❄️ Coldest first</option>
          <option value="created:desc">Newest first</option>
          <option value="budget:desc">Biggest budget</option>
        </select>
        {manager ? (
          <select name="agent" defaultValue={query.agent} aria-label="Agent" className="input">
            <option value="">All agents</option>
            {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        ) : <span className="hidden lg:block" />}
        <button className="btn-secondary">Filter</button>
      </Form>

      <LeadBoard
        base="/pipeline"
        query={query}
        currency={currency}
        cards={cards}
        stages={columns}
        columns={visible.map((c) => ({ ...c, count: perColumn.get(c.key)?.n ?? 0, value: perColumn.get(c.key)?.value ?? 0 }))}
        canEdit={manager}
      />
    </>
  );
}
