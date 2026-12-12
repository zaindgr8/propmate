"use client";

import { useActionState } from "react";
import { saveReellyKeyAction } from "./actions";

export function ReellyKeyForm({ connected }: { connected: boolean }) {
  const [state, action, pending] = useActionState(saveReellyKeyAction, undefined);
  return (
    <form action={action} className="space-y-3">
      <div>
        <label className="label" htmlFor="apiKey">{connected ? "Replace API key" : "Reelly API key"}</label>
        <input id="apiKey" name="apiKey" type="password" autoComplete="off" required placeholder="Paste the key from app.reelly.ai → Settings → API" className="input font-mono text-xs" />
      </div>
      {state?.error && <p className="rounded-lg bg-coral-soft px-3 py-2 text-sm text-coral-dark">{state.error}</p>}
      {state?.ok && <p className="rounded-lg bg-mint-soft px-3 py-2 text-sm text-brand-dark">{state.ok}</p>}
      <button disabled={pending} className="btn-primary">{pending ? "Checking with Reelly…" : connected ? "Save new key" : "Connect Reelly"}</button>
    </form>
  );
}
