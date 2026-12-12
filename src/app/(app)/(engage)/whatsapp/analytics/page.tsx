"use client";

import { AnalyticsSwitch } from "@/components/analytics-switch";
import { useCallback, useEffect, useState } from "react";
import { useRemembered } from '@/engage/lib/remember';
import { Loader2 } from "lucide-react";
import { api, STAGE_META, useLive } from "@/engage/lib/whatsapp/client";
import { LEAD_STAGES, type LeadStage } from "@/engage/lib/whatsapp/types";
import { LABELS, STAGES } from "@/engage/lib/whatsapp/profile-labels";

type Stats = {
  leads: { stages: Record<LeadStage, number>; avgScore: number | null; winRate: number | null; pipeline: number };
  totals: {
    conversations: number; open: number; needsHuman: number; aiActive: number;
    inbound: number; ai: number; agent: number; failed: number; automationRate: number;
    medianResponseMs: number | null; avgAiLatencyMs: number | null; handoffs: number; errors: number; tokens: number;
  };
  days: { date: string; inbound: number; ai: number; agent: number }[];
  range?: { days: number; bucket: "hour" | "day" | "week" };
  insights?: Record<"channels" | "priority" | "urgency" | "sentiment" | "category" | "language" | "tags" | "intents", Row[]>;
};
type Row = { label: string; count: number };
type Profile = { interest: string; association: string; stage: string; handoff: boolean };
type Calls = { calls30d: number; answered30d: number; answerRate: number | null; talkMs: number; live: number; leads: number; hot: number; followUpsDue: number; won: number };

const PRIORITY: Record<string, string> = { P1: "P1 · act now", P2: "P2 · soon", P3: "P3 · later", P4: "P4 · not a sales lead" };
const cap = (v: string) => v.charAt(0).toUpperCase() + v.slice(1).replaceAll("_", " ");
const tallyCodes = (rows: Profile[], key: "interest" | "association") => {
  const m = new Map<string, number>();
  for (const p of rows) for (const c of p[key].split(",").map((x) => x.trim()).filter(Boolean)) m.set(c, (m.get(c) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, n]) => ({ label: LABELS[k] ?? cap(k), count: n }));
};

