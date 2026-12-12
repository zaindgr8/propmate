"use client";

import { useState } from "react";
import { deleteConnectionAction, toggleConnectionAction } from "@/app/(app)/integrations/connection-actions";

/** Switch a connection off/on, or delete it (with a second click to confirm). */
export function ConnectionControls({ id, active }: { id: string; active: boolean }) {
  const [sure, setSure] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-3 text-xs">
      <form action={toggleConnectionAction.bind(null, id)}>
        <button className="font-medium text-brand hover:underline">{active ? "Switch off" : "Switch on"}</button>
      </form>
      {sure ? (
        <span className="flex items-center gap-2">
          <span className="text-slate-500">Delete? Leads sent here will be rejected.</span>
          <form action={deleteConnectionAction.bind(null, id)}>
            <button className="font-semibold text-coral-dark hover:underline">Yes, delete</button>
          </form>
          <button type="button" onClick={() => setSure(false)} className="text-slate-500 hover:underline">Cancel</button>
        </span>
      ) : (
        <button type="button" onClick={() => setSure(true)} className="text-coral-dark hover:underline">Delete</button>
      )}
    </div>
  );
}
