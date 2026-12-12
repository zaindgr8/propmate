"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { DEFAULT_QUERY, leadHref, leadParams, QUICK_VIEWS, type LeadQuery, type QuickView } from "@/lib/lead-view";
import { deleteViewAction, saveViewAction } from "./actions";

export type View = { id: string; name: string; query: string; shared: boolean; mine: boolean };

/** Ready-made views, the person's own saved ones, and a way to save what's on screen. */
export function ViewBar({ query, saved, manager }: { query: LeadQuery; saved: View[] | null; manager: boolean }) {
  const router = useRouter();
  const [naming, setNaming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // The chip lights up on the click; the list follows when it arrives (views are fetched ahead, so usually at once).
  const [going, setGoing] = useState<string | null>(null);
  const [loading, start] = useTransition();
  const target = loading ? going : null;
  const go = (href: string) => (e: React.MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    setGoing(href);
    start(() => router.push(href, { scroll: false }));
  };
  const now = leadParams(query);
  const onSaved = saved?.some((v) => v.query === now && v.query !== "");
  const plain = { ...DEFAULT_QUERY, layout: query.layout };
  const plainView = leadParams(query) === leadParams({ ...plain, view: query.view });
  const views = (Object.keys(QUICK_VIEWS) as QuickView[]).filter((v) => v !== "unassigned" || manager);
  const hrefs = views.map((v) => leadHref(plain, { view: v })).join("|");
  useEffect(() => { for (const h of hrefs.split("|")) router.prefetch(h); }, [hrefs, router]);
  const chip = (on: boolean) => `whitespace-nowrap rounded-full border px-3 py-1 text-sm ${on ? "border-ink bg-ink text-white" : "border-line bg-white text-slate-600 hover:border-ink"}`;

  async function save(fd: FormData) {
    setBusy(true);
    const r = await saveViewAction(String(fd.get("name") ?? ""), now, fd.get("shared") === "on").catch(() => ({ error: "That didn't save. Try again." }));
    setBusy(false);
    setError(r.error ?? "");
    if (!r.error) { setNaming(false); router.refresh(); }
  }

  return (
    <div className="mb-4">
      <div className="flex flex-wrap items-center gap-2">
        {views.map((v) => {
          const href = leadHref(plain, { view: v });
          const on = target ? target === href : plainView && !onSaved && query.view === v;
          return (
            <Link key={v} href={href} prefetch onClick={go(href)} aria-current={on ? "page" : undefined} className={`${chip(on)} ${target === href ? "animate-pulse" : ""}`}>{QUICK_VIEWS[v]}</Link>
          );
        })}
        {saved?.map((v) => (
          <span key={v.id} className={`inline-flex items-center gap-1 ${chip(v.query === now)}`}>
            <Link href={v.query ? `/leads?${v.query}` : "/leads"} title={v.shared ? "Shared with your company" : "Only you see this"}><span aria-hidden>{v.shared ? "◍ " : "★ "}</span>{v.name}</Link>
            {v.mine && <button type="button" aria-label={`Delete the view ${v.name}`} className="pl-1 opacity-60 hover:opacity-100" onClick={async () => { if (window.confirm(`Delete the view "${v.name}"?`)) { await deleteViewAction(v.id); router.refresh(); } }}>×</button>}
          </span>
        ))}
        {saved && !plainView && !onSaved && !naming && <button type="button" onClick={() => setNaming(true)} className="text-sm font-medium text-brand hover:underline">Save this view</button>}
      </div>
      {naming && (
        <form action={save} className="mt-3 flex flex-wrap items-center gap-3">
          <input name="name" required maxLength={40} autoFocus placeholder="Name, e.g. Marina investors" aria-label="View name" className="input w-60" />
          {manager && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="shared" /> Share with everyone</label>}
          <button disabled={busy} className="btn-primary">{busy ? "Saving…" : "Save"}</button>
          <button type="button" onClick={() => { setNaming(false); setError(""); }} className="text-sm text-slate-500">Cancel</button>
          {error && <span role="alert" className="text-sm text-coral-dark">{error}</span>}
        </form>
      )}
    </div>
  );
}
