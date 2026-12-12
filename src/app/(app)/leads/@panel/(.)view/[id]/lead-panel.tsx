"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** A panel that slides in from the right over the leads list. Esc, the backdrop or ✕ closes it. */
export function LeadPanel({ id, children }: { id: string; children: React.ReactNode }) {
  const router = useRouter();
  const close = () => router.back();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement)) router.back();
    };
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = overflow; };
  }, [router]);

  return (
    <div className="fixed inset-0 z-40" role="dialog" aria-modal="true" aria-label="Lead details">
      <button type="button" aria-label="Close" onClick={close} className="panel-fade absolute inset-0 cursor-default bg-ink/30 backdrop-blur-[1px]" />
      <aside className="panel-slide absolute inset-y-0 right-0 flex w-full max-w-[860px] flex-col bg-canvas shadow-2xl">
        <header className="flex items-center gap-2 border-b border-line bg-white px-5 py-3">
          <p className="text-sm font-semibold text-slate-500">Lead</p>
          {/* A full load, so the lead opens as its own page rather than in this panel again. */}
          <a href={`/leads/${id}`} className="btn-secondary ml-auto h-8 px-3 text-xs" title="Open as a full page">
            <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9.5 2.5h4v4M13.5 2.5 8 8M6.5 3.5h-3v9h9v-3" /></svg>
            Full page
          </a>
          <button type="button" onClick={close} aria-label="Close" className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 hover:bg-canvas hover:text-ink">
            <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="m4 4 8 8M12 4l-8 8" /></svg>
          </button>
        </header>
        <div className="flex-1 overflow-y-auto px-5 py-5 md:px-7">{children}</div>
      </aside>
    </div>
  );
}
