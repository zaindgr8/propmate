"use client";

import { useState } from "react";
import { LOST_REASON_LABELS, STATUS_LABELS } from "@/lib/labels";
import type { LeadStatus, LostReason } from "@/server/db/schema";

const STATUSES: LeadStatus[] = ["new", "contacted", "qualified", "viewing", "negotiation", "won", "lost"];

/** Status picker; asks "why?" only when the lead is marked Lost. */
export function StatusForm({ action, status, lostReason }: { action: (fd: FormData) => void; status: LeadStatus; lostReason: LostReason | null }) {
  const [value, setValue] = useState<LeadStatus>(status);
  return (
    <form action={action} className="space-y-2">
      <div className="flex items-end gap-2">
        <div className="flex-1">
          <label className="label" htmlFor="status">Status</label>
          <select id="status" name="status" value={value} onChange={(e) => setValue(e.target.value as LeadStatus)} className="input">
            {STATUSES.map((s) => (
              <option key={s} value={s}>{STATUS_LABELS[s]}</option>
            ))}
          </select>
        </div>
        <button className="btn-secondary">Update</button>
      </div>
      {value === "lost" && (
        <div>
          <label className="label" htmlFor="lostReason">Why was it lost?</label>
          <select id="lostReason" name="lostReason" defaultValue={lostReason ?? "not_interested"} className="input">
            {(Object.keys(LOST_REASON_LABELS) as LostReason[]).map((r) => (
              <option key={r} value={r}>{LOST_REASON_LABELS[r]}</option>
            ))}
          </select>
        </div>
      )}
    </form>
  );
}
