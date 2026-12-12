"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { LOST_REASON_LABELS, STATUS_LABELS } from "@/lib/labels";
import { leadHref, type LeadQuery, type SortKey } from "@/lib/lead-view";
import { Initials, ScoreBadge, StatusBadge } from "@/components/ui";
import type { LeadStatus, LostReason } from "@/server/db/schema";
import { useLeadChange } from "./use-change";

export type Row = {
  id: string; name: string; phone: string; tel?: string; wants: string; budget: string; source: string;
  status: LeadStatus; score: number; agent: string | null; ago: string;
};

function Sort({ by, query, children }: { by: SortKey; query: LeadQuery; children: React.ReactNode }) {
  const on = query.sort === by;
  const first = by === "name" ? "asc" : "desc";
  const dir = on ? (query.dir === "asc" ? "desc" : "asc") : first;
  return (
    <th className="whitespace-nowrap px-4 py-3 font-medium" aria-sort={on ? (query.dir === "asc" ? "ascending" : "descending") : undefined}>
      <Link href={leadHref(query, { sort: by, dir })} className={`hover:text-ink ${on ? "text-ink" : ""}`} scroll={false}>
        {children} <span aria-hidden>{on ? (query.dir === "asc" ? "↑" : "↓") : ""}</span>
      </Link>
    </th>
  );
}

