"use client";

import { useActionState } from "react";
import { createLeadAction } from "@/app/(app)/actions";
import { AiPaste } from "@/components/ai-paste";
import { PURPOSE_LABELS, SOURCE_GROUPS, SOURCE_LABELS } from "@/lib/labels";

const PURPOSES = Object.keys(PURPOSE_LABELS) as (keyof typeof PURPOSE_LABELS)[];
const TYPES = ["Apartment", "Villa", "Townhouse", "Penthouse", "Studio", "Plot", "Office", "Retail"];

export function NewLeadForm({ agents, currency }: { agents: { id: string; name: string }[]; currency: string }) {
  const [state, action, pending] = useActionState(createLeadAction, undefined);

  return (
    <form id="lead-form" action={action} className="card max-w-3xl space-y-6 p-6">
      <AiPaste kind="lead" title="Paste an enquiry and let AI fill this in" placeholder="Paste a WhatsApp chat, an email or a portal enquiry, or say it out loud." forms={{ "": "lead-form" }} open />

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-3 text-sm font-semibold">Contact</legend>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="name">Full name *</label>
          <input id="name" name="name" required className="input" />
        </div>
        <div>
          <label className="label" htmlFor="phone">Phone</label>
          <input id="phone" name="phone" placeholder="050 123 4567 or +44…" className="input" />
        </div>
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input id="email" name="email" type="email" className="input" />
        </div>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-3">
        <legend className="mb-3 text-sm font-semibold">Requirement</legend>
        <div>
          <label className="label" htmlFor="purpose">Looking to</label>
          <select id="purpose" name="purpose" defaultValue="buy" className="input">
            {PURPOSES.map((p) => <option key={p} value={p}>{PURPOSE_LABELS[p]}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="propertyType">Property type</label>
          <select id="propertyType" name="propertyType" defaultValue="" className="input">
            <option value="">Any</option>
            {TYPES.map((t) => <option key={t}>{t}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="bedrooms">Bedrooms</label>
          <input id="bedrooms" name="bedrooms" inputMode="numeric" className="input" />
        </div>
        <div>
          <label className="label" htmlFor="area">Area / community</label>
          <input id="area" name="area" placeholder="Dubai Marina" className="input" />
        </div>
        <div>
          <label className="label" htmlFor="budgetMin">Budget from ({currency})</label>
          <input id="budgetMin" name="budgetMin" inputMode="numeric" className="input" />
        </div>
        <div>
          <label className="label" htmlFor="budgetMax">Budget to ({currency})</label>
          <input id="budgetMax" name="budgetMax" inputMode="numeric" className="input" />
        </div>
        <div className="sm:col-span-3">
          <label className="label" htmlFor="message">Message / notes</label>
          <textarea id="message" name="message" rows={3} className="input" />
        </div>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-3 text-sm font-semibold">Routing</legend>
        <div>
          <label className="label" htmlFor="source">Source</label>
          <select id="source" name="source" defaultValue="walk_in" className="input">
            {SOURCE_GROUPS.map((g) => (
              <optgroup key={g.label} label={g.label}>
                {g.sources.map((s) => <option key={s} value={s}>{SOURCE_LABELS[s]}</option>)}
              </optgroup>
            ))}
          </select>
        </div>
        {agents.length > 0 && (
          <div>
            <label className="label" htmlFor="assignedToId">Assign to</label>
            <select id="assignedToId" name="assignedToId" defaultValue="" className="input">
              <option value="">Auto (round-robin)</option>
              {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
        )}
      </fieldset>

      {state?.error && <p className="text-sm text-coral-dark">{state.error}</p>}
      <div className="flex justify-end">
        <button type="submit" disabled={pending} className="btn-primary">{pending ? "Saving…" : "Save lead"}</button>
      </div>
    </form>
  );
}
