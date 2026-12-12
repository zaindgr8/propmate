import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { and, asc, eq } from "drizzle-orm";
import { inTeam } from "@/server/team";
import { db, schema } from "@/server/db";
import { canManage, requireUser } from "@/server/auth";
import { loadReport, parseReportFilters } from "@/server/reports";
import { LOST_REASON_LABELS, nowMs, SOURCE_GROUPS, SOURCE_LABELS, STATUS_LABELS } from "@/lib/labels";
import { Initials, PageHeader } from "@/components/ui";
import { AnalyticsSwitch } from "@/components/analytics-switch";
import { orgHasProduct } from "@/server/products";
import { AiInsight } from "@/components/ai-insight";

export const metadata: Metadata = { title: "Analytics" };

const DUBAI = 4 * 3_600_000;
const STATUS_ORDER: schema.LeadStatus[] = ["new", "contacted", "qualified", "viewing", "negotiation", "won", "lost"];

export default async function ReportsPage({ searchParams }: PageProps<"/reports">) {
  const session = await requireUser();
  const sp = await searchParams;
  const manager = canManage(session.user.role);
  const now = nowMs();
  const f = parseReportFilters(sp, now, manager);
  const [r, team] = await Promise.all([
    loadReport(session, f),
    manager
      ? db.select({ id: schema.users.id, name: schema.users.name }).from(schema.users).where(and(eq(schema.users.orgId, session.org.id), inTeam(session, schema.users.id))).orderBy(asc(schema.users.name))
      : Promise.resolve([]),
  ]);

  const today = new Date(now + DUBAI).toISOString().slice(0, 10);
  const daysAgo = (n: number) => new Date(now + DUBAI - n * 86_400_000).toISOString().slice(0, 10);
  const presets = [
    { label: "This month", from: `${today.slice(0, 7)}-01`, to: today },
    { label: "Last 30 days", from: daysAgo(29), to: today },
    { label: "Last 90 days", from: daysAgo(89), to: today },
    { label: "This year", from: `${today.slice(0, 4)}-01-01`, to: today },
  ];
  const keep = { ...(f.agentId ? { agent: f.agentId } : {}), ...(f.source ? { source: f.source } : {}) };
  const qs = new URLSearchParams({ from: f.fromKey, to: f.toKey, ...keep }).toString();
  const t = r.totals;

  return (
    <>
      <PageHeader
        title="Analytics"
        subtitle={`${fmt(f.fromKey)} – ${fmt(f.toKey)}${f.agentId ? ` · ${team.find((m) => m.id === f.agentId)?.name ?? ""}` : ""}${f.source ? ` · ${SOURCE_LABELS[f.source]}` : ""}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <AnalyticsSwitch on="sales" chats={orgHasProduct(session.org, "engage")} />
            <a href={`/api/reports/leads?${qs}`} className="btn-primary">
              Download leads (Excel / CSV)
            </a>
          </div>
        }
      />

      {/* Filters */}
      <section className="card mb-6 p-4">
        <div className="mb-3 flex flex-wrap gap-2">
          {presets.map((p) => {
            const on = p.from === f.fromKey && p.to === f.toKey;
            return (
              <Link key={p.label} href={{ query: { from: p.from, to: p.to, ...keep } }} className={`rounded-full border px-3 py-1 text-xs font-medium ${on ? "border-ink bg-ink text-white" : "border-line hover:border-brand"}`}>
                {p.label}
              </Link>
            );
          })}
        </div>
        <Form action="/reports" data-nav scroll={false} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_1fr_auto]">
          <div>
            <label className="label" htmlFor="from">From</label>
            <input id="from" name="from" type="date" defaultValue={f.fromKey} className="input" />
          </div>
          <div>
            <label className="label" htmlFor="to">To</label>
            <input id="to" name="to" type="date" defaultValue={f.toKey} className="input" />
          </div>
          {manager ? (
            <div>
              <label className="label" htmlFor="agent">Agent</label>
              <select id="agent" name="agent" defaultValue={f.agentId ?? ""} className="input">
                <option value="">Whole team</option>
                {team.map((m) => (
                  <option key={m.id} value={m.id}>{m.name}</option>
                ))}
              </select>
            </div>
          ) : (
            <div />
          )}
          <div>
            <label className="label" htmlFor="source">Source</label>
            <select id="source" name="source" defaultValue={f.source ?? ""} className="input">
              <option value="">All sources</option>
              {SOURCE_GROUPS.map((g) => (
                <optgroup key={g.label} label={g.label}>
                  {g.sources.map((s) => (
                    <option key={s} value={s}>{SOURCE_LABELS[s]}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>
          <button className="btn-secondary self-end">Apply</button>
        </Form>
      </section>

      {/* Totals */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {[
          ["Leads", t.leads, null],
          ["Called back", `${pct(t.called, t.leads)}%`, `${t.called} leads`],
          ["Calls and messages", t.calls, "Logged by agents"],
          ["Site visits", t.siteVisits, "Logged by agents"],
          ["Closed", t.closed, `${pct(t.closed, t.leads)}% of leads`],
          ["Lost", t.lost, `${pct(t.lost, t.leads)}% of leads`],
        ].map(([label, value, sub]) => (
          <div key={String(label)} className="card p-4">
            <p className="text-xs text-slate-500">{label}</p>
            <p className="mt-1 font-display text-2xl font-bold tabular-nums">{value}</p>
            {sub && <p className="text-[11px] text-slate-400">{sub}</p>}
          </div>
        ))}
      </div>

      <AiInsight
        key={qs}
        className="mt-6"
        title="AI analysis"
        hint="What these numbers say, and what to change."
        button="Explain this report"
        input={{ kind: "report", from: f.fromKey, to: f.toKey, agent: f.agentId ?? undefined, source: f.source ?? undefined }}
      />

      {/* By agent */}
      <Section title="By agent" subtitle="Who is turning leads into deals">
        <Table
          head={["Agent", "Leads", "Called back", "Calls", "Site visits", "Closed", "Lost", "Avg. first call"]}
          rows={r.byAgent.map((a) => [
            <span key="n" className="flex items-center gap-2">
              {a.name ? <Initials name={a.name} size="sm" /> : null}
              {a.agentId && manager ? (
                <Link href={{ query: { from: f.fromKey, to: f.toKey, agent: a.agentId } }} className="font-medium hover:text-brand">{a.name}</Link>
              ) : (
                <span className="font-medium">{a.name ?? "Unassigned"}</span>
              )}
            </span>,
            a.leads,
            `${pct(a.called, a.leads)}%`,
            a.calls,
            a.siteVisits,
            <b key="c">{a.closed}</b>,
            a.lost,
            dur(a.avgResp),
          ])}
          empty="No leads in this period."
        />
      </Section>

      <div className="grid gap-6 xl:grid-cols-2">
        {/* By source */}
        <Section title="By source" subtitle="Which portals and ads bring deals">
          <Table
            head={["Source", "Leads", "Called back", "Reached site visit", "Closed", "Conversion"]}
            rows={r.bySource.map((s) => [
              <Link key="s" href={{ query: { from: f.fromKey, to: f.toKey, source: s.source, ...(f.agentId ? { agent: f.agentId } : {}) } }} className="font-medium hover:text-brand">
                {SOURCE_LABELS[s.source]}
              </Link>,
              s.leads,
              `${pct(s.called, s.leads)}%`,
              s.visited,
              s.closed,
              <span key="p" className={`rounded-full px-2 py-0.5 text-xs font-semibold ${pct(s.closed, s.leads) >= 10 ? "bg-mint-soft text-brand-dark" : "bg-slate-100 text-slate-600"}`}>{pct(s.closed, s.leads)}%</span>,
            ])}
            empty="No leads in this period."
          />
        </Section>

        <div className="space-y-6">
          <Section title="Where leads are now" subtitle="Status of leads created in this period">
            <Bars items={STATUS_ORDER.map((s) => ({ label: STATUS_LABELS[s], n: r.byStatus.find((x) => x.status === s)?.n ?? 0 }))} />
          </Section>
          <Section title="Why leads were lost" subtitle="Fix the biggest reason first">
            {r.byLost.length ? (
              <Bars items={r.byLost.map((l) => ({ label: l.reason ? LOST_REASON_LABELS[l.reason] : "No reason given", n: l.n }))} />
            ) : (
              <p className="text-sm text-slate-500">No lost leads in this period.</p>
            )}
          </Section>
        </div>
      </div>
    </>
  );
}

function Section({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <section className="card mt-6 min-w-0 p-5">
      <h2 className="font-bold">{title}</h2>
      <p className="mb-4 text-xs text-slate-500">{subtitle}</p>
      {children}
    </section>
  );
}

function Table({ head, rows, empty }: { head: string[]; rows: React.ReactNode[][]; empty: string }) {
  return (
    <div className="-mx-2 overflow-x-auto">
      <table className="w-full min-w-[560px] text-sm">
        <thead>
          <tr className="text-left text-[11px] uppercase tracking-wide text-slate-400">
            {head.map((h, i) => (
              <th key={h} className={`px-2 pb-2 font-medium ${i ? "text-right" : ""}`}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((row, i) => (
            <tr key={i} className="hover:bg-canvas/60">
              {row.map((c, j) => (
                <td key={j} className={`px-2 py-2.5 tabular-nums ${j ? "text-right" : ""}`}>{c}</td>
              ))}
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={head.length} className="px-2 py-8 text-center text-slate-500">{empty}</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function Bars({ items }: { items: { label: string; n: number }[] }) {
  const max = Math.max(1, ...items.map((i) => i.n));
  return (
    <ul className="space-y-2.5">
      {items.map((i) => (
        <li key={i.label}>
          <div className="mb-1 flex justify-between text-xs">
            <span>{i.label}</span>
            <span className="font-semibold tabular-nums">{i.n}</span>
          </div>
          <div className="h-2 rounded-full bg-canvas">
            <div className="h-2 rounded-full bg-brand" style={{ width: `${(i.n / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function pct(a: number, b: number) {
  return b ? Math.round((a / b) * 100) : 0;
}

function dur(secs: number | null) {
  if (secs == null) return "—";
  if (secs < 3600) return `${Math.round(secs / 60)}m`;
  if (secs < 86400) return `${(secs / 3600).toFixed(1)}h`;
  return `${(secs / 86400).toFixed(1)}d`;
}

function fmt(key: string) {
  return new Date(`${key}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}
