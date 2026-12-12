"use client";

import { useActionState } from "react";
import { pickFacebookPageAction } from "@/app/(app)/integrations/connect/meta-actions";

/** Pick one of the Pages from the Facebook login to connect to Orqad AI CRM. */
export function MetaPagePicker({ pages }: { pages: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState(pickFacebookPageAction, undefined);
  if (pages.length === 0) {
    return <p className="mt-3 text-sm text-slate-500">No Pages found on this Facebook login. Make sure you are an admin of the Page, then sign in again.</p>;
  }
  return (
    <form action={action} className="mt-4 space-y-3">
      <label className="label" htmlFor="pageId">Pick your Page</label>
      <select id="pageId" name="pageId" defaultValue={pages[0].id} className="input">
        {pages.map((p) => (
          <option key={p.id} value={p.id}>{p.name}</option>
        ))}
      </select>
      <p className="text-xs text-slate-500">Leads from this Page&apos;s forms will arrive in Orqad AI CRM, tagged with the campaign.</p>
      {state?.error && <p className="text-sm text-coral-dark">{state.error}</p>}
      {state?.ok && <p className="text-sm text-brand-dark">{state.ok}</p>}
      <button disabled={pending} className="btn-primary h-10 px-4 text-sm">{pending ? "Connecting…" : "Connect this Page"}</button>
    </form>
  );
}
