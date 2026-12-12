"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

type Group = { key: string; label: string; n: number };
type Agent = { id: string; name: string };
type State = { from: string[]; q: string; order: string; agent: string };

const DEFAULT_ORDER = "activity:desc";

function hrefOf(s: State) {
  const p = new URLSearchParams();
  if (s.from.length) p.set("from", s.from.join(","));
  if (s.q.trim()) p.set("q", s.q.trim());
  if (s.order !== DEFAULT_ORDER) p.set("order", s.order);
  if (s.agent) p.set("agent", s.agent);
  const str = p.toString();
  return str ? `/leads/pipeline?${str}` : "/leads/pipeline";
}

/** Source chips (tap to add, tap again to remove), search as you type, sort, agent and Reset. */
export function PipelineFilters({ groups, total, start, agents }: { groups: Group[]; total: number; start: State; agents: Agent[] | null }) {
  const router = useRouter();
  const [s, setS] = useState<State>(start);
  const [pending, go] = useTransition();
  const typing = useRef<ReturnType<typeof setTimeout> | null>(null);

  const apply = (next: State) => {
    setS(next);
    go(() => router.replace(hrefOf(next), { scroll: false }));
  };
  // Typing filters after a short pause, so each key press doesn't reload the board.
  const type = (q: string) => {
    setS((x) => ({ ...x, q }));
    if (typing.current) clearTimeout(typing.current);
    typing.current = setTimeout(() => go(() => router.replace(hrefOf({ ...s, q }), { scroll: false })), 300);
  };
  useEffect(() => () => { if (typing.current) clearTimeout(typing.current); }, []);

  const toggle = (key: string) => apply({ ...s, from: s.from.includes(key) ? s.from.filter((k) => k !== key) : [...s.from, key] });
  const dirty = s.from.length > 0 || s.q.trim() !== "" || s.order !== DEFAULT_ORDER || s.agent !== "";
  const chip = (on: boolean) => `inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1 text-sm transition ${on ? "border-ink bg-ink text-white" : "border-line bg-white text-slate-600 hover:border-ink"}`;

  return (
    <div className={pending ? "opacity-90" : ""}>
      <div role="group" aria-label="Sources" className="mb-4 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => apply({ ...s, from: [] })} aria-pressed={!s.from.length} className={chip(!s.from.length)}>
          All sources <span className="tabular-nums opacity-70">{total}</span>
        </button>
        {groups.map((g) => {
          const on = s.from.includes(g.key);
          return (
            <button key={g.key} type="button" onClick={() => toggle(g.key)} aria-pressed={on} title={on ? `Remove ${g.label}` : `Add ${g.label}`} className={chip(on)}>
              {on && <span aria-hidden>✓</span>}{g.label} <span className="tabular-nums opacity-70">{g.n}</span>
            </button>
          );
        })}
        {dirty && (
          <button type="button" onClick={() => apply({ from: [], q: "", order: DEFAULT_ORDER, agent: "" })} className="ml-1 inline-flex items-center gap-1 whitespace-nowrap rounded-full px-3 py-1 text-sm font-medium text-coral-dark hover:bg-coral-soft">
            <span aria-hidden>↺</span> Reset
          </button>
        )}
        {pending && <span className="text-xs text-slate-400" role="status">Updating…</span>}
      </div>

      <div role="search" className="card mb-4 grid grid-cols-2 gap-3 p-3 lg:grid-cols-[2fr_1fr_1fr]">
        <div className="relative col-span-2 lg:col-span-1">
          <input value={s.q} onChange={(e) => type(e.target.value)} placeholder="Search name, phone, email, area, property type…" aria-label="Search the pipeline" className="input w-full pr-9" />
          {s.q && <button type="button" onClick={() => apply({ ...s, q: "" })} aria-label="Clear search" className="absolute right-2 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-full text-slate-400 hover:bg-canvas hover:text-ink">✕</button>}
        </div>
        <select value={s.order} onChange={(e) => apply({ ...s, order: e.target.value })} aria-label="Sort" className="input">
          <option value="activity:desc">Latest activity</option>
          <option value="score:desc">🔥 Hottest first</option>
          <option value="score:asc">❄️ Coldest first</option>
          <option value="created:desc">Newest first</option>
          <option value="budget:desc">Biggest budget</option>
        </select>
        {agents ? (
          <select value={s.agent} onChange={(e) => apply({ ...s, agent: e.target.value })} aria-label="Agent" className="input">
            <option value="">All agents</option>
            {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        ) : <span className="hidden lg:block" />}
      </div>
    </div>
  );
}
