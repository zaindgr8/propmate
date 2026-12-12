"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { mergeLeadsAction } from "../actions";

/** Pick which lead to keep; the rest are folded into it. */
export function MergeForm({ leads }: { leads: { id: string; name: string; line: string; detail: string }[] }) {
  const router = useRouter();
  const [keep, setKeep] = useState(leads[0].id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const kept = leads.find((l) => l.id === keep) ?? leads[0];

  async function merge() {
    const others = leads.filter((l) => l.id !== kept.id);
    if (!window.confirm(`Keep "${kept.name}" and merge ${others.length === 1 ? `"${others[0].name}"` : `the other ${others.length} leads`} into it? This can't be undone.`)) return;
    setBusy(true);
    const r = await mergeLeadsAction(kept.id, others.map((l) => l.id)).catch(() => ({ error: "That didn't work. Try again." }));
    setBusy(false);
    setError(r.error ?? "");
    router.refresh();
  }

  return (
    <div className="card p-4">
      <fieldset className="divide-y divide-line">
        <legend className="sr-only">Which lead to keep</legend>
        {leads.map((l) => (
          <div key={l.id} className="flex items-start gap-3 py-2">
            <input type="radio" id={l.id} name={`keep-${leads[0].id}`} checked={kept.id === l.id} onChange={() => setKeep(l.id)} className="mt-1" />
            <label htmlFor={l.id} className="min-w-0 flex-1 cursor-pointer">
              <span className="font-medium">{l.name}</span>
              {kept.id === l.id && <span className="ml-2 rounded-full bg-mint-soft px-2 py-0.5 text-xs font-medium text-brand-dark">Keep</span>}
              <span className="block text-xs text-slate-600">{l.line}</span>
              <span className="block text-xs text-slate-500">{l.detail}</span>
            </label>
            <a href={`/leads/${l.id}`} target="_blank" rel="noreferrer" className="text-xs text-brand hover:underline">Open</a>
          </div>
        ))}
      </fieldset>
      <div className="mt-3 flex items-center gap-3">
        <button type="button" onClick={merge} disabled={busy} className="btn-primary">{busy ? "Merging…" : `Merge ${leads.length} into one`}</button>
        {error && <span role="alert" className="text-sm text-coral-dark">{error}</span>}
      </div>
    </div>
  );
}
