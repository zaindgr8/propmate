"use client";

import { useActionState } from "react";
import { savePortalKeyAction, type PortalKey } from "@/app/(app)/integrations/portal-key-actions";

const FIELDS: Record<PortalKey, { name: string; label: string; type?: string; optional?: boolean }[]> = {
  property_finder: [
    { name: "apiKey", label: "API key" },
    { name: "apiSecret", label: "API secret", type: "password" },
  ],
  bayut_dubizzle: [
    { name: "apiToken", label: "API token / key", type: "password" },
    { name: "accountName", label: "Agency name on Bayut (optional)", optional: true },
  ],
};

export function PortalKeyForm({ portal }: { portal: PortalKey }) {
  const [state, action, pending] = useActionState(savePortalKeyAction.bind(null, portal), undefined);
  if (state?.ok) return <p className="rounded-lg bg-mint-soft px-3 py-2 text-sm font-medium text-brand-dark">Key saved securely ✓ We&apos;ll switch the connection on and let you know.</p>;
  return (
    <form action={action} className="space-y-3">
      {FIELDS[portal].map((f) => (
        <div key={f.name}>
          <label className="label" htmlFor={`pk-${f.name}`}>{f.label}</label>
          <input id={`pk-${f.name}`} name={f.name} type={f.type ?? "text"} required={!f.optional} autoComplete="off" className="input font-mono text-sm" />
        </div>
      ))}
      {state?.error && <p className="text-sm text-coral-dark">{state.error}</p>}
      <button disabled={pending} className="btn-primary h-10 px-4 text-sm">{pending ? "Saving…" : "Save key"}</button>
      <p className="text-xs text-slate-500">Stored encrypted and never shown again. Orqad AI CRM only uses it to receive your leads.</p>
    </form>
  );
}