export function LeadTable({ rows, query, agents, canDelete = false }: { rows: Row[]; query: LeadQuery; agents: { id: string; name: string }[]; canDelete?: boolean }) {
  const router = useRouter();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [lost, setLost] = useState(false);
  const { busy, note, change } = useLeadChange();
  // Leads that have left the page (after a filter, say) no longer count as picked.
  const ids = rows.filter((r) => picked.has(r.id)).map((r) => r.id);
  const all = ids.length === rows.length && rows.length > 0;

  const toggle = (id: string) => setPicked((p) => {
    const next = new Set(p);
    if (!next.delete(id)) next.add(id);
    return next;
  });
  async function run(what: Parameters<typeof change>[1]) {
    if (await change(ids, what)) { setPicked(new Set()); setLost(false); }
  }

  return (
    <>
      {ids.length > 0 && (
        <div className="sticky top-2 z-20 mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-ink px-4 py-3 text-sm text-white shadow-lg">
          <span className="mr-2 font-semibold">{ids.length} selected</span>
          <select aria-label="Change status" disabled={busy} value="" onChange={(e) => (e.target.value === "lost" ? setLost(true) : run({ do: "status", status: e.target.value as LeadStatus }))} className="rounded-lg bg-white/10 px-3 py-1.5 [&>option]:text-ink">
            <option value="" disabled>Change status…</option>
            {(Object.keys(STATUS_LABELS) as LeadStatus[]).map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
          </select>
          {lost && (
            <select aria-label="Why were they lost?" autoFocus disabled={busy} value="" onChange={(e) => run({ do: "status", status: "lost", lostReason: e.target.value as LostReason })} className="rounded-lg bg-coral px-3 py-1.5 text-ink">
              <option value="" disabled>Why lost?</option>
              {(Object.keys(LOST_REASON_LABELS) as LostReason[]).map((r) => <option key={r} value={r}>{LOST_REASON_LABELS[r]}</option>)}
            </select>
          )}
          {agents.length > 0 && (
            <select aria-label="Assign to" disabled={busy} value="" onChange={(e) => run({ do: "assign", to: e.target.value })} className="rounded-lg bg-white/10 px-3 py-1.5 [&>option]:text-ink">
              <option value="" disabled>Assign to…</option>
              {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          )}
          <button type="button" disabled={busy} onClick={() => run({ do: "task", title: "Follow up" })} className="rounded-lg bg-white/10 px-3 py-1.5 hover:bg-white/20">Follow up tomorrow</button>
          {canDelete ? (
            <button type="button" disabled={busy} onClick={() => { if (confirm(`Delete ${ids.length} ${ids.length === 1 ? "lead" : "leads"} for good? Their timeline, tasks and notes go too. This can't be undone.`)) run({ do: "delete" }); }}
              className="rounded-lg bg-white/10 px-3 py-1.5 text-coral hover:bg-coral hover:text-ink">Delete</button>
          ) : (
            <button type="button" disabled title="Only owners and managers can delete leads. Ask your manager." className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-lg bg-white/5 px-3 py-1.5 text-white/40">
              <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden><rect x="3.5" y="7" width="9" height="6.5" rx="1.5" /><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" /></svg>
              Delete · managers only
            </button>
          )}
          <button type="button" onClick={() => setPicked(new Set())} className="ml-auto text-white/70 hover:text-white">Clear</button>
        </div>
      )}
      <p role="status" className={note ? `mb-3 text-sm ${note.error ? "text-coral-dark" : "text-slate-600"}` : ""}>{note?.error ?? note?.ok}</p>

      <div className="card overflow-x-auto">
        <table className="w-full min-w-[820px] text-sm">
          <thead className="whitespace-nowrap border-b border-line text-left text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="w-10 py-3 pl-4"><input type="checkbox" aria-label="Select every lead on this page" checked={all} onChange={() => setPicked(all ? new Set() : new Set(rows.map((r) => r.id)))} /></th>
              <Sort by="name" query={query}>Lead</Sort>
              <th className="whitespace-nowrap px-2 py-3 font-medium">Contact</th>
              <Sort by="budget" query={query}>Requirement</Sort>
              <th className="px-4 py-3 font-medium">Source</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <Sort by="score" query={query}>Score</Sort>
              <th className="px-4 py-3 font-medium">Agent</th>
              <Sort by="activity" query={query}>Last activity</Sort>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={r.id} onClick={(e) => { if (!(e.target as HTMLElement).closest("a,button,input,select,label")) router.push(`/leads/view/${r.id}`, { scroll: false }); }}
                className={`cursor-pointer ${picked.has(r.id) ? "bg-peach/40" : "hover:bg-canvas"}`}>
                <td className="py-3 pl-4"><input type="checkbox" aria-label={`Select ${r.name}`} checked={picked.has(r.id)} onChange={() => toggle(r.id)} /></td>
                <td className="px-4 py-3">
                  <Link href={`/leads/view/${r.id}`} scroll={false} className="font-medium hover:text-brand">{r.name}</Link>
                  <p className="text-xs text-slate-500">{r.phone}</p>
                </td>
                <td className="px-2 py-3"><Contact tel={r.tel} name={r.name} /></td>
                <td className="px-4 py-3"><p>{r.wants}</p><p className="text-xs text-slate-500">{r.budget}</p></td>
                <td className="whitespace-nowrap px-4 py-3">{r.source}</td>
                <td className="px-4 py-3"><StatusBadge status={r.status} /></td>
                <td className="px-4 py-3"><ScoreBadge score={r.score} /></td>
                <td className="whitespace-nowrap px-4 py-3">{r.agent ? <span className="inline-flex items-center gap-2"><Initials name={r.agent} size="sm" />{r.agent}</span> : <span className="text-slate-400">Unassigned</span>}</td>
                <td className="whitespace-nowrap px-4 py-3 text-slate-500">{r.ago}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={9} className="px-4 py-10 text-center text-slate-500">No leads match these filters.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

/** One tap to call or WhatsApp the lead. */
function Contact({ tel, name }: { tel?: string; name: string }) {
  if (!tel) return <span className="whitespace-nowrap px-2 text-xs text-slate-400">No phone</span>;
  const btn = "grid h-8 w-8 place-items-center rounded-full transition hover:scale-105 focus-visible:outline-2";
  return (
    <span className="flex items-center gap-1.5">
      <a href={`tel:+${tel}`} title={`Call ${name}`} aria-label={`Call ${name}`} className={`${btn} bg-sky-50 text-sky-700 ring-1 ring-sky-100 hover:bg-sky-600 hover:text-white`}>
        <svg viewBox="0 0 20 20" className="h-4 w-4" fill="currentColor" aria-hidden><path fillRule="evenodd" d="M2 3.5A1.5 1.5 0 0 1 3.5 2h1.15a1.5 1.5 0 0 1 1.46 1.18l.52 2.3a1.5 1.5 0 0 1-1.06 1.77l-.93.27c-.41.12-.64.55-.48.95a11.54 11.54 0 0 0 6.26 6.26c.4.16.83-.07.95-.48l.27-.93a1.5 1.5 0 0 1 1.77-1.05l2.3.51A1.5 1.5 0 0 1 18 15.35v1.15a1.5 1.5 0 0 1-1.5 1.5H15C7.82 18 2 12.18 2 5V3.5Z" clipRule="evenodd" /></svg>
      </a>
      <a href={`https://wa.me/${tel}`} target="_blank" rel="noreferrer" title={`WhatsApp ${name}`} aria-label={`WhatsApp ${name}`} className={`${btn} bg-[#e8f8ee] text-[#1fa855] ring-1 ring-[#cdeedb] hover:bg-[#25d366] hover:text-white`}>
        <svg viewBox="0 0 16 16" className="h-4 w-4" fill="currentColor" aria-hidden><path d="M8 1.3A6.6 6.6 0 0 0 2.3 11.2L1.4 14.6l3.5-.9A6.6 6.6 0 1 0 8 1.3Zm0 12a5.4 5.4 0 0 1-2.8-.8l-.2-.1-2 .5.5-2-.1-.2A5.4 5.4 0 1 1 8 13.3Zm3-4c-.2-.1-1-.5-1.1-.5s-.3-.1-.4.1l-.5.6c-.1.1-.2.1-.4 0a4.4 4.4 0 0 1-2.2-1.9c-.2-.3.2-.3.5-1 .1-.1 0-.2 0-.3l-.5-1.2c-.1-.3-.3-.3-.4-.3h-.3a.6.6 0 0 0-.5.2 1.9 1.9 0 0 0-.6 1.4 3.3 3.3 0 0 0 .7 1.8 7.6 7.6 0 0 0 2.9 2.6c1.1.5 1.5.5 2 .4a1.7 1.7 0 0 0 1.1-.8 1.4 1.4 0 0 0 .1-.8c0-.1-.2-.1-.4-.2Z" /></svg>
      </a>
    </span>
  );
}
