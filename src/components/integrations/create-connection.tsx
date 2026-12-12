"use client";

import { useActionState } from "react";
import { createConnectionAction } from "@/app/(app)/integrations/connection-actions";
import { SOURCE_GROUPS, SOURCE_LABELS } from "@/lib/labels";

export function CreateConnection({ kind, label }: { kind: "lead_email" | "webhook" | "google_ads"; label: string }) {
  const [state, action, pending] = useActionState(createConnectionAction.bind(null, kind), undefined);
  return (
    <form action={action} className="space-y-3">
      {kind === "webhook" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="wh-name">Name</label>
            <input id="wh-name" name="name" maxLength={60} placeholder="e.g. Website contact form" className="input" />
          </div>
          <div>
            <label className="label" htmlFor="wh-source">Leads from</label>
            <select id="wh-source" name="source" defaultValue="website" className="input">
              {SOURCE_GROUPS.map((g) => (
                <optgroup key={g.label} label={g.label}>
                  {g.sources.map((s) => (
                    <option key={s} value={s}>{SOURCE_LABELS[s]}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>
        </div>
      )}
      <button disabled={pending} className="btn-primary h-10 px-4 text-sm">{pending ? "Creating…" : label}</button>
      {state?.error && <p className="text-sm text-coral-dark">{state.error}</p>}
    </form>
  );
}
