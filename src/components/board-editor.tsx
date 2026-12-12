"use client";

import { useEffect, useRef, useState } from "react";
import { BASE_LABELS, newStageKey, TEMPLATES, TONE_STYLES, TONES, type BoardKind, type Stage } from "@/lib/boards";

/**
 * Edit a board's columns: rename, recolour, reorder, hide, add and remove, or start from a template.
 * Used by the CRM lead board and the Engage pipeline.
 */
export function BoardEditor({ kind, stages, counts, onSave, onClose }: {
  kind: BoardKind;
  stages: Stage[];
  /** Leads in each column now, to warn before hiding or removing one. */
  counts?: Record<string, number>;
  onSave: (stages: Stage[]) => Promise<{ error?: string }>;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [list, setList] = useState<Stage[]>(stages);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bases = BASE_LABELS[kind];
  useEffect(() => { ref.current?.showModal(); }, []);

  const set = (i: number, patch: Partial<Stage>) => setList((l) => l.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const move = (i: number, by: number) => setList((l) => {
    const j = i + by;
    if (j < 0 || j >= l.length) return l;
    const next = [...l];
    [next[i], next[j]] = [next[j], next[i]];
    return next;
  });
  const add = () => setList((l) => {
    const lost = l.findIndex((s) => s.key === "lost");
    const at = lost === -1 ? l.length : lost;
    const fresh: Stage = { key: newStageKey(), label: "", base: kind === "crm" ? "negotiation" : "qualified", tone: "pink" };
    return [...l.slice(0, at), fresh, ...l.slice(at)];
  });
  const n = (key: string) => counts?.[key] ?? 0;

  async function save() {
    if (list.some((s) => !s.label.trim())) return setError("Give every column a name.");
    setBusy(true);
    setError(null);
    const r = await onSave(list.map((s) => ({ ...s, label: s.label.trim() }))).catch(() => ({ error: "That didn't save. Check your connection and try again." }));
    setBusy(false);
    if (r.error) return setError(r.error);
    ref.current?.close();
  }

  return (
    <dialog ref={ref} onClose={onClose} className="m-auto w-[min(40rem,calc(100vw-1.5rem))] rounded-2xl border border-line p-0 backdrop:bg-ink/50">
      <div className="flex max-h-[min(44rem,calc(100dvh-2rem))] flex-col">
        <header className="border-b border-line px-5 py-4">
          <h2 className="text-lg font-bold">Edit {kind === "crm" ? "lead board" : "pipeline"}</h2>
          <p className="mt-0.5 text-sm text-slate-500">Rename, recolour, reorder and add columns. Each new column counts as one of the main stages, so your reports stay right.</p>
        </header>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          <p className="label">Start from a template</p>
          <div className="mb-5 grid gap-2 sm:grid-cols-3">
            {TEMPLATES[kind].map((t) => (
              <button key={t.id} type="button" onClick={() => setList(t.stages.map((s) => ({ ...s })))} className="rounded-xl border border-line px-3 py-2 text-left transition hover:border-brand hover:bg-canvas">
                <span className="block text-sm font-semibold">{t.name}</span>
                <span className="block text-xs text-slate-500">{t.hint}</span>
              </button>
            ))}
          </div>

          <p className="label">Columns, left to right</p>
          <ol className="space-y-2">
            {list.map((s, i) => {
              const isBase = s.key === s.base;
              const tone = TONE_STYLES[s.tone];
              return (
                <li key={s.key} className={`flex flex-wrap items-center gap-2 rounded-xl border border-line bg-white p-2 ${s.hidden ? "opacity-60" : ""}`}>
                  <span className="flex flex-col">
                    <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move ${s.label || "column"} left`} className="grid h-4 w-6 place-items-center text-slate-400 hover:text-ink disabled:opacity-30">
                      <svg viewBox="0 0 12 12" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="m3 7.5 3-3 3 3" /></svg>
                    </button>
                    <button type="button" onClick={() => move(i, 1)} disabled={i === list.length - 1} aria-label={`Move ${s.label || "column"} right`} className="grid h-4 w-6 place-items-center text-slate-400 hover:text-ink disabled:opacity-30">
                      <svg viewBox="0 0 12 12" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="m3 4.5 3 3 3-3" /></svg>
                    </button>
                  </span>
                  <button type="button" title="Change colour" aria-label="Change colour" onClick={() => set(i, { tone: TONES[(TONES.indexOf(s.tone) + 1) % TONES.length] })}
                    className="h-6 w-6 shrink-0 rounded-full ring-2 ring-white ring-offset-1 ring-offset-line" style={{ background: tone.swatch }} />
                  <input value={s.label} onChange={(e) => set(i, { label: e.target.value })} maxLength={40} placeholder="Column name" aria-label="Column name" className="input h-9 min-w-0 flex-1 py-1.5" />
                  {isBase ? (
                    <span className="w-48 shrink-0 truncate text-xs text-slate-500" title="A main stage. Rename or hide it; it can't be removed.">Main stage{s.label.trim() !== bases[s.key] ? ` · ${bases[s.key]}` : ""}</span>
                  ) : (
                    <label className="flex w-48 shrink-0 items-center gap-1.5 whitespace-nowrap text-xs text-slate-500">
                      Counts as
                      <select value={s.base} onChange={(e) => set(i, { base: e.target.value })} className="input h-8 min-w-0 flex-1 py-1 text-xs">
                        {Object.entries(bases).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </select>
                    </label>
                  )}
                  {isBase ? (
                    <button type="button" disabled={s.key === "new"} onClick={() => set(i, { hidden: !s.hidden })}
                      title={s.key === "new" ? "New leads arrive here, so it always shows" : s.hidden ? "Show this column" : n(s.key) ? `Hide (its ${n(s.key)} leads stay in the table view)` : "Hide this column"}
                      className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-canvas hover:text-ink disabled:opacity-30">
                      {s.hidden ? (
                        <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-label="Hidden"><path d="M2 2l12 12M6.6 6.7A2 2 0 0 0 9.3 9.4M4.2 4.4C2.8 5.3 1.8 6.6 1.5 8c.8 2.6 3.5 4.5 6.5 4.5 1.3 0 2.5-.3 3.5-.9M7 3.6c.3 0 .7-.1 1-.1 3 0 5.7 1.9 6.5 4.5-.3.9-.8 1.7-1.4 2.4" /></svg>
                      ) : (
                        <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.6" aria-label="Shown"><path d="M1.5 8C2.3 5.4 5 3.5 8 3.5s5.7 1.9 6.5 4.5c-.8 2.6-3.5 4.5-6.5 4.5S2.3 10.6 1.5 8Z" /><circle cx="8" cy="8" r="2" /></svg>
                      )}
                    </button>
                  ) : (
                    <button type="button" onClick={() => setList((l) => l.filter((_, j) => j !== i))}
                      title={n(s.key) ? `Remove (its ${n(s.key)} leads go back to ${bases[s.base]})` : "Remove this column"} aria-label="Remove column"
                      className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-coral/10 hover:text-coral-dark">
                      <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden><path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5" /></svg>
                    </button>
                  )}
                </li>
              );
            })}
          </ol>
          <button type="button" onClick={add} className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-dashed border-line px-3 py-2 text-sm font-medium text-slate-600 hover:border-brand hover:text-brand">
            <span aria-hidden className="text-base leading-none">+</span> Add column
          </button>
        </div>

        <footer className="flex items-center gap-3 border-t border-line px-5 py-3">
          {error && <p role="alert" className="text-sm text-coral-dark">{error}</p>}
          <button type="button" onClick={() => ref.current?.close()} className="btn-secondary ml-auto">Cancel</button>
          <button type="button" onClick={save} disabled={busy} className="btn-primary">{busy ? "Saving…" : "Save board"}</button>
        </footer>
      </div>
    </dialog>
  );
}