/** A ranked list of counts with bars, for one breakdown. */
function Breakdown({ title, sub, rows, label = (x: string) => x }: { title: string; sub?: string; rows: Row[]; label?: (x: string) => string }) {
  const max = Math.max(1, ...rows.map((x) => x.count));
  return (
    <section className="card p-5">
      <h2 className="font-semibold">{title}</h2>
      {sub && <p className="mb-3 text-xs text-ink-3">{sub}</p>}
      {rows.length === 0 ? <p className="py-4 text-sm text-ink-3">Nothing yet. This fills in as chats are scored.</p> : (
        <div className="mt-3 space-y-2">
          {rows.map((x) => (
            <div key={x.label} className="text-sm">
              <div className="flex justify-between gap-3"><span className="truncate text-ink-2" title={label(x.label)}>{label(x.label)}</span><span className="font-semibold tabular-nums">{x.count}</span></div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-panel-2"><div className="h-full rounded-full bg-brand" style={{ width: `${(x.count / max) * 100}%` }} /></div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

const fmtMs = (ms: number | null) => ms == null ? "—" : ms < 60_000 ? `${(ms / 1000).toFixed(1)}s` : ms < 3_600_000 ? `${Math.round(ms / 60_000)}m` : `${(ms / 3_600_000).toFixed(1)}h`;

const RANGES = [{ d: 1, l: "24h", long: "last 24 hours" }, { d: 7, l: "7d", long: "last 7 days" }, { d: 30, l: "30d", long: "last 30 days" }, { d: 90, l: "90d", long: "last 90 days" }, { d: 365, l: "1y", long: "last year" }, { d: 0, l: "All", long: "all time" }];
const when = (iso: string, bucket?: string) => bucket === "hour"
  ? new Date(iso).toLocaleString(undefined, { weekday: "short", hour: "numeric" })
  : `${bucket === "week" ? "Week of " : ""}${new Date(iso).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}`;
const short = (iso: string, bucket?: string) => bucket === "hour" ? new Date(iso).toLocaleTimeString(undefined, { hour: "numeric" }) : new Date(iso).toLocaleDateString(undefined, { month: "numeric", day: "numeric" });

const SERIES = [
  { key: "inbound", label: "Customer messages", color: "var(--ink-3)" },
  { key: "ai", label: "AI replies", color: "var(--ai)" },
  { key: "agent", label: "Team replies", color: "var(--brand)" },
] as const;

export default function Analytics() {
  const [days, setDays] = useRemembered<number>('whatsappanalytics:days', 30);
  const [s, setS] = useRemembered<Stats | null>('whatsappanalytics:s', null);
  const [hover, setHover] = useState<number | null>(null);
  const load = useCallback(() => api<Stats>(`/api/whatsapp/stats?days=${days}`).then(setS).catch(() => {}), [days]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  const [profiles, setProfiles] = useState<Profile[] | null>(null);
  const [calls, setCalls] = useState<Calls | null>(null);
  useEffect(() => {
    api<{ leads: Profile[] }>("/api/whatsapp/leads").then((r) => setProfiles(r.leads)).catch(() => setProfiles([]));
    fetch("/api/overview").then((r) => r.json()).then((o) => setCalls(o?.calls && !("error" in o.calls) ? o.calls : null)).catch(() => {});
  }, []);
  useLive((e) => { if (e.type === "message" || e.type === "poll") load(); });

  if (!s) return <div className="grid h-full place-items-center text-ink-3"><Loader2 className="animate-spin" /></div>;
  const L = s.leads;
  const funnelMax = Math.max(1, ...LEAD_STAGES.map((k) => L.stages[k]));
  const t = s.totals;
  const max = Math.max(1, ...s.days.map((d) => d.inbound + d.ai + d.agent));

  const tiles = [
    { label: "Open pipeline", value: L.pipeline.toLocaleString(), sub: `${L.stages.hot} hot · ${L.stages.qualified} qualified` },
    { label: "Win rate", value: L.winRate == null ? "—" : `${L.winRate}%`, sub: `${L.stages.won} won · ${L.stages.lost} lost` },
    { label: "Avg lead score", value: L.avgScore == null ? "—" : String(L.avgScore), sub: `${t.conversations} conversations · ${t.open} open` },
    { label: "Need a human", value: t.needsHuman.toLocaleString(), sub: `${t.handoffs} handoffs total`, warn: t.needsHuman > 0 },
    { label: "Automation rate", value: `${t.automationRate}%`, sub: "replies sent by AI" },
    { label: "Median first response", value: fmtMs(t.medianResponseMs), sub: `AI generates in ${fmtMs(t.avgAiLatencyMs)}` },
    { label: "Customer messages", value: t.inbound.toLocaleString(), sub: `${t.ai} AI · ${t.agent} team replies` },
    { label: "Delivery failures", value: t.failed.toLocaleString(), sub: `${t.errors} agent errors`, warn: t.failed + t.errors > 0 },
  ];

  return (
    <div className="scroll-thin h-full overflow-y-auto">
      <div className="mx-auto max-w-6xl px-4 py-6 md:px-8">
        <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Analytics</h1>
            <p className="text-sm text-ink-2">Chats, calls and what people want: how your WhatsApp, Instagram and AI agents are doing.</p>
          </div>
          <div className="flex flex-col items-end gap-2">
            <AnalyticsSwitch on="chats" chats />
            <div className="flex rounded-lg border border-line bg-white p-1 text-sm" role="group" aria-label="Date range">
              {RANGES.map((x) => (
                <button key={x.d} type="button" onClick={() => setDays(x.d)} aria-pressed={days === x.d} className={`whitespace-nowrap rounded-md px-2.5 py-1 ${days === x.d ? "bg-ink text-white" : "text-slate-600 hover:bg-canvas"}`}>{x.l}</button>
              ))}
            </div>
          </div>
        </div>

        <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {tiles.map((x) => (
            <div key={x.label} className="card p-4">
              <div className="text-xs font-medium text-ink-2">{x.label}</div>
              <div className={`mt-1 text-2xl font-semibold tabular-nums ${x.warn ? "text-warn" : ""}`}>{x.value}</div>
              <div className="mt-0.5 text-xs text-ink-3">{x.sub}</div>
            </div>
          ))}
        </div>

        <section className="card mb-6 p-5">
          <h2 className="mb-4 font-semibold">Lead funnel</h2>
          <div className="space-y-2.5">
            {LEAD_STAGES.map((k) => (
              <div key={k} className="flex items-center gap-3 text-sm">
                <span className="w-20 shrink-0 text-ink-2">{STAGE_META[k].label}</span>
                <div className="h-7 flex-1 overflow-hidden rounded-lg bg-panel-2">
                  <div className={`h-full rounded-lg ${STAGE_META[k].dot} transition-all`} style={{ width: `${(L.stages[k] / funnelMax) * 100}%`, minWidth: L.stages[k] ? 6 : 0, opacity: k === "lost" ? 1 : 0.9 }} />
                </div>
                <span className="w-8 text-right font-semibold tabular-nums">{L.stages[k]}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="card p-5">
          <div className="mb-4 flex flex-wrap items-center gap-4">
            <h2 className="font-semibold">Messages · {RANGES.find((x) => x.d === days)?.long ?? ""}{s.range ? ` · per ${s.range.bucket}` : ""}</h2>
            <div className="ml-auto flex flex-wrap gap-4 text-xs text-ink-2">
              {SERIES.map((x) => <span key={x.key} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: x.color }} />{x.label}</span>)}
            </div>
          </div>
          <div className="relative flex h-56 items-end gap-1.5" onMouseLeave={() => setHover(null)}>
            {s.days.map((d, i) => {
              const total = d.inbound + d.ai + d.agent;
              return (
                <div key={d.date} className="flex h-full flex-1 flex-col justify-end" onMouseEnter={() => setHover(i)}>
                  <div className={`flex flex-col-reverse overflow-hidden rounded-t-[4px] transition-opacity ${hover != null && hover !== i ? "opacity-50" : ""}`} style={{ height: `${(total / max) * 100}%`, minHeight: total ? 2 : 0 }}>
                    {SERIES.map((x) => d[x.key] > 0 && <div key={x.key} style={{ height: `${(d[x.key] / total) * 100}%`, background: x.color }} className="border-t border-panel first:border-t-0" />)}
                  </div>
                </div>
              );
            })}
            {hover != null && (
              <div className="pointer-events-none absolute top-0 rounded-lg bg-ink px-3 py-2 text-xs text-panel shadow-lg" style={{ left: `min(calc(${(hover / s.days.length) * 100}% ), calc(100% - 160px))` }}>
                <div className="mb-1 font-semibold">{when(s.days[hover].date, s.range?.bucket)}</div>
                {SERIES.map((x) => <div key={x.key} className="flex justify-between gap-4"><span>{x.label}</span><span className="tabular-nums">{s.days[hover][x.key]}</span></div>)}
              </div>
            )}
          </div>
          <div className="mt-2 flex gap-1.5 text-[10px] text-ink-3">
            {s.days.map((d, i) => <div key={d.date} className="flex-1 truncate text-center">{i % Math.max(1, Math.ceil(s.days.length / 12)) === 0 ? short(d.date, s.range?.bucket) : ""}</div>)}
          </div>
        </section>

        {s.insights && (
          <>
            <h2 className="mb-3 mt-8 text-lg font-semibold">What people want</h2>
            <div className="mb-6 grid gap-4 lg:grid-cols-2">
              <Breakdown title="Intent" sub="What each person is asking for, as the AI read it" rows={s.insights.intents} />
              <Breakdown title="Top topics" sub="Tags the AI added to chats" rows={s.insights.tags} label={cap} />
            </div>
            <div className="mb-6 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              <Breakdown title="Priority" sub="Who to answer first" rows={[...s.insights.priority].sort((a, b) => a.label.localeCompare(b.label))} label={(x) => PRIORITY[x] ?? x} />
              <Breakdown title="Urgency" rows={s.insights.urgency} label={cap} />
              <Breakdown title="Mood" sub="How the conversation feels" rows={s.insights.sentiment} label={cap} />
              <Breakdown title="Kind of enquiry" rows={s.insights.category} label={cap} />
              <Breakdown title="Language" rows={s.insights.language} />
              <Breakdown title="Channel" sub="Conversations by where they came in" rows={s.insights.channels} />
            </div>
          </>
        )}

        {profiles && profiles.length > 0 && (
          <>
            <h2 className="mb-3 mt-8 text-lg font-semibold">Contact profiles <span className="text-sm font-normal text-ink-3">· {profiles.length} people</span></h2>
            <div className="mb-6 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              <Breakdown title="Interests" rows={tallyCodes(profiles, "interest")} />
              <Breakdown title="How they know you" rows={tallyCodes(profiles, "association")} />
              <Breakdown title="Stage" sub={`${profiles.filter((p) => p.handoff).length} handed to a person`} rows={Object.entries(profiles.reduce<Record<string, number>>((m, p) => ({ ...m, [p.stage || "new"]: (m[p.stage || "new"] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1]).map(([k, n]) => ({ label: STAGES[k]?.label ?? cap(k), count: n }))} />
            </div>
          </>
        )}

        {calls && (
          <>
            <div className="mb-3 mt-8 flex items-center gap-3">
              <h2 className="text-lg font-semibold">AI voice calls <span className="text-sm font-normal text-ink-3">· last 30 days</span></h2>
              <a href="/calls" className="ml-auto text-sm font-medium text-brand hover:underline">Full call analytics →</a>
            </div>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {[
                { label: "Calls", value: calls.calls30d.toLocaleString(), sub: `${calls.answered30d} answered${calls.live ? ` · ${calls.live} live now` : ""}` },
                { label: "Answer rate", value: calls.answerRate == null ? "—" : `${Math.round(calls.answerRate * 100)}%`, sub: "of calls placed" },
                { label: "Talk time", value: `${Math.round(calls.talkMs / 60_000)} min`, sub: "across answered calls" },
                { label: "Call leads", value: calls.leads.toLocaleString(), sub: `${calls.hot} hot · ${calls.won} won · ${calls.followUpsDue} follow-ups due` },
              ].map((x) => (
                <div key={x.label} className="card p-4">
                  <div className="text-xs font-medium text-ink-2">{x.label}</div>
                  <div className="mt-1 text-2xl font-semibold tabular-nums">{x.value}</div>
                  <div className="mt-0.5 text-xs text-ink-3">{x.sub}</div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
