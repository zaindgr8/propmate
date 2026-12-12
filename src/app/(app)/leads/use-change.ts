"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { changeLeadsAction, type LeadChange } from "./actions";

/** Runs a change on leads and refreshes the page. */
export function useLeadChange() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok?: string; error?: string } | null>(null);
  async function change(ids: string[], what: LeadChange) {
    setBusy(true);
    setNote(null);
    const r: { ok?: string; error?: string } = await changeLeadsAction(ids, what).catch(() => ({ error: "That didn't save. Check your connection and try again." }));
    setBusy(false);
    setNote(r);
    if (!r.error) router.refresh();
    return !r.error;
  }
  return { busy, note, setNote, change };
}
