"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { formatMoney, LOST_REASON_LABELS } from "@/lib/labels";
import { TONE_STYLES, type Stage } from "@/lib/boards";
import { BoardEditor } from "@/components/board-editor";
import { boardCountsAction, saveBoardAction } from "../../board-actions";
import { leadHref, type LeadQuery } from "@/lib/lead-view";
import { Initials } from "@/components/ui";
import type { LeadStatus, LostReason } from "@/server/db/schema";
import { useLeadChange } from "./use-change";

export type Card = { id: string; name: string; wants: string; budget: string; score: number; agent: string | null; ago: string; status: LeadStatus; column: string };
export type Column = Stage & { count: number; value: number };

/** The pipeline as a board: drag a lead to move it, or use its menu (which also works on a phone). */
export function LeadBoard({ cards, columns, stages, query, currency, canEdit = false }: { cards: Card[]; columns: Column[]; stages: Stage[]; query: LeadQuery; currency: string; canEdit?: boolean }) {
  const router = useRouter();
  const { busy, note, setNote, change } = useLeadChange();
  const [moved, setMoved] = useState<{ id: string; to: string; from: string } | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [losing, setLosing] = useState<{ card: Card; to: string } | null>(null);
  const [editing, setEditing] = useState<Record<string, number> | null>(null);
  const [won, setWon] = useState<Card | null>(null);
  const why = useRef<HTMLDialogElement>(null);

  // A card shows in its new column at once; when the page refreshes, the real place takes over.
  const place = (c: Card) => (moved?.id === c.id && moved.from === c.column ? moved.to : c.column);
  const baseOf = (key: string) => stages.find((s) => s.key === key)?.base;

  async function move(card: Card, to: string, lostReason?: LostReason) {
    if (busy || place(card) === to) return;
    if (baseOf(to) === "lost" && !lostReason) {
      setLosing({ card, to });
      why.current?.showModal();
      return;
    }
    setWon(null);
    setMoved({ id: card.id, to, from: card.column });
    if (!(await change([card.id], { do: "column", column: to, lostReason }))) return setMoved(null);
    setNote(null);
    if (baseOf(to) === "won" && card.status !== "won") setWon(card);
  }

  return (
    <>
      <div role="status" className="text-sm">
        {note?.error && <p className="mb-3 text-coral-dark">{note.error}</p>}
        {won && <p className="mb-3 rounded-lg bg-violet-soft px-4 py-3">{won.name} is closed. <Link href={`/deals/new?lead=${won.id}`} className="font-semibold text-violet underline">Record the deal</Link> so the commission is counted.</p>}
      </div>
      {canEdit && (
        <div className="-mt-1 mb-2 flex justify-end">
          <button type="button" onClick={() => boardCountsAction().then(setEditing).catch(() => setEditing({}))} className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-white hover:text-ink">
            <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M2.5 3.5h3v9h-3zM6.5 3.5h3v6h-3zM10.5 3.5h3v4h-3z" /></svg>
            Edit board
          </button>
        </div>
      )}
      {editing && (
        <BoardEditor kind="crm" stages={stages} counts={editing} onClose={() => setEditing(null)}
          onSave={async (next) => { const r = await saveBoardAction("crm", next); if (!r.error) router.refresh(); return r; }} />
      )}
      <div className="flex gap-3 overflow-x-auto pb-4">
        {columns.map((col) => {
          const here = cards.filter((c) => place(c) === col.key);
          const shift = !moved || !cards.some((c) => c.id === moved.id && c.column === moved.from) ? 0 : moved.to === col.key ? 1 : moved.from === col.key ? -1 : 0;
          const count = col.count + shift;
          return (
            <section
              key={col.key}
              aria-label={col.label}
              onDragOver={(e) => { e.preventDefault(); if (over !== col.key) setOver(col.key); }}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null); }}
              onDrop={(e) => {
                e.preventDefault();
                setOver(null);
                const card = cards.find((c) => c.id === e.dataTransfer.getData("text/plain"));
                if (card) move(card, col.key);
              }}
              className={`w-64 shrink-0 rounded-xl border p-2 transition ${over === col.key && dragging ? "border-coral bg-peach/60" : "border-line bg-white/60"}`}
            >
              <header className="flex items-center justify-between px-1 pb-2">
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${TONE_STYLES[col.tone].chip}`}>{col.label} <span className="tabular-nums">{count}</span></span>
                <span className="text-xs tabular-nums text-slate-500">{col.value > 0 ? formatMoney(col.value, currency) : ""}</span>
              </header>
              <div className="min-h-24 space-y-2">
                {here.map((c) => (
                  <article
                    key={c.id}
                    draggable={!busy}
                    onDragStart={(e) => { e.dataTransfer.setData("text/plain", c.id); e.dataTransfer.effectAllowed = "move"; setDragging(c.id); }}
                    onDragEnd={() => { setDragging(null); setOver(null); }}
                    className={`cursor-grab rounded-lg border border-line bg-white p-3 shadow-sm active:cursor-grabbing ${dragging === c.id ? "opacity-40" : ""}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <Link href={`/leads/view/${c.id}`} scroll={false} draggable={false} className="min-w-0 break-words text-sm font-semibold hover:text-brand">{c.name}</Link>
                      <span title="Lead score (0–100)" className={`shrink-0 rounded-full px-1.5 text-xs font-semibold ${c.score >= 80 ? "bg-coral-soft text-coral-dark" : "bg-slate-100 text-slate-600"}`}>{c.score}</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">{c.wants}</p>
                    <p className="text-xs font-medium">{c.budget}</p>
                    <div className="mt-2 flex items-center justify-between gap-2 text-xs text-slate-500">
                      {c.agent ? <span title={c.agent}><Initials name={c.agent} size="sm" /></span> : <span>No agent</span>}
                      <span>{c.ago}</span>
                      <select aria-label={`Move ${c.name} to`} disabled={busy} value={place(c)} onChange={(e) => move(c, e.target.value)} className="select-sm max-w-28 rounded-md border border-line bg-white py-0.5 pl-1.5 text-[11px]">
                        {stages.filter((s) => !s.hidden || s.key === place(c)).map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                      </select>
                    </div>
                  </article>
                ))}
                {count > here.length && <Link href={leadHref(query, { layout: "table", status: col.base as LeadStatus })} className="block py-2 text-center text-xs text-brand hover:underline">See all {count}</Link>}
                {count === 0 && <p className="py-6 text-center text-xs text-slate-400">Drop a lead here</p>}
              </div>
            </section>
          );
        })}
      </div>
      <dialog ref={why} onClose={() => setLosing(null)} className="m-auto w-[min(22rem,calc(100vw-2rem))] rounded-2xl border border-line p-5 backdrop:bg-ink/50">
        <h2 className="text-lg font-bold">Why was {losing?.card.name ?? "it"} lost?</h2>
        <div className="mt-3 grid gap-2">
          {(Object.keys(LOST_REASON_LABELS) as LostReason[]).map((r) => (
            <button key={r} type="button" className="btn-secondary justify-start" onClick={() => { const c = losing; why.current?.close(); if (c) move(c.card, c.to, r); }}>{LOST_REASON_LABELS[r]}</button>
          ))}
          <button type="button" className="mt-1 text-sm text-slate-500" onClick={() => why.current?.close()}>Keep it where it was</button>
        </div>
      </dialog>
    </>
  );
}
