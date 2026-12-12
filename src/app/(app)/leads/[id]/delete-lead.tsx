"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { changeLeadsAction } from "../actions";

/** Deletes this lead for good, after asking (owners and managers only). */
export function DeleteLead({ id, name }: { id: string; name: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function remove() {
    if (!confirm(`Delete ${name} for good? Their timeline, tasks and notes go too. This can't be undone.`)) return;
    setBusy(true);
    const r = await changeLeadsAction([id], { do: "delete" }).catch(() => ({ error: "That didn't work. Check your connection and try again." }));
    if (r.error) { setBusy(false); alert(r.error); return; }
    router.push("/leads");
    router.refresh();
  }
  return (
    <button type="button" onClick={remove} disabled={busy} title="Delete this lead" className="btn-secondary text-coral-dark hover:border-coral hover:bg-coral/10">
      {busy ? "Deleting…" : "Delete"}
    </button>
  );
}
