"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { saveAiFirstAction } from "./rotation-actions";

const LIMITS = [15, 30, 60, 120, 240];

/** The "AI first" switch: the AI agent talks to new chats first, then hands them to the team. */
export function AiFirst({ on, minutes, rotationOn, agentName, canEdit }: { on: boolean; minutes: number; rotationOn: boolean; agentName: string; canEdit: boolean }) {
  const [state, setState] = useState({ on, minutes });
  const [note, setNote] = useState<{ ok?: string; error?: string } | null>(null);
  const [pending, start] = useTransition();
  const save = (next: { on: boolean; minutes: number }) => {
    setState(next);
    start(async () => setNote(await saveAiFirstAction(next.on, next.minutes).catch(() => ({ error: "That didn't save. Try again." }))));
  };

  const steps = [
    { t: `${agentName} replies first`, b: "Every new WhatsApp and Instagram chat, as soon as they message, in the hours you set for her." },
    { t: "Gets the key details", b: "What they want, budget, area, timing. Written on the lead for your agent." },
    { t: "Hands to the next agent", b: rotationOn ? "In turn. If that agent doesn't make contact in time, rotation passes it on." : "In turn. Switch on lead rotation below so a silent agent's lead moves on." },
  ];

  return (
    <div className={`rounded-xl border p-4 transition ${state.on ? "border-coral/50 bg-peach/30" : "border-line"}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 font-semibold">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-ink text-xs text-coral">AI</span>
            {agentName} first
          </h3>
          <p className="mt-1 max-w-xl text-xs text-slate-500">
            New chats stay with {agentName} until she has what your team needs, then go to an agent with her notes.
            Leads from portals, ads and your website still go straight to your agents.
          </p>
        </div>
        <label className={`relative inline-flex shrink-0 items-center ${canEdit ? "cursor-pointer" : "opacity-60"}`}>
          <input type="checkbox" className="peer sr-only" checked={state.on} disabled={!canEdit || pending} onChange={(e) => save({ ...state, on: e.target.checked })} aria-label={`${agentName} first`} />
          <span className="h-6 w-11 rounded-full bg-slate-300 transition peer-checked:bg-coral peer-focus-visible:ring-2 peer-focus-visible:ring-coral/40" />
          <span className="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition peer-checked:translate-x-5" />
        </label>
      </div>

      <ol className="mt-4 grid gap-2 sm:grid-cols-3">
        {steps.map((s, i) => (
          <li key={s.t} className="relative rounded-lg border border-line bg-white p-3">
            <span className={`mb-1.5 grid h-5 w-5 place-items-center rounded-full text-[11px] font-bold ${state.on ? "bg-coral text-ink" : "bg-canvas text-slate-500"}`}>{i + 1}</span>
            <p className="text-sm font-medium">{s.t}</p>
            <p className="mt-0.5 text-xs text-slate-500">{s.b}</p>
          </li>
        ))}
      </ol>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-600">
        <label className="flex items-center gap-2">
          If {agentName} hasn&apos;t handed over within
          <select className="input h-8 w-auto py-1 text-xs" value={state.minutes} disabled={!canEdit || pending} onChange={(e) => save({ ...state, minutes: Number(e.target.value) })}>
            {LIMITS.map((m) => <option key={m} value={m}>{m < 60 ? `${m} minutes` : `${m / 60} hour${m > 60 ? "s" : ""}`}</option>)}
          </select>
          an agent gets the lead anyway.
        </label>
        <Link href="/whatsapp/agent" className="text-brand hover:underline">Set up {agentName} →</Link>
        {note && <span role="status" className={note.error ? "text-coral-dark" : "text-emerald-700"}>{note.error ?? note.ok}</span>}
      </div>
    </div>
  );
}
