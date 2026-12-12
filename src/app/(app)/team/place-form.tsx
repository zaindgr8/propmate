"use client";

import { useActionState } from "react";
import { DEPARTMENTS, GIVEN_LEVELS, LEVELS, type Level } from "@/lib/team";
import { savePlaceAction } from "@/app/(app)/team-actions";

type P = { id: string; level: Level; department: string | null; managerId: string | null };

/** Change someone's level, department and who they report to. */
export function PlaceForm({ person, bosses }: { person: P; bosses: { id: string; name: string; level: Level }[] }) {
  const [state, action, pending] = useActionState(savePlaceAction.bind(null, person.id), undefined);
  const key = `${person.level}${person.department}${person.managerId}`;
  const departments = person.department && !(DEPARTMENTS as readonly string[]).includes(person.department) ? [...DEPARTMENTS, person.department] : DEPARTMENTS;
  return (
    <form action={action} key={key} className="mt-3 flex flex-wrap items-end gap-2">
      <label className="text-xs text-slate-500">
        Level
        <select name="level" defaultValue={person.level} className="input mt-1 h-9 py-1">
          {GIVEN_LEVELS.map((l) => <option key={l} value={l}>{LEVELS[l].label}</option>)}
        </select>
      </label>
      <label className="text-xs text-slate-500">
        Department
        <select name="department" defaultValue={person.department ?? ""} className="input mt-1 h-9 py-1">
          <option value="">None</option>
          {departments.map((d) => <option key={d}>{d}</option>)}
        </select>
      </label>
      <label className="text-xs text-slate-500">
        Reports to
        <select name="managerId" defaultValue={person.managerId ?? ""} className="input mt-1 h-9 py-1">
          <option value="">The owner</option>
          {bosses.map((b) => <option key={b.id} value={b.id}>{b.name} · {LEVELS[b.level].label}</option>)}
        </select>
      </label>
      <button disabled={pending} className="btn-secondary h-9">{pending ? "Saving…" : "Save"}</button>
      {state?.error && <p className="w-full text-sm text-coral-dark" role="alert">{state.error}</p>}
      {state?.ok && <p className="text-sm text-brand-dark" role="status">{state.ok}</p>}
    </form>
  );
}
