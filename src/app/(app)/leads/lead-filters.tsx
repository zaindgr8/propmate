"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { CHANNELS, leadHref, leadParams, type LeadQuery } from "@/lib/lead-view";
import { SOURCE_GROUPS, SOURCE_LABELS, STATUS_LABELS } from "@/lib/labels";

type Agent = { id: string; name: string };

/**
 * Source chips and the filter bar for the leads list. Changes apply at once without reloading the page:
 * the chip or field updates straight away and the list follows (typing waits a moment).
 */
export function LeadFilters({ query, counts, total, agents }: { query: LeadQuery; counts: Record<string, number>; total: number; agents: Agent[] | null }) {
  const router = useRouter();
  const [q, setQ] = useState(query);
  const [pending, go] = useTransition();
  const typing = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [pushed, setPushed] = useState(() => leadParams(query));

  // Follow the address when something else changes it (a saved view, Back, a link).
  const urlKey = leadParams(query);
  const [seen, setSeen] = useState(urlKey);
  if (seen !== urlKey) {
    setSeen(urlKey);
    if (urlKey !== pushed) setQ(query);
  }
  useEffect(() => () => { if (typing.current) clearTimeout(typing.current); }, []);

  const push = (next: LeadQuery) => {
    setPushed(leadParams({ ...next, q: next.q.trim() }));
    go(() => router.replace(leadHref({ ...next, q: next.q.trim() }), { scroll: false }));
  };
  const apply = (change: Partial<LeadQuery>) => {
    const next = { ...q, page: 1, ...change };
    setQ(next);
    if (typing.current) clearTimeout(typing.current);
    push(next);
  };
  const type = (text: string) => {
    const next = { ...q, page: 1, q: text };
    setQ(next);
    if (typing.current) clearTimeout(typing.current);
    typing.current = setTimeout(() => push(next), 250);
  };

  const dirty = leadParams({ ...q, q: q.q.trim() }) !== "";
  const chip = (on: boolean) => `inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1 text-sm transition ${on ? "border-ink bg-ink text-white" : "border-line bg-white text-slate-600 hover:border-ink"}`;

  return (
    <div className={pending ? "[&_+*]:opacity-70" : ""}>
      <div role="group" aria-label="Sources" className="mb-3 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => apply({ from: [] })} aria-pressed={!q.from.length} className={chip(!q.from.length)}>
          All sources <span className="tabular-nums opacity-70">{total}</span>
        </button>
        {CHANNELS.map((c) => {
          const on = q.from.includes(c.key);
          return (
            <button key={c.key} type="button" onClick={() => apply({ from: on ? q.from.filter((k) => k !== c.key) : [...q.from, c.key] })} aria-pressed={on} title={on ? `Remove ${c.label}` : `Add ${c.label}`} className={chip(on)}>
              {on && <span aria-hidden>✓</span>}{c.label} <span className="tabular-nums opacity-70">{counts[c.key] ?? 0}</span>
            </button>
          );
        })}
        {dirty && (
          <button type="button" onClick={() => apply({ q: "", status: "", source: "", from: [], temp: "", agent: "", sort: "activity", dir: "desc", view: "all" })} className="ml-1 inline-flex items-center gap-1 whitespace-nowrap rounded-full px-3 py-1 text-sm font-medium text-coral-dark hover:bg-coral-soft">
            <span aria-hidden>↺</span> Reset
          </button>
        )}
        {pending && <span className="text-xs text-slate-400" role="status">Updating…</span>}
      </div>

      <div role="search" className="card mb-4 grid grid-cols-2 gap-3 p-3 lg:grid-cols-[2fr_repeat(4,minmax(0,1fr))]">
        <div className="relative col-span-2 lg:col-span-1">
          <input value={q.q} onChange={(e) => type(e.target.value)} placeholder="Search name, phone, email, area…" aria-label="Search leads" className="input w-full pr-9" />
          {q.q && <button type="button" onClick={() => apply({ q: "" })} aria-label="Clear search" className="absolute right-2 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-full text-slate-400 hover:bg-canvas hover:text-ink">✕</button>}
        </div>
        <select value={q.status} onChange={(e) => apply({ status: e.target.value as LeadQuery["status"] })} aria-label="Status" className="input">
          <option value="">All statuses</option>
          {Object.entries(STATUS_LABELS).map(([s, label]) => <option key={s} value={s}>{label}</option>)}
        </select>
        <select value={q.source} onChange={(e) => apply({ source: e.target.value as LeadQuery["source"] })} aria-label="Source" className="input">
          <option value="">All sources</option>
          {SOURCE_GROUPS.map((g) => (
            <optgroup key={g.label} label={g.label}>
              {g.sources.map((s) => <option key={s} value={s}>{SOURCE_LABELS[s]}</option>)}
            </optgroup>
          ))}
        </select>
        <select value={`${q.sort}:${q.dir}`} onChange={(e) => { const [sort, dir] = e.target.value.split(":"); apply({ sort: sort as LeadQuery["sort"], dir: dir as LeadQuery["dir"] }); }} aria-label="Sort" className="input">
          <option value="activity:desc">Latest activity</option>
          <option value="score:desc">🔥 Hottest first</option>
          <option value="score:asc">❄️ Coldest first</option>
          <option value="created:desc">Newest first</option>
          <option value="created:asc">Oldest first</option>
          <option value="budget:desc">Biggest budget</option>
          <option value="name:asc">Name A–Z</option>
        </select>
        {agents ? (
          <select value={q.agent} onChange={(e) => apply({ agent: e.target.value })} aria-label="Agent" className="input">
            <option value="">All agents</option>
            {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        ) : <span className="hidden lg:block" />}
      </div>
    </div>
  );
}
